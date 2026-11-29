# Especificação do produto — AI Dev Assistant

## Escopo

O produto é um único VSIX para Visual Studio Code. A WebView local aiDevAssistant.view é a entrada do produto para consultar memória, apresentar resultados e autorizar ações. O GitHub Copilot é a única IA generativa. Seu chat, seletor de modelos, modos Ask, Agent e Plan e ferramentas nativas permanecem disponíveis. O Custom Agent é contribuído como integração interna e fica oculto do seletor.

A alternativa A do [ADS-003](ads-003-architecture-decision-register.md) autoriza publicar a WebView existente sem migração ou ampliação. A central administrativa permanece nativa. Não há provedor ou seletor de modelos próprio, novo chat, backend, serviço de IA adicional, integração direta com outros LLMs ou daemon empacotado. MongoDB local é requisito externo de persistência.

## Memória e recuperação

- Consultar a memória local antes de produzir uma nova solução técnica. A busca exata precede a semântica. A exata permanece sujeita à compatibilidade técnica, escopo, segurança e procedência. A busca semântica não comprova cobertura por similaridade isolada.
- **FULL** requer compatibilidade integral comprovada. **PARTIAL** apresenta conhecimento útil com cobertura incompleta ou ainda indeterminada. **NONE** preserva o pedido integral quando o conhecimento existente não permite reuso seguro. Requisitos novos, negações, versões, quantidades, formatos e restrições relevantes devem ser conservados.
- Distinguir explicação conceitual, apresentação de código e alteração de projeto. Não exigir artefatos de código quando o pedido é somente conceitual. Separar restrições operacionais de lacunas de conhecimento. Pedidos conceituais ficam sem ações locais de implementação ou testes.
- O workspace escolhido pelo HUMAN fornece o contexto. Memórias WORKSPACE são isoladas por chave. Memórias SHARED continuam sujeitas aos filtros de segurança e compatibilidade aplicáveis. Registros legados sem escopo só são acessíveis sem workspace ativo. A visualização administrativa usa o mesmo escopo e exibe pedido, resposta, ID, origem e contexto em modo somente leitura. Não cria consulta, encaminhamento, autorização ou duplicata.
- Persistir com confirmação quando aplicável, rejeitar segredos, conservar a solicitação original e normalizar localmente para correspondência exata. searchMemory e saveMemory complementam as ferramentas nativas. No ciclo do agente, a solução validada e reutilizável passa por saveMemory antes da resposta final, conforme a autorização do usuário.
- Indisponibilidade local tem estado explícito. A captura opcional só trata interações originadas da extensão e correlacionadas. Captura, promoção e reuso são operações distintas. Consultas apenas locais não contam como capturas pendentes.

## Encaminhamento e ações no projeto

O encaminhamento explícito reutiliza o pedido, restrições, correlação e conhecimento recuperado. Em PARTIAL, pode pedir apenas o complemento se a cobertura e o trabalho residual forem comprováveis. Caso contrário, encaminha o pedido integral. Quando houver composição, a solução final recuperável inclui conhecimento reutilizado e complemento, com procedência mantida.

Recuperação FULL e aceite local não autorizam edição ou comandos. A implementação local exige compatibilidade comprovada do piloto Java/Maven/JUnit, prévia completa, identificação do plano, confirmação separada, Workspace Trust, workspace validado e proteção contra sobrescrita. Se o conhecimento não sustenta o plano, o usuário pode pedir ao Copilot o código completo para avaliação posterior. Instruções textuais no prompt não desabilitam tecnicamente ferramentas do Copilot.

Pedido explícito exclusivamente de teste pode oferecer execução de mvn test independentemente de FULL, PARTIAL ou NONE, com confirmação separada, Workspace Trust e workspace Java/Maven único. Esse pedido não é encaminhado ao Copilot quando a execução local basta. Sucesso exige saída Maven zero, execução efetiva de teste e evidência JUnit/Surefire.

O [contrato da HIA](architecture.md#contrato-da-arquitetura-híbrida--25bt) define elegibilidade, riscos e autoridade decisória. O [roadmap](roadmap.md) mantém separado o que foi homologado, o que está em avaliação e o que depende de autorização.
