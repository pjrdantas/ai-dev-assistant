import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { agentScopedHookRunnerState, installAgentScopedHookRunner, installationAt, removeLegacyGlobalInteractionHook, uninstallAgentScopedHookRunner } from '../src/interactions/interactionHookInstallation.js';

test('instala launchers próprios sem criar hook global do usuário', async () => {
  const home = await mkdtemp(join(tmpdir(), 'ai-dev-assistant-hook-'));
  try {
    const installation = await installAgentScopedHookRunner(home, 'C:/VS Code/Code.exe', 'C:/extensions/runner.js');
    assert.equal(installation.directory, join(home, '.copilot', 'ai-dev-assistant'));
    assert.match(await readFile(installation.powershellLauncher, 'utf8'), /ELECTRON_RUN_AS_NODE/);
    assert.match(await readFile(installation.powershellLauncher, 'utf8'), /Code\.exe/);
    assert.match(await readFile(installation.shellLauncher, 'utf8'), /runner\.js/);
    await assert.rejects(readFile(join(home, '.copilot', 'hooks', 'ai-dev-assistant.json'), 'utf8'), { code: 'ENOENT' });
  } finally { await rm(home, { recursive: true, force: true }); }
});

test('B2: rejeita launchers preexistentes sem marcador e preserva todos os artefatos', async () => {
  const home = await mkdtemp(join(tmpdir(), 'ai-dev-assistant-hook-'));
  try {
    const installation = installationAt(home);
    await mkdir(installation.directory, { recursive: true });
    const powershellBefore = 'launcher powershell de outro produto\r\n';
    const shellBefore = 'launcher shell de outro produto\n';
    await writeFile(installation.powershellLauncher, powershellBefore, 'utf8');
    await writeFile(installation.shellLauncher, shellBefore, 'utf8');

    await assert.rejects(
      installAgentScopedHookRunner(home, 'node', 'runner.js'),
      /Launchers preexistentes/,
    );

    assert.equal(await readFile(installation.powershellLauncher, 'utf8'), powershellBefore);
    assert.equal(await readFile(installation.shellLauncher, 'utf8'), shellBefore);
    await assert.rejects(readFile(join(installation.directory, '.ai-dev-assistant-managed'), 'utf8'), { code: 'ENOENT' });
    await assert.rejects(readFile(installation.mongoConfiguration, 'utf8'), { code: 'ENOENT' });
  } finally { await rm(home, { recursive: true, force: true }); }
});

test('desinstala somente os artefatos marcados do AI Dev Assistant', async () => {
  const home = await mkdtemp(join(tmpdir(), 'ai-dev-assistant-hook-'));
  try {
    const installation = await installAgentScopedHookRunner(home, 'node', 'runner.js');
    const foreign = join(installation.directory, 'other-product.txt');
    await writeFile(foreign, 'preservar', 'utf8');
    assert.equal(await uninstallAgentScopedHookRunner(home), true);
    assert.equal(await readFile(foreign, 'utf8'), 'preservar');
    await assert.rejects(readFile(installation.mongoConfiguration, 'utf8'), { code: 'ENOENT' });
    assert.equal(await uninstallAgentScopedHookRunner(home), false);
  } finally { await rm(home, { recursive: true, force: true }); }
});

test('detecta launcher obsoleto e não confunde launcher marcado desconhecido com instalação reparável', async () => {
  const home = await mkdtemp(join(tmpdir(), 'ai-dev-assistant-hook-'));
  try {
    const runnerV1 = join(home, 'runner-v1.js');
    const runnerV2 = join(home, 'runner-v2.js');
    await writeFile(runnerV1, '#!/usr/bin/env node\n', 'utf8');
    const installation = await installAgentScopedHookRunner(home, 'node', runnerV1);
    assert.equal(await agentScopedHookRunnerState(home, 'node', runnerV1), 'current');
    assert.equal(await agentScopedHookRunnerState(home, 'node', runnerV2), 'stale');
    await writeFile(installation.shellLauncher, '#!/usr/bin/env sh\n# conteúdo alterado\n', 'utf8');
    assert.equal(await agentScopedHookRunnerState(home, 'node', runnerV2), 'unknown');
    await assert.rejects(
      installAgentScopedHookRunner(home, 'node', runnerV2),
      /launcher não reconhecido/,
    );
    assert.equal(await readFile(installation.shellLauncher, 'utf8'), '#!/usr/bin/env sh\n# conteúdo alterado\n');
  } finally { await rm(home, { recursive: true, force: true }); }
});

test('não remove diretório sem marcador próprio', async () => {
  const home = await mkdtemp(join(tmpdir(), 'ai-dev-assistant-hook-'));
  try {
    const installation = installationAt(home);
    await mkdir(installation.directory, { recursive: true });
    await writeFile(join(installation.directory, 'other-product.txt'), 'preservar', 'utf8');
    assert.equal(await uninstallAgentScopedHookRunner(home), false);
    assert.equal(await readFile(join(installation.directory, 'other-product.txt'), 'utf8'), 'preservar');
  } finally { await rm(home, { recursive: true, force: true }); }
});

test('remove apenas o hook global legado que contém o runner do AI Dev Assistant', async () => {
  const home = await mkdtemp(join(tmpdir(), 'ai-dev-assistant-hook-'));
  try {
    const hooks = join(home, '.copilot', 'hooks');
    await mkdir(hooks, { recursive: true });
    const legacy = join(hooks, 'ai-dev-assistant.json');
    const thirdParty = join(hooks, 'other-product.json');
    await writeFile(legacy, JSON.stringify({ hooks: { UserPromptSubmit: [{ type: 'command', command: 'node interactionHookRunner.js' }] } }), 'utf8');
    await writeFile(thirdParty, 'preservar', 'utf8');
    assert.equal(await removeLegacyGlobalInteractionHook(home), true);
    await assert.rejects(readFile(legacy, 'utf8'), { code: 'ENOENT' });
    assert.equal(await readFile(thirdParty, 'utf8'), 'preservar');
  } finally { await rm(home, { recursive: true, force: true }); }
});

test('25CO migra somente o registro de cinco segundos gerenciado e mantém Stop com o orçamento anterior', async () => {
  const home = await mkdtemp(join(tmpdir(), 'ai-dev-assistant-hook-25co-'));
  try {
    const runner = join(home, 'runner.js');
    await writeFile(runner, '// fixture');
    await installAgentScopedHookRunner(home, 'node', runner);
    const path = join(home, '.copilot', 'hooks', 'ai-dev-assistant-capture.json');
    const initial = JSON.parse(await readFile(path, 'utf8'));
    assert.equal(initial.hooks.userPromptSubmitted[0].timeoutSec, 15);
    assert.equal(initial.hooks.agentStop[0].timeoutSec, 5);
    initial.hooks.userPromptSubmitted[0].timeoutSec = 5;
    await writeFile(path, JSON.stringify(initial, null, 2) + '\n');
    assert.equal(await agentScopedHookRunnerState(home, 'node', runner), 'stale');
    await installAgentScopedHookRunner(home, 'node', runner);
    const upgraded = await readFile(path, 'utf8');
    assert.equal(JSON.parse(upgraded).hooks.userPromptSubmitted[0].timeoutSec, 15);
    assert.equal(await agentScopedHookRunnerState(home, 'node', runner), 'current');

    initial.hooks.userPromptSubmitted[0].timeoutSec = 6;
    const customized = JSON.stringify(initial, null, 2) + '\n';
    await writeFile(path, customized);
    await assert.rejects(installAgentScopedHookRunner(home, 'node', runner), /não gerenciado/);
    assert.equal(await readFile(path, 'utf8'), customized);
  } finally { await rm(home, { recursive: true, force: true }); }
});

test('25CQ generated launcher parses and runs both registered hooks in Windows PowerShell 5.1', { skip: process.platform !== 'win32' }, async () => {
  const home = await mkdtemp(join(process.cwd(), "ai-dev-assistant-hook-CQ '"));
  const previousCopilotHome = process.env.COPILOT_HOME;
  process.env.COPILOT_HOME = join(home, '.copilot');
  try {
    const runner = join(home, 'substitute runner.cjs');
    await writeFile(runner, [
      "const fs = require('node:fs');",
      "const input = fs.readFileSync(0, 'utf8');",
      "const body = JSON.parse(input);",
      "const env = process.env;",
      "console.log(JSON.stringify({ input, args: process.argv.slice(2), mode: env.ELECTRON_RUN_AS_NODE,",
      "  runId: env.AI_DEV_ASSISTANT_HOOK_RUN_ID, invokedMs: Number(env.AI_DEV_ASSISTANT_HOOK_INVOKED_MS), now: Date.now() }));",
      "process.exitCode = body.fixtureExit ?? 0;",
    ].join('\n'));
    const installation = await installAgentScopedHookRunner(home, process.execPath, runner);
    const env = { ...process.env, USERPROFILE: home, AI_DEV_ASSISTANT_TEST_LAUNCHER: installation.powershellLauncher };
    const registration = JSON.parse(await readFile(join(home, '.copilot', 'hooks', 'ai-dev-assistant-capture.json'), 'utf8'));

    const parser = [
      '$tokens = $null; $errors = $null',
      '[void][System.Management.Automation.Language.Parser]::ParseFile($env:AI_DEV_ASSISTANT_TEST_LAUNCHER, [ref]$tokens, [ref]$errors)',
      'ConvertTo-Json -Compress -InputObject @{ version = $PSVersionTable.PSVersion.ToString(); errors = @($errors | ForEach-Object Message) }',
      'if ($errors.Count -gt 0) { exit 1 }',
    ].join('\r\n');
    const parsed = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(parser, 'utf16le').toString('base64')],
      { env, encoding: 'utf8', timeout: 10_000, windowsHide: true });
    assert.ifError(parsed.error);
    assert.equal(parsed.status, 0, parsed.stdout + parsed.stderr);
    const syntax = JSON.parse(parsed.stdout);
    assert.match(syntax.version, /^5\.1\./);
    assert.deepEqual(syntax.errors, []);

    const cases = [
      { event: 'userPromptSubmitted', timeout: 15, payload: { hook_event_name: 'userPromptSubmitted', sessionId: 'prompt', prompt: 'Linha 1: ação “UTF-8”\nLinha 2: café' }, exit: 0 },
      { event: 'agentStop', timeout: 5, payload: { hook_event_name: 'agentStop', sessionId: 'stop', transcriptPath: 'C:/ficção/sessão.jsonl' }, exit: 0 },
      { event: 'agentStop', timeout: 5, payload: { hook_event_name: 'agentStop', sessionId: 'stop-error', fixtureExit: 7 }, exit: 7 },
    ];
    const ids = new Set<string>();
    for (const item of cases) {
      const [hook] = registration.hooks[item.event];
      assert.equal(hook.timeoutSec, item.timeout);
      const json = JSON.stringify(item.payload, null, 2).replace(/\n/g, '\r\n');
      const child = spawnSync(hook.exec, hook.args, { env, input: Buffer.from(json, 'utf8'),
        encoding: 'utf8', timeout: item.timeout * 1_000, windowsHide: true });
      assert.ifError(child.error);
      assert.equal(child.status, item.exit, child.stderr);
      assert.equal(child.signal, null);
      assert.equal(child.stderr, '');
      const observed = JSON.parse(child.stdout);
      assert.deepEqual(observed.args, ['--mongo-config', installation.mongoConfiguration]);
      assert.equal(observed.input.replace(/\r?\n$/, ''), json);
      assert.equal(observed.mode, '1');
      assert.match(observed.runId, /^[\da-f-]{36}$/);
      assert(!ids.has(observed.runId));
      ids.add(observed.runId);
      assert(Number.isSafeInteger(observed.invokedMs) && observed.invokedMs > 0 && observed.invokedMs <= observed.now);
    }
    const diagnostics = (await readFile(join(installation.directory, 'hook-diagnostics.jsonl'), 'utf8'))
      .trim().split(/\r?\n/u).map(line => JSON.parse(line.replace(/^\uFEFF/u, '')));
    assert.equal(diagnostics.length, 9);
    for (const id of ids) {
      const events = diagnostics.filter(event => event.runId === id);
      assert.deepEqual(events.map(event => event.code), ['LAUNCHER_STARTED', 'LAUNCHER_RUNNER_INVOKE', 'LAUNCHER_RUNNER_EXIT']);
      assert(events.every((event, index) => Number.isFinite(event.launcherMs) && event.launcherMs >= (events[index - 1]?.launcherMs ?? 0)));
    }
  } finally {
    if (previousCopilotHome === undefined) delete process.env.COPILOT_HOME;
    else process.env.COPILOT_HOME = previousCopilotHome;
    await rm(home, { recursive: true, force: true });
  }
});
