import test from 'node:test';
import assert from 'node:assert/strict';

import { confirmsTechnicalEquivalence } from '../src/knowledge/technicalEquivalence.js';
import { classifyRequestIntent } from '../src/knowledge/semanticScopeEquivalence.js';

const inclusiveRequest = 'Implemente clamp(int valor, int minimo, int maximo) em Java 21 com intervalo inclusivo, validação minimo > maximo e retorno limitado ao máximo.';
const exclusiveRequest = 'Implemente clamp(int valor, int minimo, int maximo) em Java 21 com limite superior exclusivo, validação minimo >= maximo e retorno limitado a maximo - 1.';

const inclusiveSolution = `public static int clamp(int valor, int minimo, int maximo) {
  if (minimo > maximo) throw new IllegalArgumentException("limites invertidos");
  return Math.max(minimo, Math.min(valor, maximo));
}`;

const exclusiveSolution = `public static int clamp(int valor, int minimo, int maximo) {
  if (minimo >= maximo) throw new IllegalArgumentException("limites invertidos");
  return Math.max(minimo, Math.min(valor, maximo - 1));
}`;

const overloadRequest = `Implemente clamp(int valor, int minimo, int maximo) em Java 21 com limite superior exclusivo, validação minimo >= maximo e retorno limitado a maximo - 1. Adicione obrigatoriamente a sobrecarga clamp(BigDecimal valor, BigDecimal minimo, BigDecimal maximo) com o mesmo comportamento e testes JUnit específicos para as duas assinaturas.`;

const completeOverloadSolution = `${exclusiveSolution}

public static BigDecimal clamp(BigDecimal valor, BigDecimal minimo, BigDecimal maximo) {
  if (minimo.compareTo(maximo) >= 0) throw new IllegalArgumentException("limites invertidos");
  return valor.max(minimo).min(maximo.subtract(BigDecimal.ONE));
}

class ClampTest {
  @Test void testaClampInteiro() { assertEquals(9, Clamp.clamp(10, 0, 10)); }
  @Test void testaClampDecimal() { assertEquals(new BigDecimal("9"), Clamp.clamp(BigDecimal.TEN, BigDecimal.ZERO, BigDecimal.TEN)); }
}`;

test('A — evidência inclusiva não confirma solicitação exclusiva', () => {
  assert.equal(confirmsTechnicalEquivalence(exclusiveRequest, inclusiveRequest, inclusiveSolution), false);
});

test('B — evidência exclusiva confirma solicitação exclusiva', () => {
  assert.equal(confirmsTechnicalEquivalence(exclusiveRequest, inclusiveRequest, exclusiveSolution), true);
});

test('solicitação conceitual aceita cobertura textual completa sem exigir declaração de método', () => {
  const request = 'Em Java 25, explique como funciona o método clamp(int valor, int minimo, int maximo), considerando o limite inferior inclusivo e o limite superior exclusivo.\n\nSe minimo >= maximo, deve lançar IllegalArgumentException.\n\nConsulte primeiro o conhecimento existente.\n\nNão modifique arquivos nem execute comandos.';
  const explanation = 'Variante Java de clamp com limite inferior inclusivo e limite superior exclusivo: validar minimo >= maximo e lançar IllegalArgumentException; caso válido retornar Math.max(minimo, Math.min(valor, maximo - 1)).';
  assert.equal(classifyRequestIntent(request), 'CONCEPTUAL');
  assert.equal(confirmsTechnicalEquivalence(request, inclusiveRequest, explanation), true);
});

test('distingue apresentação de código, implementação no projeto e pedido ambíguo', () => {
  assert.equal(classifyRequestIntent('Mostre o código Java para clamp(int valor, int minimo, int maximo).'), 'CODE');
  assert.equal(classifyRequestIntent('Implemente clamp(int valor, int minimo, int maximo) neste projeto.'), 'PROJECT_IMPLEMENTATION');
  assert.equal(classifyRequestIntent('Explique e implemente clamp(int valor, int minimo, int maximo).'), 'AMBIGUOUS');
});

test('N — sobrecarga BigDecimal obrigatória não é satisfeita por implementação somente inteira', () => {
  assert.equal(confirmsTechnicalEquivalence(overloadRequest, inclusiveRequest, exclusiveSolution), false);
});

test('O — sobrecargas e testes JUnit completos confirmam FULL', () => {
  assert.equal(confirmsTechnicalEquivalence(overloadRequest, inclusiveRequest, completeOverloadSolution), true);
});

test('P — comportamento completo sem os testes JUnit obrigatórios não confirma FULL', () => {
  assert.equal(confirmsTechnicalEquivalence(overloadRequest, inclusiveRequest, completeOverloadSolution.replace(/class ClampTest[\s\S]*$/, '')), false);
});

test('C — evidência inclusiva confirma solicitação inclusiva', () => {
  assert.equal(confirmsTechnicalEquivalence(inclusiveRequest, exclusiveRequest, inclusiveSolution), true);
});

test('D — tipo de retorno, parâmetros, validação e limite incompatíveis não confirmam FULL', () => {
  assert.equal(confirmsTechnicalEquivalence(exclusiveRequest, inclusiveRequest,
    'public static long clamp(long valor, int minimo, int maximo) { if (minimo > maximo) throw new IllegalArgumentException(); return Math.max(minimo, Math.min(valor, maximo)); }'), false);
  assert.equal(confirmsTechnicalEquivalence(exclusiveRequest, inclusiveRequest,
    'public static int clamp(int valor, int minimo, int maximo) { if (minimo >= maximo) throw new IllegalArgumentException(); return Math.max(minimo, Math.min(valor, maximo)); }'), false);
});

test('E — implementações distintas permanecem evidências reutilizáveis independentes', () => {
  const exclusiveAlternative = `public static int clamp(int valor, int minimo, int maximo) {
  if (minimo >= maximo) throw new IllegalArgumentException();
  if (valor < minimo) return minimo;
  if (valor >= maximo) return maximo - 1;
  return valor;
}`;
  assert.notEqual(exclusiveSolution, exclusiveAlternative);
  assert.equal(confirmsTechnicalEquivalence(exclusiveRequest, inclusiveRequest, exclusiveSolution), true);
  assert.equal(confirmsTechnicalEquivalence(exclusiveRequest, inclusiveRequest, exclusiveAlternative), true);
});

test('F — implementação Java em fence Markdown mantém a equivalência', () => {
  assert.equal(confirmsTechnicalEquivalence(exclusiveRequest, inclusiveRequest,
    '```java\n' + exclusiveSolution + '\n```'), true);
  assert.equal(confirmsTechnicalEquivalence(exclusiveRequest, inclusiveRequest,
    '```\r\n' + exclusiveSolution + '\r\n```'), true);
});

test('G — Markdown não transforma implementação inclusiva em FULL exclusiva', () => {
  assert.equal(confirmsTechnicalEquivalence(exclusiveRequest, inclusiveRequest,
    '```java\r\n' + inclusiveSolution + '\r\n```'), false);
  assert.equal(confirmsTechnicalEquivalence(exclusiveRequest, inclusiveRequest,
    '```\n' + inclusiveSolution + '\n```'), false);
});

test('H — assinatura correta sem comportamento exclusivo não confirma FULL', () => {
  const wrongBehavior = [
    '```java',
    'public static int clamp(int valor, int minimo, int maximo) {',
    '  if (minimo >= maximo) throw new IllegalArgumentException("limites invertidos");',
    '  return Math.max(minimo, Math.min(valor, maximo));',
    '}',
    '```',
  ].join('\n');
  assert.equal(confirmsTechnicalEquivalence(exclusiveRequest, inclusiveRequest, wrongBehavior), false);
});

test('I — assinatura citada sem implementação não confirma FULL', () => {
  const mentionOnly = `A assinatura deve ser public static int clamp(int valor, int minimo, int maximo).
Ela precisa validar minimo >= maximo e retornar no máximo maximo - 1.`;
  const repeatedRequest = `${exclusiveRequest}\n\npublic static int clamp(int valor, int minimo, int maximo)`;
  assert.equal(confirmsTechnicalEquivalence(exclusiveRequest, inclusiveRequest, mentionOnly), false);
  assert.equal(confirmsTechnicalEquivalence(exclusiveRequest, inclusiveRequest, repeatedRequest), false);
});

test('J — resposta Markdown estruturada valida somente o bloco Java completo', () => {
  const markdown = [
    '# Implementação',
    'A validação rejeita limites invertidos e o limite superior é exclusivo.',
    '',
    '```java',
    exclusiveSolution,
    '```',
    '',
    '| entrada | resultado |',
    '|---|---|',
    '| 10 | 9 |',
    '',
    'A implementação acima preserva os limites inferiores.',
  ].join('\r\n');
  assert.equal(confirmsTechnicalEquivalence(exclusiveRequest, inclusiveRequest, markdown), true);
});

test('K — fence sem linguagem e introdução antes do código continuam válidos', () => {
  assert.equal(confirmsTechnicalEquivalence(exclusiveRequest, inclusiveRequest,
    'Introdução\n\n```\n' + exclusiveSolution + '\n```\nConclusão'), true);
});

test('L — implementação sem fence aceita introdução e tabela posterior', () => {
  const response = `Segue a implementação solicitada.\n\n${exclusiveSolution}\n\n| caso | resultado |\n|---|---|\n| 4 | 4 |`;
  assert.equal(confirmsTechnicalEquivalence(exclusiveRequest, inclusiveRequest, response), true);
});

test('M — blocos diferentes não são combinados para produzir FULL', () => {
  const response = [
    '```java',
    inclusiveSolution,
    '```',
    'Exemplo alternativo:',
    '```java',
    exclusiveSolution,
    '```',
  ].join('\n');
  assert.equal(confirmsTechnicalEquivalence(exclusiveRequest, inclusiveRequest, response), false);
});

