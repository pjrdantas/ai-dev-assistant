import assert from 'node:assert/strict';
import test from 'node:test';

import { LocalQuery } from '../src/intake/localQuery.js';
import type { MemorySearchResult } from '../src/knowledge/localMemoryService.js';

function result(matchType: MemorySearchResult['matchType']): MemorySearchResult {
  return { matchType, contextCompatible: matchType !== 'NONE', reusableSolution: matchType === 'NONE' ? undefined : 'instruções locais' };
}

test('consulta FULL e apresenta localmente sem depender do Copilot', async () => {
  let searches = 0;
  let presented: MemorySearchResult | undefined;
  const query = new LocalQuery(
    { async search() { searches += 1; return result('FULL'); } },
    { async present(value) { presented = value; return 'DONE'; }, async presentError() { assert.fail('não deveria falhar'); } },
  );

  assert.equal(await query.run('Como corrigir?'), 'DONE');
  assert.equal(searches, 1);
  assert.equal(presented?.matchType, 'FULL');
});

test('mantém PARTIAL e NONE como decisões locais explícitas', async () => {
  const seen: string[] = [];
  for (const matchType of ['PARTIAL', 'NONE'] as const) {
    await new LocalQuery(
      { async search() { return result(matchType); } },
      { async present(value) { seen.push(value.matchType); return 'DONE'; }, async presentError() { assert.fail('não deveria falhar'); } },
    ).run('Pergunta');
  }
  assert.deepEqual(seen, ['PARTIAL', 'NONE']);
});

test('não encaminha automaticamente nem executa modelo ao confirmar FULL', async () => {
  let copied = false;
  const action = await new LocalQuery(
    { async search() { return result('FULL'); } },
    { async present() { return copied ? 'COPY_FOR_COPILOT' : 'DONE'; }, async presentError() { assert.fail('não deveria falhar'); } },
  ).run('Pergunta');
  assert.equal(action, 'DONE');
  assert.equal(copied, false);
});

test('trata erro da consulta sem chamar outro provider', async () => {
  let errorShown = false;
  const action = await new LocalQuery(
    { async search() { throw new Error('Mongo indisponível'); } },
    { async present() { assert.fail('não deveria apresentar resultado'); }, async presentError() { errorShown = true; } },
  ).run('Pergunta');
  assert.equal(action, 'DONE');
  assert.equal(errorShown, true);
});

test('não consulta memória para entrada vazia', async () => {
  let called = false;
  const action = await new LocalQuery(
    { async search() { called = true; return result('NONE'); } },
    { async present() { return 'DONE'; }, async presentError() { assert.fail('não deveria falhar'); } },
  ).run('   ');
  assert.equal(action, 'CANCELLED');
  assert.equal(called, false);
});
