import type { MavenTestExecutor } from '../../implementation/mavenTestExecutor.js';
import { workspaceKey } from '../../interactions/interactionCapture.js';
import { createHash } from 'node:crypto';
import type { LocalTestResult } from '../../presentation/chatSession.js';

export interface JavaBuildSnapshot {
  readonly workspaceId: string;
  readonly release: number;
  /** Digest of all build inputs, including test sources and configuration. */
  readonly inputSha256: string;
}

export interface JavaBuildObservation {
  readonly provenance: 'MAVEN_TEST' | 'JDK_FIXTURE';
  readonly before: JavaBuildSnapshot;
  readonly after: JavaBuildSnapshot;
  readonly observedAt: string;
  readonly result: LocalTestResult;
}

const issued = new WeakSet<JavaBuildObservation>();

export function javaBuildInputDigest(inputs: Readonly<Record<string, string>>): string {
  return createHash('sha256').update(JSON.stringify(Object.entries(inputs).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0))).digest('hex');
}

/** The caller provides a complete read-only input snapshot and an existing executor. */
export async function observeJavaBuild(
  authorize: () => Promise<boolean>,
  snapshot: () => Promise<JavaBuildSnapshot>,
  executor: { run(root: string): Promise<LocalTestResult> },
  workspaceRoot: string,
  provenance: JavaBuildObservation['provenance'] = 'MAVEN_TEST',
): Promise<JavaBuildObservation | undefined> {
  if (!await authorize()) return undefined;
  const before = Object.freeze({ ...await snapshot() });
  const result = await executor.run(workspaceRoot);
  const after = Object.freeze({ ...await snapshot() });
  const { output, ...summary } = result;
  // Maven exit zero may include skipped or incremental compilation. Require a
  // compiler-phase report for the verified release before issuing usable proof.
  const compilerReported = provenance !== 'MAVEN_TEST' || (output ?? '').split(/\r?\n/u).some((line) =>
    /\bCompiling [1-9]\d* source files? with javac\b/u.test(line)
    && new RegExp('\\brelease\\s+' + before.release + '\\b', 'u').test(line));
  const observation = Object.freeze({ provenance, before, after, observedAt: new Date().toISOString(), result: Object.freeze({ ...summary }) });
  if (compilerReported) issued.add(observation);
  return observation;
}

/** Adapter for the existing Maven executor. No Maven command is constructed here. */
export function observeMavenJavaBuild(
  authorize: () => Promise<boolean>,
  snapshot: () => Promise<JavaBuildSnapshot>,
  executor: Pick<MavenTestExecutor, 'run'>,
  workspaceRoot: string,
): Promise<JavaBuildObservation | undefined> {
  return observeJavaBuild(authorize, async () => {
    const current = await snapshot();
    if (workspaceKey(workspaceRoot) !== current.workspaceId) throw new Error('JAVA_BUILD_WORKSPACE_MISMATCH');
    return current;
  }, executor, workspaceRoot);
}

export function verifiedJavaBuild(
  observation: JavaBuildObservation | undefined, current: JavaBuildSnapshot, asOf: string,
): boolean {
  if (!observation || !issued.has(observation)) return false;
  const { before, after, result, provenance } = observation;
  const age = Date.parse(asOf) - Date.parse(observation.observedAt);
  const same = (snapshot: JavaBuildSnapshot) => snapshot.workspaceId === current.workspaceId
    && snapshot.release === current.release && snapshot.inputSha256 === current.inputSha256;
  return Number.isFinite(age) && age >= 0 && age <= 300_000
    && /^[a-f0-9]{64}$/u.test(current.inputSha256) && Number.isSafeInteger(current.release) && current.release >= 8
    && same(before) && same(after)
    && ((provenance === 'MAVEN_TEST' && result.command === 'mvn test')
      || (provenance === 'JDK_FIXTURE' && result.command === 'javac + fixture tests'))
    && result.status === 'PASSED' && result.exitCode === 0
    && Number.isSafeInteger(result.totalTests) && result.totalTests! > 0 && result.passedTests === result.totalTests
    && result.failedTests === 0 && result.errorTests === 0 && result.skippedTests === 0;
}
