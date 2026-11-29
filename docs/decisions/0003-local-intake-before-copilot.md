# ADR 0003 — Consulta local antes do Copilot

## Decisão vigente

Preservar a consulta local antes do encaminhamento. A WebView existente usa LocalMemoryService e é a entrada de consulta/autorização desde a 25AW. FULL pode ser aceito localmente. PARTIAL e NONE conservam os itens residuais e permitem encaminhamento explícito, conforme o [ADR 0004](0004-copilot-cli-forwarding.md) e o [ADR 0005](0005-local-chat-webview.md).

A entrada original por Quick Input e a cópia manual para o clipboard são alternativas históricas substituídas. Consulta local não implica edição, execução, economia medida de tokens ou a orquestração futura SDD/DELTA.
