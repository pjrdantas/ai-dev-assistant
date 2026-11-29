import * as vscode from 'vscode';

import { initializeExtensionBootstrap } from './bootstrap/extensionBootstrap.js';
import { migrateJsonMemory } from './infrastructure/file/jsonMemoryMigration.js';
import { MongoLegacyIndexConflictError } from './infrastructure/mongo/mongoConnectionManager.js';
import { isMemoryAccessible } from './infrastructure/file/localMemoryStore.js';
import { memoryDisplayTitle } from './presentation/memoryDisplay.js';
import { estimateStoredMemoryTokens } from './presentation/tokenEstimation.js';

export function activate(context: vscode.ExtensionContext): void {
  const { connection, memory, interactions, projectContext, configurationCoordinator, chatProvider } = initializeExtensionBootstrap(context);
  context.subscriptions.push(
    vscode.commands.registerCommand('aiDevAssistant.showMemoryStatistics', async () => {
      try {
        const stats = await memory.statistics();
        await vscode.window.showInformationMessage(`Memória MongoDB: ${stats.active} ativa(s), ${stats.invalidated} invalidada(s), schema ${stats.schemaVersion}.`);
      } catch (error) { await vscode.window.showWarningMessage(`Memória MongoDB indisponível: ${message(error)}`); }
    }),
    vscode.commands.registerCommand('aiDevAssistant.showStoredMemories', async () => {
      try {
        const workspaceKey = projectContext.currentSearchWorkspaceKey();
        const storedMemories = (await memory.listAll()).filter(({ knowledge }) =>
          isMemoryAccessible(knowledge, { workspaceKey }),
        );
        if (storedMemories.length === 0) {
          await vscode.window.showInformationMessage('Nenhuma memória armazenada.');
          return;
        }

        const items = storedMemories.map((entry) => {
          const usage = estimateStoredMemoryTokens(
            entry.knowledge.originalRequest,
            entry.knowledge.response,
          );
          return {
            label: memoryDisplayTitle(entry.knowledge.originalRequest),
            description: `${entry.active ? 'Ativa' : 'Inativa'} • ~${formatNumber(usage.total)} tokens`,
            detail: `Prompt ~${formatNumber(usage.request)} • Resposta ~${formatNumber(usage.response)} • Reusos ${entry.knowledge.reuseCount} • ID ${entry.knowledge.id}`,
            estimatedTokens: usage.total,
            entry,
          };
        });
        const totalEstimatedTokens = items.reduce((total, item) => total + item.estimatedTokens, 0);

        const selected = await vscode.window.showQuickPick(items, {
          placeHolder: `${items.length} memória(s) • ~${formatNumber(totalEstimatedTokens)} tokens estimados armazenados. Os valores são estimativas locais, não o consumo exato do GitHub Copilot.`,
          matchOnDescription: true,
          matchOnDetail: true,
        });
        if (selected !== undefined) await chatProvider.showStoredMemory(selected.entry.knowledge);
      } catch (error) {
        await vscode.window.showWarningMessage(`Memória MongoDB indisponível: ${message(error)}`);
      }
    }),
    vscode.commands.registerCommand('aiDevAssistant.deactivateAllMemories', async () => {
      const choice = await vscode.window.showWarningMessage(
        'Desativar todas as memórias do AI Dev Assistant?',
        { modal: true },
        'Desativar',
      );

      if (choice !== 'Desativar') {
        return;
      }

      try {
        const modifiedCount = await memory.deactivateAll();

        if (modifiedCount === 0) {
          await vscode.window.showInformationMessage(
            'Nenhuma memória ativa encontrada.',
          );
          return;
        }

        await vscode.window.showInformationMessage(
          `${modifiedCount} memória(s) desativada(s). Nenhum dado foi apagado.`,
        );
      } catch (error) {
        await vscode.window.showWarningMessage(
          `Memória MongoDB indisponível: ${message(error)}`,
        );
      }
    }),

    vscode.commands.registerCommand('aiDevAssistant.reactivateAllInvalidatedMemories', async () => {
      const choice = await vscode.window.showWarningMessage(
        'Reativar todas as memórias invalidadas do AI Dev Assistant?',
        { modal: true },
        'Reativar',
      );

      if (choice !== 'Reativar') {
        return;
      }

      try {
        const modifiedCount = await memory.reactivateAllInvalidated();

        if (modifiedCount === 0) {
          await vscode.window.showInformationMessage(
            'Nenhuma memória invalidada pôde ser reativada. Pode já existir uma memória ativa equivalente.',
          );
          return;
        }

        await vscode.window.showInformationMessage(
          `${modifiedCount} memória(s) invalidada(s) reativada(s).`,
        );
      } catch (error) {
        await vscode.window.showWarningMessage(
          `Memória MongoDB indisponível: ${message(error)}`,
        );
      }
    }),

    vscode.commands.registerCommand('aiDevAssistant.reactivateAllMemories', async () => {
      const choice = await vscode.window.showWarningMessage(
        'Reativar todas as memórias inativas do AI Dev Assistant?',
        { modal: true },
        'Reativar',
      );

      if (choice !== 'Reativar') {
        return;
      }

      try {
        const modifiedCount = await memory.reactivateAll();

        if (modifiedCount === 0) {
          await vscode.window.showInformationMessage(
            'Nenhuma memória inativa pôde ser reativada. Pode já existir uma memória ativa equivalente.',
          );
          return;
        }

        await vscode.window.showInformationMessage(
          `${modifiedCount} memória(s) reativada(s).`,
        );
      } catch (error) {
        await vscode.window.showWarningMessage(
          `Memória MongoDB indisponível: ${message(error)}`,
        );
      }
    }),
    vscode.commands.registerCommand('aiDevAssistant.reactivateMemory', async () => {
      try {
        const inactiveMemories = await memory.listInactive();

        if (inactiveMemories.length === 0) {
          await vscode.window.showInformationMessage(
            'Nenhuma memória inativa encontrada.',
          );
          return;
        }

        const items = inactiveMemories.map((entry) => ({
          label: memoryDisplayTitle(entry.originalRequest),
          description: `ID: ${entry.id}`,
          memoryId: entry.id,
        }));

        const selected = await vscode.window.showQuickPick(items, {
          placeHolder: 'Selecione a memória que deseja reativar',
          matchOnDescription: true,
        });

        if (!selected) {
          return;
        }

        const reactivated = await memory.reactivate(selected.memoryId);

        if (!reactivated) {
          await vscode.window.showInformationMessage(
            'A memória selecionada não pôde ser reativada. Ela pode já estar ativa, não existir mais ou possuir uma memória ativa equivalente.',
          );
          return;
        }

        await vscode.window.showInformationMessage(
          `Memória reativada: ${selected.label}`,
        );
      } catch (error) {
        await vscode.window.showWarningMessage(
          `Memória MongoDB indisponível: ${message(error)}`,
        );
      }
    }),
    vscode.commands.registerCommand('aiDevAssistant.mongodbStatus', async () => {
      const status = await connection.status();
      if (!status.connected) { await vscode.window.showWarningMessage(`MongoDB desconectado: ${status.uri}, database ${status.database}. ${status.reason ?? ''}`); return; }
      const [memoryStats, interactionCount] = await Promise.all([memory.statistics(), interactions.count()]);
      await vscode.window.showInformationMessage(`MongoDB conectado: ${status.uri}, database ${status.database}, ${memoryStats.active} memória(s) ativa(s), ${memoryStats.invalidated} invalidada(s), ${memoryStats.total} total, ${interactionCount} interação(ões).`);
    }),
    vscode.commands.registerCommand('aiDevAssistant.migrateLegacyMongoIndexes', async () => {
      const choice = await vscode.window.showWarningMessage(
        'Atualizar somente o índice legado do MongoDB? As memórias não serão apagadas; conflitos interrompem a operação antes de qualquer alteração.',
        { modal: true },
        'Atualizar índice',
      );
      if (choice !== 'Atualizar índice') return;
      try {
        const result = await connection.migrateLegacyIndexes();
        await vscode.window.showInformationMessage(
          result.status === 'NOT_REQUIRED'
            ? 'Nenhum índice legado incompatível foi encontrado.'
            : `Índice legado atualizado com segurança. ${result.preservedMemories} memória(s) ativa(s) preservada(s).`,
        );
      } catch (error) {
        const detail = error instanceof MongoLegacyIndexConflictError
          ? `${error.message} Nenhuma alteração foi feita.`
          : message(error);
        await vscode.window.showWarningMessage(`Migração do índice MongoDB não concluída: ${detail}`);
      }
    }),
    vscode.commands.registerCommand('aiDevAssistant.migrateLocalMemoryToMongoDB', async () => {
      const source = vscode.Uri.joinPath(context.globalStorageUri, 'knowledge-v1.json').fsPath;
      try {
        const result = await migrateJsonMemory(source, memory);
        if (result.status === 'NOTHING_TO_MIGRATE') {
          await vscode.window.showInformationMessage('Nenhuma memória JSON legada foi encontrada. Não há dados para migrar.');
          return;
        }
        await vscode.window.showInformationMessage(`Migração concluída: ${result.migrated}/${result.sourceEntries} memória(s). O JSON histórico foi preservado.`);
      }
      catch (error) { await vscode.window.showWarningMessage(`Migração MongoDB não concluída: ${message(error)}`); }
    }),
    vscode.commands.registerCommand('aiDevAssistant.clearInteractionHistory', async () => {
      const choice = await vscode.window.showWarningMessage('Apagar todo o histórico de interações do AI Dev Assistant?', { modal: true }, 'Apagar histórico');
      if (choice === 'Apagar histórico') {
        try { await interactions.clear(); await vscode.window.showInformationMessage('Histórico de interações apagado.'); }
        catch (error) { await vscode.window.showWarningMessage(`Histórico MongoDB indisponível: ${message(error)}`); }
      }
    }),
    vscode.commands.registerCommand('aiDevAssistant.showInteractionStatistics', async () => {
      try {
        const selectedWorkspaceKey = projectContext.currentSearchWorkspaceKey();
        if (selectedWorkspaceKey === undefined) {
          await vscode.window.showInformationMessage('Estatísticas indisponíveis: não foi possível identificar um único workspace selecionado.');
          return;
        }
        const stats = await interactions.statistics(selectedWorkspaceKey, projectContext.currentWorkspaceOrigins());
        await vscode.window.showInformationMessage(`Interações: ${stats.total} total, ${stats.localQueries} consulta(s) local(is), ${stats.localAccepted} solução(ões) aceita(s), ${stats.pending} captura(s) pendente(s), ${stats.completed} concluída(s), ${stats.unavailable} falha(s)/indisponível(is). Última: ${stats.last?.createdAt.toISOString() ?? 'nenhuma'}.`);
      } catch (error) { await vscode.window.showWarningMessage(`Interações MongoDB indisponíveis: ${message(error)}`); }
    }),
    vscode.commands.registerCommand('aiDevAssistant.enableAutomaticInteractionCapture', async () => {
  const choice = await vscode.window.showWarningMessage(
    'Automatic Interaction Capture registra hooks de usuário do Copilot para a captura do AI Dev Assistant.',
    { modal: true },
    'Habilitar',
  );

  if (choice !== 'Habilitar') return;

  try {
    await configurationCoordinator.enable();


    await vscode.window.showInformationMessage(
      'Captura automática habilitada para o AI Dev Assistant.',
    );
  } catch (error) {
    await vscode.window.showWarningMessage(
      `Não foi possível habilitar a captura automática: ${message(error)}`,
    );
  }
}),
    vscode.commands.registerCommand('aiDevAssistant.disableAutomaticInteractionCapture', async () => {
      try {
        const removed = await configurationCoordinator.disable();

        await vscode.window.showInformationMessage(removed ? 'Captura automática desabilitada. Somente artefatos do AI Dev Assistant foram removidos.' : 'Não foram encontrados artefatos de captura gerenciados pelo AI Dev Assistant.');
      } catch (error) { await vscode.window.showWarningMessage(`Não foi possível desabilitar a captura automática: ${message(error)}`); }
    }),
  );
  // Hooks are installed or removed only through the explicit commands above.
}

function formatNumber(value: number): string { return value.toLocaleString('pt-BR'); }
function message(error: unknown): string { return error instanceof Error ? error.message : 'erro desconhecido'; }

/*
import * as vscode from 'vscode';
import { homedir } from 'node:os';

import { OnnxLocalEmbeddingProvider } from './infrastructure/onnx/localEmbeddingProvider.js';
import { LocalMemoryService } from './knowledge/localMemoryService.js';
import { registerMemoryTools } from './copilot/memoryTools.js';
import { migrateJsonMemory } from './infrastructure/file/jsonMemoryMigration.js';
import { MongoConnectionManager, MongoLegacyIndexConflictError, redactUri } from './infrastructure/mongo/mongoConnectionManager.js';
import { MongoInteractionStore } from './infrastructure/mongo/mongoInteractionStore.js';
import { agentScopedHookRunnerState, installAgentScopedHookRunner, installationAt, isAgentScopedHookRunnerInstalled, removeLegacyGlobalInteractionHook, uninstallAgentScopedHookRunner } from './interactions/interactionHookInstallation.js';
import { InteractionPromotionService } from './interactions/interactionPromotionService.js';
import { MongoMemoryStore } from './infrastructure/mongo/mongoMemoryStore.js';
import { memoryDisplayTitle } from './presentation/memoryDisplay.js';
import { estimateStoredMemoryTokens } from './presentation/tokenEstimation.js';
import { VscodeProjectContextProvider } from './context/vscodeProjectContextProvider.js';
import { DEFAULT_MONGO_DATABASE, DEFAULT_MONGO_URI, normalizeMongoHookConfiguration, readMongoHookConfiguration } from './infrastructure/mongo/mongoHookConfiguration.js';
import { MongoHookConfigurationCoordinator } from './infrastructure/mongo/mongoHookConfigurationCoordinator.js';
import { ControlCenterTreeModel } from './presentation/controlCenter.js';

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

export function activate(context: vscode.ExtensionContext): void {
  const output = vscode.window.createOutputChannel('AI Dev Assistant');
  const extensionVersion = typeof context.extension.packageJSON?.version === 'string' ? context.extension.packageJSON.version : 'unknown';
  output.appendLine(`AI Dev Assistant extension active: id=${context.extension.id}, version=${extensionVersion}`);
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
  const service = new LocalMemoryService(
    memory,
    embeddings,
    projectContext,
    (diagnostic) => {
      const compatible = diagnostic.candidates.filter((candidate) => candidate.contextCompatible).length;
      const bestSimilarity = diagnostic.candidates[0]?.similarity;
      output.appendLine(`Mongo memory search: queryKind=${diagnostic.queryKind} promptLength=${diagnostic.promptLength} promptFingerprint=${diagnostic.promptFingerprint} documentsFetched=${diagnostic.candidates.length} activeCandidates=${diagnostic.candidates.length} contextCompatibleCandidates=${compatible} bestSimilarity=${bestSimilarity ?? 'none'} matchType=${diagnostic.matchType} reason=${diagnostic.reason}`);
    },
    interactions,
  );
  const promotions = new InteractionPromotionService(interactions, service, () => projectContext.currentWorkspaceKeys(), () => projectContext.currentWorkspaceOrigins());
  const configurationCoordinator = new MongoHookConfigurationCoordinator({
    readConfiguration: mongoConfiguration,
    getActiveConfiguration: () => connection.currentConfiguration(),
    isInstalled: () => isAgentScopedHookRunnerInstalled(homedir()),
    readInstalledConfiguration: () => readMongoHookConfiguration(installationAt(homedir()).mongoConfiguration),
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
    disableInstalledHook: () => uninstallAgentScopedHookRunner(homedir()),
    reportIssue: (issue) => { void vscode.window.showWarningMessage(`Captura automática não reconciliada: ${issue}`); },
  });
  registerMemoryTools(context, service, () => promotions.promotePending(), (diagnostic) => {
    output.appendLine(`Memory promotion before search failed: reason=${diagnostic.reason}${diagnostic.message === undefined ? '' : ` message=${diagnostic.message}`}`);
  }, async (request, matchType) => {
    try {
      await interactions.recordMemoryMatch(request, matchType, projectContext.currentWorkspaceKeys());
    } catch (error) {
      output.appendLine(`Interaction memory match capture failed: ${message(error)}`);
    }
  });
  context.subscriptions.push(
    output,
    vscode.window.registerTreeDataProvider('aiDevAssistant.view', new ControlCenterTreeDataProvider(new ControlCenterTreeModel())),
    vscode.commands.registerCommand('aiDevAssistant.showMemoryStatistics', async () => {
      try {
        const stats = await memory.statistics();
        await vscode.window.showInformationMessage(`Memória MongoDB: ${stats.active} ativa(s), ${stats.invalidated} invalidada(s), schema ${stats.schemaVersion}.`);
      } catch (error) { await vscode.window.showWarningMessage(`Memória MongoDB indisponível: ${message(error)}`); }
    }),
    vscode.commands.registerCommand('aiDevAssistant.showStoredMemories', async () => {
      try {
        const storedMemories = await memory.listAll();
        if (storedMemories.length === 0) {
          await vscode.window.showInformationMessage('Nenhuma memória armazenada.');
          return;
        }

        const items = storedMemories.map((entry) => {
          const usage = estimateStoredMemoryTokens(
            entry.knowledge.originalRequest,
            entry.knowledge.response,
          );
          return {
            label: memoryDisplayTitle(entry.knowledge.originalRequest),
            description: `${entry.active ? 'Ativa' : 'Inativa'} • ~${formatNumber(usage.total)} tokens`,
            detail: `Prompt ~${formatNumber(usage.request)} • Resposta ~${formatNumber(usage.response)} • Reusos ${entry.knowledge.reuseCount} • ID ${entry.knowledge.id}`,
            estimatedTokens: usage.total,
          };
        });
        const totalEstimatedTokens = items.reduce((total, item) => total + item.estimatedTokens, 0);

        await vscode.window.showQuickPick(items, {
          placeHolder: `${items.length} memória(s) • ~${formatNumber(totalEstimatedTokens)} tokens estimados armazenados. Os valores são estimativas locais, não o consumo exato do GitHub Copilot.`,
          matchOnDescription: true,
          matchOnDetail: true,
        });
      } catch (error) {
        await vscode.window.showWarningMessage(`Memória MongoDB indisponível: ${message(error)}`);
      }
    }),
    vscode.commands.registerCommand('aiDevAssistant.deactivateAllMemories', async () => {
      const choice = await vscode.window.showWarningMessage(
        'Desativar todas as memórias do AI Dev Assistant?',
        { modal: true },
        'Desativar',
      );

      if (choice !== 'Desativar') {
        return;
      }

      try {
        const modifiedCount = await memory.deactivateAll();

        if (modifiedCount === 0) {
          await vscode.window.showInformationMessage(
            'Nenhuma memória ativa encontrada.',
          );
          return;
        }

        await vscode.window.showInformationMessage(
          `${modifiedCount} memória(s) desativada(s). Nenhum dado foi apagado.`,
        );
      } catch (error) {
        await vscode.window.showWarningMessage(
          `Memória MongoDB indisponível: ${message(error)}`,
        );
      }
    }),

    vscode.commands.registerCommand('aiDevAssistant.reactivateAllInvalidatedMemories', async () => {
      const choice = await vscode.window.showWarningMessage(
        'Reativar todas as memórias invalidadas do AI Dev Assistant?',
        { modal: true },
        'Reativar',
      );

      if (choice !== 'Reativar') {
        return;
      }

      try {
        const modifiedCount = await memory.reactivateAllInvalidated();

        if (modifiedCount === 0) {
          await vscode.window.showInformationMessage(
            'Nenhuma memória invalidada pôde ser reativada. Pode já existir uma memória ativa equivalente.',
          );
          return;
        }

        await vscode.window.showInformationMessage(
          `${modifiedCount} memória(s) invalidada(s) reativada(s).`,
        );
      } catch (error) {
        await vscode.window.showWarningMessage(
          `Memória MongoDB indisponível: ${message(error)}`,
        );
      }
    }),

    vscode.commands.registerCommand('aiDevAssistant.reactivateAllMemories', async () => {
      const choice = await vscode.window.showWarningMessage(
        'Reativar todas as memórias inativas do AI Dev Assistant?',
        { modal: true },
        'Reativar',
      );

      if (choice !== 'Reativar') {
        return;
      }

      try {
        const modifiedCount = await memory.reactivateAll();

        if (modifiedCount === 0) {
          await vscode.window.showInformationMessage(
            'Nenhuma memória inativa pôde ser reativada. Pode já existir uma memória ativa equivalente.',
          );
          return;
        }

        await vscode.window.showInformationMessage(
          `${modifiedCount} memória(s) reativada(s).`,
        );
      } catch (error) {
        await vscode.window.showWarningMessage(
          `Memória MongoDB indisponível: ${message(error)}`,
        );
      }
    }),
    vscode.commands.registerCommand('aiDevAssistant.reactivateMemory', async () => {
      try {
        const inactiveMemories = await memory.listInactive();

        if (inactiveMemories.length === 0) {
          await vscode.window.showInformationMessage(
            'Nenhuma memória inativa encontrada.',
          );
          return;
        }

        const items = inactiveMemories.map((entry) => ({
          label: memoryDisplayTitle(entry.originalRequest),
          description: `ID: ${entry.id}`,
          memoryId: entry.id,
        }));

        const selected = await vscode.window.showQuickPick(items, {
          placeHolder: 'Selecione a memória que deseja reativar',
          matchOnDescription: true,
        });

        if (!selected) {
          return;
        }

        const reactivated = await memory.reactivate(selected.memoryId);

        if (!reactivated) {
          await vscode.window.showInformationMessage(
            'A memória selecionada não pôde ser reativada. Ela pode já estar ativa, não existir mais ou possuir uma memória ativa equivalente.',
          );
          return;
        }

        await vscode.window.showInformationMessage(
          `Memória reativada: ${selected.label}`,
        );
      } catch (error) {
        await vscode.window.showWarningMessage(
          `Memória MongoDB indisponível: ${message(error)}`,
        );
      }
    }),
    vscode.commands.registerCommand('aiDevAssistant.mongodbStatus', async () => {
      const status = await connection.status();
      if (!status.connected) { await vscode.window.showWarningMessage(`MongoDB desconectado: ${status.uri}, database ${status.database}. ${status.reason ?? ''}`); return; }
      const [memoryStats, interactionCount] = await Promise.all([memory.statistics(), interactions.count()]);
      await vscode.window.showInformationMessage(`MongoDB conectado: ${status.uri}, database ${status.database}, ${memoryStats.active} memória(s) ativa(s), ${memoryStats.invalidated} invalidada(s), ${memoryStats.total} total, ${interactionCount} interação(ões).`);
    }),
    vscode.commands.registerCommand('aiDevAssistant.migrateLegacyMongoIndexes', async () => {
      const choice = await vscode.window.showWarningMessage(
        'Atualizar somente o índice legado do MongoDB? As memórias não serão apagadas; conflitos interrompem a operação antes de qualquer alteração.',
        { modal: true },
        'Atualizar índice',
      );
      if (choice !== 'Atualizar índice') return;
      try {
        const result = await connection.migrateLegacyIndexes();
        await vscode.window.showInformationMessage(
          result.status === 'NOT_REQUIRED'
            ? 'Nenhum índice legado incompatível foi encontrado.'
            : `Índice legado atualizado com segurança. ${result.preservedMemories} memória(s) ativa(s) preservada(s).`,
        );
      } catch (error) {
        const detail = error instanceof MongoLegacyIndexConflictError
          ? `${error.message} Nenhuma alteração foi feita.`
          : message(error);
        await vscode.window.showWarningMessage(`Migração do índice MongoDB não concluída: ${detail}`);
      }
    }),
    vscode.commands.registerCommand('aiDevAssistant.migrateLocalMemoryToMongoDB', async () => {
      const source = vscode.Uri.joinPath(context.globalStorageUri, 'knowledge-v1.json').fsPath;
      try {
        const result = await migrateJsonMemory(source, memory);
        if (result.status === 'NOTHING_TO_MIGRATE') {
          await vscode.window.showInformationMessage('Nenhuma memória JSON legada foi encontrada. Não há dados para migrar.');
          return;
        }
        await vscode.window.showInformationMessage(`Migração concluída: ${result.migrated}/${result.sourceEntries} memória(s). O JSON histórico foi preservado.`);
      }
      catch (error) { await vscode.window.showWarningMessage(`Migração MongoDB não concluída: ${message(error)}`); }
    }),
    vscode.commands.registerCommand('aiDevAssistant.clearInteractionHistory', async () => {
      const choice = await vscode.window.showWarningMessage('Apagar todo o histórico de interações do AI Dev Assistant?', { modal: true }, 'Apagar histórico');
      if (choice === 'Apagar histórico') {
        try { await interactions.clear(); await vscode.window.showInformationMessage('Histórico de interações apagado.'); }
        catch (error) { await vscode.window.showWarningMessage(`Histórico MongoDB indisponível: ${message(error)}`); }
      }
    }),
    vscode.commands.registerCommand('aiDevAssistant.showInteractionStatistics', async () => {
      try {
        const selectedWorkspaceKey = projectContext.currentSearchWorkspaceKey();
        if (selectedWorkspaceKey === undefined) {
          await vscode.window.showInformationMessage('Estatísticas indisponíveis: não foi possível identificar um único workspace selecionado.');
          return;
        }
        const stats = await interactions.statistics(selectedWorkspaceKey, projectContext.currentWorkspaceOrigins());
        await vscode.window.showInformationMessage(`Interações: ${stats.total} total, ${stats.localQueries} consulta(s) local(is), ${stats.localAccepted} solução(ões) aceita(s), ${stats.pending} captura(s) pendente(s), ${stats.completed} concluída(s), ${stats.unavailable} falha(s)/indisponível(is). Última: ${stats.last?.createdAt.toISOString() ?? 'nenhuma'}.`);
      } catch (error) { await vscode.window.showWarningMessage(`Interações MongoDB indisponíveis: ${message(error)}`); }
    }),
    vscode.commands.registerCommand('aiDevAssistant.enableAutomaticInteractionCapture', async () => {
  const choice = await vscode.window.showWarningMessage(
    'Automatic Interaction Capture instala o launcher privado de Agent Hooks do AI Dev Assistant.',
    { modal: true },
    'Habilitar',
  );

  if (choice !== 'Habilitar') return;

  try {
    await configurationCoordinator.enable();

    await removeLegacyGlobalInteractionHook(homedir());

    await vscode.window.showInformationMessage(
      'Captura automática habilitada para o AI Dev Assistant.',
    );
  } catch (error) {
    await vscode.window.showWarningMessage(
      `Não foi possível habilitar a captura automática: ${message(error)}`,
    );
  }
}),
    vscode.commands.registerCommand('aiDevAssistant.disableAutomaticInteractionCapture', async () => {
      try {
        const removed = await configurationCoordinator.disable();
        const legacyRemoved = await removeLegacyGlobalInteractionHook(homedir());
        await vscode.window.showInformationMessage(removed || legacyRemoved ? 'Captura automática desabilitada. Somente artefatos do AI Dev Assistant foram removidos.' : 'Não foram encontrados artefatos de captura gerenciados pelo AI Dev Assistant.');
      } catch (error) { await vscode.window.showWarningMessage(`Não foi possível desabilitar a captura automática: ${message(error)}`); }
    }),
    new vscode.Disposable(() => { void connection.close(); }),
  );
  // Hooks are installed or removed only through the explicit commands above.
}

function formatNumber(value: number): string { return value.toLocaleString('pt-BR'); }
function message(error: unknown): string { return error instanceof Error ? error.message : 'erro desconhecido'; }
*/
