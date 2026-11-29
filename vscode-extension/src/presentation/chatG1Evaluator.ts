import { decomposeChatRequirements } from '../knowledge/requirementDecomposition.js';
import { buildG1Registry } from '../experimental/g1/registry.js';
import { extractG1Intake } from '../experimental/g1/router.js';
import type { G1Runtime } from '../experimental/g1/runtime.js';
import type { ChatG1Evaluator } from './chatSession.js';

export { decomposeChatRequirements };

export function chatG1Evaluator(runtime: G1Runtime): ChatG1Evaluator {
  const registry = buildG1Registry([]);
  return {
    async evaluate(prompt, workspaceKey, memoryResult) {
      const requirements = decomposeChatRequirements(prompt);
      const context = { workspaceId: workspaceKey, authorizedWorkspaceIds: [workspaceKey], asOf: new Date().toISOString(), originalRequest: prompt, purpose: 'INFORMATIONAL' as const };
      const result = runtime.evaluateWithMemoryResult({ context, requirements, intake: extractG1Intake(requirements), registry }, memoryResult).decision;
      return {
        publicDecision: result.publicDecision, reusableCoverage: result.reusableCoverage,
        reuseSafety: result.reuseSafety, executionAuthorization: result.executionAuthorization,
        reasonCodes: result.reasonCodes, traceDecisionId: result.trace.decisionId,
        requirements: requirements.map((requirement) => {
          const assessment = result.requirementAssessments.find((entry) => entry.requirementId === requirement.id);
          return {
            id: requirement.id, text: requirement.text!,
            state: assessment?.effectiveState ?? 'UNDETERMINED',
            observedCoverage: assessment?.observedCoverage ?? 'U',
            eligibility: assessment?.eligibility ?? 'UNDETERMINED',
            sourceSpan: requirement.sourceSpan,
            reasonCodes: assessment?.reasonCodes ?? [],
            evidenceRefs: assessment?.evidenceRefs ?? [],
            dependencyIds: requirement.dependencies?.map((ref) => typeof ref === 'string' ? ref : ref.id) ?? [],
            restriction: requirement.reuseAllowed === false,
          };
        }),
      };
    },
  };
}
