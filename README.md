# AI Dev Assistant

Extensão para VS Code que consulta uma memória técnica local antes de solicitar uma nova solução ao GitHub Copilot. O objetivo é reaproveitar conhecimento verificado e conservar o contexto técnico do workspace.

1. Abra **AI Dev Assistant > Chat** e envie a solicitação.
2. A extensão consulta a memória. **FULL** indica solução compatível, **PARTIAL** indica conhecimento que exige complemento ou adaptação, e **NONE** indica ausência de reutilização segura.
3. Aceite a resposta local ou autorize o encaminhamento ao Copilot quando necessário. O seletor de modelos, o chat nativo e as ferramentas de pesquisa, edição e execução permanecem no Copilot.

Use VS Code compatível com o manifesto, GitHub Copilot e MongoDB local. A configuração, a administração de memória, a captura opcional e a validação estão em [Operação](docs/operations.md).

## Desenvolvimento

[Especificação](docs/product-specification.md) · [Arquitetura e mapa de código](docs/architecture.md) · [Roadmap](docs/roadmap.md) · [Critérios de aceite](docs/mvp-acceptance-criteria.md) · [Continuidade](docs/chat-continuity.md) · [Regras](AGENTS.md)

Os quatro DOCX oficiais em [docs](docs/) descrevem a v0.1.14. Para o desenvolvimento atual, prevalecem as decisões HUMAN posteriores registradas nos documentos canônicos.

Criado por **Paulo Dantas**. Consulte a [licença](LICENSE) e os [avisos de terceiros](vscode-extension/THIRD_PARTY_NOTICES.md).
