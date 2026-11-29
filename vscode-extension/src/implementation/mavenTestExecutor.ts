import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import type { LocalTestExecutor, LocalTestResult } from '../presentation/chatSession.js';
import { sameWorkspacePath } from './localImplementationExecutor.js';

export interface MavenCommandRunner { run(command: string, args: readonly string[], cwd: string): Promise<{ exitCode: number; output: string; durationMs: number }>; }
export interface MavenTestEnvironment { isTrusted: () => boolean; workspaceFolders: () => readonly string[]; runner: MavenCommandRunner; }

/** Runs exactly the previously presented Maven test command; it never accepts arbitrary input. */
export class MavenTestExecutor implements LocalTestExecutor {
  public constructor(private readonly environment: MavenTestEnvironment) {}

  public async canRun(workspaceRoot: string): Promise<boolean> {
    if (!this.environment.isTrusted()) return false;
    const folders = this.environment.workspaceFolders();
    if (folders.length !== 1 || !sameWorkspacePath(folders[0] ?? '', workspaceRoot)) return false;
    return isJavaMavenProject(workspaceRoot);
  }

  public async run(workspaceRoot: string): Promise<LocalTestResult> {
    if (!this.environment.isTrusted()) return { status: 'BLOCKED', command: 'mvn test', output: 'WORKSPACE_NOT_TRUSTED' };
    const folders = this.environment.workspaceFolders();
    if (folders.length !== 1 || !sameWorkspacePath(folders[0] ?? '', workspaceRoot)) return { status: 'BLOCKED', command: 'mvn test', output: 'MULTI_ROOT_OR_WRONG_WORKSPACE' };
    if (!await isJavaMavenProject(workspaceRoot)) return { status: 'BLOCKED', command: 'mvn test', output: 'JAVA_MAVEN_PROJECT_NOT_AVAILABLE' };
    const executable = process.platform === 'win32' ? 'mvn.cmd' : 'mvn';
    try {
      const result = process.platform === 'win32'
        ? await this.environment.runner.run('cmd.exe', ['/d', '/s', '/c', `${executable} test`], workspaceRoot)
        : await this.environment.runner.run(executable, ['test'], workspaceRoot);
      const summary = parseMavenSummary(result.output);
      const hasExecutedTests = (summary.passedTests ?? 0) + (summary.failedTests ?? 0) + (summary.errorTests ?? 0) > 0;
      const hasJUnitEvidence = hasJUnitExecutionEvidence(result.output);
      const status = result.exitCode !== 0 ? 'FAILED' : hasExecutedTests && hasJUnitEvidence ? 'PASSED' : 'BLOCKED';
      const output = status === 'BLOCKED'
        ? `${result.output}${result.output.endsWith('\n') || result.output.length === 0 ? '' : '\n'}${hasExecutedTests ? 'JUNIT_PROVIDER_EVIDENCE_NOT_FOUND' : 'JUNIT_TEST_EXECUTION_NOT_CONFIRMED'}`
        : result.output;
      return { status, command: 'mvn test', exitCode: result.exitCode, output, durationMs: result.durationMs, ...summary };
    } catch (error) { return { status: 'BLOCKED', command: 'mvn test', output: error instanceof Error ? error.message : 'MAVEN_UNAVAILABLE' }; }
  }
}

function hasJUnitExecutionEvidence(output: string): boolean {
  return /(?:org\.apache\.maven\.surefire\.(?:junit\w*|JUnit\w*)|JUnit(?:Platform|4|Vintage)(?:Provider|Engine)|junit-(?:platform|jupiter|vintage)-(?:engine|provider))/iu.test(output);
}

async function isJavaMavenProject(workspaceRoot: string): Promise<boolean> {
  try {
    const pom = await readFile(path.join(workspaceRoot, 'pom.xml'), 'utf8');
    const hasJavaMarker = /(?:maven-compiler-plugin|maven-surefire-plugin|java\.version|maven\.compiler\.(?:source|target|release)|<source>\s*\d|<target>\s*\d)/i.test(pom);
    if (hasJavaMarker) return true;
    await access(path.join(workspaceRoot, 'src', 'main', 'java'));
    return true;
  } catch { return false; }
}

export function parseMavenSummary(output: string): Pick<LocalTestResult, 'totalTests' | 'passedTests' | 'failedTests' | 'errorTests' | 'skippedTests'> {
  const totals = output.split(/\r?\n/)
    .map((line) => ({ line, match: line.match(/Tests run:\s*(\d+),\s*Failures:\s*(\d+),\s*Errors:\s*(\d+),\s*Skipped:\s*(\d+)/i) }))
    .filter((entry): entry is { line: string; match: RegExpMatchArray } => entry.match !== null)
    .map((entry) => ({
      line: entry.line,
      total: Number(entry.match[1]),
      failed: Number(entry.match[2]),
      errors: Number(entry.match[3]),
      skipped: Number(entry.match[4]),
    }));
  if (totals.length === 0) return {};
  // Surefire prints one line per class and then an aggregate line. Prefer the
  // aggregate line so class results are not counted a second time.
  const aggregate = totals.filter((item) => !/\s-\s+in\s+/i.test(item.line)).at(-1);
  const summary = aggregate ?? totals.reduce((acc, item) => ({ total: acc.total + item.total, failed: acc.failed + item.failed, errors: acc.errors + item.errors, skipped: acc.skipped + item.skipped }), { total: 0, failed: 0, errors: 0, skipped: 0 });
  return { totalTests: summary.total, passedTests: Math.max(0, summary.total - summary.failed - summary.errors - summary.skipped), failedTests: summary.failed, errorTests: summary.errors, skippedTests: summary.skipped };
}

export class SpawnMavenCommandRunner implements MavenCommandRunner {
  public run(command: string, args: readonly string[], cwd: string): Promise<{ exitCode: number; output: string; durationMs: number }> {
    return new Promise((resolve, reject) => {
      const started = Date.now(); let output = '';
      const child = spawn(command, [...args], { cwd, shell: false, windowsHide: true });
      child.stdout.on('data', (chunk: Buffer) => { output += chunk.toString(); });
      child.stderr.on('data', (chunk: Buffer) => { output += chunk.toString(); });
      child.once('error', reject);
      child.once('close', (exitCode) => resolve({ exitCode: exitCode ?? 1, output, durationMs: Date.now() - started }));
    });
  }
}
