# R8-05-B8-B6 — Relatório de aplicação e validação do substituto

## 1. Preflight

- Branch confirmada: `feature/token-economy-optimization`.
- Versão confirmada: `0.1.15-dev.1`.
- O workspace já possuía alterações e arquivos não rastreados preexistentes; eles foram preservados.
- Snapshot anterior do fixture: 100 casos, 50 PT/50 EN, 206 requisitos, 39/43/77/47 (`SATISFIED`/`MISSING`/`CONTRADICTED`/`UNKNOWN`), 6/79/15 (`FULL`/`PARTIAL`/`NONE`), 47 adversariais, 30 sinalizados e 100 `PENDING`.
- SHA-256 antes da escrita: fixture `BA409D9F1FB43950DEF189A2CA6E0F8E9C3BB92D278556050F1A958D065A666D`; validador `2BF231484C16ADDB91AEBDD23138574C3D9F12BA5F2DC3452AD26A3584ED7E7E`; teste estrutural `58E0EB20C08E9428535C12E8C6D656741F3B3FDF12F8AB28510F505DD317F41A`; registro B5/B6 `4B94187EA53D722FDD305659736CEF1C709D501C3043792FC8CF708F6122128A`.
- `pt-017` original tinha dois requisitos, um `CONTRADICTED`, um `SATISFIED` e agregado `PARTIAL`.
- O formato aceito é string; `pt-017-sub-B-v1` deriva `r8-05-b-pt-017-sub-B-v1` e quatro IDs `...-r1` a `...-r4`, sem alterar o contrato.
- O validador e o teste foram inspecionados. Não foi necessária alteração no teste: os cinco casos autorizados de requisito único permanecem inalterados.

## 2. Verificação direcionada de sobreposição

Foram consultados diretamente `r8-01-requirement-corpus.ts`, `r8-02-b-generalization-corpus.ts`, `experimental-nli/datasets.ts`, o fixture R8-05-B e a avaliação R8-04. A revisão procurou PostgreSQL, reservas, salas, intervalos/ranges, `EXCLUDE`, sobreposição, constraints, predicados condicionais, cancelamento e famílias reutilizadas.

Não foi encontrado caso materialmente equivalente à combinação proposta: constraint de exclusão PostgreSQL, igualdade de sala, sobreposição temporal e filtro `CONFIRMED`. Foram registrados como adjacências, não equivalências, `pt-023` (`sql-soft-delete-uniqueness`, unicidade global versus arquivado), os casos R8-02-B de `UNIQUE`/`CHECK` e os pares R8-04 de `INNER JOIN`; nenhum reutiliza a família ou o contrato temporal da proposta. A família `sql-partial-exclusion-constraint-confirmed-bookings` é nova e única no holdout.

Limitações: a auditoria foi textual e material, não executou embeddings, ONNX, NLI, SQL, banco ou pontuação contra gold labels. Conhecimento comum de PostgreSQL não foi tratado como contaminação automática. A independência semântica final continua sujeita a revisão humana.

## 3. Decisão humana aprovada

Esta aplicação usa a aprovação explícita do usuário nesta conversa da alternativa B aperfeiçoada para substituir `pt-017`. As decisões preservadas incluem `pt-001`/b13, `pt-020`/b10, `pt-031`/b29, `en-017` com ressalva, `en-019`/b29-b30, `en-020`/pt-031 e `en-042`/en-050 com ressalva, além de `pt-025`, `pt-031`, `pt-041`, `en-022`, `en-050`, os 47 `UNKNOWN` e as demais adjudicações B5/B6.

## 4. Caso original preservado

O caso removido do conjunto ativo foi preservado integralmente no histórico B4/B5/B6: `pt-017`, REST condicional de ETag, request `GET /catalog ... 304 ... 200`, evidence `GET /catalog sempre retorna 200 com o corpo completo`, família `rest-conditional-etag`, metadados adversarial e revisão, requisitos `pt-017-r1` (`CONTRADICTED`, 304 ausente/sempre 200) e `pt-017-r2` (`SATISFIED`, caminho 200), justificativas e agregado `PARTIAL`. O snapshot anterior do fixture é identificado pelo hash acima. Nenhum registro histórico foi sobrescrito.

## 5. Substituto aplicado e adjudicações

Foi retirado exclusivamente `pt-017` e inserido exclusivamente `pt-017-sub-B-v1`, mantendo a posição lógica, os outros 99 casos e `reviewStatus: PENDING`. O domínio é SQL, a família é nova, o caso é adversarial e requer revisão humana.

| Requisito | Assessment | Justificativa aprovada |
|---|---|---|
| Impedir sobreposição na mesma sala | SATISFIED | `room_id WITH =` e `booking_period WITH &&` sob `status = 'CONFIRMED'`. |
| Permitir salas diferentes | SATISFIED | Salas diferentes não satisfazem a igualdade da exclusão. |
| Canceladas não bloquearem | SATISFIED | O predicado condicional inclui somente `CONFIRMED`. |
| Usar constraint condicional de sala, intervalo e status | SATISFIED | `EXCLUDE USING gist` explicita operadores, intervalo e predicado. |

Não foi executado o SQL; as classificações representam satisfação textual, não prova operacional, desempenho ou garantia de produção.

## 6. Contagens antes/depois

| Indicador | Antes | Depois |
|---|---:|---:|
| Casos | 100 | 100 |
| PT / EN | 50 / 50 | 50 / 50 |
| Requisitos | 206 | 208 |
| SATISFIED / MISSING / CONTRADICTED / UNKNOWN | 39 / 43 / 77 / 47 | 42 / 43 / 76 / 47 |
| FULL / PARTIAL / NONE | 6 / 79 / 15 | 7 / 78 / 15 |
| Adversariais | 47 | 47 |
| Sinalizados (`humanReviewRequired`) | 30 | 31 |
| Registros `PENDING` | 100 | 100 |

Domínios antes: `java` 18, `rest` 16, `sql` 14, `kafka` 13, `python` 13, `typescript` 10, `general` 9, `cobol` 7. Depois: `java` 18, `rest` 15, `sql` 15, `kafka` 13, `python` 13, `typescript` 10, `general` 9, `cobol` 7. Famílias: 100 antes e 100 depois, todas únicas. Quantidade de requisitos: quatro novos no caso substituto; os cinco casos autorizados de requisito único e os demais casos permanecem inalterados.

## 7. Reconciliação metodológica

As listas B5/B6 são decisões humanas aprovadas; este documento registra aplicação técnica e parecer do Codex, não nova aprovação. A manutenção de `pt-031` em comparação com b29 permanece aprovada, enquanto sua insuficiência temporal continua `UNKNOWN`. As ressalvas de `en-017` e `en-042`/`en-050` foram preservadas. Na amostra de controle B8-B5, evidência incompleta/contraditória, possível erro de adjudicação e limitação metodológica não foram colapsados; nenhum gold label adicional foi alterado.

## 8. Testes específicos

Comandos autorizados e resultados efetivos:

1. `& .\\node_modules\\.bin\\tsc.cmd --noEmit -p .` — exit code `0`.
2. Compilação isolada dos três arquivos com `tsc.cmd --ignoreConfig ...` — exit code `0`.
3. `node "$tempRoot\\test\\r8-05-b-independent-holdout.test.js"` — 3 testes, 3 PASS, exit code `0`.

Artefatos temporários: `C:\\Users\\pjr_d\\AppData\\Local\\Temp\\r8-05-b8-b6-034f7e990472459982588a48d14b1af2`.

Não foram executados `npm test`, `npm run compile`, NLI, ONNX, embeddings, MongoDB, SQL, Maven, Copilot ou VSIX. Nenhuma dependência foi instalada e `vscode-extension/out` não foi apagado ou sobrescrito.

## 9. Integridade e hashes finais

O teste estrutural e o validador não foram modificados. Os 99 casos restantes, os IDs, as famílias, os `UNKNOWN`, os estados `PENDING` e a R7 foram comparados ao preflight. `git diff --check` foi executado. Hashes finais:

- Fixture: `5F2CE86C33DD0EA7FF8E4F3C8E29FB7CC5CFB71C0C801742E33B935B69B3E367`.
- Validador: `2BF231484C16ADDB91AEBDD23138574C3D9F12BA5F2DC3452AD26A3584ED7E7E`.
- Teste estrutural: `58E0EB20C08E9428535C12E8C6D656741F3B3FDF12F8AB28510F505DD317F41A`.
- Registro B5/B6: `4B94187EA53D722FDD305659736CEF1C709D501C3043792FC8CF708F6122128A`.
- Registro desta substituição: calculado após a escrita e reportado na entrega; não é inserido no próprio documento.

## 10. Limitações e estado final

- Holdout aprovado: NÃO.
- Holdout congelado: NÃO.
- NLI executado: NÃO.
- Commit/push: NÃO.
- R7, contratos de produção, thresholds, `requirementCoveragePoc.ts` e `hybridPolicy.ts`: não modificados.
- Classificação final: `REPLACEMENT_APPLIED_AND_VALIDATED`.

