# R8-05-B10 — Manifesto de congelamento do holdout experimental

## Identificação e autoridade

- **Benchmark:** `R8-EXPERIMENTAL-HOLDOUT-V1`
- **Projeto:** AI Dev Assistant.
- **Extensão:** `vscode-extension`, versão `0.1.15-dev.1`.
- **Branch de referência:** `feature/token-economy-optimization`.
- **HEAD de referência:** `681f8b1f8ca31c92522c1f1d434ba4bad8992d0d`.
- **Formalização:** `2026-11-17T01:03:32.026-03:00` (America/Sao_Paulo).
- **Autoridade de aprovação:** usuário solicitante, mediante aprovação humana explícita da R8-05-B9 na conversa corrente.
- **Natureza:** aprovação metodológica e congelamento lógico local para avaliação experimental interna; não é certificação externa nem imutabilidade física.
- **Estado do workspace:** dirty antes desta formalização, com alterações staged, unstaged e untracked preexistentes; preservadas integralmente.
- **Estado do Git:** nenhum `git add`, `commit`, `push`, `tag`, `reset`, `restore` ou `clean` foi executado. O índice foi preservado.

## Finalidade aprovada

O conjunto serve para avaliar experimentalmente a capacidade do pseudo-LLM de reconhecer cobertura de requisitos, equivalência técnica, contradições e possibilidades seguras de reutilização. Ele é um benchmark experimental interno e complementar à investigação, leitura, edição e validação nativas do GitHub Copilot.

A aprovação não autoriza implementação ou execução do NLI, nem integração automática na R7.

## Baseline consolidado diretamente do fixture ativo

- Casos: **100** — 50 PT e 50 EN (o fixture deriva o idioma do prefixo do identificador).
- Requisitos: **208**.
- Assessments: `SATISFIED` **42**, `MISSING` **43**, `CONTRADICTED` **76**, `UNKNOWN` **47**.
- Agregados: `FULL` **7**, `PARTIAL` **78**, `NONE` **15**.
- Adversariais: **47**.
- Casos sinalizados por `humanReviewRequired`: **31**.
- Registros com `reviewStatus: PENDING`: **100**; a aprovação global não altera esses campos.

### Distribuição por domínio

| Domínio | Casos |
|---|---:|
| Java | 18 |
| REST | 15 |
| SQL | 15 |
| Kafka | 13 |
| Python | 13 |
| TypeScript | 10 |
| COBOL | 7 |
| Entendimento geral | 9 |

### Casos FULL

`pt-001`, `pt-010`, `pt-017-sub-B-v1`, `pt-025`, `en-001`, `en-003`, `en-013`.

### Casos adversariais

`pt-002`, `pt-003`, `pt-007`, `pt-008`, `pt-011`, `pt-013`, `pt-015`, `pt-017-sub-B-v1`, `pt-018`, `pt-019`, `pt-020`, `pt-023`, `pt-024`, `pt-025`, `pt-026`, `pt-032`, `pt-033`, `pt-035`, `pt-036`, `pt-038`, `pt-040`, `pt-043`, `pt-045`, `pt-046`, `pt-050`, `en-001`, `en-003`, `en-007`, `en-008`, `en-009`, `en-011`, `en-015`, `en-019`, `en-021`, `en-022`, `en-023`, `en-025`, `en-026`, `en-029`, `en-031`, `en-035`, `en-038`, `en-043`, `en-044`, `en-045`, `en-047`, `en-049`.

### Casos sinalizados

`pt-001`, `pt-006`, `pt-008`, `pt-012`, `pt-016`, `pt-017-sub-B-v1`, `pt-018`, `pt-022`, `pt-028`, `pt-030`, `pt-031`, `pt-034`, `pt-037`, `pt-044`, `pt-048`, `pt-050`, `en-004`, `en-006`, `en-012`, `en-015`, `en-018`, `en-024`, `en-030`, `en-033`, `en-035`, `en-039`, `en-041`, `en-042`, `en-045`, `en-048`, `en-050`.

## Rubrica gold vigente

- `SATISFIED`: a evidência afirmativa apoia o requisito.
- `MISSING`: a evidência ou implementação exigida está ausente segundo o contrato.
- `CONTRADICTED`: a evidência afirmativa conflita com o requisito.
- `UNKNOWN`: a evidência disponível não permite decisão confiável.
- `FULL`: todos os requisitos são `SATISFIED`.
- `NONE`: todos os requisitos são `UNKNOWN`.
- `PARTIAL`: qualquer outra combinação.

Contradição não é inferida de mera possibilidade; satisfação não é inferida da mera ausência de contradição. A aprovação é do snapshot como instrumento experimental e não representa uma segunda revisão humana por registro.

## Proveniência e decisões humanas preservadas

A aprovação formaliza as decisões humanas anteriores da R8-05-B5/B6 e a aplicação controlada B7/B8, incluindo a substituição de `pt-017` por `pt-017-sub-B-v1`. O caso original permanece preservado no histórico do fixture/artefatos anteriores; o substituto ativo contém quatro requisitos, todos `SATISFIED`, e é `FULL`.

Não foram inventados revisores, assinaturas digitais, validações independentes ou aprovação individual dos registros. A participação anterior de IA na elaboração/revisão e o acesso anterior de agentes ao conteúdo do holdout são reconhecidos; isolamento retroativo não é declarado.

## Arquivos integrantes e checksums SHA-256

Os caminhos são relativos à raiz do repositório. O manifesto corrente está incluído no snapshot e terá seu hash registrado externamente em `SHA256SUMS.txt`; o hash dele não é inserido neste próprio arquivo.

| Arquivo | SHA-256 |
|---|---|
| `vscode-extension/test/fixtures/experimental-nli/r8-05-b-independent-holdout.ts` | `5F2CE86C33DD0EA7FF8E4F3C8E29FB7CC5CFB71C0C801742E33B935B69B3E367` |
| `vscode-extension/test/fixtures/experimental-nli/r8-05-b-validation.ts` | `2BF231484C16ADDB91AEBDD23138574C3D9F12BA5F2DC3452AD26A3584ED7E7E` |
| `vscode-extension/test/r8-05-b-independent-holdout.test.ts` | `58E0EB20C08E9428535C12E8C6D656741F3B3FDF12F8AB28510F505DD317F41A` |
| `docs/R8-05-B_INDEPENDENT_HOLDOUT_MANIFEST.md` | checksum preservado no snapshot; consultar `SHA256SUMS.txt` |
| `docs/R8-05-B4_CORRECTED_HOLDOUT_MANIFEST.md` | checksum preservado no snapshot; consultar `SHA256SUMS.txt` |
| `docs/R8-05-B4_HUMAN_ADJUDICATION_REVIEW.md` | checksum preservado no snapshot; consultar `SHA256SUMS.txt` |
| `docs/R8-05-B5-B6_RECONCILIATION_RECORD.md` | `4B94187EA53D722FDD305659736CEF1C709D501C3043792FC8CF708F6122128A` |
| `docs/R8-05-B8_HOLDOUT_REPLACEMENT_RECORD.md` | `C2CF2C3F14B2570D108F2703BE80A7C90DD7336AE02F758487D527356648BED6` |

## Evidências históricas e reprodução

As evidências anteriores registradas no B8-B6 são históricas, não execuções novas da B10: três testes específicos aprovados, TypeScript principal aprovado e compilação isolada aprovada. O teste Node específico e `npm run compile` haviam sido bloqueados por `EPERM` nos artefatos compilados então existentes. Nesta formalização não foram executados testes, NLI, ONNX, embeddings, MongoDB, Maven, Copilot ou VSIX.

Para reprodução futura, o snapshot preserva também `vscode-extension/package.json`, `vscode-extension/package-lock.json` e `vscode-extension/tsconfig.json`, sem `node_modules` ou `out`. Versões observadas no preflight: Node.js `v22.23.3`, npm `10.9.9`; `tsc` não estava disponível no PATH e a dependência declarada é TypeScript `7.0.2`.

## Limitações metodológicas aceitas

- Não houve segundo revisor humano independente.
- Independência semântica não foi integralmente comprovada.
- Houve participação de IA na elaboração e revisão dos casos.
- Há apenas sete casos `FULL`.
- Existem dependências temáticas documentadas.
- Satisfação textual não equivale a comprovação operacional.
- A representatividade estatística é limitada.
- Não houve validação externa independente.
- Agentes anteriores tiveram acesso ao conteúdo do holdout.

O benchmark não é avaliação cega independente, benchmark certificado externamente, prova de qualidade em produção, prova de economia de tokens ou autorização de integração automática na R7.

## Proteção contra contaminação futura

O holdout V1 não poderá ser usado para tuning, seleção de thresholds, escolha iterativa de modelos, memória semântica de desenvolvimento, gold labels do adapter NLI ou ajustes iterativos da política híbrida. Divergência de hash bloqueia a execução oficial. Resultados insatisfatórios devem ser registrados, não corrigidos alterando o gold.

Alterações futuras exigem nova versão identificada; V1 deve permanecer preservado. A implementação futura deve usar documentação técnica, requisitos arquiteturais, testes de desenvolvimento e datasets específicos de calibração, com isolamento de contexto e sem incluir o fixture ou seus gold labels nos prompts de desenvolvimento. Esse isolamento não é declarado como comprovado retroativamente.

## Protocolo futuro, não executado

Comparar, com configurações congeladas e o mesmo holdout, a Estratégia A (política lexical/determinística de referência) e a Estratégia B (política híbrida experimental com NLI local). Não são definidos thresholds nesta etapa.

As métricas mínimas futuras deverão registrar numeradores e denominadores: accuracy agregada, balanced accuracy, precision/recall/F1 de `FULL`, F1 por classe, macro F1, falsos `FULL`, falsos `FULL` entre não `FULL`, falsos `NONE`, matriz de confusão, cobertura por requisito, detecção de contradições, abstenção, idioma, domínio, latência, CPU e memória. Métricas indefinidas devem ser explicitamente marcadas, nunca convertidas silenciosamente em zero.

Experimentos posteriores poderão medir chamadas externas evitadas, tokens de entrada/saída/cache/total, reutilização local, latência total e economia financeira quando houver custo confiável. `FULL`/`PARTIAL` não provam economia de tokens.

NLI não poderá autorizar sozinho `FULL` ou efeitos colaterais; contratos determinísticos permanecem autoridade para restrições críticas; evidência insuficiente deve permitir abstenção; a R7 permanece isolada e preservada. Calibração e critérios quantitativos de aceite deverão ser definidos antes da avaliação oficial.

## Proteção e uso do snapshot

- Caminho de referência escolhido antes da escrita: `C:\Projeto\audit\ai-dev-assistant\R8-EXPERIMENTAL-HOLDOUT-V1`.
- O diretório é uma cópia externa preservada com estrutura relativa e hashes em `SHA256SUMS.txt`.
- Se a criação falhar ou algum arquivo obrigatório estiver indisponível, o estado final será `FREEZE_INCOMPLETE` ou `BLOCKED_ENVIRONMENT`, sem declarar completude.
- O congelamento é lógico: identificação de versão, cópia preservada e verificação criptográfica. Não há declaração de imutabilidade física, ACL ou permissão especial.
- O snapshot inclui o presente manifesto, mas não inclui seu próprio hash dentro dele.

## Estado de versionamento Git

Mensagem proposta para autorização futura: `docs/test: freeze R8 experimental holdout v1`.

O futuro commit deverá ser seletivo e, no mínimo, considerar o manifesto B10 e os artefatos do benchmark já existentes quando autorizados: fixture, validador, teste estrutural e registros documentais B4/B5-B6/B8. A inclusão deve excluir alterações não relacionadas, arquivos compartilhados com outras etapas e qualquer trabalho alheio ao escopo. Preparar comandos seletivos não equivale a executá-los; nenhum comando de escrita do Git foi executado nesta etapa.

## Estado nesta formalização

- Aprovação metodológica experimental: **SIM**.
- Congelamento lógico local: **SIM**; snapshot externo criado e validado por comparação de conteúdo e SHA-256.
- Versionamento Git definitivo: **NÃO**.
- NLI implementado: **NÃO**.
- NLI executado: **NÃO**.
- R7 modificada: **NÃO**.
