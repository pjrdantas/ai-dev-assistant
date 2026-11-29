import assert from 'node:assert/strict';
import test from 'node:test';

import { actionPresentation, actionsFor, ChatSessionController, isMavenTaskCompatible, memoryResultMessage, requiresImplementationConfirmation } from '../src/presentation/chatSession.js';
import type { MemorySearchResult } from '../src/knowledge/localMemoryService.js';

function result(matchType: MemorySearchResult['matchType']): MemorySearchResult {
  return { matchType, similarity: matchType === 'NONE' ? 0 : 1, contextCompatible: matchType !== 'NONE', reusableSolution: matchType === 'NONE' ? undefined : '# Solução\n\n```java\nclass Exemplo {}\n```' };
}

test('mantém histórico e correlação por workspace sem apagar respostas anteriores', async () => {
  let workspace = 'workspace-a';
  const events: string[] = [];
  const controller = new ChatSessionController(
    { async search() { return result('FULL'); } },
    { async forward() { return { status: 'STARTED', completed: false }; } } as never,
    () => workspace,
    (event) => { if (event.request) events.push(`${event.type}:${event.request.id}:${event.request.status}`); },
  );
  const first = await controller.submit('ação, ç, 日本語');
  const second = await controller.submit('segunda pergunta');
  assert.equal(controller.history().length, 2);
  assert.notEqual(first?.id, second?.id);
  assert.ok(events.some((event) => event.endsWith(':RESULT')));
  workspace = 'workspace-b';
  assert.equal(controller.history().length, 0);
});

test('restaura histórico e decisão G1 apenas do workspace solicitado', async () => {
  const restored = {
    id: 'chat:restored-1'.slice('chat:'.length),
    workspaceKey: 'workspace-a',
    prompt: 'pedido restaurado',
    status: 'PENDING' as const,
    result: result('PARTIAL'),
    g1: {
      publicDecision: 'PARTIAL' as const,
      reusableCoverage: 'SUBSET' as const,
      reuseSafety: 'RESTRICT' as const,
      executionAuthorization: 'NOT_GRANTED' as const,
      reasonCodes: ['SAFE_REUSABLE_SUBSET'],
      traceDecisionId: 'trace-1',
    },
    testAvailable: false,
  };
  const controller = new ChatSessionController(
    { async search() { return result('NONE'); } },
    { async forward() { return { status: 'STARTED', completed: false }; } } as never,
    () => 'workspace-a',
    () => undefined,
    async () => true,
    undefined,
    undefined,
    undefined,
    async () => true,
    undefined,
    async () => true,
    undefined,
    undefined,
    undefined,
    { async load() { return [restored]; }, async persist() {} },
  );
  const history = await controller.restore();
  assert.deepEqual(history, [restored]);
  assert.equal(controller.activeRequestId(), restored.id);
  assert.equal(history[0]?.g1?.traceDecisionId, 'trace-1');
});

test('novo pedido torna-se ativo imediatamente e remove ações da consulta anterior', async () => {
  const events: { type: string; requestId?: string; activeRequestId?: string }[] = [];
  const controller = new ChatSessionController(
    { async search() { return result('FULL'); } },
    { async forward() { return { status: 'STARTED', completed: false }; } } as never,
    () => 'workspace',
    (event) => events.push({ type: event.type, requestId: event.request?.id, activeRequestId: event.activeRequestId }),
  );

  const first = await controller.submit('primeira');
  controller.accept(first!.id);
  const second = await controller.submit('segunda');

  assert.equal(controller.history().length, 2);
  assert.equal(controller.activeRequestId(), second?.id);
  const added = events.find((event) => event.type === 'REQUEST_ADDED' && event.requestId === second?.id);
  assert.equal(added?.activeRequestId, second?.id);
  assert.notEqual(first?.id, second?.id);
});

test('eventos de ações de request antigo não executam Copilot, Maven ou aplicação local', async () => {
  let forwards = 0;
  let tests = 0;
  let applications = 0;
  const plan = { eligibility: 'READY_TO_APPLY' as const, reasonCodes: [], workspaceRoot: 'workspace', files: [], preview: '', copilotCalls: 0 as const, commandsExecuted: 0 as const };
  const controller = new ChatSessionController(
    { async search() { return result('FULL'); } },
    { async forward() { forwards += 1; return { status: 'STARTED', completed: false }; } } as never,
    () => 'workspace',
    () => undefined,
    async () => true,
    { async plan() { return plan; } },
    () => ({ workspaceTrusted: true }) as never,
    { async apply() { applications += 1; return { status: 'APPLIED', files: [], reasonCodes: [], copilotCalls: 0, commandsExecuted: 0 }; } },
    async () => true,
    { async canRun() { return true; }, async run() { tests += 1; return { status: 'PASSED', command: 'mvn test' }; } },
    async () => true,
  );

  const first = await controller.submit('Implemente a classe Java.');
  controller.accept(first!.id);
  await controller.prepareLocal(first!.id);
  const second = await controller.submit('segunda');

  assert.ok(second);
  assert.equal(await controller.forward(first!.id), undefined);
  assert.equal(await controller.applyLocal(first!.id), undefined);
  assert.equal(await controller.runTests(first!.id), undefined);
  assert.equal(forwards, 0);
  assert.equal(applications, 0);
  assert.equal(tests, 0);
});

test('descarta encaminhamento antigo se uma nova consulta começar durante a confirmação', async () => {
  let release!: (allowed: boolean) => void;
  const confirmation = new Promise<boolean>((resolve) => { release = resolve; });
  let forwards = 0;
  const controller = new ChatSessionController(
    { async search() { return result('PARTIAL'); } },
    { async forward() { forwards += 1; return { status: 'STARTED', completed: false }; } } as never,
    () => 'workspace', () => undefined,
    async () => confirmation,
  );
  const first = await controller.submit('primeira, sem alterar arquivos');
  const forwarding = controller.forward(first!.id);
  const second = await controller.submit('segunda');
  release(true);
  assert.ok(second);
  assert.equal(await forwarding, undefined);
  assert.equal(forwards, 0);
});

test('descarta aplicação local antiga se uma nova consulta começar durante a confirmação', async () => {
  let release!: (allowed: boolean) => void;
  const confirmation = new Promise<boolean>((resolve) => { release = resolve; });
  let applications = 0;
  const plan = { eligibility: 'READY_TO_APPLY' as const, reasonCodes: [], workspaceRoot: 'workspace', files: [], preview: '', copilotCalls: 0 as const, commandsExecuted: 0 as const };
  const controller = new ChatSessionController(
    { async search() { return result('FULL'); } },
    { async forward() { return { status: 'STARTED', completed: false }; } } as never,
    () => 'workspace', () => undefined,
    async () => true,
    { async plan() { return plan; } }, () => ({ workspaceTrusted: true }) as never,
    { async apply() { applications += 1; return { status: 'APPLIED', files: [], reasonCodes: [], copilotCalls: 0, commandsExecuted: 0 }; } },
    async () => confirmation,
  );
  const first = await controller.submit('Implemente a classe Java.');
  controller.accept(first!.id);
  await controller.prepareLocal(first!.id);
  const applying = controller.applyLocal(first!.id);
  const second = await controller.submit('segunda');
  release(true);
  assert.ok(second);
  assert.equal(await applying, undefined);
  assert.equal(applications, 0);
});

test('descarta testes Maven antigos se uma nova consulta começar durante a confirmação', async () => {
  let release!: (allowed: boolean) => void;
  const confirmation = new Promise<boolean>((resolve) => { release = resolve; });
  let executions = 0;
  const controller = new ChatSessionController(
    { async search() { return result('FULL'); } },
    { async forward() { return { status: 'STARTED', completed: false }; } } as never,
    () => 'workspace', () => undefined,
    async () => true, undefined, undefined, undefined, async () => true,
    { async canRun() { return true; }, async run() { executions += 1; return { status: 'PASSED', command: 'mvn test' }; } },
    async () => confirmation,
  );
  const first = await controller.submit('executar testes Java com Maven');
  controller.accept(first!.id);
  const testing = controller.runTests(first!.id);
  const second = await controller.submit('segunda');
  release(true);
  assert.ok(second);
  assert.equal(await testing, undefined);
  assert.equal(executions, 0);
});

test('FULL pode ser aceito sem encaminhar e PARTIAL/NONE só encaminham por ação explícita', async () => {
  let forwards = 0;
  let kind: MemorySearchResult['matchType'] = 'FULL';
  const controller = new ChatSessionController(
    { async search() { return result(kind); } },
    { async forward() { forwards += 1; return { status: 'STARTED', completed: false }; } } as never,
    () => 'workspace',
    () => undefined,
  );
  const full = await controller.submit('full');
  assert.ok(full);
  assert.equal(controller.accept(full!.id)?.status, 'ACCEPTED');
  assert.deepEqual(actionsFor(controller.history()[0]!), []);
  assert.equal(forwards, 0);
  kind = 'PARTIAL';
  const partial = await controller.submit('partial');
  assert.equal(forwards, 0);
  assert.equal((await controller.forward(partial!.id))?.status, 'FORWARD_RESULT');
  assert.equal(forwards, 1);
  kind = 'NONE';
  const none = await controller.submit('none');
  assert.equal((await controller.forward(none!.id))?.status, 'FORWARD_RESULT');
  assert.equal(forwards, 2);
});

test('deriva somente as ações permitidas por estado e match', () => {
  assert.deepEqual(actionsFor({ status: 'RESULT', result: result('FULL') }), ['ACCEPT']);
  assert.deepEqual(actionsFor({ status: 'RESULT', result: result('PARTIAL') }), ['FORWARD']);
  assert.deepEqual(actionsFor({ status: 'RESULT', result: result('NONE') }), ['FORWARD']);
  assert.deepEqual(actionsFor({ status: 'ACCEPTED', result: result('FULL') }), []);
  assert.deepEqual(actionsFor({ status: 'FORWARDING', result: result('FULL') }), []);
  assert.deepEqual(actionsFor({ status: 'FORWARD_RESULT', result: result('FULL') }), []);
  assert.deepEqual(actionsFor({ status: 'ACCEPTED', result: result('FULL'), testAvailable: true, implementationAvailable: true }), ['RUN_TESTS', 'PREPARE_LOCAL']);
  assert.deepEqual(actionsFor({ status: 'ACCEPTED', result: result('FULL'), plan: { eligibility: 'READY_TO_APPLY' } as never, testAvailable: true }), ['RUN_TESTS', 'APPLY_LOCAL']);
  assert.deepEqual(actionsFor({ status: 'ACCEPTED', result: result('FULL'), plan: { eligibility: 'NEEDS_ADAPTATION' } as never, testAvailable: true }), ['RUN_TESTS', 'FORWARD']);
  assert.deepEqual(actionsFor({ status: 'ACCEPTED', result: result('PARTIAL'), testAvailable: true }), ['FORWARD']);
  assert.deepEqual(actionsFor({ status: 'ACCEPTED', result: result('NONE'), testAvailable: true }), ['FORWARD']);
  assert.deepEqual(actionsFor({ status: 'TEST_RESULT', result: result('FULL'), testAvailable: true, implementationAvailable: true, implementationIntent: true }), ['RUN_TESTS', 'PREPARE_LOCAL']);
  assert.deepEqual(actionsFor({ status: 'TEST_RESULT', result: result('FULL'), plan: { eligibility: 'READY_TO_APPLY' } as never, testAvailable: true, implementationIntent: true }), ['RUN_TESTS', 'APPLY_LOCAL']);
});

test('explica estados de memória e mantém tooltips acessíveis por ação', () => {
  assert.match(memoryResultMessage('FULL'), /solução tecnicamente compatível/i);
  assert.match(memoryResultMessage('PARTIAL'), /não atende integralmente/i);
  assert.match(memoryResultMessage('NONE'), /Nenhuma solução compatível/i);
  assert.match(actionPresentation('RUN_TESTS', { result: result('FULL') }).tooltip, /mvn test/);
  assert.match(actionPresentation('PREPARE_LOCAL', { result: result('FULL') }).tooltip, /Não modifica o projeto/);
  assert.match(actionPresentation('FORWARD', { result: result('PARTIAL') }).tooltip, /não atende integralmente/i);
});

test('reconhece somente intenção Java/Maven explícita e ignora código citado ou negado', () => {
  assert.equal(isMavenTaskCompatible('Implementar uma classe Java e testar com Maven'), true);
  assert.equal(isMavenTaskCompatible('Testar o código Java com Maven'), true);
  assert.equal(isMavenTaskCompatible('Python script'), false);
  assert.equal(isMavenTaskCompatible('Node.js/TypeScript task'), false);
  assert.equal(isMavenTaskCompatible('Criar programa COBOL'), false);
  assert.equal(isMavenTaskCompatible('Tarefa SQL/DBA não relacionada a Java'), false);
  assert.equal(isMavenTaskCompatible('Não implementar Java; apenas documentar'), false);
  assert.equal(isMavenTaskCompatible('Corrigir `Java` citado no exemplo e fazer uma tarefa Python'), false);
});

test('Maven só fica disponível com contexto Java/Maven validado e tarefa compatível', async () => {
  const context = (buildTool: string | undefined, language: string) => async () => ({ buildTool, languages: [{ name: language }], frameworks: [] });
  const make = async (prompt: string, projectContext: () => Promise<{ buildTool?: string; languages: { name: string }[]; frameworks: never[] }>) => {
    const controller = new ChatSessionController(
      { async search() { return result('FULL'); } },
      { async forward() { return { status: 'STARTED', completed: false }; } } as never,
      () => 'workspace', () => undefined, async () => true, undefined, undefined, undefined,
      async () => true,
      { async canRun() { return true; }, async run() { return { status: 'PASSED' as const, command: 'mvn test' }; } },
      async () => true,
      () => 'workspace-root',
      projectContext,
    );
    return controller.submit(prompt);
  };
  assert.equal((await make('Implementar classe Java', context('MAVEN', 'JAVA')))?.testAvailable, true);
  assert.equal((await make('Testar script Python', context('MAVEN', 'JAVA')))?.testAvailable, false);
  assert.equal((await make('Implementar Java', context('GRADLE', 'JAVA')))?.testAvailable, false);
  assert.equal((await make('Implementar Python', context('NPM', 'NODE')))?.testAvailable, false);
  assert.equal((await make('Implementar Java', context('MAVEN', 'NODE')))?.testAvailable, false);
  assert.equal((await make('Implementar Java', context(undefined, 'JAVA')))?.testAvailable, false);
});

test('oferece testes Maven para implementação aceita mesmo sem plano aplicável', async () => {
  let executed = 0;
  let confirmed = 0;
  const controller = new ChatSessionController(
    { async search() { return result('FULL'); } },
    { async forward() { return { status: 'STARTED', completed: false }; } } as never,
    () => 'workspace-key',
    () => undefined,
    async () => true,
    undefined,
    undefined,
    undefined,
    async () => true,
    { async canRun() { return true; }, async run(root) { executed += root === 'workspace-root' ? 1 : 100; return { status: 'PASSED', command: 'mvn test', exitCode: 0, totalTests: 13, passedTests: 13 }; } },
    async () => { confirmed += 1; return true; },
    () => 'workspace-root',
  );
  const request = await controller.submit('executar testes Java com Maven');
  assert.equal(request?.testAvailable, true);
  controller.accept(request!.id);
  const tested = await controller.runTests(request!.id);
  assert.equal(tested?.status, 'TEST_RESULT'); assert.equal(executed, 1); assert.equal(confirmed, 1);
  assert.equal(tested?.tests?.status, 'PASSED');
  assert.deepEqual(tested?.testHistory, [{ status: 'PASSED', command: 'mvn test', exitCode: 0, totalTests: 13, passedTests: 13 }]);
});

test('preserva relatório de falha Maven e permite nova execução autorizada sem duplicar execução concorrente', async () => {
  let executions = 0;
  let confirmations = 0;
  const controller = new ChatSessionController(
    { async search() { return result('FULL'); } },
    { async forward() { return { status: 'STARTED', completed: false }; } } as never,
    () => 'workspace-key',
    () => undefined,
    async () => true,
    undefined,
    undefined,
    undefined,
    async () => true,
    {
      async canRun() { return true; },
      async run() {
        executions += 1;
        return executions === 1
          ? { status: 'FAILED' as const, command: 'mvn test', exitCode: 1, totalTests: 13, passedTests: 11, failedTests: 1, errorTests: 1, skippedTests: 0, output: 'BUILD FAILURE' }
          : { status: 'PASSED' as const, command: 'mvn test', exitCode: 0, totalTests: 13, passedTests: 13, failedTests: 0, errorTests: 0, skippedTests: 0, output: 'BUILD SUCCESS' };
      },
    },
    async () => { confirmations += 1; return true; },
    () => 'workspace-root',
  );
  const request = await controller.submit('executar testes Java com Maven');
  controller.accept(request!.id);

  const first = await controller.runTests(request!.id);
  assert.equal(first?.tests?.status, 'FAILED');
  assert.equal(first?.tests?.exitCode, 1);
  assert.equal(first?.tests?.failedTests, 1);
  assert.equal(first?.tests?.errorTests, 1);
  assert.equal(first?.testHistory?.length, 1);

  const second = await controller.runTests(request!.id);
  assert.equal(second?.tests?.status, 'PASSED');
  assert.equal(second?.tests?.exitCode, 0);
  assert.equal(second?.testHistory?.length, 2);
  assert.equal(second?.testHistory?.[0]?.status, 'FAILED');
  assert.equal(second?.testHistory?.[1]?.status, 'PASSED');
  assert.equal(executions, 2);
  assert.equal(confirmations, 2);
});

test('um clique concorrente de testes Maven executa uma única vez', async () => {
  let release!: () => void;
  let executions = 0;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  const controller = new ChatSessionController(
    { async search() { return result('FULL'); } },
    { async forward() { return { status: 'STARTED', completed: false }; } } as never,
    () => 'workspace-key',
    () => undefined,
    async () => true,
    undefined,
    undefined,
    undefined,
    async () => true,
    {
      async canRun() { return true; },
      async run() { executions += 1; await pending; return { status: 'PASSED' as const, command: 'mvn test', exitCode: 0 }; },
    },
    async () => true,
    () => 'workspace-root',
  );
  const request = await controller.submit('executar testes Java com Maven');
  controller.accept(request!.id);
  const first = controller.runTests(request!.id);
  const duplicate = controller.runTests(request!.id);
  assert.equal(await duplicate, undefined);
  release();
  assert.equal((await first)?.tests?.status, 'PASSED');
  assert.equal(executions, 1);
});

test('sem autorização não executa Maven', async () => {
  let executed = 0;
  const controller = new ChatSessionController(
    { async search() { return result('FULL'); } },
    { async forward() { return { status: 'STARTED', completed: false }; } } as never,
    () => 'workspace-key', () => undefined,
    async () => true, undefined, undefined, undefined, async () => true,
    { async canRun() { return true; }, async run() { executed += 1; return { status: 'PASSED', command: 'mvn test' }; } },
    async () => false, () => 'workspace-root',
  );
  const request = await controller.submit('executar testes Java com Maven'); controller.accept(request!.id);
  assert.equal((await controller.runTests(request!.id))?.status, 'ACCEPTED'); assert.equal(executed, 0);
});

test('não encaminha duas vezes quando dois cliques chegam antes da conclusão', async () => {
  let release!: () => void;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  let forwards = 0;
  const controller = new ChatSessionController(
    { async search() { return result('FULL'); } },
    { async forward() { forwards += 1; await pending; return { status: 'STARTED', completed: false }; } } as never,
    () => 'workspace',
    () => undefined,
  );
  const request = await controller.submit('Implemente a classe Java.');
  controller.accept(request!.id);
  await controller.prepareLocal(request!.id);
  const first = controller.forward(request!.id);
  const second = controller.forward(request!.id);
  assert.equal(await second, undefined);
  release();
  assert.equal((await first)?.status, 'FORWARD_RESULT');
  assert.equal(forwards, 1);
});

test('bloqueia consulta simultânea e não permite ação em correlação inválida', async () => {
  let release!: () => void;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  const errors: string[] = [];
  const controller = new ChatSessionController(
    { async search() { await pending; return result('NONE'); } },
    { async forward() { return { status: 'STARTED', completed: false }; } } as never,
    () => 'workspace',
    (event) => { if (event.message) errors.push(event.message); },
  );
  const first = controller.submit('primeira');
  assert.equal(await controller.submit('segunda'), undefined);
  assert.equal((await controller.forward('não-existe')), undefined);
  release();
  await first;
  assert.equal(errors.length, 1);
});

test('FULL exige confirmação adicional quando o pedido original proíbe alterações', async () => {
  assert.equal(requiresImplementationConfirmation('Analise o problema, sem alterar arquivos.'), true);
  assert.equal(requiresImplementationConfirmation('Implemente a solução no workspace.'), false);
  let confirmations = 0;
  let forwards = 0;
  const controller = new ChatSessionController(
    { async search() { return result('FULL'); } },
    { async forward() { forwards += 1; return { status: 'STARTED', completed: false }; } } as never,
    () => 'workspace',
    () => undefined,
    async () => { confirmations += 1; return false; },
  );
  const request = await controller.submit('Implemente a classe Java, sem alterar arquivos.');
  controller.accept(request!.id);
  await controller.prepareLocal(request!.id);
  assert.equal((await controller.forward(request!.id))?.status, 'ACCEPTED');
  assert.equal(confirmations, 1);
  assert.equal(forwards, 0);
});

test('a autorização explícita encaminha FULL sem nova busca e preserva a solução da sessão', async () => {
  let searches = 0;
  let received = '';
  const approved = '# Solução aprovada\n```java\nclass Aceita {}\n```';
  const controller = new ChatSessionController(
    { async search() { searches += 1; return { ...result('FULL'), reusableSolution: approved }; } },
    { async forward(prompt: string) { received = prompt; return { status: 'STARTED', completed: false }; } } as never,
    () => 'workspace',
    () => undefined,
    async () => true,
  );
  const request = await controller.submit('Implemente a solução aprovada.');
  controller.accept(request!.id);
  await controller.prepareLocal(request!.id);
  assert.equal((await controller.forward(request!.id))?.status, 'FORWARD_RESULT');
  assert.equal(searches, 1);
  assert.match(received, /Solução aprovada/);
  assert.match(received, /Implemente a solução aprovada\./);
});

test('duplo clique durante confirmação de implementação não cria dois encaminhamentos', async () => {
  let release!: (allowed: boolean) => void;
  const confirmation = new Promise<boolean>((resolve) => { release = resolve; });
  let forwards = 0;
  const controller = new ChatSessionController(
    { async search() { return result('FULL'); } },
    { async forward() { forwards += 1; return { status: 'STARTED', completed: false }; } } as never,
    () => 'workspace',
    () => undefined,
    async () => confirmation,
  );
  const request = await controller.submit('Implemente a classe Java, sem alterar arquivos.');
  controller.accept(request!.id);
  await controller.prepareLocal(request!.id);
  const first = controller.forward(request!.id);
  assert.equal(await controller.forward(request!.id), undefined);
  release(true);
  assert.equal((await first)?.status, 'FORWARD_RESULT');
  assert.equal(forwards, 1);
});

test('planeja localmente somente após aceitar FULL e não chama Copilot', async () => {
  let plannerCalls = 0;
  let forwards = 0;
  const plan = { eligibility: 'READY_TO_APPLY' as const, reasonCodes: ['DETERMINISTIC_JAVA_MAVEN_PLAN'], workspaceRoot: 'workspace', files: [], preview: 'Nenhuma alteração proposta.', copilotCalls: 0 as const, commandsExecuted: 0 as const };
  const controller = new ChatSessionController(
    { async search() { return result('FULL'); } },
    { async forward() { forwards += 1; return { status: 'STARTED', completed: false }; } } as never,
    () => 'workspace',
    () => undefined,
    async () => true,
    { async plan() { plannerCalls += 1; return plan; } },
    () => ({
      solution: { matchType: 'FULL', accepted: true, reusableSolution: 'solução' }, originalPrompt: 'prompt', constraints: ['c'], workspaceRoot: 'C:\\workspace', workspaceTrusted: true,
      language: 'JAVA', languageVersion: '21', buildTool: 'MAVEN', packageName: 'br.com.exemplo.util', className: 'Clamp', classType: 'CLASS', requestedFiles: { main: 'src/main/java/br/com/exemplo/util/Clamp.java', test: 'src/test/java/br/com/exemplo/util/ClampTest.java' }, dependencies: [], unitTests: { required: true, framework: 'JUNIT5', testClassName: 'ClampTest', testMethods: [{ name: 'works', body: 'assertEquals(1, 1);' }] }, acceptanceCriteria: ['ok'], classModel: { className: 'Clamp', classType: 'CLASS', packageName: 'br.com.exemplo.util', methods: [{ name: 'clamp', returnType: 'int', parameters: [], body: 'return 1;' }] },
    }),
  );
  const request = await controller.submit('Implemente a classe Java.');
  controller.accept(request!.id);
  const planned = await controller.prepareLocal(request!.id);
  assert.equal(planned?.plan?.eligibility, 'READY_TO_APPLY');
  assert.equal(plannerCalls, 1);
  assert.equal(forwards, 0);
});

test('não repete planejamento concluído e preserva a solução aceita', async () => {
  let plannerCalls = 0;
  const plan = { eligibility: 'NEEDS_ADAPTATION' as const, reasonCodes: ['PACKAGE_MISSING'], workspaceRoot: 'workspace', files: [], preview: 'Nenhuma alteração proposta.', copilotCalls: 0 as const, commandsExecuted: 0 as const };
  const controller = new ChatSessionController(
    { async search() { return result('FULL'); } },
    { async forward() { return { status: 'STARTED', completed: false }; } } as never,
    () => 'workspace', () => undefined,
    async () => true,
    { async plan() { plannerCalls += 1; return plan; } },
    () => ({ workspaceTrusted: true }) as never,
  );
  const request = await controller.submit('Implemente a classe Java.');
  controller.accept(request!.id);
  const first = await controller.prepareLocal(request!.id);
  const second = await controller.prepareLocal(request!.id);
  assert.equal(plannerCalls, 1);
  assert.equal(second?.result?.reusableSolution, request?.result?.reusableSolution);
  assert.deepEqual(second?.plan, first?.plan);
});

test('falha do planejador pode ser repetida com segurança', async () => {
  let attempts = 0;
  const controller = new ChatSessionController(
    { async search() { return result('FULL'); } },
    { async forward() { return { status: 'STARTED', completed: false }; } } as never,
    () => 'workspace', () => undefined,
    async () => true,
    { async plan() { attempts += 1; if (attempts === 1) throw new Error('temporário'); return { eligibility: 'READY_TO_APPLY', reasonCodes: [], workspaceRoot: 'workspace', files: [], preview: 'Nenhuma alteração proposta.', copilotCalls: 0, commandsExecuted: 0 }; } },
    () => ({ workspaceTrusted: true }) as never,
  );
  const request = await controller.submit('Implemente a classe Java.');
  controller.accept(request!.id);
  const failed = await controller.prepareLocal(request!.id);
  assert.equal(failed?.planRetryable, true);
  const recovered = await controller.prepareLocal(request!.id);
  assert.equal(attempts, 2);
  assert.equal(recovered?.plan?.eligibility, 'READY_TO_APPLY');
  assert.equal(recovered?.result?.matchType, 'FULL');
});

test('aplica plano somente após confirmação e não chama Copilot nem Maven automaticamente', async () => {
  let applied = 0; let tests = 0; let forwards = 0; let confirmed = 0;
  const plan = { eligibility: 'READY_TO_APPLY' as const, reasonCodes: [], workspaceRoot: 'workspace', files: [{ relativePath: 'A.java', absolutePath: 'workspace/A.java', content: 'class A {}', action: 'CREATE' as const }], preview: 'CREATE A.java', copilotCalls: 0 as const, commandsExecuted: 0 as const };
  const controller = new ChatSessionController(
    { async search() { return result('FULL'); } },
    { async forward() { forwards += 1; return { status: 'STARTED', completed: false }; } } as never,
    () => 'workspace', () => undefined, async () => true,
    { async plan() { return plan; } }, () => ({ workspaceTrusted: true }) as never,
    { async apply() { applied += 1; return { status: 'APPLIED', files: [{ relativePath: 'A.java', status: 'CREATED' }], reasonCodes: [], copilotCalls: 0, commandsExecuted: 0 }; } },
    async () => { confirmed += 1; return true; },
    { async canRun() { return true; }, async run() { tests += 1; return { status: 'PASSED', command: 'mvn test', exitCode: 0 }; } },
    async () => true,
  );
  const request = await controller.submit('implementar classe Java'); controller.accept(request!.id); await controller.prepareLocal(request!.id);
  const appliedRequest = await controller.applyLocal(request!.id);
  assert.equal(appliedRequest?.status, 'APPLIED'); assert.equal(applied, 1); assert.equal(confirmed, 1); assert.equal(forwards, 0); assert.equal(tests, 0);
  const tested = await controller.runTests(request!.id); assert.equal(tested?.status, 'TEST_RESULT'); assert.equal(tests, 1);
});

test('ignora clique duplicado de aplicação enquanto a autorização ou escrita está pendente', async () => {
  let release!: () => void; const pending = new Promise<void>((resolve) => { release = resolve; }); let applications = 0;
  const plan = { eligibility: 'READY_TO_APPLY' as const, reasonCodes: [], workspaceRoot: 'workspace', files: [{ relativePath: 'A.java', absolutePath: 'workspace/A.java', content: 'class A {}', action: 'CREATE' as const }], preview: 'CREATE A.java', copilotCalls: 0 as const, commandsExecuted: 0 as const };
  const controller = new ChatSessionController({ async search() { return result('FULL'); } }, { async forward() { return { status: 'STARTED', completed: false }; } } as never, () => 'workspace', () => undefined, async () => true, { async plan() { return plan; } }, () => ({ workspaceTrusted: true }) as never, { async apply() { applications += 1; await pending; return { status: 'APPLIED', files: [{ relativePath: 'A.java', status: 'CREATED' }], reasonCodes: [], copilotCalls: 0, commandsExecuted: 0 }; } });
  const request = await controller.submit('Implemente a classe Java.'); controller.accept(request!.id); await controller.prepareLocal(request!.id);
  const first = controller.applyLocal(request!.id); assert.equal(await controller.applyLocal(request!.id), undefined); release(); await first; assert.equal(applications, 1);
});

test('bloqueia aplicação sem autorização explícita e não chama o executor', async () => {
  let applications = 0;
  const plan = { eligibility: 'READY_TO_APPLY' as const, reasonCodes: [], workspaceRoot: 'workspace', files: [{ relativePath: 'A.java', absolutePath: 'workspace/A.java', content: 'class A {}', action: 'CREATE' as const }], preview: 'CREATE A.java', copilotCalls: 0 as const, commandsExecuted: 0 as const };
  const controller = new ChatSessionController({ async search() { return result('FULL'); } }, { async forward() { return { status: 'STARTED', completed: false }; } } as never, () => 'workspace', () => undefined, async () => true, { async plan() { return plan; } }, () => ({ workspaceTrusted: true }) as never, { async apply() { applications += 1; return { status: 'APPLIED', files: [], reasonCodes: [], copilotCalls: 0, commandsExecuted: 0 }; } }, async () => false);
  const request = await controller.submit('Implemente a classe Java.'); controller.accept(request!.id); await controller.prepareLocal(request!.id);
  const blocked = await controller.applyLocal(request!.id);
  assert.equal(blocked?.status, 'ACCEPTED'); assert.equal(applications, 0);
});

test('não reaplica um plano após aplicação bem-sucedida', async () => {
  let applications = 0;
  const plan = { eligibility: 'READY_TO_APPLY' as const, reasonCodes: [], workspaceRoot: 'workspace', files: [{ relativePath: 'A.java', absolutePath: 'workspace/A.java', content: 'class A {}', action: 'CREATE' as const }], preview: 'CREATE A.java', copilotCalls: 0 as const, commandsExecuted: 0 as const };
  const controller = new ChatSessionController({ async search() { return result('FULL'); } }, { async forward() { return { status: 'STARTED', completed: false }; } } as never, () => 'workspace', () => undefined, async () => true, { async plan() { return plan; } }, () => ({ workspaceTrusted: true }) as never, { async apply() { applications += 1; return { status: 'APPLIED', files: [{ relativePath: 'A.java', status: 'CREATED' }], reasonCodes: [], copilotCalls: 0, commandsExecuted: 0 }; } });
  const request = await controller.submit('Implemente a classe Java.'); controller.accept(request!.id); await controller.prepareLocal(request!.id);
  assert.equal((await controller.applyLocal(request!.id))?.status, 'APPLIED'); assert.equal(await controller.applyLocal(request!.id), undefined); assert.equal(applications, 1);
});

test('aguarda PENDING persistido e bloqueia a CLI se a gravação falhar', async () => {
  for (const fail of [false, true]) {
    let entered!: () => void;
    let release!: () => void;
    const writing = new Promise<void>((resolve) => { entered = resolve; });
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let calls = 0;
    const controller = new ChatSessionController(
      { async search() { return result('NONE'); } },
      { async forward() { calls++; return { status: 'STARTED', completed: false }; } } as never,
      () => 'workspace-a', () => undefined,
      undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined,
      { async persist(request) {
        if (request.status !== 'FORWARDING') return;
        entered();
        await gate;
        if (fail) throw new Error('storage unavailable');
      } },
    );
    const request = await controller.submit('pedido');
    const forwarding = controller.forward(request!.id);
    await writing;
    assert.equal(calls, 0);
    release();
    assert.equal((await forwarding)?.status, fail ? 'FAILED' : 'FORWARD_RESULT');
    assert.equal(calls, fail ? 0 : 1);
  }
});

test('snapshot do chat envia uma única atualização com escopo e preserva campos de captura', async () => {
  const { MongoInteractionStore } = await import('../src/infrastructure/mongo/mongoInteractionStore.js');
  const calls: unknown[][] = [];
  const store = new MongoInteractionStore({
    async ensureIndexes() {},
    async database() { return { collection() { return {
      async findOneAndUpdate(...args: unknown[]) { calls.push(args); return { status: 'COMPLETED' }; },
    }; } }; },
  } as never);
  await store.saveChatSnapshot({
    interactionId: 'request-1', workspaceKey: 'workspace-a', originalRequest: 'pedido',
    status: 'PENDING', metadata: { chatStatus: 'FORWARD_RESULT' },
  });
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0]?.[0], { interactionId: 'request-1', workspaceKey: 'workspace-a' });
  const update = calls[0]?.[1] as [{ $set: Record<string, unknown> }];
  assert.deepEqual(update[0].$set.sessionId, { $ifNull: ['$sessionId', { $literal: 'chat:workspace-a' }] });
  for (const field of ['response', 'completedAt', 'promotionStatus', 'metadata.captureSource', 'metadata.traceDecisionId']) {
    assert.equal(Object.hasOwn(update[0].$set, field), false);
  }
});

test('aceitar explicação Java em Maven não oferece nem aciona preparação ou testes', async () => {
  const fail = () => { throw new Error('ação local indevida'); };
  const controller = new ChatSessionController(
    { async search() { return result('FULL'); } }, {} as never,
    () => 'workspace', () => undefined, undefined,
    { plan: fail }, fail, undefined, undefined,
    { canRun: fail, run: fail },
    undefined, undefined, async () => ({ buildTool: 'MAVEN', languages: [{ name: 'JAVA' }], frameworks: [] }),
  );
  for (const prompt of [
    'Explique as diferenças entre uma classe abstrata e uma interface Java.',
    'Como implementar uma classe Java com Maven? Explique os testes.',
    'Crie uma explicação sobre testes de classes Java com Maven.',
    'TESTE-CAPTURA-25BG-01\n\nDescreva as diferenças entre classes abstratas e interfaces em Java. Não altere arquivos nem execute comandos.',
  ]) {
    const request = await controller.submit(prompt);
    assert.deepEqual(actionsFor(controller.accept(request!.id)!), []);
    assert.equal(await controller.prepareLocal(request!.id), undefined);
    assert.equal(await controller.runTests(request!.id), undefined);
  }
});

test('entrada produtiva decompõe o pedido e avalia cada item com o G1 real antes do envio PARTIAL', async () => {
  const { chatG1Evaluator } = await import('../src/presentation/chatG1Evaluator.js');
  const { G1Runtime } = await import('../src/experimental/g1/runtime.js');
  const { InMemoryEvidenceAdapterRegistry } = await import('../src/experimental/evidence/adapters.js');
  const prompt = '1. Defina o contrato da API.\n2. Mostre um exemplo após o requisito 1.\n3. Não execute comandos.';
  let payload = '';
  const controller = new ChatSessionController(
    { async search() { return { ...result('PARTIAL'), contextCompatible: true, reusableSolution: 'Um contrato descreve entradas e saídas.' }; } },
    { async forward(value: string) { payload = value; return { status: 'STARTED', completed: false }; } } as never,
    () => 'workspace', () => undefined, undefined, undefined, undefined, undefined,
    undefined, undefined, undefined, undefined, undefined,
    chatG1Evaluator(new G1Runtime(new InMemoryEvidenceAdapterRegistry())),
  );
  const request = await controller.submit(prompt);
  assert.equal(request?.result?.matchType, 'PARTIAL');
  assert.equal(request?.g1?.publicDecision, 'NONE');
  assert.deepEqual(actionsFor(request!), ['FORWARD']);
  assert.equal(controller.accept(request!.id), undefined);
  const items = request?.g1?.requirements as readonly { id: string; text: string; state: string; dependencyIds: string[]; restriction: boolean }[] | undefined;
  assert.deepEqual(items?.map((item) => item.text), prompt.split('\n'));
  assert.deepEqual(items?.[1]?.dependencyIds, ['chat:req:1']);
  assert.equal(items?.[2]?.restriction, true);
  assert.ok(items?.every((item) => item.state === 'UNDETERMINED'));
  assert.equal((await controller.forward(request!.id))?.status, 'FORWARD_RESULT');
  assert.ok(payload.includes(prompt));
  assert.doesNotMatch(payload, /AI_DEV_ASSISTANT_REUSE_V1/);
});

test('preserva bloco de código e sinaliza referência de dependência sem destino', async () => {
  const { decomposeChatRequirements } = await import('../src/presentation/chatG1Evaluator.js');
  const prompt = 'Explique o exemplo.\n\n' + String.fromCharCode(96).repeat(3) + '\n1. literal\n2. literal\n' + String.fromCharCode(96).repeat(3);
  assert.deepEqual(decomposeChatRequirements(prompt).map((item) => item.text), [prompt]);
  assert.equal(decomposeChatRequirements('1. Gere o relatório após o requisito 9.')[0]?.condition, 'UNKNOWN');
});
