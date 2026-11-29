import type {DecisionInput,DecisionResult} from '../decision-core/types.js';
import {evaluateDecision} from '../decision-core/engine.js';
import type {G1Registry} from './registry.js';
import {buildG1RoutingUnits,type G1IntakeRequirement} from './router.js';

/** Explicit adapter between declarative G1 routing and the already accepted decision core.
 *  Does NOT trigger LLM calls, persistence, model loading, or side effects.
 */
export function evaluateG1Decision(base:Omit<DecisionInput,'routing'|'registry'>,intake:readonly G1IntakeRequirement[],registry:G1Registry):DecisionResult {
  const declared=base.requirements.map(r=>r.id);
  const routed=intake.map(r=>r.requirementId);
  if(new Set(declared).size!==declared.length||new Set(routed).size!==routed.length||declared.length!==routed.length||declared.some(id=>!routed.includes(id)))throw new Error('G1_REQUIREMENT_ROUTING_MISMATCH');
  const routing=buildG1RoutingUnits(intake,registry);
  return evaluateDecision({...base,routing,registry:registry.snapshot});
}
