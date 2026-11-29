# ADR 0001 — VSIX nativo e Custom Agent do GitHub Copilot

## Decisão vigente

Distribuir um único VSIX que contribui Custom Agent via contributes.chatAgents. O manifesto do agente não fixa model e não restringe tools. Pesquisa, leitura de arquivos fechados, edição multiarquivo, terminal, build e testes continuam sob as permissões do VS Code e do Copilot. O GitHub Copilot é a única IA generativa.

Desde a 25AW, o agente possui user-invocable: false e disable-model-invocation: false. A entrada é a WebView local existente, dentro dos limites do [ADR 0005](0005-local-chat-webview.md). A TreeView administrativa aiDevAssistant.control permanece na Activity Bar. O antigo atalho para abrir diretamente o Copilot e a escolha manual do agente descrevem versões anteriores. O [ADR 0006](0006-secondary-sidebar-chat-container.md) define a posição padrão da view local.

searchMemory e saveMemory são registradas com vscode.lm.registerTool e os IDs ai-dev-assistant_searchMemory e ai-dev-assistant_saveMemory. A memória é consultada antes de nova solução técnica e complementa a investigação nativa. O [ADR 0002](0002-local-mongodb-memory-store.md) substitui a decisão histórica de arquivo privado pelo store MongoDB local. O encaminhamento usa o [ADR 0004](0004-copilot-cli-forwarding.md). A instalação opcional de hooks é descrita em [Operação](../operations.md).
