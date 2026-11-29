# ADS-003 — R8-09-A1 Experimental Acceptance Record

**Task ID:** ADS-003
**Refinement:** ADS-003-R1
**Escopo:** R8-09-A1 / Architecture Governance
**Classificação:** `ARCHITECTURE_GOVERNANCE_READY_WITH_LIMITATIONS`
**Aceitação:** experimental, não produtiva
**Baseline:** `feature/token-economy-optimization` / `5be722877bdb2fe6bdfed327b3bde7a72ebbf98c` / `0.1.15-dev.1`
**SHA-256 anterior deste documento:** `8BE153E3A7F06058D8B8CC42EFC8C2F7D87BC8EDD623C1EA1471C3DE6F3FE688`

**Vigência:** este documento registra o estado do aceite experimental R8-09-A1 naquele recorte. Decisões HUMAN posteriores fecharam o Presentation Architecture Gate pela alternativa A e autorizaram publicar somente a `WebviewView` existente no escopo do ADR 0005. O estado atual está no [registro ADS-003](../../ads-003-architecture-decision-register.md), no [gate de apresentação](../../ads-003-architecture-decision-register.md) e no ADR 0005; as referências abaixo a gate aberto são históricas.

## 1. Decisão de aceitação

O HUMAN aceita R8-09-A1 como direção arquitetural experimental do AI DEV ASSISTANT.
Esta decisão não certifica a arquitetura, não habilita produção e não inicia
R8-09-B.

O estado histórico da entrega é preservado como:

`SPECIALIZED_DOMAIN_ARCHITECTURE_READY_WITH_DECLARED_LIMITATIONS`

O produto continua sendo um único VSIX, com GitHub Copilot e model picker nativo como
única IA externa. A especialização permanece local, declarativa, qualificada por
capacidade e sujeita a gates.

## 2. Evidência de artefatos

O conjunto histórico de R8-09-A1 contém exatamente 19 artefatos:

- 7 documentos R8-09-A1;
- 1 ADR 0008 proposto;
- 10 diagramas SVG;
- 1 manifesto `SHA256SUMS.txt`.

Os dois documentos R8-09-A abaixo são referências externas ao pacote e não integram
essa contagem:

- `docs/architecture/r8-09-a1/R8-09-A_HYBRID_DECISION_ENGINE_SPECIFICATION.md`;
- `docs/architecture/r8-09-a1/R8-09-A_NLI_INFRASTRUCTURE_ACCEPTANCE_RECORD.md`.

O manifesto
`docs/architecture/r8-09-a1/diagrams/SHA256SUMS.txt` contém 18 entradas verificáveis:

- os 7 documentos R8-09-A1;
- o ADR 0008 proposto;
- dez SVGs.

O manifesto não contém seu próprio hash.

Na verificação read-only desta tarefa, as 18/18 entradas corresponderam aos SHA-256
registrados. Os dez SVGs estão presentes e correspondem às entradas do manifesto.
Isso confirma integridade de conteúdo contra o manifesto local; não comprova
autenticidade criptográfica externa do manifesto.

A qualidade visual dos SVGs não foi verificada nesta tarefa. A validade estrutural
histórica registrada para os 10/10 SVGs é preservada como evidência anterior, não como
nova execução.

## 3. Conteúdo aceito e limites

Foram aceitos documentalmente, em caráter experimental:

- Domain Intelligence Router;
- Domain Specialist Registry;
- contrato comum de especialista;
- Neural Model Registry;
- composição multidomínio;
- refinamentos do Hybrid Decision Engine;
- estratégia de avaliação independente;
- roadmap experimental de evolução.

Nenhum desses elementos foi implementado por R8-09-A1. A especificação não altera
contratos TypeScript, schemas MongoDB, R7, adapter NLI, IPC, WebView ou a superfície
do VSIX.

## 4. Governança e condição de avanço

R8-09-A1 é aceita exclusivamente em escopo experimental. O ADR 0008 permanece
`PROPOSED`; sua condição de avanço deve ser interpretada à luz da contenção
ADS-D001–ADS-D006 e não lhe atribui autoridade normativa. Nenhuma regra de
`AGENTS.md` ou ADR aceito é revogada ou contornada.

No recorte deste aceite, o Presentation Architecture Gate estava `OPEN` e a WebView
permanecia congelada. A decisão HUMAN posterior fechou o gate para publicação da view
existente, sem migração ou ampliação. Integração produtiva especializada e R9 continuam
bloqueadas.

A evolução documental isolada do núcleo poderá ocorrer somente após a validação da
ADS-004-R1 e nova autorização humana específica. Isso não inicia R8-09-B.

## 5. Especialistas e qualificação

### G1 — Enterprise Intelligence

Java, Angular, Mainframe com suas subcapacidades, Product Owner, Project Management,
User Experience e Quality Assurance.

### G2 — Cloud & Modern Development

Python, Node.js, Go e Terraform permanecem planejados.

### G3 — On-Demand Intelligence

Novos especialistas somente sob demanda, mediante proposta de escopo, evidências,
licenciamento, risco, qualificação e decisão humana.

Os sete especialistas G1 estão especificados e os quatro G2 estão planejados. Isso
não constitui qualificação operacional. Cada especialista deve ser qualificado
individualmente por subcapacidade, versão e escopo tecnológico, conforme ADS-D006.

## 6. Infraestrutura neural preservada

Mantém-se:

`NLI_INFRASTRUCTURE_ACCEPTED_WITH_DECLARED_LIMITATIONS`

As limitações aceitas continuam abertas:

- falha ambiental worker/cwd;
- cancelamento durante `session.run`;
- verificação global de processos órfãos;
- desempenho e consumo de memória em condições representativas;
- licenciamento para redistribuição;
- segurança operacional;
- divergências semânticas históricas em português.

O NLI continua experimental. Falhas operacionais devem resultar em indisponibilidade
ou abstenção, nunca em evidência negativa nem autorização implícita.

## 7. Governança de apresentação e produção

A decisão HUMAN posterior do ADS-D003 autoriza a publicação da `WebviewView` existente,
sem migração ou ampliação, conforme o ADR 0005 e o gate fechado. Isso não altera o
escopo experimental da aceitação R8-09-A1 nem libera novas superfícies.

O ADR 0008 permanece `PROPOSED` e não é sobrescrito. Nenhum ADR aceito foi
automaticamente substituído. A integração produtiva continua bloqueada por ADS-D005;
o fechamento posterior do Presentation Architecture Gate satisfaz somente o gate de
apresentação, não os demais requisitos de produção.

R9 — Persistent Chat History permanece suspensa por decisão HUMAN própria; o fechamento do gate de apresentação não autorizou R9.

## 8. Condições para evolução futura

Uma atribuição futura de R8-09-B somente poderá ocorrer após:

1. validação de ADS-004-R1;
2. autorização humana específica;
3. contratos e invariantes definidos para o núcleo isolado;
4. matriz decisória congelada;
5. independência comprovada de VS Code, WebView, Copilot, MongoDB, ONNX Runtime,
   IPC e apresentação;
6. preservação do holdout protegido e das regras de avaliação independente.

R8-09-B não faz parte desta aceitação e não foi iniciada.

## 9. Registro de achados históricos

Os achados permanecem não encerrados:

| ID | Severidade | Estado | Tratamento aprovado | Evidência futura de encerramento |
|---|---:|---|---|---|
| ADS-002-F-001 | HIGH | Aberto | Presentation Architecture Gate | decisão humana e ADR reconciliador |
| ADS-002-F-002 | HIGH | Aberto | manter arquitetura e ADR 0008 experimentais | gates e aprovação de produção |
| ADS-002-F-003 | MEDIUM | Aberto | preservar contradição explicitamente | reconciliação documental autorizada |
| ADS-002-R1-F-001 | LOW | Aberto | manter limitação de autenticidade externa | evidência criptográfica externa independente |
| ADS-002-R1-F-002 | INFO | Aberto | qualificação individual obrigatória | benchmark e homologação por capacidade |
| ADS-004-F-001 | MEDIUM | Corrigido documentalmente; pendente de validação GUARDIAN | corrigir inventário para 19 artefatos e 18 entradas do manifesto, sem hash próprio | validação independente do GUARDIAN |

O registro formal não transforma postergação em correção.

## 10. Não decorrências desta aceitação

Esta aceitação não autoriza:

- R8-09-B;
- alterações de código ou contratos operacionais;
- alteração da WebView ou de qualquer interface;
- integração com R7 ou produção;
- acesso ao MongoDB;
- execução de ONNX, embeddings, testes, builds ou experimentos;
- acesso ao benchmark protegido;
- download, treinamento, quantização ou redistribuição de modelos;
- criação de novos datasets;
- qualificação automática de especialistas.

## 11. Disposição

R8-09-A1 está documentalmente aceita com limitações para revisão de governança. O
próximo passo recomendado é a revisão do GUARDIAN e do ARCHITECT, seguida de decisão
humana sobre ADS-004. Nenhuma etapa seguinte deve ser iniciada sem autorização
específica.

**Status final:** `ARCHITECTURE_GOVERNANCE_READY_WITH_LIMITATIONS`
**Handoff:** GUARDIAN / ARCHITECT
