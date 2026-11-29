# Critérios de aceite — VSIX nativo

- Um único VSIX deve instalar em VS Code compatível. MongoDB local é externo. O pacote contém entrada JavaScript, runner de hooks, Custom Agent, mídia, modelo e tokenizer produtivos, WASM necessário e avisos de terceiros. Testes, fontes TypeScript do produto, mapas, resíduos, pacotes anteriores e modelo NLI experimental ficam fora.
- O fluxo inicia na WebView existente. O agente interno fica oculto do seletor e preserva ferramentas e model picker nativos. Consulta em arquivo fechado, edição multiarquivo e validação com ferramentas nativas respeitam permissões.
- Validar busca exata sem ONNX, busca semântica com carga lazy, persistência e escopo após reabertura, sigilo, FULL/PARTIAL/NONE, conservação do pedido e aceitação local. Visualizar memória sem gerar ações ou alterar o banco.
- Validar encaminhamento explicitamente autorizado, correlação e captura da resposta final, ausência de captura de chats não correlacionados, repetição elegível e estados de falha observáveis.
- Para o piloto local, comprovar prévia, consentimento, Trust, revalidação, proteção de caminhos e sobrescrita, criação controlada e autorização separada dos testes. Confirmar que resultado sem execução JUnit é bloqueado e pedido conceitual não exibe ações operacionais.
- Usar o [roteiro](operations.md) para compilar e testar operacionalmente a composição de release. Registrar versão, revisão, ambiente, cenários e limites. Testes automatizados e medições estimadas não substituem homologação nem comprovam economia faturada.
