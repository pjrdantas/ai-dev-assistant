# R8-09-A1 — Experimental Evaluation Strategy

## Princípios

O holdout `R8-EXPERIMENTAL-HOLDOUT-V1` permanece intocado e não será usado para escolher
domínios, thresholds, regras ou modelos. Não criar datasets nesta etapa. A avaliação
futura deve separar desenvolvimento, calibração e avaliação final, com adjudicação e
proveniência declaradas.

## Datasets futuros

Datasets independentes para routing, out-of-domain, composição multidomínio e cada
especialista G1; depois G2. Devem incluir versões, idioma, domínio, tarefa, requisitos,
gold, evidência e casos ambíguos. Casos fora de escopo não podem ser removidos para
melhorar métricas.

## Métricas

Routing: accuracy, precision/recall por domínio, multi-label precision/recall, falsa
aceitação e rejeição, abstenção. Decisão: accuracy, balanced accuracy, macro F1, FULL
precision/recall, false FULL/NONE, cobertura por requisito, contradições e segurança de
subconjunto. Segurança: reutilização indevida, fora de escopo e ação não autorizada.
Operação: cold/warm start, latência, CPU, RSS, inferências e recursos por modelo.
Tokens: chamadas externas efetivas, input/output/cache, tokens economizados e custo
observável. Sempre registrar numerador, denominador e motivo de métrica indefinida; não
afirmar economia sem medição real.

## Gates

Nenhum resultado experimental habilita produção sozinho. Antes da integração há gate de
qualificação por capacidade, revisão humana, segurança, licença, desempenho, memória,
abstenção e homologação final da infraestrutura neural.

