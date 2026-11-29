# Arquitetura — AI Dev Assistant

## Fluxo produtivo e mapa do código

Fluxo: WebView local → Extension Host → consulta de memória → resultado local ou encaminhamento explícito → Chat nativo do Copilot. Captura autorizada: hooks de usuário → runner → MongoDB → recuperação no workspace correspondente. Ações locais seguem prévia ou confirmação própria. Os limites de produto estão na [especificação](product-specification.md), e os cenários comprovados estão no [roadmap](roadmap.md).

| Área em vscode-extension/src | Responsabilidade e testes de referência |
| --- | --- |
| extension.ts e bootstrap/extensionBootstrap.ts | Ativação, composição de serviços, ciclo de vida, registro de views, tools, comandos e hooks. agentManifest, controlCenter. |
| presentation/ | aiDevAssistantChat, chatSession, localQueryPresentation, central administrativa, consentimento, apresentação de memória e estimativa de tokens. chatSession, localQuery, storedMemoryCommand, controlCenter. |
| intake/ e context/ | Pedido literal, requisitos e intenção. Detecção de contexto por manifests permitidos e adaptador de workspace VS Code. projectContextDetection, chatSession. |
| knowledge/ | LocalMemoryService é a fachada search/save. MemoryResolver concentra busca, seleção de candidatos por evidência e diagnóstico. MemoryWriter valida, deduplica e persiste. MemoryRepository é a porta, incluindo busca, aliases, reuso, substituição e manutenção. technicalEquivalence e semanticScopeEquivalence verificam equivalência e intenção. localMemoryService, lot2, technicalEquivalence, workspaceIsolation. |
| copilot/ | memoryTools, toolReferenceUtils, copilotForwarder e registro G1. A CLI é uma fronteira injetável, com controle de autorização, concorrência e diagnóstico. copilotForwarder, agentManifest. |
| interactions/ | interactionCapture, interactionHookRunner, interactionHookInstallation, transcriptResponseExtractor e interactionPromotionService. Separar extração, persistência, elegibilidade e promoção. interactionCapture, interactionHookInstallation, transcriptResponseExtractor e regressões de integridade. |
| infrastructure/mongo/ | MongoConnectionManager lazy, repositórios de memória e interação, índices, snapshot de configuração dos hooks com ACL, reconciliação/rollback e validação de URI de ensaio. mongoConnectionManager, mongoHookConfiguration, mongoHookConfigurationCoordinator e integrações E3. |
| infrastructure/file/ e infrastructure/onnx/ | Migração JSON idempotente e store legado com lock. Embeddings MiniLM multilíngue de 384 dimensões, verificação de assets, tokenizer, pooling e sessão ONNX/WASM lazy compartilhada. fileLocalMemoryStore, jsonMemoryMigration, localEmbeddingProvider. |
| implementation/ | Planner, perfil Clamp, executor de arquivos e executor Maven. Validação de artefatos recuperados, plano e autorização são independentes da classificação de memória. clampProfile, localImplementationPlanner, localImplementationExecutor, mavenTestExecutor. |
| security/ e shared/ | Sanitização de prefixos ambientais, detecção de conteúdo sensível, leitura UTF-8 limitada e construção de resultados textuais de tools. sensitiveContent, textToolResult. |
| experimental/ | G1, Decision Core, especialistas, avaliadores e adapter/worker NLI. O registro da tool G1 não habilita especialistas nem NLI. O desenho SDD/DELTA permanece proposta. |

A mídia, o agente e as versões suportadas são definidos no [manifesto](../vscode-extension/package.json). O build inclui src e test em out/src e out/test. O VSIX leva o JavaScript de execução e o runner de hooks, agente, assets, modelo/tokenizer de embeddings, runtime e licenças. A raiz de empacotamento é vscode-extension. Dependências de desenvolvimento, testes, mapas, NLI externo, staging, bancos e perfis ficam fora. Consulte [Avisos de terceiros](../vscode-extension/THIRD_PARTY_NOTICES.md).

O domínio mantém contratos TypeScript livres de VS Code, MongoDB, ONNX e spawn sempre que a operação puder ser expressa por portas. Infraestrutura implementa essas portas. A apresentação renderiza e encaminha comandos ao Extension Host: não consulta collections, decide thresholds nem carrega ONNX. Runner e CLI são fronteiras de processo, com validação de entrada e falhas explícitas.

## Memória, persistência e compatibilidade

O [ADR 0002](decisions/0002-local-mongodb-memory-store.md) registra o store ativo. memories e interactions têm responsabilidades distintas. Hash normalizado e aliases exactPrompts apoiam busca exata, deduplicação e reuso. O texto literal e a procedência permanecem disponíveis. O cliente Mongo é lazy e reutilizado no Extension Host. Os índices e controles de concorrência preservam workspace e atualização de estado. Erro Mongo não aciona fallback JSON. A migração preserva o arquivo de origem. Os detalhes operacionais do legado estão em [Operação](operations.md).

Antes de carregar ONNX, verificar candidato exato elegível. Após miss, a busca semântica filtra procedência, workspace e contexto técnico, usa similaridade e verifica equivalência e escopo. O limiar existente de seleção é 0,70. A falta de embedding em interações concluídas motivou indexação incremental, limitada e condicional por interactionId e workspaceKey após miss exato. Reusar vetores existentes e consultar novamente candidatos após o lote. O mecanismo não promove automaticamente. Contexto armazenado incompatível pode invalidar até um texto idêntico. Versão pedida e versão detectada são informações diferentes.

A equivalência semântica conservadora evita FULL para requisitos adicionais não comprovados. Paráfrases só recebem FULL quando a equivalência integral é comprovável. Restrições operacionais permanecem no pedido e não substituem requisitos técnicos. Quando nenhuma partição segura estiver disponível, PARTIAL mantém a solicitação integral no encaminhamento.

## Encaminhamento e captura

O [ADR 0004](decisions/0004-copilot-cli-forwarding.md) fixa a autorização e o transporte. A CLI recebe o prompt integral em um argumento posicional, sem shell e sem anexo stdin. O stdin falhou na prática porque o Copilot recebeu a referência sem o pedido. Em Windows o layout do wrapper oficial fornece Code.exe e cli.js, com ELECTRON_RUN_AS_NODE=1 e VSCODE_DEV removido. A validação do limite de 32.767 unidades UTF-16 inclui a linha efetiva, rejeita NUL ou excesso e evita truncamento. Exit code não zero produz falha na WebView. Exit code zero confirma a CLI, sem provar seleção do agente, execução ou conclusão do Copilot. A correlação da captura independe da seleção do agente oculto.

Registrar PENDING antes do transporte quando houver captura solicitada. Após sucesso, aguardar o hook sem antecipar RESPONSE_UNAVAILABLE. O Submit vincula sessionId real por marcador válido, interação pendente e workspace coincidente, com atualização atômica. Novo prompt na mesma sessão desarma vínculo anterior incompatível. Stop só lê transcript para vínculo unívoco, revalida integridade e grava COMPLETED apenas com resposta válida. Snapshots da UI não sobrescrevem sessão real, registros terminais ou resposta capturada. Ignorar chats sem correlação sem persistir seu conteúdo ou ler transcript. Distinguir consulta local, aceite, captura pendente, concluída e falha nas estatísticas.

O extrator aceita somente assistant.message com phase final_answer no segmento ligado ao pedido até a mensagem seguinte do usuário. Turnos internos de ferramentas podem ter IDs diferentes. Eventos model.*, classificações internas e ambiguidades não fornecem prova. Ausência inequívoca de resposta gera FINAL_RESPONSE_NOT_FOUND. A procedência COPILOT_FINAL_ANSWER_V1 vincula sessão, interação e eventos da resposta. Respostas novas sem procedência válida não entram na promoção ou recuperação correspondente. Composição PARTIAL conserva a origem da parte recuperada e do complemento para recuperar a solução completa.

O registro opt-in de usuário e a atualização pelo HUMAN estão em [Operação](operations.md). Submit tem 15 s e Stop 5 s. O launcher PowerShell corrigido inicializa cronômetro e identificador da invocação, lê stdin UTF-8 e instrumenta sem prompt ou credenciais. O timeout anterior de 5 s no Submit e o ParserError do launcher foram causas distintas.

## Implementação local e segurança

O [ADR 0007](decisions/0007-local-implementation-application.md) delimita o executor. O piloto Clamp prova requisitos com o perfil versionado CLAMP_JAVA_MAVEN_V1. O modelo deve corresponder ao pedido original e aos artefatos Java/JUnit recuperados, incluindo a assinatura, a semântica e as provas nos testes. Diferenças aceitas de formatação e nomes dos testes não substituem a validação técnica. O gerador não deve trocar o código recuperado por código fixo. Requisitos adicionais, divergentes ou indeterminados mantêm o plano bloqueado.

O fingerprint associa pedido, workspace, candidato aceito, evidência, perfil, modelo e conteúdo da prévia. O Extension Host conserva a prévia apresentada, revalida após consentimento e novamente antes de efetivar o WorkspaceEdit. Rejeitar mudanças, escapes de caminho, junctions/symlinks, conflitos e alvos já existentes. A preparação de código com Copilot pede arquivos completos e nenhuma alteração ou comando durante a obtenção. Permissões de ferramentas nativas continuam sob controle do VS Code e do usuário. Executar testes locais é outra ação, com autorização própria. O executor confere Trust, workspace Java/Maven único, resumo de testes efetivamente executados e provider JUnit. Em caso inconclusivo, bloqueia mesmo com saída zero.

A WebView aplica CSP com nonce, sem recursos remotos, escape e limites. O Extension Host valida tipo, estado, workspace, correlação e tamanho. Sessão visual é volátil, com isolamento lógico. Os efeitos no workspace respeitam Trust e confirmação. O perfil operacional artificial dos ensaios foi abandonado na 25AV. O F5 convencional usa o workspace escolhido pelo HUMAN.

## Contrato da arquitetura híbrida — 25BT

Contrato formalizado na 25BT e implementado no fluxo experimental pela 25BU. A direção
experimental do [ADR 0008 e da decisão ADS-003](ads-003-architecture-decision-register.md)
fundamenta a divisão de responsabilidades. O ADR 0008 permanece PROPOSED.

| Componente | Entrada, saída e responsabilidade |
| --- | --- |
| Intake | Recebe o pedido original e o contexto autorizado. Emite requisitos com ID estável, referência ao trecho original, objetivo, prioridade, polaridade, condições, dependências, restrições e versões declaradas. Preserva trechos sem interpretação comprovada como residuais indeterminados. |
| Recuperação | Consulta primeiro a busca exata no workspace autorizado. Após miss exato, pode carregar o ONNX de recuperação sob demanda e retornar candidatos com referência, origem, escopo, versão quando disponível e similaridade. A similaridade serve à seleção de candidatos. Um hit exato continua sujeito aos controles aplicáveis de escopo e procedência. |
| NLI | Em avaliação autorizada, recebe pares delimitados de evidência e requisito e devolve sinal direcional de entailment, neutralidade, contradição ou indisponibilidade, com referência ao par, versão do modelo e política de avaliação. O sinal auxilia a triagem e a revisão. O G1 decide cobertura e reutilização, e a autorização continua humana. |
| Especialistas | Recebem requisito interpretado, versão, escopo e candidatos. Produzem fatos técnicos verificáveis e vinculados ao requisito, com limites da inspeção. Ausência só conta como pendência comprovada quando a inspeção é suficiente para demonstrá-la. Código estruturalmente válido e comportamento observado em execução exigem provas apropriadas a cada afirmação. |
| G1 Decision Core | Recebe requisitos, rotas e evidências. Valida proveniência, compatibilidade, dependências, restrições e segurança, decide a reutilização e produz a classificação pública e o rastro por requisito. A autorização de comandos é verificada separadamente para a ação e seu escopo. |

### Prova, elegibilidade e estado efetivo

Cada requisito expõe três dimensões. **Cobertura observada** é S (satisfeito pela
prova), M (lacuna comprovada), C (contradição comprovada) ou U (evidência
insuficiente). **Elegibilidade** informa se a reutilização é permitida, bloqueada
ou indeterminada, acompanhada dos motivos de rota, qualificação, habilitação,
disponibilidade, compatibilidade, restrição, dependência e segurança. **Estado
efetivo** é SATISFIED quando há S elegível com dependências fechadas, PENDING
quando há lacuna comprovada dentro de uma interpretação segura, e UNDETERMINED
quando a prova ou a interpretação é insuficiente ou existe bloqueio que impede
concluir o atendimento. Uma contradição mantém seu motivo e o requisito residual.

A prova referencia requisito, fonte recuperada ou artefato observado, workspace,
versões aplicáveis, validador e, quando aplicável, hash do insumo, momento e
validade da observação. Build e testes incluem os resultados observados e os
insumos efetivamente verificados. Evidência incompatível, vencida ou sem vínculo
verificável fica inadmissível. Versão declarada no pedido e versão verificada
do ambiente são registradas separadamente. Compatibilidade exige uma política
verificável do domínio. Condições desconhecidas, dependências ausentes ou
cíclicas e restrições conflitantes impedem reutilização dos itens afetados.
A verificação de dependências é transitiva. Restrições propagam-se ao trabalho
dependente e continuam no pedido encaminhado.

Cada trecho relevante do pedido mantém vínculo com um requisito, uma restrição
ou um trecho indeterminado. O rastro identifica o conjunto reutilizado e o
residual com referências e motivos. No caso MIX-01, CHILD tem cobertura
observada S, elegibilidade bloqueada por DEPENDENCY_UNRESOLVED e estado efetivo
UNDETERMINED. DEP, CHILD e LIMIT ficam residuais. SAFE pode ser reutilizado
independentemente, mantendo PARTIAL. A avaliação futura verifica as três
dimensões. Não foi emitida qualificação formal de Java SE; a capacidade permanece desabilitada.

### Classificação e conservação do pedido

- **FULL** requer atendimento comprovado e elegível de todo o escopo aplicável
  para reutilização, com restrições respeitadas e sem trabalho residual aplicável.
- **PARTIAL** requer um subconjunto reutilizável, comprovado e independente dos
  bloqueios residuais, com requisitos restantes identificados. O encaminhamento
  restrito ao complemento exige delimitação segura do trabalho pendente. Quando
  faltar essa delimitação, o encaminhamento conserva o pedido integral.
- **NONE** aplica-se quando nenhum subconjunto é seguro ou a incerteza,
  incompatibilidade ou contradição torna a reutilização insegura. Preserva-se o
  pedido integral. Erro, indisponibilidade ou limite excedido jamais comprova
  satisfação ou ausência. Uma decisão possível com prova independente continua
  sujeita aos mesmos critérios.

Em qualquer classificação, omitir trabalho exige cobertura e elegibilidade
comprovadas. A entrega composta preserva a procedência da parte recuperada e
da complementação capturada, conforme o fluxo registrado na 25BL.

### Orçamentos operacionais e medição

O caminho exato tem orçamento de zero chamadas de embedding e NLI. Na avaliação
híbrida proposta, só entram pares de candidatos já filtrados por escopo, com
concorrência NLI inicial de uma inferência por worker. Antes de cada ensaio,
congelar em configuração revisada pelo HUMAN os máximos de candidatos, pares,
tokens por par, fila, timeout de fila, carga e inferência, latência p95 e pico
de RSS incremental do host e do worker. Registrar hardware, versões e carga de
referência. Encerrar o trabalho auxiliar ao atingir o orçamento e manter
indeterminados os itens sem prova. Limites de texto que prejudiquem a
interpretação obrigam abstenção no item. Os valores de latência e memória para
produção serão aprovados a partir do perfil medido, antes da avaliação final.

Medir inicialização fria, execução quente, p50/p95/máximo, CPU, pico de RSS,
tamanho de fila, descartes e taxas de timeout. Para tokens, comparar a mesma
solicitação e configuração de modelo em fluxos equivalentes, com e sem
reutilização, considerando chamadas externas, input, output e cache quando
observáveis. A diferença de uso efetivamente registrado é a economia medida.
Contagens locais são estimativas, e campos sem telemetria ficam indisponíveis.
Registrar denominadores, qualidade da resposta e custo local junto ao resultado.

### Conservação do pedido no Intake — 25BU

O Intake da WebView conserva o texto de cada item e seu intervalo original
em unidades UTF-16, com fim exclusivo. Registra objetivo textual, polaridade,
versões Java declaradas e vínculos explícitos com itens numerados. Condições
não comprovadas, referências ambíguas e blocos opacos permanecem
indeterminados. O piloto Java SE consome o objetivo e a versão estruturados
e continua exigindo versão verificada, proveniência e fatos do compilador.

O Decision Core expõe cobertura observada, elegibilidade e estado efetivo.
A projeção da WebView usa o estado efetivo para a estratégia PARTIAL.
Cobertura observada S com dependência aberta permanece residual, como em
MIX-01. A interface e o registro produtivo permanecem como antes. O piloto
ainda usa vocabulário controlado e a integração com provas Java foi exercitada
em teste com registro local de qualificação para fixture.

## Estado experimental de arquitetura e governança

A arquitetura produtiva e seus contratos são os descritos neste documento, na
[especificação do produto](product-specification.md) e nos [ADRs aceitos](decisions/).
R8-09-A1 foi aceita apenas como direção experimental; não certifica a arquitetura
nem autoriza implementação. O [registro ADS-003](ads-003-architecture-decision-register.md)
concentra as decisões HUMAN e o encerramento do gate de apresentação. O
[registro de aceite experimental](architecture/r8-09-a1/ads-003-r8-09-a1-experimental-acceptance-record.md)
mantém o escopo específico da aceitação R8-09-A1.

A evidência offline de cobertura mostrou limite de generalização: no corpus de
desenvolvimento, o POC lexical marcou FULL em 7/24 casos frente a 22/24 do baseline
exato; isso não demonstra que os 15 casos sejam falsos positivos de produção. Na
correção, os 23 casos internos foram classificados como 7 FULL, 15 PARTIAL e 1
NONE. No benchmark independente de 50 pares (25 PT, 25 EN), o POC teve precisão FULL
de 40%, taxa de falsos FULL de 60%, precisão PARTIAL de 73,81%, recall PARTIAL de
86,11%, acurácia por requisito de 34,38% e recall de contradição de 34,78%.
Esses resultados não qualificam entendimento semântico para produção. Java SE
também não recebeu qualificação formal.

A política híbrida experimental preserva estes limites: contrato determinístico
contradito ou requisito obrigatório desconhecido impede FULL; `UNAVAILABLE` conserva
exatamente o fallback determinístico; `NEUTRAL` não conta como cobertura; e
`ENTAILMENT` só pode apoiar um FULL que já seja sustentado pelo fallback e pelos
contratos técnicos verificados. NLI nunca autoriza Copilot, Maven, escrita de arquivo
ou outro efeito externo.

Os ensaios do worker ADS-014 não habilitam NLI em produção. Um dispose observado
aguardou ACK correlacionado com `resourcesReleased=true` e saída natural; outro gate
encerrou o worker por SIGTERM; um gate posterior passou operacionalmente no ambiente
ensaiado, mas manteve 24/28 concordâncias semânticas e não constituiu qualificação.
O lote inconclusivo não pode ser tratado como aprovação, e a comparação com orçamento
equivalente e NLI simulado não demonstrou ganho líquido. O dispose normal usa ACK e
saída natural, com término forçado como contingência; o cancelamento durante
`session.run`, verificação global de processos órfãos, diferença ambiental worker/cwd,
licença de redistribuição, desempenho e consumo de memória representativos continuam
sem comprovação suficiente.

As oito evidências primárias retidas, com seus hashes SHA-256, são:

| Evidência | SHA-256 |
| --- | --- |
| [25CA journal](evidence/25ccc0e1-f375-43cd-8f26-ea8a38817fd8-journal.ndjson) | `FC8429F9D47EB2A43D3C8A74A42A2E158F35C94F43F0E27418E16749E8D0FE92` |
| [25CC report](evidence/178f7e19-6ca1-4ab4-8434-54ab2c63dfe0-report.json) | `16C49BA0A6093B71882E2D7EB40890121BCAEFA07961F753F2BAF15B096BB4BD` |
| [25CC journal](evidence/178f7e19-6ca1-4ab4-8434-54ab2c63dfe0-journal.ndjson) | `BA47BCFBB1B7BD748331FF8A8597F7305D412681BDDEA61892422581BCE932A2` |
| [25CC telemetry](evidence/178f7e19-6ca1-4ab4-8434-54ab2c63dfe0-telemetry.ndjson) | `77263E2F3222AC81CEAD2808361967C1EC130784AF32044409DBF89C18A1B9FD` |
| [25CD dispose](evidence/25cd-dispose.ndjson) | `6330C24E68C31F7F6D03048F83797450AD3D5CD98D97862C0C7EB6972A1DC0C6` |
| [25CE journal](evidence/52852ef3-f85b-40a0-8722-eb7bd0b2e3c5-journal.ndjson) | `D375785D4250D0EEC412A7ABC6BA6AE99291F31A0E64A0FA36037BDECB3EB914` |
| [25CE report](evidence/52852ef3-f85b-40a0-8722-eb7bd0b2e3c5-report.json) | `CDC7C61A965EF40CF1D846A6287A52C720A72E637364CE942BF80FF88D63026A` |
| [25CE telemetry](evidence/52852ef3-f85b-40a0-8722-eb7bd0b2e3c5-telemetry.ndjson) | `6C5C6AB13A80290B35BFF782093ABDBBDAC6CB154792F6227C20D8B0580463A4` |

R9 e evolução NLI estão suspensos; especialistas G1 permanecem desabilitados e
ADS-D005 bloqueia integração especializada produtiva. A WebviewView existente pode
ser publicada nos limites da alternativa A e do ADR 0005; não há autorização para
migrar, ampliar ou criar outra superfície. R8-09-B não possui contratos aprovados;
os rascunhos candidatos foram removidos nesta consolidação. O ADR proposto 0008
continua `PROPOSED` e não substitui ADR aceito. O [roadmap](roadmap.md) é a fonte
oficial do estado e dos próximos gates.

## Evidência operacional e correções com efeito nos contratos

### Persistência e integrações MongoDB

| Recorte histórico | O que foi demonstrado |
| --- | --- |
| 24F / 24S | Ambiente controlado, sem uso do Mongo habitual. Primeiro ensaio com cinco assertions reprovadas; inicialização Mongo e ONNX real observados. A regressão passou 25 testes TAP (24 cenários e o pai), incluindo os cenários 1, 2, 6, 7 e 18 corrigidos. |
| 24U / 24V | E3-006: 11 declarações passaram, incluindo concorrência/idempotência. E3-007: dois cenários passaram, incluindo reativação que ignora conteúdo sensível. |
| 24W / 24Y | Falhas iniciais nas fixtures de captura e evento camelCase. Cenários Mongo reais 3/3 após correção. |
| 25W / 25AD | 25W preservada para diagnóstico. A validação posterior da fixture stale/current ficou bloqueada por mkdtemp EPERM no ambiente observado. |
| 25AV | HUMAN encerrou o isolamento operacional artificial. Perfis, comandos e portas dos laboratórios anteriores são históricos. A separação lógica de workspace permanece. |

Os cinco cenarios corrigidos tiveram PASS: 1, 2, 6, 7 e 18. O TAP registrou 25
subtestes porque inclui um auxiliar local adicional; os numeros efetivos foram:

| Escopo | Executados | Aprovados | Reprovados | Ignorados |
|---|---:|---:|---:|---:|
| 24 cenarios MongoDB | 24 | 24 | 0 | 0 |
| Auxiliar local | 1 | 1 | 0 | 0 |
| **Total TAP** | **25** | **25** | **0** | **0** |

Picos observados: Node `36,45 MB` e `mongod` `177,73 MB`. Nao houve stderr de teste
nem falha ONNX.

### Etapa 25CR

A auditoria da validação HUMAN confirmou captura NONE na interação
84667564-50d8-490d-a0f1-4cda08fb55e9 e PARTIAL com tabela na interação
53bd9b0c-d972-4a84-ad80-21b09b97e2de. Os hooks vincularam as sessões
reais 4a6532ac-cdd9-4549-b258-2c6b3ca7cf5f e
38e232b0-cd3b-4d08-8251-1bfa1088385c. Em ambos, marcador, classificação,
trace e workspace conferiram. O update do vínculo registrou matched=1,
modified=1, upserted=0. Cada Stop registrou MONGO_RESPONSE_UPDATE_OK e
COMPLETED. A extração offline de final_answer encontrou igualdade exata
com a resposta no MongoDB, 387 e 876 caracteres, com IDs de turno,
interação e mensagem coerentes com COPILOT_FINAL_ANSWER_V1.

| Classificação inicial / evento | Launcher até invocação / saída (ms) | Invocação até Node (ms) | Entrada (ms) | Mongo connect (ms) | Correlação / desarme (ms) | Vínculo ou resposta (ms) | Runner (ms) | Janela observada (ms) |
| --- | --- | ---: | ---: | ---: | --- | ---: | ---: | ---: |
| NONE / Submit | 283 / 357 | 489 | 13 | 61 | 2 / 116 | 43 | 257 | 1019 |
| NONE / Stop | 161 / 193 | 272 | 3 | 12 | — | 3 | 54 | 482 |
| PARTIAL / Submit | 242 / 275 | 385 | 21 | 13 | 3 / 19 | 2 | 74 | 690 |
| PARTIAL / Stop | 164 / 190 | 266 | 3 | 13 | — | 2 | 54 | 477 |

A janela observada vai de LAUNCHER_STARTED a HOOK_TIMINGS e exclui
trabalho interno anterior ao primeiro evento. As quatro invocações
concluíram abaixo dos limites de 15 s e 5 s, sem erro de comando
ou timeout nos intervalos observados. O host ainda registrou um
aviso de recarga de configuração antes de cada sessão. Esses avisos
não impediram as quatro execuções. LAUNCHER_RUNNER_EXIT antecede
os eventos do Node no log; indica retorno da chamada do launcher,
sem comprovar sozinho o encerramento do processo Node. A finalização
do runner foi observada e a consulta posterior ao CIM encontrou zero
launchers ou runners com as linhas de comando gerenciadas. O journal
não registra PID para reconstituir o ciclo de cada subprocesso.

As repetições ae558fdb-cc45-41f7-9892-0d0ce9c4fc80 e
20368be9-e4b7-4f2a-b67d-b77fa4cd1e0e registraram FULL de INTERACTION
em RESULT, com o mesmo pedido normalizado e workspace da captura,
sem captureRequested ou marcador de encaminhamento nos transcripts
consultados. As duas capturas satisfazem a elegibilidade de recuperação
exata. O ID do candidato efetivamente selecionado e a contagem de
chamadas de embedding não foram persistidos para as repetições.

HUMAN informou avanço de 15 para 17 capturas concluídas, com três pendências e 18 falhas sem alteração. A auditoria confirmou a fotografia de 17/3/18, além de 13 consultas locais e quatro soluções aceitas. Esses contadores são do recorte auditado na 25CR.

### Evidências e registros

- O estado corrente, a sequência de release e os limites experimentais estão no [roadmap](roadmap.md).
- Decisões e limites do gate ADS-003 estão no [registro consolidado](ads-003-architecture-decision-register.md); os critérios de aceite da distribuição estão em [mvp-acceptance-criteria.md](mvp-acceptance-criteria.md).
- Evidências experimentais indispensáveis e seus hashes estão listados na seção de estado experimental. Ensaios antigos de MongoDB não representam a base ativa.
- Os DOCX oficiais e relatórios específicos de release continuam versionados como entregáveis históricos; a revisão candidata e o conteúdo de um VSIX futuro devem ser avaliados pelos [critérios de aceite](mvp-acceptance-criteria.md).
