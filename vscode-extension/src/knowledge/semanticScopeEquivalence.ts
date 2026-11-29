import { normalizePrompt } from '../infrastructure/file/localMemoryStore.js';
import { decomposeChatRequirements } from './requirementDecomposition.js';

type Clause =
  | { readonly kind: 'literal'; readonly text: string }
  | { readonly kind: 'comparison'; readonly language: 'pt-BR' | 'en'; readonly subjects: readonly string[]; readonly sentences: string; readonly version: string }
  | { readonly kind: 'prefix'; readonly text: string }
  | { readonly kind: 'restriction'; readonly actions: readonly string[] };

export type RequestIntent = 'CONCEPTUAL' | 'CODE' | 'PROJECT_IMPLEMENTATION' | 'AMBIGUOUS';

const quantities = new Map<string, string>([
  ['uma', '1'], ['duas', '2'], ['três', '3'], ['quatro', '4'], ['cinco', '5'],
  ['one', '1'], ['two', '2'], ['three', '3'], ['four', '4'], ['five', '5'],
]);
const blockedNominalWords = /\b(?:all|any|each|every|only|both|some|no|not|without|with|or|and|between|versus|must|never|todos|todas|cada|apenas|somente|alguns|algumas|nenhum|nenhuma|não|nao|sem|com|ou|entre|versus|nunca|qualquer)\b/u;

function nominal(value: string, portuguese: boolean): string | undefined {
  const subject = value.replace(portuguese ? /^(?:as?|os?)\s+/u : /^(?:the|an?)\s+/u, '');
  if (!/^[\p{L}]{4,}(?: [\p{L}]{3,}){0,2}$/u.test(subject) || blockedNominalWords.test(subject)) return undefined;
  // In unquantified Portuguese category names, nominal agreement does not specify a count.
  return portuguese ? subject.split(' ').map(word => word.length > 4 ? word.replace(/([aeo])s$/u, '$1') : word).join(' ') : subject;
}

function comparison(text: string): Clause | undefined {
  const pt = /^(?:explique|descreva) em ([\p{L}\d]+) frases? (?:a diferença|as (?:principais )?diferenças) entre (.+?) e (.+?) (?:em|no) java (\d{1,3})[.!?]?$/u.exec(text);
  const en = /^(?:explain|describe) in ([a-z\d]+) sentences? the (?:difference|(?:main )?differences) between (.+?) and (.+?) in java (\d{1,3})[.!?]?$/u.exec(text);
  const parsed = pt ?? en;
  if (!parsed) return undefined;
  const [, count, left, right, version] = parsed as unknown as [string, string, string, string, string];
  const sentences = quantities.get(count) ?? count;
  if (!/^[1-9]\d?$/u.test(sentences)) return undefined;
  const first = nominal(left, !!pt);
  const second = nominal(right, !!pt);
  if (!first || !second || first === second || /\b(?:e|and)\b/u.test(left + ' ' + right)) return undefined;
  return { kind: 'comparison', language: pt ? 'pt-BR' : 'en', subjects: [first, second].sort(), sentences, version };
}

function clause(raw: string): Clause {
  const text = normalizePrompt(raw);
  const prefix = /^(?:(?:inicie|comece) a resposta com|start the (?:answer|response) with|begin the (?:answer|response) with) ([\w-]+)\.?$/iu.exec(raw.trim());
  if (prefix) return { kind: 'prefix', text: prefix[1]! };
  const pt = /^não (.+)\.?$/u.exec(text);
  const en = /^do not (.+)\.?$/u.exec(text);
  if (pt || en) {
    const phrases = (pt ?? en)![1]!.replace(/\.$/u, '').split(pt ? ' nem ' : ' or ');
    const actions = phrases.map(phrase => {
      if (/^(?:execute comandos|run commands|execute commands)$/u.test(phrase)) return 'commands';
      if (/^(?:modifique arquivos|altere arquivos|modify files|change files)$/u.test(phrase)) return 'files';
      return undefined;
    });
    if (actions.every(action => action !== undefined)) return { kind: 'restriction', actions: [...new Set(actions)].sort() };
  }
  return comparison(text) ?? { kind: 'literal', text };
}

function scope(request: string) {
  return decomposeChatRequirements(request)
    .filter(requirement => requirement.polarity !== 'RESTRICTED'
      && requirement.objective !== undefined && !isKnowledgeLookupInstruction(requirement.objective))
    .flatMap(requirement => requirement.text!
    .split(/(?<=\.)\s+(?=(?:Não|Do not|Inicie a resposta|Comece a resposta|Start the (?:answer|response)|Begin the (?:answer|response))\b)/iu)
    .map(clause));
}

/** Classifies the requested deliverable without treating retrieval/action constraints as technical content. */
export function classifyRequestIntent(request: string): RequestIntent {
  const content = foldIntentText(contentObjectives(request).join(' '));
  const explanation = /\b(?:explique|explicar|descreva|descrever|como funciona|o que faz|qual e a funcao|what is|what does|how does|how .* work|explain|describe)\b/u.test(content);
  const projectTarget = /\b(?:(?:neste|no|na|dentro do|dentro da)\s+(?:projeto|workspace|repositorio|base de codigo)|(?:in|within|inside)\s+(?:this|the)\s+(?:project|workspace|repository|codebase))\b/u.test(content);
  const writeAction = /\b(?:implemente|implementar|crie|criar|modifique|modificar|edite|editar|altere|alterar|adicione|adicionar|corrija|corrigir|aplique|aplicar|implement|create|modify|edit|change|add|fix|apply)\b/u.test(content);
  const projectImplementation = projectTarget && writeAction;
  const implementationRequest = /\b(?:implemente|implementar|implement)\b.{0,60}\b(?:metodo|funcao|classe|method|function|class)\b/u.test(content);
  const codePresentation = /\b(?:mostre|apresente|forneca|escreva|gere|inclua|show|provide|write|generate|include)\b.{0,60}\b(?:codigo|implementacao|trecho|bloco|metodo|funcao|classe|code|implementation|snippet|method|function|class)\b/u.test(content)
    || /^(?:implemente|implementar|implement)\b/u.test(content)
    || implementationRequest;

  if (explanation && writeAction) return 'AMBIGUOUS';
  if (projectImplementation) return 'PROJECT_IMPLEMENTATION';
  if (codePresentation && explanation) return 'AMBIGUOUS';
  if (codePresentation) return 'CODE';
  if (explanation) return 'CONCEPTUAL';
  return 'AMBIGUOUS';
}

function isKnowledgeLookupInstruction(value: string): boolean {
  return /\b(?:consulte|consultar|pesquise|procure|use|search|look up|consult)\b.{0,60}\b(?:memoria|conhecimento|memory|knowledge)\b/u.test(foldIntentText(value));
}

function contentObjectives(request: string): readonly string[] {
  return decomposeChatRequirements(request).flatMap(requirement => {
    const objective = requirement.objective;
    return requirement.polarity !== 'RESTRICTED' && objective !== undefined && !isKnowledgeLookupInstruction(objective)
      ? [objective]
      : [];
  });
}

function foldIntentText(value: string): string {
  return normalizePrompt(value).normalize('NFD').replace(/\p{M}/gu, '');
}

/** Proves only a supported comparison contract. Unsupported clauses must remain literally identical. */
export function confirmsParaphraseScope(request: string, historical: string, solution: string): boolean {
  const current = scope(request);
  if (current.filter(item => item.kind === 'comparison').length !== 1 || JSON.stringify(current) !== JSON.stringify(scope(historical))) return false;
  // Arbitrary prose, code, numeric formats and other deliverables lack a validator on this path.
  const declaredPrefix = current.find(item => item.kind === 'prefix');
  if (current.some(item => item.kind === 'literal' && (declaredPrefix === undefined || item.text !== normalizePrompt(declaredPrefix.text)))) return false;
  const normalized = normalizePrompt(solution);
  for (const item of current) {
    if (item.kind === 'prefix' && !new RegExp('^' + item.text + '(?=\\s|[.:,!?]|$)', 'u').test(solution.trimStart())) return false;
    if (item.kind === 'comparison') {
      const sentences = solution.trim().split(/(?<=[.!?])\s+/u);
      if (sentences.length !== Number(item.sentences) || !/[.!?]$/u.test(solution.trim())
        || /[|#`\r\n]|(?<!\p{L})\p{L}\./u.test(solution) || !new RegExp('\\bjava ' + item.version + '\\b', 'u').test(normalized)) return false;
      if (item.subjects.some(subject => {
        const words = subject.split(' ').map(word => (word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : word) + 's?');
        return !new RegExp('(?<!\\p{L})' + words.join(' ') + '(?!\\p{L})', 'u').test(normalized);
      })) return false;
    }
  }
  return true;
}
