import { G1_QUALIFICATION_DATASETS } from './catalog.js';
import { verifiedJavaBuild, type JavaBuildObservation, type JavaBuildSnapshot } from './javaBuildEvidence.js';
import { createHash } from 'node:crypto';
import type { DecisionInput, Evidence } from '../decision-core/types.js';
import type { MemorySearchResult } from '../../knowledge/memoryResolver.js';
import { evaluateG1Decision } from './integration.js';
import type { G1Registry } from './registry.js';
import type { G1IntakeRequirement } from './router.js';
import { validateG1Evidence } from './validators.js';

const CAPABILITY = 'java.java-se';
const request = /^(?:mostre|apresente|forneça|show|provide)\s+(?:(?:um|an?)\s+)?(?:exemplo|example)\s+(?:(?:de|of|com|with)\s+)?(.+?)\s+(?:em|in)\s+java\s+(\d{1,3})[.!]?$/iu;
const aliases = new Map([
  ['classe', 'class'], ['class', 'class'], ['interface', 'interface'],
  ['herança', 'inheritance'], ['inheritance', 'inheritance'],
  ['campo privado', 'private-field'], ['private field', 'private-field'],
  ['construtor', 'constructor'], ['constructor', 'constructor'],
  ['sobrescrita de método', 'override'], ['method overriding', 'override'],
  ['método estático', 'static-method'], ['static method', 'static-method'],
  ['generics', 'generics'], ['coleções', 'collections'], ['collections', 'collections'],
  ['streams', 'streams'], ['captura de exceção', 'catch'], ['exception handling', 'catch'],
  ['concorrência', 'concurrency'], ['concurrency', 'concurrency'],
  ['classe abstrata que implementa duas interfaces', 'abstract-two-interfaces'],
  ['abstract class implementing two interfaces', 'abstract-two-interfaces'],
]);

/** Produced by a trusted compiler adapter, never parsed from Copilot text. */
export interface JavaCompilerEvidence {
  readonly release: number;
  readonly sourceSha256: string;
  readonly facts: readonly string[];
}

function inspect(solution: string, wanted: readonly string[], release: number, compiler?: JavaCompilerEvidence) {
  const source = /^\s*\x60{3}java[ \t]*\r?\n([\s\S]*?)\r?\n\x60{3}\s*$/u.exec(solution)?.[1];
  if (source === undefined || Buffer.byteLength(source) > 65_536 || compiler?.release !== release) return undefined;
  if (createHash('sha256').update(source).digest('hex') !== compiler.sourceSha256) return undefined;
  return wanted.every((fact) => compiler.facts.includes(fact)) ? 'COMPLETE' as const : 'NEGATIVE_PROOF_COMPLETE' as const;
}

/** Experimental Java SE pilot. The caller must supply a verified workspace Java version. */
export function evaluateJavaSePilot(
  input: Pick<DecisionInput, 'context' | 'requirements' | 'action'>,
  memory: MemorySearchResult,
  workspaceJavaVersion: number | undefined,
  registry: G1Registry,
  compiler?: JavaCompilerEvidence,
  build?: { observation?: JavaBuildObservation; current: JavaBuildSnapshot },
) {
  const evidence: Evidence[] = [];
  const intake: G1IntakeRequirement[] = input.requirements.map((requirement) => {
    const raw = requirement.text?.trim().replace(/^(?:\d+[.)]|[-*])\s+/u, '') ?? '';
    const canonical = G1_QUALIFICATION_DATASETS.find(({ domainId }) => domainId === 'java')?.cases.find(({ capabilityId }) => capabilityId === CAPABILITY);
    if (input.context.purpose === 'EXECUTION' && canonical && raw === canonical.scenario) {
      const verified = build !== undefined && build.current.workspaceId === input.context.workspaceId
        && build.current.release === workspaceJavaVersion && verifiedJavaBuild(build.observation, build.current, input.context.asOf);
      if (verified) {
        const hash = createHash('sha256').update(JSON.stringify([requirement.id, build.current, build.observation])).digest('hex');
        const item: Evidence = {
          id: 'java-se-build:' + hash, payloadFingerprint: hash, requirementIds: [requirement.id],
          workspaceId: input.context.workspaceId, source: 'OBSERVED',
          provenance: 'domain:java|capability:java.java-se|validator:java-se-build-v1|sha256:' + hash,
          purpose: 'EXECUTION', executionObserved: true, valid: true, validity: 'VALID',
          integrity: 'VALID', compatibility: 'COMPATIBLE', eligible: 'ELIGIBLE', sufficiency: 'COMPLETE',
        };
        if (validateG1Evidence('java', CAPABILITY, [item]).valid) evidence.push(item);
      }
      return { requirementId: requirement.id, capabilityIds: [CAPABILITY], classificationBasis: 'CONTEXTUAL',
        verifiedVersionCapabilityIds: verified ? [CAPABILITY] : [] };
    }
    const parsed = request.exec(requirement.objective ?? raw);
    const version = parsed?.[2];
    const wanted = parsed?.[1]?.toLowerCase().split(/\s+(?:e|and)\s+|\s*,\s*/u)
      .map((part) => aliases.get(part.replace(/^(?:uma?|an?)\s+/u, '')));
    if (version === undefined) return { requirementId: requirement.id, capabilityIds: [], classificationBasis: 'UNKNOWN' };
    const declared = requirement.declaredJavaVersions ?? [Number(version)];
    const compatible = declared.length === 1 && declared[0] === Number(version)
      && Number(version) >= 8 && Number(version) === workspaceJavaVersion;
    const solution = memory.reusableSolution;
    if (compatible && requirement.condition !== 'UNKNOWN' && requirement.polarity !== 'RESTRICTED' && input.context.purpose === 'INFORMATIONAL' && requirement.reuseAllowed !== false &&
      memory.contextCompatible && !memory.memoryUnavailable && memory.matchType !== 'NONE' &&
      memory.memoryId && memory.origin && solution) {
      const facts = wanted?.filter((item): item is string => item !== undefined);
      const sufficiency = facts?.length && facts.length === wanted?.length ? inspect(solution, facts, Number(version), compiler) : undefined;
      if (sufficiency !== undefined) {
        const fingerprint = createHash('sha256').update(JSON.stringify([requirement.id, raw, version, memory.origin, memory.memoryId, solution])).digest('hex');
        const item: Evidence = {
          id: 'java-se:' + fingerprint, payloadFingerprint: fingerprint, requirementIds: [requirement.id],
          workspaceId: input.context.workspaceId, source: 'TEXTUAL',
          provenance: 'domain:java|capability:java.java-se|validator:java-se-javac-v2|sha256:' + fingerprint,
          purpose: 'INFORMATIONAL', executionObserved: false, valid: true, validity: 'VALID',
          integrity: 'VALID', compatibility: 'COMPATIBLE', eligible: 'ELIGIBLE',
          sufficiency, searchCompleteness: 'COMPLETE',
        };
        if (validateG1Evidence('java', CAPABILITY, [item]).valid) evidence.push(item);
      }
    }
    return { requirementId: requirement.id, capabilityIds: [CAPABILITY], classificationBasis: 'CONTEXTUAL',
      verifiedVersionCapabilityIds: compatible ? [CAPABILITY] : [] };
  });
  return { intake, evidence, decision: evaluateG1Decision({ ...input, evidence }, intake, registry) };
}
