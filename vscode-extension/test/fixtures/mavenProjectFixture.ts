import type { WorkspaceInspection } from '../../src/implementation/localImplementationPlanner.js';

export const MAVEN_POM = `<project>
  <properties><java.version>21</java.version></properties>
  <dependencies>
    <dependency><groupId>org.junit.jupiter</groupId><artifactId>junit-jupiter</artifactId></dependency>
  </dependencies>
</project>`;

export function mavenFixture(existingFiles: readonly string[] = []): WorkspaceInspection {
  return {
    pomXml: MAVEN_POM,
    existingFiles: new Set(existingFiles),
    conventionalDirectories: new Set(['src/main/java', 'src/test/java']),
  };
}
