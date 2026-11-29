# ADR 0004 — Encaminhamento explícito pela CLI do VS Code

## Decisão vigente

Após ação explícita na WebView, o forwarder recebe o pedido e resultado local já preparado. Usa code chat --reuse-window --mode "AI Dev Assistant" com o prompt integral como argumento posicional, cwd do workspace e shell false. Em Windows resolve Code.exe e cli.js pelo layout do wrapper instalado, com ELECTRON_RUN_AS_NODE=1 e sem VSCODE_DEV. Preserva Unicode e rejeita NUL e comprimento superior ao limite efetivo do CreateProcess, sem truncamento ou arquivo intermediário.

O adapter admite executor injetado em testes, serializa encaminhamentos e retorna falhas explícitas de launcher, processo, cancelamento e agente indisponível. STARTED, depois da saída zero, comprova apenas a CLI. Direcionamento efetivo, seleção do agente, execução e conclusão exigem evidência própria. A captura correlacionada não depende da seleção direta do agente oculto.

O pedido, a autorização e as restrições continuam distintos. PARTIAL pode enviar somente o complemento comprovado. NONE e PARTIAL sem partição segura conservam o pedido integral. FULL pode ser aceito localmente. O forwarder não seleciona modelo, faz nova busca ou contorna permissões do Copilot.

## Histórico da decisão

A variante inicial usava instrução fixa e anexo stdin. A validação operacional mostrou que o Copilot recebia a instrução sem conteúdo. A 25AX adotou o argumento posicional. A 25AZ corrigiu a invocação Windows, que antes omitia cli.js. Ver [Arquitetura](../architecture.md#encaminhamento-e-captura).
