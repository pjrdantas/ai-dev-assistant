import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

import { MavenTestExecutor, parseMavenSummary } from '../src/implementation/mavenTestExecutor.js';

test('executa somente mvn test após validação do workspace', async () => {
  const calls: string[][] = [];
  const root = await mkdtemp(join(tmpdir(), 'ai-dev-assistant-maven-'));
  await writeFile(join(root, 'pom.xml'), '<project/>');
  await mkdir(join(root, 'src', 'main', 'java'), { recursive: true });
  try {
    const executor = new MavenTestExecutor({ isTrusted: () => true, workspaceFolders: () => [root], runner: { async run(command, args) { calls.push([command, ...args]); return { exitCode: 0, output: '[INFO] Using auto detected provider org.apache.maven.surefire.junitplatform.JUnitPlatformProvider\nTests run: 1, Failures: 0, Errors: 0, Skipped: 0', durationMs: 12 }; } } });
    assert.equal(await executor.canRun(root), true);
    const result = await executor.run(root);
    assert.equal(result.status, 'PASSED'); assert.equal(result.totalTests, 1); assert.equal(result.passedTests, 1); assert.ok(calls[0]?.some((argument) => argument.includes('test')));
    assert.equal(await executor.canRun(`${root}-divergente`), false);
    const failed = new MavenTestExecutor({ isTrusted: () => true, workspaceFolders: () => [root], runner: { async run() { return { exitCode: 1, output: 'Tests run: 13, Failures: 1, Errors: 0, Skipped: 0', durationMs: 8 }; } } });
    const failedResult = await failed.run(root);
    assert.equal(failedResult.status, 'FAILED'); assert.equal(failedResult.totalTests, 13); assert.equal(failedResult.passedTests, 12); assert.equal(failedResult.failedTests, 1);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('não oferece Maven para um pom que não identifica projeto Java', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ai-dev-assistant-non-java-maven-'));
  await writeFile(join(root, 'pom.xml'), '<project><packaging>pom</packaging></project>');
  try {
    const executor = new MavenTestExecutor({ isTrusted: () => true, workspaceFolders: () => [root], runner: { async run() { throw new Error('não deve executar'); } } });
    assert.equal(await executor.canRun(root), false);
    assert.equal((await executor.run(root)).output, 'JAVA_MAVEN_PROJECT_NOT_AVAILABLE');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('não aceita multi-root ou workspace não confiável', async () => {
  const runner = { async run() { throw new Error('não deve executar'); } };
  const multi = new MavenTestExecutor({ isTrusted: () => true, workspaceFolders: () => ['C:\\a', 'C:\\b'], runner });
  assert.equal((await multi.run('C:\\a')).output, 'MULTI_ROOT_OR_WRONG_WORKSPACE');
  const untrusted = new MavenTestExecutor({ isTrusted: () => false, workspaceFolders: () => ['C:\\a'], runner });
  assert.equal(await untrusted.canRun('C:\\a'), false);
  assert.equal((await untrusted.run('C:\\a')).output, 'WORKSPACE_NOT_TRUSTED');
});

test('agrega o resumo real do Surefire sem executar Maven', () => {
  assert.deepEqual(parseMavenSummary('Tests run: 13, Failures: 1, Errors: 2, Skipped: 3'), { totalTests: 13, passedTests: 7, failedTests: 1, errorTests: 2, skippedTests: 3 });
  assert.deepEqual(parseMavenSummary('BUILD SUCCESS'), {});
});

test('usa o resumo geral do Surefire sem somar as linhas de cada classe', () => {
  const output = [
    '[INFO] Tests run: 7, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.015 s - in com.example.ClampTest',
    '[INFO] Tests run: 6, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.011 s - in com.example.DiscountCalculatorTest',
    '[INFO] Results:',
    '[INFO] Tests run: 13, Failures: 0, Errors: 0, Skipped: 0',
    '[INFO] BUILD SUCCESS',
  ].join('\n');

  assert.deepEqual(parseMavenSummary(output), { totalTests: 13, passedTests: 13, failedTests: 0, errorTests: 0, skippedTests: 0 });
});

test('não acumula totais entre execuções do mesmo executor', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ai-dev-assistant-maven-repeat-'));
  await writeFile(join(root, 'pom.xml'), '<project><properties><java.version>21</java.version></properties></project>');
  let execution = 0;
  try {
    const output = [
      '[INFO] Tests run: 7, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.015 s - in com.example.ClampTest',
      '[INFO] Tests run: 6, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 0.011 s - in com.example.DiscountCalculatorTest',
      '[INFO] Results:',
      '[INFO] Tests run: 13, Failures: 0, Errors: 0, Skipped: 0',
      '[INFO] BUILD SUCCESS',
    ].join('\n');
    const executor = new MavenTestExecutor({
      isTrusted: () => true,
      workspaceFolders: () => [root],
      runner: {
        async run() {
          execution += 1;
          return { exitCode: 0, output, durationMs: 1 };
        },
      },
    });

    assert.equal((await executor.run(root)).totalTests, 13);
    assert.equal((await executor.run(root)).totalTests, 13);
    assert.equal(execution, 2);
  } finally { await rm(root, { recursive: true, force: true }); }
});
