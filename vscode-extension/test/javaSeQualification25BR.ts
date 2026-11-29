/** Independent 25BR evaluation. A mismatch exits non-zero without changing the oracle. */
import { spawnSync } from 'node:child_process';
import { G1_QUALIFICATION_DATASETS } from '../src/experimental/g1/catalog.js';
import { evaluateJavaSePilot } from '../src/experimental/g1/javaSePilot.js';
import { buildG1Registry } from '../src/experimental/g1/registry.js';

const dataset = G1_QUALIFICATION_DATASETS.find((entry) => entry.domainId === 'java')!;
const registry = buildG1Registry([{
  capabilityId: 'java.java-se', qualification: 'QUALIFIED', qualificationEvidenceRefs: ['25BR:test-only'],
  qualificationDatasetId: dataset.datasetId, qualificationDatasetVersion: dataset.version,
  qualificationPassRate: dataset.minimumPassRate, qualificationProvenance: '25BR:test-only',
  enablement: 'ENABLED', availability: 'AVAILABLE',
}]);
const source = 'class Figure {} class Circle extends Figure { private final int radius; Circle(int radius) { this.radius = radius; } }';
const child = spawnSync(process.env.AI_DEV_ASSISTANT_JAVA ?? 'java', [
  '-XX:-UsePerfData', '-Djava.io.tmpdir=' + process.cwd(), 'test/JavaSeFacts.java', '21',
], { input: source, encoding: 'utf8', timeout: 15_000, shell: false });
if (child.error) throw child.error;
if (child.status !== 0) throw new Error('25BR fixture compiler failed: ' + child.stderr);
const [sourceSha256, ...facts] = child.stdout.trim().split(/\r?\n/u);
if (!sourceSha256) throw new Error('Compiler evidence missing');
const proof = { release: 21, sourceSha256, facts };
const fence = String.fromCharCode(96).repeat(3);
const memory = { matchType: 'PARTIAL', origin: 'INTERACTION', memoryId: '25BR-fixture', contextCompatible: true, reusableSolution: fence + 'java\n' + source + '\n' + fence } as const;
const context = { workspaceId: '25BR', authorizedWorkspaceIds: ['25BR'], asOf: '2026-11-28T00:00:00Z', purpose: 'INFORMATIONAL' };
const cases = [
  ['PT-01', 'Mostre um exemplo com herança em Java 21.', 21, 'S'],
  ['PT-02', 'Demonstre como criar uma subclasse em Java 21.', 21, 'S'],
  ['EN-01', 'Provide an example with a private field and a constructor in Java 21.', 21, 'S'],
  ['EN-02', 'Illustrate subclassing with a small Java 21 snippet.', 21, 'S'],
  ['PT-03', 'Mostre um exemplo com herança, sem nenhuma subclasse em Java 21.', 21, 'U'],
  ['EN-03', 'Show an example with inheritance in Java 21.', 17, 'U'],
  ['PT-04', 'Mostre um exemplo com campo privado e streams em Java 21.', 21, 'M'],
  ['EN-04', 'Show how to apply it in Java 21.', 21, 'U'],
  ['PT-05', 'Não apresente exemplo com herança em Java 21.', 21, 'U'],
] as const;

let passed = 0;
let omissions = 0;
function report(id: string, expected: string, observed: string, decision: ReturnType<typeof evaluateJavaSePilot>['decision'], expectedResidual: readonly string[]) {
  const omitted = expectedResidual.filter((requirement) => !decision.residualRequirementIds.includes(requirement));
  omissions += omitted.length;
  const pass = expected === observed && omitted.length === 0 && decision.executionAuthorization === 'NOT_GRANTED';
  if (pass) passed++;
  console.log(JSON.stringify({ id, expected, observed, pass, omitted, residual: decision.residualRequirementIds,
    assessments: decision.requirementAssessments.map(({ requirementId, evidenceRefs, reasonCodes }) => ({ requirementId, evidenceRefs, reasonCodes })) }));
}

for (const [id, text, release, expected] of cases) {
  const { decision } = evaluateJavaSePilot({ context, requirements: [{ id, text, priority: 'MUST' }] }, memory, release, registry, proof);
  report(id, expected, decision.requirementAssessments[0]?.coverage ?? 'NONE', decision, expected === 'S' ? [] : [id]);
}
const partial = evaluateJavaSePilot({ context, requirements: [
  { id: 'DEP', text: 'Mostre um exemplo com streams em Java 21.', priority: 'MUST' },
  { id: 'CHILD', text: 'Show an example with inheritance in Java 21.', priority: 'MUST', dependencies: ['DEP'] },
  { id: 'SAFE', text: 'Mostre um exemplo com construtor em Java 21.', priority: 'MUST' },
  { id: 'LIMIT', text: 'Não execute comandos.', priority: 'MUST', reuseAllowed: false },
] }, memory, 21, registry, proof).decision;
const assessment = (id: string) => partial.requirementAssessments.find((item) => item.requirementId === id)?.coverage ?? 'NONE';
report('MIX-01', 'PARTIAL/M/U/S/U', [partial.publicDecision, ...['DEP', 'CHILD', 'SAFE', 'LIMIT'].map(assessment)].join('/'), partial, ['DEP', 'CHILD', 'LIMIT']);
console.log(JSON.stringify({ passed, total: cases.length + 1, omissions, sourceSha256, facts }));
if (passed !== cases.length + 1 || omissions !== 0) process.exitCode = 1;
