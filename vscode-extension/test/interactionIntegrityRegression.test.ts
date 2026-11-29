import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import test from 'node:test';

import { InteractionPromotionService } from '../src/interactions/interactionPromotionService.js';
import { installAgentScopedHookRunner } from '../src/interactions/interactionHookInstallation.js';
import type { InteractionRecord } from '../src/infrastructure/mongo/mongoInteractionStore.js';

test('launcher PowerShell real entrega JSON UTF-8 intacto ao Node no Windows', async (t) => {
  if (process.platform !== 'win32') { t.skip('reprodução exige Windows PowerShell'); return; }
  const directory = await mkdtemp(join(process.env.TEMP ?? process.cwd(), 'ai-dev-assistant-hook-'));
  const receiver = join(directory, 'receiver.cjs');
  const home = join(directory, 'home');
  await writeFile(receiver, `const chunks = []; process.stdin.on('data', (chunk) => chunks.push(chunk)); process.stdin.on('end', () => process.stdout.write(Buffer.concat(chunks)));\n`, 'utf8');
  try {
    const installation = await installAgentScopedHookRunner(home, process.execPath, receiver, { uri: 'mongodb://127.0.0.1:27018', database: 'launcher_utf8_test' });
    const payload = { hook_event_name: 'UserPromptSubmit', prompt: 'memória, classificação, cálculo, não ação', session_id: 'utf8-session', cwd: 'C:\\workspace' };
    const result = await runPowerShellLauncher(installation.powershellLauncher, Buffer.from(JSON.stringify(payload), 'utf8'));
    assert.equal(result.exitCode, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout.toString('utf8')), payload);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('launcher declara transporte UTF-8 para o stdin nativo do Windows PowerShell', async () => {
  const source = await readFile(join(process.cwd(), 'src', 'interactions', 'interactionHookInstallation.ts'), 'utf8');
  assert.match(source, /OutputEncoding = \[System\.Text\.UTF8Encoding\]::new\(\$false\)/);
});

test('não promove consulta informativa nem pedido explícito para não gravar', async () => {
  const workspace = 'workspace-integrity';
  const records: MutableInteraction[] = [
    completed('informative', workspace, 'O que é Maven?', 'Maven é uma ferramenta de build reutilizável.'),
    completed('opt-out', workspace, 'Corrija o build, mas não grave isso na memória.', 'A correção técnica foi aplicada e validada com sucesso.'),
  ];
  const saved: string[] = [];
  const interactions = new FakeInteractions(records);
  const memory = { async save(prompt: string) { saved.push(prompt); return { memoryId: prompt, reusedExistingKnowledge: false }; } };
  await new InteractionPromotionService(interactions as never, memory as never, () => [workspace]).promotePending(2);
  assert.deepEqual(saved, []);
  assert.equal(interactions.record('informative').promotionReason, 'NOT_TECHNICAL_OR_EMPTY');
  assert.equal(interactions.record('opt-out').promotionReason, 'NOT_TECHNICAL_OR_EMPTY');
});

function runPowerShellLauncher(launcher: string, input: Buffer): Promise<{ readonly exitCode: number | null; readonly stdout: Buffer; readonly stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', launcher], { windowsHide: true });
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    child.stdout.on('data', (chunk: Buffer) => stdout.push(chunk));
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk: string) => stderr.push(Buffer.from(chunk, 'utf8')));
    child.once('error', reject);
    child.once('close', (exitCode) => resolve({ exitCode, stdout: Buffer.concat(stdout), stderr: Buffer.concat(stderr).toString('utf8') }));
    child.stdin.end(input);
  });
}

type MutableInteraction = InteractionRecord & { promotionStatus: 'PENDING' | 'PROCESSING' | 'PROMOTED' | 'SKIPPED' | 'FAILED'; promotionReason?: string; promotionOwner?: string; promotionLeaseUntil?: Date; promotionAttempts?: number };

function completed(id: string, workspaceKey: string, originalRequest: string, response: string): MutableInteraction {
  return { interactionId: id, sessionId: id, workspaceKey, originalRequest, response, status: 'COMPLETED', createdAt: new Date(), completedAt: new Date(), promotionStatus: 'PENDING' };
}

class FakeInteractions {
  public constructor(private readonly records: MutableInteraction[]) {}
  public record(id: string): MutableInteraction { return this.records.find((entry) => entry.interactionId === id)!; }
  public async claimCompletedForPromotionInWorkspaces(_limit: number, workspaceKeys: readonly string[], owner: string): Promise<readonly InteractionRecord[]> {
    return this.records.filter((entry) => entry.status === 'COMPLETED' && workspaceKeys.includes(entry.workspaceKey!) && entry.promotionStatus === 'PENDING').map((entry) => {
      entry.promotionStatus = 'PROCESSING'; entry.promotionOwner = owner; entry.promotionAttempts = (entry.promotionAttempts ?? 0) + 1; return entry;
    });
  }
  public async finishPromotion(id: string, status: MutableInteraction['promotionStatus'], reason: string, owner: string): Promise<boolean> {
    const entry = this.record(id); if (entry.promotionStatus !== 'PROCESSING' || entry.promotionOwner !== owner) return false;
    entry.promotionStatus = status; entry.promotionReason = reason; delete entry.promotionOwner; return true;
  }
  public async releasePromotion(): Promise<boolean> { return false; }
}
