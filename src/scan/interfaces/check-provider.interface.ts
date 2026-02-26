export const CHECK_PROVIDERS = Symbol('CHECK_PROVIDERS');

export interface VulnerabilityMetadata {
  pkgName: string;
  installedVersion: string;
  fixedVersion: string | null;
}

export interface ParsedFinding {
  findingId: string;
  findingType: string;
  severity: string;
  title: string;
  description: string;
  target: string;
  metadata: Record<string, unknown>;
}

export function isVulnerabilityMetadata(
  metadata: Record<string, unknown>,
): metadata is VulnerabilityMetadata & Record<string, unknown> {
  return (
    typeof metadata.pkgName === 'string' &&
    typeof metadata.installedVersion === 'string'
  );
}

export interface CheckProviderResult {
  findings: ParsedFinding[];
}

export interface CheckProvider {
  readonly name: string;
  readonly displayName: string;
  readonly timeoutMs: number;
  execute(repoDir: string, workDir: string): Promise<CheckProviderResult>;
}
