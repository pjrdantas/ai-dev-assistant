# R8-09-A1 — Neural Model Registry

## Objetivo

Registrar modelos locais e suas limitações sem transformar o cadastro em autorização de
carregamento ou suporte de domínio.

## Registro mínimo

`modelId`, tipo, finalidade, revisão, formato, hashes, licença, idiomas, domínios
qualificados, memória, configuração de runtime, disponibilidade, limitações, origem e
estado de validação.

## Estado atual preservado

Embeddings MiniLM, NLI multilíngue experimental, ONNX Runtime, adapter, IPC e lifecycle
permanecem conforme R8-08. A classificação é
`NLI_INFRASTRUCTURE_ACCEPTED_WITH_DECLARED_LIMITATIONS`, não homologação integral.

Pendências: falha ambiental worker/cwd, cancelamento dentro de `session.run`, órfãos,
desempenho/memória representativos, licenciamento de redistribuição e segurança
operacional.

## Guardrails

- exact match antes de tokenizer, embedding e ONNX;
- uma sessão compartilhada e limites explícitos de concorrência;
- nenhum especialista carrega rede automaticamente;
- não baixar, treinar, quantizar ou instalar modelos nesta etapa;
- NLI não supera regras determinísticas;
- modelo multilíngue genérico não é presumido apto a COBOL, HLASM ou outra tecnologia;
- domínio qualificado e modelo disponível são dimensões distintas.

Modelos especializados futuros exigem benchmark próprio, licença verificável, segurança,
recursos, critérios de abstenção e homologação final antes da produção.

