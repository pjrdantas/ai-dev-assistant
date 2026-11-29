export type Assessment = 'S' | 'M' | 'U' | 'C';
export type Coverage = 'NONE' | 'SUBSET' | 'COMPLETE';
export type PublicDecision = 'NONE' | 'PARTIAL' | 'FULL';
export type ReuseSafety = 'BLOCK' | 'RESTRICT' | 'ALLOW';
export type TriState = 'E' | 'I' | 'U';
export type RequirementKind = 'ATOMIC' | 'COMPOSITE' | 'PREFERENCE' | 'AUXILIARY';
export type RequirementPriority = 'MUST' | 'OPTIONAL_REQUESTED' | 'PREFERENCE_OUT_OF_SCOPE';
export type DependencyKind = 'REQUIRED' | 'CONDITIONAL' | 'COLLABORATIVE';
export type ReasonCode = string;
export type DomainClass = 'SUPPORTED' | 'MIXED_DOMAIN' | 'OUT_OF_DOMAIN' | 'UNKNOWN';
export type LicenseState = TriState | 'KNOWN' | 'UNKNOWN';
export interface DependencyRef { readonly id: string; readonly kind?: DependencyKind; readonly condition?: 'TRUE' | 'FALSE' | 'UNKNOWN'; readonly sourceDomainId?: string; readonly targetDomainId?: string; readonly domainCompatibility?: TriState; }
export interface RoutingParticipant { readonly routeId: string; readonly domainId?: string; readonly role: 'PRIMARY' | 'COLLABORATOR'; readonly eligibility: TriState; readonly qualification: TriState; readonly enablement: TriState; readonly availability: TriState; readonly compatibility: TriState; readonly license?: LicenseState; }
export interface DomainDependencyResult { readonly fromRequirementId: string; readonly toRequirementId: string; readonly sourceDomainId: string; readonly targetDomainId: string; readonly compatibility: TriState; }


export interface Requirement {
  readonly id: string;
  readonly text?: string;
  readonly sourceSpan?: { readonly start: number; readonly end: number };
  readonly objective?: string;
  readonly polarity?: 'POSITIVE' | 'RESTRICTED';
  readonly declaredJavaVersions?: readonly number[];
  readonly kind?: RequirementKind;
  readonly priority?: RequirementPriority | 'MUST' | 'SHOULD' | 'PREFERENCE';
  readonly requested?: boolean;
  readonly active?: boolean;
  readonly auxiliary?: boolean;
  readonly excluded?: boolean;
  readonly condition?: 'TRUE' | 'FALSE' | 'UNKNOWN';
  readonly indivisible?: boolean;
  readonly parentRequirementId?: string;
  readonly independentlyDeliverable?: boolean;
  readonly dependencies?: readonly (string | DependencyRef)[];
  readonly deliveryUnit?: string;
  readonly reuseAllowed?: boolean;
  readonly nonIsolable?: boolean;
}
export interface RequestContext { readonly workspaceId: string; readonly authorizedWorkspaceIds: readonly string[]; readonly asOf: string; readonly contextId?: string; readonly originalRequest?: string; readonly purpose?: 'INFORMATIONAL' | 'EXECUTION' | string; readonly policyVersion?: string; readonly allowExternalContext?: boolean; }
export interface Evidence {
  readonly id: string;
  readonly requirementIds: readonly string[];
  readonly workspaceId: string;
  readonly source?: 'OBSERVED' | 'FROZEN_FIXTURE' | 'TEXTUAL' | 'NLI';
  readonly provenance?: string;
  readonly payloadFingerprint?: string;
  readonly valid?: boolean;
  readonly integrity?: TriState | 'VALID' | 'INVALID' | 'UNKNOWN';
  readonly compatibility?: TriState | 'COMPATIBLE' | 'INCOMPATIBLE' | 'UNKNOWN';
  readonly eligible?: TriState | 'ELIGIBLE' | 'INELIGIBLE' | 'UNKNOWN';
  readonly validity?: 'VALID' | 'EXPIRED' | 'UNKNOWN';
  readonly purpose?: 'INFORMATIONAL' | 'EXECUTION' | string;
  readonly executionObserved?: boolean;
  readonly searchCompleteness?: 'COMPLETE' | 'INCOMPLETE' | 'UNKNOWN';
  readonly sufficiency?: 'COMPLETE' | 'NEGATIVE_PROOF_COMPLETE' | 'INCOMPLETE' | 'INSUFFICIENT';
  readonly contradiction?: 'CONFIRMED_LOCAL' | 'CONFIRMED_GLOBAL' | 'UNCONFIRMED';
}
export interface SemanticAssessment { readonly requirementId: string; readonly label: 'ENTAILMENT' | 'CONTRADICTION' | 'NEUTRAL' | 'UNAVAILABLE'; readonly provenance?: string; readonly confirmed?: boolean; readonly confidence?: number; readonly confidenceClass?: 'LOW' | 'ADEQUATE' | 'UNKNOWN'; }
export interface RoutingAlternative { readonly routeId: string; readonly domainClass?: DomainClass; readonly domainId?: string; readonly qualification: TriState; readonly enablement: TriState; readonly availability: TriState; readonly compatibility: TriState; readonly license?: LicenseState; readonly requiresModelLicense?: boolean; readonly qualificationState?: 'PLANNED' | 'EXPERIMENTAL' | 'QUALIFIED' | 'DEPRECATED'; readonly collaborator?: boolean; }
export interface RoutingUnit { readonly requirementId: string; readonly alternatives: readonly RoutingAlternative[]; readonly operator?: 'AND' | 'OR'; readonly classificationBasis?: 'CONTEXTUAL' | 'KEYWORD_ONLY' | 'UNKNOWN'; }
export interface RegistrySnapshot { readonly version: string; readonly specialists: readonly { readonly id: string; readonly domainId: string; readonly qualification: TriState; readonly enablement: TriState; readonly availability: TriState; readonly compatibility: TriState; readonly qualificationState?: 'PLANNED' | 'EXPERIMENTAL' | 'QUALIFIED' | 'DEPRECATED'; readonly license?: LicenseState; readonly requiresModelLicense?: boolean; }[]; }
export interface ActionRequest { readonly kind: 'INFORMATIONAL' | 'EXTERNAL_AUTHORITY' | 'PROHIBITED' | 'WORKSPACE_WRITE'; readonly classified?: boolean; readonly externalAuthorityRequired?: boolean; readonly preconditionsSatisfied?: boolean; }
export interface SnapshotRefs { readonly evidenceSnapshotId: string; readonly policySnapshotId: string; readonly specialistRegistrySnapshotId?: string; readonly semanticSnapshotId?: string; }
export interface DecisionInput { readonly context: RequestContext; readonly requirements: readonly Requirement[]; readonly evidence: readonly Evidence[]; readonly routing?: readonly RoutingUnit[]; readonly registry?: RegistrySnapshot; readonly semantic?: readonly SemanticAssessment[]; readonly action?: ActionRequest; readonly snapshotRefs?: SnapshotRefs; }
export interface RoutingResult { readonly requirementId: string; readonly domainClass: string; readonly qualification: TriState; readonly enablement: TriState; readonly availability: TriState; readonly compatibility: TriState; readonly aggregateEligibility: 'ALL' | 'SOME' | 'NONE' | 'UNKNOWN'; readonly selectionEligible: boolean; readonly routeIds: readonly string[]; readonly participants?: readonly RoutingParticipant[]; readonly primaryDomainIds?: readonly string[]; readonly collaboratorDomainIds?: readonly string[]; readonly reasonCodes: readonly ReasonCode[]; }
export interface RequestRoutingAggregate { readonly domainClass: DomainClass; readonly primaryDomainIds: readonly string[]; readonly collaboratorDomainIds: readonly string[]; readonly participants: readonly (RoutingParticipant & { readonly requirementId: string })[]; readonly dependencyRefs: readonly DomainDependencyResult[]; readonly aggregateEligibility: 'ALL' | 'SOME' | 'NONE' | 'UNKNOWN'; readonly units: readonly { readonly requirementId: string; readonly eligibility: TriState }[]; readonly reasonCodes: readonly ReasonCode[]; }
export interface RequirementResult { readonly requirementId: string; readonly coverage: Assessment; readonly evidenceRefs: readonly string[]; readonly residual: boolean; readonly safe: boolean; readonly dependencyStatus: 'CLOSED' | 'MISSING' | 'CIRCULAR' | 'INCOMPATIBLE' | 'UNKNOWN'; readonly reasonCodes: readonly ReasonCode[]; readonly limitations: readonly string[]; }
export interface RequirementReuseResult extends RequirementResult {
  readonly observedCoverage: Assessment;
  readonly eligibility: 'ELIGIBLE' | 'BLOCKED' | 'UNDETERMINED';
  readonly effectiveState: 'SATISFIED' | 'PENDING' | 'UNDETERMINED';
}
export interface SafetyGate { readonly reuseSafety: ReuseSafety; readonly sideEffectRisk: 'LOW' | 'REVIEW_REQUIRED' | 'BLOCKED'; readonly executionAuthorization: 'NOT_GRANTED' | 'REVIEW_REQUIRED' | 'BLOCKED'; }
export interface DecisionTrace { readonly snapshotRefs?: SnapshotRefs; readonly traceVersion: '1'; readonly schemaVersion: 'r8-09-c.0.2'; readonly decisionId: string; readonly asOf: string; readonly policyVersion: string; readonly phases: readonly string[]; readonly requirementRefs: readonly string[]; readonly evidenceRefs: readonly string[]; readonly routing: readonly RoutingResult[]; readonly routingAggregate: RequestRoutingAggregate; readonly requirementAssessments: readonly RequirementReuseResult[]; readonly reusedRequirementIds: readonly string[]; readonly residualRequirementIds: readonly string[]; readonly publicDecision: PublicDecision; readonly reusableCoverage: Coverage; readonly reuseSafety: ReuseSafety; readonly sideEffectRisk: SafetyGate['sideEffectRisk']; readonly executionAuthorization: SafetyGate['executionAuthorization']; readonly reasonCodes: readonly ReasonCode[]; readonly limitations: readonly string[]; }
export interface DecisionResult { readonly status: 'VALID' | 'INVALID'; readonly decisionId: string; readonly requirementAssessments: readonly RequirementReuseResult[]; readonly reusedRequirementIds: readonly string[]; readonly residualRequirementIds: readonly string[]; readonly reusableCoverage: Coverage; readonly publicDecision: PublicDecision; readonly reuseSafety: ReuseSafety; readonly sideEffectRisk: SafetyGate['sideEffectRisk']; readonly executionAuthorization: SafetyGate['executionAuthorization']; readonly routing: readonly RoutingResult[]; readonly routingAggregate: RequestRoutingAggregate; readonly reasonCodes: readonly ReasonCode[]; readonly limitations: readonly string[]; readonly trace: DecisionTrace; }
