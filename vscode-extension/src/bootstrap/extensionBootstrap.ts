import * as vscode from 'vscode';
import { homedir } from 'node:os';

import { OnnxLocalEmbeddingProvider } from '../infrastructure/onnx/localEmbeddingProvider.js';
import { LocalMemoryService } from '../knowledge/localMemoryService.js';
import { registerMemoryTools } from '../copilot/memoryTools.js';
import { MongoConnectionManager, redactUri } from '../infrastructure/mongo/mongoConnectionManager.js';
import { MongoInteractionStore } from '../infrastructure/mongo/mongoInteractionStore.js';
import { agentScopedHookRunnerState, installAgentScopedHookRunner, installationAt, isAgentScopedHookRunnerInstalled, uninstallAgentScopedHookRunner } from '../interactions/interactionHookInstallation.js';
import { InteractionPromotionService } from '../interactions/interactionPromotionService.js';
import { MongoMemoryStore } from '../infrastructure/mongo/mongoMemoryStore.js';
import { VscodeProjectContextProvider } from '../context/vscodeProjectContextProvider.js';
import { DEFAULT_MONGO_DATABASE, DEFAULT_MONGO_URI, normalizeMongoHookConfiguration, readMongoHookConfiguration } from '../infrastructure/mongo/mongoHookConfiguration.js';
import { MongoHookConfigurationCoordinator } from '../infrastructure/mongo/mongoHookConfigurationCoordinator.js';
import { ControlCenterTreeModel } from '../presentation/controlCenter.js';
import { CopilotForwarder } from '../copilot/copilotForwarder.js';
import { AiDevAssistantChatProvider } from '../presentation/aiDevAssistantChat.js';
import { LocalImplementationPlanner } from '../implementation/localImplementationPlanner.js';
import { VscodeWorkspaceEditGateway, VscodeWorkspaceInspector, explicitJavaPlanRequest } from '../implementation/vscodeImplementationPlanning.js';
import { LocalImplementationExecutor, NodePathSafety } from '../implementation/localImplementationExecutor.js';
import { MavenTestExecutor, SpawnMavenCommandRunner } from '../implementation/mavenTestExecutor.js';
import { InMemoryEvidenceAdapterRegistry } from '../experimental/evidence/adapters.js';
import { G1Runtime } from '../experimental/g1/runtime.js';
import { registerG1Tool } from '../copilot/g1Tool.js';
import { setChatSessionDiagnosticSink } from '../presentation/chatSession.js';

class ControlCenterTreeItem extends vscode.TreeItem {
  public constructor(action: ReturnType<ControlCenterTreeModel['getChildren']>[number]) {
    super(action.label, vscode.TreeItemCollapsibleState.None);
    this.description = action.description;
    this.tooltip = action.description;
    this.iconPath = new vscode.ThemeIcon(action.icon);
    this.command = { command: action.command, title: action.label };
    this.contextValue = 'aiDevAssistant.controlCenterAction';
  }
}

class ControlCenterTreeDataProvider implements vscode.TreeDataProvider<ControlCenterTreeItem> {
  public readonly onDidChangeTreeData = new vscode.EventEmitter<ControlCenterTreeItem | undefined | null | void>().event;

  public constructor(private readonly model: ControlCenterTreeModel) {}

  public getTreeItem(element: ControlCenterTreeItem): vscode.TreeItem { return element; }

  public getChildren(_element?: ControlCenterTreeItem): ControlCenterTreeItem[] {
    return this.model.getChildren().map((action) => new ControlCenterTreeItem(action));
  }
}

export interface ExtensionBootstrap {
  readonly connection: MongoConnectionManager;
  readonly memory: MongoMemoryStore;
  readonly interactions: MongoInteractionStore;
  readonly projectContext: VscodeProjectContextProvider;
  readonly configurationCoordinator: MongoHookConfigurationCoordinator;
  readonly chatProvider: AiDevAssistantChatProvider;
  readonly g1: G1Runtime;
}

/** Composition root for concrete services and VS Code integration registrations. */
export function initializeExtensionBootstrap(context: vscode.ExtensionContext): ExtensionBootstrap {
  const output = vscode.window.createOutputChannel('AI Dev Assistant');
  const extensionVersion = typeof context.extension.packageJSON?.version === 'string' ? context.extension.packageJSON.version : 'unknown';
  output.appendLine(`AI Dev Assistant extension active: id=${context.extension.id}, version=${extensionVersion}`);
  const workspacePath = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  const mongoConfiguration = () => normalizeMongoHookConfiguration({
    uri: vscode.workspace.getConfiguration('aiDevAssistant.mongodb').get<string>('uri', DEFAULT_MONGO_URI),
    database: vscode.workspace.getConfiguration('aiDevAssistant.mongodb').get<string>('database', DEFAULT_MONGO_DATABASE),
  });
  const effectiveMongoConfiguration = mongoConfiguration();
  output.appendLine(`MongoDB effective configuration: uri=${redactUri(effectiveMongoConfiguration.uri)}, database=${effectiveMongoConfiguration.database}`);
  const connection = new MongoConnectionManager(effectiveMongoConfiguration, undefined, (line) => output.appendLine(line));
  const memory = new MongoMemoryStore(connection);
  const interactions = new MongoInteractionStore(connection);
  const embeddings = new OnnxLocalEmbeddingProvider(
    vscode.Uri.joinPath(context.extensionUri, 'models', 'paraphrase-multilingual-minilm').fsPath,
  );
  const projectContext = new VscodeProjectContextProvider();
  const recoveryDiagnosticsEnabled = vscode.workspace.getConfiguration('aiDevAssistant.diagnostics').get<boolean>('recovery', false);
  const service = new LocalMemoryService(
    memory,
    embeddings,
    projectContext,
    recoveryDiagnosticsEnabled ? (diagnostic) => {
      const compatible = diagnostic.candidates.filter((candidate) => candidate.contextCompatible).length;
      const bestSimilarity = diagnostic.candidates[0]?.similarity;
      output.appendLine(`Recovery diagnostic: build=${diagnostic.buildVersion} queryKind=${diagnostic.queryKind} promptLength=${diagnostic.promptLength} promptFingerprint=${diagnostic.promptFingerprint} candidates=${diagnostic.candidates.length} contextCompatible=${compatible} bestSimilarity=${bestSimilarity ?? 'none'} threshold=${diagnostic.thresholdApplied} selected=${diagnostic.selectedOrigin ?? 'none'}:${diagnostic.selectedMemoryId ?? 'none'} matchType=${diagnostic.matchType} reason=${diagnostic.reason}`);
      if (diagnostic.semanticMetrics !== undefined) output.appendLine('Recovery semantic metrics: ' + JSON.stringify(diagnostic.semanticMetrics));
      for (const candidate of diagnostic.candidates) output.appendLine(`Recovery candidate: origin=${candidate.origin} id=${candidate.memoryId} similarity=${candidate.similarity} contextCompatible=${candidate.contextCompatible} technicalEquivalence=${candidate.technicalEquivalence} decision=${candidate.decision} reason=${candidate.reason}`);
    } : undefined,
    interactions,
    extensionVersion,
  );
  const promotions = new InteractionPromotionService(interactions, service, () => projectContext.currentWorkspaceKeys(), () => projectContext.currentWorkspaceOrigins());
  const configurationCoordinator = new MongoHookConfigurationCoordinator({
    readConfiguration: mongoConfiguration,
    getActiveConfiguration: () => connection.currentConfiguration(),
    isInstalled: async () => isAgentScopedHookRunnerInstalled(homedir()),
    readInstalledConfiguration: async () => readMongoHookConfiguration(installationAt(homedir()).mongoConfiguration),
    installedHookState: () => agentScopedHookRunnerState(
      homedir(),
      process.execPath,
      vscode.Uri.joinPath(context.extensionUri, 'out', 'src', 'interactions', 'interactionHookRunner.js').fsPath,
    ),
    updateConnection: (configuration) => connection.updateConfiguration(configuration),
    syncInstalledHook: async (configuration) => {
      const runner = vscode.Uri.joinPath(context.extensionUri, 'out', 'src', 'interactions', 'interactionHookRunner.js').fsPath;
      await installAgentScopedHookRunner(homedir(), process.execPath, runner, configuration);
    },
    disableInstalledHook: async () => uninstallAgentScopedHookRunner(homedir()),
    reportIssue: (issue) => { void vscode.window.showWarningMessage(`Captura automática não reconciliada: ${issue}`); },
  });
  void configurationCoordinator.reconcile().catch((error) => {
    output.appendLine(`Hook runner reconciliation failed: ${error instanceof Error ? error.message : 'erro desconhecido'}`);
  });
  // G1 is composed as a pure, opt-in boundary. No intake is inferred here,
  // no evidence adapter is enabled implicitly, and no Copilot/NLI action occurs.
  const g1 = new G1Runtime(new InMemoryEvidenceAdapterRegistry());
  registerG1Tool(context, g1, service);
  registerMemoryTools(context, service, () => promotions.promotePending(), (diagnostic) => {
    output.appendLine(`Memory promotion before search failed: reason=${diagnostic.reason}${diagnostic.message === undefined ? '' : ` message=${diagnostic.message}`}`);
  }, async (request, matchType) => {
    try {
      await interactions.recordMemoryMatch(request, matchType, projectContext.currentWorkspaceKeys());
    } catch (error) {
      output.appendLine(`Interaction memory match capture failed: ${message(error)}`);
    }
  });
  // `workspaceFile` is a .code-workspace document, not a valid cwd for `code chat`.
  // Use a real workspace folder so the CLI resolves the chat against this project.
  const performanceOutput = vscode.window.createOutputChannel('AI Dev Assistant Performance');
  context.subscriptions.push(performanceOutput);
  setChatSessionDiagnosticSink((event) => performanceOutput.appendLine(JSON.stringify(event)));
  const copilot = new CopilotForwarder({
    workspacePath,
    onDiagnostic: (event) => performanceOutput.appendLine(JSON.stringify(event)),
  });
  const localPlanner = new LocalImplementationPlanner(new VscodeWorkspaceInspector());
  const workspaceFolders = () => (vscode.workspace.workspaceFolders ?? []).map((folder) => folder.uri.fsPath);
  const localExecutor = new LocalImplementationExecutor(new VscodeWorkspaceInspector(), {
    currentWorkspaceRoot: () => projectContext.currentSearchWorkspaceRoot(),
    workspaceFolders,
    isTrusted: () => vscode.workspace.isTrusted,
    edits: new VscodeWorkspaceEditGateway(),
    pathSafety: new NodePathSafety(),
    requirePresentedBinding: true,
  });
  const tests = new MavenTestExecutor({ isTrusted: () => vscode.workspace.isTrusted, workspaceFolders, runner: new SpawnMavenCommandRunner() });
  const chatProvider = new AiDevAssistantChatProvider(service, copilot, () => projectContext.currentSearchWorkspaceKey(), localPlanner, explicitJavaPlanRequest, localExecutor, tests, () => projectContext.currentSearchWorkspaceRoot(), () => projectContext.capture(projectContext.currentSearchWorkspaceKey()), g1, {
    persist: async (request) => interactions.saveChatSnapshot({
      interactionId: request.id,
      workspaceKey: request.workspaceKey,
      originalRequest: request.prompt,
      status: request.status === 'FAILED' ? 'FAILED' : 'PENDING',
      memoryMatchType: request.result?.matchType,
      metadata: {
        source: 'AI_DEV_ASSISTANT_CHAT',
        chatStatus: request.status,
        ...(request.result?.origin === undefined ? {} : { memoryOrigin: request.result.origin }),
        ...(request.result?.contextCompatible === undefined ? {} : { memoryContextCompatible: String(request.result.contextCompatible) }),
        ...(request.g1 === undefined ? {} : { g1Decision: request.g1.publicDecision, g1Coverage: request.g1.reusableCoverage, g1Safety: request.g1.reuseSafety, g1Authorization: request.g1.executionAuthorization, g1ReasonCodes: request.g1.reasonCodes.join(','), g1TraceDecisionId: request.g1.traceDecisionId }),
      },
    }),
    load: async (workspaceKey) => (await interactions.loadChatHistory(workspaceKey)).map((snapshot) => {
      const metadata = snapshot.metadata ?? {};
      const status = metadata.chatStatus as import('../presentation/chatSession.js').ChatRequestStatus | undefined;
      const allowedStatuses = new Set<import('../presentation/chatSession.js').ChatRequestStatus>(['PENDING', 'RESULT', 'ACCEPTED', 'PREPARING_PLAN', 'APPLYING', 'APPLIED', 'PARTIAL', 'SKIPPED', 'BLOCKED', 'TESTING', 'TEST_RESULT', 'FORWARDING', 'FORWARD_RESULT', 'FAILED', 'CANCELLED']);
      const memoryOrigin = metadata.memoryOrigin === 'MEMORY' || metadata.memoryOrigin === 'INTERACTION' ? metadata.memoryOrigin as 'MEMORY' | 'INTERACTION' : undefined;
      const result = snapshot.memoryMatchType === undefined ? undefined : {
        matchType: snapshot.memoryMatchType,
        contextCompatible: metadata.memoryContextCompatible === 'true',
        ...(memoryOrigin === undefined ? {} : { origin: memoryOrigin }),
      };
      const g1 = metadata.g1Decision === undefined || metadata.g1Coverage === undefined || metadata.g1Safety === undefined || metadata.g1Authorization === undefined || metadata.g1TraceDecisionId === undefined ? undefined : {
        publicDecision: metadata.g1Decision as import('../experimental/decision-core/types.js').DecisionResult['publicDecision'],
        reusableCoverage: metadata.g1Coverage as import('../experimental/decision-core/types.js').DecisionResult['reusableCoverage'],
        reuseSafety: metadata.g1Safety as import('../experimental/decision-core/types.js').DecisionResult['reuseSafety'],
        executionAuthorization: metadata.g1Authorization as import('../experimental/decision-core/types.js').DecisionResult['executionAuthorization'],
        reasonCodes: Object.freeze((metadata.g1ReasonCodes ?? '').split(',').filter(Boolean)),
        traceDecisionId: metadata.g1TraceDecisionId,
      };
      const id = snapshot.interactionId.startsWith('chat:') ? snapshot.interactionId.slice('chat:'.length) : snapshot.interactionId;
      return { id, workspaceKey, prompt: snapshot.originalRequest, status: status !== undefined && allowedStatuses.has(status) ? status : snapshot.status === 'FAILED' ? 'FAILED' : 'PENDING', ...(result === undefined ? {} : { result }), ...(g1 === undefined ? {} : { g1 }), testAvailable: false };
    }),
  });
  context.subscriptions.push(
    output,
    vscode.window.registerTreeDataProvider('aiDevAssistant.control', new ControlCenterTreeDataProvider(new ControlCenterTreeModel())),
      vscode.window.registerWebviewViewProvider(
        'aiDevAssistant.view',
        chatProvider,
        { webviewOptions: { retainContextWhenHidden: true } },
      ),
    new vscode.Disposable(() => { void connection.close(); }),
  );
  return { connection, memory, interactions, projectContext, configurationCoordinator, chatProvider, g1 };
}

function message(error: unknown): string { return error instanceof Error ? error.message : 'erro desconhecido'; }

