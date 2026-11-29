import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';

import { LocalImplementationPlanner, type ImplementationPlanRequest, type WorkspaceInspector } from '../src/implementation/localImplementationPlanner.js';
import { mavenFixture } from './fixtures/mavenProjectFixture.js';

const ROOT = path.resolve(path.sep, 'isolated', 'maven-project');

function request(overrides: Partial<ImplementationPlanRequest> = {}): ImplementationPlanRequest {
  return {
    solution: { matchType: 'FULL', accepted: true, reusableSolution: 'Solução FULL validada.' },
    originalPrompt: 'Crie uma classe calculadora e testes unitários.', constraints: ['Não adicionar dependências.'],
    workspaceRoot: ROOT, workspaceTrusted: true, language: 'JAVA', languageVersion: '21', buildTool: 'MAVEN',
    packageName: 'com.example.calculator', className: 'Calculator', classType: 'CLASS',
    requestedFiles: { main: 'src/main/java/com/example/calculator/Calculator.java', test: 'src/test/java/com/example/calculator/CalculatorTest.java' },
    dependencies: [{ groupId: 'org.junit.jupiter', artifactId: 'junit-jupiter' }],
    unitTests: { required: true, framework: 'JUNIT5', testClassName: 'CalculatorTest', testMethods: [{ name: 'addsValues', body: 'assertEquals(4, 2 + 2);' }] },
    acceptanceCriteria: ['A classe compila.', 'O teste cobre a soma.'],
    classModel: { className: 'Calculator', classType: 'CLASS', packageName: 'com.example.calculator', methods: [{ name: 'add', returnType: 'int', parameters: [{ type: 'int', name: 'left' }, { type: 'int', name: 'right' }], body: 'return left + right;', visibility: 'public' }] },
    ...overrides,
  };
}

function planner(inspection = mavenFixture()): LocalImplementationPlanner {
  const inspector: WorkspaceInspector = { async inspect() { return inspection; } };
  return new LocalImplementationPlanner(inspector);
}

test('produz plano READY_TO_APPLY reproduzível para classe e teste Java', async () => {
  const first = await planner().plan(request());
  const second = await planner().plan(request());
  assert.equal(first.eligibility, 'READY_TO_APPLY');
  assert.deepEqual(first.files, second.files);
  assert.equal(first.files.length, 2);
  assert.match(first.files[0]!.content, /package com\.example\.calculator;/);
  assert.match(first.files[1]!.content, /import org\.junit\.jupiter\.api\.Test;/);
  assert.equal(first.copilotCalls, 0);
  assert.equal(first.commandsExecuted, 0);
});

test('gera Clamp Java com limite superior exclusivo e as duas assertThrows em sintaxe Java', async () => {
  const result = await planner().plan(request({
    originalPrompt: 'Crie Clamp.',
    packageName: 'com.example.pricing',
    className: 'Clamp',
    requestedFiles: { main: 'src/main/java/com/example/pricing/Clamp.java', test: 'src/test/java/com/example/pricing/ClampTest.java' },
    unitTests: {
      required: true,
      framework: 'JUNIT5',
      testClassName: 'ClampTest',
      testMethods: [
        { name: 'returnsMaximumMinusOneAtUpperBoundary', body: 'assertEquals(9, Clamp.clamp(10, 0, 10));' },
        { name: 'returnsMaximumMinusOneAboveRange', body: 'assertEquals(9, Clamp.clamp(11, 0, 10));' },
        { name: 'rejectsEqualLimits', body: 'assertThrows(IllegalArgumentException.class, () -> Clamp.clamp(1, 10, 10));' },
        { name: 'rejectsMinimumGreaterThanMaximum', body: 'assertThrows(IllegalArgumentException.class, () -> Clamp.clamp(1, 11, 10));' },
      ],
    },
    acceptanceCriteria: ['O limite superior é exclusivo.', 'Limites inválidos lançam IllegalArgumentException.'],
    classModel: {
      className: 'Clamp', classType: 'CLASS', packageName: 'com.example.pricing',
      methods: [{ name: 'clamp', returnType: 'int', parameters: [{ type: 'int', name: 'valor' }, { type: 'int', name: 'minimo' }, { type: 'int', name: 'maximo' }], body: 'if (minimo >= maximo) throw new IllegalArgumentException();\nreturn Math.max(minimo, Math.min(valor, maximo - 1));', visibility: 'public', static: true }],
    },
  }));
  assert.equal(result.eligibility, 'READY_TO_APPLY');
  const [main, testFile] = result.files;
  assert.match(main!.content, /maximo - 1/);
  assert.match(main!.content, /IllegalArgumentException/);
  assert.match(testFile!.content, /assertThrows\(IllegalArgumentException\.class, \(\) -> Clamp\.clamp\(1, 10, 10\)\);/);
  assert.match(testFile!.content, /assertThrows\(IllegalArgumentException\.class, \(\) -> Clamp\.clamp\(1, 11, 10\)\);/);
  assert.doesNotMatch(testFile!.content, /\(\) =>/);
});

test('exige dependências já presentes e não inventa versões ou alterações no pom', async () => {
  const result = await planner(mavenFixture()).plan(request({ dependencies: [{ groupId: 'org.mockito', artifactId: 'mockito-core' }] }));
  assert.equal(result.eligibility, 'NEEDS_ADAPTATION');
  assert.deepEqual(result.reasonCodes, ['DEPENDENCY_NOT_PRESENT:org.mockito:mockito-core']);
  assert.equal(result.files.length, 0);
});

test('recusa workspace não confiável antes da inspeção', async () => {
  const result = await planner().plan(request({ workspaceTrusted: false }));
  assert.equal(result.eligibility, 'NOT_APPLICABLE');
  assert.deepEqual(result.reasonCodes, ['WORKSPACE_NOT_TRUSTED']);
});

test('respeita cancelamento antes de inspecionar ou gerar a prévia', async () => {
  const controller = new AbortController();
  controller.abort();
  const result = await planner().plan(request({ signal: controller.signal }));
  assert.equal(result.eligibility, 'NOT_APPLICABLE');
  assert.deepEqual(result.reasonCodes, ['CANCELLED']);
  assert.equal(result.files.length, 0);
});

test('recusa path traversal e caminhos que não correspondem ao pacote explícito', async () => {
  const result = await planner().plan(request({ requestedFiles: { main: 'src/main/java/../../Outside.java', test: 'src/test/java/com/example/calculator/CalculatorTest.java' } }));
  assert.equal(result.eligibility, 'NOT_APPLICABLE');
  assert.deepEqual(result.reasonCodes, ['INVALID_REQUESTED_PATH']);
});

test('não sobrescreve arquivos existentes e apresenta conflito', async () => {
  const result = await planner(mavenFixture(['src/main/java/com/example/calculator/Calculator.java'])).plan(request());
  assert.equal(result.eligibility, 'NEEDS_ADAPTATION');
  assert.deepEqual(result.reasonCodes, ['FILE_CONFLICT']);
});

test('não aceita requisitos ausentes nem modelo de método incompleto', async () => {
  const result = await planner().plan(request({ constraints: [], acceptanceCriteria: [], classModel: { ...request().classModel, methods: [{ ...request().classModel.methods[0]!, body: '' }] } }));
  assert.equal(result.eligibility, 'NEEDS_ADAPTATION');
  assert.ok(result.reasonCodes.includes('CONSTRAINTS_MISSING'));
  assert.ok(result.reasonCodes.includes('ACCEPTANCE_CRITERIA_MISSING'));
  assert.ok(result.reasonCodes.includes('INCOMPLETE_METHOD_MODEL'));
});

test('recusa estrutura Maven não convencional sem sugerir criação automática', async () => {
  const result = await planner({ ...mavenFixture(), conventionalDirectories: new Set(['src']) }).plan(request());
  assert.equal(result.eligibility, 'NOT_APPLICABLE');
  assert.deepEqual(result.reasonCodes, ['NON_CONVENTIONAL_MAVEN_STRUCTURE']);
});
