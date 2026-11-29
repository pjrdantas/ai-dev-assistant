import type { HybridPolicyDecision, HybridPolicyInput } from './contracts.js';

/** NLI supplies textual evidence; it never supplies authorization or contracts. */
export function applyHybridPolicy(input: HybridPolicyInput): HybridPolicyDecision {
  const contracts = input.deterministicContracts;
  if (contracts.some((contract) => contract.status === 'CONTRADICTED')) return { classification: 'PARTIAL', assessment: 'CONTRADICTED', reasonCodes: ['DETERMINISTIC_CONTRADICTION_BLOCKS_FULL'] };
  if (contracts.some((contract) => contract.mandatory && contract.status === 'UNKNOWN')) return { classification: input.fallbackClassification === 'FULL' ? 'PARTIAL' : 'NONE', assessment: 'UNKNOWN', reasonCodes: ['UNKNOWN_MANDATORY_BLOCKS_FULL'] };
  if (input.inference.label === 'UNAVAILABLE') return { classification: input.fallbackClassification === 'UNAVAILABLE' ? 'NONE' : input.fallbackClassification, assessment: 'ABSTAINED', reasonCodes: [input.fallbackClassification === 'UNAVAILABLE' ? 'NLI_AND_FALLBACK_UNAVAILABLE' : 'NLI_UNAVAILABLE_FALLBACK'] };
  if (input.inference.label === 'CONTRADICTION') return { classification: 'PARTIAL', assessment: 'CONTRADICTED', reasonCodes: ['NLI_CONTRADICTION_REQUIRES_REVIEW'] };
  if (input.inference.label === 'NEUTRAL') return { classification: input.fallbackClassification === 'FULL' ? 'PARTIAL' : input.fallbackClassification === 'UNAVAILABLE' ? 'NONE' : input.fallbackClassification, assessment: 'UNKNOWN', reasonCodes: ['NLI_NEUTRAL_REQUIRES_REVIEW'] };
  if (input.inference.label === 'ENTAILMENT' && input.fallbackClassification === 'FULL' && contracts.every((contract) => contract.status === 'VERIFIED')) return { classification: 'FULL', assessment: 'SATISFIED', reasonCodes: ['NLI_SUPPORTS_ALREADY_VERIFIED_FULL'] };
  return { classification: input.fallbackClassification === 'UNAVAILABLE' ? 'NONE' : input.fallbackClassification, assessment: input.fallbackClassification === 'UNAVAILABLE' ? 'UNKNOWN' : 'SATISFIED', reasonCodes: ['NLI_CANNOT_AUTHORIZE_FULL'] };
}
