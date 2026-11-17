# R8-05-B — Manifesto do holdout semântico independente

Status: **aguardando revisão humana; não aprovado e não congelado**.

## Conteúdo

- Versão do dataset: `r8-05-b-independent-holdout-v1`
- Casos: 100, sendo 50 `pt` e 50 `en`
- Adversariais: 48 (48%)
- Domínios: Java 18, REST 16, SQL 14, Kafka 13, Python 13, TypeScript 10,
  COBOL 7 e entendimento geral 9
- Requisitos rotulados: 200 (dois por caso)
- Avaliações permitidas: `SATISFIED`, `MISSING`, `CONTRADICTED`, `UNKNOWN`
- Agregados permitidos: `FULL`, `PARTIAL`, `NONE`
- Famílias: 100 identificadores únicos, sem reutilização dos marcadores legados

Os casos foram escritos como cenários independentes; os pares em português e inglês não
são traduções entre si. As referências foram registradas no fixture antes de qualquer
adapter, e o fixture não é importado pela interface de inferência nem pela política
híbrida. Não houve execução de modelo, download, lexical scoring ou tuning contra este
holdout.

## Validação automática

Implementada em `vscode-extension/test/fixtures/experimental-nli/r8-05-b-validation.ts`
e coberta por `vscode-extension/test/r8-05-b-independent-holdout.test.ts`:

- IDs de caso e de requisito duplicados: 0
- Pares request/evidence idênticos: 0
- Famílias repetidas: 0
- Famílias dos datasets legados R8-01, R8-02-B e calibração: 0
- Justificativas ausentes: 0
- Assessments inválidos: 0
- Classificações agregadas inconsistentes: 0
- Distribuição de idioma: 50/50
- Distribuição adversarial: 48/100

`npx tsc -p ./ --noEmit --pretty false`: **PASS**.

O teste Node específico não pôde ser executado porque os arquivos compilados existentes
em `vscode-extension/out` estão bloqueados por outro processo (`EPERM`). O comando
`npm run compile` também não pôde limpar `out`; nenhum arquivo travado foi removido,
substituído ou movido, e nenhuma cópia/árvore alternativa foi criada.

Essas verificações são estruturais e baseadas em metadata. Elas não podem provar
independência semântica completa, ausência de paráfrases próximas ou ausência de
influência indireta de calibração. Esses pontos exigem revisão humana independente.

## Checksums SHA-256

Calculados em 2026-11-16:

| Arquivo | SHA-256 |
|---|---|
| `vscode-extension/test/fixtures/experimental-nli/r8-05-b-independent-holdout.ts` | `38FF8DB6A1A549019A88B737FFB93DE91F958115BFA9D74C13B48F4AC4FB242C` |
| `vscode-extension/test/fixtures/experimental-nli/r8-05-b-validation.ts` | `B298BF9CF96FD4CDB205AD4E073250B254B73352CF49BA405692F6C56494ADCD` |

## Revisão humana pendente

Antes de congelar, dois revisores independentes devem confirmar, por amostragem e depois
por leitura integral, que cada cenário é semanticamente distinto de calibração, R8-01 e
R8-02-B; confirmar os casos marcados `humanReviewRequired`; resolver todos os `UNKNOWN`;
e registrar aprovação, data, revisores e novo checksum. Até lá, este holdout não deve ser
usado para medir o evaluator nem para ajustar thresholds, adapter ou política híbrida.
