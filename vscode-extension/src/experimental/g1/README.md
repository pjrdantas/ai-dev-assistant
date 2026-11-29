# AI DEV ASSISTANT G1 — Incremento de código (sem alterações no computador Windows)

- Código aditivo: `vscode-extension/src/experimental/g1/` (5 fontes) e `vscode-extension/test/g1-specialist-registry.test.ts`.
- Sete domínios: Java, Angular, Mainframe, PO, PM, UX e QA. 42 capacidades declarativas.
- Qualificação, habilitação, disponibilidade e versões são dimensões independentes.
- Catálogo não autoriza a execução e não afirma cobertura sem evidências.
- API pura `buildG1Registry`, `routeG1`, `evaluateG1Decision` integra o roteamento G1 ao núcleo híbrido já existente (`decision-core`).
- Nenhum import VS Code, rede, ONNX, MongoDB, WebView ou subprocessos. Sem novos pacotes.
- Escopo: **implementação parcial G1**, não Release G1, não autorização para ativar especialistas em produção.
- Integração local ainda exige reconciliar com as alterações reais do branch `feature/token-economy-optimization`, indisponível no ambiente deste pacote.
- Dependência de fontes preexistentes: `vscode-extension/src/experimental/decision-core` (não incluídos no ZIP para evitar sobrescritas).
- Validação no ambiente isolado do ARCHITECT: TypeScript strict emit PASS e 15/15 testes PASS.
- Sem comandos Git ou alterações no disco do usuário; para aplicar, copiar apenas os arquivos novos após conferir ausência de colisões no branch local.
- Pendências para fechamento G1: implementação efetiva das regras por especialista; intake qualificado; conectores ao VS Code/Copilot e memória; validação integrada e VSIX. C01/C03/C04 permanecem abertos.
