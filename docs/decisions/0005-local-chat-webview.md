# ADR 0005 — Chat local em WebviewView

## Decisão vigente

Preservar aiDevAssistant.view, implementada com WebviewViewProvider, sem migração ou ampliação. A publicação da superfície existente no VSIX desta fase foi autorizada pela alternativa A do [ADS-003](../ads-003-architecture-decision-register.md), encerrado com os oito critérios atendidos e GUARDIAN APROVADO. O aceite operacional cobre os cenários confirmados. O ADR não autoriza outra superfície ou R9.

A apresentação usa LocalMemoryService pelo Extension Host, sem acesso direto a MongoDB, ONNX ou LLM. O histórico visual é volátil e separado por workspace. A central administrativa continua nativa. CSP sem recursos remotos, nonce, localResourceRoots vazio, Markdown restrito e escape protegem a superfície. O host valida tipo, tamanho, correlação, estado e workspace.

FULL pode ser aceito localmente. PARTIAL e NONE podem ser encaminhados explicitamente. Preservar RESULT_READY → ACCEPTED → FORWARDING → FORWARD_RESULT quando aplicável, com falha e cancelamento. Encaminhamento usa o resultado local sem nova consulta. As permissões do pedido não são ampliadas por uma resposta recuperada. Escrita e comandos exigem autorizações próprias. Ver [ADR 0004](0004-copilot-cli-forwarding.md) e [ADR 0007](0007-local-implementation-application.md).
