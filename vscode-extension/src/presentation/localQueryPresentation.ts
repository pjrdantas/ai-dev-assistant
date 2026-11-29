import * as vscode from 'vscode';

import { LocalQuery } from '../intake/localQuery.js';
import type { MemorySearchResult } from '../knowledge/localMemoryService.js';
import { CopilotForwarder, prepareCopilotPrompt } from '../copilot/copilotForwarder.js';

export const LOCAL_QUERY_COMMAND = 'aiDevAssistant.queryLocalMemory';

export class VscodeLocalQueryPresenter {
  public constructor(private readonly copilot?: CopilotForwarder) {}

  public async present(result: MemorySearchResult, request: string): Promise<'DONE' | 'EXECUTE_WITH_COPILOT' | 'COPY_FOR_COPILOT'> {
    if (result.memoryUnavailable) {
      await vscode.window.showWarningMessage('A memória local está indisponível. Nenhuma solução foi produzida pelo AI Dev Assistant.');
      return 'DONE';
    }
    if (result.matchType === 'FULL') {
      const choice = await vscode.window.showInformationMessage(
        `Solução local reutilizável${result.similarity === 1 ? ' (correspondência exata)' : ''}:\n\n${result.reusableSolution ?? ''}\n\nEsta resposta fornece instruções; não executou alterações no workspace.`,
        { modal: true }, 'Atende', 'Executar com Copilot',
      );
      return choice === 'Executar com Copilot' ? this.forward(result, request) : 'DONE';
    }
    if (result.matchType === 'PARTIAL') {
      const choice = await vscode.window.showInformationMessage(
        `Conhecimento parcialmente reaproveitável${result.contextCompatible ? '' : ' (contexto de projeto incompatível)'}:\n\n${result.reusableSolution ?? ''}\n\nAviso: o conhecimento recuperado não foi validado como solução completa. O código apresentado pode ser incompatível com os requisitos atuais e não está pronto para uso. A solução não foi aplicada ao workspace.`,
        { modal: true }, 'Executar com Copilot',
      );
      return choice === 'Executar com Copilot' ? this.forward(result, request) : 'DONE';
    }
    const choice = await vscode.window.showInformationMessage(
      'Nenhuma solução local suficiente foi encontrada. O AI Dev Assistant não chamou o Copilot automaticamente.',
      'Executar com Copilot',
    );
    return choice === 'Executar com Copilot' ? this.forward(result, request) : 'DONE';
  }

  public async presentError(error: unknown): Promise<void> {
    await vscode.window.showWarningMessage(`Não foi possível consultar a memória local: ${message(error)}`);
  }

  private async forward(result: MemorySearchResult, request: string): Promise<'EXECUTE_WITH_COPILOT' | 'COPY_FOR_COPILOT'> {
    if (!this.copilot) {
      await vscode.env.clipboard.writeText(request);
      await vscode.window.showInformationMessage('O encaminhamento não está disponível. O prompt foi copiado para o Chat nativo do Copilot.');
      return 'COPY_FOR_COPILOT';
    }
    const outcome = await this.copilot.forward(prepareCopilotPrompt(request, result.matchType, result.reusableSolution, result.contextCompatible));
    if (outcome.status === 'STARTED') {
      await vscode.window.showInformationMessage('Sessão do Copilot iniciada. Isso confirma somente o encaminhamento; a conclusão da tarefa depende da homologação no Chat.');
      return 'EXECUTE_WITH_COPILOT';
    }
    const detail = outcome.reason === 'LAUNCHER_UNAVAILABLE' ? 'launcher code não encontrado' : outcome.reason === 'AGENT_UNAVAILABLE' ? 'o agente AI Dev Assistant não foi aceito' : outcome.reason === 'WORKSPACE_UNAVAILABLE' ? 'workspace não identificado' : outcome.reason === 'DUPLICATE' ? 'já existe um encaminhamento em andamento' : outcome.reason === 'CANCELLED' ? 'operação cancelada' : 'falha na execução';
    await vscode.window.showWarningMessage(`Não foi possível encaminhar ao Copilot: ${detail}. O prompt não foi enviado a outro provedor.`);
    return 'EXECUTE_WITH_COPILOT';
  }
}

export function registerLocalQueryCommand(
  context: vscode.ExtensionContext,
  memory: { search(request: string, queryKind?: 'ORIGINAL' | 'SEMANTIC'): Promise<MemorySearchResult> },
  copilot?: CopilotForwarder,
): void {
  context.subscriptions.push(vscode.commands.registerCommand(LOCAL_QUERY_COMMAND, async () => {
    const request = await vscode.window.showInputBox({
      prompt: 'Pergunta técnica para consultar somente a memória local',
      placeHolder: 'Descreva a solicitação técnica',
      ignoreFocusOut: true,
    });
    if (request !== undefined) await new LocalQuery(memory, new VscodeLocalQueryPresenter(copilot)).run(request);
  }));
}

function message(error: unknown): string { return error instanceof Error ? error.message : 'erro desconhecido'; }
