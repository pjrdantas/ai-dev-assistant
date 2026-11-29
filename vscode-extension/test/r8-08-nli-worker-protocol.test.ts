import assert from 'node:assert/strict';
import test from 'node:test';
import { parseWorkerMessage, serializeWorkerRequest } from '../src/experimental/nli/nliWorkerProtocol.js';

test('R8-08 protocol accepts correlated result and rejects oversized messages', () => {
  const request = { version: 1 as const, type: 'infer' as const, requestId: 'req-1', evidence: 'evidence', requirement: 'requirement' };
  assert.match(serializeWorkerRequest(request, 1024), /req-1/);
  assert.equal(parseWorkerMessage(JSON.stringify({ version: 1, type: 'result', requestId: 'req-1', label: 'ENTAILMENT', probabilities: [0.8, 0.1, 0.1], tokenCount: 4, tokenizationMs: 1, inferenceMs: 2 }), 1024).requestId, 'req-1');
  assert.throws(() => parseWorkerMessage('x'.repeat(1025), 1024), /MESSAGE_TOO_LARGE/);
  assert.throws(() => parseWorkerMessage(JSON.stringify({ version: 2, type: 'result', requestId: 'x' }), 1024), /INCOMPATIBLE_MESSAGE/);
});
