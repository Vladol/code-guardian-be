import { Scan } from './entities/scan.entity';
import { Vulnerability } from './entities/vulnerability.entity';

export interface MappedScan {
  id: string;
  repositoryUrl: string;
  status: string;
  errorMessage?: string | null;
  createdAt: Date;
  updatedAt: Date;
  startedAt?: Date;
  completedAt?: Date;
  durationMs?: number;
}

export interface MappedVulnerability {
  vulnerabilityId: string;
  pkgName: string;
  installedVersion: string;
  fixedVersion?: string | null;
  severity: string;
  title: string;
  description?: string | null;
  target: string;
}

export function toScanModel(scan: Scan): MappedScan {
  return {
    id: scan.id,
    repositoryUrl: scan.repositoryUrl,
    status: scan.status,
    errorMessage: scan.errorMessage ?? null,
    createdAt: scan.createdAt,
    updatedAt: scan.updatedAt,
    startedAt: scan.startedAt ?? undefined,
    completedAt: scan.completedAt ?? undefined,
    durationMs: scan.durationMs ?? undefined,
  };
}

export function mapVulnerabilities(
  vulnerabilities: Vulnerability[],
): MappedVulnerability[] {
  return vulnerabilities.map((v) => ({
    vulnerabilityId: v.vulnerabilityId,
    pkgName: v.pkgName,
    installedVersion: v.installedVersion,
    fixedVersion: v.fixedVersion ?? null,
    severity: v.severity,
    title: v.title,
    description: v.description ?? null,
    target: v.target,
  }));
}
