# ADS-003 - Architecture Decision Register

**Task ID:** ADS-003  
**Authority:** decisões aprovadas pelo HUMAN  
**Status:** `CLOSED` para o gate de apresentação; arquitetura especializada `EXPERIMENTAL_ONLY`

## Autoridade e escopo

Este registro é a referência única para decisões ADS-003. A especificação do produto,
a arquitetura e os ADRs aceitos continuam normativos para seus próprios assuntos. A
aceitação R8-09-A1 não certifica produção nem inicia implementação. O ADR 0008 permanece
`PROPOSED`.

## Decisões vigentes

### ADS-D001 — Aceitação experimental

R8-09-A1 é aceita somente como direção arquitetural experimental. Não autoriza Router,
Registry, especialistas, novos adapters ou integração produtiva.

### ADS-D002 — Preservação da WebView

O estado anterior de preservação temporária foi supersedido pela decisão ADS-D003.

### ADS-D003 — Gate de arquitetura de apresentação

HUMAN selecionou a alternativa A: preservar e publicar somente a WebviewView existente
no escopo do ADR 0005, sem migração, ampliação ou nova superfície. O gate foi encerrado
após atendimento dos oito critérios e parecer independente GUARDIAN APROVADO. O Custom
Agent, o seletor de modelos e as ferramentas nativas do Copilot permanecem preservados.
R9 continua suspensa. A decisão não autoriza mudanças futuras na apresentação.

### ADS-D004 — Evolução documental do núcleo isolado

Qualquer evolução futura do núcleo depende da validação ADS-004-R1 e de autorização
HUMAN específica. Não há contratos R8-09-B aprovados ou vigentes; os rascunhos foram
removidos após a consolidação documental. Uma autorização futura deverá delimitar
contratos, invariantes e matriz decisória sem dependência de VS Code/WebView, Copilot,
MongoDB, ONNX Runtime, IPC ou apresentação.

### ADS-D005 — Bloqueio de integração produtiva

A integração especializada em produção permanece bloqueada até que sejam aprovados
contratos, implementação experimental controlada, avaliação independente, qualificação
individual, homologação neural, validações de segurança/desempenho/economia e autorização
HUMAN final. Nenhuma dessas condições é concedida por este registro.

### ADS-D006 — Qualificação individual

Cadastro, documentação ou seleção de especialista não equivale a suporte operacional.
Cada subcapacidade, versão e escopo tecnológico exige qualificação própria. G1 permanece
desabilitado; G2 continua planejado; G3 depende de necessidade e gate próprios.

## Estado da arquitetura experimental

R8-09-A1 permanece restrita ao escopo experimental e não implementada em produção.
R9 e evolução NLI estão suspensos por decisão HUMAN. A infraestrutura NLI não tem
qualificação de produção. Permanecem sem comprovação suficiente: cancelamento durante
`session.run`, verificação global de processos órfãos, diferenças ambientais worker/cwd,
licença de redistribuição, desempenho e consumo de memória representativos.

Os sete documentos R8-09-A1, o ADR 0008 proposto, dez diagramas SVG e o manifesto
`SHA256SUMS.txt` compõem o pacote protegido de 19 arquivos; o manifesto contém 18 hashes
dos componentes, sem hash próprio. A verificação local registrada foi 18/18 hashes
correspondentes. Os documentos R8-09-A de especificação e aceite NLI são referências
externas ao pacote protegido e não alteram o status experimental.

## Achado documental pendente

ADS-004-F-001 foi corrigido documentalmente; a validação independente GUARDIAN permanece
pendente. O risco residual é divergência do inventário ou interpretação do hash local
como autenticação externa.

## Limites

Esta consolidação alterou somente documentos dentro do repositório. Código, dependências,
VSIX, MongoDB e componentes protegidos pelo manifesto SHA-256 não foram alterados.
Nenhum teste, build, experimento, commit ou publicação foi executado.