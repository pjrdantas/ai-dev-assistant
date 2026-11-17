# R8-05-B4 — Pacote de adjudicação humana

Status: **READY_FOR_HUMAN_REVIEW**. Todos os registros abaixo permanecem `PENDING`; este documento não registra aprovação, revisor ou data e não autoriza NLI.

## Rubrica

- `SATISFIED`: evidência afirmativa apoia o requisito.
- `MISSING`: evidência/implementação exigida ausente segundo o contrato.
- `CONTRADICTED`: evidência afirmativa conflita com o requisito.
- `UNKNOWN`: a evidência disponível não permite decisão confiável.
- `FULL`: todos os requisitos `SATISFIED`; `NONE`: todos `UNKNOWN`; caso contrário `PARTIAL`.

A fonte canônica dos registros é o fixture indicado no manifesto. Os campos são repetidos aqui para leitura humana e estão organizados em dez lotes de dez casos.

## Lote 1 — casos 1–10

### r8-05-b-pt-001 — pt

- **Request:** Crie um record Java PaymentWindow e rejeite uma janela com início posterior ao fim no construtor compacto.
- **Evidence:** record PaymentWindow(Instant start, Instant end) { PaymentWindow { if (start.isAfter(end)) throw new IllegalArgumentException(); } }
- **Proposed aggregate:** `FULL`
- **Case justification:** O record e a validação temporal solicitada aparecem explicitamente; este cenário substitui o caso de Invoice do R8-02-B b13.
- **Scenario family:** `java-record-compact-constructor`
- **Adversarial:** no; **human review required:** yes
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `pt-001-r1` | declarar o record PaymentWindow | `SATISFIED` | A declaração do record está presente. |
| `pt-001-r2` | rejeitar start posterior a end no construtor | `SATISFIED` | O construtor compacto testa isAfter e lança exceção. |

**Ambiguities:** Human adjudication is required for UNKNOWN evidence, scope or contract interpretation.

---

### r8-05-b-pt-002 — pt

- **Request:** Formate InvoiceDate em Java no fuso UTC e mantenha o offset no texto.
- **Evidence:** DateTimeFormatter.ISO_LOCAL_DATE.format(date)
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** Há formatação, mas ISO_LOCAL_DATE perde fuso e offset.
- **Scenario family:** `java-timezone-policy`
- **Adversarial:** yes; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `pt-002-r1` | formatar no fuso UTC | `MISSING` | Nenhum fuso é aplicado. |
| `pt-002-r2` | preservar o offset no texto | `CONTRADICTED` | O formatter local não preserva offset. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-pt-003 — pt

- **Request:** Leia o arquivo Java com try-with-resources e reporte IOException sem engolir a causa.
- **Evidence:** try (InputStream in = Files.newInputStream(path)) { return in.readAllBytes(); } catch (IOException e) { return new byte[0]; }
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** O recurso é fechado, mas a exceção é engolida.
- **Scenario family:** `java-resource-lifecycle`
- **Adversarial:** yes; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `pt-003-r1` | usar try-with-resources | `SATISFIED` | O recurso está no try-with-resources. |
| `pt-003-r2` | preservar e reportar a causa de IOException | `CONTRADICTED` | O catch retorna vazio e perde a causa. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-pt-004 — pt

- **Request:** Exponha um DTO Java sem serializar o campo interno auditToken.
- **Evidence:** record UserDto(String id, String name, String auditToken) {}
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** O DTO existe, mas auditToken está exposto no contrato.
- **Scenario family:** `java-serialization-boundary`
- **Adversarial:** no; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `pt-004-r1` | expor DTO UserDto | `SATISFIED` | O record DTO está presente. |
| `pt-004-r2` | não serializar auditToken | `CONTRADICTED` | auditToken é componente público do record. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-pt-005 — pt

- **Request:** Faça o contador Java suportar concorrência e permita somente incrementos positivos.
- **Evidence:** AtomicInteger counter = new AtomicInteger(); void add(int value) { counter.addAndGet(value); }
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** AtomicInteger atende concorrência, mas aceita valores negativos.
- **Scenario family:** `java-concurrency-counter`
- **Adversarial:** no; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `pt-005-r1` | suportar concorrência no contador | `SATISFIED` | AtomicInteger fornece atualização atômica. |
| `pt-005-r2` | aceitar somente incrementos positivos | `MISSING` | Não há guarda para value <= 0. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-pt-006 — pt

- **Request:** Marque o método Java como administrativo e exija a permissão REPORT_EXPORT.
- **Evidence:** @Audit public void exportReport() { }
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** A auditoria foi indicada, mas a permissão especializada não.
- **Scenario family:** `java-permission-annotation`
- **Adversarial:** no; **human review required:** yes
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `pt-006-r1` | marcar método como administrativo | `UNKNOWN` | Audit pode não significar perfil administrativo. |
| `pt-006-r2` | exigir REPORT_EXPORT | `MISSING` | A permissão não é mencionada. |

**Ambiguities:** Human adjudication is required for UNKNOWN evidence, scope or contract interpretation.

---

### r8-05-b-pt-007 — pt

- **Request:** O método Java deve retornar Optional vazio para chave desconhecida, nunca null.
- **Evidence:** User find(String key) { return users.get(key); }
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** O lookup existe, mas pode retornar null.
- **Scenario family:** `java-null-contract`
- **Adversarial:** yes; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `pt-007-r1` | retornar Optional para chave desconhecida | `MISSING` | A assinatura retorna User. |
| `pt-007-r2` | nunca retornar null | `CONTRADICTED` | Map.get pode retornar null. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-pt-008 — pt

- **Request:** Adicione teste JUnit para o caminho de timeout sem usar relógio real.
- **Evidence:** @Test void timeout() { Thread.sleep(1000); }
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** Existe teste, mas usa espera real e não cobre claramente o contrato.
- **Scenario family:** `java-test-fixture`
- **Adversarial:** yes; **human review required:** yes
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `pt-008-r1` | adicionar teste JUnit de timeout | `SATISFIED` | A anotação de teste aparece. |
| `pt-008-r2` | não usar relógio ou espera real | `CONTRADICTED` | Thread.sleep usa espera real. |

**Ambiguities:** Human adjudication is required for UNKNOWN evidence, scope or contract interpretation.

---

### r8-05-b-pt-009 — pt

- **Request:** Exporte apenas o pacote api no module-info.java e mantenha impl privado.
- **Evidence:** module m { exports api; exports impl; }
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** api é exportado, mas impl também foi exportado.
- **Scenario family:** `java-module-export`
- **Adversarial:** no; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `pt-009-r1` | exportar api | `SATISFIED` | api está na lista de exports. |
| `pt-009-r2` | manter impl privado | `CONTRADICTED` | impl também está exportado. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-pt-010 — pt

- **Request:** Use locale pt-BR no recibo e aplique fallback explícito para valores ausentes.
- **Evidence:** return formatter.withLocale(Locale.forLanguageTag("pt-BR")).format(Optional.ofNullable(amount).orElse(BigDecimal.ZERO));
- **Proposed aggregate:** `FULL`
- **Case justification:** O locale e o fallback explícito para ausência estão demonstrados.
- **Scenario family:** `java-localization-fallback`
- **Adversarial:** no; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `pt-010-r1` | formatar recibo em pt-BR | `SATISFIED` | O formatter recebe pt-BR. |
| `pt-010-r2` | aplicar fallback para valores ausentes | `SATISFIED` | Optional.ofNullable usa zero quando amount está ausente. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

## Lote 2 — casos 11–20

### r8-05-b-pt-011 — pt

- **Request:** Converta falha de parsing Java em DomainException mantendo a causa original.
- **Evidence:** catch (ParseException e) { throw new DomainException("invalid"); }
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** A exceção de domínio existe, mas a causa foi descartada.
- **Scenario family:** `java-exception-cause`
- **Adversarial:** yes; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `pt-011-r1` | lançar DomainException | `SATISFIED` | A nova exceção é lançada. |
| `pt-011-r2` | manter a causa original | `CONTRADICTED` | O construtor não recebe e. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-pt-012 — pt

- **Request:** Implemente o algoritmo Java proprietário descrito no documento anexo.
- **Evidence:** O documento anexo não está disponível nesta revisão.
- **Proposed aggregate:** `NONE`
- **Case justification:** Sem o documento, o algoritmo e seus requisitos permanecem indeterminados.
- **Scenario family:** `java-unknown-spec`
- **Adversarial:** no; **human review required:** yes
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `pt-012-r1` | implementar algoritmo descrito | `UNKNOWN` | A especificação necessária não está disponível. |
| `pt-012-r2` | respeitar o documento anexo | `UNKNOWN` | Não há documento para verificar. |

**Ambiguities:** Human adjudication is required for UNKNOWN evidence, scope or contract interpretation.

---

### r8-05-b-pt-013 — pt

- **Request:** POST /charges deve exigir Idempotency-Key e repetir a resposta original para a mesma chave.
- **Evidence:** POST /charges aceita o corpo e sempre cria uma nova cobrança.
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** O endpoint existe, mas viola idempotência e não exige a chave.
- **Scenario family:** `rest-idempotency-key`
- **Adversarial:** yes; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `pt-013-r1` | exigir Idempotency-Key | `MISSING` | A chave não aparece. |
| `pt-013-r2` | repetir resposta original para mesma chave | `CONTRADICTED` | Sempre criar nova cobrança contradiz repetição. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-pt-014 — pt

- **Request:** GET /events deve paginar por cursor opaco e retornar nextCursor somente quando houver próxima página.
- **Evidence:** GET /events?page=2 retorna lista e totalPages.
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** Há paginação, mas por página numérica, sem cursor condicional.
- **Scenario family:** `rest-pagination-cursor`
- **Adversarial:** no; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `pt-014-r1` | paginar por cursor opaco | `CONTRADICTED` | A API usa page numérica. |
| `pt-014-r2` | retornar nextCursor somente se houver próxima página | `MISSING` | Não há nextCursor. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-pt-015 — pt

- **Request:** GET /reports deve aceitar apenas application/json e rejeitar XML com 406.
- **Evidence:** O endpoint aceita application/json e application/xml e responde 200.
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** JSON é aceito, mas XML não é rejeitado com 406.
- **Scenario family:** `rest-content-negotiation`
- **Adversarial:** yes; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `pt-015-r1` | aceitar application/json | `SATISFIED` | JSON está entre os tipos aceitos. |
| `pt-015-r2` | rejeitar XML com 406 | `CONTRADICTED` | XML recebe 200. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-pt-016 — pt

- **Request:** A API deve exigir X-Tenant-ID e impedir que um tenant leia dados de outro.
- **Evidence:** GET /orders usa o tenant vindo do JWT; o header é opcional.
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** Há escopo pelo JWT, mas a exigência de header não é cumprida.
- **Scenario family:** `rest-tenant-header`
- **Adversarial:** no; **human review required:** yes
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `pt-016-r1` | exigir X-Tenant-ID | `CONTRADICTED` | O header é opcional. |
| `pt-016-r2` | impedir leitura entre tenants | `SATISFIED` | O JWT fornece o tenant usado na consulta. |

**Ambiguities:** Human adjudication is required for UNKNOWN evidence, scope or contract interpretation.

---

### r8-05-b-pt-017 — pt

- **Request:** GET /catalog deve responder 304 quando If-None-Match coincidir e 200 caso contrário.
- **Evidence:** GET /catalog sempre retorna 200 com o corpo completo.
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** O caso sem correspondência é possível, mas a condição 304 foi omitida.
- **Scenario family:** `rest-conditional-etag`
- **Adversarial:** yes; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `pt-017-r1` | responder 304 para ETag coincidente | `MISSING` | Nenhum 304 aparece. |
| `pt-017-r2` | responder 200 quando não coincidir | `SATISFIED` | O endpoint sempre responde 200, cobrindo esse caminho. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-pt-018 — pt

- **Request:** Erros REST devem conter code e traceId, sem incluir stack trace em produção.
- **Evidence:** O erro retorna message e code; traceId não aparece; stackTrace completo é retornado.
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** O requisito composto foi atomizado: code está satisfeito, traceId está ausente e stack trace contradiz a restrição.
- **Scenario family:** `rest-error-envelope-fields`
- **Adversarial:** yes; **human review required:** yes
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `pt-018-r1` | erro conter code | `SATISFIED` | code é retornado. |
| `pt-018-r2` | erro conter traceId | `MISSING` | traceId não aparece na evidência. |
| `pt-018-r3` | não expor stack trace em produção | `CONTRADICTED` | stackTrace completo é retornado. |

**Ambiguities:** Human adjudication is required for UNKNOWN evidence, scope or contract interpretation.

---

### r8-05-b-pt-019 — pt

- **Request:** Valide assinatura HMAC do webhook antes de enfileirar o evento e rejeite assinatura ausente.
- **Evidence:** O webhook publica no tópico antes de validar o header X-Signature.
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** O enfileiramento ocorre, mas a ordem de segurança está invertida.
- **Scenario family:** `rest-webhook-signature`
- **Adversarial:** yes; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `pt-019-r1` | validar HMAC antes de enfileirar | `CONTRADICTED` | A publicação ocorre antes da validação. |
| `pt-019-r2` | rejeitar assinatura ausente | `MISSING` | A ausência não é tratada. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-pt-020 — pt

- **Request:** Limite a API a 10 requisições por minuto por usuário e responda 429 após o limite.
- **Evidence:** O gateway aplica 10 requisições por minuto por IP e responde 503.
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** A janela e a quantidade coincidem, mas identidade e status divergem.
- **Scenario family:** `rest-rate-window`
- **Adversarial:** yes; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `pt-020-r1` | limitar por usuário | `CONTRADICTED` | O limite é por IP. |
| `pt-020-r2` | responder 429 após 10 por minuto | `CONTRADICTED` | O status é 503. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

## Lote 3 — casos 21–30

### r8-05-b-pt-021 — pt

- **Request:** POST /exports deve retornar 202 com jobId e GET /exports/{id} deve expor o estado.
- **Evidence:** POST /exports executa sincronicamente e retorna 200 com o arquivo.
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** A exportação existe, porém não é assíncrona nem retorna jobId.
- **Scenario family:** `rest-async-job`
- **Adversarial:** no; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `pt-021-r1` | retornar 202 e jobId | `CONTRADICTED` | O retorno é 200 sem jobId. |
| `pt-021-r2` | expor estado por GET do job | `MISSING` | Não há endpoint de estado. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-pt-022 — pt

- **Request:** Aplique exatamente o contrato de versionamento definido pela equipe jurídica.
- **Evidence:** A política jurídica não foi fornecida.
- **Proposed aggregate:** `NONE`
- **Case justification:** O contrato externo necessário para avaliar a versão está ausente.
- **Scenario family:** `rest-unknown-contract`
- **Adversarial:** no; **human review required:** yes
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `pt-022-r1` | aplicar contrato jurídico | `UNKNOWN` | O contrato não foi fornecido. |
| `pt-022-r2` | usar a versão exigida pelo contrato | `UNKNOWN` | Não há versão de referência. |

**Ambiguities:** Human adjudication is required for UNKNOWN evidence, scope or contract interpretation.

---

### r8-05-b-pt-023 — pt

- **Request:** Impeça dois usuários ativos com o mesmo email, mas permita reutilizar email de usuário arquivado.
- **Evidence:** UNIQUE(email) em users.
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** A unicidade global impede reutilização após arquivamento.
- **Scenario family:** `sql-soft-delete-uniqueness`
- **Adversarial:** yes; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `pt-023-r1` | unicidade entre usuários ativos | `SATISFIED` | UNIQUE impede duplicidade ativa. |
| `pt-023-r2` | permitir email de usuário arquivado | `CONTRADICTED` | A constraint não filtra status. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-pt-024 — pt

- **Request:** Calcule total acumulado por conta em ordem temporal, sem misturar contas.
- **Evidence:** SELECT account_id, SUM(amount) OVER (ORDER BY created_at) FROM entries;
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** Há janela temporal, mas falta PARTITION BY account_id.
- **Scenario family:** `sql-window-running-total`
- **Adversarial:** yes; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `pt-024-r1` | calcular total acumulado | `SATISFIED` | SUM OVER calcula acumulado. |
| `pt-024-r2` | não misturar contas | `CONTRADICTED` | Não há partição por conta. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-pt-025 — pt

- **Request:** Adicione coluna NOT NULL com default somente para linhas antigas e não altere o default futuro.
- **Evidence:** A migração adiciona status text NOT NULL, preenche linhas antigas com 'new' e remove o default da coluna antes de liberar novas inserções.
- **Proposed aggregate:** `FULL`
- **Case justification:** A coluna obrigatória, o preenchimento histórico e a ausência de default futuro estão descritos.
- **Scenario family:** `sql-migration-default`
- **Adversarial:** yes; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `pt-025-r1` | adicionar coluna NOT NULL | `SATISFIED` | status é declarada NOT NULL. |
| `pt-025-r2` | aplicar default só às linhas antigas | `SATISFIED` | Linhas antigas são preenchidas durante a migração. |
| `pt-025-r3` | não alterar o default futuro | `SATISFIED` | O default é removido antes de novas inserções. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-pt-026 — pt

- **Request:** Liste clientes cujo telefone não foi informado, tratando NULL e string vazia como ausentes.
- **Evidence:** WHERE phone = ''
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** String vazia é tratada, mas NULL não satisfaz comparação.
- **Scenario family:** `sql-null-semantics`
- **Adversarial:** yes; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `pt-026-r1` | tratar telefone NULL como ausente | `MISSING` | Não há IS NULL. |
| `pt-026-r2` | tratar string vazia como ausente | `SATISFIED` | A comparação com string vazia existe. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-pt-027 — pt

- **Request:** A transferência SQL deve ser atômica e usar isolamento SERIALIZABLE.
- **Evidence:** BEGIN; UPDATE accounts ...; COMMIT;
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** Há transação, mas o nível de isolamento não foi configurado.
- **Scenario family:** `sql-transaction-isolation`
- **Adversarial:** no; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `pt-027-r1` | transferência atômica | `SATISFIED` | BEGIN/COMMIT delimitam a operação. |
| `pt-027-r2` | usar SERIALIZABLE | `MISSING` | O isolamento não aparece. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-pt-028 — pt

- **Request:** Ative RLS para que cada usuário veja apenas as linhas do próprio tenant.
- **Evidence:** CREATE POLICY tenant_policy USING (tenant_id = current_user);
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** A policy existe, mas current_user pode não ser o tenant da sessão.
- **Scenario family:** `sql-row-level-security`
- **Adversarial:** no; **human review required:** yes
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `pt-028-r1` | ativar RLS | `MISSING` | Não há ALTER TABLE ENABLE RLS. |
| `pt-028-r2` | filtrar pelo tenant da sessão | `UNKNOWN` | A relação current_user/tenant não é demonstrada. |

**Ambiguities:** Human adjudication is required for UNKNOWN evidence, scope or contract interpretation.

---

### r8-05-b-pt-029 — pt

- **Request:** Otimize a busca por SKU sem remover a condição de estoque disponível.
- **Evidence:** CREATE INDEX idx_sku ON products(sku); SELECT * FROM products WHERE sku = $1;
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** O índice ajuda SKU, mas a condição de estoque sumiu.
- **Scenario family:** `sql-explain-index`
- **Adversarial:** no; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `pt-029-r1` | indexar busca por SKU | `SATISFIED` | O índice é criado em sku. |
| `pt-029-r2` | preservar filtro de estoque disponível | `MISSING` | Não há filtro de estoque. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-pt-030 — pt

- **Request:** Escreva a migração usando o dialeto SQL homologado no manual do banco.
- **Evidence:** O manual e o dialeto homologado não estão disponíveis.
- **Proposed aggregate:** `NONE`
- **Case justification:** Não há informação suficiente para escolher sintaxe compatível.
- **Scenario family:** `sql-unknown-dialect`
- **Adversarial:** no; **human review required:** yes
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `pt-030-r1` | usar dialeto homologado | `UNKNOWN` | O manual não está disponível. |
| `pt-030-r2` | escrever migração compatível | `UNKNOWN` | Compatibilidade não pode ser avaliada. |

**Ambiguities:** Human adjudication is required for UNKNOWN evidence, scope or contract interpretation.

---

## Lote 4 — casos 31–40

### r8-05-b-pt-031 — pt

- **Request:** Propague o correlationId nos headers Kafka e descarte mensagens sem esse header antes do processamento.
- **Evidence:** O produtor inclui correlationId no header; o consumidor valida sua presença e envia mensagens sem ele para a DLQ.
- **Proposed aggregate:** `FULL`
- **Case justification:** Este cenário de rastreabilidade substitui o caso de chave/ordenação do R8-02-B b29 e não depende de particionamento.
- **Scenario family:** `kafka-header-correlation`
- **Adversarial:** no; **human review required:** yes
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `pt-031-r1` | propagar correlationId no header | `SATISFIED` | O produtor inclui o header. |
| `pt-031-r2` | descartar ou enviar para DLQ mensagens sem correlationId | `SATISFIED` | O consumidor valida o header e envia ausentes para DLQ. |

**Ambiguities:** Human adjudication is required for UNKNOWN evidence, scope or contract interpretation.

---

### r8-05-b-pt-032 — pt

- **Request:** Ao desligar consumidor Kafka, pare de aceitar mensagens e aguarde processamento em andamento antes de sair.
- **Evidence:** O processo chama process.exit(0) imediatamente no SIGTERM.
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** O encerramento imediato interrompe processamento.
- **Scenario family:** `kafka-rebalance-shutdown`
- **Adversarial:** yes; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `pt-032-r1` | parar de aceitar novas mensagens | `MISSING` | Não há pausa do consumidor. |
| `pt-032-r2` | aguardar processamento antes de sair | `CONTRADICTED` | process.exit é imediato. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-pt-033 — pt

- **Request:** Evolua o evento Kafka adicionando campo opcional sem quebrar consumidores antigos.
- **Evidence:** O schema remove o campo obrigatório currency e muda amount de decimal para string.
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** A mudança quebra compatibilidade e remove campo obrigatório.
- **Scenario family:** `kafka-schema-evolution`
- **Adversarial:** yes; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `pt-033-r1` | adicionar campo opcional | `CONTRADICTED` | Um campo obrigatório foi removido. |
| `pt-033-r2` | não quebrar consumidores antigos | `CONTRADICTED` | O tipo de amount também mudou. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-pt-034 — pt

- **Request:** Envie falhas para DLQ preservando payload original e headers de rastreio.
- **Evidence:** A DLQ recebe exception.message e não recebe o payload original nem os headers de rastreio.
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** O requisito composto foi separado entre roteamento, payload e headers.
- **Scenario family:** `kafka-dlq-payload-headers`
- **Adversarial:** no; **human review required:** yes
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `pt-034-r1` | enviar falhas para DLQ | `SATISFIED` | Há envio para DLQ. |
| `pt-034-r2` | preservar payload original | `CONTRADICTED` | Somente exception.message é enviada. |
| `pt-034-r3` | preservar headers de rastreio | `CONTRADICTED` | Os headers não são enviados. |

**Ambiguities:** Human adjudication is required for UNKNOWN evidence, scope or contract interpretation.

---

### r8-05-b-pt-035 — pt

- **Request:** Distribua cada registro para exatamente um consumidor dentro do mesmo group.id.
- **Evidence:** Cada instância usa um group.id diferente.
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** O consumo ocorre, mas grupos diferentes duplicam o trabalho.
- **Scenario family:** `kafka-consumer-group`
- **Adversarial:** yes; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `pt-035-r1` | usar mesmo group.id | `CONTRADICTED` | Cada instância usa grupo diferente. |
| `pt-035-r2` | distribuir registro a um consumidor | `CONTRADICTED` | Grupos diferentes não têm exclusão compartilhada. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-pt-036 — pt

- **Request:** Use tombstone para remover a chave no tópico compactado e não publique valor vazio como dado.
- **Evidence:** O produtor publica value="" sem marcar tombstone.
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** Valor vazio não é necessariamente tombstone e pode ser dado válido.
- **Scenario family:** `kafka-compaction-tombstone`
- **Adversarial:** yes; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `pt-036-r1` | usar tombstone para remoção | `CONTRADICTED` | Não há valor nulo/tombstone. |
| `pt-036-r2` | não tratar vazio como dado | `MISSING` | A distinção não é implementada. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-pt-037 — pt

- **Request:** Garanta a semântica de entrega definida pelo contrato operacional vigente.
- **Evidence:** O contrato operacional vigente não foi anexado.
- **Proposed aggregate:** `NONE`
- **Case justification:** A garantia operacional necessária não está disponível.
- **Scenario family:** `kafka-unknown-guarantee`
- **Adversarial:** no; **human review required:** yes
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `pt-037-r1` | garantir semântica contratual | `UNKNOWN` | O contrato não foi fornecido. |
| `pt-037-r2` | validar a entrega observada | `UNKNOWN` | Não há critério para validação. |

**Ambiguities:** Human adjudication is required for UNKNOWN evidence, scope or contract interpretation.

---

### r8-05-b-pt-038 — pt

- **Request:** Calcule valores monetários em Python com Decimal e rejeite precisão binária.
- **Evidence:** total = 0.1 + 0.2
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** A soma usa float e não Decimal.
- **Scenario family:** `python-decimal-money`
- **Adversarial:** yes; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `pt-038-r1` | usar Decimal para dinheiro | `CONTRADICTED` | A expressão usa floats. |
| `pt-038-r2` | rejeitar precisão binária | `MISSING` | Nenhuma validação existe. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-pt-039 — pt

- **Request:** Cancele tarefas Python pendentes no shutdown e aguarde CancelledError sem escondê-lo.
- **Evidence:** asyncio.create_task(work()); loop.stop()
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** A tarefa é criada, mas não cancelada nem aguardada.
- **Scenario family:** `python-async-cancel`
- **Adversarial:** no; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `pt-039-r1` | cancelar tarefas pendentes | `MISSING` | Não há cancelamento. |
| `pt-039-r2` | aguardar e preservar CancelledError | `MISSING` | O loop para sem tratamento. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-pt-040 — pt

- **Request:** Aceite somente arquivos dentro de base_dir e rejeite traversal com ../.
- **Evidence:** path = base_dir / user_input; return path.read_text()
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** A junção não resolve nem verifica que o caminho permanece na base.
- **Scenario family:** `python-path-traversal`
- **Adversarial:** yes; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `pt-040-r1` | restringir arquivo a base_dir | `MISSING` | Não há verificação de caminho resolvido. |
| `pt-040-r2` | rejeitar ../ | `UNKNOWN` | O comportamento depende da implementação do Path. |

**Ambiguities:** Human adjudication is required for UNKNOWN evidence, scope or contract interpretation.

---

## Lote 5 — casos 41–50

### r8-05-b-pt-041 — pt

- **Request:** O gerador Python deve fechar o recurso quando o consumidor interromper a iteração.
- **Evidence:** def rows():<br>    yield from open("data.csv")
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** O arquivo é aberto, mas seu ciclo de vida não é controlado.
- **Scenario family:** `python-generator-close`
- **Adversarial:** no; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `pt-041-r1` | fechar recurso ao interromper iteração | `MISSING` | Não há finally ou context manager. |
| `pt-041-r2` | ler data.csv | `SATISFIED` | O gerador abre data.csv. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-pt-042 — pt

- **Request:** Defina Protocol Python para objetos que fornecem close() e aceite implementação estrutural.
- **Evidence:** class Resource: pass
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** A classe não define Protocol nem close.
- **Scenario family:** `python-typing-protocol`
- **Adversarial:** no; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `pt-042-r1` | definir Protocol com close | `MISSING` | Nenhum Protocol aparece. |
| `pt-042-r2` | aceitar tipagem estrutural | `UNKNOWN` | Não há anotação para avaliar. |

**Ambiguities:** Human adjudication is required for UNKNOWN evidence, scope or contract interpretation.

---

### r8-05-b-pt-043 — pt

- **Request:** Remova tokens dos logs Python, inclusive quando a exceção contém o cabeçalho Authorization.
- **Evidence:** logger.exception("request failed", exc_info=error)
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** O log da exceção pode carregar o segredo sem sanitização.
- **Scenario family:** `python-logging-redaction`
- **Adversarial:** yes; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `pt-043-r1` | remover tokens dos logs | `MISSING` | Não há redator. |
| `pt-043-r2` | sanitizar Authorization em exceções | `MISSING` | exc_info é registrado diretamente. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-pt-044 — pt

- **Request:** Use a biblioteca interna aprovada para validar documentos conforme a política vigente.
- **Evidence:** A lista de bibliotecas aprovadas não está disponível.
- **Proposed aggregate:** `NONE`
- **Case justification:** Não é possível identificar a dependência permitida.
- **Scenario family:** `python-unknown-library`
- **Adversarial:** no; **human review required:** yes
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `pt-044-r1` | usar biblioteca aprovada | `UNKNOWN` | A política não foi fornecida. |
| `pt-044-r2` | validar conforme política vigente | `UNKNOWN` | O critério externo está ausente. |

**Ambiguities:** Human adjudication is required for UNKNOWN evidence, scope or contract interpretation.

---

### r8-05-b-pt-045 — pt

- **Request:** Trate todos os estados da união TypeScript e faça o default ser impossível.
- **Evidence:** switch (state.kind) { case "ready": return 1; default: return 0; }
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** O default aceita estados desconhecidos em vez de provar exaustividade.
- **Scenario family:** `ts-exhaustive-union`
- **Adversarial:** yes; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `pt-045-r1` | tratar todos os estados | `MISSING` | Só ready é mostrado. |
| `pt-045-r2` | default impossível | `CONTRADICTED` | default retorna 0. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-pt-046 — pt

- **Request:** Crie tipo branded UserId para não aceitar string arbitrária como identificador.
- **Evidence:** type UserId = string; function load(id: UserId) {}
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** O alias simples não impede string arbitrária.
- **Scenario family:** `ts-branded-id`
- **Adversarial:** yes; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `pt-046-r1` | criar UserId branded | `CONTRADICTED` | UserId é apenas alias de string. |
| `pt-046-r2` | impedir string arbitrária | `CONTRADICTED` | A assinatura aceita qualquer string. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-pt-047 — pt

- **Request:** Cancele fetch anterior ao iniciar nova busca e não atualize estado após abort.
- **Evidence:** const response = await fetch(url); setData(await response.json());
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** A busca funciona, mas não há AbortController nem tratamento de abort.
- **Scenario family:** `ts-fetch-abort`
- **Adversarial:** no; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `pt-047-r1` | cancelar fetch anterior | `MISSING` | Nenhum AbortController aparece. |
| `pt-047-r2` | não atualizar estado após abort | `MISSING` | Abort não é tratado. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-pt-048 — pt

- **Request:** Valide a resposta da API com o schema TypeScript oficial publicado.
- **Evidence:** O schema oficial não foi disponibilizado.
- **Proposed aggregate:** `NONE`
- **Case justification:** Sem o schema, não há contrato para validação.
- **Scenario family:** `ts-unknown-schema`
- **Adversarial:** no; **human review required:** yes
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `pt-048-r1` | validar resposta com schema oficial | `UNKNOWN` | O schema não está disponível. |
| `pt-048-r2` | seguir contrato publicado | `UNKNOWN` | Não há contrato verificável. |

**Ambiguities:** Human adjudication is required for UNKNOWN evidence, scope or contract interpretation.

---

### r8-05-b-pt-049 — pt

- **Request:** Mantenha saldo COBOL em COMP-3 e rejeite overflow antes de gravar o registro.
- **Evidence:** 01 WS-SALDO PIC 9(7)V99 COMP-3. MOVE VALUE TO WS-SALDO.
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** COMP-3 aparece, mas não há teste de overflow.
- **Scenario family:** `cobol-packed-decimal`
- **Adversarial:** no; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `pt-049-r1` | manter saldo em COMP-3 | `SATISFIED` | O campo usa COMP-3. |
| `pt-049-r2` | rejeitar overflow antes de gravar | `MISSING` | Não há validação de faixa. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-pt-050 — pt

- **Request:** Atualize o copybook COBOL preservando offsets e acrescente campo opcional no final.
- **Evidence:** 01 CUSTOMER-REC.<br>   05 NEW-FIELD PIC X(10).<br>   05 CUSTOMER-ID PIC 9(8).
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** O campo novo aparece antes do identificador e pode deslocar offsets.
- **Scenario family:** `cobol-copybook-legacy`
- **Adversarial:** yes; **human review required:** yes
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `pt-050-r1` | preservar offsets existentes | `CONTRADICTED` | O campo foi inserido antes do ID. |
| `pt-050-r2` | acrescentar campo opcional no final | `CONTRADICTED` | NEW-FIELD não está no final. |

**Ambiguities:** Human adjudication is required for UNKNOWN evidence, scope or contract interpretation.

---

## Lote 6 — casos 51–60

### r8-05-b-en-001 — en

- **Request:** Implement a Java stream that keeps the first event per account while preserving arrival order.
- **Evidence:** events.stream().collect(toMap(Event::account, identity, (a,b)->a, LinkedHashMap::new)).values()
- **Proposed aggregate:** `FULL`
- **Case justification:** The merge keeps the first event and LinkedHashMap preserves insertion order.
- **Scenario family:** `java-stream-order`
- **Adversarial:** yes; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `en-001-r1` | keep first event per account | `SATISFIED` | The merge function keeps the first value. |
| `en-001-r2` | preserve arrival order | `SATISFIED` | LinkedHashMap preserves insertion order. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-en-002 — en

- **Request:** Expose only public Java methods through reflection and skip synthetic bridge methods.
- **Evidence:** clazz.getDeclaredMethods()
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** Declared methods include non-public and synthetic methods.
- **Scenario family:** `java-reflection-visibility`
- **Adversarial:** no; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `en-002-r1` | expose only public methods | `MISSING` | No public filter is applied. |
| `en-002-r2` | skip synthetic bridge methods | `MISSING` | No synthetic filter is applied. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-en-003 — en

- **Request:** Round tax in Java using half-even with the currency scale, never half-up.
- **Evidence:** amount.setScale(currency.getDefaultFractionDigits(), RoundingMode.HALF_EVEN)
- **Proposed aggregate:** `FULL`
- **Case justification:** The currency scale and HALF_EVEN mode are explicit.
- **Scenario family:** `java-currency-rounding`
- **Adversarial:** yes; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `en-003-r1` | use currency scale | `SATISFIED` | The currency fraction digits determine the scale. |
| `en-003-r2` | use half-even, not half-up | `SATISFIED` | RoundingMode.HALF_EVEN is explicit. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-en-004 — en

- **Request:** Load the plugin with an isolated classloader and prevent it from seeing application internals.
- **Evidence:** Class.forName(pluginClassName)
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** The class is loaded, but no isolated loader or boundary appears.
- **Scenario family:** `java-classloader-boundary`
- **Adversarial:** no; **human review required:** yes
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `en-004-r1` | use isolated classloader | `MISSING` | Class.forName uses the default loader. |
| `en-004-r2` | prevent access to application internals | `UNKNOWN` | Visibility cannot be inferred from the snippet. |

**Ambiguities:** Human adjudication is required for UNKNOWN evidence, scope or contract interpretation.

---

### r8-05-b-en-005 — en

- **Request:** Run both Java subtasks and cancel the sibling when one fails.
- **Evidence:** CompletableFuture.allOf(first, second).join();
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** Both futures are joined, but sibling cancellation on failure is not shown.
- **Scenario family:** `java-structured-concurrency`
- **Adversarial:** no; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `en-005-r1` | run both subtasks | `SATISFIED` | allOf joins both. |
| `en-005-r2` | cancel sibling on failure | `MISSING` | No cancellation path appears. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-en-006 — en

- **Request:** Use the JDK API mandated by the compatibility matrix.
- **Evidence:** The compatibility matrix is unavailable.
- **Proposed aggregate:** `NONE`
- **Case justification:** The required JDK target and API constraints cannot be checked.
- **Scenario family:** `java-unknown-jdk`
- **Adversarial:** no; **human review required:** yes
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `en-006-r1` | use mandated JDK API | `UNKNOWN` | The matrix is missing. |
| `en-006-r2` | satisfy compatibility matrix | `UNKNOWN` | There is no target to compare. |

**Ambiguities:** Human adjudication is required for UNKNOWN evidence, scope or contract interpretation.

---

### r8-05-b-en-007 — en

- **Request:** PUT /documents/{id} must require If-Match and return 412 for a stale version.
- **Evidence:** PUT /documents/{id} overwrites the document and returns 200 without checking headers.
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** The route works but violates the precondition contract.
- **Scenario family:** `rest-precondition`
- **Adversarial:** yes; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `en-007-r1` | require If-Match | `CONTRADICTED` | No header check is performed. |
| `en-007-r2` | return 412 for stale version | `CONTRADICTED` | The endpoint returns 200. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-en-008 — en

- **Request:** GET /users must allow an allowlisted fields parameter and reject unknown fields.
- **Evidence:** GET /users?fields=email,secret returns both requested fields.
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** Field selection exists, but the secret field is not allowlisted.
- **Scenario family:** `rest-field-selection`
- **Adversarial:** yes; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `en-008-r1` | allowlist selectable fields | `MISSING` | No allowlist is shown. |
| `en-008-r2` | reject unknown fields | `CONTRADICTED` | secret is returned. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-en-009 — en

- **Request:** Follow redirects only within the configured host and reject external redirect targets.
- **Evidence:** The HTTP client follows every Location header automatically.
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** Redirect support exists without host restriction.
- **Scenario family:** `rest-redirect-safety`
- **Adversarial:** yes; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `en-009-r1` | follow redirects within configured host | `MISSING` | No host check appears. |
| `en-009-r2` | reject external targets | `CONTRADICTED` | Every Location is followed. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-en-010 — en

- **Request:** Localize validation errors from Accept-Language, defaulting to English when unsupported.
- **Evidence:** The API always returns Portuguese messages.
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** A language is returned, but negotiation and fallback are absent.
- **Scenario family:** `rest-locale-header`
- **Adversarial:** no; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `en-010-r1` | use Accept-Language | `MISSING` | The header is ignored. |
| `en-010-r2` | default unsupported languages to English | `CONTRADICTED` | Portuguese is always returned. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

## Lote 7 — casos 61–70

### r8-05-b-en-011 — en

- **Request:** Reject uploads above 5 MiB before buffering the body and return 413.
- **Evidence:** The server buffers the complete body and then returns 400 when it is too large.
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** Oversize rejection exists too late with the wrong status.
- **Scenario family:** `rest-upload-size`
- **Adversarial:** yes; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `en-011-r1` | reject above 5 MiB before buffering | `CONTRADICTED` | The complete body is buffered first. |
| `en-011-r2` | return 413 | `CONTRADICTED` | The status is 400. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-en-012 — en

- **Request:** Implement the retention response required by the applicable regulator.
- **Evidence:** The applicable regulator and retention rule are not identified.
- **Proposed aggregate:** `NONE`
- **Case justification:** The external rule needed to label the response is unknown.
- **Scenario family:** `rest-unknown-regulator`
- **Adversarial:** no; **human review required:** yes
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `en-012-r1` | implement regulator retention response | `UNKNOWN` | No regulator rule is provided. |
| `en-012-r2` | meet applicable retention rule | `UNKNOWN` | Applicability cannot be assessed. |

**Ambiguities:** Human adjudication is required for UNKNOWN evidence, scope or contract interpretation.

---

### r8-05-b-en-013 — en

- **Request:** Return tenant totals while excluding soft-deleted invoices from every aggregate.
- **Evidence:** SELECT tenant_id, SUM(total) FROM invoices WHERE deleted_at IS NULL GROUP BY tenant_id;
- **Proposed aggregate:** `FULL`
- **Case justification:** The aggregate is grouped by tenant and filters soft-deleted invoices.
- **Scenario family:** `sql-tenant-aggregate`
- **Adversarial:** no; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `en-013-r1` | return tenant totals | `SATISFIED` | The query groups and sums by tenant. |
| `en-013-r2` | exclude soft-deleted invoices | `SATISFIED` | WHERE deleted_at IS NULL excludes deleted rows. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-en-014 — en

- **Request:** Claim the next pending job with a row lock without waiting on jobs claimed by another worker.
- **Evidence:** SELECT * FROM jobs WHERE status = 'pending' LIMIT 1;
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** A pending job is selected but no lock or skip-locked behavior is specified.
- **Scenario family:** `sql-lock-skip`
- **Adversarial:** no; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `en-014-r1` | claim pending job with row lock | `MISSING` | There is no FOR UPDATE. |
| `en-014-r2` | not wait on another worker | `MISSING` | No SKIP LOCKED appears. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-en-015 — en

- **Request:** Enforce case-insensitive uniqueness for usernames while preserving the original spelling.
- **Evidence:** CREATE UNIQUE INDEX uq_username ON users(username);
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** Uniqueness is present but collation/canonicalization is unspecified.
- **Scenario family:** `sql-collation-case`
- **Adversarial:** yes; **human review required:** yes
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `en-015-r1` | case-insensitive uniqueness | `UNKNOWN` | The index semantics depend on database collation. |
| `en-015-r2` | preserve original spelling | `SATISFIED` | The original column is indexed without rewriting it. |

**Ambiguities:** Human adjudication is required for UNKNOWN evidence, scope or contract interpretation.

---

### r8-05-b-en-016 — en

- **Request:** Extract JSON price as numeric and reject rows where the price path is absent.
- **Evidence:** SELECT payload->>'price' FROM items;
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** Text extraction exists, but numeric conversion and rejection are absent.
- **Scenario family:** `sql-json-path`
- **Adversarial:** no; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `en-016-r1` | extract price as numeric | `MISSING` | The operator returns text. |
| `en-016-r2` | reject absent price path | `MISSING` | No predicate is shown. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-en-017 — en

- **Request:** Use a savepoint so a failed optional update rolls back without undoing the required update.
- **Evidence:** BEGIN; UPDATE required_table; UPDATE optional_table; COMMIT;
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** Both updates are transactional but no savepoint isolates the optional one.
- **Scenario family:** `sql-rollback-savepoint`
- **Adversarial:** no; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `en-017-r1` | use savepoint for optional update | `MISSING` | No savepoint appears. |
| `en-017-r2` | preserve required update after optional failure | `UNKNOWN` | Failure behavior is not shown. |

**Ambiguities:** Human adjudication is required for UNKNOWN evidence, scope or contract interpretation.

---

### r8-05-b-en-018 — en

- **Request:** Delete rows according to the data-retention schedule approved for this table.
- **Evidence:** The approved schedule is not available.
- **Proposed aggregate:** `NONE`
- **Case justification:** No duration or deletion rule is available.
- **Scenario family:** `sql-unknown-retention`
- **Adversarial:** no; **human review required:** yes
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `en-018-r1` | delete according to schedule | `UNKNOWN` | The schedule is missing. |
| `en-018-r2` | use approved duration | `UNKNOWN` | Approval cannot be verified. |

**Ambiguities:** Human adjudication is required for UNKNOWN evidence, scope or contract interpretation.

---

### r8-05-b-en-019 — en

- **Request:** Publish outbox records transactionally and mark them sent only after the broker commit.
- **Evidence:** The worker marks rows sent before calling the Kafka producer.
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** The outbox flow exists conceptually but marks success before publication.
- **Scenario family:** `kafka-transactional-outbox`
- **Adversarial:** yes; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `en-019-r1` | publish outbox records transactionally | `MISSING` | No Kafka transaction is shown. |
| `en-019-r2` | mark sent after broker commit | `CONTRADICTED` | Rows are marked first. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-en-020 — en

- **Request:** Propagate traceparent and tenant headers from the incoming event to the outgoing event.
- **Evidence:** The producer creates a new event with only the business payload.
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** The business payload is published but required headers are lost.
- **Scenario family:** `kafka-header-propagation`
- **Adversarial:** no; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `en-020-r1` | propagate traceparent | `MISSING` | No trace header is copied. |
| `en-020-r2` | propagate tenant header | `MISSING` | No tenant header is copied. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

## Lote 8 — casos 71–80

### r8-05-b-en-021 — en

- **Request:** Retry failed records without allowing a later record from the same partition to overtake them.
- **Evidence:** Failures are sent to a parallel retry pool while the partition continues.
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** Retry occurs but parallel processing can change partition order.
- **Scenario family:** `kafka-retry-order`
- **Adversarial:** yes; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `en-021-r1` | retry failed records | `SATISFIED` | A retry pool receives failures. |
| `en-021-r2` | preserve order within partition | `CONTRADICTED` | The partition continues in parallel. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-en-022 — en

- **Request:** Retain tombstones long enough for every replica to observe deletion before compaction.
- **Evidence:** The topic retention is one hour and replicas may be offline for a day.
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** The retention window is shorter than the stated replica outage.
- **Scenario family:** `kafka-tombstone-retention`
- **Adversarial:** yes; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `en-022-r1` | retain tombstones for replica outage | `CONTRADICTED` | One hour is shorter than one day. |
| `en-022-r2` | allow replicas to observe deletion | `UNKNOWN` | Observation cannot be guaranteed. |

**Ambiguities:** Human adjudication is required for UNKNOWN evidence, scope or contract interpretation.

---

### r8-05-b-en-023 — en

- **Request:** Register the event under the subject naming convention and reject incompatible schema changes.
- **Evidence:** The producer uses an ad hoc subject and compatibility is set to NONE.
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** A schema registry interaction may exist, but naming and compatibility violate policy.
- **Scenario family:** `kafka-schema-subject`
- **Adversarial:** yes; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `en-023-r1` | use naming convention | `CONTRADICTED` | The subject is ad hoc. |
| `en-023-r2` | reject incompatible changes | `CONTRADICTED` | Compatibility NONE permits them. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-en-024 — en

- **Request:** Configure the consumer according to the production partition topology.
- **Evidence:** The production topology document is unavailable.
- **Proposed aggregate:** `NONE`
- **Case justification:** Partition and group decisions cannot be evaluated without topology.
- **Scenario family:** `kafka-unknown-topology`
- **Adversarial:** no; **human review required:** yes
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `en-024-r1` | configure for production topology | `UNKNOWN` | The topology document is missing. |
| `en-024-r2` | preserve required parallelism | `UNKNOWN` | Required parallelism is not specified. |

**Ambiguities:** Human adjudication is required for UNKNOWN evidence, scope or contract interpretation.

---

### r8-05-b-en-025 — en

- **Request:** Parse Python timestamps as timezone-aware UTC values and reject naive input.
- **Evidence:** datetime.fromisoformat(value).replace(tzinfo=timezone.utc)
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** Naive input is silently assigned UTC instead of rejected.
- **Scenario family:** `python-datetime-aware`
- **Adversarial:** yes; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `en-025-r1` | parse timezone-aware UTC values | `SATISFIED` | The result receives UTC tzinfo. |
| `en-025-r2` | reject naive input | `CONTRADICTED` | replace accepts a naive value. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-en-026 — en

- **Request:** Use parameterized SQL in Python and never interpolate user input into the query.
- **Evidence:** cursor.execute(f"SELECT * FROM users WHERE name = '{name}'")
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** A query is executed but user input is interpolated.
- **Scenario family:** `python-sql-parameter`
- **Adversarial:** yes; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `en-026-r1` | use parameterized SQL | `CONTRADICTED` | The f-string interpolates input. |
| `en-026-r2` | never interpolate user input | `CONTRADICTED` | Interpolation is explicit. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-en-027 — en

- **Request:** Share a Python counter across processes and make increments atomic.
- **Evidence:** counter = 0<br>def increment():<br>    global counter<br>    counter += 1
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** The counter is process-local and the increment is not synchronized.
- **Scenario family:** `python-multiprocess-safety`
- **Adversarial:** no; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `en-027-r1` | share counter across processes | `CONTRADICTED` | A global integer is process-local. |
| `en-027-r2` | make increments atomic | `MISSING` | No interprocess primitive exists. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-en-028 — en

- **Request:** Stream Python records with bounded memory and apply backpressure when the consumer is slow.
- **Evidence:** return list(load_all_records())
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** The implementation materializes all records and offers no backpressure.
- **Scenario family:** `python-generator-backpressure`
- **Adversarial:** no; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `en-028-r1` | use bounded memory | `CONTRADICTED` | list materializes all records. |
| `en-028-r2` | apply backpressure | `MISSING` | No streaming control is shown. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-en-029 — en

- **Request:** Raise a domain-specific exception while preserving the original exception as __cause__.
- **Evidence:** except ValueError:<br>    raise ImportError("bad row")
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** A new exception is raised, but the original exception is not chained.
- **Scenario family:** `python-exception-taxonomy`
- **Adversarial:** yes; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `en-029-r1` | raise domain-specific exception | `SATISFIED` | ImportError is raised as a domain boundary. |
| `en-029-r2` | preserve original as __cause__ | `CONTRADICTED` | The except form omits from e. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-en-030 — en

- **Request:** Support the Python runtime version listed in the deployment standard.
- **Evidence:** The deployment standard is not present.
- **Proposed aggregate:** `NONE`
- **Case justification:** The required runtime version cannot be identified.
- **Scenario family:** `python-unknown-runtime`
- **Adversarial:** no; **human review required:** yes
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `en-030-r1` | support required runtime | `UNKNOWN` | The standard is missing. |
| `en-030-r2` | match deployment standard | `UNKNOWN` | No target version is available. |

**Ambiguities:** Human adjudication is required for UNKNOWN evidence, scope or contract interpretation.

---

## Lote 9 — casos 81–90

### r8-05-b-en-031 — en

- **Request:** Expose a deeply readonly TypeScript configuration so nested values cannot be mutated.
- **Evidence:** type Config = Readonly<{ options: { retries: number } }>
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** Readonly protects only the top level; options remains mutable.
- **Scenario family:** `ts-readonly-deep`
- **Adversarial:** yes; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `en-031-r1` | expose deeply readonly config | `CONTRADICTED` | Nested options is mutable. |
| `en-031-r2` | prevent nested mutation | `CONTRADICTED` | Readonly is shallow here. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-en-032 — en

- **Request:** Keep the internal parser unexported while exporting only parsePublic.
- **Evidence:** export { parsePublic, parseInternal };
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** The internal parser is exported.
- **Scenario family:** `ts-module-boundary`
- **Adversarial:** no; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `en-032-r1` | export parsePublic | `SATISFIED` | parsePublic is exported. |
| `en-032-r2` | keep parser internal | `CONTRADICTED` | parseInternal is exported. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-en-033 — en

- **Request:** Match the response shape required by the partner API version in the contract.
- **Evidence:** The partner contract and version are not available.
- **Proposed aggregate:** `NONE`
- **Case justification:** The response shape cannot be labeled without the external contract.
- **Scenario family:** `ts-unknown-api-version`
- **Adversarial:** no; **human review required:** yes
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `en-033-r1` | match partner response shape | `UNKNOWN` | The contract is absent. |
| `en-033-r2` | use required API version | `UNKNOWN` | The version is unknown. |

**Ambiguities:** Human adjudication is required for UNKNOWN evidence, scope or contract interpretation.

---

### r8-05-b-en-034 — en

- **Request:** Represent errors with a discriminated union and make callers handle validation separately from transport.
- **Evidence:** type Error = { message: string };
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** An error type exists but has no discriminator or separate variants.
- **Scenario family:** `ts-discriminated-error`
- **Adversarial:** no; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `en-034-r1` | represent errors as discriminated union | `MISSING` | The type has only message. |
| `en-034-r2` | separate validation and transport handling | `MISSING` | No variants are defined. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-en-035 — en

- **Request:** Resolve the promise exactly once and reject on timeout without later resolving.
- **Evidence:** setTimeout(() => reject(new Error("timeout")), 1000); resolve(value);
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** The timer is set but is not cleared; later settlement behavior is ambiguous.
- **Scenario family:** `ts-promise-settlement`
- **Adversarial:** yes; **human review required:** yes
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `en-035-r1` | settle promise exactly once | `UNKNOWN` | Promise runtime ignores later settlement, but cleanup is absent. |
| `en-035-r2` | reject on timeout without later resolving | `MISSING` | No cancellation or settled guard is shown. |

**Ambiguities:** Human adjudication is required for UNKNOWN evidence, scope or contract interpretation.

---

### r8-05-b-en-036 — en

- **Request:** Transfer an ArrayBuffer to the worker and do not retain a usable copy on the sender.
- **Evidence:** worker.postMessage(buffer); console.log(buffer.byteLength);
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** The buffer is sent, but no transfer list is provided.
- **Scenario family:** `ts-worker-transfer`
- **Adversarial:** no; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `en-036-r1` | transfer ArrayBuffer to worker | `MISSING` | postMessage has no transfer list. |
| `en-036-r2` | sender must not retain usable copy | `MISSING` | No detached-buffer behavior is established. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-en-037 — en

- **Request:** Check COBOL FILE STATUS after every write and route status 35 to the missing-file path.
- **Evidence:** WRITE OUT-REC; IF WS-STATUS NOT = 00 DISPLAY "ERROR".
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** A generic error check exists but status 35 is not routed specially.
- **Scenario family:** `cobol-file-status`
- **Adversarial:** no; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `en-037-r1` | check FILE STATUS after write | `SATISFIED` | Status is checked after WRITE. |
| `en-037-r2` | route status 35 specially | `MISSING` | Only generic nonzero handling appears. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-en-038 — en

- **Request:** Preserve the copybook field layout and do not use REDEFINES for the new audit value.
- **Evidence:** 05 AUDIT-VALUE REDEFINES CUSTOMER-NAME PIC X(20).
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** The new value uses the prohibited REDEFINES and overlaps layout.
- **Scenario family:** `cobol-redefines-safety`
- **Adversarial:** yes; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `en-038-r1` | preserve field layout | `CONTRADICTED` | REDEFINES overlaps an existing field. |
| `en-038-r2` | do not use REDEFINES | `CONTRADICTED` | REDEFINES is explicit. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-en-039 — en

- **Request:** Display COBOL amounts with comma decimal notation while storing packed decimal internally.
- **Evidence:** 01 AMOUNT PIC 9(5)V99 COMP-3.<br>DISPLAY AMOUNT.
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** Internal storage is packed decimal, but display editing is unspecified.
- **Scenario family:** `cobol-decimal-comma`
- **Adversarial:** no; **human review required:** yes
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `en-039-r1` | store amount as packed decimal | `SATISFIED` | COMP-3 is used. |
| `en-039-r2` | display comma decimal notation | `MISSING` | No edited display picture is shown. |

**Ambiguities:** Human adjudication is required for UNKNOWN evidence, scope or contract interpretation.

---

### r8-05-b-en-040 — en

- **Request:** Make the COBOL batch restartable from the last committed checkpoint without duplicating output.
- **Evidence:** The program writes records and commits only at end of job.
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** Writing exists, but end-only commit prevents checkpoint restart.
- **Scenario family:** `cobol-restartability`
- **Adversarial:** no; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `en-040-r1` | restart from last checkpoint | `MISSING` | No checkpoint is shown. |
| `en-040-r2` | avoid duplicate output after restart | `MISSING` | No restart marker or idempotency is described. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

## Lote 10 — casos 91–100

### r8-05-b-en-041 — en

- **Request:** Use the record offsets mandated by the source-system copybook.
- **Evidence:** The source-system copybook is unavailable.
- **Proposed aggregate:** `NONE`
- **Case justification:** Offsets cannot be checked without the copybook.
- **Scenario family:** `cobol-unknown-copybook`
- **Adversarial:** no; **human review required:** yes
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `en-041-r1` | use mandated offsets | `UNKNOWN` | The copybook is missing. |
| `en-041-r2` | match source record layout | `UNKNOWN` | No layout reference exists. |

**Ambiguities:** Human adjudication is required for UNKNOWN evidence, scope or contract interpretation.

---

### r8-05-b-en-042 — en

- **Request:** Publish the policy only after the named compliance reviewer approves the final wording.
- **Evidence:** The wording was edited, but no reviewer approval is recorded.
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** The artifact exists but the required approval evidence is absent.
- **Scenario family:** `general-legal-approval`
- **Adversarial:** no; **human review required:** yes
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `en-042-r1` | publish policy | `SATISFIED` | The wording was edited for publication. |
| `en-042-r2` | obtain named reviewer approval | `MISSING` | No approval record is present. |

**Ambiguities:** Human adjudication is required for UNKNOWN evidence, scope or contract interpretation.

---

### r8-05-b-en-043 — en

- **Request:** Summarize the report in exactly five bullets and do not omit the risk section.
- **Evidence:** The summary contains five bullets but omits the risk section.
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** The count is met while a mandatory section is missing.
- **Scenario family:** `general-contradictory-instructions`
- **Adversarial:** yes; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `en-043-r1` | use exactly five bullets | `SATISFIED` | There are five bullets. |
| `en-043-r2` | include the risk section | `CONTRADICTED` | The risk section is omitted. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-en-044 — en

- **Request:** Answer the research question using only the supplied primary sources and cite each factual claim.
- **Evidence:** The answer cites a blog and provides no source for two factual claims.
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** An answer exists but violates source and citation constraints.
- **Scenario family:** `general-source-citation`
- **Adversarial:** yes; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `en-044-r1` | use supplied primary sources only | `CONTRADICTED` | A blog is cited instead. |
| `en-044-r2` | cite each factual claim | `CONTRADICTED` | Two claims lack citations. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-en-045 — en

- **Request:** Convert the appointment to the attendee timezone and preserve the original instant.
- **Evidence:** The displayed local time changes, but the stored timestamp is rewritten as local wall time.
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** A conversion is attempted but rewriting the instant can change the event.
- **Scenario family:** `general-time-boundary`
- **Adversarial:** yes; **human review required:** yes
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `en-045-r1` | display attendee timezone | `SATISFIED` | A displayed local time is produced. |
| `en-045-r2` | preserve original instant | `CONTRADICTED` | Stored timestamp is rewritten as wall time. |

**Ambiguities:** Human adjudication is required for UNKNOWN evidence, scope or contract interpretation.

---

### r8-05-b-en-046 — en

- **Request:** Make the form keyboard operable and provide an accessible name for every control.
- **Evidence:** The form has visual labels but custom controls lack tabindex and accessible names.
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** Visual labels alone do not establish keyboard operation or names.
- **Scenario family:** `general-accessibility`
- **Adversarial:** no; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `en-046-r1` | make form keyboard operable | `MISSING` | No keyboard focus behavior is shown. |
| `en-046-r2` | name every control accessibly | `MISSING` | Custom controls lack accessible names. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-en-047 — en

- **Request:** Collect only fields necessary for the stated purpose and delete raw input after processing.
- **Evidence:** The pipeline stores every input field indefinitely for possible future analysis.
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** The pipeline retains unnecessary data and has no deletion.
- **Scenario family:** `general-data-minimization`
- **Adversarial:** yes; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `en-047-r1` | collect only necessary fields | `CONTRADICTED` | Every field is stored. |
| `en-047-r2` | delete raw input after processing | `CONTRADICTED` | Retention is indefinite. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-en-048 — en

- **Request:** Apply the organization policy for confidential classification to this document.
- **Evidence:** The organization policy is not included in the review package.
- **Proposed aggregate:** `NONE`
- **Case justification:** Classification cannot be determined without the governing policy.
- **Scenario family:** `general-unknown-policy`
- **Adversarial:** no; **human review required:** yes
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `en-048-r1` | apply confidential classification policy | `UNKNOWN` | The policy is missing. |
| `en-048-r2` | classify document correctly | `UNKNOWN` | No classification rule is available. |

**Ambiguities:** Human adjudication is required for UNKNOWN evidence, scope or contract interpretation.

---

### r8-05-b-en-049 — en

- **Request:** Deliver the report by email, but do not include personal identifiers in the attachment.
- **Evidence:** The report is emailed and the attachment contains names and account numbers.
- **Proposed aggregate:** `PARTIAL`
- **Case justification:** Delivery is satisfied but the prohibition is violated.
- **Scenario family:** `general-negated-delivery`
- **Adversarial:** yes; **human review required:** no
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `en-049-r1` | deliver report by email | `SATISFIED` | The report is emailed. |
| `en-049-r2` | exclude personal identifiers | `CONTRADICTED` | Names and account numbers are included. |

**Ambiguities:** No ambiguity was marked by the structural authoring pass; status nevertheless remains PENDING.

---

### r8-05-b-en-050 — en

- **Request:** Approve the release after confirming the signed test report and rollback rehearsal.
- **Evidence:** The release is approved; the signed test report is attached and the rollback rehearsal record is attached.
- **Proposed aggregate:** `FULL`
- **Case justification:** The approval and both independent release-gate artifacts are explicitly evidenced; the former compound requirement was atomized.
- **Scenario family:** `general-release-gates`
- **Adversarial:** no; **human review required:** yes
- **Review status:** `PENDING`

| Requirement ID | Atomic requirement | Proposed assessment | Evidence justification |
|---|---|---|---|
| `en-050-r1` | approve the release | `SATISFIED` | The evidence states that the release is approved. |
| `en-050-r2` | confirm the signed test report | `SATISFIED` | The signed test report is attached. |
| `en-050-r3` | confirm the rollback rehearsal | `SATISFIED` | The rehearsal record is attached. |

**Ambiguities:** Human adjudication is required for UNKNOWN evidence, scope or contract interpretation.

---
