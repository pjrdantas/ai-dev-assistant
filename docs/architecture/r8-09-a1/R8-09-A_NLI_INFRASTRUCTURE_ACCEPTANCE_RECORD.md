# R8-09-A — Registro de aceitação experimental da infraestrutura NLI

## Decisão humana registrada

Classificação: `NLI_INFRASTRUCTURE_ACCEPTED_WITH_DECLARED_LIMITATIONS`.

Esta aceitação encerra a fase de infraestrutura NLI somente para a continuidade do
desenvolvimento experimental. Não é autorização de produção, não altera a R7 e não
autoriza a integração do adapter ao fluxo operacional do produto.

## Escopo encerrado

Os resultados consolidados declarados para esta decisão são:

- modelo NLI local operacional em ambiente experimental;
- adapter experimental implementado;
- comunicação IPC e dispatcher centralizados validados;
- estabilidade observada em 1.000 requisições simuladas;
- dez testes específicos aprovados;
- recuperação ONNX real comprovada no laboratório F;
- equivalência operacional das classes previstas ao baseline em 12/12 casos;
- 10/12 acertos semânticos no smoke test autorizado;
- testes negativos de integridade aprovados;
- R7 preservada;
- benchmark experimental preservado.

Esta lista registra a base documental recebida para a decisão; não constitui nova
execução de testes nesta etapa.

## Limitações aceitas

- A combinação worker E/cwd E reproduz `MODEL_INTEGRITY_FAILURE`.
- A causa ambiental diferencial foi identificada, mas o mecanismo específico não foi
  totalmente esclarecido.
- D13 durante `session.run` permanece `NOT_PROVEN`.
- A verificação global de processos órfãos na R8-08-G permaneceu inconclusiva por
  acesso negado à consulta CIM.
- A ausência de processos órfãos não foi comprovada globalmente; somente os controles
  executados não os observaram.
- Permanecem divergências semânticas históricas em português.
- Modelo e adapter continuam experimentais.
- Redistribuição do modelo exige avaliação específica de licenciamento.
- Desempenho e consumo de memória em produção não foram validados.

## Regras de continuidade

O ambiente F permanece como referência experimental. A infraestrutura NLI não deve ser
modificada novamente sem necessidade comprovada e autorização específica. O motor
decisório descrito na especificação R8-09-A deve tratar qualquer falha operacional do
adapter como `UNAVAILABLE`/abstenção, nunca como evidência negativa ou autorização.

## Não decorrências

Este registro não:

- promove o modelo a componente de produção;
- autoriza calibração, benchmark, threshold tuning ou integração à R7;
- autoriza acesso aos casos ou gold labels do holdout congelado;
- altera contratos TypeScript, política híbrida existente ou arquitetura oficial;
- autoriza download, redistribuição ou persistência de novos artefatos.

