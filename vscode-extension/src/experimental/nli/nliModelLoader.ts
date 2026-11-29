import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type * as ort from 'onnxruntime-web';

export interface NliTokenizer { encode(text: string, options: { readonly text_pair: string; readonly return_token_type_ids: boolean }): { readonly ids: readonly number[]; readonly attentionMask?: readonly number[]; readonly typeIds?: readonly number[] }; }
export interface LoadedNliModel { readonly tokenizer: NliTokenizer; readonly session: ort.InferenceSession; readonly runtime: typeof import('onnxruntime-web'); readonly labelMap: Readonly<Record<number, 'ENTAILMENT' | 'CONTRADICTION' | 'NEUTRAL'>>; readonly maxPositionEmbeddings: number; }
export interface NliModelLoaderOptions { readonly modelSha256: string; readonly tokenizerSha256: string; readonly sentencepieceSha256?: string; readonly labelMap?: Readonly<Record<number, 'ENTAILMENT' | 'CONTRADICTION' | 'NEUTRAL'>>; readonly maxPositionEmbeddings?: number; }
/** Injection seam for tests; production uses the same local dynamic imports as before. */
export interface NliLoaderDependencies {
  readonly importTokenizer?: () => Promise<typeof import('@huggingface/tokenizers', { with: { 'resolution-mode': 'import' } })>;
  readonly importOnnxRuntime?: () => Promise<typeof import('onnxruntime-web', { with: { 'resolution-mode': 'import' } })>;
}
const DEFAULT_LABEL_MAP = { 0: 'ENTAILMENT', 1: 'NEUTRAL', 2: 'CONTRADICTION' } as const;

/**
 * Individual phase codes permit a safe worker-level diagnosis without exposing
 * arbitrary native runtime exception text, stack traces or local model paths.
 * Error.cause stays inside the worker process for authorized local diagnosis.
 */
async function phase<T>(code: string, action: () => Promise<T> | T): Promise<T> {
  try { return await action(); }
  catch (cause) { throw new Error(code, { cause }); }
}

export async function loadNliModel(directory: string, options: NliModelLoaderOptions, dependencies: NliLoaderDependencies = {}): Promise<LoadedNliModel> {
  // Integrity must be verified before importing a tokenizer or creating a session.
  const model = await readVerified(join(directory, 'model.onnx'), options.modelSha256, 'MODEL_INTEGRITY_FAILURE');
  const tokenizerBytes = await readVerified(join(directory, 'tokenizer.json'), options.tokenizerSha256, 'MODEL_INTEGRITY_FAILURE');
  if (options.sentencepieceSha256) await readVerified(join(directory, 'sentencepiece.bpe.model'), options.sentencepieceSha256, 'MODEL_INTEGRITY_FAILURE');

  const tokenizerLibrary = await phase('TOKENIZER_IMPORT_FAILURE', () => (dependencies.importTokenizer ?? (() => import('@huggingface/tokenizers')))());
  const runtime = await phase('ONNX_RUNTIME_IMPORT_FAILURE', () => (dependencies.importOnnxRuntime ?? (() => import('onnxruntime-web')))());
  const parsedTokenizer = await phase('TOKENIZER_JSON_FAILURE', () => JSON.parse(tokenizerBytes.toString('utf8')) as unknown);
  const tokenizer = await phase('TOKENIZER_CONSTRUCTION_FAILURE', () => new tokenizerLibrary.Tokenizer(parsedTokenizer, {}) as unknown as NliTokenizer);
  const session = await phase('ONNX_SESSION_CREATE_FAILURE', () => runtime.InferenceSession.create(model));
  if (!session.inputNames.includes('input_ids') || !session.inputNames.includes('attention_mask') || !session.outputNames.includes('logits')) {
    // Do not return an unusable session; callers may dispose the worker on this error.
    throw new Error('ONNX_IO_MISMATCH');
  }
  return { tokenizer, session, runtime, labelMap: options.labelMap ?? inferLabelMap(session) ?? DEFAULT_LABEL_MAP, maxPositionEmbeddings: options.maxPositionEmbeddings ?? 514 };
}

function inferLabelMap(session: ort.InferenceSession): Readonly<Record<number, 'ENTAILMENT' | 'CONTRADICTION' | 'NEUTRAL'>> | undefined {
  const metadata = (session as unknown as { readonly metadata?: Readonly<Record<string, string>> }).metadata;
  const raw = metadata?.id2label;
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const result: Record<number, 'ENTAILMENT' | 'CONTRADICTION' | 'NEUTRAL'> = {};
    for (const [key, value] of Object.entries(parsed)) {
      const index = Number(key); const label = typeof value === 'string' ? value.toUpperCase() : '';
      if (Number.isSafeInteger(index) && (label === 'ENTAILMENT' || label === 'CONTRADICTION' || label === 'NEUTRAL')) result[index] = label;
    }
    if (Object.keys(result).length === 3) return result;
    const inverseRaw = metadata?.label2id;
    if (!inverseRaw) return undefined;
    const inverse = JSON.parse(inverseRaw) as Record<string, unknown>;
    const inverted: Record<number, 'ENTAILMENT' | 'CONTRADICTION' | 'NEUTRAL'> = {};
    for (const [label, value] of Object.entries(inverse)) {
      const normalized = label.toUpperCase(); const index = typeof value === 'number' ? value : Number(value);
      if (Number.isSafeInteger(index) && (normalized === 'ENTAILMENT' || normalized === 'CONTRADICTION' || normalized === 'NEUTRAL')) inverted[index] = normalized;
    }
    return Object.keys(inverted).length === 3 ? inverted : undefined;
  } catch { return undefined; }
}

async function readVerified(path: string, expected: string, code: string): Promise<Buffer> {
  try { const bytes = await readFile(path); const actual = createHash('sha256').update(bytes).digest('hex'); if (actual !== expected) throw new Error(code); return bytes; } catch (error) { if (error instanceof Error && error.message === code) throw error; throw new Error('MODEL_NOT_FOUND'); }
}
