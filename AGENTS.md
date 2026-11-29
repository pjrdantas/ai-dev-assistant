# Regras de desenvolvimento

- Antes de agir, descreva o escopo. Consulte a [especificação](docs/product-specification.md), a [arquitetura](docs/architecture.md), o [roadmap](docs/roadmap.md), os [ADRs aplicáveis](docs/decisions/) e o [checkpoint](docs/chat-continuity.md).
- Inspecione o código, os testes e as integrações existentes antes de propor mudanças. Reutilize o que já funciona. Priorize código funcional e a menor mudança que cumpra a autorização.
- HUMAN decide e autoriza uma etapa por vez. ChatGPT planeja, analisa e revisa. Codex executa o que foi autorizado. Recomendações e resultados de testes não autorizam avanço automático.
- Após implementar, compile e encaminhe imediatamente para validação operacional real pelo HUMAN conforme o cenário em [Operação](docs/operations.md). Testes automatizados, quando autorizados e aplicáveis, não substituem o aceite funcional. Registre evidência, escopo e lacunas.
- Atualize documentos existentes quando requisitos, decisões, evidências necessárias ou instruções mudarem. Atualize o checkpoint após etapa homologada ou decisão HUMAN relevante. Vincule a fonte canônica em vez de criar documentos redundantes.
- Raiz exclusiva do Codex: C:\Projeto\git\ai-dev-assistant. Repita a restrição em cada tarefa delegada ao Codex. Não crie, modifique ou exclua artefatos fora da raiz, inclusive caches, temporários e subprocessos. Interrompa se uma ferramenta exigir escrita externa. Limpe temporários próprios ao concluir e preserve evidências e alterações preexistentes. Confirme o destino real antes de excluir e não siga junctions ou symlinks.
- Downloads, instalações, Git write, empacotamento, alteração de registros históricos ou reinicialização de MongoDB exigem autorização específica. Não registre credenciais, tokens ou segredos em código, documentos, logs ou memória.

## Contratos obrigatórios

- Um único VSIX, com o Custom Agent nativo do GitHub Copilot, MongoDB local e memória técnica local. GitHub Copilot é a única IA generativa. Preserve o seletor e as ferramentas nativas e não fixe modelo ou restrinja o agente às ferramentas de memória.
- Preserve a WebView existente, autorizada pelo [ADS-003](docs/ADS-003_PRESENTATION_ARCHITECTURE_GATE.md) e pelo [ADR 0005](docs/decisions/0005-local-chat-webview.md). Outra superfície, migração, ampliação ou substituição exige decisão HUMAN e ADR.
- A memória é consultada antes de produzir uma nova solução técnica no ciclo do produto. Busca exata antes de embeddings, com inicialização e sessão ONNX compartilhadas. As tools de memória são locais e complementares. Use o workspace escolhido pelo HUMAN e preserve o isolamento lógico. Não crie isolamento operacional artificial.
- Preserve Workspace Trust, autorização para cada efeito, procedência, proteção contra sobrescrita e separação entre recuperar conhecimento e autorizar ações. Valem os [limites do produto](docs/product-specification.md).
- Não acrescente backend, Java ou Spring como infraestrutura, REST, Lucene, Docker, MongoDB Atlas, outro daemon ou provedor de IA. R9 e NLI seguem suspensos, especialistas G1 desabilitados e ADS-D005 bloqueia a integração especializada em produção.
