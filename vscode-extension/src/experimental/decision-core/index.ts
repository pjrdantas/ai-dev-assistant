/** R8-09-C experimental decision core public facade. */
export { evaluateDecision } from './engine.js';
export { REASON_CODES, rc, uniqueCodes } from './catalog.js';
export type * from './types.js';
export { InMemoryEvidenceAdapterRegistry, SyntheticEvidenceAdapter, createEvidenceSnapshot, evaluateWithEvidenceAdapters, syntheticRecord } from '../evidence/adapters.js';
export type * from '../evidence/adapters.js';
