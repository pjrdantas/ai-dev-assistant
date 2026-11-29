import assert from 'node:assert/strict';
import test from 'node:test';

import { createJsonTextToolResult } from '../src/shared/textToolResult.js';

class FakeLanguageModelTextPart {
  public constructor(public readonly value: string) {}
}

class FakeLanguageModelDataPart {
  public constructor(public readonly data: Uint8Array) {}
}

test('resultado de tool é construído como LanguageModelTextPart legível', () => {
  const result = createJsonTextToolResult(
    { matchType: 'FULL', reusableSolution: 'solução completa' },
    (text) => new FakeLanguageModelTextPart(text),
    (content) => ({ content }),
  );

  assert.equal(result.content.length, 1);
  assert.ok(result.content[0] instanceof FakeLanguageModelTextPart);
  assert.equal(result.content[0]?.value, JSON.stringify({ matchType: 'FULL', reusableSolution: 'solução completa' }, null, 2));
  assert.equal(result.content[0] instanceof FakeLanguageModelDataPart, false);
});
