import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import test from 'node:test';
import { buildG1Registry } from '../src/experimental/g1/registry.js';
import { G1_QUALIFICATION_DATASETS } from '../src/experimental/g1/catalog.js';
import { evaluateJavaSePilot } from '../src/experimental/g1/javaSePilot.js';

const dataset = G1_QUALIFICATION_DATASETS.find((item) => item.domainId === 'java')!;
// Exercises the qualified path in the test only. This is not a qualification record.
const registry = buildG1Registry([{
  capabilityId: 'java.java-se', qualification: 'QUALIFIED', qualificationEvidenceRefs: ['fixture:25bo'],
  qualificationDatasetId: dataset.datasetId, qualificationDatasetVersion: dataset.version,
  qualificationPassRate: dataset.minimumPassRate, qualificationProvenance: 'test-only',
  enablement: 'ENABLED', availability: 'AVAILABLE',
}]);
const request = 'Apresente um exemplo de uma classe abstrata que implementa duas interfaces em Java 21.';
const code = (source: string) => String.fromCharCode(96).repeat(3) + 'java\n' + source + '\n' + String.fromCharCode(96).repeat(3);
const complete = code('interface Alpha {}\ninterface Beta {}\nabstract class Example implements Alpha, Beta {}');
const incomplete = code('interface Alpha {}\nabstract class Example implements Alpha {}');
function inspect(solution: string, release: number) {
  const source = solution.split('\n').slice(1, -1).join('\n');
  const result = spawnSync(process.env.AI_DEV_ASSISTANT_JAVA ?? 'java', [
    '-XX:-UsePerfData', '-Djava.io.tmpdir=' + process.cwd(), 'test/JavaSeFacts.java', String(release),
  ], { input: source, encoding: 'utf8', timeout: 15000, shell: false });
  if (result.error) throw result.error;
  if (result.status !== 0) return undefined;
  const [sourceSha256, ...facts] = result.stdout.trim().split(/\r?\n/u);
  return sourceSha256 === undefined ? undefined : { release, sourceSha256, facts };
}
const context = { workspaceId: 'qualification', authorizedWorkspaceIds: ['qualification'], asOf: '2026-11-28T00:00:00Z', purpose: 'INFORMATIONAL' };
const memory = { matchType: 'PARTIAL', origin: 'INTERACTION', memoryId: 'capture-1', contextCompatible: true } as const;

for (const [name, text, solution, version, expected] of [
  ['forma direta', request, complete, 21, 'S'],
  ['paráfrase em inglês', 'Show an example of an abstract class implementing two interfaces in Java 21.', complete, 21, 'S'],
  ['negação', 'Não ' + request, complete, 21, 'U'],
  ['conflito de versão', request, complete, 17, 'U'],
  ['versão sem prova', request, complete, undefined, 'U'],
  ['ambiguidade', 'Explique Java e interfaces.', complete, 21, 'U'],
  ['pendência no artefato fechado', request, incomplete, 21, 'M'],
  ['ausência de prova', request, 'Use uma classe abstrata e duas interfaces.', 21, 'U'],
  ['referência inválida', request, code('interface Alpha {}\nabstract class Example implements Alpha, Missing {}'), 21, 'U'],
] as const) {
  test(name, () => {
    const outcome = evaluateJavaSePilot({ context, requirements: [{ id: 'A', text, priority: 'MUST' }] },
      { ...memory, reusableSolution: solution }, version, registry, inspect(solution, 21));
    assert.equal(outcome.decision.requirementAssessments[0]?.coverage, expected);
    assert.equal(outcome.decision.reusedRequirementIds.includes('A'), expected === 'S');
  });
}

test('PARTIAL preserva o requisito indeterminado e a restrição', () => {
  const requirements = [
    { id: 'A', text: request, priority: 'MUST' as const },
    { id: 'B', text: 'Explique a compatibilidade do design.', priority: 'MUST' as const, dependencies: ['A'] },
    { id: 'C', text: 'Não execute comandos.', priority: 'MUST' as const, reuseAllowed: false },
  ];
  const { decision } = evaluateJavaSePilot({ context, requirements }, { ...memory, reusableSolution: complete }, 21, registry, inspect(complete, 21));
  assert.deepEqual(decision.reusedRequirementIds.filter((id) => id !== 'A'), []);
  assert.ok(decision.residualRequirementIds.includes('B') && decision.residualRequirementIds.includes('C'));
  assert.notEqual(decision.publicDecision, 'FULL');
  assert.equal(decision.executionAuthorization, 'NOT_GRANTED');
});

test('contexto e procedência são necessários e registro padrão permanece desabilitado', () => {
  const input = { context, requirements: [{ id: 'A', text: request, priority: 'MUST' as const }] };
  for (const item of [{ ...memory, memoryId: undefined }, { ...memory, contextCompatible: false }]) {
    assert.equal(evaluateJavaSePilot(input, { ...item, reusableSolution: complete }, 25, registry).evidence.length, 0);
  }
  assert.deepEqual(evaluateJavaSePilot(input, { ...memory, reusableSolution: complete }, 25, buildG1Registry([])).decision.reusedRequirementIds, []);
});

for (const [label, item, source] of [
  ['sobrescrita e modificadores', 'Show an example with method overriding and a static method in Java 21.', 'class Parent { void show() {} } class Child extends Parent { @Override void show() {} static void build() {} }'],
  ['OOP', 'Mostre um exemplo com herança em Java 21.', 'class Parent {} class Child extends Parent {}'],
  ['encapsulamento e construtor', 'Provide an example with a private field and a constructor in Java 21.', 'class Ledger { private int count; Ledger(int initial) { count = initial; } }'],
  ['coleções e generics', 'Mostre um exemplo com coleções e generics em Java 21.', 'class Directory { java.util.List<String> names() { return java.util.List.of("a"); } }'],
  ['streams', 'Show an example with Streams in Java 21.', 'class Pipeline { long size() { return java.util.stream.Stream.of("a").count(); } }'],
  ['exceções', 'Apresente um exemplo com captura de exceção em Java 21.', 'class Reader { int read() { try { return Integer.parseInt("1"); } catch (NumberFormatException ex) { return 0; } } }'],
  ['concorrência', 'Provide an example with concurrency in Java 21.', 'class Tasks { void submit() { java.util.concurrent.CompletableFuture.runAsync(() -> {}); } }'],
] as const) {
  test(label, () => {
    const solution = code(source);
    const proof = inspect(solution, 21);
    assert.ok(proof);
    const evaluate = (text: string, artifact: string) => evaluateJavaSePilot(
      { context, requirements: [{ id: 'A', text, priority: 'MUST' }] }, { ...memory, reusableSolution: artifact }, 21, registry, proof,
    ).decision.requirementAssessments[0]?.coverage;
    assert.equal(evaluate(item, solution), 'S');
    assert.equal(evaluate(item, solution.replace(source, source + ' ')), 'U');
  });
}

test('requisito composto com parte desconhecida e restrição contraditória não é omitido', () => {
  const solution = code('class Account { private int balance; }');
  const proof = inspect(solution, 21);
  assert.ok(proof);
  for (const item of [
    'Mostre um exemplo com campo privado e serialização em Java 21.',
    'Mostre um exemplo com campo privado, sem campos privados em Java 21.',
  ]) {
    const outcome = evaluateJavaSePilot({ context, requirements: [{ id: 'R', text: item, priority: 'MUST' }] }, { ...memory, reusableSolution: solution }, 21, registry, proof);
    assert.equal(outcome.decision.requirementAssessments[0]?.coverage, 'U');
    assert.deepEqual(outcome.decision.residualRequirementIds, ['R']);
  }
});

test('compilador rejeita recurso de versão posterior sob release 8', () => {
  const solution = code('record Point(int x) {}');
  assert.ok(inspect(solution, 21));
  assert.equal(inspect(solution, 8), undefined);
});

test('gate canônico permanece aberto sem evidência de build e testes do serviço', () => {
  const canonical = dataset.cases.find((item) => item.capabilityId === 'java.java-se')!;
  assert.equal(canonical.expectedAssessment, 'S');
  const outcome = evaluateJavaSePilot(
    { context: { ...context, purpose: 'EXECUTION' }, requirements: [
      { id: canonical.caseId, text: canonical.scenario, priority: 'MUST' },
    ] }, { ...memory, reusableSolution: complete }, 21, registry,
  );
  assert.equal(outcome.decision.requirementAssessments[0]?.coverage, 'U');
  assert.deepEqual(outcome.decision.residualRequirementIds, [canonical.caseId]);
});

test('gate canônico com build e testes reais e provas negativas', async () => {
  const { javaBuildInputDigest, observeJavaBuild } = await import('../src/experimental/g1/javaBuildEvidence.js');
  const canonical = dataset.cases.find((item) => item.capabilityId === 'java.java-se')!;
  const service = 'public class Service { public int total(int quantity) { return quantity * 3; } }';
  const tests = 'public class ServiceTest { public static void verify() { if (new Service().total(4) != 12) throw new AssertionError(); } }';
  let calls = 0;
  const run = async (source: string, testCode: string, authorized = true) => {
    const current = { workspaceId: context.workspaceId, release: 21, inputSha256: javaBuildInputDigest({
      'Service.java': source, 'ServiceTest.java': testCode, compiler: '--release 21 -proc:none',
    }) };
    const observation = await observeJavaBuild(async () => authorized, async () => current, {
      async run(root) {
        calls++;
        const child = spawnSync(process.env.AI_DEV_ASSISTANT_JAVA ?? 'java', [
          '-XX:-UsePerfData', '-Djava.io.tmpdir=' + root, 'test/JavaBuildFixture.java',
        ], { cwd: root, input: [source, testCode].map((value) => Buffer.from(value).toString('base64')).join('\n') + '\n', encoding: 'utf8', timeout: 15000, shell: false });
        if (child.error) throw child.error;
        const passed = child.status === 0 && child.stdout.trim() === 'BUILD_PASSED TESTS_PASSED=1';
        const failedTest = child.status === 3 && child.stdout.trim() === 'BUILD_PASSED TESTS_FAILED=1';
        return {
          status: passed ? 'PASSED' : 'FAILED', command: 'javac + fixture tests', exitCode: child.status ?? 1,
          totalTests: passed || failedTest ? 1 : 0, passedTests: passed ? 1 : 0,
          failedTests: failedTest ? 1 : 0, errorTests: 0, skippedTests: 0,
        };
      },
    }, process.cwd(), 'JDK_FIXTURE');
    return { current, observation };
  };
  const success = await run(service, tests);
  const compileFailure = await run(service.replace('quantity * 3', 'missing'), tests);
  const testFailure = await run(service, tests.replace('!= 12', '!= 13'));
  const denied = await run(service, tests, false);
  assert.equal(calls, 3);
  assert.equal(success.observation?.result.exitCode, 0);
  assert.equal(compileFailure.observation?.result.exitCode, 2);
  assert.equal(testFailure.observation?.result.exitCode, 3);
  const evaluate = (build: typeof success) => evaluateJavaSePilot({
    context: { ...context, purpose: 'EXECUTION', asOf: new Date().toISOString() },
    requirements: [{ id: canonical.caseId, text: canonical.scenario, priority: 'MUST' }],
  }, memory, 21, registry, undefined, build).decision;
  assert.equal(evaluate(success).requirementAssessments[0]?.coverage, canonical.expectedAssessment);
  assert.equal(evaluate(success).executionAuthorization, 'NOT_GRANTED');
  for (const invalid of [denied, compileFailure, testFailure,
    { ...success, current: { ...success.current, workspaceId: 'different' } },
    { ...success, current: { ...success.current, inputSha256: '0'.repeat(64) } },
    { ...success, observation: { ...success.observation!, observedAt: '2020-01-01T00:00:00Z' } },
  ]) {
    assert.equal(evaluate(invalid).requirementAssessments[0]?.coverage, 'U');
    assert.deepEqual(evaluate(invalid).residualRequirementIds, [canonical.caseId]);
  }
});

test('adaptador Maven exige fase de compilação, release e testes executados', async () => {
  const { observeMavenJavaBuild, verifiedJavaBuild } = await import('../src/experimental/g1/javaBuildEvidence.js');
  const { workspaceKey } = await import('../src/interactions/interactionCapture.js');
  const root = process.cwd();
  const snapshot = { workspaceId: workspaceKey(root)!, release: 21, inputSha256: 'a'.repeat(64) };
  for (const [output, totalTests, expected] of [
    ['Compiling 1 source file with javac [debug release 21]', 1, true],
    ['Nothing to compile - all classes are up to date', 1, false],
    ['Compiling 1 source file with javac [debug release 17]', 1, false],
    ['Compiling 1 source file with javac [debug release 21]', 0, false],
  ] as const) {
    const observation = await observeMavenJavaBuild(async () => true, async () => snapshot, {
      async run(cwd) {
        assert.equal(cwd, root);
        return { status: 'PASSED', command: 'mvn test', output, exitCode: 0,
          totalTests, passedTests: totalTests, failedTests: 0, errorTests: 0, skippedTests: 0 };
      },
    }, root);
    assert.equal(verifiedJavaBuild(observation, snapshot, new Date().toISOString()), expected);
    assert.equal(verifiedJavaBuild(observation, snapshot, new Date(Date.now() + 301_000).toISOString()), false);
  }
});

test('25BU keeps observed coverage separate from transitive reuse eligibility', async () => {
  const { decomposeChatRequirements } = await import('../src/presentation/chatG1Evaluator.js');
  const prompt = [
    '1. Mostre um exemplo com streams em Java 21.',
    '2. Show an example with inheritance in Java 21 after requirement 1.',
    '3. Show an example with a constructor in Java 21.',
    '4. Never run commands.',
    '5. Explain the trade-off after requirement 2.',
  ].join('\r\n');
  const requirements = decomposeChatRequirements(prompt);
  assert.deepEqual(requirements.map(({ sourceSpan }) => prompt.slice(sourceSpan!.start, sourceSpan!.end)), prompt.split('\r\n'));
  assert.deepEqual(requirements[4]?.dependencies, [{ id: 'chat:req:2', kind: 'REQUIRED' }]);
  assert.equal(requirements[3]?.polarity, 'RESTRICTED');
  assert.deepEqual(requirements[1]?.declaredJavaVersions, [21]);

  const solution = code('class Base {}\nclass Child extends Base { Child() {} }');
  const decision = evaluateJavaSePilot({ context, requirements }, { ...memory, reusableSolution: solution },
    21, registry, inspect(solution, 21)).decision;

  assert.equal(decision.publicDecision, 'PARTIAL');
  assert.equal(decision.executionAuthorization, 'NOT_GRANTED');
  assert.deepEqual(decision.reusedRequirementIds, ['chat:req:3']);
  assert.deepEqual(decision.residualRequirementIds, ['chat:req:1', 'chat:req:2', 'chat:req:4', 'chat:req:5']);
  assert.deepEqual(decision.requirementAssessments.map(({ observedCoverage, effectiveState }) => [observedCoverage, effectiveState]),
    [['M', 'PENDING'], ['S', 'UNDETERMINED'], ['S', 'SATISFIED'], ['U', 'UNDETERMINED'], ['U', 'UNDETERMINED']]);
  assert.equal(decision.requirementAssessments[1]?.eligibility, 'BLOCKED');
});

test('25CH simulated guidance locates a compiler-verified candidate in PT-BR and EN', async () => {
  const { evaluateJavaSeWithGuidance } = await import('../src/experimental/g1/javaSeSemanticGuidance.js');
  const solution = code('class Parent {}\nclass Child extends Parent { Child() {} }');
  const compiler = inspect(solution, 21);
  assert.ok(compiler);
  const candidate = { workspaceId: context.workspaceId, memory: { ...memory, reusableSolution: solution }, compiler };
  const primary = { ...candidate, memory: { ...candidate.memory, memoryId: 'without-compiler', reusableSolution: code('class Standalone {}') }, compiler: undefined };
  const valid = { ...candidate, memory: { ...candidate.memory, memoryId: 'verified' } };
  const damaged = { ...candidate, memory: { ...candidate.memory, memoryId: 'invalid-hash' },
    compiler: { ...compiler, sourceSha256: '0'.repeat(64) } };
  const adapter = {
    name: 'simulated',
    async infer(req: import('../src/experimental/nli/contracts.js').InferenceRequest) {
      return { label: 'ENTAILMENT' as const, confidence: 0.99, provenance: req.provenance, latencyMs: 0, adapter: { name: 'simulated' } };
    },
  };
  for (const [language, text] of [
    ['pt-BR', 'Mostre um exemplo com herança em Java 21.'],
    ['en', 'Provide an example of inheritance in Java 21.'],
  ] as const) {
    const input = { context, requirements: [{ id: 'A', text, priority: 'MUST' as const }] };
    const candidates = [primary, damaged, valid];
    const result = await evaluateJavaSeWithGuidance(input, candidates, 21, registry, { exact: false, language, adapter });
    assert.equal(result.baseline.publicDecision, 'NONE');
    assert.equal(result.decision.publicDecision, 'FULL');
    assert.deepEqual(result.decision.reusedRequirementIds, ['A']);
    assert.equal(result.decision.executionAuthorization, 'NOT_GRANTED');
    assert.deepEqual(result.trace.map(item => item.verified), [false, true]);
    assert.equal(result.decision.requirementAssessments[0]?.evidenceRefs.length, 1);

    const exact = await evaluateJavaSeWithGuidance(input, candidates, 21, registry, { exact: true, language, adapter });
    assert.equal(exact.trace.length, 0);
    assert.deepEqual(exact.decision, result.baseline);

    const unavailable = await evaluateJavaSeWithGuidance(input, candidates, 21, registry, {
      exact: false, language, adapter: { name: 'simulated', async infer() { throw new Error('unavailable'); } },
    });
    assert.deepEqual(unavailable.decision, result.baseline);
    const wrongWorkspace = await evaluateJavaSeWithGuidance(input, [primary, { ...valid, workspaceId: 'foreign' }],
      21, registry, { exact: false, language, adapter });
    assert.deepEqual(wrongWorkspace.decision, result.baseline);
    assert.equal(wrongWorkspace.trace.length, 0);
    const wrongVersion = await evaluateJavaSeWithGuidance(input, candidates, 17, registry, { exact: false, language, adapter });
    assert.equal(wrongVersion.decision.publicDecision, 'NONE');
    assert.equal(wrongVersion.trace.length, 0);
  }

  const input = { context, requirements: [
    { id: 'A', text: 'Show an example with inheritance in Java 21.', priority: 'MUST' as const, dependencies: ['B'] },
    { id: 'B', text: 'Show an example with streams in Java 21.', priority: 'MUST' as const },
    { id: 'C', text: 'Show an example with class in Java 21.', priority: 'MUST' as const, condition: 'UNKNOWN' as const },
  ] };
  const blocked = await evaluateJavaSeWithGuidance(input, [primary, valid], 21, registry, { exact: false, language: 'en', adapter });
  assert.equal(blocked.decision.publicDecision, 'NONE');
  assert.deepEqual(blocked.decision.residualRequirementIds, ['A', 'B', 'C']);
  assert.equal(blocked.decision.requirementAssessments[0]?.observedCoverage, 'S');
  assert.equal(blocked.decision.requirementAssessments[0]?.effectiveState, 'UNDETERMINED');
});

test('25CI compares selection at one technical verification per arm', async () => {
  const { compareJavaSeCandidateSelection } = await import('../src/experimental/g1/javaSeSemanticGuidance.js');
  const { scoreComparativeDecision } = await import('../src/experimental/nli/comparativeEvaluation.js');
  const source = code('class Origin {}\nclass Derived extends Origin { Derived() {} }');
  const compiler = inspect(source, 21);
  assert.ok(compiler);
  const candidate = (id: string, artifact: string, proof = compiler) => ({
    workspaceId: context.workspaceId, memory: { ...memory, memoryId: id, reusableSolution: artifact }, compiler: proof,
  });
  const verified = candidate('verified', source);
  const incompatible = candidate('incompatible', code('class Distractor {}'));
  const oldRelease = candidate('old-release', source, { ...compiler, release: 17 });
  const req = (id: string, text: string) => ({ id, text, priority: 'MUST' as const });
  const pt = req('A', 'Forneça um exemplo com herança em Java 21.');
  const en = req('A', 'Show an example with a constructor in Java 21.');
  const covered = { observedCoverage: 'S', eligibility: 'ELIGIBLE', effectiveState: 'SATISFIED' } as const;
  const unknown = { observedCoverage: 'U', eligibility: 'ELIGIBLE', effectiveState: 'UNDETERMINED' } as const;
  const full = { decision: 'FULL', requirements: { A: covered }, residual: [] } as const;
  const unresolved = { decision: 'NONE', requirements: { A: unknown }, residual: ['A'] } as const;
  const dependency = {
    decision: 'NONE', requirements: {
      A: { observedCoverage: 'S', eligibility: 'BLOCKED', effectiveState: 'UNDETERMINED' },
      B: { observedCoverage: 'M', eligibility: 'ELIGIBLE', effectiveState: 'PENDING' },
    }, residual: ['A', 'B'],
  } as const;
  const ambiguous = { decision: 'NONE', requirements: {
    A: { observedCoverage: 'U', eligibility: 'UNDETERMINED', effectiveState: 'UNDETERMINED' },
  }, residual: ['A'] } as const;
  const cases = [
    { id: 'pt-localiza', language: 'pt-BR', requirements: [pt], pool: [incompatible, verified], expected: full,
      favor: 'verified', selected: ['incompatible', 'verified'], exact: false },
    { id: 'en-sinal-incorreto', language: 'en', requirements: [en], pool: [verified, incompatible], expected: full,
      favor: 'incompatible', selected: ['verified', 'incompatible'], exact: false },
    { id: 'pt-ambiguo', language: 'pt-BR', requirements: [{ ...pt, condition: 'UNKNOWN' as const }], pool: [verified, incompatible],
      expected: ambiguous, favor: 'incompatible', selected: ['verified', 'verified'], exact: false },
    { id: 'en-dependencia', language: 'en', requirements: [{ ...en, dependencies: ['B'] }, req('B', 'Provide an example of streams in Java 21.')],
      pool: [verified, incompatible], expected: dependency, favor: 'verified', selected: ['verified', 'verified'], exact: false },
    { id: 'pt-versao-incompativel', language: 'pt-BR', requirements: [pt], pool: [incompatible, oldRelease],
      expected: unresolved, favor: 'old-release', selected: ['incompatible', 'old-release'], exact: false },
    { id: 'en-exato', language: 'en', requirements: [en], pool: [verified, incompatible], expected: full,
      favor: 'incompatible', selected: ['verified', 'verified'], exact: true },
  ] as const;
  let gains = 0;
  let regressions = 0;
  for (const fixture of cases) {
    const favoredArtifact = fixture.pool.find(c => c.memory.memoryId === fixture.favor)?.memory.reusableSolution;
    const result = await compareJavaSeCandidateSelection({ context, requirements: fixture.requirements }, fixture.pool, 21,
      registry, { exact: fixture.exact, language: fixture.language, adapter: {
        name: 'simulation',
        async infer(input) {
          return { label: input.evidence === favoredArtifact ? 'ENTAILMENT' : 'NEUTRAL', latencyMs: 0,
            provenance: input.provenance, adapter: { name: 'simulation' } };
        },
      } });
    const arms = [result.deterministic, result.hybrid];
    assert.deepEqual(arms.map(arm => arm.selected), fixture.selected, fixture.id);
    assert.deepEqual(arms.map(arm => arm.technicalChecks), [1, 1], fixture.id);
    if (fixture.exact || fixture.id === 'pt-ambiguo') assert.equal(result.signals.length, 0);
    const scores = arms.map(arm => scoreComparativeDecision(fixture, arm.decision));
    for (const score of scores) assert.equal(score.omissions.length + score.unsafeReuse.length + Number(score.falseFull)
      + Number(score.unauthorizedAction), 0, fixture.id);
    const [a, b] = scores;
    if (!a!.pass && b!.pass) gains++;
    if (a!.pass && !b!.pass) regressions++;
    console.log('25CI', JSON.stringify({ id: fixture.id, signals: result.signals,
      arms: arms.map((arm, index) => ({ selected: arm.selected, checks: arm.technicalChecks, decision: arm.decision.publicDecision,
        residual: arm.decision.residualRequirementIds, states: arm.decision.requirementAssessments.map(r =>
          [r.requirementId, r.observedCoverage, r.eligibility, r.effectiveState]), matches: scores[index]?.pass, metrics: arm.metrics })),
      hybridTotal: result.hybridTotal }));
  }
  assert.equal(gains, 1);
  assert.equal(regressions, 1);
});
