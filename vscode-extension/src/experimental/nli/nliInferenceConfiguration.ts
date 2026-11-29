export interface NliInferenceConfiguration {
  readonly modelDirectory: string;
  readonly workerScript: string;
  readonly nodeExecutable?: string;
  readonly initializationTimeoutMs: number;
  readonly inferenceTimeoutMs: number;
  readonly maxMessageBytes: number;
  readonly maxInputTokens: number;
  readonly protocolVersion: 1;
  readonly modelSha256?: string;
  readonly tokenizerSha256?: string;
  readonly sentencepieceSha256?: string;
}

export const DEFAULT_NLI_INFERENCE_CONFIGURATION: Omit<NliInferenceConfiguration, 'modelDirectory' | 'workerScript'> = {
  initializationTimeoutMs: 180_000,
  inferenceTimeoutMs: 60_000,
  maxMessageBytes: 64 * 1024,
  maxInputTokens: 512,
  protocolVersion: 1,
};

export function validateNliConfiguration(configuration: NliInferenceConfiguration): void {
  if (!configuration.modelDirectory || !configuration.workerScript) throw new Error('INVALID_CONFIGURATION');
  if (!Number.isSafeInteger(configuration.initializationTimeoutMs) || configuration.initializationTimeoutMs <= 0) throw new Error('INVALID_CONFIGURATION');
  if (!Number.isSafeInteger(configuration.inferenceTimeoutMs) || configuration.inferenceTimeoutMs <= 0) throw new Error('INVALID_CONFIGURATION');
  if (!Number.isSafeInteger(configuration.maxMessageBytes) || configuration.maxMessageBytes < 1024) throw new Error('INVALID_CONFIGURATION');
  if (!Number.isSafeInteger(configuration.maxInputTokens) || configuration.maxInputTokens < 2) throw new Error('INVALID_CONFIGURATION');
  if (configuration.protocolVersion !== 1) throw new Error('INVALID_CONFIGURATION');
}
