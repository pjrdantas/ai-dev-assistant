<p align="center">
  <img src="vscode-extension/media/ai-dev-assistant-icon.png" alt="AI Dev Assistant Brain Circuit icon" width="128">
</p>

<h1 align="center">AI DEV ASSISTANT</h1>
<p align="center"><strong>Hybrid Intelligence Architecture (HIA)</strong></p>
<p align="center">Memória técnica inteligente e economia de tokens para GitHub Copilot.<br><em>Intelligent technical memory and token optimization for GitHub Copilot.</em></p>

> Reutilize conhecimento técnico local antes de encaminhar uma nova tarefa ao GitHub Copilot. A economia de tokens é uma possibilidade do reuso, não uma métrica medida nem uma promessa de redução.

<p align="center">
  <img src="vscode-extension/media/readme-architecture.png" alt="Diagrama da arquitetura implementada do AI Dev Assistant" width="100%">
</p>

## O produto

O AI Dev Assistant é uma extensão para Visual Studio Code em um único VSIX. Ela consulta uma memória técnica local antes de apresentar uma solução reutilizável ou oferecer o encaminhamento explícito ao GitHub Copilot. O Copilot é a única IA generativa; seu seletor de modelos, modos e ferramentas nativas continuam sob controle do usuário.

A busca exata acontece primeiro. Só depois de uma busca exata sem resultado elegível, a busca semântica pode carregar localmente o modelo de embeddings. A classificação considera cobertura dos requisitos, contexto técnico, escopo e procedência. Similaridade, por si só, nunca comprova uma solução completa.

## Recuperação: FULL, PARTIAL e NONE

<p align="center">
  <img src="vscode-extension/media/readme-full-partial-none.png" alt="Fluxo completo de classificação FULL, PARTIAL e NONE" width="100%">
</p>

| Resultado | Significado | Próxima ação |
| --- | --- | --- |
| **FULL** | Conhecimento compatível e comprovado cobre integralmente os requisitos. | Revise e aceite a solução local. Encaminhamento e ações no projeto continuam separados e exigem autorização própria. |
| **PARTIAL** | Há conhecimento útil, mas a cobertura é incompleta ou indeterminada. | Revise o que falta. É possível autorizar o encaminhamento de um complemento comprovável; sem separação segura, o pedido original é preservado. |
| **NONE** | A memória consultada não contém conhecimento reutilizável com segurança. | O pedido integral pode ser encaminhado ao Copilot somente após ação explícita. |

## Ciclo do conhecimento

<p align="center">
  <img src="vscode-extension/media/readme-knowledge-lifecycle.png" alt="Ciclo de busca, encaminhamento, captura e reutilização da memória" width="100%">
</p>

A captura de interações é opcional e exige consentimento. Os hooks só correlacionam interações originadas pelo produto e validam a resposta final antes de registrá-la. Uma interação capturada não vira automaticamente memória reutilizável. Salvar uma solução reutilizável é uma operação distinta, com filtro de conteúdo sensível e confirmação da ferramenta do VS Code quando aplicável.

## Uso e economia de tokens

<p align="center">
  <img src="vscode-extension/media/readme-token-context.png" alt="Diagrama conceitual, sem métricas, dos caminhos de contexto para o Copilot" width="100%">
</p>

A estimativa exibida pela extensão é local, independente do tokenizer do modelo e calculada sobre o texto armazenado (aproximadamente quatro bytes UTF-8 por token estimado). O GitHub Copilot não fornece à extensão o consumo faturado/exato por modelo. Não há alegação de economia medida ou garantida.

## Segurança, privacidade e workspaces

- A memória ativa fica em MongoDB local; o modelo de embeddings e a busca semântica também são executados localmente. A consulta local não chama IA nem internet.
- Registros `WORKSPACE` são filtrados pelo workspace escolhido. Registros compartilhados continuam sujeitos aos filtros de compatibilidade, segurança e procedência.
- Encaminhar um pedido e o contexto reutilizado ao GitHub Copilot só ocorre após ação explícita. O processamento remoto segue as condições e políticas do GitHub Copilot e do Visual Studio Code.
- Aceitar uma solução da memória não autoriza gravação, comandos ou testes. Escritas exigem prévia, Workspace Trust, confirmação separada e proteção contra sobrescrita. O piloto de implementação local é restrito a novos arquivos Java/JUnit compatíveis; testes Maven também têm autorização própria.
- A WebView usa política de conteúdo restritiva e não carrega recursos remotos. A extensão não inclui backend, MongoDB Atlas nem outro provedor de IA.

## Instalação e configuração

**Requisitos:** Visual Studio Code 1.137 ou compatível com o manifesto, acesso ao GitHub Copilot e um servidor MongoDB local em execução. MongoDB não é instalado, iniciado ou removido pela extensão.

Quando a listagem oficial estiver disponível, instale **AI Dev Assistant** pelo Visual Studio Marketplace. Enquanto isso, instale o VSIX oficial fornecido para a versão desejada:

```powershell
code --install-extension .\ai-dev-assistant-0.1.15.vsix
```

Abra **AI Dev Assistant → Chat** na barra lateral. Os padrões da memória são `mongodb://127.0.0.1:27017` e o banco `ai_dev_assistant_v2`. Para alterá-los, use `aiDevAssistant.mongodb.uri` e `aiDevAssistant.mongodb.database` nas configurações do VS Code. Não grave credenciais em configurações versionadas ou compartilhadas. Consulte **MongoDB Status** para verificar disponibilidade.

## Exemplos de utilização

1. **Reuso local:** solicite uma solução já conhecida no workspace. Se o resultado for FULL, revise e aceite a resposta; não há encaminhamento automático.
2. **Complemento:** peça uma alteração com requisitos explícitos. Em PARTIAL, confira os requisitos residuais e autorize o envio ao Copilot; se não for seguro separar o complemento, a extensão conserva a solicitação completa.
3. **Sem correspondência:** em NONE, use **Implementar com Copilot** somente se quiser encaminhar a solicitação original.
4. **Administração:** use a central de controle para consultar, desativar ou reativar memórias e revisar estatísticas.
5. **Captura opcional:** habilite **AI Dev Assistant: Enable Automatic Interaction Capture** apenas se desejar registrar interações correlacionadas. Desative com **AI Dev Assistant: Disable Automatic Interaction Capture**.

Uma pergunta conceitual não oferece edição ou execução. Uma solicitação de implementação continua sujeita aos controles próprios da ação.

## Tecnologias e escopo

| Camada | Tecnologia / responsabilidade |
| --- | --- |
| Extensão | TypeScript no Extension Host e APIs nativas do VS Code. |
| Interface | WebviewView local, com estado visual volátil por workspace; administração em TreeView nativa. |
| Persistência | Driver oficial Node.js para MongoDB local; memória e histórico de interações ficam em coleções distintas. |
| Busca semântica | Modelo multilíngue MiniLM, tokenizer e ONNX Runtime Web/WASM, com carregamento lazy após miss exato. |
| IA generativa | GitHub Copilot, após encaminhamento explícito; ferramentas nativas e seletor do usuário são preservados. |

**Estado experimental:** a direção formal R8-09-A1, avaliações NLI e o roteamento especializado G1 não estão habilitados como decisão de produção. Os diagramas mostram apenas a arquitetura implementada no produto; protótipos experimentais não são apresentados como recursos liberados.

## Desenvolvimento

Requisitos de desenvolvimento: Node.js compatível com o lockfile e dependências da extensão. MongoDB local só é necessário para cenários de integração operacional; não é requisito para compilar o código TypeScript.

```powershell
cd .\vscode-extension
npm ci
npm run compile
npm test
npm run package:vsix
```

Abra a raiz do repositório no VS Code e use **Run Extension (F5)** para desenvolvimento. O empacotamento oficial parte da pasta `vscode-extension`. Consulte as fontes canônicas antes de alterar contratos:

- [Especificação do produto](docs/product-specification.md)
- [Arquitetura e mapa do código](docs/architecture.md)
- [Roadmap e estado](docs/roadmap.md)
- [Operação e validação manual](docs/operations.md)
- [Critérios de aceite do VSIX](docs/mvp-acceptance-criteria.md)
- [ADRs aceitos](docs/decisions/)

## Projeto, autoria e licenças

- **Autoria:** Paulo Dantas.
- **Repositório oficial:** [github.com/pjrdantas/ai-dev-assistant](https://github.com/pjrdantas/ai-dev-assistant).
- **Licença do produto:** [Apache-2.0](LICENSE).
- **Componentes redistribuídos:** [avisos e atribuições de terceiros](vscode-extension/THIRD_PARTY_NOTICES.md).
- **Problemas e contribuições:** use as ferramentas de Issues e Pull Requests do repositório oficial.
