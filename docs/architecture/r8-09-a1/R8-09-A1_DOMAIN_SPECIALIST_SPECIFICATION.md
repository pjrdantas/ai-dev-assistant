# R8-09-A1 — Domain Specialist Specification

## Propósito

Definir o contrato comum e o catálogo planejado dos especialistas, sem implementar
classes, diretórios ou adapters.

## Contrato conceitual comum

Um especialista é uma unidade declarativa, versionada e side-effect free. Seu resultado
deve conter `domainId`, `specialistVersion`, `capabilityAssessments`, `evidenceRefs`,
`dependencies`, `limitations`, `qualificationState`, `availability` e `abstentions`.
O método conceitual `assess` recebe solicitação, contexto autorizado e requisitos já
identificados; nunca recebe credenciais nem acesso implícito a outro workspace.

O contrato usa Strategy para variar regras por domínio, Registry para descoberta,
Factory somente após o gate de habilitação, Adapter para NLI/infraestrutura e
Specification para requisitos verificáveis. O resultado não autoriza execução,
alteração de arquivos, comandos, Copilot ou persistência.

## Catálogo G1

| ID | Especialista | Escopo inicial | Colaborações principais |
|---|---|---|---|
| `java` | Java Intelligence | Java SE/EE/Jakarta, Spring, persistência, APIs, build, testes e legado | Angular, Mainframe, QA, PO |
| `angular` | Angular Intelligence | Angular/TS/JS, RxJS/Signals, UI, REST, testes e acessibilidade | Java, UX, QA |
| `mainframe` | Mainframe Intelligence | linguagens, online, DB, batch, operação, integração, sustentação e modernização | Java, Angular, PO, PM, QA |
| `product-owner` | Product Owner Intelligence | requisitos, backlog, priorização, rastreabilidade e SDD | PM, UX, QA, técnicos |
| `project-management` | Project Management Intelligence | plano, riscos, dependências, marcos, indicadores e comunicação | PO, Mainframe, técnicos |
| `ux` | User Experience Intelligence | pesquisa, UI, jornadas, protótipos, acessibilidade e design systems | Angular, PO, QA |
| `qa` | Quality Assurance Intelligence | estratégia, cenários, automação, performance, segurança e defeitos | todos |

Cada linha é um plano de escopo, não uma declaração de suporte. Qualificação deve ser
individual por capacidade e versão.

## Catálogo G2

`python`, `nodejs`, `go` e `terraform` ficam `PLANNED`, sem capacidades obrigatórias
pré-qualificadas. A inclusão exige dataset independente, regras, evidências, licenças,
benchmarks e gate humano.

## Mainframe como subdomínios

O registro deve permitir habilitar separadamente COBOL, CICS, IMS, DB2, ADABAS, JCL,
VSAM, z/OS, mensageria, análise de abends, impacto, engenharia reversa e cada trilha de
modernização. Uma capacidade de modernização somente pode produzir recomendação quando
os contratos de origem/destino, dados, comportamento transacional e dependências forem
avaliados.

## Regras transversais

PO, PM, UX e QA participam desde intake e requisitos, não apenas como pós-processamento.
Fatos, propostas, hipóteses, pendências e resultados executados devem ser rotulados.
Nenhum especialista inventa dados ausentes ou apresenta pesquisa, teste, custo, prazo,
resultado ou integração externa como fato.

