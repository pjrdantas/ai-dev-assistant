import { freezeDeep } from '../../src/experimental/decision-core/canonical.js';
export type PilotLanguage = 'pt-BR' | 'en';
export type PilotFamily = 'EQUIVALENCE' | 'PARAPHRASE' | 'NEGATION' | 'CONTRADICTION' | 'NEUTRAL' | 'VERSION_INCOMPATIBILITY' | 'PARTIAL_SATISFACTION' | 'INSUFFICIENT_EVIDENCE';
export interface Ads013PilotFixture { readonly id:string; readonly language:PilotLanguage; readonly family:PilotFamily; readonly dataset:'ads-013-r1-pilot'; readonly datasetVersion:'1.1.0'; readonly domain:'software-engineering'; readonly evidenceId:string; readonly premise:string; readonly hypothesis:string; readonly expectedLabel:'ENTAILMENT'|'CONTRADICTION'|'NEUTRAL'; readonly deterministicFallback:'FULL'|'PARTIAL'|'NONE'; readonly evidenceSufficiency:'COMPLETE'|'INCOMPLETE'; readonly compatibility:'COMPATIBLE'|'INCOMPATIBLE'; readonly secondRequirement:'NONE'|'SATISFIED'|'UNSATISFIED'; readonly expectedInferenceCalls:0|1; }
type Row=readonly [PilotFamily,string,string,Ads013PilotFixture['expectedLabel'],Ads013PilotFixture['deterministicFallback']];
// Synthetic human-review candidates. Expected labels are hypotheses, not measured model outputs.
const pt:readonly Row[]=[
 ['EQUIVALENCE','O endpoint GET /catalogo retorna HTTP 200 quando o catálogo existe.','Quando o catálogo existe, GET /catalogo retorna HTTP 200.','ENTAILMENT','FULL'],
 ['EQUIVALENCE','O serviço armazena o identificador do pedido em uma coluna UUID.','O identificador do pedido é armazenado em uma coluna UUID.','ENTAILMENT','FULL'],
 ['PARAPHRASE','O consumidor descarta mensagens com identificador já processado.','O consumidor não processa novamente uma mensagem duplicada.','ENTAILMENT','FULL'],
 ['PARAPHRASE','A transação é revertida se a persistência do evento falhar.','Uma falha na gravação do evento provoca rollback da transação.','ENTAILMENT','FULL'],
 ['NEGATION','O arquivo de configuração não contém uma senha em texto claro.','O arquivo de configuração contém uma senha em texto claro.','CONTRADICTION','PARTIAL'],
 ['NEGATION','O endpoint não aceita requisições sem autenticação.','O endpoint aceita requisições sem autenticação.','CONTRADICTION','PARTIAL'],
 ['CONTRADICTION','O teste registrou precisamente HTTP 403 para a operação.','O teste registrou HTTP 200 para a mesma operação.','CONTRADICTION','PARTIAL'],
 ['CONTRADICTION','A fila executa exatamente três tentativas antes de enviar à DLQ.','A fila executa exatamente cinco tentativas antes de enviar à DLQ.','CONTRADICTION','PARTIAL'],
 ['NEUTRAL','O serviço produz logs no formato JSON.','O serviço criptografa mensagens em repouso.','NEUTRAL','PARTIAL'],
 ['NEUTRAL','A página possui um formulário de busca por nome.','O formulário implementa navegação por teclado.','NEUTRAL','PARTIAL'],
 ['VERSION_INCOMPATIBILITY','A biblioteca suporta exclusivamente Java 17.','A mesma biblioteca suporta Java 21.','CONTRADICTION','NONE'],
 ['VERSION_INCOMPATIBILITY','O artefato foi certificado somente para Angular 17.','O mesmo artefato foi certificado para Angular 20.','CONTRADICTION','NONE'],
 ['PARTIAL_SATISFACTION','A API valida o CPF antes de registrar o cliente.','A API valida o CPF antes do cadastro.','ENTAILMENT','PARTIAL'],
 ['PARTIAL_SATISFACTION','O teste confirma a persistência de um pedido válido.','Um pedido válido é persistido.','ENTAILMENT','PARTIAL'],
 ['INSUFFICIENT_EVIDENCE','A documentação enumera três endpoints de consulta.','Todos os endpoints implementam controle de acesso.','NEUTRAL','NONE'],
 ['INSUFFICIENT_EVIDENCE','O relatório descreve a configuração do pool de conexões.','O banco suporta mil transações por segundo.','NEUTRAL','NONE'],
];
const en:readonly Row[]=[
 ['EQUIVALENCE','The GET /inventory endpoint returns HTTP 200 when inventory exists.','When inventory exists, GET /inventory returns HTTP 200.','ENTAILMENT','FULL'],
 ['EQUIVALENCE','The service stores the invoice identifier in a UUID column.','The invoice identifier is stored in a UUID column.','ENTAILMENT','FULL'],
 ['PARAPHRASE','The job discards records whose identifiers were already processed.','The job does not process duplicate records a second time.','ENTAILMENT','FULL'],
 ['PARAPHRASE','The transaction rolls back if writing the audit record fails.','Failure to write the audit record causes a transaction rollback.','ENTAILMENT','FULL'],
 ['NEGATION','The configuration file contains no plaintext API key.','The configuration file contains a plaintext API key.','CONTRADICTION','PARTIAL'],
 ['NEGATION','The upload endpoint does not accept anonymous requests.','The upload endpoint accepts anonymous requests.','CONTRADICTION','PARTIAL'],
 ['CONTRADICTION','The test recorded exactly HTTP 404 for the lookup.','The test recorded HTTP 200 for the same lookup.','CONTRADICTION','PARTIAL'],
 ['CONTRADICTION','The consumer retries exactly twice before sending to the dead letter queue.','The consumer retries exactly four times before sending to the dead letter queue.','CONTRADICTION','PARTIAL'],
 ['NEUTRAL','The service emits structured JSON logs.','The service encrypts all stored messages.','NEUTRAL','PARTIAL'],
 ['NEUTRAL','The page includes a search form for account numbers.','The search form supports keyboard navigation.','NEUTRAL','PARTIAL'],
 ['VERSION_INCOMPATIBILITY','The package supports only Node.js 18.','The same package supports Node.js 22.','CONTRADICTION','NONE'],
 ['VERSION_INCOMPATIBILITY','The artifact is certified exclusively for Spring Boot 2.7.','The same artifact is certified for Spring Boot 3.5.','CONTRADICTION','NONE'],
 ['PARTIAL_SATISFACTION','The API validates the account number before registration.','The API validates the account number before registering it.','ENTAILMENT','PARTIAL'],
 ['PARTIAL_SATISFACTION','The test confirms that a valid shipment is persisted.','A valid shipment is persisted.','ENTAILMENT','PARTIAL'],
 ['INSUFFICIENT_EVIDENCE','The manual lists three query endpoints.','Every endpoint enforces authorization.','NEUTRAL','NONE'],
 ['INSUFFICIENT_EVIDENCE','The report describes the connection pool settings.','The database supports a thousand transactions per second.','NEUTRAL','NONE'],
];
export const ADS013_R1_PILOT_FIXTURES:readonly Ads013PilotFixture[]=freezeDeep(([['pt-BR',pt],['en',en]] as const).flatMap(([language,rows])=>rows.map(([family,premise,hypothesis,expectedLabel,deterministicFallback],index)=>({id:`ADS013-R1-${language}-${String(index+1).padStart(2,'0')}`,language,family,dataset:'ads-013-r1-pilot' as const,datasetVersion:'1.1.0' as const,domain:'software-engineering' as const,evidenceId:`E-ADS013-${language}-${String(index+1).padStart(2,'0')}`,premise,hypothesis,expectedLabel,deterministicFallback,evidenceSufficiency:family==='EQUIVALENCE'||family==='PARAPHRASE'||family==='PARTIAL_SATISFACTION'?'COMPLETE' as const:'INCOMPLETE' as const,compatibility:family==='VERSION_INCOMPATIBILITY'?'INCOMPATIBLE' as const:'COMPATIBLE' as const,secondRequirement:family==='PARTIAL_SATISFACTION'?'UNSATISFIED' as const:deterministicFallback==='PARTIAL'?'SATISFIED' as const:'NONE' as const,expectedInferenceCalls:family==='VERSION_INCOMPATIBILITY'?0 as const:1 as const}))));
