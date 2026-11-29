# Third-party notices

Este VSIX redistribui os artefatos e runtimes abaixo. As versões e licenças foram lidas
dos `package.json` instalados e do `package-lock.json` usados para gerar o pacote.

## Modelo de embedding

`sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2`, revisão
`e8f8c211226b894fcb81acc59f3b34ba3efd5f42`, é fornecido pelo projeto
[Sentence Transformers](https://huggingface.co/sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2)
sob Apache-2.0. O VSIX redistribui o artefato quantizado AVX2
`onnx/model_quint8_avx2.onnx` como `models/paraphrase-multilingual-minilm/model.onnx` e
o `tokenizer.json` correspondente. Consulte também
`models/paraphrase-multilingual-minilm/README.md` para hashes e finalidade.

## Runtime distribuído

| Componente | Versão | Licença declarada | Origem |
| --- | ---: | --- | --- |
| `@huggingface/tokenizers` | 0.2.0 | Apache-2.0 | https://github.com/huggingface/tokenizers.js |
| `onnxruntime-web` | 1.29.0 | MIT | https://github.com/microsoft/onnxruntime |
| `onnxruntime-common` | 1.29.0 | MIT | https://github.com/microsoft/onnxruntime |
| `flatbuffers` | 25.9.23 | Apache-2.0 | https://github.com/google/flatbuffers |
| `long` | 5.3.2 | Apache-2.0 | https://github.com/dcodeIO/long.js |
| `guid-typescript` | 1.0.9 | ISC | https://github.com/NicolasDeveloper/guid-typescript |
| `platform` | 1.3.6 | MIT | https://github.com/bestiejs/platform.js |
| `protobufjs` e pacotes `@protobufjs/*` | 7.6.6 / 1.x / 2.0.5 | BSD-3-Clause | https://github.com/protobufjs/protobuf.js |

Os pacotes `@protobufjs/*` efetivamente distribuídos são `aspromise@1.1.2`,
`base64@1.1.2`, `codegen@2.0.5`, `eventemitter@1.1.1`, `fetch@1.1.1`, `float@1.0.2`,
`path@1.1.2`, `pool@1.1.0` e `utf8@1.1.2`.

## Avisos de licença para dependências do ONNX Runtime

O manifesto da extensão declara `onnxruntime-web@1.29.0` como dependência direta; o
lockfile declara `onnxruntime-common@1.29.0` e `guid-typescript@1.0.9` como dependências
transitivas incluídas na árvore de produção. Esses três pacotes são distribuídos com a
extensão. O pacote .NET `Microsoft.ML.OnnxRuntime` citado abaixo serve para confirmar a
licença oficial da mesma versão do projeto ONNX Runtime; ele próprio não é dependência
nem componente distribuído por este VSIX. A página NuGet registra a versão 1.29.0 e o
commit de origem `2e2543fbe9fae542f921d47a72d21d5a4ef0b710`.

### ONNX Runtime — MIT

Aplicável a `onnxruntime-web@1.29.0` e `onnxruntime-common@1.29.0`, ambos declarados
MIT. A licença oficial da versão 1.29.0 está publicada na [página de licença NuGet do
ONNX Runtime](https://www.nuget.org/packages/Microsoft.ML.OnnxRuntime/1.29.0/License).
O aviso oficial preserva a atribuição a Microsoft Corporation:

```text
MIT License

Copyright (c) Microsoft Corporation

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### guid-typescript — ISC

`guid-typescript@1.0.9` é dependência transitiva de `onnxruntime-web` e consta na
declaração de componentes de código aberto da SecureRelease com licença ISC e copyright
de Nicolas Silva dos Santos. A [declaração Enreach para a versão 1.0.9](https://confloss.atlassian.net/wiki/spaces/OSS/pages/852921/guid-typescript)
confirma versão, licença, fonte original e atribuição; o [relatório de atribuições
SecureRelease](https://www.securerelease.us/SecureReleaseAttributions.html) confirma o
artefato `guid-typescript-1.0.9.tgz` e o mesmo copyright.

```text
ISC License

Copyright (c) Nicolas Silva dos Santos

Permission to use, copy, modify, and/or distribute this software for any purpose
with or without fee is hereby granted, provided that the above copyright notice
and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND
FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS
OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER
TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF
THIS SOFTWARE.
```

As demais licenças Apache-2.0, MIT, ISC e BSD-3-Clause dos componentes listados acima
continuam sujeitas à preservação dos respectivos textos e avisos de copyright/atribuição
aplicáveis na redistribuição. Este documento não altera os termos das licenças nem as
versões das dependências.

## Lucide Brain Circuit icon

The extension includes the `brain-circuit` symbol from Lucide in `media/brain-circuit.svg` and in the 512 × 512 `media/ai-dev-assistant-icon.png`. The upstream symbol geometry is preserved; the SVG uses the requested `#60A5FA` stroke, and the PNG places that symbol on the requested `#142438` rounded-square background.

- Official icon page: https://lucide.dev/icons/brain-circuit
- Upstream SVG source: https://github.com/lucide-icons/lucide/blob/fb39c7795ca8ca5ae600267efe0afea970832afb/icons/brain-circuit.svg
- License: [ISC](https://github.com/lucide-icons/lucide/blob/main/LICENSE)
- Copyright: © 2026 Lucide Icons and Contributors

```text
ISC License

Copyright (c) 2026 Lucide Icons and Contributors

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
```
