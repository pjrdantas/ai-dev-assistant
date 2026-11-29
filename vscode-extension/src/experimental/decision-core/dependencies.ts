import { rc, uniqueCodes } from './catalog.js';
import type { DependencyKind, Requirement, RequirementResult } from './types.js';

export interface DependencyResolution {
  readonly results: Map<string, RequirementResult>;
  readonly globalBlock: boolean;
  readonly reasonCodes: readonly string[];
}

type Edge = { readonly id: string; readonly kind: DependencyKind; readonly condition: 'TRUE'|'FALSE'|'UNKNOWN'; readonly domainCompatibility?: 'E'|'I'|'U'; readonly crossDomain: boolean };

function edgesFor(requirement: Requirement): Edge[] {
  return (requirement.dependencies ?? []).map(raw => {
    const dependency = typeof raw === 'string' ? { id: raw, kind: 'REQUIRED' as const, condition: 'TRUE' as const } : raw;
    return {
      id: dependency.id,
      kind: dependency.kind ?? 'REQUIRED',
      condition: dependency.condition ?? 'TRUE',
      domainCompatibility: 'domainCompatibility' in dependency ? dependency.domainCompatibility : undefined,
      crossDomain: 'sourceDomainId' in dependency && 'targetDomainId' in dependency && dependency.sourceDomainId !== dependency.targetDomainId,
    };
  });
}

export function resolveDependencies(requirements: readonly Requirement[], initial: readonly RequirementResult[]): DependencyResolution {
  const results = new Map(initial.map(result => [result.requirementId, result]));
  const byId = new Map(requirements.map(requirement => [requirement.id, requirement]));
  const reasons: string[] = [];
  const mandatory = (edge: Edge): boolean => edge.condition !== 'FALSE' && (edge.kind === 'REQUIRED' || edge.kind === 'CONDITIONAL');
  const graph = new Map<string, string[]>();
  for (const requirement of requirements) {
    graph.set(requirement.id, edgesFor(requirement).filter(mandatory).map(edge => edge.id));
  }

  const cycleMembers = new Set<string>();
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const stack: string[] = [];
  const visitCycle = (id: string): void => {
    if (visiting.has(id)) {
      const start = stack.indexOf(id);
      for (const member of stack.slice(start)) cycleMembers.add(member);
      cycleMembers.add(id);
      return;
    }
    if (visited.has(id)) return;
    visiting.add(id);
    stack.push(id);
    for (const target of graph.get(id) ?? []) if (byId.has(target)) visitCycle(target);
    stack.pop();
    visiting.delete(id);
    visited.add(id);
  };
  for (const requirement of requirements) visitCycle(requirement.id);
  if (cycleMembers.size > 0) reasons.push(rc('CIRCULAR_DEPENDENCY'));
  for (const id of cycleMembers) mark(id, 'CIRCULAR');

  let changed = true;
  while (changed) {
    changed = false;
    for (const requirement of requirements) {
      const current = results.get(requirement.id);
      if (!current || !current.safe || current.coverage !== 'S') continue;
      let safe = true;
      let status: RequirementResult['dependencyStatus'] = current.dependencyStatus;
      for (const edge of edgesFor(requirement)) {
        if (!mandatory(edge)) continue;
        if (edge.condition === 'FALSE') continue;
        const target = byId.get(edge.id);
        const targetResult = results.get(edge.id);
        if (!target) {
          safe = false;
          status = 'MISSING';
          reasons.push(rc('MISSING_DEPENDENCY_REF'), rc('DANGLING_REFERENCE'));
          continue;
        }
        if (edge.crossDomain && edge.domainCompatibility !== 'E') {
          safe = false; status = edge.domainCompatibility === 'I' ? 'INCOMPATIBLE' : 'UNKNOWN';
          reasons.push(rc('CROSS_DOMAIN_DEPENDENCY'), rc('DEPENDENCY_UNRESOLVED'));
          continue;
        }
        if (edge.condition === 'UNKNOWN') {
          safe = false;
          status = 'UNKNOWN';
          reasons.push(rc('DEPENDENCY_UNRESOLVED'));
          continue;
        }
        if (cycleMembers.has(edge.id) || !targetResult?.safe) {
          safe = false;
          status = cycleMembers.has(edge.id) ? 'CIRCULAR' : 'INCOMPATIBLE';
          reasons.push(rc('DEPENDENCY_UNRESOLVED'));
          if (requirement.indivisible) reasons.push(rc('COMPOSITE_INCOMPLETE'));
          if (requirement.nonIsolable && edge.kind === 'REQUIRED') reasons.push(rc('NON_ISOLABLE_BLOCK'));
        }
      }
      if (!safe) {
        results.set(requirement.id, { ...current, safe: false, residual: true, dependencyStatus: status, reasonCodes: uniqueCodes([...current.reasonCodes, rc('DEPENDENCY_UNRESOLVED')]) });
        changed = true;
      }
    }
  }

  let globalBlock = [...results.values()].some(result => result.reasonCodes.includes(rc('CRITICAL_CONTRADICTION')));
  if (!globalBlock) {
    for (const requirement of requirements) {
      if (requirement.nonIsolable && results.get(requirement.id)?.safe === false) {
        globalBlock = true;
        reasons.push(rc('NON_ISOLABLE_BLOCK'));
      }
    }
  }
  if (globalBlock) {
    for (const [id, result] of results) {
      results.set(id, { ...result, safe: false, residual: true });
    }
  }
  return { results, globalBlock, reasonCodes: uniqueCodes(reasons) };

  function mark(id: string, status: RequirementResult['dependencyStatus']): void {
    const result = results.get(id);
    if (!result || result.safe === false) return;
    results.set(id, { ...result, safe: false, residual: true, dependencyStatus: status, reasonCodes: uniqueCodes([...result.reasonCodes, rc('DEPENDENCY_UNRESOLVED')]) });
  }
}
