import { NotFoundException } from '@nestjs/common';
import { ScanController } from './scan.controller';
import { ScanStatus } from './entities/scan.entity';

describe('ScanController', () => {
  const scanService = {
    createScan: jest.fn(),
    getScan: jest.fn(),
    getScanWithResults: jest.fn(),
  };

  const controller = new ScanController(scanService as any);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns 202 payload on createScan', async () => {
    const now = new Date();
    scanService.createScan.mockResolvedValue({
      id: 'scan-1',
      repositoryUrl: 'https://github.com/org/repo.git',
      status: ScanStatus.Queued,
      createdAt: now,
      updatedAt: now,
    });

    const result = await controller.createScan({
      repositoryUrl: 'https://github.com/org/repo.git',
    });

    expect(result).toMatchObject({
      id: 'scan-1',
      status: ScanStatus.Queued,
      repositoryUrl: 'https://github.com/org/repo.git',
    });
  });

  it('returns finished scan with vulnerabilities', async () => {
    const now = new Date();
    scanService.getScan.mockResolvedValue({
      id: 'scan-1',
      repositoryUrl: 'https://github.com/org/repo.git',
      status: ScanStatus.Finished,
      createdAt: now,
      updatedAt: now,
    });
    scanService.getScanWithResults.mockResolvedValue({
      id: 'scan-1',
      repositoryUrl: 'https://github.com/org/repo.git',
      status: ScanStatus.Finished,
      createdAt: now,
      updatedAt: now,
      vulnerabilities: [
        {
          vulnerabilityId: 'CVE-1',
          pkgName: 'pkg',
          installedVersion: '1',
          fixedVersion: '2',
          severity: 'CRITICAL',
          title: 't',
          description: 'd',
          target: 'package-lock.json',
        },
      ],
    });

    const result = await controller.getScan(
      '2f8f0f5e-9994-417f-b7ce-57002ce6bb0a',
    );
    expect(result.vulnerabilities?.length).toBe(1);
  });

  it('throws not found', async () => {
    scanService.getScan.mockResolvedValue(null);
    await expect(
      controller.getScan('2f8f0f5e-9994-417f-b7ce-57002ce6bb0a'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
