import { randomUUID } from 'node:crypto';

import type { CopilotForwarder, CopilotForwardingResult } from '../copilot/copilotForwarder.js';
import { performance } from 'node:perf_hooks';
import { recoveredResponseBase } from '../interactions/interactionCorrelation.js';
import { prepareCopilotPrompt } from '../copilot/copilotForwarder.js';
import type { MemorySearchResult } from '../knowledge/localMemoryService.js';
import type { ImplementationPlan, ImplementationPlanRequest } from '../implementation/localImplementationPlanner.js';
import { implementationDigest, planFingerprint } from '../implementation/localImplementationPlanner.js';
import type { LocalImplementationResult } from '../implementation/localImplementationExecutor.js';
import type { ProjectContext } from '../context/projectContextContracts.js';
import type { DecisionResult } from '../experimental/decision-core/types.js';
import type { InteractionCorrelation } from '../interactions/interactionCorrelation.js';

export type ChatRequestStatus = 'PENDING' | 'RESULT' | 'ACCEPTED' | 'PREPARING_PLAN' | 'APPLYING' | 'APPLIED' | 'PARTIAL' | 'SKIPPED' | 'BLOCKED' | 'TESTING' | 'TEST_RESULT' | 'FORWARDING' | 'FORWARD_RESULT' | 'FAILED' | 'CANCELLED';

export interface ChatRequest {
  readonly id: string;
  readonly workspaceKey: string;
  readonly workspaceRoot?: string;
  readonly prompt: string;
  readonly status: ChatRequestStatus;
  readonly result?: MemorySearchResult;
  readonly forwarding?: CopilotForwardingResult;
  readonly plan?: ImplementationPlan;
  readonly application?: LocalImplementationResult;
  readonly tests?: LocalTestResult;
  readonly testHistory?: readonly LocalTestResult[];
  readonly testAvailable?: boolean;
  readonly implementationIntent?: boolean;
  readonly implementationAvailable?: boolean;
  readonly planRetryable?: boolean;
  readonly error?: string;
  readonly g1?: ChatG1Result;
}

export interface ChatG1Result {
  readonly publicDecision: DecisionResult['publicDecision'];
  readonly reusableCoverage: DecisionResult['reusableCoverage'];
  readonly reuseSafety: DecisionResult['reuseSafety'];
  readonly executionAuthorization: DecisionResult['executionAuthorization'];
  readonly reasonCodes: readonly string[];
  readonly traceDecisionId: string;
  readonly requirements?: readonly { readonly text: string; readonly state: 'SATISFIED' | 'PENDING' | 'UNDETERMINED' }[];
}

export interface ChatG1Evaluator { evaluate(prompt: string, workspaceKey: string, memory: MemorySearchResult): Promise<ChatG1Result>; }
export interface ChatHistoryPersistence {
  persist(request: ChatRequest): Promise<void>;
  load?(workspaceKey: string): Promise<readonly ChatRequest[]>;
}

export interface ChatMemory {
  search(request: string, queryKind?: 'ORIGINAL' | 'SEMANTIC'): Promise<MemorySearchResult>;
}

export interface ChatSessionEvent {
  readonly type: 'REQUEST_ADDED' | 'REQUEST_UPDATED' | 'ERROR';
  readonly request?: ChatRequest;
  readonly message?: string;
  readonly activeRequestId?: string;
}

export type ChatAction = 'ACCEPT' | 'PREPARE_LOCAL' | 'APPLY_LOCAL' | 'RUN_TESTS' | 'FORWARD';
export interface ChatActionPresentation {
  readonly label: string;
  readonly tooltip: string;
}
export interface LocalPlanner { plan(request: ImplementationPlanRequest): Promise<ImplementationPlan>; }
type PlanInput = ImplementationPlanRequest | { readonly rejection: string } | undefined;
export type LocalPlanRequestFactory = (request: ChatRequest) => PlanInput | Promise<PlanInput>;
export interface LocalImplementationExecutor { apply(plan: ImplementationPlan, signal?: AbortSignal, expectedFingerprint?: string): Promise<LocalImplementationResult>; }
export interface LocalTestResult {
  readonly status: 'PASSED' | 'FAILED' | 'BLOCKED' | 'CANCELLED';
  readonly command: string;
  readonly exitCode?: number;
  readonly durationMs?: number;
  readonly totalTests?: number;
  readonly passedTests?: number;
  readonly failedTests?: number;
  readonly errorTests?: number;
  readonly skippedTests?: number;
  readonly output?: string;
}
export interface LocalTestExecutor { canRun(workspaceRoot: string): Promise<boolean>; run(workspaceRoot: string): Promise<LocalTestResult>; }
export type ProjectContextReader = () => Promise<ProjectContext | undefined>;

/** Recognizes explicit action clauses with a target, excluding quoted examples. */
function localActionIntent(prompt: string) {
  const text = prompt.replace(/```[\s\S]*?```/g, ' ')
    .replace(/("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`[^`]*`)/g, ' ')
    .normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const clauses = text.split(/[!?;\n]|\.\s+/u)
    .map((clause) => clause.trim().replace(/^(?:[-*]\s+|\d+\.\s+|por favor,?\s+|please\s+)/u, ''));
  const deniesCommands = /\b(?:nao|nem|sem)\s+(?:execute|executar|rode|rodar|use|usar)\s+(?:comandos?|testes?|(?:o\s+)?maven)|\b(?:do not|without)\s+(?:run|running|execute|executing)\s+(?:commands?|tests?|maven)\b/u.test(text);
  const deniesEdits = /\b(?:nao|nem|sem)\s+(?:altere|alterar|modifique|modificar|edite|editar|mude|mudar|crie|criar|implemente|implementar)\b|\b(?:do not|without)\s+(?:change|modify|edit|create|implement)\b/u.test(text);
  const explanatoryDeliverable = /^(?:crie|criar|adicione|adicionar|desenvolva|desenvolver|create|add|develop)\s+(?:(?:uma?|an?|the)\s+)?(?:explicacao|comparacao|resumo|exemplo|description|explanation|comparison|summary|example)\b/u;
  const requestedImplementation = clauses.some((clause) => !explanatoryDeliverable.test(clause) &&
    /^(?:implemente|implementar|crie|criar|corrija|corrigir|altere|alterar|adicione|adicionar|desenvolva|desenvolver|implement|create|fix|edit|add|develop)\s+\S/u.test(clause));
  const testing = clauses.some((clause) =>
    /^mvn\s+test\b|^(?:execute|executar|rode|rodar|run|execute)\s+(?:(?:os|the)\s+)?(?:testes?|tests?|mvn\s+test)\b|^(?:teste|testar|test)\s+\S/u.test(clause)) && !deniesCommands;
  const javaTarget = /\b(?:java|maven|junit|pom\.xml|mvn\s+test|spring\s+boot)\b/u.test(text);
  return { implementation: requestedImplementation, localImplementation: requestedImplementation && !deniesEdits, testing, maven: !deniesCommands && javaTarget && ((requestedImplementation && !deniesEdits) || testing) };
}

export function isMavenTaskCompatible(prompt: string): boolean { return localActionIntent(prompt).maven; }

/** Explicitly disallowed edits remain disallowed until the user confirms this new step. */
export function requiresImplementationConfirmation(prompt: string): boolean {
  return /\b(?:não|nao)\s+(?:alterar|modificar|editar|mudar)|\bsem\s+(?:alterar|modificar|editar|mudar)|\b(?:do not|don't|without)\s+(?:change|modify|edit)|\bno\s+(?:file|files|workspace)\s+(?:changes?|modifications?)/i.test(prompt);
}

/** Returns the only actions authorized for the current local-query state. */
export function actionsFor(request: Pick<ChatRequest, 'status' | 'result' | 'plan' | 'testAvailable' | 'implementationIntent' | 'implementationAvailable'> & Partial<Pick<ChatRequest, 'application'>>): readonly ChatAction[] {
  if ((request.status === 'RESULT' || request.status === 'TEST_RESULT') && request.testAvailable && !request.implementationIntent) return ['RUN_TESTS'];
  if (request.status === 'RESULT' && request.result?.matchType === 'FULL') return ['ACCEPT'];
  if (request.result?.matchType !== 'FULL') {
    if (request.status === 'RESULT' || request.status === 'ACCEPTED' || request.status === 'TEST_RESULT') {
      if (request.testAvailable && request.implementationIntent) return ['RUN_TESTS', 'FORWARD'];
      return ['FORWARD'];
    }
    return [];
  }
  if (request.status === 'ACCEPTED') return actionsAfterAcceptance(request);
  if (request.status === 'APPLIED' && request.testAvailable) return ['RUN_TESTS'];
  if (request.status === 'TEST_RESULT' && request.testAvailable) {
    if (request.application?.status === 'APPLIED') return ['RUN_TESTS'];
    return ['RUN_TESTS', ...actionsAfterAcceptance(request).filter((action) => action !== 'RUN_TESTS')];
  }
  if (request.status === 'RESULT' && request.result?.matchType !== 'FULL') return ['FORWARD'];
  return [];
}

function actionsAfterAcceptance(request: Pick<ChatRequest, 'result' | 'plan' | 'testAvailable' | 'implementationIntent' | 'implementationAvailable'>): readonly ChatAction[] {
  const validation = request.testAvailable ? ['RUN_TESTS' as const] : [];
  if (request.plan === undefined) {
    if (request.implementationAvailable) return [...validation, 'PREPARE_LOCAL'];
    return request.implementationIntent ? [...validation, 'FORWARD'] : validation;
  }
  if (request.plan.eligibility === 'READY_TO_APPLY') return [...validation, 'APPLY_LOCAL'];
  return [...validation, 'FORWARD'];
}

export function actionPresentation(action: ChatAction, request: Pick<ChatRequest, 'result'>): ChatActionPresentation {
  switch (action) {
    case 'ACCEPT': return { label: 'Aceitar solução', tooltip: 'Confirma que deseja utilizar a solução recuperada. Não modifica arquivos.' };
    case 'RUN_TESTS': return { label: 'Executar testes Maven', tooltip: 'Executa mvn test no projeto Java/Maven selecionado, após sua confirmação. Pode gerar arquivos de build.' };
    case 'PREPARE_LOCAL': return { label: 'Preparar implementação local', tooltip: 'Analisa a solução e prepara uma prévia dos arquivos. Não modifica o projeto nem utiliza Copilot.' };
    case 'APPLY_LOCAL': return { label: 'Aplicar implementação local', tooltip: 'Cria os arquivos previamente apresentados, somente após sua autorização.' };
    case 'FORWARD': return request.result?.matchType === 'FULL'
      ? { label: 'Implementar com Copilot', tooltip: 'Encaminha a solicitação e o conhecimento local aproveitável ao Copilot, mediante confirmação. Pode consumir recursos do modelo.' }
      : { label: 'Implementar com Copilot', tooltip: request.result?.matchType === 'PARTIAL'
        ? 'Encaminha a solicitação e o conhecimento relacionado, que não atende integralmente aos requisitos, ao Copilot mediante confirmação.'
        : 'Encaminha a solicitação original ao Copilot mediante confirmação. Nenhuma solução compatível foi encontrada na memória.' };
  }
}

export function memoryResultMessage(matchType: NonNullable<MemorySearchResult>['matchType']): string {
  if (matchType === 'FULL') return 'Foi encontrada uma solução tecnicamente compatível na memória. Aceite-a para avaliar a implementação local.';
  if (matchType === 'PARTIAL') return 'Existe conhecimento relacionado na memória, mas ele não atende integralmente aos requisitos desta solicitação.';
  return 'Nenhuma solução compatível foi encontrada na memória consultada.';
}

/** Coordinates one in-memory conversation per workspace; it never renders UI. */
export type ChatSessionDiagnosticName = 'click_received' | 'persist_start' | 'persist_end' | 'forward_start' | 'forward_return';

export interface ChatSessionDiagnosticEvent {
  readonly name: ChatSessionDiagnosticName;
  readonly atMs: number;
  readonly durationMs?: number;
  readonly promptBytes?: number;
  readonly verifiedReuse?: boolean;
  readonly interactionId?: string;
  readonly workspaceKey?: string;
  readonly traceDecisionId?: string;
}

let defaultDiagnosticSink: (event: ChatSessionDiagnosticEvent) => void = (event) => {
  console.debug('[ai-dev-assistant:chat-session]', event);
};

export function setChatSessionDiagnosticSink(sink: (event: ChatSessionDiagnosticEvent) => void): void {
  defaultDiagnosticSink = sink;
}

export class ChatSessionController {
  private readonly sessions = new Map<string, ChatRequest[]>();
  private readonly active = new Map<string, string>();
  private readonly pending = new Set<string>();
  private readonly forwarding = new Set<string>();
  private readonly planning = new Set<string>();
  private readonly acceptedCandidates = new Map<string, string>();
  private readonly presentedPreviews = new Map<string, { requestId: string; fingerprint: string }>();
  private readonly persistenceQueues = new Map<string, Promise<boolean>>();
  private readonly currentWorkspaceRoot: () => string | undefined;

  public constructor(
    private readonly memory: ChatMemory,
    private readonly copilot: CopilotForwarder,
    private readonly currentWorkspace: () => string | undefined,
    private readonly emit: (event: ChatSessionEvent) => void,
    private readonly confirmImplementation: (request: ChatRequest) => Promise<boolean> = async () => true,
    private readonly planner?: LocalPlanner,
    private readonly planRequestFactory?: LocalPlanRequestFactory,
    private readonly implementationExecutor?: LocalImplementationExecutor,
    private readonly confirmLocalApplication: (request: ChatRequest) => Promise<boolean> = async () => true,
    private readonly testExecutor?: LocalTestExecutor,
    private readonly confirmTests: (request: ChatRequest) => Promise<boolean> = async () => true,
    currentWorkspaceRoot?: () => string | undefined,
    private readonly projectContext?: ProjectContextReader,
    private readonly g1Evaluator?: ChatG1Evaluator,
    private readonly historyPersistence?: ChatHistoryPersistence,
    private readonly onDiagnostic?: (event: ChatSessionDiagnosticEvent) => void,
  ) { this.currentWorkspaceRoot = currentWorkspaceRoot ?? currentWorkspace; }

  public history(workspaceKey = this.requireWorkspace()): readonly ChatRequest[] {
    return this.sessions.get(workspaceKey) ?? [];
  }

  /** Restores only the persisted local-chat projection for the active workspace. */
  public async restore(workspaceKey = this.requireWorkspace()): Promise<readonly ChatRequest[]> {
    if (this.historyPersistence?.load === undefined) return this.history(workspaceKey);
    try {
      const restored = (await this.historyPersistence.load(workspaceKey))
        .filter((request) => request.workspaceKey === workspaceKey)
        .sort((left, right) => left.id.localeCompare(right.id));
      this.sessions.set(workspaceKey, [...restored]);
      const latest = restored.at(-1);
      if (latest !== undefined) this.active.set(workspaceKey, latest.id);
      return this.history(workspaceKey);
    } catch (error) {
      this.emit({ type: 'ERROR', message: `Não foi possível restaurar o histórico local: ${error instanceof Error ? error.message : 'erro desconhecido'}` });
      return this.history(workspaceKey);
    }
  }

  public activeRequestId(workspaceKey = this.currentWorkspace()): string | undefined {
    return workspaceKey === undefined ? undefined : this.active.get(workspaceKey);
  }

  public async submit(prompt: string): Promise<ChatRequest | undefined> {
    const workspaceKey = this.currentWorkspace();
    const trimmed = prompt.trim();
    if (workspaceKey === undefined || trimmed.length === 0 || trimmed.length > 20_000) return undefined;
    if (this.pending.has(workspaceKey)) {
      this.emit({ type: 'ERROR', message: 'Aguarde a consulta atual terminar antes de enviar outra.' });
      return undefined;
    }
    const workspaceRoot = this.currentWorkspaceRoot();
    const context = this.projectContext === undefined ? undefined : await this.projectContext();
    // Keep the constructor usable by isolated controller tests and embedders
    // that pre-validate the executor; production always supplies this reader.
    const validatedJavaMavenContext = this.projectContext === undefined
      || (context?.buildTool === 'MAVEN' && context.languages.some((language) => language.name === 'JAVA'));
    const request: ChatRequest = { id: randomUUID(), workspaceKey, workspaceRoot, prompt, status: 'PENDING', testAvailable: false };
    this.pending.add(workspaceKey);
    this.active.set(workspaceKey, request.id);
    this.add(workspaceKey, request);
    try {
      const result = await this.memory.search(prompt, 'ORIGINAL');
      const g1 = this.g1Evaluator === undefined ? undefined : await this.g1Evaluator.evaluate(prompt, workspaceKey, result);
      const intent = localActionIntent(prompt);
      const localAllowed = result.matchType === 'FULL' && result.contextCompatible && g1?.executionAuthorization !== 'BLOCKED';
      const testRequested = intent.testing || (localAllowed && intent.maven);
      const testAvailable = testRequested && validatedJavaMavenContext
        && workspaceRoot !== undefined && this.testExecutor !== undefined && await this.testExecutor.canRun(workspaceRoot);
      const implementationIntent = intent.implementation;
      const preview = localAllowed && intent.implementation && validatedJavaMavenContext && this.planner !== undefined
        ? await this.planRequestFactory?.({ ...request, result, g1 }) : undefined;
      // A verified pilot may expressly forbid writes during preview only.
      const implementationAvailable = preview !== undefined && !('rejection' in preview) && preview.workspaceTrusted
        && (intent.localImplementation || preview.binding !== undefined);
      const plan = preview !== undefined && 'rejection' in preview ? unavailablePlan(request, preview.rejection) : undefined;
      const updated = this.update(request.id, workspaceKey, { status: 'RESULT', result, testAvailable, implementationIntent, implementationAvailable, ...(plan === undefined ? {} : { plan }), ...(g1 === undefined ? {} : { g1 }) });
      return updated;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'erro desconhecido';
      const updated = this.update(request.id, workspaceKey, { status: 'FAILED', error: message });
      this.emit({ type: 'ERROR', request: updated, message: 'Não foi possível consultar a memória local.' });
      return updated;
    } finally {
      this.pending.delete(workspaceKey);
    }
  }

  private async persist(request: ChatRequest): Promise<boolean> {
    const previous = this.persistenceQueues.get(request.id) ?? Promise.resolve(true);
    const operation = previous.then(
      () => this.persistNow(request),
      () => this.persistNow(request),
    );
    this.persistenceQueues.set(request.id, operation);
    try {
      return await operation;
    } finally {
      if (this.persistenceQueues.get(request.id) === operation) this.persistenceQueues.delete(request.id);
    }
  }

  private async persistNow(request: ChatRequest): Promise<boolean> {
    const startedAt = performance.now();
    this.diagnostic('persist_start', request, startedAt);
    if (this.historyPersistence === undefined) {
      this.diagnostic('persist_end', request, startedAt, performance.now() - startedAt);
      return true;
    }
    try {
      await this.historyPersistence.persist(request);
      return true;
    } catch {
      return false;
    } finally {
      this.diagnostic('persist_end', request, startedAt, performance.now() - startedAt);
    }
  }

  public accept(requestId: string): ChatRequest | undefined {
    const located = this.locate(requestId);
    if (!this.isActive(located) || located.request.status !== 'RESULT' || located.request.result?.matchType !== 'FULL') return undefined;
    this.acceptedCandidates.set(located.workspaceKey, acceptedIdentity(located.request));
    this.presentedPreviews.delete(located.workspaceKey);
    return this.update(requestId, located.workspaceKey, { status: 'ACCEPTED' });
  }

  public async forward(requestId: string): Promise<ChatRequest | undefined> {
    const located = this.locate(requestId);
    if (!this.isActive(located) || !actionsFor(located.request).includes('FORWARD')) return undefined;
    if (this.forwarding.has(requestId)) return undefined;
    const forwardStartedAt = performance.now();
    this.diagnostic('click_received', located.request, forwardStartedAt);
    this.forwarding.add(requestId);
    try {
      if (requiresImplementationConfirmation(located.request.prompt)) {
        const authorized = await this.confirmImplementation(located.request);
        if (!authorized) return located.request;
      }
      const current = this.locate(requestId);
      if (!this.isActive(current) || !actionsFor(current.request).includes('FORWARD')) return undefined;
      const result = current.request.result!;
      this.update(requestId, current.workspaceKey, { status: 'FORWARDING' }, false);
      const forwardingRequest = this.locate(requestId);
      if (!this.isActive(forwardingRequest)) return undefined;
      const persisted = await this.persist(forwardingRequest.request);
      if (!this.isActive(this.locate(requestId))) return undefined;
      if (!persisted) {
        return this.update(requestId, current.workspaceKey, { status: 'FAILED', error: 'INTERACTION_CORRELATION_UNAVAILABLE' }, false);
      }
      const correlation: InteractionCorrelation = {
        interactionId: forwardingRequest.request.id,
        workspaceKey: forwardingRequest.request.workspaceKey,
        traceDecisionId: forwardingRequest.request.g1?.traceDecisionId ?? 'none',
        classification: result.matchType,
      };
      const payload = prepareCopilotPrompt(current.request.prompt, result.matchType, result.reusableSolution, result.contextCompatible, workspaceContextFor(current.request), current.request.g1, correlation);
      this.diagnostic('forward_start', forwardingRequest.request, forwardStartedAt, undefined, payload);
      const forwarding = await this.copilot.forward(payload, undefined, correlation);
      this.diagnostic('forward_return', forwardingRequest.request, forwardStartedAt, performance.now() - forwardStartedAt);
      return this.update(requestId, current.workspaceKey, {
        status: forwarding.status === 'STARTED' ? 'FORWARD_RESULT' : forwarding.status === 'CANCELLED' ? 'CANCELLED' : 'FAILED',
        forwarding,
      });
    } finally {
      this.forwarding.delete(requestId);
    }
  }

  public async prepareLocal(requestId: string): Promise<ChatRequest | undefined> {
    const located = this.locate(requestId);
    if (!this.isActive(located) || located.request.status !== 'ACCEPTED') return undefined;
    if (this.planning.has(requestId)) return undefined;
    if (located.request.plan !== undefined && located.request.planRetryable !== true) return located.request;
    if (!located.request.implementationAvailable) return undefined;
    const planRequest = await this.planRequestFactory?.(located.request);
    if (!this.isActive(this.locate(requestId)) || this.planning.has(requestId)) return undefined;
    if (planRequest && 'rejection' in planRequest) return this.update(requestId, located.workspaceKey, { plan: unavailablePlan(located.request, planRequest.rejection), planRetryable: false });
    if (this.planner === undefined || !planRequest?.workspaceTrusted) return this.update(requestId, located.workspaceKey, { plan: unavailablePlan(located.request), planRetryable: false });
    this.planning.add(requestId);
    this.update(requestId, located.workspaceKey, { status: 'PREPARING_PLAN' });
    try { return this.update(requestId, located.workspaceKey, { status: 'ACCEPTED', plan: await this.planner.plan(planRequest), planRetryable: false }); }
    catch (error) { return this.update(requestId, located.workspaceKey, { status: 'ACCEPTED', plan: unavailablePlan(located.request, 'PLANNER_FAILED'), planRetryable: true }); }
    finally { this.planning.delete(requestId); }
  }

  public recordPresentedPreview(requestId: string, fingerprint: string): void {
    const located = this.locate(requestId);
    if (!this.isActive(located) || located.request.plan?.binding === undefined
      || !actionsFor(located.request).includes('APPLY_LOCAL')
      || planFingerprint(located.request.plan) !== fingerprint) return;
    this.presentedPreviews.set(located.workspaceKey, { requestId, fingerprint });
  }

  public async applyLocal(requestId: string, displayedFingerprint?: string): Promise<ChatRequest | undefined> {
    const located = this.locate(requestId);
    if (!this.isActive(located) || !actionsFor(located.request).includes('APPLY_LOCAL') || this.implementationExecutor === undefined) return undefined;
    if (this.planning.has(requestId)) return undefined;
    this.planning.add(requestId);
    try {
      const presented = this.presentedPreviews.get(located.workspaceKey);
      const bound = located.request.plan?.binding !== undefined;
      if (bound && (!displayedFingerprint || displayedFingerprint !== presented?.fingerprint || !this.matchesPresented(located.request, presented))) {
        return this.update(requestId, located.workspaceKey, { plan: unavailablePlan(located.request, 'CLAMP_PREVIEW_BINDING_MISMATCH') });
      }
      if (!await this.confirmLocalApplication(located.request)) return located.request;
      const current = this.locate(requestId);
      if (!this.isActive(current) || !actionsFor(current.request).includes('APPLY_LOCAL')) return undefined;
      if ((bound || current.request.plan?.binding) && !this.matchesPresented(current.request, presented)) {
        return this.update(requestId, current.workspaceKey, { plan: unavailablePlan(current.request, 'CLAMP_PREVIEW_BINDING_MISMATCH') });
      }
      this.update(requestId, current.workspaceKey, { status: 'APPLYING' });
      const application = await this.implementationExecutor.apply(current.request.plan!, undefined, presented?.fingerprint);
      return this.update(requestId, current.workspaceKey, { status: application.status, application });
    } finally { this.planning.delete(requestId); }
  }

  private matchesPresented(request: ChatRequest, presented: { requestId: string; fingerprint: string } | undefined): boolean {
    const plan = request.plan;
    const binding = plan?.binding;
    const candidate = request.result;
    return !!plan && !!binding && presented?.requestId === request.id
      && this.presentedPreviews.get(request.workspaceKey)?.fingerprint === presented.fingerprint
      && binding.profile === 'CLAMP_JAVA_MAVEN_V1' && candidate?.matchType === 'FULL' && candidate.contextCompatible
      && this.acceptedCandidates.get(request.workspaceKey) === acceptedIdentity(request)
      && binding.requestId === request.id && binding.workspaceKey === request.workspaceKey
      && binding.promptSha256 === implementationDigest(request.prompt)
      && binding.candidate.id === candidate.memoryId && binding.candidate.origin === candidate.origin
      && binding.candidate.sha256 === implementationDigest(candidate.reusableSolution ?? '')
      && presented.fingerprint === plan.snapshot?.planSha256 && presented.fingerprint === planFingerprint(plan);
  }

  public async runTests(requestId: string): Promise<ChatRequest | undefined> {
    const located = this.locate(requestId);
    if (!this.isActive(located) || this.testExecutor === undefined || !actionsFor(located.request).includes('RUN_TESTS')) return undefined;
    if (this.planning.has(requestId)) return undefined;
    this.planning.add(requestId);
    try {
      const workspaceRoot = this.currentWorkspaceRoot();
      if (workspaceRoot === undefined || !await this.testExecutor.canRun(workspaceRoot)) {
        const tests: LocalTestResult = { status: 'BLOCKED', command: 'mvn test', output: 'MAVEN_PROJECT_NOT_AVAILABLE' };
        return this.update(requestId, located.workspaceKey, { status: 'TEST_RESULT', tests, testHistory: [...(located.request.testHistory ?? []), tests] });
      }
      if (!await this.confirmTests(located.request)) return located.request;
      const current = this.locate(requestId);
      if (!this.isActive(current) || !actionsFor(current.request).includes('RUN_TESTS')) return undefined;
      this.update(requestId, current.workspaceKey, { status: 'TESTING' });
      const tests = await this.testExecutor.run(workspaceRoot);
      return this.update(requestId, current.workspaceKey, { status: 'TEST_RESULT', tests, testHistory: [...(current.request.testHistory ?? []), tests] });
    } finally { this.planning.delete(requestId); }
  }

  private add(workspaceKey: string, request: ChatRequest): void {
    const history = this.sessions.get(workspaceKey) ?? [];
    this.sessions.set(workspaceKey, [...history, request]);
    this.emit({ type: 'REQUEST_ADDED', request, activeRequestId: this.active.get(workspaceKey) });
    void this.persist(request);
  }

  private update(id: string, workspaceKey: string, patch: Partial<ChatRequest>, persist = true): ChatRequest {
    const history = this.sessions.get(workspaceKey) ?? [];
    const index = history.findIndex((item) => item.id === id);
    if (index < 0) throw new Error('Consulta de chat não encontrada.');
    const request = { ...history[index]!, ...patch };
    history[index] = request;
    this.sessions.set(workspaceKey, history);
    this.emit({ type: 'REQUEST_UPDATED', request, activeRequestId: this.active.get(workspaceKey) });
    if (persist) void this.persist(request);
    return request;
  }

  private diagnostic(name: ChatSessionDiagnosticName, request: ChatRequest, startedAt: number, durationMs?: number, payload?: string): void {
    const diagnosticEvent: ChatSessionDiagnosticEvent = {
      name,
      atMs: performance.now(),
      ...(durationMs === undefined ? {} : { durationMs }),
      ...(payload === undefined ? {} : { promptBytes: Buffer.byteLength(payload), verifiedReuse: recoveredResponseBase(payload) !== undefined }),
      interactionId: request.id,
      workspaceKey: request.workspaceKey,
      traceDecisionId: request.g1?.traceDecisionId,
    };
    (this.onDiagnostic ?? defaultDiagnosticSink)(diagnosticEvent);
  }

  private isActive(located: { workspaceKey: string; request: ChatRequest } | undefined): located is { workspaceKey: string; request: ChatRequest } {
    return located !== undefined && located.workspaceKey === this.currentWorkspace() && this.active.get(located.workspaceKey) === located.request.id;
  }

  private locate(id: string): { workspaceKey: string; request: ChatRequest } | undefined {
    for (const [workspaceKey, requests] of this.sessions) {
      const request = requests.find((item) => item.id === id);
      if (request !== undefined) return { workspaceKey, request };
    }
    return undefined;
  }

  private requireWorkspace(): string {
    const key = this.currentWorkspace();
    if (key === undefined) throw new Error('Workspace não identificado.');
    return key;
  }
}

function acceptedIdentity(request: ChatRequest): string {
  return implementationDigest(JSON.stringify([request.id, request.workspaceKey, request.workspaceRoot, request.prompt,
    request.result?.origin, request.result?.memoryId, request.result?.reusableSolution]));
}

function unavailablePlan(request: ChatRequest, reason = 'STRUCTURED_IMPLEMENTATION_SPECIFICATION_MISSING'): ImplementationPlan {
  return { eligibility: 'NEEDS_ADAPTATION', reasonCodes: [reason], workspaceRoot: request.workspaceKey, files: [], preview: 'Nenhuma alteração proposta.', copilotCalls: 0, commandsExecuted: 0 };
}

function workspaceContextFor(request: ChatRequest): import('../copilot/copilotForwarder.js').CopilotWorkspaceContext {
  const details = request.plan?.details;
  return {
    workspaceIdentified: request.workspaceRoot !== undefined,
    localImplementationRequested: request.implementationIntent === true,
    workspaceRoot: request.workspaceRoot,
    language: details?.language,
    languageVersion: details?.languageVersion,
    buildTool: details?.buildTool,
    constraints: details?.constraints,
    acceptanceCriteria: details?.acceptanceCriteria,
    dependencies: details?.dependencies?.map((dependency) => `${dependency.groupId}:${dependency.artifactId}`),
    memoryOrigin: request.result?.origin,
    instruction: request.workspaceRoot === undefined
      ? 'O workspace não foi identificado com segurança. Preserve essa limitação e peça confirmação antes de qualquer alteração.'
      : 'O workspace atual foi identificado pelo AI Dev Assistant. Examine-o com as ferramentas nativas antes de aplicar a solução.',
  };
}
