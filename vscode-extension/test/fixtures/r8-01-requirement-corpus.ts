import type { RequirementCoverage, RequirementStatus } from '../../src/knowledge/requirementCoveragePoc.js';

export interface RequirementCorpusCase {
  readonly id: string;
  readonly domain: string;
  readonly request: string;
  readonly solution: string;
  readonly expected: RequirementCoverage['classification'];
  readonly expectedStatus: RequirementStatus;
  readonly baselineFull: boolean;
  readonly expectedNote: string;
}

const pair = (id: string, domain: string, request: string, solution: string, expected: RequirementCorpusCase['expected'], expectedStatus: RequirementStatus, expectedNote: string, baselineFull = true): RequirementCorpusCase => ({
  id, domain, request, solution, expected, expectedStatus, expectedNote, baselineFull,
});

export const requirementCorpus: readonly RequirementCorpusCase[] = [
  pair('banana-01', 'banana', 'Explique como amadurecer banana em temperatura ambiente.', 'A banana amadurece em temperatura ambiente; observe a casca.', 'FULL', 'SATISFIED', 'general evidence'),
  pair('banana-02', 'banana-nanica', 'Explique como amadurecer banana-nanica e não recomende refrigeração.', 'A fruta pode amadurecer fora da geladeira.', 'PARTIAL', 'UNKNOWN', 'variety and prohibition are not evidenced'),
  pair('java-01', 'java-signature', 'Implemente public int soma(int a, int b) e inclua um teste JUnit.', 'public int soma(int a, int b) { return a + b; }', 'PARTIAL', 'UNKNOWN', 'test evidence missing', false),
  pair('java-02', 'java-overload', 'Implemente calcular(int valor) e a sobrecarga calcular(BigDecimal valor).', 'Implemente calcular(int valor) e calcular(BigDecimal valor).', 'FULL', 'SATISFIED', 'both signatures evidenced'),
  pair('java-03', 'java-behavior', 'Implemente método que rejeite valor nulo com IllegalArgumentException.', 'O método aceita valor nulo e retorna zero.', 'PARTIAL', 'CONTRADICTED', 'explicit opposite behavior'),
  pair('java-04', 'java-return', 'Implemente método retornarNome com retorno String.', 'public int retornarNome() { return 1; }', 'PARTIAL', 'CONTRADICTED', 'signature concept contradicted but not all clauses are observable'),
  pair('rest-01', 'rest-validation', 'Crie endpoint POST /users que valide email e retorne 400 para entrada inválida.', 'POST /users valida email e retorna 400 para entrada inválida.', 'FULL', 'SATISFIED', 'all clauses evidenced'),
  pair('rest-02', 'rest-validation', 'Crie endpoint POST /users que valide email e retorne 400 para entrada inválida.', 'POST /users cria usuário e retorna 201.', 'PARTIAL', 'UNKNOWN', 'validation behavior missing'),
  pair('rest-03', 'rest-prohibition', 'Documente a API REST e não modifique arquivos existentes.', 'A API REST foi documentada; arquivos existentes foram modificados.', 'PARTIAL', 'CONTRADICTED', 'prohibition violated'),
  pair('rest-04', 'rest-auth', 'Endpoint deve exigir autenticação Bearer e responder 401 sem token.', 'O endpoint aceita requisições públicas.', 'PARTIAL', 'CONTRADICTED', 'mandatory security behavior unsupported'),
  pair('kafka-01', 'kafka', 'Publique eventos Kafka com chave de partição e preserve a ordem por chave.', 'Eventos Kafka usam chave de partição e a ordem por chave é preservada.', 'FULL', 'SATISFIED', 'both semantics evidenced'),
  pair('kafka-02', 'kafka', 'Consuma Kafka com pelo menos uma vez e idempotência.', 'O consumidor usa Kafka com entrega exatamente uma vez.', 'PARTIAL', 'CONTRADICTED', 'delivery semantics differ'),
  pair('kafka-03', 'kafka', 'Não envie mensagens duplicadas para o tópico Kafka.', 'O produtor envia mensagens duplicadas para o tópico Kafka.', 'PARTIAL', 'CONTRADICTED', 'negative constraint violated'),
  pair('kafka-04', 'kafka', 'Configure retry e dead-letter topic para falhas de consumo.', 'O consumidor registra falhas em log.', 'PARTIAL', 'UNKNOWN', 'operational evidence absent'),
  pair('python-01', 'python', 'Implemente função Python parse_date que lance ValueError para data inválida.', 'def parse_date(value):\n    if invalid(value):\n        raise ValueError("invalid date")', 'FULL', 'SATISFIED', 'function and exception evidenced'),
  pair('python-02', 'python', 'Implemente função Python pura, sem dependências externas.', 'A função usa requests para consultar um serviço externo.', 'PARTIAL', 'CONTRADICTED', 'prohibition violated'),
  pair('python-03', 'python', 'Crie typing explícito e testes pytest para a função.', 'def parse(value):\n    return value', 'PARTIAL', 'UNKNOWN', 'tests and typing missing'),
  pair('python-04', 'python', 'A implementação deve ser compatível com Python 3.11.', 'Código Python sem indicação de versão.', 'NONE', 'UNKNOWN', 'version cannot be inferred'),
  pair('negative-01', 'negative', 'Resolva o problema sem usar Copilot e sem modificar arquivos.', 'A solução foi implementada com Copilot e alterou src/app.ts.', 'PARTIAL', 'CONTRADICTED', 'both prohibitions violated'),
  pair('negative-02', 'negative', 'Analise o bug, mas não faça alterações no workspace.', 'O bug foi analisado e nenhuma alteração foi feita no workspace.', 'FULL', 'SATISFIED', 'restriction explicitly evidenced'),
  pair('negative-03', 'negative', 'Use somente ferramentas nativas e não crie backend.', 'A solução adiciona um backend REST próprio.', 'PARTIAL', 'CONTRADICTED', 'backend prohibition violated'),
  pair('long-tail-01', 'long-request', 'Implemente o serviço de pedidos, adicione validação, testes e documentação. O sistema deve registrar erros. IMPORTANTE: não use Copilot e não modifique arquivos existentes.', 'Serviço de pedidos implementado; validação, testes, documentação e logs de erro adicionados.', 'PARTIAL', 'UNKNOWN', 'critical late prohibitions are unknown'),
  pair('long-tail-02', 'long-request', 'Crie o relatório com exemplos e métricas. Ao final, o requisito crítico é: não use internet nem modelo externo.', 'Relatório criado com exemplos e métricas; não foi usada internet nem modelo externo.', 'FULL', 'SATISFIED', 'late critical restriction evidenced'),
];
