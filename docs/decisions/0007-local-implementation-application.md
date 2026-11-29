# ADR 0007 — Aplicação local determinística de planos aprovados

## Decisão vigente

O planejador é sem efeitos colaterais. Uma solução FULL aceita pode fornecer evidência, mas só um plano compatível READY_TO_APPLY e confirmado separadamente permite criar arquivos Java e testes novos do piloto. O host conserva a identidade da prévia e revalida Trust, workspace único, fingerprint, snapshot de pom.xml/estrutura, conflitos, caminhos reais e junctions antes de aplicar WorkspaceEdit. Falhas são reportadas por arquivo. A execução não promete atomicidade ou rollback e não sobrescreve arquivos.

O produto não edita arquivos preexistentes ou pom.xml pelo piloto, não altera dependências, não roda comandos arbitrários e não cria cópias, workspaces alternativos ou staging. O HUMAN escolhe o workspace. Consultar os controles e critérios de [implementação local](../architecture.md#implementação-local-e-segurança).

Uma solicitação explícita de executar testes pode oferecer mvn test independentemente de FULL/PARTIAL/NONE, com autorização e revalidação próprias. Aplicação e execução são independentes, inclusive quando os arquivos já existem. Sucesso Maven requer evidência de execução JUnit/Surefire. Ver [Operação](../operations.md).
