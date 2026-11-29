# R8-05-B4 — Manifesto do holdout corrigido

Status: **READY_FOR_HUMAN_REVIEW**. O dataset não está aprovado, não está congelado e não autoriza execução de NLI.

## Estatísticas

| Medida | Original R8-05-B3 | Corrigido R8-05-B4 |
|---|---:|---:|
| Casos | 100 | 100 |
| Idioma PT / EN | 50 / 50 | 50 / 50 |
| Adversariais | 48 | 46 |
| Requisitos por caso | exatamente 2 | variável; 3 casos atomizados para 3 requisitos |
| Requisitos totais | 200 | 204 |
| FULL / PARTIAL / NONE | 0 / 86 / 14 | 8 / 78 / 14 |
| Status de revisão | não existente | 100 `PENDING` |

As avaliações continuam limitadas a `SATISFIED`, `MISSING`, `CONTRADICTED` e `UNKNOWN`.
O agregado é `FULL` quando todos os requisitos são satisfeitos, `NONE` quando todos são
`UNKNOWN`, e `PARTIAL` nos demais casos. Contradição não é inferida de possibilidade e
satisfação não é inferida da mera ausência de contradição.

## Substituições de independência

- `pt-001` foi substituído por `java-record-compact-constructor`; o caso anterior repetia semanticamente R8-02-B `b13`.
- `pt-031` foi substituído por `kafka-header-correlation`; o caso anterior repetia o núcleo de R8-02-B `b29`.
- As substituições alteraram request, evidência, família e requisitos; não são apenas renomeações.
- Famílias continuam únicas. O detector estrutural compara pares request/evidence por similaridade lexical alta; isso é alarme, não prova de independência semântica.

## Atomização e correções de rótulo

- `pt-018-r1` foi separado em `code` (`SATISFIED`), `traceId` (`MISSING`) e ausência de stack trace (`CONTRADICTED`).
- `pt-034-r2` foi separado em payload original e headers de rastreio, ambos `CONTRADICTED`.
- `en-050-r2` foi separado em relatório assinado e ensaio de rollback, ambos `SATISFIED` na evidência proposta.
- Os casos questionados pelo B3 permanecem explícitos e ambíguos quando necessário: `pt-007-r2`, `pt-018-r1`, `pt-032-r1`, `pt-034-r2`, `pt-040-r2`, `pt-042-r2`, `en-035-r2`, `en-042-r1` e `en-050-r2`.
- Foram introduzidos oito FULL com evidência completa; rótulos não foram ajustados apenas para atingir uma distribuição.

## Validação e integridade

## Errata R8-05-B7

O manifesto anteriormente declarava `206` requisitos totais no estado histórico B4.
A contagem estrutural efetivamente verificada é `204`, conforme o fixture e o pacote
detalhado de adjudicação B4. A divergência decorre de uma inconsistência entre a
estatística resumida deste manifesto e os artefatos detalhados; não é uma alteração
retroativa dos rótulos históricos. Esta correção documental foi registrada em
2026-11-16 na etapa R8-05-B7. O checksum histórico do snapshot original permanece
preservado abaixo; novos hashes da aplicação B7 são registrados separadamente no
registro de reconciliação.

`vscode-extension/test/fixtures/experimental-nli/r8-05-b-validation.ts` verifica IDs,
pares request/evidence, famílias repetidas/legadas, templates quase idênticos
identificáveis, justificativas, assessments, agregados, contagens uniformes, cobertura
FULL, idioma/adversarial e status de revisão. São verificações estruturais: não provam
independência semântica verdadeira, ausência de paráfrases próximas ou ausência de
influência indireta da calibração. Isso exige revisão humana independente.

## Artefatos e hashes

- Dataset: `vscode-extension/test/fixtures/experimental-nli/r8-05-b-independent-holdout.ts`
- Validação: `vscode-extension/test/fixtures/experimental-nli/r8-05-b-validation.ts`
- Pacote de revisão: `docs/R8-05-B4_HUMAN_ADJUDICATION_REVIEW.md`

Hashes calculados em 2026-11-16:

| Arquivo | SHA-256 |
|---|---|
| Dataset | `75BD5D102A80FA101321F96FB853B6FE050B1404FE1295269B50087EBEB4093F` |
| Validação | `2BF23148416ADDB91AEBDD23138574C3D9F12BA5F2DC3452AD26A3584ED7E7E` |
| Pacote de revisão | `E7E6C73664A9E2FE8045B2F3B75B2FD28926E2124852F7C506E2C613CB7DA7AF` |

O fixture gold não é importado pelo adapter de inferência nem pela política híbrida.
Resultados e achados históricos dos benchmarks anteriores não foram alterados.
