import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { verifyClampProfile } from '../src/implementation/clampProfile.js';
import { LocalImplementationPlanner, planFingerprint } from '../src/implementation/localImplementationPlanner.js';
import type { ImplementationPlan } from '../src/implementation/localImplementationPlanner.js';
import { LocalImplementationExecutor } from '../src/implementation/localImplementationExecutor.js';
import { TranscriptResponseExtractor } from '../src/interactions/transcriptResponseExtractor.js';
import { actionsFor, ChatSessionController } from '../src/presentation/chatSession.js';
import type { ChatRequest } from '../src/presentation/chatSession.js';
import type { InteractionCorrelation } from '../src/interactions/interactionCorrelation.js';

const root = path.resolve('clamp-fixture');
const workspaceKey = 'clamp-workspace';
const prompt = [
  'Implemente a classe Clamp no pacote com.example.pricing com Maven.',
  'Use a assinatura public static int clamp(int valor, int minimo, int maximo).',
  'Use limite inferior inclusivo e limite superior exclusivo.',
  'Retorne o mínimo abaixo do intervalo, preserve o valor dentro do intervalo e retorne o máximo menos um acima ou no limite superior.',
  'Lance IllegalArgumentException quando o mínimo for maior ou igual ao máximo.',
  'Crie ClampTest com testes JUnit 5 para as regras acima.',
  'Crie somente arquivos novos, preserve o pom.xml e não altere arquivos durante a prévia.',
  'Use Java 21.',
].join('\n');
const solution = [
  '```java', 'package com.example.pricing;',
  'public class Clamp {',
  '  public static int clamp(int valor, int minimo, int maximo) {',
  '    if (minimo >= maximo) throw new IllegalArgumentException();',
  '    return Math.max(minimo, Math.min(valor, maximo - 1));',
  '  }', '}', '```',
  '```java', 'package com.example.pricing;',
  'import org.junit.jupiter.api.Test;',
  'import static org.junit.jupiter.api.Assertions.*;',
  'class ClampTest {',
  '  @Test void returnsMinimumForValueBelowRange() { assertEquals(0, Clamp.clamp(-1, 0, 10)); }',
  '  @Test void keepsValueEqualToMinimum() { assertEquals(0, Clamp.clamp(0, 0, 10)); }',
  '  @Test void keepsValueInsideRange() { assertEquals(5, Clamp.clamp(5, 0, 10)); }',
  '  @Test void returnsMaximumMinusOneAtUpperBoundary() { assertEquals(9, Clamp.clamp(10, 0, 10)); }',
  '  @Test void returnsMaximumMinusOneAboveRange() { assertEquals(9, Clamp.clamp(11, 0, 10)); }',
  '  @Test void rejectsEqualLimits() { assertThrows(IllegalArgumentException.class, () -> Clamp.clamp(1, 10, 10)); }',
  '  @Test void rejectsMinimumGreaterThanMaximum() { assertThrows(IllegalArgumentException.class, () -> Clamp.clamp(1, 11, 10)); }',
  '}', '```',
].join('\n');
const candidate = { matchType: 'FULL', origin: 'MEMORY', memoryId: 'fixture', contextCompatible: true, reusableSolution: solution } as const;
const pom = '<project><properties><maven.compiler.release>21</maven.compiler.release></properties><dependencies><dependency><groupId>org.junit.jupiter</groupId><artifactId>junit-jupiter</artifactId></dependency></dependencies></project>';
const inspector = {
  async inspect() {
    return {
      pomXml: pom,
      existingFiles: new Set<string>(),
      conventionalDirectories: new Set(['src/main/java', 'src/test/java']),
    };
  },
};
const request = (text: string, result: ChatRequest['result'] = candidate): ChatRequest => ({
  id: 'clamp-request', workspaceKey, workspaceRoot: root, prompt: text, status: 'ACCEPTED', result,
});
const factory = (input: ChatRequest) => verifyClampProfile(input, root, pom);

test('EXE-001 prepara e aplica somente a prévia vinculada ao Clamp comprovado', async () => {
  let writes = 0;
  const executor = new LocalImplementationExecutor(inspector, {
    currentWorkspaceRoot: () => root, workspaceFolders: () => [root], isTrusted: () => true,
    requirePresentedBinding: true,
    edits: { create: () => ({ createFile() {} }), async apply() { writes++; return true; } },
  });
  const controller = new ChatSessionController(
    { async search() { return candidate; } }, { async forward() { assert.fail('encaminhamento inesperado'); } } as never,
    () => workspaceKey, () => undefined, async () => true, new LocalImplementationPlanner(inspector),
    factory, executor, async () => true, undefined, undefined, () => root,
  );
  const submitted = (await controller.submit(prompt))!;
  controller.accept(submitted.id);
  const plan = (await controller.prepareLocal(submitted.id))!.plan!;
  assert.equal(plan.eligibility, 'READY_TO_APPLY');
  assert.equal(plan.binding?.requirements.length, 8);
  assert.equal(plan.binding?.evidence.length, 2);
  assert.equal(plan.details?.testMethods.length, 7);
  assert.equal(plan.files.length, 2);
  assert.match(plan.preview, /Math\.min\(valor, maximo - 1\)/);
  assert.equal(writes, 0);
  const fingerprint = planFingerprint(plan);
  assert.equal((await executor.apply(plan)).reasonCodes[0], 'CLAMP_PREVIEW_BINDING_MISMATCH');
  assert.equal(writes, 0);
  assert.equal(fingerprint, plan.snapshot?.planSha256);
  assert.notEqual(planFingerprint({ ...plan, binding: { ...plan.binding!, candidate: { ...candidateBinding(plan), id: 'other' } } }), fingerprint);
  controller.recordPresentedPreview(submitted.id, fingerprint);
  assert.equal((await controller.applyLocal(submitted.id, fingerprint))?.status, 'APPLIED');
  assert.equal(writes, 2);
});

function candidateBinding(plan: ImplementationPlan) {
  return plan.binding!.candidate;
}

test('EXE-001 recusa requisitos divergentes, adicionais ou contraditórios', () => {
  for (const text of [
    prompt.replace('superior exclusivo', 'superior inclusivo'),
    prompt.replace('int valor', 'long valor'),
    prompt + '\nAdicione uma sobrecarga BigDecimal.',
    prompt + '\nUse limite superior inclusivo.',
    prompt + '\nAltere o pom.xml.',
    prompt + '\nNão crie arquivos.',
    prompt.replace('Java 21', 'Java 17'),
    prompt.replace('Crie ClampTest', 'Se possível, crie ClampTest'),
  ]) assert.ok('rejection' in factory(request(text)), text);
});

test('EXE-001 recusa solução incompleta, divergente ou sem identidade e conserva FULL', async () => {
  for (const input of [
    { ...candidate, reusableSolution: solution.replace('maximo - 1', 'maximo') },
    { ...candidate, reusableSolution: solution.replace(/  @Test void rejectsEqualLimits[^\n]*\n/u, '') },
    { ...candidate, reusableSolution: 'Clamp Maven com.example.pricing clamp(int valor, int minimo, int maximo)' },
    { ...candidate, memoryId: undefined },
  ]) {
    assert.ok('rejection' in factory(request(prompt, input)));
    const controller = new ChatSessionController(
      { async search() { return input; } }, {} as never, () => workspaceKey, () => undefined,
      async () => true, new LocalImplementationPlanner(inspector), factory,
    );
    const accepted = controller.accept((await controller.submit(prompt))!.id)!;
    assert.equal(accepted.result?.matchType, 'FULL');
    assert.deepEqual(actionsFor(accepted), ['FORWARD']);
  }
});

test('EXE-001 revalida a prévia depois do modal, inclusive se o hash interno for refeito', async () => {
  let plan: ImplementationPlan;
  let writes = 0;
  const controller = new ChatSessionController(
    { async search() { return candidate; } }, {} as never, () => workspaceKey, () => undefined,
    async () => true, new LocalImplementationPlanner(inspector), factory,
    { async apply() { writes++; assert.fail('plano adulterado chegou ao executor'); } },
    async () => {
      Object.assign(plan, { files: plan.files.map(file => ({ ...file, content: file.content + '\n// novo' })) });
      Object.assign(plan, { snapshot: { ...plan.snapshot, planSha256: planFingerprint(plan) } });
      return true;
    },
  );
  const submitted = (await controller.submit(prompt))!;
  controller.accept(submitted.id);
  plan = (await controller.prepareLocal(submitted.id))!.plan!;
  const displayed = planFingerprint(plan);
  controller.recordPresentedPreview(submitted.id, displayed);
  const blocked = await controller.applyLocal(submitted.id, displayed);
  assert.deepEqual(blocked?.plan?.reasonCodes, ['CLAMP_PREVIEW_BINDING_MISMATCH']);
  assert.equal(writes, 0);
});

test('EXE-001 preserva uma consulta conceitual FULL sem ações locais', async () => {
  const controller = new ChatSessionController(
    { async search() { return candidate; } }, {} as never, () => workspaceKey, () => undefined,
    async () => true, new LocalImplementationPlanner(inspector), () => assert.fail('prévia conceitual'),
    undefined, undefined, { async canRun() { return true; }, async run() { assert.fail('Maven conceitual'); } },
  );
  for (const text of ['Explique Clamp em Java com Maven.', 'Explain Clamp in Java with Maven.']) {
    assert.deepEqual(actionsFor(controller.accept((await controller.submit(text))!.id)!), []);
  }
});

for (const matchType of ['NONE', 'PARTIAL'] as const) {
  test(`EXE-001 preserva a regressão 25CR ${matchType} → captura correlacionada → FULL`, async () => {
    const original = 'Explique a diferença entre classes e interfaces Java.';
    let capture: { prompt: string; response: string; id: string } | undefined;
    let forwards = 0;
    const controller = new ChatSessionController(
      { async search(text) {
        return capture?.prompt === text
          ? { ...candidate, origin: 'INTERACTION', memoryId: capture.id, reusableSolution: capture.response }
          : { matchType, contextCompatible: true, reusableSolution: matchType === 'PARTIAL' ? 'Contexto relacionado' : undefined };
      } },
      { async forward(payload: string, _signal: unknown, correlation: InteractionCorrelation) {
        forwards++;
        const events = [
          { type: 'user.message', data: { content: payload, turnId: 0, interactionId: 'copilot-request' } },
          { type: 'assistant.message', data: { turnId: 0, interactionId: 'copilot-request', messageId: 'answer', phase: 'final_answer', content: 'Resposta final sobre classes e interfaces.' } },
        ];
        const extracted = new TranscriptResponseExtractor().extractContent(events.map(event => JSON.stringify(event)).join('\n'), correlation);
        assert.equal(extracted.kind, 'FOUND');
        if (extracted.kind === 'FOUND') capture = { prompt: original, response: extracted.response, id: correlation.interactionId };
        return { status: 'STARTED', completed: false };
      } } as never,
      () => workspaceKey, () => undefined, async () => true, new LocalImplementationPlanner(inspector),
      () => assert.fail('preparação indevida no fluxo exclusivamente de recuperação'),
    );
    const initial = (await controller.submit(original))!;
    assert.equal(initial.result?.matchType, matchType);
    assert.equal(forwards, 0);
    assert.equal((await controller.forward(initial.id))?.status, 'FORWARD_RESULT');
    const repeated = (await controller.submit(original))!;
    assert.equal(repeated.result?.matchType, 'FULL');
    assert.equal(repeated.result?.reusableSolution, capture?.response);
    assert.deepEqual(actionsFor(controller.accept(repeated.id)!), []);
    assert.equal(forwards, 1);
  });
}
