# PROPOSED ADR 0008 — Specialized Domain Intelligence Architecture

**Status:** PROPOSED — não aceito  
**Escopo:** R8-09-A1  
**Não altera:** código, contratos, schemas, R7, modelos, adapter NLI ou roadmap oficial

## Contexto

O produto precisa representar especialização técnica e profissional sem transformar
cadastro em habilitação, roteamento em cobertura ou modelo neural em autoridade. R8-09-A
já separa cobertura, evidência, reutilização, decisão pública e safety gate.

## Decisão proposta

Adotar internamente Domain Intelligence as a Plugin (DIaaP), com Router, Specialist
Registry, contrato comum, Model Registry e composição multidomínio. A arquitetura será
portas-first e side-effect free, dentro de um único VSIX. G1 terá sete especialistas;
G2 quatro; G3 será sob demanda. MongoDB, ONNX, VS Code e Copilot serão adapters, não
dependências do núcleo.

## Consequências

Ganho: escopo explícito, qualificação individual, abstenção, rastreabilidade e evolução
incremental. Custo: novos contratos, datasets, licenças, gates e risco de complexidade.
Nenhuma implementação é autorizada por este ADR enquanto ele permanecer PROPOSED.

## Aprovação necessária

Resolver o conflito entre a regra arquitetural atual que proíbe WebView/chat paralelo e
ADRs aceitos que descrevem a WebviewView local. Definir se a decisão nova supersede,
delimita ou preserva as ADRs anteriores antes de R8-09-B.

