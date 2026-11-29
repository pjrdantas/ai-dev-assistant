# R8-09-A1 — Hybrid Decision Engine Delta

## Relação com R8-09-A

Este documento é delta, não cópia nem substituto de
`R8-09-A_HYBRID_DECISION_ENGINE_SPECIFICATION.md`. R8-09-A permanece a base da decisão
por requisito; A1 adiciona especialização, routing e composição multidomínio.

## Regras preservadas e refinadas

`S/M/U/C`, severidade de contradição, qualidade de evidência, risco de efeito colateral,
`NONE/SUBSET/COMPLETE`, `FULL/PARTIAL/NONE` e `ALLOW/RESTRICT/BLOCK` permanecem.

`FULL` exige todos os requisitos obrigatórios satisfeitos, evidência suficiente,
dependências verificadas, ausência de contradição crítica e capacidades qualificadas.
Opcionais ausentes podem permanecer como residuais explícitos sem ampliar o escopo.
`PARTIAL` só é público quando o subconjunto é independente, relevante e seguro. Caso
contrário, `NONE` ou `UNKNOWN` é preferível.

Roteamento, registro e NLI são evidências auxiliares. Selecionar especialista, ter
`SUPPORTED` ou obter `ENTAILMENT` não equivale a satisfazer requisito. Reutilização de
conhecimento e execução são autorizações independentes.

## Composição multidomínio

O agregador deve manter ID de requisito, responsável, colaboradores, dependências,
evidências, conflito e residual. Não deve contar duas vezes a mesma evidência nem
assumir independência entre requisitos de domínios distintos.

## Contratos futuros, sem alteração nesta etapa

Os contratos TypeScript atuais não são modificados. R8-09-B deverá definir tipos
compatíveis para routing, capability qualification, specialist result, dependency
assessment e decision trace, além de adapters de legado e migração incremental.

