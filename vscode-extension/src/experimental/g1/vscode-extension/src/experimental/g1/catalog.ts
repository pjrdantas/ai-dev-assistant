/** G1 catalog: declarative, inert and never by itself evidence of qualification. */
export type G1DomainId = 'java'|'angular'|'mainframe'|'product-owner'|'project-management'|'ux'|'qa';
export type G1Qualification = 'PLANNED'|'EXPERIMENTAL'|'QUALIFIED'|'DEPRECATED';
export type G1Enablement = 'ENABLED'|'DISABLED';
export type G1Availability = 'AVAILABLE'|'UNAVAILABLE';
export interface G1Capability {
  readonly capabilityId: string;
  readonly description: string;
  readonly requiresVersionEvidence: boolean;
  readonly limitations: readonly string[];
}
export interface G1DomainManifest {
  readonly domainId: G1DomainId;
  readonly displayName: string;
  readonly generation: 'G1';
  readonly manifestVersion: 'g1.0.1';
  readonly capabilities: readonly G1Capability[];
  readonly limitations: readonly string[];
}
const capability=(id:string,description:string,requiresVersionEvidence=false):G1Capability => Object.freeze({capabilityId:id,description,requiresVersionEvidence,limitations:Object.freeze(['Capability not qualified by catalog presence'])});
const manifest=(domainId:G1DomainId,displayName:string,capabilities:readonly G1Capability[]):G1DomainManifest=>Object.freeze({domainId,displayName,generation:'G1' as const,manifestVersion:'g1.0.1' as const,capabilities:Object.freeze([...capabilities]),limitations:Object.freeze(['Declarative experimental catalog; no automatic execution or coverage'])});
export const G1_MANIFESTS: readonly G1DomainManifest[] = Object.freeze([
  manifest('java','Enterprise Java',[
    capability('java.java-se','Java SE/JDK and language compatibility',true),
    capability('java.jakarta','Java EE / Jakarta EE',true),
    capability('java.spring','Spring Boot and Spring Batch',true),
    capability('java.persistence','JPA/Hibernate and persistence',true),
    capability('java.build','Maven/Gradle',true),
    capability('java.architecture','DDD/SOLID/Hexagonal architecture'),
    capability('java.api','REST/SOAP APIs and integration'),
    capability('java.testing','Java unit, integration and E2E tests'),
    capability('java.modernization','Legacy Java modernization')]),
  manifest('angular','Angular',[
    capability('angular.framework','Angular/TypeScript versions and migration',true),
    capability('angular.reactivity','RxJS/Signals',true),
    capability('angular.material','Angular Material',true),
    capability('angular.components','Components, forms, routing and services'),
    capability('angular.web','HTML/CSS/Bootstrap'),
    capability('angular.testing','Angular frontend tests')]),
  manifest('mainframe','Mainframe',[
    capability('mainframe.cobol','COBOL',true),capability('mainframe.jcl','JCL'),
    capability('mainframe.cics','CICS',true),capability('mainframe.ims','IMS',true),
    capability('mainframe.assembler','Assembler',true),capability('mainframe.natural','Natural',true),
    capability('mainframe.csp','CSP',true),capability('mainframe.db2','Db2',true),
    capability('mainframe.vsam','VSAM'),capability('mainframe.adabas','ADABAS',true),
    capability('mainframe.zos','z/OS',true),capability('mainframe.messaging','Mainframe messaging'),
    capability('mainframe.abends','Abend investigation'),capability('mainframe.impact','Impact and reverse engineering'),
    capability('mainframe.modernization','Mainframe integration and modernization')]),
  manifest('product-owner','Product Owner',[
    capability('po.requirements','Product requirements and acceptance criteria'),
    capability('po.backlog','Backlog and prioritization'),
    capability('po.stakeholder','Stakeholder and outcome framing')]),
  manifest('project-management','Project Management',[
    capability('pm.planning','Delivery planning and dependencies'),
    capability('pm.risk','Project risk and constraints'),
    capability('pm.delivery','Delivery coordination')]),
  manifest('ux','User Experience',[
    capability('ux.research','User research and journeys'),
    capability('ux.interaction','Interaction design and accessibility'),
    capability('ux.validation','UX usability validation')]),
  manifest('qa','Quality Assurance',[
    capability('qa.strategy','Test strategy and coverage'),
    capability('qa.automation','Test automation and E2E'),
    capability('qa.nonfunctional','Nonfunctional quality and security tests')])
]);
export const G1_CAPABILITY_INDEX: ReadonlyMap<string,{ readonly domainId:G1DomainId; readonly capability:G1Capability }> = new Map(G1_MANIFESTS.flatMap(m=>m.capabilities.map(capability=>[capability.capabilityId,Object.freeze({domainId:m.domainId,capability})] as const)));
