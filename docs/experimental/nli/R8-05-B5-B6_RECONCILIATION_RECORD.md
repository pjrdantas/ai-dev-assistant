# R8-05-B5/B6 — Registro de reconciliação aplicado na R8-05-B7

## Identificação e escopo

- Projeto: AI Dev Assistant.
- Extensão: `vscode-extension`, versão `0.1.15-dev.1`.
- Branch: `feature/token-economy-optimization`.
- Etapa: R8-05-B7, aplicação controlada das adjudicações aprovadas.
- Natureza: holdout experimental, não aprovado e não congelado.
- Nenhum NLI, Copilot, Maven, MongoDB, embedding ou VSIX foi executado.

## Estado histórico B4 e proveniência

O estado estrutural verificado antes da aplicação foi de 100 casos, 50 PT, 50 EN,
204 requisitos, 48 `SATISFIED`, 57 `MISSING`, 62 `CONTRADICTED`, 37 `UNKNOWN` e
agregados 8/78/14 (`FULL`/`PARTIAL`/`NONE`). O manifesto B4 continha uma declaração
resumida incorreta de 206 requisitos. A fixture e o pacote de adjudicação detalhado
confirmam 204; a errata foi registrada no manifesto B4 sem reescrever hashes
históricos.

## Decisões humanas aprovadas e mudança aplicada

As decisões abaixo são **DECISÃO HUMANA APROVADA** e foram aplicadas somente no
fixture. O texto e as justificativas foram reconstruídos a partir da evidência literal
do pacote B4; não foram introduzidos comportamentos externos.

- Lote 1: `pt-005-r2` MISSING→CONTRADICTED; `pt-007-r1` MISSING→CONTRADICTED;
  `pt-008-r1` SATISFIED→MISSING.
- Lote 2: `pt-016-r2` SATISFIED→UNKNOWN; `pt-017-r1` MISSING→CONTRADICTED;
  `pt-020` atomizado em limite de 10/min SATISFIED, por usuário CONTRADICTED e HTTP 429 CONTRADICTED.
- Lote 3: `pt-021` atomizado em HTTP 202 CONTRADICTED, `jobId` MISSING e estado via GET MISSING;
  `pt-027-r1` SATISFIED→UNKNOWN; `pt-029-r2` MISSING→CONTRADICTED.
- Lote 4: `pt-033-r1` CONTRADICTED→MISSING; `pt-036-r2` MISSING→CONTRADICTED;
  `pt-037-r2` removido; `pt-038-r2` MISSING→CONTRADICTED; `pt-040-r1` MISSING→CONTRADICTED;
  `pt-040-r2` UNKNOWN→CONTRADICTED.
- Lote 5: `pt-041-r2` removido; `pt-042-r2` UNKNOWN→MISSING; `pt-048` consolidado em um UNKNOWN;
  `pt-050-r1` CONTRADICTED→UNKNOWN; `pt-050-r2` atomizado em opcionalidade UNKNOWN e posição final CONTRADICTED.
- Lote 6: `en-005-r1` SATISFIED→UNKNOWN; `en-008-r2` CONTRADICTED→UNKNOWN;
  `en-009-r1` MISSING→CONTRADICTED; `en-010-r1` MISSING→CONTRADICTED.
- Lote 7: `en-011` atomizado em limiar UNKNOWN, rejeição antes do buffer CONTRADICTED e HTTP 413 CONTRADICTED;
  `en-014` atomizado em seleção UNKNOWN, bloqueio MISSING e não espera MISSING;
  `en-016-r1/r2` e `en-020-r1/r2` MISSING→CONTRADICTED.
- Lote 8: `en-022-r1` CONTRADICTED→UNKNOWN; `en-024-r2` removido;
  `en-025-r1` SATISFIED→CONTRADICTED; `en-027-r2` MISSING→CONTRADICTED;
  `en-030` consolidado em um UNKNOWN.
- Lote 9: `en-034-r1` MISSING→CONTRADICTED; `en-035-r1` UNKNOWN→SATISFIED apenas para settlement único;
  `en-035-r2` MISSING→CONTRADICTED; `en-036-r1/r2` MISSING→CONTRADICTED;
  `en-038-r1` CONTRADICTED→UNKNOWN.
- Lote 10: `en-042-r1` SATISFIED→MISSING e requisito temporal UNKNOWN;
  `en-044-r1` CONTRADICTED→UNKNOWN; `en-045-r1` SATISFIED→UNKNOWN;
  `en-046-r2` MISSING→CONTRADICTED; `en-050-r2/r3` SATISFIED→UNKNOWN e requisito temporal UNKNOWN;
  agregado `en-050` FULL→PARTIAL.

## Decisão B6 aprovada

`pt-031-r1` permanece SATISFIED, `pt-031-r2` passa a UNKNOWN e o agregado passa a
PARTIAL. A evidência textual comprova inclusão do `correlationId` pelo produtor e
encaminhamento de ausentes para DLQ, mas não prova inequivocamente a precedência sobre
o processamento de negócio. Não foi acrescentado requisito temporal separado.

`pt-025` foi preservado com r1/r2/r3 SATISFIED e FULL. Isso é **EVIDÊNCIA TEXTUAL**
da sequência descrita, não **PROVA OPERACIONAL** de execução SQL.

`pt-041` foi preservado conforme B5: somente r1 MISSING, agregado PARTIAL pela rubrica
histórica B4. A política experimental futura não foi aplicada.

## Agregação gold

Foi preservada a regra histórica B4: todos SATISFIED→FULL, todos UNKNOWN→NONE e
demais combinações→PARTIAL. Foram aplicadas as mudanças derivadas: `en-022`→NONE,
`en-050`→PARTIAL e `pt-031`→PARTIAL. `requirementCoveragePoc.ts`, `hybridPolicy.ts`
e `contracts.ts` não foram alterados.

## Contagens e validação

Após a aplicação, foram verificados 100 casos, 50/50 idiomas, 206 requisitos,
agregados 6 FULL, 79 PARTIAL e 15 NONE. A contagem individual observada foi
40 SATISFIED, 41 MISSING, 78 CONTRADICTED e 47 UNKNOWN, divergindo da referência de
aceite 39/43/77/47. A divergência foi preservada e não ajustada artificialmente;
requer nova reconciliação antes de considerar o dataset validado.

**RESULTADO DE TESTE:** `git diff --check` executado sem erro de whitespace.
O teste Node específico não foi executado nesta etapa porque os artefatos compilados
existentes em `vscode-extension/out` estão sujeitos ao bloqueio `EPERM` documentado no
manifesto B4; nenhum serviço externo foi iniciado. Portanto, o dataset permanece
**NÃO VALIDADO**.

## Hashes

Hashes históricos B4 preservados: fixture `75BD5D102A80FA101321F96FB853B6FE050B1404FE1295269B50087EBEB4093F`;
validação `2BF23148416ADDB91AEBDD23138574C3D9F12BA5F2DC3452AD26A3584ED7E7E`;
manifesto B4 `BE84430B299BC55A4DB032A336B62B0DF5EEB6ACE5D22E5CCD74B8A7A0FC7646`.

Hashes posteriores B7: fixture `1DD9B229E28A19DD610018C60980131F0302065EC97D0A28A0E5E5C4DC47CE06`;
validação inalterada `2BF23148416ADDB91AEBDD23138574C3D9F12BA5F2DC3452AD26A3584ED7E7E`;
manifesto B4 `42F641259161597EF26EE0177ED06B0C2BE0C6BA747F8974873D20316DD24CA1`.

## Classificação de proveniência

- **DECISÃO HUMANA APROVADA:** lista B5 e decisão B6 de `pt-031` acima.
- **MUDANÇA APLICADA:** fixture do holdout e errata documental B4.
- **PROPOSTA NÃO APROVADA:** demais propostas arquiteturais/políticas B6.
- **EVIDÊNCIA TEXTUAL:** requests, evidence e justificativas do fixture.
- **PROVA OPERACIONAL:** não obtida nesta etapa.
- **RESULTADO DE TESTE:** somente `git diff --check`; teste Node bloqueado por ambiente.

## Integridade arquitetural e pendências

R7, Copilot, MongoDB, NLI, ONNX, embeddings, thresholds, Maven, contratos e política
produtiva não foram modificados. O holdout não está aprovado nem congelado. Permanecem
pendentes a divergência 40/41/77/48 versus 39/43/77/47, a validação executável sem
EPERM e as propostas B6 não aprovadas sobre política agregadora, critérios de evidência
e implementação NLI.

---

# R8-05-B7-B — Addendum de correção controlada

## Preflight e hashes

Branch `feature/token-economy-optimization` e versão `0.1.15-dev.1` foram confirmadas.
O fixture continha 100 casos, 50 PT, 50 EN, 206 requisitos e IDs únicos. O hash
anterior do fixture era `1DD9B229E28A19DD610018C60980131F0302065EC97D0A28A0E5E5C4DC47CE06`.
O registro, o fixture e os demais arquivos já tinham alterações preexistentes; nenhum
reset, limpeza, restore ou descarte foi executado. Foram consultados a especificação,
arquitetura, roadmap, ADRs 0001/0002, manifesto B4, adjudicação B4 e o registro B5/B6.

## Seis correções aplicadas

| Caso | Antes | Depois | Verificação da decisão B5 |
|---|---:|---:|---|
| `pt-008-r2` | MISSING | CONTRADICTED | `Thread.sleep(1000)` é espera real. |
| `pt-027-r2` | CONTRADICTED | MISSING | `SERIALIZABLE` não aparece; ausência não é conflito afirmativo. |
| `pt-040-r1` | MISSING | CONTRADICTED | Não há verificação de caminho dentro de `base_dir`. |
| `en-005-r1` | SATISFIED | UNKNOWN | `allOf(...).join()` não comprova execução bem-sucedida. |
| `en-005-r2` | UNKNOWN | MISSING | Não há caminho de cancelamento. |
| `en-034-r2` | CONTRADICTED | MISSING | Não há variantes nem tratamento separado. |
| `en-046-r1` | CONTRADICTED | MISSING | Não há comportamento de foco/teclado demonstrado. |

Nenhum request, evidence, texto, ID, justificativa ou assessment fora das seis linhas
foi alterado.

## Diagnóstico de `pt-020`

O fixture mantém três requisitos na ordem atual: por usuário = `CONTRADICTED` (a
evidência diz por IP), janela de 10/min = `SATISFIED`, e resposta 429 = `CONTRADICTED`
(a evidência diz 503). A divergência `CONTRADICTED / SATISFIED / CONTRADICTED` contra a
enumeração B5 `SATISFIED / CONTRADICTED / CONTRADICTED` é somente de ordenação textual;
as associações semânticas, IDs e evidência estão corretos. Classificação: A. Não
reordenar nem modificar `pt-020` sem nova autorização.

## Contagens e integridade

| Indicador | Antes | Depois | Esperado |
|---|---:|---:|---:|
| Casos | 100 | 100 | 100 |
| PT / EN | 50 / 50 | 50 / 50 | 50 / 50 |
| Requisitos | 206 | 206 | 206 |
| SATISFIED / MISSING / CONTRADICTED / UNKNOWN | 40 / 41 / 78 / 47 | 39 / 43 / 77 / 47 | 39 / 43 / 77 / 47 |
| FULL / PARTIAL / NONE | 6 / 79 / 15 | 6 / 79 / 15 | 6 / 79 / 15 |

Foram preservados `pt-025` FULL, `pt-031` PARTIAL, `pt-041` PARTIAL, `en-022` NONE e
`en-050` PARTIAL, além da rubrica gold B4. O fixture atual possui 47 casos
`adversarial`; os 46 do manifesto são o snapshot histórico B4. A referência UNKNOWN 48
do registro anterior era documental e foi corrigida aqui para 47, sem alterar documentos
históricos. A diferença adversarial 46/47 permanece pendente como divergência histórica
de metadado; não houve evidência de alteração indevida de família/categoria.

## Validação, hashes e situação

Foi executada importação direta do fixture TypeScript com stripping de tipos do Node,
confirmando contagens, idiomas, IDs, estados afetados e `pt-020`. `git diff --check`
foi executado sem erro. O teste Node oficial não foi executado: `vscode-extension/out`
contém artefatos de snapshot anterior e não validaria o TypeScript atual sem compilação;
o compilador TypeScript do lockfile não está disponível localmente. `npm test` não foi
repetido porque limpa `out` e permanece sujeito ao EPERM documentado. Nenhum NLI, ONNX,
embedding, MongoDB, Copilot, Maven ou VSIX foi iniciado.

- Hash final do fixture: `BA409D9F1FB43950DEF189A2CA6E0F8E9C3BB92D278556050F1A958D065A666D`.
- Hash final deste registro: calculado após a escrita e reportado na entrega, sem inserção
  no próprio arquivo para evitar autorreferência.
- Arquivos modificados nesta etapa: este registro e o fixture do holdout; nenhum outro.

Pendências: teste oficial após compilação isolada, divergência histórica adversarial,
diagnóstico de ordenação de `pt-020` sem reordenação e aprovação/congelamento humano.

**Estado final: `COMPLETED_WITH_VALIDATION_BLOCKERS`**. As seis correções B5 foram
aplicadas exatamente; isso não aprova nem congela o holdout.

