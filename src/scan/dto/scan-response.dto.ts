import { ScanStatus } from '../entities/scan.entity';

export class VulnerabilityDto {
  vulnerabilityId: string;
  pkgName: string;
  installedVersion: string;
  fixedVersion?: string | null;
  severity: string;
  title: string;
  description?: string | null;
  target: string;
}

export class ScanResponseDto {
  id: string;
  repositoryUrl: string;
  status: ScanStatus;
  errorMessage?: string | null;
  createdAt: Date;
  updatedAt: Date;
  vulnerabilities?: VulnerabilityDto[];
}
