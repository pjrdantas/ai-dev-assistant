# R8-09-A1 — Domain Intelligence Router

## Responsabilidade

Classificar a intenção técnica e profissional da solicitação, decompor capacidades
requeridas e selecionar candidatos qualificados sem confundir roteamento com atendimento.

## Entradas

Solicitação literal, contexto autorizado do workspace, requisitos, tipo de tarefa,
linguagem, framework, versão, tecnologia, dependências, especialidades profissionais e
política vigente. Memória local é contexto complementar e deve ser consultada primeiro
no agent loop; não substitui pesquisa nativa do Copilot.

## Saídas

`routingStatus`, domínios e capacidades identificados, especialistas candidatos,
reason codes, ambiguidades, capacidades não habilitadas, não qualificadas ou
indisponíveis, e requisitos residuais. O roteador não produz `FULL`.

## Estados e reason codes

| Estado | Uso |
|---|---|
| `SUPPORTED` | Todos os domínios necessários são conhecidos e há candidatos habilitados; cobertura ainda precisa ser provada |
| `MIXED_DOMAIN` | Solicitação exige dois ou mais domínios ou capacidades transversais |
| `OUT_OF_DOMAIN` | Parte requerida está explicitamente fora do escopo habilitado |
| `UNKNOWN` | Evidência de intenção insuficiente ou ambígua; requer esclarecimento |

Reason codes mínimos: `DOMAIN_NOT_ENABLED`, `CAPABILITY_NOT_QUALIFIED`,
`CAPABILITY_UNAVAILABLE`, `UNKNOWN_DOMAIN`, `EXPLICIT_SCOPE_EXCLUSION`,
`AMBIGUOUS_INTENT`, `MISSING_VERSION`, `DEPENDENCY_UNRESOLVED`,
`MIXED_DOMAIN_REQUIRES_COMPOSITION`.

## Política

Mecanismos determinísticos são preferidos quando suficientes. Ocorrência de palavra-chave
sem contexto não seleciona especialista. NLI pode apoiar desambiguação somente após
avaliação experimental específica; `UNAVAILABLE` conduz a abstenção. `OUT_OF_DOMAIN` não
aciona Copilot automaticamente e não elimina partes atendíveis.

## Gate de seleção

1. Identificar intenção e requisitos.
2. Resolver domínio, versão e tecnologia.
3. Consultar registro.
4. Excluir não habilitados, não qualificados e indisponíveis.
5. Verificar dependências.
6. Emitir candidatos e lacunas.
7. Encaminhar ao Hybrid Decision Engine.

