import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import test from 'node:test';
import { PassThrough } from 'node:stream';
import { InputLimitError, readUtf8WithinLimit } from '../src/shared/boundedInput.js';
import { MAX_TRANSCRIPT_BYTES, TranscriptResponseExtractor } from '../src/interactions/transcriptResponseExtractor.js';

test('limita stdin por bytes, preserva UTF-8 multibyte e rejeita o byte acima do limite', async () => {
  const input = new PassThrough();
  const bytes = Buffer.from('ação', 'utf8');
  const read = readUtf8WithinLimit(input, bytes.byteLength);
  input.end(Buffer.concat([bytes.subarray(0, 3), bytes.subarray(3)]));
  assert.equal(await read, 'ação');

  const oversized = new PassThrough();
  const oversizedRead = readUtf8WithinLimit(oversized, bytes.byteLength);
  oversized.end(Buffer.concat([bytes, Buffer.from('x')]));
  await assert.rejects(oversizedRead, InputLimitError);
});

const correlation = { interactionId: 'local-request', workspaceKey: 'workspace-a' };
const marker = '<!-- AI_DEV_ASSISTANT_CORRELATION v=1 interactionId=local-request workspaceKey=workspace-a traceDecisionId=trace classification=NONE -->';
const user = { type: 'user.message', data: { content: marker, turnId: 0, interactionId: 'copilot-request' } };
const final = { type: 'assistant.message', data: {
  turnId: 0, interactionId: 'copilot-request', messageId: 'answer', phase: 'final_answer', content: 'resposta final',
} };
const internal = { type: 'model.message', data: { message: { role: 'assistant', content: '{"scope":"local"}' } } };
const laterUser = { type: 'user.message', data: { content: 'outro pedido', turnId: 1, interactionId: 'other' } };
const laterFinal = { ...final, data: { ...final.data, turnId: 1, interactionId: 'other', content: 'outra resposta' } };
const transcript = (events: unknown[]) => events.map((event) => JSON.stringify(event)).join('\n');

test('seleciona o final correlacionado mesmo com eventos internos e outro turno posterior', () => {
  assert.deepEqual(new TranscriptResponseExtractor().extractContent(transcript([user, final, internal, laterUser, laterFinal]), correlation), {
    kind: 'FOUND', response: 'resposta final', provenance: { turnId: '0', interactionId: 'copilot-request', messageId: 'answer' },
    readStatus: 'OK', structure: 'JSONL',
  });
});

test('recusa final ausente, duplicado, de outro turno ou formato legado', () => {
  const intermediate = { ...final, data: { ...final.data, phase: 'commentary' } };
  for (const events of [[user, intermediate, internal, laterUser, laterFinal], [user, final, final],
    [user, laterFinal], [user, final, user], [{ role: 'assistant', content: 'legado' }]]) {
    const extraction = new TranscriptResponseExtractor().extractContent(transcript(events), correlation);
    assert.equal(extraction.kind, 'UNAVAILABLE');
    assert.equal(extraction.kind === 'UNAVAILABLE' && extraction.reason, 'FINAL_RESPONSE_NOT_FOUND');
  }
});

test('recusa resposta final com credencial sintética', () => {
  const response = { ...final, data: { ...final.data, content: 'Authorization: Bearer ' + 'z'.repeat(24) } };
  assert.deepEqual(new TranscriptResponseExtractor().extractContent(JSON.stringify([user, response]), correlation), {
    kind: 'UNAVAILABLE', reason: 'SENSITIVE_RESPONSE', readStatus: 'OK', structure: 'JSON',
  });
});

test('falha de transcript não fabrica resposta', async () => {
  const extractor = new TranscriptResponseExtractor();

  assert.deepEqual(
    await extractor.extractFinalAssistantResponse(undefined),
    {
      kind: 'UNAVAILABLE',
      reason: 'TRANSCRIPT_PATH_MISSING',
      readStatus: 'NOT_ATTEMPTED',
      structure: 'UNKNOWN',
    },
  );

  assert.deepEqual(
    await extractor.extractFinalAssistantResponse(
      join(tmpdir(), 'inexistente-ai-dev-assistant.json'),
    ),
    {
      kind: 'UNAVAILABLE',
      reason: 'TRANSCRIPT_NOT_FOUND',
      readStatus: 'FAILED',
      structure: 'UNKNOWN',
    },
  );
});

test('rejeita transcript acima do limite de bytes sem extrair resposta parcial', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'ai-dev-assistant-transcript-'));
  try {
    const path = join(directory, 'large.json');
    await writeFile(path, Buffer.alloc(MAX_TRANSCRIPT_BYTES + 1, 0x78));

    assert.deepEqual(
      await new TranscriptResponseExtractor().extractFinalAssistantResponse(path),
      { kind: 'UNAVAILABLE', reason: 'TRANSCRIPT_TOO_LARGE', readStatus: 'FAILED', structure: 'UNKNOWN' },
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('aceita transcript exatamente no limite de bytes', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'ai-dev-assistant-transcript-'));
  try {
    const path = join(directory, 'limit.json');
    const prefix = JSON.stringify([user, { ...final, filler: '' }]).slice(0, -3);
    const suffix = '"}]';
    const content = 'x'.repeat(MAX_TRANSCRIPT_BYTES - Buffer.byteLength(prefix + suffix));
    const transcript = prefix + content + suffix;
    assert.equal(Buffer.byteLength(transcript), MAX_TRANSCRIPT_BYTES);
    await writeFile(path, transcript, 'utf8');

    const result = await new TranscriptResponseExtractor().extractFinalAssistantResponse(path, correlation);
    assert.equal(result.kind, 'FOUND');
    assert.equal(result.response, 'resposta final');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('trata JSON inválido, JSONL inválido e arquivo vazio como indisponíveis', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'ai-dev-assistant-transcript-'));
  try {
    const extractor = new TranscriptResponseExtractor();
    for (const [name, content] of [
      ['invalid.json', '{'],
      ['invalid.jsonl', '{"role":"assistant"}\nnot-json\n'],
      ['empty.jsonl', ' \n\t'],
    ] as const) {
      const path = join(directory, name);
      await writeFile(path, content, 'utf8');
      assert.deepEqual(await extractor.extractFinalAssistantResponse(path), name === 'empty.jsonl'
        ? { kind: 'UNAVAILABLE', reason: 'TRANSCRIPT_EMPTY', readStatus: 'OK', structure: 'EMPTY' }
        : { kind: 'UNAVAILABLE', reason: 'TRANSCRIPT_UNRECOGNIZED', readStatus: 'OK', structure: 'UNKNOWN' });
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('rejeita profundidade e quantidade excessivas de linhas JSONL', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'ai-dev-assistant-transcript-'));
  try {
    const extractor = new TranscriptResponseExtractor();
    const deepPath = join(directory, 'deep.json');
    await writeFile(deepPath, `${'['.repeat(101)}0${']'.repeat(101)}`, 'utf8');
    assert.deepEqual(await extractor.extractFinalAssistantResponse(deepPath), {
      kind: 'UNAVAILABLE',
      reason: 'TRANSCRIPT_TOO_DEEP',
      readStatus: 'OK',
      structure: 'UNKNOWN',
    });

    const linesPath = join(directory, 'lines.jsonl');
    await writeFile(linesPath, `${'{"role":"user"}\n'.repeat(10_001)}`, 'utf8');
    assert.deepEqual(await extractor.extractFinalAssistantResponse(linesPath), {
      kind: 'UNAVAILABLE',
      reason: 'TRANSCRIPT_TOO_MANY_LINES',
      readStatus: 'OK',
      structure: 'JSONL',
    });

    const objectsPath = join(directory, 'objects.json');
    await writeFile(objectsPath, `[${Array.from({ length: 50_001 }, () => '{}').join(',')}]`, 'utf8');
    assert.deepEqual(await extractor.extractFinalAssistantResponse(objectsPath), {
      kind: 'UNAVAILABLE',
      reason: 'TRANSCRIPT_TOO_MANY_OBJECTS',
      readStatus: 'OK',
      structure: 'UNKNOWN',
    });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('não persiste resposta final acima do limite de texto', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'ai-dev-assistant-transcript-'));
  try {
    const path = join(directory, 'response-too-large.json');
    await writeFile(path, JSON.stringify([user, { ...final, data: { ...final.data, content: 'x'.repeat(2 * 1024 * 1024 + 1) } }]), 'utf8');
    assert.deepEqual(await new TranscriptResponseExtractor().extractFinalAssistantResponse(path, correlation), {
      kind: 'UNAVAILABLE',
      reason: 'FINAL_RESPONSE_TOO_LARGE',
      readStatus: 'OK',
      structure: 'JSON',
    });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('classifica leitura interrompida ou com erro sem expor conteúdo', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'ai-dev-assistant-transcript-'));
  try {
    const extractor = new TranscriptResponseExtractor();
    assert.deepEqual(await extractor.extractFinalAssistantResponse(directory), {
      kind: 'UNAVAILABLE',
      reason: 'TRANSCRIPT_READ_FAILED',
      readStatus: 'FAILED',
      structure: 'UNKNOWN',
    });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('bloqueia recuperação de captura histórica sem procedência verificável', async () => {
  const { isReusableCapturedInteraction } = await import('../src/infrastructure/mongo/mongoInteractionStore.js');
  const record = {
    originalRequest: 'Implemente a alteração no workspace',
    response: 'Resposta técnica final suficientemente longa.',
    workspaceKey: 'workspace-a',
    metadata: { captureSource: 'STOP_TRANSCRIPT', correlationVersion: '1', traceDecisionId: 'trace', correlationWorkspaceKey: 'workspace-a' },
  };
  assert.equal(isReusableCapturedInteraction(record), false);
  assert.equal(isReusableCapturedInteraction({ ...record, metadata: {
    ...record.metadata, responseProvenance: 'COPILOT_FINAL_ANSWER_V1', responseTurnId: '0',
    responseInteractionId: 'copilot-request', responseMessageId: 'answer',
  } }), true);
});

test('captura reduzida exige a base recuperada e complemento na resposta final', () => {
  const base = 'A interface descreve um contrato.';
  const prompt = marker + '\n\n<!-- AI_DEV_ASSISTANT_REUSE_V1 length=' + base.length + ' -->\n' + base;
  const extract = (content: string) => new TranscriptResponseExtractor().extractContent(transcript([
    { ...user, data: { ...user.data, content: prompt } },
    { ...final, data: { ...final.data, content } },
  ]), correlation);
  assert.equal(extract('Somente um exemplo Java.').kind, 'UNAVAILABLE');
  assert.equal(extract(base).kind, 'UNAVAILABLE');
  assert.equal(extract(base + '\n\nExemplo Java.').kind, 'FOUND');
});
