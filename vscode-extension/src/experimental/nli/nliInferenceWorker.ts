import { createInterface } from 'node:readline';
import type * as ort from 'onnxruntime-web';
import { loadNliModel, type LoadedNliModel } from './nliModelLoader.js';
import { parseWorkerRequest, type NliWorkerRequest, type NliWorkerResponse } from './nliWorkerProtocol.js';

export interface NliWorkerRuntime { load(directory: string, maxInputTokens: number): Promise<LoadedNliModel>; }
export async function runNliInferenceWorker(runtime: NliWorkerRuntime = { load: (directory, maxInputTokens) => loadNliModel(directory, { modelSha256: process.env.NLI_MODEL_SHA256 ?? '', tokenizerSha256: process.env.NLI_TOKENIZER_SHA256 ?? '', sentencepieceSha256: process.env.NLI_SENTENCEPIECE_SHA256, maxPositionEmbeddings: maxInputTokens + 2 }) }): Promise<void> {
  let model: LoadedNliModel | undefined;
  const output = (message: NliWorkerResponse) => process.stdout.write(`${JSON.stringify(message)}\n`);
  const input = createInterface({ input: process.stdin, crlfDelay: Infinity });
  for await (const line of input) {
    let request: NliWorkerRequest;
    try { request = parseWorkerRequest(line, 64 * 1024); } catch (error) { output({ version: 1, type: 'error', requestId: 'unknown', code: error instanceof Error ? error.message : 'INVALID_MESSAGE', message: 'Mensagem inválida.' }); continue; }
    try {
      if (request.type === 'initialize') {
        model = await runtime.load(request.modelDirectory, request.maxInputTokens);
        output({ version: 1, type: 'ready', requestId: request.requestId, inputNames: model.session.inputNames, outputNames: model.session.outputNames });
      } else if (request.type === 'infer') {
        if (!model) throw new Error('RUNTIME_UNAVAILABLE');
        const started = performance.now();
        const encoding = model.tokenizer.encode(request.evidence, { text_pair: request.requirement, return_token_type_ids: true });
        const tokenCount = encoding.ids.length;
        if (tokenCount < 2 || tokenCount > model.maxPositionEmbeddings - 2) throw new Error('INPUT_TOO_LONG');
        const tokenizationMs = performance.now() - started;
        const ids = new BigInt64Array(encoding.ids.map((value) => BigInt(value)));
        const mask = new BigInt64Array(tokenCount).fill(1n);
        const feeds: Record<string, ort.Tensor> = { input_ids: new model.runtime.Tensor('int64', ids, [1, tokenCount]), attention_mask: new model.runtime.Tensor('int64', mask, [1, tokenCount]) };
        if (model.session.inputNames.includes('token_type_ids')) feeds.token_type_ids = new model.runtime.Tensor('int64', new BigInt64Array(tokenCount), [1, tokenCount]);
        const inferStarted = performance.now(); const outputs = await model.session.run(feeds); const logits = outputs.logits;
        if (!logits || !(logits.data instanceof Float32Array) || logits.data.length !== 3 || logits.data.some((value) => !Number.isFinite(value))) throw new Error('INVALID_OUTPUT');
        const probabilities = softmax([...logits.data]); const winner = probabilities.indexOf(Math.max(...probabilities)); const label = model.labelMap[winner]; if (!label) throw new Error('INVALID_OUTPUT');
        output({ version: 1, type: 'result', requestId: request.requestId, label, probabilities, tokenCount, tokenizationMs, inferenceMs: performance.now() - inferStarted });
      } else {
        if (model) await model.session.release();
        model = undefined;
        output({ version: 1, type: 'disposed', requestId: request.requestId, resourcesReleased: true });
        input.close();
        process.stdin.destroy();
        break;
      }
    } catch (error) { const code = error instanceof Error ? error.message : 'RUNTIME_UNAVAILABLE'; output({ version: 1, type: 'error', requestId: request.requestId, code, message: safeMessage(code) }); }
  }
}
export function softmax(logits: readonly number[]): number[] { if (logits.length === 0 || logits.some((value) => !Number.isFinite(value))) throw new Error('INVALID_OUTPUT'); const max = Math.max(...logits); const exps = logits.map((value) => Math.exp(value - max)); const total = exps.reduce((sum, value) => sum + value, 0); if (!Number.isFinite(total) || total <= 0) throw new Error('INVALID_OUTPUT'); return exps.map((value) => value / total); }
function safeMessage(code: string): string { return /^[A-Z_]+$/.test(code) ? code : 'RUNTIME_UNAVAILABLE'; }

if (process.argv[1]?.endsWith('nliInferenceWorker.js')) void runNliInferenceWorker();
