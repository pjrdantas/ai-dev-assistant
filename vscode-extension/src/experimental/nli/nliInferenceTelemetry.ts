export interface NliTelemetrySnapshot { readonly initializationMs: number; readonly tokenizationMs: number; readonly inferenceMs: number; readonly ipcMs: number; readonly totalMs: number; readonly coldStart: boolean; readonly tokenCount: number; readonly requests: number; readonly failures: number; readonly timeouts: number; readonly cancellations: number; readonly restarts: number; readonly workerRssBytes?: number; readonly unavailableReason?: string; }
export interface NliTelemetrySink { record(event: NliTelemetrySnapshot): void; }
export class InMemoryNliTelemetry implements NliTelemetrySink {
  public readonly events: NliTelemetrySnapshot[] = [];
  public record(event: NliTelemetrySnapshot): void { this.events.push({ ...event }); }
}
