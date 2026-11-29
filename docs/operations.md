# Operação e validação manual

## Ambiente

Use VS Code compatível com o [manifesto](../vscode-extension/package.json), GitHub Copilot e MongoDB local. O padrão é mongodb://127.0.0.1:27017, database ai_dev_assistant_v2. Configure aiDevAssistant.mongodb.uri e aiDevAssistant.mongodb.database sem gravar credenciais em configuração compartilhada. MongoDB Status informa disponibilidade. Java/Maven são ferramentas do workspace quando o cenário exige, sem compor a extensão.

Para desenvolvimento, use **Run Extension** via F5 convencional e abra o workspace escolhido. Para validar uma distribuição autorizada, instale a revisão candidata conforme o [checklist de aceite](mvp-acceptance-criteria.md). A instalação não inicia ou apaga MongoDB. Preserve dados ao atualizar ou desinstalar. O VSIX estável 0.1.14 serve para rollback e possui manuais próprios.

## Cenários operacionais

1. Abra **AI Dev Assistant > Chat**. Confirme que o agente interno não aparece no seletor de agentes. No chat nativo, confira o model picker. Quando a tarefa permitir, verifique pesquisa e leitura de arquivo fechado, edição multiarquivo, terminal, build e testes.
2. Repita um pedido elegível para busca exata e aceite a solução sem encaminhar. Faça uma consulta de miss exato para verificar busca semântica, ONNX lazy e adequação do contexto. Compare FULL, PARTIAL e NONE sem ignorar requisitos residuais.
3. Abra **Consultar memórias armazenadas** na central e selecione uma memória. Confira a exibição completa no chat e a ausência de uma nova consulta, alteração ou ação. Para administração, use estatísticas, desativação e reativação individual, em lote ou de invalidadas. Desativar ou reativar preserva o conteúdo original e o embedding.
4. Se habilitou captura, autorize um encaminhamento e confira o prompt e o workspace na mesma janela. Confirme correlação, resposta final e recuperação na repetição. Um chat nativo sem marcador não deve ser capturado. Use os contadores antes/depois sem apagar histórico.
5. Para implementação local compatível, revise o código e testes apresentados na prévia. Autorize a criação apenas no workspace confiável. Verifique conflito sem sobrescrita e salve arquivos criados antes de testar. Para pedido exclusivamente de testes, autorize a execução local separadamente. Confira o resumo Surefire e o provider JUnit. Zero testes, resumo ausente ou ausência de evidência JUnit não aprovam. Se houver artefato Maven residual, o HUMAN decide sobre limpeza conforme o cenário. Não encadeie comandos automaticamente.
6. Uma consulta conceitual não deve oferecer ações de implementação ou testes. Ao alternar workspaces, verifique que registros WORKSPACE não cruzam a fronteira. Verifique Workspace Trust, cancelamento e falhas explicitamente quando aplicável à mudança.

Confirmações nativas de Language Model Tools são controladas pelo VS Code. Revise os dados e a autorização de saveMemory. Aceitar conhecimento não autoriza execução.

## Captura automática e diagnóstico

Habilite pelo comando **AI Dev Assistant: Enable Automatic Interaction Capture**, com consentimento. A extensão instala os eventos userPromptSubmitted e agentStop no registro próprio ai-dev-assistant-capture.json sob o diretório hooks de COPILOT_HOME ou de ~/.copilot. O escopo é do usuário, com filtro por correlação do produto. Launchers gerenciados em ~/.copilot/ai-dev-assistant usam o executável da extensão, sem depender de node no PATH. A ativação da extensão não instala hooks. A desativação remove apenas artefatos reconhecidos como próprios. Em conflito, preserve os de terceiros. A disponibilidade depende do runtime, políticas e workspace.

No Windows, o launcher escreve diagnóstico sanitizado em ~/.copilot/ai-dev-assistant/hook-diagnostics.jsonl. Compare os tempos com 15 s no Submit e 5 s no Stop. Confirme os estados em **Show Interaction Statistics**. Log de CLI iniciada ou exit code zero não prova captura. Use a [evidência 25CR](architecture.md#etapa-25cr) para interpretar tempos de launcher, Node e MongoDB. Atualizações de hooks instalados fora da raiz são acionadas pelo HUMAN na extensão.

Ative aiDevAssistant.diagnostics.recovery temporariamente quando necessário. O canal AI Dev Assistant mostra fingerprint truncado e tamanho do prompt, versão, origem técnica, similaridade, compatibilidade, equivalência, limiar e motivo, com até 32 candidatos. Prompts e respostas completos, embeddings, caminhos privados e credenciais ficam fora. Desative depois da inspeção. A configuração não realiza consultas adicionais por si só.

## Legado JSON

`knowledge-v1.json` e `FileLocalMemoryStore` permanecem exclusivamente para migração
histórica e seus testes de durabilidade. MongoDB é o store ativo.

## Parâmetros operacionais do legado JSON

Os valores abaixo são os defaults efetivamente definidos em `FileLocalMemoryStore`; não
representam recomendação nem configuração externa do usuário.

- `MAX_CORRUPTION_BACKUPS`: `5`. Após renomear uma memória inválida, o store mantém no
  máximo os cinco backups próprios mais recentes, ordenados por `mtime` decrescente e,
  em empate, por nome decrescente.
- stale lock: `30.000 ms`. Um arquivo `.lock` somente é removido após esse tempo desde
  seu `mtime`; um lock mais novo permanece intacto.
- timeout de aquisição: `1.000 ms`. Sem adquirir ou recuperar um lock obsoleto nesse
  prazo, a operação falha sem executar a escrita protegida.
- retry/backoff: intervalo fixo de `10 ms` entre tentativas enquanto não atinge o
  timeout. Não há backoff exponencial.

Para o arquivo principal `knowledge-v1.json`, os formatos gerados são:

```text
backup: knowledge-v1.corrupt.<YYYYMMDDTHHMMSSmmmZ>.<uuid>.json
lock:   knowledge-v1.json.lock
temp:   knowledge-v1.json.<uuid>.tmp
```

O padrão de retenção aceita somente backups próprios com timestamp UTC e UUID em
minúsculas hexadecimais; arquivos de nome parecido não são candidatos à remoção. Arquivos
temporários órfãos não são lidos como memória: somente o arquivo principal é interpretado
na leitura.

## Build e distribuição

Compile a partir da raiz com o TypeScript local:

```powershell
node .\vscode-extension\node_modules\typescript\bin\tsc -p .\vscode-extension\tsconfig.json
```


A emissão atualiza out/src/extension.js. Para validar a distribuição com autorização, consulte o [workflow](../.github/workflows/ci.yml) e os [critérios de aceite](mvp-acceptance-criteria.md). Instalação de dependências, testes, verificação ONNX, audit/SBOM, empacotamento e publicação são operações separadas. O comando npm run compile limpa out antes de emitir. Para desinstalar, use code --uninstall-extension ai-dev-assistant-hia.ai-dev-assistant-hia.

A extensão apresenta estimativas locais de tokens. Economia exige observação equivalente e medição disponível do serviço; os limites experimentais vigentes estão na [arquitetura](architecture.md#estado-experimental-de-arquitetura-e-governanca).
