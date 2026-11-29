# AI Dev Assistant

Extensão para Visual Studio Code que reutiliza conhecimento técnico de uma memória local antes de recorrer ao GitHub Copilot.

Abra **AI Dev Assistant > Chat** e envie a solicitação. A extensão tenta primeiro uma correspondência exata e pode recorrer à busca semântica local. **FULL** indica uma solução compatível, **PARTIAL** indica conhecimento que precisa de complemento ou adaptação e **NONE** indica que não há reutilização segura. O encaminhamento ao Copilot é explícito.

O Custom Agent é uma integração interna. A escolha do modelo e as ferramentas de workspace continuam no GitHub Copilot. Os controles de memória e a captura opcional ficam na extensão.

## Requisitos

- Visual Studio Code 1.137 ou compatível com o manifesto e GitHub Copilot disponível.
- MongoDB local em execução. Padrão: mongodb://127.0.0.1:27017, database ai_dev_assistant_v2. Use as configurações aiDevAssistant.mongodb.uri e aiDevAssistant.mongodb.database para alterar esses valores.

Criado por **Paulo Dantas**. Consulte a [licença](LICENSE), os [avisos de terceiros](THIRD_PARTY_NOTICES.md) e o [repositório do projeto](https://github.com/pjrdantas/ai-dev-assistant).
