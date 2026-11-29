# Roadmap — AI Dev Assistant

## Fontes oficiais por assunto

| Assunto | Fonte oficial |
| --- | --- |
| Escopo e contratos do produto | [Especificação do produto](product-specification.md) |
| Arquitetura implementada e limites técnicos | [Arquitetura](architecture.md) |
| Decisões arquiteturais aceitas | Arquivos `docs/decisions/0001` a `0007`, cada ADR para seu assunto |
| Estado, evidências resumidas e sequência de trabalho | Este roadmap |
| Validação manual e operação | [Operação](operations.md) |
| Aceite de distribuição | [Critérios de aceite](mvp-acceptance-criteria.md) |
| Decisões e gates ADS-003 | [Registro ADS-003](ads-003-architecture-decision-register.md) |
| Aceite experimental R8-09-A1 | [Registro de aceite experimental](architecture/r8-09-a1/ads-003-r8-09-a1-experimental-acceptance-record.md) |
| Evidência primária retida | Arquivos indispensáveis em [evidencias](evidence/); resultados e limites consolidados em [arquitetura](architecture.md) |

A arquitetura contém os resultados experimentais que continuam relevantes e seus limites. Os arquivos primários retidos sustentam os ensaios citados; não substituem especificação, ADRs aceitos ou o estado atual deste roadmap. Propostas não autorizam implementação.

## Estado atual

| Área | Estado e limite da evidência |
| --- | --- |
| Distribuição | A versão estável registrada nos quatro DOCX oficiais e mantida para rollback é 0.1.14. O manifesto do checkout e o VSIX local apontam para 0.1.15; não há aceite de release para toda a composição atual. ADS-003 CLOSED, alternativa A e parecer GUARDIAN APROVADO autorizam publicar a WebView existente no escopo desta fase. |
| Recuperação e aceite local | FULL exato e semântico, PARTIAL, NONE e aceite local têm evidência operacional. A homologação HUMAN dos cenários 07 e 08 confirma equivalência conceitual nesses casos. Isso não homologa economia de tokens. |
| Administração | A visualização integral de memória selecionada foi homologada pelo HUMAN no cenário 09. |
| Copilot e captura | A 25CR observou encaminhamento, resposta final correlacionada e repetição FULL nos casos ensaiados. A evidência cobre somente esses casos e não estabelece confiabilidade geral de entrega entre janelas/sessões. |
| Java/Maven/JUnit | O piloto HUMAN comprovou prévia, autorização, criação de dois arquivos Java, conflito sem sobrescrita e bloqueio sem evidência JUnit. Os cenários executados aprovaram 13/13 e depois 7/7 testes no Java 25; o aceite permanece restrito ao piloto e aos cenários observados. |
| Outros ecossistemas | Python, Node.js/JavaScript/TypeScript, COBOL e DBA/SQL têm recuperação/encaminhamento de alcance variável. Executor local exige adaptador, qualificação e homologação próprios. |
| HIA, especialistas e NLI | R8-09-A1 permanece uma direção experimental. A qualificação Java SE não foi emitida. Os ensaios do worker não qualificaram NLI para produção; o comparativo equivalente não demonstrou ganho líquido. R9 e NLI seguem suspensos, G1 desabilitado e ADS-D005 bloqueia integração especializada. Os resultados técnicos e limitações estão na [arquitetura](architecture.md#estado-experimental-de-arquitetura-e-governanca). |

## Publicação

Selecionar explicitamente a revisão oficial. Para a composição escolhida, conferir fonte, testes já autorizados, dependências, ativos LFS, avisos, CI, conteúdo do VSIX, instalação e ativação pelos [critérios de aceite](mvp-acceptance-criteria.md) e pelo [roteiro operacional](operations.md). O fechamento do ADS-003 não certifica um pacote futuro nem amplia as funções autorizadas.

## HIA experimental e gates futuros

Não há qualificação da arquitetura híbrida para produção. Qualquer futura avaliação depende de autorização HUMAN própria e dos gates ADS-003/ADS-006. O conjunto formal deve ter dataset, hash, critérios e resultados esperados congelados; o [manifesto do holdout protegido](experimental/nli/R8-05-B10_EXPERIMENTAL_HOLDOUT_FREEZE_MANIFEST.md) permanece reservado à avaliação autorizada. A avaliação precisa cobrir PT/EN, fora de domínio, paráfrases, negações, contradições, versões incompatíveis, dependências, ambiguidades e cobertura parcial. Deve registrar resultado, evidência e abstenção por requisito e exigir zero omissões indevidas, zero FULL inseguro, zero efeitos sem autorização e nenhum embedding/NLI no caminho exato. Os critérios e limites vigentes estão resumidos na arquitetura; o manifesto protegido preserva a proveniência do holdout.

## Evolução futura — sem autorização de início

Após estabilização e nova decisão HUMAN, pode ser avaliada uma entrada opcional de especificações SDD/DELTA fornecidas pelo usuário ou por uma ferramenta externa, sem dependência obrigatória de `ai-development-platform`. A proposta deve preservar a especificação original, requisitos, IDs, dependências, prioridades, restrições herdadas e rastreabilidade por tarefa. Uma resposta ambígua não pode ser atribuída artificialmente a subtarefas.

Esta possibilidade não aprova um roteador, dispatcher, novo chat/superfície, schema de persistência ou integração especializada. O produto continua dentro dos limites da [especificação](product-specification.md) e dos [ADRs aceitos](decisions/). Qualquer integração automática com Copilot exige API oficialmente suportada e validação de viabilidade; qualquer efeito continua sujeito a autorização própria. Tokens, créditos e latência são métricas distintas; não se declara economia sem medição comparável e dados efetivos.
