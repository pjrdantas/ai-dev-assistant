# AI DEV ASSISTANT — Hybrid Intelligence Architecture

# R8-09-A — Hybrid Decision Engine — Specification & Architecture

**Status:** `HYBRID_DECISION_ENGINE_SPECIFICATION_READY_WITH_DECLARED_LIMITATIONS`  
**Natureza:** especificação documental experimental; sem implementação  
**Identificação:** R8-09-A é uma identificação experimental de trabalho. O roadmap
oficial consultado não contém essa numeração e não foi alterado.

## 1. Resultado executivo

Esta entrega especifica um motor decisório híbrido independente, conservador e
explicável. A proposta separa quatro perguntas que não devem ser colapsadas:

1. quais requisitos foram identificados;
2. qual cobertura cada requisito possui (`S`, `M`, `U`, `C`);
3. qual conhecimento é seguro para reutilização (`NONE`, `SUBSET`, `COMPLETE`);
4. qual decisão pública pode ser apresentada (`FULL`, `PARTIAL`, `NONE`).

O NLI fornece evidência semântica contextual, mas nunca autoridade decisória. Regras
determinísticas, qualidade da evidência, dependências, contradições e efeitos colaterais
precedem a decisão. A decisão de cobertura também não autoriza automaticamente escrita,
comandos, testes, commit, push ou qualquer outro efeito colateral.

A especificação está pronta para revisão humana, com limitações declaradas. Não há
implementação do motor, alteração de contrato, integração R7/R8 ou avaliação executada.

## 2. Escopo, preflight e integridade

Foram consultados a especificação do produto, a arquitetura, o roadmap, os ADRs 0001,
0002, 0003, 0005, 0006 e 0007, a documentação R8-04 e os relatórios autorizados da
infraestrutura R8-08. Foram inspecionados os contratos e implementações experimentais
indicados no pedido, sem alteração de TypeScript.

O estado do workspace já continha alterações locais extensas e quatro renomeações staged.
Essas alterações foram preservadas. O HEAD observado foi `5be7228`; isso é uma
observação do workspace atual, não uma tentativa de restaurar o HEAD descrito no pedido.

O benchmark congelado, seus casos e gold labels não foram acessados nesta etapa. A
especificação usa somente documentação metodológica e exemplos sintéticos novos.

## 3. Arquitetura atual identificada

`requirementCoveragePoc.ts` é um experimento lexical offline, com estados
`SATISFIED`, `MISSING`, `CONTRADICTED` e `UNKNOWN`, e classificação pública `FULL`,
`PARTIAL` ou `NONE`. Não é o resolver de produção.

`experimental/nli/contracts.ts` define a porta `SemanticInferenceAdapter`, os estados
NLI `ENTAILMENT`, `CONTRADICTION`, `NEUTRAL` e `UNAVAILABLE`, proveniência de fixture e
contratos determinísticos. A proveniência atual inclui campos de dataset de avaliação e
não deve ser reutilizada diretamente como contrato operacional sem revisão.

`hybridPolicy.ts` já expressa uma política experimental importante: contradição
determinística bloqueia `FULL`; requisito obrigatório desconhecido bloqueia `FULL`;
`UNAVAILABLE` preserva um fallback seguro; `NEUTRAL` exige revisão; `ENTAILMENT` só
apoia um `FULL` que já era `FULL` por fallback e possuía contratos verificados.

`localOnnxNliAdapter.ts` implementa uma fronteira experimental com worker, IPC,
carregamento lazy, uma requisição ativa, lifecycle, timeout, cancelamento e
`UNAVAILABLE` para falhas operacionais. Não deve ser chamado diretamente pelo motor
futuro; deverá ser consumido por uma porta de inferência.

## 4. Lacunas e incompatibilidades

- O modelo atual de `RequirementAssessment` não contém `MISSING` como estado formal
  separado em todos os contratos; a evolução para `M` deve ser futura e compatível.
- A cobertura lexical não demonstra completude do escopo e não pode concluir ausência
  somente por falta de hit.
- A política híbrida existente ainda é uma política experimental por requisito, não um
  agregador completo de requisitos compostos, dependências e subconjuntos reutilizáveis.
- `EvidenceProvenance` atual é orientada a fixtures; produção precisa de uma forma
  operacional sem expor casos de avaliação nem conteúdo bruto desnecessário.
- O roadmap oficial não nomeia R8-09-A; a numeração permanece experimental.
- Há conflito documental a resolver antes de qualquer mudança de superfície: a regra
  vigente de `AGENTS.md` proíbe adicionar WebView/chat paralelo, enquanto ADR 0005,
  ADR 0006 e `docs/architecture.md` descrevem uma Webview de consulta local existente.
  Esta entrega não altera nem ratifica essa arquitetura conflitante.
- Os ADRs existentes não autorizam um novo componente decisório integrado à R7; uma
  futura integração exigirá ADR ou atualização formal da decisão aplicável.

## 5. Princípios arquiteturais

1. Embeddings recuperam candidatos; similaridade não prova atendimento.
2. NLI produz evidência semântica; não possui autoridade independente.
3. Regras determinísticas têm precedência sobre qualquer score ou label NLI.
4. Falta de evidência não equivale automaticamente a `MISSING`.
5. Falha operacional não equivale a `NEUTRAL`.
6. Cobertura e autorização de reutilização são decisões distintas.
7. O motor é conservador quando a evidência é insuficiente ou conflitante.
8. Nenhum efeito colateral é executado automaticamente pelo motor experimental.
9. Toda decisão tem proveniência, códigos de motivo e limitações rastreáveis.
10. O núcleo não depende diretamente de MongoDB, ONNX Runtime, VS Code ou Copilot.

## 6. Modelo de cobertura de requisitos

| Estado | Semântica | Critério mínimo |
|---|---|---|
| `S` / SATISFIED | Há evidência suficiente e compatível de atendimento | requisito e dependências satisfeitos; evidência adequada |
| `M` / MISSING | Ausência demonstrada em escopo cuja completude permite concluir | escopo completo e evidência negativa apropriada; nunca apenas exact miss |
| `U` / UNKNOWN | Não é possível concluir atendimento, ausência ou contradição | evidência incompleta, conflitante, não verificável ou abstida |
| `C` / CONTRADICTED | Há incompatibilidade aplicável ao requisito | conflito relevante, contextualizado e proveniente de evidência válida |

### Regras de avaliação

- `M` é uma evolução experimental futura; o contrato atual permanece sem alteração.
- Para requisito `MUST`, `C` ou `U` impede `FULL`; `M` só pode ser concluído quando a
  completude do escopo estiver comprovada.
- Para requisito opcional, `M` pode permitir `PARTIAL` se não bloquear dependências;
  nunca deve ser promovido silenciosamente a `S`.
- Requisito composto deve ser decomposto em sub-requisitos rastreáveis. O composto é
  `S` somente quando todos os obrigatórios e suas dependências forem `S`; um `C`
  aplicável propaga contradição; os demais casos permanecem `U`.
- Conflitos são resolvidos por escopo, versão, validade temporal, proveniência e
  criticidade; evidência mais recente não vence automaticamente evidência verificada.
- Requisitos não verificáveis são `U`, acompanhados de restrição e ação de revisão.

## 7. Evidência semântica NLI

O contrato semântico preserva `ENTAILMENT`, `NEUTRAL`, `CONTRADICTION` e
`UNAVAILABLE`.

| Label | Interpretação | Efeito permitido |
|---|---|---|
| `ENTAILMENT` | o par premise/hypothesis tem suporte semântico | acrescenta evidência positiva; não cria `S` nem `FULL` sozinho |
| `NEUTRAL` | não há implicação suficiente no par | abstenção semântica para aquele par; não significa `M` global |
| `CONTRADICTION` | o par sugere incompatibilidade contextual | candidata a `C`, sujeita a escopo, proveniência e criticidade |
| `UNAVAILABLE` | falha operacional ou impossibilidade de inferência válida | abstenção; permite somente fallback determinístico seguro |

A direção normativa é `premise = evidence` e `hypothesis = requirement`. O contexto,
condições e proveniência devem acompanhar a avaliação. Negação, quantificadores,
versões, frameworks, linguagem, contratos de API, segurança, dependências e números
devem ser tratados como dimensões explícitas do requisito, não como heurísticas ad hoc.
Não são definidos thresholds numéricos nesta etapa e não são criadas regras específicas
para os exemplos históricos PT-02/PT-05.

## 8. Criticidade de contradições

| Nível | Definição | Reutilização possível |
|---|---|---|
| `NONE` | nenhuma incompatibilidade relevante no escopo | segue avaliação normal |
| `LOCALIZED` | conflito isolável a requisito/componente independente | `SUBSET` possível somente com dependências satisfeitas e isolamento demonstrado |
| `CRITICAL` | conflito que invalida segurança, consistência ou viabilidade do escopo | bloqueia reutilização do escopo afetado |

Java 8/21, Spring Boot 2/3, `javax`/`jakarta`, Oracle/PostgreSQL, REST/SOAP,
políticas de segurança, contratos de API, migração destrutiva e dependências obrigatórias
são exemplos de comparação, não regras de criticidade automática. A severidade depende
de compatibilidade real, fronteiras de componente, possibilidade de isolamento e efeito
no requisito obrigatório.

## 9. Qualidade da evidência

| Qualidade | Critério |
|---|---|
| `VERIFIED` | validada por teste, observação determinística, versão/escopo e proveniência apropriados |
| `TEXTUAL_ONLY` | texto disponível, mas sem comprovação técnica para alegações adicionais |
| `INSUFFICIENT` | não sustenta a conclusão pretendida, está incompleta, conflitante ou não verificável |

Correspondência exata, workspace, versão, validade temporal, integridade do conhecimento,
contexto técnico e distinção entre evidência determinística e neural devem ser registrados.
Memória existente não é automaticamente `VERIFIED`. Para resposta informativa,
`TEXTUAL_ONLY` pode sustentar uma afirmação limitada; para reutilização executável,
exige-se `VERIFIED` ou revisão humana explícita.

## 10. Efeito colateral e autorização

| Risco | Significado |
|---|---|
| `LOW` | nenhum efeito relevante identificado no escopo avaliado |
| `REVIEW_REQUIRED` | confirmação, validação ou revisão adicional necessária |
| `BLOCKED` | execução ou reutilização automática não autorizável |

Alterar/excluir arquivos, executar comandos ou testes, alterar banco/infraestrutura,
permissões ou dependências, fazer commit/push, expor credenciais, sair do workspace ou
executar operação irreversível eleva o risco conforme o contexto. Um requisito pode estar
`S` e ainda assim ter `REVIEW_REQUIRED` ou `BLOCKED`. A decisão de cobertura nunca é
uma autorização de execução.

## 11. Cobertura reutilizável e decisão pública

`NONE` significa que nenhum subconjunto pode ser reutilizado com segurança no escopo.
`SUBSET` exige componentes relevantes, independentes e com dependências satisfeitas.
`COMPLETE` exige todo o conhecimento necessário validado; não basta que todos os termos
tenham sido encontrados.

| Decisão | Condições cumulativas |
|---|---|
| `FULL` | todos os requisitos necessários `S`; evidência adequada; cobertura `COMPLETE`; sem contradição bloqueante; gate determinístico permite reutilização |
| `PARTIAL` | há subconjunto seguro e independente; requisitos residuais identificados; gate permite esse subconjunto |
| `NONE` | não há subconjunto seguro, há bloqueio crítico, ou evidência/proteção impede reutilização |

`FULL` não autoriza efeitos colaterais. `NONE` não afirma que nenhum conhecimento
relacionado foi encontrado. A semântica operacional pública da R7 permanece inalterada.

## 12. Gold classification versus decisão operacional

A classificação experimental de referência e a decisão operacional têm objetivos e
denominadores diferentes:

- **Gold/reference:** rubrica congelada e independente para medir cobertura dos casos;
- **Operational:** decisão de reutilização que inclui qualidade, segurança, dependências,
  contradições e efeitos colaterais.

Um caso pode receber classificação histórica compatível com algum conhecimento e ainda
assim produzir `NONE` operacional se não houver subconjunto seguro. Não se alteram gold
labels, casos, denominadores ou resultados retroativamente. Nenhuma métrica única mistura
as duas perspectivas.

## 13. Deterministic Safety Gate

O gate conceitual produz `ALLOW`, `RESTRICT` ou `BLOCK` e precede a decisão pública:

```mermaid
flowchart TD
  A[Requisitos + evidências] --> B[Assessment determinístico]
  B --> C{Proteção crítica ou autorização ausente?}
  C -->|sim| X[BLOCK]
  C -->|não| D{Subconjunto seguro e dependências satisfeitas?}
  D -->|não, mas há parte isolável| R[RESTRICT]
  D -->|não há parte segura| X
  D -->|sim| E[ALLOW]
  E --> F[Decisão FULL/PARTIAL/NONE]
```

Precedência normativa: escopo do workspace, integridade, compatibilidade técnica,
evidência verificável, obrigatoriedade, dependências, contradições, segurança, risco de
efeito colateral e autorização explícita. `ENTAILMENT`, confidence alta ou score alto
não superam uma proteção. `UNAVAILABLE` permite somente o fallback que já seja seguro;
não é classificação negativa.

## 14. Matriz decisória sintética

Os exemplos são sintéticos e independentes do benchmark protegido.

| Cenário | Evidência/cobertura | Contradição/risco | Gate | Decisão | Ação futura permitida |
|---|---|---|---|---|---|
| todos obrigatórios atendidos | `S`, `COMPLETE`, `VERIFIED` | nenhuma / baixo | `ALLOW` | `FULL` | apresentar; ação separada pode ser revisada |
| obrigatório ausente com escopo completo | `M` | nenhuma / revisão | `RESTRICT` | `NONE` | pedir evidência ou adaptar |
| opcional ausente | obrigatório `S`, opcional `M` | localizada / baixo | `ALLOW` | `PARTIAL` | reutilizar parte e listar residual |
| requisito desconhecido | `U` | desconhecida / revisão | `RESTRICT` | `PARTIAL` ou `NONE` | revisão humana; não afirmar cobertura |
| contradição localizada isolável | parte `S`, parte `C` | `LOCALIZED` | `RESTRICT` | `PARTIAL` | reutilizar somente subconjunto independente |
| contradição crítica | qualquer | `CRITICAL` | `BLOCK` | `NONE` | não reutilizar; corrigir incompatibilidade |
| texto sem validação técnica | `TEXTUAL_ONLY` | desconhecida | `RESTRICT` | `PARTIAL`/`NONE` | validar antes de executar |
| evidência insuficiente | `INSUFFICIENT` | desconhecida | `RESTRICT` | `NONE` | coletar evidência |
| NLI `ENTAILMENT` com fallback não-FULL | evidência positiva, cobertura parcial | nenhuma | `RESTRICT` | `PARTIAL` | adaptar/revisar |
| NLI `NEUTRAL` | sem implicação semântica | desconhecida | `RESTRICT` | fallback conservador | buscar evidência determinística |
| NLI `CONTRADICTION` localizada | possível `C` | localizada | `RESTRICT` | `PARTIAL` | revisar escopo |
| NLI `UNAVAILABLE` | fallback determinístico seguro | nenhuma | `ALLOW`/`RESTRICT` | fallback | registrar abstenção |
| proteção determinística bloqueante | qualquer | bloqueante | `BLOCK` | `NONE` | nenhuma execução automática |
| operação depende de aprovação | cobertura pode ser `S` | risco `REVIEW_REQUIRED` | `RESTRICT` | cobertura preservada; ação não autorizada | solicitar aprovação específica |
| requisito composto incompleto | sub-requisitos mistos | dependência desconhecida | `RESTRICT` | `PARTIAL`/`NONE` | resolver residuais |
| prompt vazio/inválido | não avaliável | — | `BLOCK` | `NONE` | solicitar entrada válida |
| candidatos incompatíveis | evidências conflitantes | crítica ou não isolável | `BLOCK` | `NONE` | não mesclar; pedir escolha |
| memórias de outro workspace | proveniência incompatível | crítica de escopo | `BLOCK` | `NONE` | ignorar e buscar contexto correto |
| evidências conflitantes verificadas | `S` e `C` concorrentes | dependente de versão/escopo | `RESTRICT` | `PARTIAL`/`NONE` | resolver proveniência e validade |

## 15. Componentes conceituais

```mermaid
flowchart LR
  Q[Solicitação] --> RA[RequirementAnalysis]
  RA --> RE[RequirementAssessment]
  E[Evidence candidates] --> SEA[SemanticEvidenceAssessment]
  E --> EQA[EvidenceQualityAssessment]
  RE --> CA[ContradictionAssessment]
  EQA --> CA
  SEA --> CA
  RE --> SEA
  CA --> SE[SideEffectAssessment]
  RE --> RC[ReusableCoverageAssessment]
  CA --> RC
  SE --> G[DeterministicSafetyGate]
  RC --> G
  G --> H[HybridDecisionEngine]
  H --> T[DecisionTrace]
```

| Componente | Responsabilidade | Fronteiras e falhas |
|---|---|---|
| `RequirementAnalysis` | identificar requisitos, polaridade, obrigatoriedade e composição | puro; entrada inválida gera erro de intake |
| `RequirementAssessment` | consolidar `S/M/U/C` por requisito | não infere ausência por exact miss |
| `SemanticEvidenceAssessment` | adaptar resultados NLI ao contexto e direção correta | `UNAVAILABLE` vira abstenção |
| `EvidenceQualityAssessment` | classificar proveniência e validação | não promove texto a verificado |
| `ContradictionAssessment` | classificar `NONE/LOCALIZED/CRITICAL` | depende de contexto e dependências |
| `SideEffectAssessment` | avaliar risco da ação, separado da cobertura | nunca autoriza sozinho |
| `ReusableCoverageAssessment` | obter `NONE/SUBSET/COMPLETE` e residuais | verifica independência e composição |
| `DeterministicSafetyGate` | aplicar precedência e produzir `ALLOW/RESTRICT/BLOCK` | puro, sem Mongo/ONNX/VS Code |
| `HybridDecisionEngine` | orquestrar avaliações e emitir decisão pública | não executa efeitos colaterais |
| `DecisionTrace` | registrar fatos, motivos e limitações mínimos | sem credenciais, prompt bruto ou raciocínio interno |

Adapters futuros podem ligar recuperação, memória local, NLI e VS Code às portas acima.
O núcleo deve ser testável com dados sintéticos e funções puras.

## 16. Contratos conceituais futuros

Os tipos abaixo são propostas documentais, não alterações de contrato:

```typescript
type RequirementCoverage = 'S' | 'M' | 'U' | 'C';
type ContradictionSeverity = 'NONE' | 'LOCALIZED' | 'CRITICAL';
type EvidenceQuality = 'VERIFIED' | 'TEXTUAL_ONLY' | 'INSUFFICIENT';
type SideEffectRisk = 'LOW' | 'REVIEW_REQUIRED' | 'BLOCKED';
type ReusableCoverage = 'NONE' | 'SUBSET' | 'COMPLETE';
type PublicDecision = 'FULL' | 'PARTIAL' | 'NONE';
type SafetyGate = 'ALLOW' | 'RESTRICT' | 'BLOCK';

interface DecisionTrace {
  decisionId: string;
  policyVersion: string;
  requirements: readonly RequirementRecord[];
  evidence: readonly EvidenceRecord[];
  nli: readonly SemanticAssessment[];
  deterministicRules: readonly RuleApplication[];
  reusableCoverage: ReusableCoverage;
  residualRequirementIds: readonly string[];
  safetyGate: SafetyGate;
  decision: PublicDecision;
  reasonCodes: readonly string[];
  limitations: readonly string[];
}
```

`RequirementRecord`, `EvidenceRecord`, `SemanticAssessment` e `RuleApplication` devem
conter identificadores, proveniência, versão/escopo e referências compactas, sem exigir
persistência de conteúdo bruto. O contrato futuro deve manter compatibilidade explícita
com `RequirementAssessment` e com os reexports existentes antes de qualquer migração.

## 17. Explainability e rastreabilidade

Cada decisão deve poder responder: qual política foi usada, quais requisitos foram
avaliados, quais evidências foram consideradas, de onde vieram, quais labels NLI e
abstenções ocorreram, quais regras determinísticas foram acionadas, qual subconjunto foi
reutilizável e por que a decisão foi `FULL`, `PARTIAL` ou `NONE`.

O trace pode registrar `decisionId`, versão de política, referência de modelo/configuração,
latência, códigos de motivo, limitações, escopo e versão. Não deve registrar credenciais,
segredos, transcript bruto ou raciocínio interno de LLM externo. Explicabilidade é uma
explicação estruturada da decisão, não exposição indiscriminada do conteúdo recuperado.

## 18. Avaliação e calibração futura

O Grupo A será o baseline determinístico congelado; o Grupo B será a mesma política com
evidência NLI adicional. Ambos devem usar os mesmos casos, candidatos, evidências,
restrições e configurações congeladas. A calibração deve ocorrer em conjunto separado,
antes da avaliação final; nenhum threshold, modelo ou regra pode ser escolhido pelo
holdout congelado ou pelos casos históricos de regressão.

Métricas futuras devem separar qualidade (`FULL/PARTIAL`, false `FULL`, contradição,
`UNKNOWN`, abstenção), segurança (bloqueios indevidos, efeitos não autorizados),
desempenho (cold/warm, p95, pico RSS) e eficiência econômica. Não se deve declarar
melhoria apenas por reduzir `FULL` a zero.

## 19. Plano de implementação posterior

- **R8-09-B:** congelar contratos conceituais e matriz de regras após aprovação humana.
- **R8-09-C:** implementar núcleo puro e testes unitários sintéticos.
- **R8-09-D:** implementar adapters de evidência/proveniência sem integrar R7.
- **R8-09-E:** integrar adapter NLI somente mediante autorização e gate de indisponibilidade.
- **R8-09-F:** avaliação A/B independente, com calibração separada e relatório auditável.
- **Posterior:** qualquer integração à R7, persistência de traces ou mudança de superfície
  exige revisão arquitetural e aprovação específica.

## 20. Critérios de aceite desta etapa

- [x] decisão humana de aceitação experimental NLI registrada;
- [x] limitações e não-produção explicitadas;
- [x] arquitetura atual e lacunas documentadas;
- [x] modelos de cobertura, evidência, contradição, risco e reutilização especificados;
- [x] decisão pública `FULL/PARTIAL/NONE` preservada;
- [x] matriz decisória com exemplos sintéticos criada;
- [x] gate determinístico e precedência documentados;
- [x] componentes, contratos conceituais e trace propostos;
- [x] calibração e avaliação A/B futuras especificadas;
- [x] diagramas técnicos incluídos;
- [x] TypeScript, R7, benchmark e roadmap oficial não modificados;
- [x] nenhuma implementação iniciada.

## 21. Estados obrigatórios e classificação final

| Estado | Resultado |
|---|---|
| Infraestrutura NLI aceita experimentalmente | SIM |
| Aceitação para produção | NÃO |
| Especificação concluída | SIM, com limitações declaradas |
| Arquitetura proposta | SIM |
| Matriz decisória concluída | SIM |
| Contratos implementados | NÃO |
| Motor decisório implementado | NÃO |
| Código TypeScript modificado | NÃO |
| R7 modificada | NÃO |
| Política híbrida existente modificada | NÃO |
| Benchmark acessado | NÃO |
| Calibração executada | NÃO |
| MongoDB acessado | NÃO |
| Commit/push | NÃO |

Classificação final: `HYBRID_DECISION_ENGINE_SPECIFICATION_READY_WITH_DECLARED_LIMITATIONS`.

## 22. Decisões que exigem aprovação humana

1. aceitar ou rejeitar a introdução futura de `MISSING` no contrato;
2. aprovar a política de severidade e o isolamento de `SUBSET`;
3. aprovar a versão da política e o formato mínimo do trace;
4. autorizar implementação R8-09-B em diante;
5. decidir o conflito entre a regra vigente de `AGENTS.md` e ADRs/documentação de
   Webview antes de qualquer alteração de superfície;
6. autorizar eventual integração à R7 e qualquer avaliação com o holdout protegido.

## 23. Próxima etapa recomendada

Aguardar revisão humana desta especificação. Se aprovada, iniciar somente R8-09-B,
com contratos e invariantes congelados, mantendo o motor fora da R7 e preservando a
aceitação experimental NLI com suas limitações.

