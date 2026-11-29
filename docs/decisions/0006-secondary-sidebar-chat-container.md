# ADR 0006 — Container nativo na barra lateral secundária

## Status

Aceito para a Etapa 5B-P3-R3.

## Decisão

O container `aiDevAssistant` contribui em `contributes.viewsContainers.secondarySidebar`,
usando a API pública do VS Code. Os IDs `aiDevAssistant.view` e
`aiDevAssistant.control` permanecem inalterados. A extensão não executa comandos
privados, não altera configurações do usuário e não tenta sobrescrever layouts já
salvos pelo Workbench.

## Motivo

A barra lateral secundária permite manter o Explorer na barra primária e colocar o
chat local junto às superfícies de Chat/Codex disponíveis no VS Code. A posição efetiva
continua sujeita ao layout salvo pelo usuário; a contribuição define o local padrão para
novas instalações ou quando o usuário restaura a localização da view.

## Consequências

O histórico do chat permanece na sessão da Webview quando a view é ocultada e reaberta.
O usuário pode mover ou restaurar a view pelos comandos nativos de layout do VS Code.
Nenhuma posição personalizada previamente salva é modificada pela extensão.
