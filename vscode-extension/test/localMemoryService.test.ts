import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { ProjectContext, ProjectContextProvider } from '../src/context/projectContextContracts.js';
import { LocalEmbeddingProvider } from '../src/infrastructure/onnx/localEmbeddingProvider.js';
import { LocalMemoryService, SEMANTIC_DEDUPLICATION_THRESHOLD } from '../src/knowledge/localMemoryService.js';
import { FileLocalMemoryStore, normalizePrompt, projectContextKey } from '../src/infrastructure/file/localMemoryStore.js';
import type { LocalKnowledge, LocalMemoryMatch, MemoryRepository as LocalMemoryStore } from '../src/knowledge/memoryRepository.js';
import { MongoMemoryUnavailableError } from '../src/infrastructure/mongo/mongoConnectionManager.js';
import { sanitizePrompt } from '../src/security/promptSanitization.js';

test('recupera resposta COMPLETED de interactions sem promoção para memories e sem embedding exato', async () => {
  const origin = 'workspace-java';
  let embeddingCalls = 0;
  let queriedWorkspaces: readonly string[] = [];
  const interactions = {
    async findCompletedExact(prompt: string, workspaceKeys: readonly string[]) {
      queriedWorkspaces = workspaceKeys;
      return prompt === 'como corrigir o build maven deste projeto'
        ? {
          interactionId: 'interaction-completed', sessionId: 'session-a', workspaceKey: origin,
          originalRequest: 'Como corrigir o build Maven deste projeto',
          response: 'Atualize o pom.xml e execute mvn test para validar a correção.',
           status: 'COMPLETED' as const, createdAt: new Date(),
           metadata: {
             captureSource: 'STOP_TRANSCRIPT', responseProvenance: 'COPILOT_FINAL_ANSWER_V1', responseTurnId: '0', responseInteractionId: 'request', responseMessageId: 'answer',
             correlationVersion: '1',
             traceDecisionId: 'trace-test',
             correlationWorkspaceKey: origin,
           },
        }
        : undefined;
    },
  };
  const provider = { ...contextProvider(javaContext('21')), currentWorkspaceKeys: () => [origin] };
  const diagnostics: any[] = [];
  const service = new LocalMemoryService(
    memory({ matches: [] }),
    { async generate(): Promise<readonly number[]> { embeddingCalls += 1; return [1, 0]; } },
    provider,
    (diagnostic) => diagnostics.push(diagnostic),
    interactions,
    'r10-test-build',
  );

  const result = await service.search('Como corrigir o build Maven deste projeto');

  assert.equal(result.matchType, 'FULL');
  assert.equal(result.memoryId, 'interaction-completed');
  assert.match(result.reusableSolution ?? '', /mvn test/);
  assert.deepEqual(queriedWorkspaces, [origin]);
  assert.equal(embeddingCalls, 0);
  assert.equal(diagnostics[0]?.buildVersion, 'r10-test-build');
  assert.equal(diagnostics[0]?.exactOrigin, 'INTERACTION');
  assert.equal(diagnostics[0]?.selectedOrigin, 'INTERACTION');
  assert.equal(diagnostics[0]?.selectedMemoryId, 'interaction-completed');
  assert.deepEqual(diagnostics[0]?.candidates[0], {
    memoryId: 'interaction-completed', origin: 'INTERACTION', similarity: 1,
    contextCompatible: true, technicalEquivalence: true, decision: 'SELECTED', reason: 'SELECTED',
  });
});

test('não transforma interaction incompleta em FULL', async () => {
  const origin = 'workspace-java';
  let embeddingCalls = 0;
  const interactions = {
    async findCompletedExact() {
      return {
        interactionId: 'interaction-incomplete', sessionId: 'session-b', workspaceKey: origin,
        originalRequest: 'Como corrigir o build Maven deste projeto', response: 'A solução...',
        status: 'COMPLETED' as const, createdAt: new Date(),
      };
    },
  };
  const provider = { ...contextProvider(javaContext('21')), currentWorkspaceKeys: () => [origin] };
  const service = new LocalMemoryService(
    memory({ matches: [] }),
    { async generate(): Promise<readonly number[]> { embeddingCalls += 1; return [1, 0]; } },
    provider,
    undefined,
    interactions,
  );

  const result = await service.search('Como corrigir o build Maven deste projeto');

  assert.equal(result.matchType, 'NONE');
  assert.equal(embeddingCalls, 1);
});

test('preserva como referência a solicitação com grafia diferente sem prova de escopo', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'ai-dev-assistant-semantic-java-'));
  try {
    const store = new FileLocalMemoryStore(join(directory, 'knowledge.json'));
    const provider = contextProvider(javaContext('21'));
    const first = new LocalMemoryService(store, embeddings(), provider);
    assert.equal((await first.search('Como configurar o cliente HTTP no Spring Boot?')).matchType, 'NONE');
    await first.save('Como configurar o cliente HTTP no Spring Boot?', 'Use RestClient e valide o bean com um teste de contexto.');

    const second = new LocalMemoryService(store, embeddings(), provider);
    const result = await second.search('Como configuar o cliente HTTP no Spring Boot?');

    assert.equal(result.matchType, 'PARTIAL');
    assert.equal(result.reusableSolution, 'Use RestClient e valide o bean com um teste de contexto.');
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('paráfrase Java recupera interaction COMPLETED não promovida como PARTIAL', async () => {
  const origin = 'workspace-java';
  const generated: string[] = [];
  let indexed = false;
  const originalRequest = 'Como configurar o cliente HTTP no Spring Boot?';
  const record = {
    interactionId: 'java-paraphrase', sessionId: 'session-java', workspaceKey: origin,
    originalRequest, response: 'Use RestClient e valide o bean com um teste de contexto.',
    status: 'COMPLETED' as const, createdAt: new Date(),
  };
  const interactions = {
    async findCompletedExact() { return undefined; },
    async findUnindexedCompleted(workspace: string, limit: number) {
      assert.equal(workspace, origin);
      assert.equal(limit, 3);
      return indexed ? [] : [record];
    },
    async indexCompletedInteraction(target: typeof record, workspace: string, embedding: readonly number[]) {
      assert.equal(target.interactionId, record.interactionId);
      assert.equal(workspace, origin);
      assert.deepEqual(embedding, [1, 0]);
      indexed = true;
      return true;
    },
    async findCompletedSimilar() {
      assert.equal(indexed, true);
      return [{ interaction: record, similarity: 0.934 }];
    },
  };
  const service = new LocalMemoryService(
    memory({ matches: [] }),
    { async generate(text: string) { generated.push(text); return [1, 0]; } },
    { ...contextProvider(javaContext('21')), currentWorkspaceKeys: () => [origin] } as ProjectContextProvider & { currentWorkspaceKeys: () => readonly string[] },
    undefined,
    interactions,
  );
  const result = await service.search('Como configurar cliente HTTP no Spring Boot?');
  assert.equal(result.matchType, 'PARTIAL');
  assert.equal(result.similarity, 0.934);
  assert.equal(result.memoryId, 'java-paraphrase');
  assert.equal(result.reusableSolution, 'Use RestClient e valide o bean com um teste de contexto.');
  assert.deepEqual(generated, ['como configurar cliente http no spring boot?', originalRequest.toLowerCase()]);
  assert.equal((await service.search('Como configurar cliente HTTP no Spring Boot?')).matchType, 'PARTIAL');
  assert.equal(generated.length, 3);
});

test('requisitos Java diferentes não transformam candidato semântico em FULL', async () => {
  const interactions = {
    async findCompletedExact() { return undefined; },
    async findCompletedSimilar() {
      return [{
        interaction: {
          interactionId: 'java-different-requirement', sessionId: 'session-java', workspaceKey: 'workspace-java',
          originalRequest: 'Como configurar o cliente HTTP no Spring Boot?',
          response: 'Use RestClient e valide o bean com um teste de contexto.', status: 'COMPLETED' as const,
          createdAt: new Date(), embedding: [0.8, 0.6],
        }, similarity: 0.78,
      }];
    },
  };
  const service = new LocalMemoryService(
    memory({ matches: [] }), embeddings(),
    { ...contextProvider(javaContext('21')), currentWorkspaceKeys: () => ['workspace-java'] } as ProjectContextProvider & { currentWorkspaceKeys: () => readonly string[] },
    undefined,
    interactions,
  );
  const result = await service.search('Como configurar o cliente WebSocket reativo no Spring Boot?');
  assert.equal(result.matchType, 'PARTIAL');
  assert.equal(result.similarity, 0.78);
});

test('sanitiza blocos ambientais conhecidos somente no prefixo', () => {
  const prefixA = '<current_datetime>2026-11-10T21:51:47.597-03:00</current_datetime>\n\n';
  const prefixB = '<current_datetime>2026-11-10T21:56:35.475-03:00</current_datetime>\n';
  const reminder = '<system_reminder>ambiente do Copilot</system_reminder>';
  const technical = 'Como funciona DiscountCalculator.applyFixedDiscount?';
  const javaTechnical = 'public final class Desconto\n{\n  // acentuação e símbolos: 10% → válido\n  String código = "ação";\n}';
  assert.equal(sanitizePrompt(prefixA + technical), technical);
  assert.equal(sanitizePrompt(prefixB + technical), technical);
  assert.equal(sanitizePrompt(`${reminder}\n\t${prefixA}${technical}`), technical);
  assert.equal(sanitizePrompt(`${prefixA}\n ${reminder}\r\n${technical}`), technical);
  assert.equal(sanitizePrompt(prefixA + javaTechnical), javaTechnical);
  assert.equal(sanitizePrompt('Como calcular o desconto válido em 10/11/2026?'), 'Como calcular o desconto válido em 10/11/2026?');
  assert.equal(sanitizePrompt('Código: <current_datetime>2026-11-10T21:51:47.597-03:00</current_datetime>'), 'Código: <current_datetime>2026-11-10T21:51:47.597-03:00</current_datetime>');
  assert.equal(sanitizePrompt('<current_datetime>não é timestamp</current_datetime>\nPergunta'), '<current_datetime>não é timestamp</current_datetime>\nPergunta');
  assert.equal(sanitizePrompt(`${technical}\n${reminder}\n${prefixA}`), `${technical}\n${reminder}\n${prefixA}`);
  assert.equal(sanitizePrompt('<system_reminder>bloco sem fechamento\nPergunta'), '<system_reminder>bloco sem fechamento\nPergunta');
});

test('prefixos ambientais diferentes produzem o mesmo fingerprint, exact FULL e nenhum embedding', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'ai-dev-assistant-environment-prefix-'));
  try {
    const path = join(directory, 'knowledge.json');
    const technical = 'Explique como o cache local preserva acentuação: ação.';
    const clean = technical;
    const contaminated = `<system_reminder>ambiente do Copilot</system_reminder>\n\n<current_datetime>2026-11-12T16:00:00-03:00</current_datetime>\n\n${technical}`;
    const provider = contextProvider(javaContext('21'));
    const first = new LocalMemoryService(new FileLocalMemoryStore(path), embeddings(), provider);
    await first.save(clean, 'Solução reutilizável');
    const diagnostics: { promptFingerprint: string; promptLength: number }[] = [];
    let embeddingCalls = 0;
    const second = new LocalMemoryService(new FileLocalMemoryStore(path), {
      async generate(): Promise<readonly number[]> { embeddingCalls += 1; return [1, 0]; },
    }, provider, (diagnostic) => diagnostics.push(diagnostic));

    const cleanResult = await second.search(clean);
    const result = await second.search(contaminated);

    assert.equal(cleanResult.matchType, 'FULL');
    assert.equal(result.matchType, 'FULL');
    assert.equal(result.similarity, 1);
    assert.equal(embeddingCalls, 0);
    assert.equal(diagnostics[0]?.promptFingerprint, diagnostics[1]?.promptFingerprint);
    assert.equal(diagnostics[0]?.promptLength, diagnostics[1]?.promptLength);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('timestamps diferentes produzem o mesmo fingerprint, exact FULL e nenhum embedding na repetição', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'ai-dev-assistant-timestamp-prefix-'));
  try {
    const path = join(directory, 'knowledge.json');
    const provider = contextProvider(javaContext('21'));
    const first = '<current_datetime>2026-11-10T21:51:47.597-03:00</current_datetime>\n\nComo funciona DiscountCalculator.applyFixedDiscount?';
    const second = '<current_datetime>2026-11-10T21:56:35.475-03:00</current_datetime>\n\nComo funciona DiscountCalculator.applyFixedDiscount?';
    const firstService = new LocalMemoryService(new FileLocalMemoryStore(path), embeddings(), provider);
    const saved = await firstService.save(first, 'Solução sobre DiscountCalculator');
    assert.equal(saved.reusedExistingKnowledge, false);

    const diagnostics: { promptFingerprint: string; promptLength: number }[] = [];
    let embeddingCalls = 0;
    const secondService = new LocalMemoryService(new FileLocalMemoryStore(path), {
      async generate(): Promise<readonly number[]> { embeddingCalls += 1; return [1, 0]; },
    }, provider, (diagnostic) => diagnostics.push(diagnostic));
    const resultA = await secondService.search(first);
    const resultB = await secondService.search(second);

    assert.equal(resultA.matchType, 'FULL');
    assert.equal(resultA.similarity, 1);
    assert.equal(resultB.matchType, 'FULL');
    assert.equal(resultB.similarity, 1);
    assert.equal(embeddingCalls, 0);
    assert.equal(diagnostics[0]?.promptFingerprint, diagnostics[1]?.promptFingerprint);
    assert.equal(diagnostics[0]?.promptLength, diagnostics[1]?.promptLength);
    assert.equal(normalizePrompt(sanitizePrompt(first)), normalizePrompt(sanitizePrompt(second)));
    const persisted = JSON.parse(await readFile(path, 'utf8')) as { entries: { originalRequest: string; normalizedPrompt: string }[] };
    assert.equal(persisted.entries[0]?.originalRequest, 'Como funciona DiscountCalculator.applyFixedDiscount?');
    assert.equal(persisted.entries[0]?.normalizedPrompt, normalizePrompt('Como funciona DiscountCalculator.applyFixedDiscount?'));
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('lê registro antigo com prefixo temporal sem regravar ou alterar a solução', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'ai-dev-assistant-timestamp-legacy-'));
  try {
    const path = join(directory, 'knowledge.json');
    const legacyRequest = '<current_datetime>2026-11-10T21:51:47.597-03:00</current_datetime>\nComo calcular o desconto?';
    const store = new FileLocalMemoryStore(path);
    await store.save(legacyRequest, normalizePrompt(legacyRequest), javaContext('21'), 'Solução antiga', [1, 0]);
    const service = new LocalMemoryService(new FileLocalMemoryStore(path), embeddings(), contextProvider(javaContext('21')));
    const result = await service.search('Como calcular o desconto?');
    assert.equal(result.matchType, 'FULL');
    assert.equal(result.reusableSolution, 'Solução antiga');
    const persisted = JSON.parse(await readFile(path, 'utf8')) as { entries: { originalRequest: string }[] };
    assert.equal(persisted.entries[0]?.originalRequest, legacyRequest);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('persiste, revisa e registra reuso de conhecimento exato', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'ai-dev-assistant-memory-'));
  try {
    const store = new FileLocalMemoryStore(join(directory, 'knowledge-v1.json'));
    const service = new LocalMemoryService(store, embeddings(), contextProvider(javaContext('21')));
    const first = await service.save('Explique endpoint REST', 'Resposta reutilizável');
    const second = await service.save('Explique endpoint REST', 'Resposta diferente ignorada pela deduplicação');
    const result = await service.search('Explique endpoint REST');

    assert.equal(first.reusedExistingKnowledge, false);
    assert.equal(second.reusedExistingKnowledge, true);
    assert.equal(result.matchType, 'FULL');
    assert.equal(result.memoryId, first.memoryId);
    assert.equal(result.reusableSolution, 'Resposta diferente ignorada pela deduplicação');
    const persisted = JSON.parse(await readFile(join(directory, 'knowledge-v1.json'), 'utf8')) as { entries: { revision?: number; history?: { response: string }[] }[] };
    assert.equal(persisted.entries[0]?.revision, 2);
    assert.deepEqual(persisted.entries[0]?.history?.map((entry) => entry.response), ['Resposta reutilizável']);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('AUD-09: lookup e deduplicação não contam reuso; somente search validado conta', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'ai-dev-assistant-aud09-'));
  try {
    const store = new FileLocalMemoryStore(join(directory, 'knowledge.json'));
    const service = new LocalMemoryService(store, embeddings(), contextProvider(javaContext('21')));
    const saved = await service.save('pergunta métrica', 'solução');
    assert.equal((await store.findExact('pergunta métrica', javaContext('21')))?.reuseCount, 0);
    assert.equal((await service.save('pergunta métrica', 'solução revisada')).reusedExistingKnowledge, true);
    assert.equal((await store.findExact('pergunta métrica', javaContext('21')))?.reuseCount, 0);
    await service.search('pergunta métrica');
    assert.equal((await store.findExact('pergunta métrica', javaContext('21')))?.reuseCount, 1);
    await service.save('pergunta métrica', 'solução final');
    assert.equal((await store.findExact('pergunta métrica', javaContext('21')))?.reuseCount, 1);
    assert.equal(saved.reusedExistingKnowledge, false);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('um exact match não inicializa o provider de embedding', async () => {
  let embeddingCalls = 0;
  const diagnostics: any[] = [];
  const exact = knowledge('exact', 'Solução exata');
  const service = new LocalMemoryService(
    {
      async findExact(): Promise<LocalKnowledge> { return exact; },
      async findSimilar(): Promise<readonly LocalMemoryMatch[]> { return []; },
      async registerReuse(): Promise<LocalKnowledge> { return exact; },
      async save(): Promise<LocalKnowledge> { return exact; },
    },
    { async generate(): Promise<readonly number[]> { embeddingCalls += 1; return [1, 0]; } },
    contextProvider(javaContext('21')),
    (diagnostic) => diagnostics.push(diagnostic),
    undefined,
    'r10-memory-build',
  );

  const result = await service.search('Solicitação já conhecida');

  assert.equal(result.matchType, 'FULL');
  assert.equal(embeddingCalls, 0);
  assert.equal(diagnostics[0]?.buildVersion, 'r10-memory-build');
  assert.equal(diagnostics[0]?.exactOrigin, 'MEMORY');
  assert.equal(diagnostics[0]?.selectedOrigin, 'MEMORY');
  assert.equal(diagnostics[0]?.selectedMemoryId, 'exact');
});

test('save e search compartilham a raiz ativa e recuperam FULL após nova sessão', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'ai-dev-assistant-context-stability-'));
  try {
    const root = 'workspace-java';
    const provider = {
      currentWorkspaceKeys: () => [root],
      currentSearchWorkspaceKey: () => root,
      async capture(origin?: string): Promise<ProjectContext> {
        assert.equal(origin, root);
        return javaContext('21');
      },
    };
    const path = join(directory, 'knowledge.json');
    const firstService = new LocalMemoryService(new FileLocalMemoryStore(path), embeddings(), provider);
    assert.equal((await firstService.search('Explique endpoint REST')).matchType, 'NONE');
    const saved = await firstService.save('Explique endpoint REST', 'Resposta reutilizável');
    assert.equal(saved.reusedExistingKnowledge, false);

    // A new service instance represents a new extension/conversation session.
    let embeddingCalls = 0;
    const secondService = new LocalMemoryService(new FileLocalMemoryStore(path), {
      async generate(): Promise<readonly number[]> { embeddingCalls += 1; return [1, 0]; },
    }, provider);
    const result = await secondService.search('Explique endpoint REST');
    assert.equal(result.matchType, 'FULL');
    assert.equal(result.reusableSolution, 'Resposta reutilizável');
    assert.equal(embeddingCalls, 0);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('reconcilia contexto antigo somente com prompt idêntico e origem comprovada', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'ai-dev-assistant-context-reconcile-'));
  try {
    const root = 'workspace-java';
    const oldContext = { languages: [{ name: 'JAVA', version: '17' }], frameworks: [], buildTool: 'MAVEN' } as ProjectContext;
    const currentContext = javaContext('21');
    const path = join(directory, 'knowledge.json');
    const store = new FileLocalMemoryStore(path);
    const saved = await store.save(
      'Explique endpoint REST', 'explique endpoint rest', oldContext, 'Resposta reutilizável', [1, 0],
      { provenance: 'MANUAL', scope: 'SHARED', originWorkspaceKey: root },
    );
    const provider = {
      currentWorkspaceKeys: () => [root],
      currentSearchWorkspaceKey: () => root,
      async capture(origin?: string): Promise<ProjectContext> { assert.equal(origin, root); return currentContext; },
    };
    let embeddingsGenerated = 0;
    const service = new LocalMemoryService(new FileLocalMemoryStore(path), {
      async generate(): Promise<readonly number[]> { embeddingsGenerated += 1; return [1, 0]; },
    }, provider);

    const repaired = await service.search('Explique endpoint REST');
    assert.deepEqual(repaired, {
      matchType: 'FULL', origin: 'MEMORY', similarity: 1, contextCompatible: true,
      memoryId: saved.id, reusableSolution: 'Resposta reutilizável',
    });
    assert.equal(embeddingsGenerated, 1);
    assert.equal((await new FileLocalMemoryStore(path).findExact('explique endpoint rest', currentContext, { workspaceKey: root }))?.id, saved.id);

    let secondEmbeddingCalls = 0;
    const secondSession = new LocalMemoryService(new FileLocalMemoryStore(path), {
      async generate(): Promise<readonly number[]> { secondEmbeddingCalls += 1; return [1, 0]; },
    }, provider);
    const exact = await secondSession.search('Explique endpoint REST');
    assert.equal(exact.matchType, 'FULL');
    assert.equal(exact.similarity, 1);
    assert.equal(secondEmbeddingCalls, 0);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('não reconcilia memória compartilhada sem origem nem outra workspace', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'ai-dev-assistant-context-boundary-'));
  try {
    const context = javaContext('21');
    const path = join(directory, 'knowledge.json');
    const store = new FileLocalMemoryStore(path);
    await store.save('Pergunta segura', 'pergunta segura', { languages: [{ name: 'NODE', version: '22' }], frameworks: [], buildTool: 'NPM' }, 'Resposta de outro contexto', [1, 0]);
    const provider = { currentWorkspaceKeys: () => ['workspace-a'], currentSearchWorkspaceKey: () => 'workspace-a', async capture(): Promise<ProjectContext> { return context; } };
    const result = await new LocalMemoryService(new FileLocalMemoryStore(path), { async generate(): Promise<readonly number[]> { return [1, 0]; } }, provider).search('Pergunta segura');
    assert.equal(result.matchType, 'NONE');
    assert.equal(result.contextCompatible, false);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('deduplica semanticamente após exact miss e reutiliza um único embedding', async () => {
  const duplicate = knowledge('duplicate', 'Solução anterior'); let generated = 0; let replaced = 0;
  const service = new LocalMemoryService({
    async findExact(): Promise<undefined> { return undefined; },
    async findSimilar(): Promise<readonly LocalMemoryMatch[]> { return [match(duplicate, 0.98, true)]; },
    async registerReuse(): Promise<LocalKnowledge> { return duplicate; },
    async save(): Promise<LocalKnowledge> { throw new Error('não deve inserir'); },
    async replace(): Promise<LocalKnowledge> { replaced += 1; return duplicate; },
  }, { async generate(): Promise<readonly number[]> { generated += 1; return [1, 0]; } }, contextProvider(javaContext('21')));
  const result = await service.save('prompt semanticamente equivalente', 'Solução corrigida');
  assert.equal(result.reusedExistingKnowledge, true); assert.equal(generated, 1); assert.equal(replaced, 1);
});

test('demonstra PARTIAL -> saveMemory semântico -> FULL EXACT por alias, sem duplicação', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'ai-dev-assistant-exact-alias-'));
  try {
    const path = join(directory, 'knowledge.json');
    const context = javaContext('21');
    const provider = contextProvider(context);
    const first = new FileLocalMemoryStore(path);
    await new LocalMemoryService(first, { async generate(): Promise<readonly number[]> { return [1, 0]; } }, provider)
      .save('Pergunta A sobre o pom.xml', 'Solução atual do pom.xml');

    const second = new FileLocalMemoryStore(path);
    let embeddingCalls = 0;
    const equivalentEmbedding = [0.88, Math.sqrt(1 - (0.88 ** 2))];
    const service = new LocalMemoryService(second, {
      async generate(): Promise<readonly number[]> { embeddingCalls += 1; return equivalentEmbedding; },
    }, provider);
    const partial = await service.search('Pergunta B sobre o arquivo pom.xml');
    assert.equal(partial.matchType, 'PARTIAL');
    assert.ok((partial.similarity ?? 0) >= 0.85 && (partial.similarity ?? 0) < 0.90);
    const saved = await service.save('Pergunta B sobre o arquivo pom.xml', 'Solução atual do pom.xml');
    assert.equal(saved.reusedExistingKnowledge, true);
    const full = await new LocalMemoryService(second, {
      async generate(): Promise<readonly number[]> { throw new Error('exact alias should not generate embedding'); },
    }, provider).search('Pergunta B sobre o arquivo pom.xml');
    assert.deepEqual(full, {
      matchType: 'FULL', origin: 'MEMORY', similarity: 1, contextCompatible: true,
      memoryId: saved.memoryId, reusableSolution: 'Solução atual do pom.xml',
    });
    assert.equal((await second.findExact(normalizePrompt('Pergunta A sobre o pom.xml'), context))?.id, saved.memoryId);
    assert.equal((await second.findExact(normalizePrompt('Pergunta B sobre o arquivo pom.xml'), context))?.id, saved.memoryId);
    assert.equal(JSON.parse(await readFile(path, 'utf8')).entries.length, 1);
    assert.equal(JSON.parse(await readFile(path, 'utf8')).entries[0].exactPrompts.length, 2);
    await service.save('Pergunta B sobre o arquivo pom.xml', 'Solução atual do pom.xml');
    assert.equal(JSON.parse(await readFile(path, 'utf8')).entries[0].exactPrompts.length, 2);
    assert.equal(embeddingCalls, 2);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('aliases rejeitam conflito no mesmo escopo e permanecem isolados entre workspaces', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'ai-dev-assistant-alias-scope-'));
  try {
    const store = new FileLocalMemoryStore(join(directory, 'knowledge.json'));
    const context = javaContext('21');
    const sharedA = await store.save('Pergunta A', 'pergunta a', context, 'A', [1, 0]);
    const sharedB = await store.save('Pergunta C', 'pergunta c', context, 'C', [1, 0]);
    await assert.rejects(() => store.addExactAlias(sharedB.id, 'Pergunta A', context, { provenance: 'MANUAL', scope: 'SHARED' }), /já pertence/);
    const concurrent = await Promise.allSettled([
      store.addExactAlias(sharedA.id, 'Alias concorrente', context, { provenance: 'MANUAL', scope: 'SHARED' }),
      store.addExactAlias(sharedB.id, 'Alias concorrente', context, { provenance: 'MANUAL', scope: 'SHARED' }),
    ]);
    assert.equal(concurrent.filter((result) => result.status === 'fulfilled').length, 1);
    assert.equal(concurrent.filter((result) => result.status === 'rejected').length, 1);

    const workspaceA = await store.save('Pergunta privada', 'pergunta privada', context, 'Resposta A', [1, 0], { provenance: 'AUTO_PROMOTED', scope: 'WORKSPACE', workspaceKey: 'workspace-a' });
    const workspaceB = await store.save('Pergunta privada', 'pergunta privada', context, 'Resposta B', [1, 0], { provenance: 'AUTO_PROMOTED', scope: 'WORKSPACE', workspaceKey: 'workspace-b' });
    assert.equal((await store.findExact('pergunta privada', context, { workspaceKey: 'workspace-a' }))?.id, workspaceA.id);
    assert.equal((await store.findExact('pergunta privada', context, { workspaceKey: 'workspace-b' }))?.id, workspaceB.id);
    assert.notEqual(sharedA.id, sharedB.id);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('mantém referência de clamp quando a equivalência de escopo é indeterminada', async () => {
  const requestA = 'Implemente clamp(int valor, int minimo, int maximo) em Java 21, com intervalo inclusivo, tratamento de limites invertidos e exemplos de uso.';
  const requestB = 'Preciso de uma função em Java 21 chamada clamp(int valor, int minimo, int maximo). Ela deve manter um número dentro de dois limites, incluindo os extremos. Se receber um valor menor, devolve o mínimo; se ultrapassar o máximo, devolve o máximo; caso contrário, mantém o próprio valor. Se os limites estiverem invertidos, deve lançar IllegalArgumentException. Mostre exemplos para todos esses cenários.';
  const solution = `public static int clamp(int valor, int minimo, int maximo) {
  if (minimo > maximo) throw new IllegalArgumentException("limites invertidos");
  return Math.max(minimo, Math.min(valor, maximo));
}
// exemplos: clamp(5, 0, 10), clamp(-1, 0, 10), clamp(11, 0, 10)`;
  const stored: LocalKnowledge = {
    id: 'clamp-interaction', originalRequest: requestA, normalizedPrompt: normalizePrompt(requestA),
    contextKey: 'java', response: solution, createdAt: '', lastUsedAt: '', reuseCount: 0,
    scope: 'WORKSPACE', provenance: 'AUTO_PROMOTED', workspaceKey: 'workspace-java', embedding: [1, 0],
  };
  const service = new LocalMemoryService(
    memory({ matches: [match(stored, 0.832657793515694, true)] }),
    embeddings(), contextProvider(javaContext('21')),
  );
  const result = await service.search(requestB);
  assert.equal(result.matchType, 'PARTIAL');
  assert.equal(result.memoryId, 'clamp-interaction');
  assert.equal(result.similarity, 0.832657793515694);
});

test('aplica a equivalência fenced aos candidatos de memories', async () => {
  const request = 'Implemente clamp(int valor, int minimo, int maximo) em Java 21 com limite superior exclusivo, validação minimo >= maximo e retorno limitado a maximo - 1.';
  const response = [
    '```java',
    'public static int clamp(int valor, int minimo, int maximo) {',
    '  if (minimo >= maximo) throw new IllegalArgumentException("limites invertidos");',
    '  return Math.max(minimo, Math.min(valor, maximo - 1));',
    '}',
    '```',
  ].join('\n');
  const stored = { ...knowledge('clamp-fenced-memory', 'solução histórica'), originalRequest: request, response };
  const result = await new LocalMemoryService(
    memory({ matches: [match(stored, 0.91, true)], onReuse: () => stored }), embeddings(), contextProvider(javaContext('21')),
  ).search(request);
  assert.equal(result.matchType, 'FULL');
  assert.equal(result.reusableSolution, response);
});

test('preserva FULL quando a interaction fenced cobre o mesmo pedido', async () => {
  const origin = 'workspace-java';
  const request = 'Implemente clamp(int valor, int minimo, int maximo) em Java 21 com limite superior exclusivo, validação minimo >= maximo e retorno limitado a maximo - 1.';
  const response = [
    '```\r\n',
    'public static int clamp(int valor, int minimo, int maximo) {',
    '  if (minimo >= maximo) throw new IllegalArgumentException("limites invertidos");',
    '  return Math.max(minimo, Math.min(valor, maximo - 1));',
    '}',
    '\r\n```',
  ].join('\n');
  const interactions = {
    async findCompletedExact() { return undefined; },
    async recordSearchEmbedding() { return true; },
    async findCompletedSimilar() {
      return [{
        interaction: {
          interactionId: 'clamp-fenced-interaction', sessionId: 'session-clamp', workspaceKey: origin,
          originalRequest: request, response,
          status: 'COMPLETED' as const, createdAt: new Date(), embedding: [1, 0],
        }, similarity: 0.91,
      }];
    },
  };
  const result = await new LocalMemoryService(
    memory({ matches: [] }), embeddings(),
    { ...contextProvider(javaContext('21')), currentWorkspaceKeys: () => [origin] } as ProjectContextProvider & { currentWorkspaceKeys: () => readonly string[] },
    undefined, interactions,
  ).search(request);
  assert.equal(result.matchType, 'FULL');
  assert.equal(result.reusableSolution, response);
});

test('recupera como FULL uma explicação conceitual coberta por resposta semântica e ignora restrições operacionais na cobertura', async () => {
  const request = 'Em Java 25, explique como funciona o método clamp(int valor, int minimo, int maximo), considerando o limite inferior inclusivo e o limite superior exclusivo.\n\nSe minimo >= maximo, deve lançar IllegalArgumentException.\n\nConsulte primeiro o conhecimento existente.\n\nNão modifique arquivos nem execute comandos.';
  const originalRequest = 'Em Java 21, preciso reutilizar uma implementação de int clamp(int valor, int minimo, int maximo). A função devolve o próprio valor dentro dos limites, o mínimo abaixo deles e maximo - 1 no limite superior exclusivo. Se minimo >= maximo, lança IllegalArgumentException. Apresente implementação e exemplos. Consulte primeiro o conhecimento existente e não modifique arquivos nem execute comandos.';
  const response = 'Variante Java de clamp com limite inferior inclusivo e limite superior exclusivo: validar minimo >= maximo e lançar IllegalArgumentException; caso válido retornar Math.max(minimo, Math.min(valor, maximo - 1)).';
  const stored = { ...knowledge('clamp-conceptual-memory', response), originalRequest, normalizedPrompt: normalizePrompt(originalRequest) };
  Object.assign(stored, { contextKey: projectContextKey(javaContext('25')) });
  const diagnostics: object[] = [];
  const result = await new LocalMemoryService(
    memory({ matches: [match(stored, 0.91, true)], onReuse: () => stored }), embeddings(), contextProvider(javaContext('25')),
    (diagnostic) => diagnostics.push(diagnostic),
  ).search(request);

  assert.equal(result.matchType, 'FULL');
  assert.equal(result.memoryId, stored.id);
  assert.equal(result.reusableSolution, response);
  assert.equal(diagnostics.length, 1);
  assert.equal((diagnostics[0] as { reason: string }).reason, 'SEMANTIC_FULL');
});

test('não confirma FULL quando o contrato técnico do clamp é diferente', async () => {
  const request = 'Preciso de uma função em Java 21 chamada clamp(int valor, int minimo, int maximo). Incluindo os extremos, valores menores retornam o mínimo e maiores retornam o máximo. Limites invertidos lançam IllegalArgumentException. Mostre exemplos.';
  const stored: LocalKnowledge = {
    id: 'clamp-different', originalRequest: 'Implemente clamp(int valor, int minimo, int maximo) em Java 17.', normalizedPrompt: normalizePrompt('Implemente clamp(int valor, int minimo, int maximo) em Java 17.'),
    contextKey: 'java', response: 'Retorne o valor sem validar limites e use Java 17.', createdAt: '', lastUsedAt: '', reuseCount: 0,
    scope: 'WORKSPACE', provenance: 'AUTO_PROMOTED', workspaceKey: 'workspace-java', embedding: [1, 0],
  };
  const result = await new LocalMemoryService(
    memory({ matches: [match(stored, 0.832657793515694, true)] }), embeddings(), contextProvider(javaContext('21')),
  ).search(request);
  assert.equal(result.matchType, 'PARTIAL');
});

test('não produz FULL quando a solução não comprova os cinco requisitos técnicos', async () => {
  const request = 'Implemente clamp(int valor, int minimo, int maximo) em Java 21, com intervalo inclusivo, limites invertidos lançando IllegalArgumentException, exemplos e registre cada chamada em log.';
  const cases = [
    ['tipo de parâmetro diferente', 'public static int clamp(long valor, int minimo, int maximo) { return (int) valor; }'],
    ['tipo de retorno diferente', 'public static long clamp(int valor, int minimo, int maximo) { return valor; }'],
    ['exceção ausente', 'public static int clamp(int valor, int minimo, int maximo) { return Math.max(minimo, Math.min(valor, maximo)); }'],
    ['intervalo exclusivo', 'public static int clamp(int valor, int minimo, int maximo) { if (valor > minimo && valor < maximo) return valor; return minimo; }'],
    ['requisito adicional ausente', 'public static int clamp(int valor, int minimo, int maximo) { return Math.max(minimo, Math.min(valor, maximo)); }'],
  ] as const;
  for (const [label, response] of cases) {
    const result = await new LocalMemoryService(
      memory({ matches: [match({ ...knowledge(`clamp-${label}`, 'pergunta histórica incompatível'), originalRequest: 'pergunta histórica com todos os requisitos', response }, 0.97, true)] }),
      embeddings(), contextProvider(javaContext('21')),
    ).search(request);
    assert.notEqual(result.matchType, 'FULL', label);
  }
});

test('similaridade acima de 0.90 também exige evidência independente na solução', async () => {
  const request = 'Implemente normalize(String valor) com retorno String e rejeite valor nulo lançando IllegalArgumentException.';
  const stored = { ...knowledge('normalize-high', 'pergunta histórica'), originalRequest: 'pergunta histórica afirma que tudo está implementado', response: 'A solução está resumida e não contém a implementação.' };
  const result = await new LocalMemoryService(
    memory({ matches: [match(stored, 0.99, true)] }), embeddings(), contextProvider(javaContext('21')),
  ).search(request);
  assert.notEqual(result.matchType, 'FULL');
});

test('recupera o exemplo real do pom.xml como PARTIAL quando a similaridade satisfaz o threshold', async () => {
  const stored = knowledge('pom', 'Dependências principais do pom.xml');
  const diagnostics: object[] = [];
  const service = new LocalMemoryService(
    memory({ matches: [match(stored, 0.772113440972, true)] }), embeddings(), contextProvider(javaContext('21')),
    (diagnostic) => diagnostics.push(diagnostic),
  );

  const result = await service.search('procure na memória local conhecimento relacionado ao pom.xml deste projeto');

  assert.equal(result.matchType, 'PARTIAL');
  assert.equal(result.memoryId, 'pom');
  assert.equal(diagnostics.length, 1);
  const diagnostic = diagnostics[0] as any;
  assert.equal(diagnostic.promptFingerprint, '015972e0bf5e8fb2');
  assert.equal(diagnostic.promptLength, 74);
  assert.equal(diagnostic.queryKind, 'ORIGINAL');
  assert.equal(diagnostic.buildVersion, 'unknown');
  assert.equal(diagnostic.thresholdApplied, 0.70);
  assert.equal(diagnostic.matchType, 'PARTIAL');
  assert.equal(diagnostic.reason, 'SEMANTIC_PARTIAL');
  assert.equal(diagnostic.selectedMemoryId, 'pom');
  assert.equal(diagnostic.selectedOrigin, 'MEMORY');
  assert.deepEqual(diagnostic.candidates, [{
    memoryId: 'pom', origin: 'MEMORY', similarity: 0.772113440972, contextCompatible: true,
    technicalEquivalence: false, decision: 'SELECTED', reason: 'SELECTED',
  }]);
});

test('candidato Clamp incompleto acima de 0.70 permanece PARTIAL e não SEMANTIC_FULL', async () => {
  const request = 'Implemente clamp(int valor, int minimo, int maximo) em Java 21 com limite superior exclusivo, validação minimo >= maximo e retorno limitado a maximo - 1. Adicione obrigatoriamente a sobrecarga clamp(BigDecimal valor, BigDecimal minimo, BigDecimal maximo) com o mesmo comportamento e testes JUnit específicos para as duas assinaturas.';
  const diagnostics: any[] = [];
  const interactions = {
    async findCompletedExact() { return undefined; },
    async recordSearchEmbedding() { return true; },
    async findCompletedSimilar() {
      return [{
        interaction: {
          interactionId: 'b561f29d-ab2c-4cd1-84ac-4d4f75ef2d87', sessionId: 'session-clamp-overload', workspaceKey: 'workspace-java',
          originalRequest: 'Solicitação Clamp com sobrecarga BigDecimal e testes JUnit',
          response: 'public static int clamp(int valor, int minimo, int maximo) { if (minimo >= maximo) throw new IllegalArgumentException(); return Math.max(minimo, Math.min(valor, maximo - 1)); }',
          status: 'COMPLETED' as const, createdAt: new Date(), embedding: [1, 0],
        }, similarity: 0.7881,
      }];
    },
  };
  const result = await new LocalMemoryService(
    memory({ matches: [] }), embeddings(),
    { ...contextProvider(javaContext('21')), currentWorkspaceKeys: () => ['workspace-java'] } as ProjectContextProvider & { currentWorkspaceKeys: () => readonly string[] },
    (diagnostic) => diagnostics.push(diagnostic), interactions,
  ).search(request);
  assert.equal(result.matchType, 'PARTIAL');
  assert.equal(result.origin, 'INTERACTION');
  assert.equal(result.similarity, 0.7881);
  assert.equal(diagnostics[0]?.reason, 'SEMANTIC_PARTIAL');
  assert.equal(diagnostics[0]?.selectedOrigin, 'INTERACTION');
  assert.equal(diagnostics[0]?.candidates[0]?.technicalEquivalence, false);
});

test('diagnóstico distingue consulta original de semântica sem expor o prompt', async () => {
  const diagnostics: any[] = [];
  const service = new LocalMemoryService(
    memory({ matches: [] }), embeddings(), contextProvider(javaContext('21')),
    (diagnostic) => diagnostics.push(diagnostic),
  );
  const semantic = await service.search('formulação equivalente', 'SEMANTIC');
  assert.equal(semantic.matchType, 'NONE');
  assert.equal(diagnostics[0]?.queryKind, 'SEMANTIC');
  assert.equal(diagnostics[0]?.promptFingerprint, 'ef47268c6fd90e02');
  assert.equal(diagnostics[0]?.promptLength, 22);
  assert.equal(diagnostics[0]?.buildVersion, 'unknown');
  assert.equal(diagnostics[0]?.thresholdApplied, 0.70);
  assert.deepEqual(diagnostics[0]?.candidates, []);
  assert.equal(diagnostics[0]?.matchType, 'NONE');
  assert.equal(diagnostics[0]?.reason, 'NO_CANDIDATE');
  assert.doesNotMatch(JSON.stringify(diagnostics), /formulação equivalente/);
});

test('diagnóstico registra candidato abaixo do threshold sem transformá-lo em PARTIAL', async () => {
  const diagnostics: any[] = [];
  const belowThreshold = {
    ...knowledge('below-threshold', '```text\nAtualizar endpoint requer mapear a rota e validar a resposta HTTP.\n```'),
    originalRequest: 'Como atualizar endpoint?',
    normalizedPrompt: 'como atualizar endpoint?',
  };
  const result = await new LocalMemoryService(
    memory({ matches: [match(belowThreshold, 0.69, true)] }),
    embeddings(), contextProvider(javaContext('21')), (diagnostic) => diagnostics.push(diagnostic),
  ).search('Como atualizar endpoint?');

  assert.equal(result.matchType, 'NONE');
  assert.equal(diagnostics[0]?.thresholdApplied, 0.70);
  assert.equal(diagnostics[0]?.reason, 'NO_CANDIDATE');
  assert.deepEqual(diagnostics[0]?.candidates[0], {
    memoryId: 'below-threshold', origin: 'MEMORY', similarity: 0.69,
    contextCompatible: true, technicalEquivalence: false, decision: 'REJECTED', reason: 'BELOW_THRESHOLD',
  });
});

test('deduplica as duas formulações reais de pom.xml no mesmo contexto a partir da similaridade calibrada', async () => {
  const duplicate = knowledge('pom', 'Solução anterior'); let replaced = 0;
  const service = new LocalMemoryService({
    async findExact(): Promise<undefined> { return undefined; },
    async findSimilar(): Promise<readonly LocalMemoryMatch[]> { return [match(duplicate, 0.850090208950, true)]; },
    async registerReuse(): Promise<LocalKnowledge> { return duplicate; },
    async save(): Promise<LocalKnowledge> { throw new Error('não deve inserir duplicata'); },
    async replace(): Promise<LocalKnowledge> { replaced += 1; return duplicate; },
  }, embeddings(), contextProvider(javaContext('21')));

  const result = await service.save('Registrar conhecimento reutilizável sobre o pom.xml do projeto desafio-votacao-apenas service.', 'Solução atualizada');

  assert.equal(SEMANTIC_DEDUPLICATION_THRESHOLD, 0.85);
  assert.equal(result.reusedExistingKnowledge, true);
  assert.equal(replaced, 1);
});

test('não promove solicitação ambígua a FULL mesmo quando há candidatos tecnicamente relacionados', async () => {
  const compatible = {
    ...knowledge('compatible', '```text\nAtualizar endpoint requer mapear a rota e validar a resposta HTTP.\n```'),
    originalRequest: 'Como atualizar endpoint?',
    normalizedPrompt: 'como atualizar endpoint?',
  };
  const incompatible = {
    ...knowledge('incompatible', '```text\nAtualizar endpoint requer mapear a rota e validar a resposta HTTP.\n```'),
    originalRequest: 'Como atualizar endpoint?',
    normalizedPrompt: 'como atualizar endpoint?',
  };
  let reusedId: string | undefined;
  const service = new LocalMemoryService(
    memory({
      matches: [match(incompatible, 0.94, false), match(compatible, 0.92, true)],
      onReuse: (id) => { reusedId = id; return id === compatible.id ? compatible : incompatible; },
    }),
    embeddings(),
    contextProvider(javaContext('21')),
  );

  const result = await service.search('Como atualizar endpoint?');

  assert.equal(result.matchType, 'PARTIAL');
  assert.equal(result.memoryId, compatible.id);
  assert.equal(result.similarity, 0.92);
  assert.equal(reusedId, compatible.id);
});

test('retorna NONE para contexto incompatível ou sem candidato suficiente', async () => {
  const incompatible = knowledge('incompatible', 'Solução de outra versão');
  const partialService = new LocalMemoryService(
    memory({ matches: [match(incompatible, 0.80, false)] }), embeddings(), contextProvider(javaContext('21')),
  );
  const noneService = new LocalMemoryService(memory({ matches: [] }), embeddings(), contextProvider(javaContext('21')));

  const partial = await partialService.search('Como atualizar endpoint?');
  const none = await noneService.search('Como atualizar endpoint?');

  assert.deepEqual(partial, { matchType: 'NONE', contextCompatible: false });
  assert.deepEqual(none, { matchType: 'NONE', contextCompatible: false });
});

test('bloqueia segredo, falha de embedding e falha de armazenamento', async () => {
  const healthy = new LocalMemoryService(memory({ matches: [] }), embeddings(), contextProvider(javaContext('21')));
  await assert.rejects(() => healthy.search('ghp_abcdefghijklmnopqrstuvwxyz123456'), /sensível/);

  const embeddingFailure = new LocalMemoryService(
    memory({ matches: [] }), { async generate() { throw new Error('model unavailable'); } }, contextProvider(javaContext('21')),
  );
  await assert.rejects(() => embeddingFailure.search('Pergunta segura'), /model unavailable/);

  const storageFailure = new LocalMemoryService(
    memory({ matches: [], failSave: true }), embeddings(), contextProvider(javaContext('21')),
  );
  await assert.rejects(() => storageFailure.save('Pergunta segura', 'Solução segura'), /storage unavailable/);
});

test('não devolve memória legada que contenha credencial sintética', async () => {
  const unsafe = knowledge('unsafe', `Authorization: Bearer ${'q'.repeat(24)}`);
  const service = new LocalMemoryService(
    memory({ matches: [match(unsafe, 0.99, true)] }), embeddings(), contextProvider(javaContext('21')),
  );

  assert.deepEqual(await service.search('Como configurar o cliente?'), {
    matchType: 'NONE', contextCompatible: false,
  });
});

test('MongoDB indisponível não impede o agent loop de receber estado claro', async () => {
  const unavailable = new LocalMemoryService({
    async findExact(): Promise<undefined> { throw new MongoMemoryUnavailableError(new Error('connection refused')); },
    async findSimilar(): Promise<readonly LocalMemoryMatch[]> { return []; },
    async registerReuse(): Promise<undefined> { return undefined; },
    async save(): Promise<LocalKnowledge> { throw new MongoMemoryUnavailableError(new Error('connection refused')); },
  }, embeddings(), contextProvider(javaContext('21')));

  assert.deepEqual(await unavailable.search('Pergunta técnica'), { matchType: 'NONE', contextCompatible: false, memoryUnavailable: true });
  assert.deepEqual(await unavailable.save('Pergunta técnica', 'Solução'), { memoryId: '', reusedExistingKnowledge: false, memoryUnavailable: true });
});

function javaContext(version: string): ProjectContext {
  return { languages: [{ name: 'JAVA', version }], frameworks: [{ name: 'SPRING_BOOT', version: '4.1.1' }], buildTool: 'MAVEN' };
}

function contextProvider(context: ProjectContext) {
  return { async capture(): Promise<ProjectContext> { return context; } };
}

function embeddings(): LocalEmbeddingProvider {
  return { async generate(): Promise<readonly number[]> { return [1, 0]; } };
}

function knowledge(id: string, response: string): LocalKnowledge {
  return { id, originalRequest: 'prompt', normalizedPrompt: 'prompt', contextKey: projectContextKey(javaContext('21')), response, createdAt: '2026-09-14T00:00:00.000Z', lastUsedAt: '2026-09-14T00:00:00.000Z', reuseCount: 0, embedding: [1, 0] };
}

function match(knowledgeEntry: LocalKnowledge, similarity: number, contextCompatible: boolean): LocalMemoryMatch {
  return { knowledge: knowledgeEntry, similarity, contextCompatible };
}

function memory(options: {
  readonly exact?: LocalKnowledge;
  readonly matches: readonly LocalMemoryMatch[];
  readonly onReuse?: (id: string) => LocalKnowledge;
  readonly failSave?: boolean;
}): LocalMemoryStore {
  return {
    async findExact(prompt: string): Promise<LocalKnowledge | undefined> { return options.exact !== undefined && normalizePrompt(prompt) === options.exact.normalizedPrompt ? options.exact : undefined; },
    async findSimilar(): Promise<readonly LocalMemoryMatch[]> { return options.matches; },
    async registerReuse(id: string): Promise<LocalKnowledge> { return options.onReuse?.(id) ?? knowledge(id, 'Resposta'); },
    async save(): Promise<LocalKnowledge> {
      if (options.failSave) {
        throw new Error('storage unavailable');
      }
      return knowledge('stored', 'Resposta');
    },
  };
}

test('requisitos adicionais permanecem PARTIAL mesmo com alta similaridade e resposta tecnicamente relevante', async () => {
  const origin = 'workspace-java';
  const provider = { ...contextProvider(javaContext('21')), currentWorkspaceKeys: () => [origin] };
  for (const [originalRequest, extra, response] of [
    ['Explique interfaces e classes abstratas em Java 21.', 'Adicionalmente, compare os casos de uso em uma tabela.', 'Interfaces descrevem contratos. Classes abstratas podem compartilhar estado.'],
    ['Descreva o ciclo de vida de uma conexão.', ' Inclua as condições de retry e um exemplo de timeout.', 'Uma conexão é aberta, usada e encerrada.'],
    ['Explain Java interfaces.', ' Include a migration plan and rollback steps.', 'An interface declares a contract for its implementors.'],
    ['Describe cache eviction.', '\n\nAlso provide a sequence diagram and an alternative for constrained memory.', 'Cache eviction removes entries when the configured capacity is reached.'],
  ] as const) {
    const stored = { ...knowledge('scope-memory', originalRequest), originalRequest, normalizedPrompt: normalizePrompt(originalRequest), response };
    const mem = new LocalMemoryService(memory({ exact: stored, matches: [match(stored, 0.999, true)], onReuse: () => stored }), embeddings(), provider);
    const interactions = {
      async findCompletedExact(prompt: string) { return normalizePrompt(prompt) === normalizePrompt(originalRequest) ? { interactionId: 'scope-interaction', sessionId: 'session', workspaceKey: origin, originalRequest, response, status: 'COMPLETED' as const, createdAt: new Date(), metadata: { captureSource: 'STOP_TRANSCRIPT' as const, responseProvenance: 'COPILOT_FINAL_ANSWER_V1' as const, responseTurnId: '0', responseInteractionId: 'request', responseMessageId: 'answer', correlationVersion: '1', traceDecisionId: 'trace-scope', correlationWorkspaceKey: origin } } : undefined; },
      async findCompletedSimilar() {
        return [{ similarity: 0.999, interaction: { interactionId: 'scope-interaction', sessionId: 'session',
          workspaceKey: origin, originalRequest, response, status: 'COMPLETED' as const, createdAt: new Date() } }];
      },
    };
    const capture = new LocalMemoryService(memory({ matches: [] }), embeddings(), provider, undefined, interactions);
    for (const service of [mem, capture]) {
      const modified = await service.search(originalRequest + (extra.startsWith('Adicionalmente') ? ' ' : '') + extra);
      assert.equal(modified.matchType, 'PARTIAL', `${originalRequest} | ${extra}`);
      assert.equal(modified.reusableSolution, response);
      assert.equal((await service.search(originalRequest)).matchType, 'FULL');
    }
  }
});

test('25CM compara paráfrases com escopo completo e preserva extensões PT-BR e EN', async () => {
  const cases = [
    {
      history: 'Explique em duas frases a diferença entre arrays e listas em Java 21. Não execute comandos nem modifique arquivos.',
      equivalent: 'Descreva em 2 frases as diferenças entre lista e arrays no Java 21. Não altere arquivos nem execute comandos.',
      answer: 'Em Java 21, um array tem comprimento fixo. Uma lista fornece operações de coleção, cuja disponibilidade depende da implementação.',
      extensions: [
        ['versão', 'Java 21', 'Java 17'],
        ['quantidade', '2 frases', '3 frases'],
        ['negação', 'Não altere arquivos', 'Altere arquivos'],
        ['formato', 'Java 21.', 'Java 21 em uma tabela.'],
        ['escopo', 'Não altere', 'Inclua exemplos executáveis. Não altere'],
        ['quantificador', 'lista e arrays', 'todas as listas e arrays'],
      ],
    },
    {
      history: 'Explain in two sentences the difference between a semaphore and a latch in Java 17. Do not modify files or run commands.',
      equivalent: 'Describe in 2 sentences the differences between a latch and a semaphore in Java 17. Do not execute commands or change files.',
      answer: 'In Java 17, a semaphore regulates how many entrants can obtain permits. A latch lets waiting threads proceed once its count reaches zero.',
      extensions: [
        ['version', 'Java 17', 'Java 21'],
        ['quantity', '2 sentences', '4 sentences'],
        ['negation', 'Do not execute', 'Execute'],
        ['delivery', 'Java 17.', 'Java 17 as JSON.'],
        ['restriction', 'change files.', 'change files or use the network.'],
        ['scope', 'Do not execute', 'Give a migration plan. Do not execute'],
      ],
    },
  ] as const;
  for (const fixture of cases) {
    const historical = { ...knowledge('semantic-scope', fixture.history), originalRequest: fixture.history, response: fixture.answer };
    const service = new LocalMemoryService(memory({ matches: [match(historical, 0.99, true)], onReuse: () => historical }),
      embeddings(), contextProvider(javaContext('21')));
    assert.equal((await service.search(fixture.equivalent)).matchType, 'FULL', fixture.equivalent);
    for (const [name, from, to] of fixture.extensions) {
      assert.equal((await service.search(fixture.equivalent.replace(from, to))).matchType, 'PARTIAL', name);
    }
    const unproved = { ...historical, response: fixture.answer + ' A further sentence.' };
    const incomplete = new LocalMemoryService(memory({ matches: [match(unproved, 0.99, true)] }), embeddings(), contextProvider(javaContext('21')));
    assert.equal((await incomplete.search(fixture.equivalent)).matchType, 'PARTIAL', 'answer violates sentence count');
  }
});

test('25CM replay operational recupera a paráfrase da 25CK e preserva a tabela adicional', async () => {
  const origin = 'workspace-java';
  const originalRequest = 'TESTE-CAPTURA-25BG-01\n\nExplique em três frases a diferença entre interface e classe abstrata em Java 25.\n\nInicie a resposta com TESTE-CAPTURA-25BG-01. Não execute comandos nem modifique arquivos.';
  const equivalent = 'TESTE-CAPTURA-25BG-01\n\nDescreva em três frases as principais diferenças entre classes abstratas e interfaces no Java 25.\n\nComece a resposta com TESTE-CAPTURA-25BG-01. Não altere arquivos nem execute comandos.';
  const expanded = originalRequest.replace('. Não execute', '.\n\nAdicionalmente, apresente uma tabela comparativa sobre construtores, atributos, métodos e herança múltipla.\n\nNão execute');
  const response = 'TESTE-CAPTURA-25BG-01 Uma interface define um contrato com métodos e constantes que as classes implementadoras devem seguir, embora também possa fornecer métodos padrão e privados. Uma classe abstrata pode conter métodos abstratos e concretos, campos de estado e construtores, servindo como base para uma hierarquia com herança única. No Java 25, uma classe pode implementar várias interfaces, mas estender apenas uma classe abstrata ou concreta.';
  const interactions = {
    async findCompletedExact() { return undefined; },
    async findCompletedSimilar() {
      return [{ similarity: 0.99, interaction: { interactionId: '25ck-replay', sessionId: 'test-only', workspaceKey: origin,
        originalRequest, response, status: 'COMPLETED' as const, createdAt: new Date() } }];
    },
  };
  const provider = { ...contextProvider(javaContext('25')), currentWorkspaceKeys: () => [origin] };
  const service = new LocalMemoryService(memory({ matches: [] }), embeddings(), provider, undefined, interactions);
  assert.equal((await service.search(equivalent)).matchType, 'FULL');
  assert.equal((await service.search(expanded)).matchType, 'PARTIAL');
});
