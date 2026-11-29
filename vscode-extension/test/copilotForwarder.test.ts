import assert from 'node:assert/strict';
import test from 'node:test';
import { AI_DEV_ASSISTANT_MODE, CopilotForwarder, prepareCopilotPrompt, WINDOWS_COMMAND_LINE_LIMIT, windowsCommandLineLength } from '../src/copilot/copilotForwarder.js';

test('envia o prompt completo como argumento da CLI e mantém o workspace', async () => {
  let request: { command: string; args: readonly string[]; cwd: string; shell: false; env?: NodeJS.ProcessEnv } | undefined;
  const outcome = await new CopilotForwarder({
    workspacePath: 'C:\\workspace',
    command: 'C:\\VS Code\\Code.exe',
    executor: async (received) => { request = received; return { exitCode: 0 }; },
  }).forward('pedido "com aspas"\nlinha 2 — ação');

  assert.equal(outcome.status, 'STARTED');
  assert.deepEqual(request?.args, ['chat', '--reuse-window', '--mode', AI_DEV_ASSISTANT_MODE, 'pedido "com aspas"\nlinha 2 — ação']);
  assert.equal(request?.command, 'C:\\VS Code\\Code.exe');
  assert.equal(request?.cwd, 'C:\\workspace');
  assert.equal(request?.shell, false);
  assert.equal(request?.env, undefined);
});

test('mede linha de comando Windows incluindo aspas, barras, unicode e terminador', () => {
  const base = windowsCommandLineLength('C:\\VS Code\\Code.exe', ['chat', '--reuse-window']);
  const decorated = windowsCommandLineLength('C:\\VS Code\\Code.exe', ['chat', 'ação "x" \\\\']);
  assert.ok(decorated > base);
  assert.ok(windowsCommandLineLength('x.exe', ['x'.repeat(32_760)]) > WINDOWS_COMMAND_LINE_LIMIT);
});

test('preserva caracteres especiais em argumento único, sem shell nem stdin', async () => {
  const calls: Array<{ command: string; args: readonly string[]; cwd: string; shell: false }> = [];
  const forwarder = new CopilotForwarder({
    workspacePath: 'C:\\workspace',
    command: 'C:\\VS Code\\Code.exe',
    executor: async (request) => { calls.push(request); return { exitCode: 0 }; },
  });

  assert.equal(calls.length, 0);
  const prompt = 'Pedido: "aspas", %PATH%, & | ^ () \\ e quebra\r\n漢字 — ação';
  const outcome = await forwarder.forward(prompt);
  assert.equal(outcome.status, 'STARTED');
  assert.equal(outcome.completed, false);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0]?.args, ['chat', '--reuse-window', '--mode', AI_DEV_ASSISTANT_MODE, prompt]);
  assert.equal(calls[0]?.cwd, 'C:\\workspace');
  assert.equal(calls[0]?.shell, false);
  assert.equal(calls[0]?.args.at(-1), prompt);
  assert.equal('input' in calls[0]!, false);
});

test('aplica limite de linha somente no Windows e rejeita NUL em todas as plataformas', async () => {
  let calls = 0;
  const forwarder = new CopilotForwarder({
    workspacePath: 'C:\\workspace',
    command: 'C:\\VS Code\\Code.exe',
    executor: async () => { calls += 1; return { exitCode: 0 }; },
  });
  const oversized = await forwarder.forward('x'.repeat(WINDOWS_COMMAND_LINE_LIMIT));
  if (process.platform === 'win32') assert.equal(oversized.reason, 'PROMPT_TOO_LARGE');
  else assert.equal(oversized.status, 'STARTED');
  assert.equal((await forwarder.forward('antes\0depois')).reason, 'INVALID_PROMPT');
  assert.equal(calls, process.platform === 'win32' ? 0 : 1);
});

test('previne encaminhamentos concorrentes duplicados', async () => {
  let release!: () => void;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  let calls = 0;
  const forwarder = new CopilotForwarder({
    workspacePath: 'C:\\workspace',
    command: 'Code.exe',
    executor: async () => { calls += 1; await pending; return { exitCode: 0 }; },
  });
  const first = forwarder.forward('primeiro');
  assert.equal((await forwarder.forward('segundo')).reason, 'DUPLICATE');
  release();
  assert.equal((await first).status, 'STARTED');
  assert.equal(calls, 1);
});

test('não inicia processo para cancelamento ou workspace ausente', async () => {
  let calls = 0;
  const executor = async () => { calls += 1; return { exitCode: 0 }; };
  const cancelled = new AbortController();
  cancelled.abort();
  assert.equal((await new CopilotForwarder({ workspacePath: 'C:\\workspace', command: 'Code.exe', executor }).forward('x', cancelled.signal)).reason, 'CANCELLED');
  assert.equal((await new CopilotForwarder({ executor }).forward('x')).reason, 'WORKSPACE_UNAVAILABLE');
  assert.equal(calls, 0);
});

test('classifica launcher e agente indisponíveis sem expor o prompt', async () => {
  const launcher = new CopilotForwarder({ workspacePath: 'C:\\workspace', command: 'Code.exe', executor: async () => ({ exitCode: null, error: Object.assign(new Error('missing'), { code: 'ENOENT' }) }) });
  assert.equal((await launcher.forward('segredo não deve aparecer')).reason, 'LAUNCHER_UNAVAILABLE');
  const agent = new CopilotForwarder({ workspacePath: 'C:\\workspace', command: 'Code.exe', executor: async () => ({ exitCode: 1, stderr: 'Custom mode AI Dev Assistant not found' }) });
  assert.equal((await agent.forward('prompt')).reason, 'AGENT_UNAVAILABLE');
});

test('classifica processo encerrado com erro', async () => {
  const process = new CopilotForwarder({
    workspacePath: 'C:\\workspace',
    command: 'Code.exe',
    executor: async () => ({
      exitCode: null,
      started: true,
      closePromise: Promise.resolve({ exitCode: 1, started: true, stderr: 'falha controlada' }),
    }),
  });
  assert.equal((await process.forward('prompt')).reason, 'PROCESS_ERROR');
});

test('não reconsulta a memória durante o encaminhamento autorizado', async () => {
  let searches = 0;
  const memory = { search: async (_request: string) => { searches += 1; return { matchType: 'NONE' as const }; } };
  const forwarder = new CopilotForwarder({
    workspacePath: 'C:\\workspace',
    command: 'Code.exe',
    executor: async () => ({ exitCode: 0 }),
  });
  await memory.search('solicitação original');
  await forwarder.forward('solicitação original');
  assert.equal(searches, 1);
});

test('preserva o original e marca lacunas do contexto local', () => {
  const original = 'Faça a alteração em ação.ts';
  const prompt = prepareCopilotPrompt(original, 'PARTIAL', 'Solução antiga', false);
  assert.ok(prompt.includes(original));
  assert.match(prompt, /contexto do projeto pode ser incompatível/i);
  assert.match(prepareCopilotPrompt(original, 'NONE'), /### A\. SOLICITAÇÃO ORIGINAL/);
  assert.match(prepareCopilotPrompt(original, 'NONE'), /Faça a alteração em ação\.ts/);
});

test('propaga correlação técnica sem alterar o seletor nativo ou simular resposta', () => {
  const prompt = prepareCopilotPrompt('Pedido original', 'NONE', undefined, true, undefined, undefined, {
    interactionId: 'interaction-1',
    workspaceKey: 'workspace-1',
    traceDecisionId: 'trace-1',
    classification: 'NONE',
  });
  assert.match(prompt, /AI_DEV_ASSISTANT_CORRELATION/);
  assert.match(prompt, /interactionId=interaction-1/);
  assert.match(prompt, /traceDecisionId=trace-1/);
  assert.match(prompt, /classification=NONE/);
});

test('FULL constrói instrução de implementação com solução aprovada e requisitos originais', () => {
  const original = 'Implemente a correção em ação.ts, sem publicar.';
  const solution = '# Solução\n\n```java\nclass Exemplo {}\n```\n\n| campo | valor |\n|---|---|\n| ç | 日本語 |';
  const prompt = prepareCopilotPrompt(original, 'FULL', solution, true, {
    workspaceIdentified: true,
    instruction: 'Workspace verificado.',
    workspaceRoot: 'C:\\workspace',
    language: 'JAVA',
    languageVersion: '17',
    buildTool: 'MAVEN',
    constraints: ['não publicar'],
    acceptanceCriteria: ['testes passam'],
    dependencies: ['org.junit.jupiter:junit-jupiter'],
    memoryOrigin: 'MEMORY',
  });
  assert.match(prompt, /IMPLEMENTAR essa solução/i);
  assert.match(prompt, /### D\. TRABALHO JÁ RESOLVIDO/);
  assert.match(prompt, /### A\. SOLICITAÇÃO ORIGINAL/);
  assert.ok(prompt.indexOf(solution) > prompt.indexOf('### D. TRABALHO JÁ RESOLVIDO'));
  assert.ok(prompt.indexOf(original) > prompt.indexOf('### A. SOLICITAÇÃO ORIGINAL'));
  assert.match(prompt, /### F\. RESTRIÇÕES DE EXECUÇÃO/);
  assert.match(prompt, /Origem: MEMORY/);
  assert.match(prompt, /JAVA 17/);
  assert.match(prompt, /org\.junit\.jupiter:junit-jupiter/);
  assert.match(prompt, /não autoriza alterações por si só/i);
});

test('PARTIAL limita execução apenas com cobertura G1 comprovada e solicita resposta completa', () => {
  const request = 'Explique a diferença. Apresente um exemplo. Não altere arquivos.';
  const base = 'A interface descreve um contrato.';
  const g1 = {
    publicDecision: 'PARTIAL', reusableCoverage: 'SUBSET', reuseSafety: 'RESTRICT', executionAuthorization: 'NOT_GRANTED',
    traceDecisionId: 'trace', reasonCodes: [],
    requirements: [{ text: 'Explique a diferença.', state: 'SATISFIED' }, { text: 'Apresente um exemplo.', state: 'PENDING' }],
  } as const;
  const reduced = prepareCopilotPrompt(request, 'PARTIAL', base, true, undefined, g1);
  const work = reduced.split('### E. TRABALHO PENDENTE')[1]?.split('### F.')[0];
  assert.match(work!, /Apresente um exemplo/);
  assert.doesNotMatch(work!, /Explique a diferença/);
  assert.ok(reduced.includes(request));
  assert.match(reduced, /solução completa/);
  for (const undecided of [{ ...g1, publicDecision: 'NONE', reuseSafety: 'BLOCK' } as const,
    { ...g1, requirements: [...g1.requirements, { text: 'Não altere arquivos.', state: 'UNDETERMINED' } as const] }]) {
    const fallback = prepareCopilotPrompt(request, 'PARTIAL', base, true, undefined, undecided);
    assert.doesNotMatch(fallback, /AI_DEV_ASSISTANT_REUSE_V1/);
    assert.match(fallback, /confira cada requisito original/);
  }
  assert.doesNotMatch(prepareCopilotPrompt(request, 'NONE', undefined, false, undefined, g1), /AI_DEV_ASSISTANT_REUSE_V1/);
  assert.doesNotMatch(prepareCopilotPrompt(request, 'FULL', base, true, undefined, g1), /AI_DEV_ASSISTANT_REUSE_V1/);
});
