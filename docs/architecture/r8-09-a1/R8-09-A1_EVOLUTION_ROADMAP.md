# R8-09-A1 — Evolution Roadmap

Este é um roadmap experimental de trabalho. `docs/roadmap.md` oficial não foi alterado.

| Fase | Objetivo e entregáveis | Dependências | Riscos / aceite / gate |
|---|---|---|---|
| 01 Persistent Memory | R7 e memória local existente | ADR 0002 | isolamento, durabilidade; aceite R7; gate já existente |
| 02 Neural Intelligence | NLI experimental limitado | R7, R8-08 | lifecycle/licença; aceite declarado; gate neural separado |
| 03 Specialized Domain Architecture | R8-09-A, review, A1 e decisões | Fases 1–2 | conflito documental; revisão humana |
| 04 Hybrid Reasoning | R8-09-B contratos; C engine/router; D evidência; E NLI | A1 aprovado | acoplamento e falso FULL; testes isolados e gate de arquitetura |
| 05 Enterprise G1 | Java, Angular, Mainframe, PO, PM, UX, QA | Fase 4 | escopo excessivo; qualificação por capacidade; gate G1 |
| 06 Experimental Evaluation | calibração, benchmarks, multidomínio, OOD, R8-09-F A/B | G1 qualificada | leakage e métricas; datasets independentes; gate experimental |
| 07 Final Certification | neural, performance, segurança, tokens, licença | Fase 6 | limitações abertas; critérios encerrados; gate de certificação |
| 08 Production Integration | R7/R8, Copilot, G1, VSIX e integração | Fase 7 | regressão; homologação manual e gate de produção |
| 09 Persistent Chat History | R9 | Fase 8 | privacidade e escopo; ADR e aceite próprios |
| 10 Product Identity & Documentation | identidade, detalhes, recursos, manual, diagramas, release G1 | Fase 8 | divergência de produto; revisão e release gate |
| 11 Cloud & Modern Development G2 | Python, Node.js, Go, Terraform, calibração e release | G1 certificada | expansão sem evidência; gate G2 por domínio |
| 12 On-Demand Intelligence G3 | novos especialistas sob demanda | necessidade aprovada | escopo indefinido; proposta, qualificação e gate humano |

Cada fase pode ser executada incrementalmente, mas não pode reduzir gates de segurança,
proveniência, isolamento ou autorização. A próxima ação recomendada é R8-09-B somente
após aprovação deste documento e resolução do conflito Webview/arquitetura obrigatória.

