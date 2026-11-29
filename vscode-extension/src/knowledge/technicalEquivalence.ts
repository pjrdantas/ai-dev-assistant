/**
 * Confirms semantic candidates without invoking another model.
 * Embeddings provide recall only. The historical request is intentionally not
 * used as evidence: every mandatory contract item must be observable in the
 * stored solution itself. Uncertainty is therefore PARTIAL, not FULL.
 */
import { extractCodeBlocks } from './codeBlockExtractor.js';
import { classifyRequestIntent } from './semanticScopeEquivalence.js';

export function confirmsTechnicalEquivalence(request: string, candidateRequest: string, candidateSolution: string): boolean {
  const current = normalize(request);
  // Embedding similarity is recall only. For explanatory requests, distinct
  // subject concepts (for example "polimorfismo" and "herança") are not
  // interchangeable merely because they share a language/version context.
  if (hasConflictingSubject(current, normalize(candidateRequest))) return false;
  const intent = classifyRequestIntent(request);
  if (intent === 'AMBIGUOUS') return false;
  if (intent === 'CONCEPTUAL') return confirmsConceptualCoverage(current, candidateSolution);
  const solutions = extractCodeBlocks(candidateSolution)
    .map((block) => ({ raw: block.content, normalized: normalize(block.content) }))
    .filter((solution) => solution.raw.trim() !== '');
  if (solutions.length === 0) return false;
  const methods = methodContracts(current);
  if (requiresTestEvidence(current) && !hasTestEvidence(solutions)) return false;
  if (methods.length === 0) {
    return solutions.some((solution) => satisfiesRequirements(current, undefined, solution.normalized));
  }

  // Every requested overload must have one unambiguous implementation block.
  // Do not let the first signature make an incomplete multi-signature request
  // look FULL, and do not combine duplicate blocks as if they were one answer.
  return methods.every((method) => {
    const methodSolutions = solutions.filter((solution) => solutionContainsMethod(method, solution.raw));
    return methodSolutions.length === 1
      && satisfiesRequirements(current, method, methodSolutions[0]!.normalized);
  });
}

function confirmsConceptualCoverage(request: string, candidateSolution: string): boolean {
  const prose = normalize(candidateSolution.replace(/```[\s\S]*?```/gu, ' '));
  if (prose.trim().length < 8) return false;
  const methods = methodContracts(request);
  if (methods.some(method => !new RegExp('\\b' + escapeRegExp(method.name) + '\\b', 'u').test(prose))) return false;
  const requirements = requirementsFor(request, undefined);
  return requirements.length > 0 && requirements.every(requirement => requirement(prose));
}

const SUBJECT_STOP_WORDS = new Set([
  'a', 'ao', 'aos', 'as', 'com', 'como', 'da', 'das', 'de', 'defina', 'do', 'dos',
  'e', 'em', 'explique', 'for', 'is', 'java', 'o', 'os', 'que', 'qual', 'sobre',
  'the', 'what', 'which', 'with', 'in', 'of', 'and', 'explain', 'define',
]);

function hasConflictingSubject(request: string, candidateRequest: string): boolean {
  const currentSubjects = subjectTokens(request);
  const candidateSubjects = subjectTokens(candidateRequest);
  if (currentSubjects.length === 0 || candidateSubjects.length === 0) return false;
  if (currentSubjects.some((token) => candidateSubjects.includes(token))) return false;
  return currentSubjects.length > 0 && candidateSubjects.length > 0;
}

function subjectTokens(value: string): readonly string[] {
  return [...new Set(value.split(/[^\p{L}\p{N}_]+/u)
    .map((token) => token.trim())
    .filter((token) => token.length >= 5 && !/^\d+$/u.test(token) && !SUBJECT_STOP_WORDS.has(token)))];
}

/** Exact identity is enough for ordinary explanatory prompts; technical contracts need solution evidence. */
export function requiresTechnicalEvidence(request: string): boolean {
  const current = normalize(request);
  return rangeContract(current) !== undefined
    || /\b(?:implemente|implementar|implement|função|funcao|método|metodo|retorno|return|parâmetro|parametro|exceção|exception|lanç|validação|validacao)\b/u.test(current);
}

interface MethodContract {
  readonly name: string;
  readonly parameterTypes: readonly string[];
  readonly returnType?: string;
}

interface RangeContract {
  readonly inclusivity: 'INCLUSIVE' | 'EXCLUSIVE';
  readonly validationOperator?: '>' | '>=';
  readonly upperBound: 'MAXIMUM' | 'MAXIMUM_MINUS_ONE';
}

type EvidenceRequirement = (solution: string) => boolean;

function normalize(value: string): string {
  return value.normalize('NFKC').toLocaleLowerCase('pt-BR').replace(/\s+/g, ' ');
}

function methodContracts(request: string): readonly MethodContract[] {
  const declarations = [...request.matchAll(/\b(?:(?:public|private|protected|static|final|synchronized|abstract|default)\s+)*(?<return>[a-z_$][\w$<>[\].?, ]*)\s+(?<name>[a-z_$][\w$]*)\s*\((?<params>[^)]*)\)/giu)]
    .filter((match) => match.groups?.name !== undefined && match.groups.params !== undefined && match.groups.return !== undefined && isLikelyJavaType(match.groups.return));
  const invocations = [...request.matchAll(/\b(?<name>[a-z_$][\w$]*)\s*\((?<params>[^)]*)\)/giu)]
    .filter((match) => match.groups?.name !== undefined && match.groups.params !== undefined);
  const name = declarations[0]?.groups?.name ?? invocations[0]?.groups?.name;
  if (name === undefined) return [];

  const contracts: MethodContract[] = [];
  const seen = new Set<string>();
  const add = (candidate: MethodContract): void => {
    const key = `${candidate.name}|${candidate.parameterTypes.join(',')}|${candidate.returnType ?? ''}`;
    if (!seen.has(key)) { seen.add(key); contracts.push(candidate); }
  };
  for (const declaration of declarations) {
    if (declaration.groups?.name !== name) continue;
    add({ name, parameterTypes: parameterTypes(declaration.groups.params!), returnType: cleanType(declaration.groups.return!) });
  }
  for (const invocation of invocations) {
    if (invocation.groups?.name !== name) continue;
    const parameterTypesForInvocation = parameterTypes(invocation.groups.params!);
    if (!parameterTypesForInvocation.every((type) => isLikelyJavaType(type))) continue;
    if (!contracts.some((contract) => contract.name === name && contract.parameterTypes.length === parameterTypesForInvocation.length && contract.parameterTypes.every((type, index) => type === parameterTypesForInvocation[index]))) {
      add({ name, parameterTypes: parameterTypesForInvocation });
    }
  }
  return contracts;
}

function satisfiesRequirements(request: string, method: MethodContract | undefined, solution: string): boolean {
  const normalizedSolution = solution;
  const requirements = requirementsFor(request, method);
  if (requirements.length === 0) {
    if (/(?:procure na memória local|conhecimento relacionado)/u.test(request)
      || /^(?:a?\s*(?:solução|resposta)\s+(?:atual|anterior)|a solução está resumida)/u.test(normalizedSolution)) return false;
    return normalizedSolution.trim().length >= 8;
  }
  return requirements.every((requirement) => requirement(normalizedSolution));
}

function requiresTestEvidence(request: string): boolean {
  return /\b(?:junit|testes?\s+(?:unitários?|unitarios?)|unit\s+tests?)\b/u.test(request);
}

function hasTestEvidence(solutions: readonly { readonly raw: string }[]): boolean {
  const answer = solutions.map((solution) => solution.raw).join('\n');
  return /@(?:[a-z_$][\w$]*\.)?test\b/iu.test(answer)
    && /\bassert(?:equals|throws|true|false|notnull|null|that)?\s*\(/iu.test(answer);
}

function solutionContainsMethod(method: MethodContract, solution: string): boolean {
  const declaration = new RegExp(`(?:^|[;{}\\r\\n])\\s*(?:(?:public|private|protected|static|final|synchronized|native|abstract|default)\\s+)*(?<return>[a-z_$][\\w$<>[\\].?, ]*)\\s+${escapeRegExp(method.name)}\\s*\\((?<params>[^)]*)\\)\\s*\\{`, 'imu').exec(solution);
  if (declaration?.groups?.params === undefined || declaration.groups.return === undefined) return false;
  const actualTypes = parameterTypes(declaration.groups.params);
  if (actualTypes.length !== method.parameterTypes.length || actualTypes.some((type, index) => type !== method.parameterTypes[index])) return false;
  return method.returnType === undefined || cleanType(declaration.groups.return) === method.returnType;
}

function parameterTypes(parameters: string): readonly string[] {
  if (parameters.trim() === '') return [];
  return parameters.split(',').map((parameter) => {
    const tokens = parameter.trim().split(/\s+/u).filter(Boolean).filter((token) => token !== 'final');
    return cleanType(tokens.slice(0, -1).join(' ') || tokens[0] || '');
  });
}

function cleanType(type: string): string {
  return type.trim().replace(/\s+/g, '').replace(/[^a-z0-9_$.[\]<>?,]/giu, '').toLocaleLowerCase('pt-BR');
}

function isLikelyJavaType(type: string): boolean {
  const cleaned = cleanType(type);
  return /^(?:void|boolean|byte|short|int|long|char|float|double|string|[a-z_$][\w$]*(?:<.*>)?(?:\[\])*)$/iu.test(cleaned)
    && (/^[A-Z]/u.test(type.trim()) || /^(?:void|boolean|byte|short|int|long|char|float|double|string)$/iu.test(cleaned));
}

function escapeRegExp(value: string): string { return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

function requirementsFor(request: string, method: MethodContract | undefined): readonly EvidenceRequirement[] {
  const requirements: EvidenceRequirement[] = [];
  const add = (requirement: EvidenceRequirement, when: RegExp): void => { if (when.test(request)) requirements.push(requirement); };
  if (method?.returnType !== undefined) requirements.push((solution) => solution.includes(method.returnType!));
  const range = rangeContract(request);
  if (range !== undefined) requirements.push((solution) => confirmsRangeContract(range, solution));
  add((solution) => /(?:menor|mínim|minim|lower|abaixo|math\.(?:max|min)|<)/u.test(solution), /menor|mínim|lower|below|abaixo/u);
  add((solution) => /(?:maior|máxim|maxim|upper|acima|ultrapass|math\.(?:max|min)|>)/u.test(solution), /maior|máxim|upper|above|acima|ultrapass/u);
  const exception = /\b([a-z][a-z0-9]*exception)\b/iu.exec(request)?.[1]?.toLocaleLowerCase('pt-BR');
  if (exception !== undefined) requirements.push((solution) => solution.includes(exception) && /(?:throw|lanç|exceção|exception|invalid|invertid)/u.test(solution));
  add((solution) => /(?:exemplo|exempl|uso|usage|sample)/u.test(solution) || /\b[a-z_$][\w$]*\s*\([^)]*,[^)]*\)/u.test(solution), /exemplo|uso|example|usage/u);
  add((solution) => /\b(?:null|nulo|nula)\b|==\s*null|!=\s*null/u.test(solution), /\b(?:null|nulo|nula)\b/u);
  add((solution) => /(?:thread[- ]?safe|thread[- ]?safety|concorrên|concorrente)/u.test(solution), /thread[- ]?safe|thread[- ]?safety|concorrên|concorrente/u);
  add((solution) => /(?:imut[aá]vel|immutable|unmodifiable|não modific|nao modific)/u.test(solution), /imut[aá]vel|immutable|não modific|nao modific/u);
  add((solution) => /(?:regex|regular expression|expressão regular)/u.test(solution), /regex|regular expression|expressão regular/u);
  add((solution) => /\bcache\b/u.test(solution), /\bcache\b/u);
  add((solution) => /(?:log|logging|logger|registro|registrar)/u.test(solution), /\b(?:log|logging|logger|registre|registr|registro)\b/u);
  add((solution) => /websocket|web socket|reativ|reactive/u.test(solution), /websocket|web socket|reativ|reactive/u);
  return requirements;
}

function rangeContract(request: string): RangeContract | undefined {
  const mentionsBounds = /(?:intervalo|limite(?:s)?|extremo|clamp|mínim|minim|máxim|maxim|lower|upper)/u.test(request);
  if (!mentionsBounds) return undefined;

  const exclusive = /(?:intervalo|limite(?: superior| máximo)?|upper).{0,80}(?:exclusiv|sem incluir)|(?:exclusiv|sem incluir).{0,80}(?:intervalo|limite|máximo|upper)/u.test(request);
  const inclusive = !exclusive && /(?:intervalo|limite(?:s)?|extremo).{0,80}(?:inclusiv|incluindo)|(?:inclusiv|incluindo|extremos).{0,80}(?:intervalo|limite)/u.test(request);
  if (!exclusive && !inclusive) return undefined;

  const validationOperator = /mínim\w*\s*>=\s*máxim\w*|minim\w*\s*>=\s*maxim\w*|(?:menor|mínimo|minimum).{0,30}(?:maior ou igual|greater than or equal)/u.test(request)
    ? '>='
    : /mínim\w*\s*>\s*máxim\w*|minim\w*\s*>\s*maxim\w*|(?:menor|mínimo|minimum).{0,30}(?:maior que|greater than)/u.test(request)
      ? '>'
      : undefined;
  return {
    inclusivity: exclusive ? 'EXCLUSIVE' : 'INCLUSIVE',
    validationOperator,
    upperBound: exclusive ? 'MAXIMUM_MINUS_ONE' : 'MAXIMUM',
  };
}

function confirmsRangeContract(contract: RangeContract, solution: string): boolean {
  const saysExclusive = /(?:limite superior[^.!?]{0,24}exclusiv\w*|upper bound[^.!?]{0,24}exclusiv\w*|exclusive upper bound|exclusive maximum|máxim\w*\s*-\s*1|maxim\w*\s*-\s*1|maxim\w*\.subtract\s*\(\s*bigdecimal\.one\s*\)|<\s*(?:máxim\w*|maxim\w*))/u.test(solution);
  const saysUpperInclusive = /(?:limite superior[^.!?]{0,24}inclusiv\w*|upper bound[^.!?]{0,24}inclusiv\w*|inclusive upper bound|inclusive maximum|<=\s*(?:máxim\w*|maxim\w*)|math\.min\s*\([^)]*,\s*(?:máxim\w*|maxim\w*)\s*\))/u.test(solution);
  const hasLowerClamp = /(?:math\.max\s*\(|\.max\s*\(\s*(?:mínim\w*|minim\w*)|>=\s*(?:mínim\w*|minim\w*)|valor\s*<\s*(?:mínim\w*|minim\w*)|menor\w*[^.]{0,80}(?:mínim\w*|minim\w*))/u.test(solution);
  const hasInclusiveUpperClamp = /(?:math\.min\s*\([^)]*,\s*(?:máxim\w*|maxim\w*)\s*\)|<=\s*(?:máxim\w*|maxim\w*)|(?:maior\w*|ultrapass\w*)[^.]{0,80}(?:retorn|devolv)[^.]{0,40}(?:máxim\w*|maxim\w*))/u.test(solution);
  const hasExclusiveUpperClamp = /(?:máxim\w*\s*-\s*1|maxim\w*\s*-\s*1|maxim\w*\.subtract\s*\(\s*bigdecimal\.one\s*\)|<\s*(?:máxim\w*|maxim\w*)|(?:maior\w*|ultrapass\w*)[^.]{0,80}(?:retorn|devolv)[^.]{0,40}(?:máxim\w*\s*-\s*1|maxim\w*\s*-\s*1))/u.test(solution);
  const hasExpectedValidation = contract.validationOperator === undefined
    || (contract.validationOperator === '>=' && /(?:mínim|minim)\w*\s*>=\s*(?:máxim|maxim)\w*/u.test(solution))
    || (contract.validationOperator === '>' && /(?:mínim|minim)\w*\s*>\s*(?:máxim|maxim)\w*/u.test(solution))
    || (contract.validationOperator === '>=' && /(?:menor ou igual|maior ou igual|limites? iguais?)[^.]{0,40}(?:lanç|throw|exceção|exception)/u.test(solution))
    || (contract.validationOperator === '>=' && /(?:mínim|minim)\w*\.compareto\s*\(\s*(?:máxim|maxim)\w*\s*\)\s*>=\s*0/u.test(solution))
    || (contract.validationOperator === '>' && /(?:menor que|invertid)[^.]{0,40}(?:lanç|throw|exceção|exception)/u.test(solution));

  if (!hasExpectedValidation || !hasLowerClamp) return false;
  if (contract.inclusivity === 'EXCLUSIVE') return saysExclusive && !saysUpperInclusive && hasExclusiveUpperClamp;
  return !saysExclusive && saysUpperInclusive && hasInclusiveUpperClamp;
}
