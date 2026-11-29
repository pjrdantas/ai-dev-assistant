# AI DEV ASSISTANT — Hybrid Intelligence Architecture

# R8-09-A1 — Specialized Domain Intelligence Architecture

**Status:** `SPECIALIZED_DOMAIN_ARCHITECTURE_READY_WITH_DECLARED_LIMITATIONS`  
**Natureza:** especificação arquitetural documental; sem implementação  
**Versão documental:** 1.0  
**Precedência:** proposta sujeita à aprovação humana; não substitui ADR aceito

## 1. Resultado executivo

Esta entrega formaliza a evolução do AI DEV ASSISTANT para uma plataforma modular de
inteligência híbrida especializada em engenharia de software. O produto continua sendo
um único VSIX, com GitHub Copilot e seu model picker nativo como única IA externa. A
especialização é uma capacidade local, versionada, qualificada e explicitamente
habilitada; cadastro não significa suporte, e seleção não significa atendimento.

A arquitetura proposta introduz cinco fronteiras conceituais: `Domain Intelligence
Router`, `Domain Specialist Registry`, contrato comum de especialista, `Neural Model
Registry` e colaboração multidomínio. Elas se integram ao Hybrid Decision Engine da
R8-09-A sem alterar contratos TypeScript, schemas MongoDB, política R7, adapter NLI,
IPC ou a superfície do VSIX nesta etapa.

O resultado está pronto para revisão arquitetural, com limitações declaradas. Os sete
especialistas da G1 estão especificados; os quatro da G2 estão planejados; a G3 fica
sob demanda. Nenhum especialista, roteador, registro ou integração foi implementado.

## 2. Fontes e preflight

Foram consultados `AGENTS.md`, `docs/product-specification.md`,
`docs/architecture.md`, `docs/roadmap.md`, ADRs 0001–0007, R8-09-A, o registro de
aceitação NLI e os documentos autorizados R8-08. Os hashes de referência atuais foram
verificados:

| Documento | SHA-256 observado |
|---|---|
| R8-09-A Hybrid Decision Engine | `C3F9DB6CE0BAA88EA54657C313F8365BFE3A40AF149BC784A7045F14766B55E9` |
| R8-09-A NLI Infrastructure Acceptance | `83CAD3939C31B8E20DD4E8D5040EA249A2535715D50750A52993C0EC57370CC8` |

O branch é `feature/token-economy-optimization`, o HEAD é
`5be722877bdb2fe6bdfed327b3bde7a72ebbf98c`, e a versão do manifesto é
`0.1.15-dev.1`. O workspace já possuía alterações locais extensas, arquivos não
rastreados e quatro renomeações staged. Tudo foi preservado. O benchmark
`R8-EXPERIMENTAL-HOLDOUT-V1`, seus casos e gold labels não foram acessados.

## 3. Identidade e invariantes

- Produto: **AI DEV ASSISTANT**.
- Arquitetura: **Hybrid Intelligence Architecture (HIA)**.
- Slogan: **Local Intelligence. Global Capabilities.**
- Filosofia: **Think locally. Reuse intelligently. Call the LLM only when necessary.**
- Uma extensão VSIX; GitHub Copilot é a única IA externa prevista.
- `searchMemory` e `saveMemory` são ferramentas locais complementares.
- MongoDB local continua sendo o store ativo; não há backend, Atlas, Docker, daemon ou
  download automático de modelos.
- ONNX permanece lazy: exact miss precede embedding, tokenizer e inferência; uma única
  sessão compartilhada é reutilizada.
- Ferramentas nativas do Copilot continuam preservadas: pesquisa, leitura, edição,
  terminal, build e testes, conforme permissões nativas.
- Nenhum efeito colateral é autorizado por um resultado de recuperação, `FULL` ou
  seleção de especialista.

## 4. Arquitetura existente e delta

Hoje, o núcleo operacional é a fachada local de memória, seus adapters de persistência,
captura de interações, embeddings ONNX e o Custom Agent nativo. R8-09-A já descreve um
motor decisório experimental por requisito, com cobertura `S/M/U/C`, qualidade de
evidência, contradição, risco e cobertura reutilizável.

O delta desta etapa é conceitual:

```text
Copilot Custom Agent
  -> Intake / Context Analysis
  -> Domain Intelligence Router
  -> Specialist Registry + qualification gate
  -> Specialist contracts (G1)
  -> Evidence / NLI ports / local memory
  -> Hybrid Decision Engine
  -> Deterministic Safety Gate
  -> explainable result + optional explicit next action
```

O núcleo depende de portas e contratos puros. VS Code, Copilot, MongoDB e ONNX ficam em
adapters. A futura organização física sugerida em R8-09-A1 é um destino possível, não
uma autorização para criar diretórios ou mover código agora.

## 5. Modelo de capacidade

Cada capacidade possui `Capability ID`, descrição, versão, escopo, evidências aceitas,
limitações, estado de qualificação e estado de habilitação. Os estados são
independentes:

| Dimensão | Valores | Significado |
|---|---|---|
| Maturidade | `PLANNED`, `EXPERIMENTAL`, `QUALIFIED`, `DEPRECATED` | Evidência de qualidade e manutenção |
| Habilitação | `ENABLED`, `DISABLED` | Decisão administrativa explícita |
| Disponibilidade | `AVAILABLE`, `UNAVAILABLE` | Saúde operacional momentânea |

`QUALIFIED` não implica `ENABLED`; `ENABLED` não implica qualificação; `AVAILABLE` não
implica atendimento do requisito. Esta separação é obrigatória para evitar que o
registro se torne um mecanismo de autorização implícita.

## 6. Domínios da G1

### Java

Java SE/EE/Jakarta EE, Spring, Spring Boot, MVC, WebFlux, Batch, Data e Security,
Hibernate/JPA/JDBC, Maven/Gradle, REST/SOAP/mensageria, Hexagonal, DDD, SOLID,
patterns, JUnit/Mockito/Cucumber e modernização legada. A qualificação deve registrar
versões, compatibilidade de dependências, build observado e restrições do ambiente.

### Angular

Angular, TypeScript/JavaScript, RxJS, Signals, componentes, serviços, diretivas, pipes,
guards, interceptors, roteamento, reactive forms, Material, HTML/CSS/Bootstrap, REST,
testes, acessibilidade e modernização. A versão do framework e o ecossistema devem ser
identificados antes de afirmar compatibilidade. Colabora com Java, UX e QA quando o
escopo cruzar API, interface ou qualidade.

### Mainframe

Mainframe é um domínio principal com subcapacidades independentes. O cadastro do
domínio não habilita automaticamente nenhuma delas. O catálogo inclui linguagens
COBOL, CSP, Natural, Assembler/HLASM, PL/I e REXX; online CICS, IMS/DC, BMS e MFS;
DB2, IMS/DB, ADABAS, SQL e DL/I; batch JCL, PROC, DFSORT/SORT, IDCAMS, IEBGENER e
IEBCOPY; VSAM/KSDS/ESDS, copybooks e sequenciais; MVS, OS/390, z/OS, TSO, ISPF, JES2
e SDSF; MQ, CICS Web Services, z/OS Connect e APIs; sustentação, abends, Endevor,
ChangeMan, File-AID, InterTest, Xpediter, impacto e engenharia reversa.

Modernizações COBOL→Java, CSP→Angular, JCL→Spring Batch, CICS→APIs, extração de
regras e documentação exigem validação separada de semântica, dados, contratos,
transações e dependências. Nenhuma equivalência é automática.

### Product Owner

Requisitos funcionais e não funcionais, histórias, critérios de aceite, épicos,
features, backlog, regras de negócio, priorização, especificação, rastreabilidade,
documentação de produto e Spec-Driven Development. Deve distinguir confirmado,
proposto, hipótese e pendência, e nunca inventar regra de negócio.

### Project Management

Planejamento, Scrum, Kanban, cronograma, marcos, riscos, dependências, escopo,
indicadores, relatórios, entregas, roadmap, documentação e comunicação. Datas, custos,
esforço e indicadores não podem ser inventados; propostas e fatos devem ser separados.

### User Experience

UX Research, UI, Design Thinking, Design Systems, personas, jornadas, wireframes,
protótipos, usabilidade, acessibilidade, WCAG, heurísticas de Nielsen, documentação de
interfaces e Figma. Pesquisa/teste não realizado nunca pode ser apresentado como real.
Integração externa com Figma exige avaliação e autorização próprias.

### Quality Assurance

Testes funcionais, unitários, integração, regressão, E2E, performance e segurança;
BDD/TDD, Cucumber/Gherkin, Selenium/Cypress/Playwright, JUnit/Mockito, Postman/JMeter,
planos, cenários, massa, defeitos e rastreabilidade. QA atua desde requisitos até
homologação. Distingue proposto, implementado, executado e aprovado, sem inventar
resultados.

## 7. G2 e G3

G2 — **Cloud & Modern Development**: Python, Node.js, Go e Terraform. Cada domínio
deverá passar pelo mesmo contrato, qualificação, benchmark independente, homologação e
gate de produção; nenhum é implementado em R8-09-A1.

G3 — **On-Demand Intelligence**: novos especialistas definidos apenas por necessidade
do produto ou solicitação de cliente. Não há tecnologias pré-declaradas. A entrada
exige proposta de escopo, risco, dados, qualificação, licenciamento e decisão humana.

## 8. Componentes e fronteiras

### Domain Intelligence Router

Recebe intenção, contexto autorizado, requisitos, workspace, linguagem, framework,
versão, tecnologia, tipo de tarefa, domínios técnicos e especialidades profissionais.
Produz classificação multi-label, capacidades requeridas, confiança qualitativa,
ambiguidade, reason codes e domínio não suportado. Palavra-chave isolada não seleciona
especialista.

Estados conceituais: `SUPPORTED`, `MIXED_DOMAIN`, `OUT_OF_DOMAIN`, `UNKNOWN`.
Razões distinguem domínio não habilitado, capacidade não qualificada, indisponibilidade,
desconhecimento, escopo explícito e ambiguidade. `SUPPORTED` não é prova de cobertura;
`UNKNOWN` conduz a esclarecimento; `OUT_OF_DOMAIN` não significa ausência de memória.

### Specialist Registry

Registro somente declarativo: `Domain ID`, nome, descrição, geração, versão,
capabilities, subdomínios, dependências, idiomas, configuração, recursos, modelos,
qualificação, habilitação e disponibilidade. O registro não carrega código externo,
não instala extensões e não baixa modelos.

### Common Specialist Contract

Todo especialista deve expor metadados, `assess(request, context)`, evidências,
limitações, dependências, resultado por requisito e rastreabilidade. A operação é
side-effect free; execução, escrita, comandos e encaminhamento são portas distintas e
exigem autorização própria.

### DIaaP

Domain Intelligence as a Plugin é modularidade interna: `Domain Manifest`, `Knowledge
Base` com proveniência, `Domain Rules`, validadores técnicos, `Neural Adapter`,
benchmark isolado e telemetria. Strategy, Registry, Factory, Adapter e Specification
são adequados; Chain of Responsibility só deve ser adotado se reduzir acoplamento
demonstravelmente. DIaaP não autoriza instalar plugins, executar código de terceiros ou
baixar modelos.

### Neural Model Registry

Preserva embeddings, NLI, ONNX Runtime, adapter experimental, IPC, lifecycle e hashes.
Registra finalidade, revisão, formato, licenciamento, idiomas, domínios qualificados,
memória, runtime, disponibilidade e limitações. Modelos compartilhados e específicos
futuros são possíveis, mas só após evidência. NLI não é classificador de domínio por
default e não se presume aptidão para COBOL/Assembler. Lazy loading e limites de
concorrência permanecem obrigatórios.

## 9. Multi-domain Reasoning

O raciocínio multidomínio decompõe requisitos, associa capacidades, atribui responsável,
colaboradores, dependências, evidências, conflitos, composição e requisitos residuais.
Uma evidência só é reutilizada por múltiplos especialistas quando o subconjunto seguro
é comprovado. Exemplos: Mainframe+Java+Angular para modernização; PO+UX+Java+Angular+QA
para feature; PM+PO+Mainframe para planejamento; Java+QA para API; Angular+UX+QA para
acessibilidade.

O resultado deve mostrar o que cada domínio cobre, o que depende de outro, o que entra
em conflito e o que permanece sem atendimento. Selecionar vários especialistas não
prova a cobertura conjunta.

## 10. Out-of-domain e knowledge isolation

Mensagem conceitual: “Esta solicitação não está dentro dos domínios de especialização
atualmente habilitados no AI DEV ASSISTANT.” Quando útil, informar domínios identificados,
capacidades indisponíveis, partes atendíveis e necessidade de esclarecimento. Não chamar
Copilot automaticamente só por `OUT_OF_DOMAIN`.

Conhecimento é logicamente particionado por workspace, Domain ID, Capability ID,
versão, tecnologia, proveniência, validade, verificação e restrições de reutilização.
SQL, Git, APIs, segurança, arquitetura, testes e documentação podem ser transversais,
mas compartilhamento de conteúdo requer autorização e mesmo workspace. Não alterar
schemas, coleções ou índices Mongo nesta etapa.

## 11. Reconciliação com o Hybrid Decision Engine

R8-09-A permanece a fonte conceitual dos estados: cobertura `S/M/U/C`, severidade
`NONE/LOCALIZED/CRITICAL`, evidência `VERIFIED/TEXTUAL_ONLY/INSUFFICIENT`, risco
`LOW/REVIEW_REQUIRED/BLOCKED`, cobertura reutilizável `NONE/SUBSET/COMPLETE`, decisão
`FULL/PARTIAL/NONE` e safety gate `ALLOW/RESTRICT/BLOCK`.

Refinamentos obrigatórios:

1. `M`, `U` ou `C` em requisito obrigatório impede `FULL`.
2. Requisito obrigatório ausente não implica `NONE` automaticamente.
3. `PARTIAL` exige subconjunto independente, relevante e seguro.
4. Opcionais não atendidos permanecem explícitos.
5. `FULL` só é permitido quando todos os obrigatórios estão `S`, com evidência e dependências verificadas, sem contradição crítica, sem capacidade não qualificada e com risco compatível; opcionais ausentes podem existir apenas como residuais explícitos e não alteram o escopo declarado de `FULL`.
6. Reutilização e execução são autorizações separadas.
7. `FULL` nunca autoriza efeitos colaterais.
8. NLI não supera regra determinística.
9. `UNAVAILABLE` é abstenção operacional.
10. Dependências ausentes, circulares ou inconsistentes produzem `UNKNOWN`/restrição explícita.
11. Seleção não qualifica capacidade.
12. A decisão considera o escopo integral da solicitação.
13. Domínio requerido não suportado impede `FULL` indevido.

## 12. Trace, segurança e observabilidade

O trace futuro deve conter Decision ID, policy version, routing status, domínios,
especialistas e versões, qualificação, capacidades não suportadas, requisitos,
referências de evidência, modelo NLI e labels, abstenções, dependências, regras,
subconjunto reutilizável, residuais, decisão pública, restrições, limitações, latência
e uso de recursos. Não registrar credenciais, prompts ou documentos brutos sem
necessidade, nem dados de outros workspaces. Nenhuma persistência adicional é criada
agora.

## 13. Conflitos arquiteturais e decisões pendentes

- O pedido atual proíbe WebView/chat paralelo, mas a arquitetura e ADRs 0001, 0005 e
  0006 descrevem uma WebviewView local aceita em etapas anteriores. Este documento não
  resolve nem sobrescreve o conflito; exige decisão humana e possível ADR de supersessão.
- R8-09-A propõe contratos conceituais futuros, enquanto o pedido proíbe modificar os
  contratos TypeScript existentes. A compatibilidade deverá ser definida em R8-09-B.
- O roadmap oficial não contém R8-09-A1; a numeração deste documento é experimental e
  não substitui `docs/roadmap.md`.
- A necessidade de modelos especializados e qualquer integração Figma permanecem não
  demonstradas.

## 14. Limitações e classificação

Não houve implementação, inferência, cálculo de embedding, acesso ao MongoDB, chamada
ao Copilot, Maven, build completo, instalação, download, calibração, dataset ou acesso
ao holdout. A homologação neural permanece
`NLI_INFRASTRUCTURE_ACCEPTED_WITH_DECLARED_LIMITATIONS`, com pendências de worker/cwd,
cancelamento em `session.run`, órfãos, desempenho/memória, licenciamento e segurança.

**Classificação final:** `SPECIALIZED_DOMAIN_ARCHITECTURE_READY_WITH_DECLARED_LIMITATIONS`.

## 15. Diagramas produzidos

Os SVGs reais ficam em [`docs/architecture/r8-09-a1-diagrams/`](architecture/r8-09-a1-diagrams/):

1. [Arquitetura macro HIA](architecture/r8-09-a1-diagrams/hia-macro.svg)
2. [Domain Specialist como DIaaP](architecture/r8-09-a1-diagrams/specialist-plugin.svg)
3. [Domain Intelligence Router](architecture/r8-09-a1-diagrams/domain-router.svg)
4. [Domain Specialist Registry](architecture/r8-09-a1-diagrams/specialist-registry.svg)
5. [Neural Model Registry](architecture/r8-09-a1-diagrams/neural-model-registry.svg)
6. [Multi-domain Reasoning](architecture/r8-09-a1-diagrams/multi-domain-reasoning.svg)
7. [Out-of-domain Detection](architecture/r8-09-a1-diagrams/out-of-domain.svg)
8. [Hybrid Decision Engine](architecture/r8-09-a1-diagrams/hybrid-decision-engine.svg)
9. [Colaboração PO/PM/UX/QA/desenvolvimento](architecture/r8-09-a1-diagrams/collaboration.svg)
10. [Roadmap das três gerações](architecture/r8-09-a1-diagrams/generations-roadmap.svg)

As cores identificam elementos existentes, experimentais e planejados; os diagramas
não representam implementação disponível.

## 16. Próxima etapa recomendada

Após aprovação humana e resolução do conflito documental, iniciar R8-09-B isoladamente
na área experimental: contratos de domínio e decisão, sem integração à produção, sem
alterar a R7 e sem abrir o benchmark protegido.

