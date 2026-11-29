import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { MongoClient } from 'mongodb';

import { MongoConnectionManager, MongoMemoryUnavailableError } from '../src/infrastructure/mongo/mongoConnectionManager.js';
import { MongoInteractionStore } from '../src/infrastructure/mongo/mongoInteractionStore.js';

test('MongoDB temporário: acentos e quebras de linha persistem, e concorrência não cruza sessão/workspace', async (t) => {
  const uri = process.env.AI_DEV_ASSISTANT_E3_HOOK_MONGODB_URI?.trim();
  if (uri === undefined || uri.length === 0) { t.skip('defina AI_DEV_ASSISTANT_E3_HOOK_MONGODB_URI para MongoDB efêmero'); return; }
  const database = `ai_dev_assistant_integrity_${randomUUID().replaceAll('-', '')}`;
  const connection = new MongoConnectionManager({ uri, database });
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 1_500, connectTimeoutMS: 1_500 });
  try {
    try { await connection.database(); } catch (error) { if (error instanceof MongoMemoryUnavailableError) { t.skip('MongoDB temporário indisponível'); return; } throw error; }
    const store = new MongoInteractionStore(connection);
    const prompt = 'Explique a configuração UTF-8: ação, cedilha e linha 2.\nPreserve exatamente.';
    await store.save({ interactionId: 'integrity-a', sessionId: 'session-a', workspaceKey: 'workspace-a', originalRequest: prompt, status: 'PENDING', createdAt: new Date(1) });
    assert.equal(await store.recordMemoryMatch(prompt, 'PARTIAL', ['workspace-a']), true);
    const db = (await connection.database()).collection('interactions');
    assert.equal((await db.findOne({ interactionId: 'integrity-a' }))?.originalRequest, prompt);
    assert.equal((await db.findOne({ interactionId: 'integrity-a' }))?.memoryMatchType, 'PARTIAL');

    await store.save({ interactionId: 'integrity-corrupted', sessionId: 'session-corrupted', workspaceKey: 'workspace-corrupted', originalRequest: 'mem├│ria classifica├º├úo c├ílculo n├úo', status: 'PENDING', createdAt: new Date(1) });
    assert.equal(await store.recordMemoryMatch('memória classificação cálculo não', 'NONE', ['workspace-corrupted']), true);
    assert.equal((await db.findOne({ interactionId: 'integrity-corrupted' }))?.memoryMatchType, 'NONE');

    await store.save({ interactionId: 'integrity-b1', sessionId: 'session-b1', workspaceKey: 'workspace-b', originalRequest: prompt, status: 'PENDING', createdAt: new Date(2) });
    await store.save({ interactionId: 'integrity-b2', sessionId: 'session-b2', workspaceKey: 'workspace-b', originalRequest: prompt, status: 'PENDING', createdAt: new Date(3) });
    assert.equal(await store.recordMemoryMatch(prompt, 'FULL', ['workspace-b']), false);
    assert.equal((await db.find({ workspaceKey: 'workspace-b' }).toArray()).every((entry) => entry.memoryMatchType === undefined), true);
  } finally {
    try { await client.connect(); await client.db(database).dropDatabase(); } catch { /* isolated cleanup best effort */ }
    await client.close();
    await connection.close();
  }
});
