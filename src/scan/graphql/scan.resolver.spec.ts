import { BadRequestException } from '@nestjs/common';
import { ScanResolver } from './scan.resolver';
import { ScanStatus } from '../entities/scan.entity';

describe('ScanResolver', () => {
  const scanService = {
    createScan: jest.fn(),
    getScan: jest.fn(),
    getScanWithResults: jest.fn(),
    getScans: jest.fn(),
  };

  const resolver = new ScanResolver(scanService as any);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('startScan', () => {
    it('creates scan and returns full model', async () => {
      const now = new Date();
      scanService.createScan.mockResolvedValue({
        id: 'scan-1',
        repositoryUrl: 'https://github.com/org/repo',
        status: ScanStatus.Queued,
        errorMessage: null,
        createdAt: now,
        updatedAt: now,
        startedAt: null,
        completedAt: null,
        durationMs: null,
      });

      const result = await resolver.startScan('https://github.com/org/repo');

      expect(scanService.createScan).toHaveBeenCalledWith(
        'https://github.com/org/repo',
      );
      expect(result).toMatchObject({
        id: 'scan-1',
        repositoryUrl: 'https://github.com/org/repo',
        status: ScanStatus.Queued,
        createdAt: now,
        updatedAt: now,
      });
    });

    it('throws BadRequestException for non-GitHub URL', async () => {
      await expect(
        resolver.startScan('https://gitlab.com/org/repo'),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(scanService.createScan).not.toHaveBeenCalled();
    });
  });

  describe('scan', () => {
    it('returns null when scan not found', async () => {
      scanService.getScan.mockResolvedValue(null);

      const result = await resolver.scan('non-existent');
      expect(result).toBeNull();
    });

    it('returns scan without vulnerabilities when not finished', async () => {
      const now = new Date();
      scanService.getScan.mockResolvedValue({
        id: 'scan-1',
        repositoryUrl: 'https://github.com/org/repo',
        status: ScanStatus.Scanning,
        errorMessage: null,
        createdAt: now,
        updatedAt: now,
        startedAt: now,
        completedAt: null,
        durationMs: null,
      });

      const result = await resolver.scan('scan-1');

      expect(result).toMatchObject({
        id: 'scan-1',
        status: ScanStatus.Scanning,
        startedAt: now,
      });
      expect(result.vulnerabilities).toBeUndefined();
      expect(scanService.getScanWithResults).not.toHaveBeenCalled();
    });

    it('returns scan with vulnerabilities when finished', async () => {
      const now = new Date();
      scanService.getScan.mockResolvedValue({
        id: 'scan-1',
        status: ScanStatus.Finished,
        repositoryUrl: 'https://github.com/org/repo',
        createdAt: now,
        updatedAt: now,
        startedAt: now,
        completedAt: now,
        durationMs: 5000,
      });
      scanService.getScanWithResults.mockResolvedValue({
        id: 'scan-1',
        repositoryUrl: 'https://github.com/org/repo',
        status: ScanStatus.Finished,
        errorMessage: null,
        createdAt: now,
        updatedAt: now,
        startedAt: now,
        completedAt: now,
        durationMs: 5000,
        vulnerabilities: [
          {
            vulnerabilityId: 'CVE-2024-1234',
            pkgName: 'lodash',
            installedVersion: '4.17.20',
            fixedVersion: '4.17.21',
            severity: 'CRITICAL',
            title: 'Prototype Pollution',
            description: 'A vulnerability',
            target: 'package-lock.json',
          },
        ],
      });

      const result = await resolver.scan('scan-1');

      expect(result.vulnerabilities).toHaveLength(1);
      expect(result.vulnerabilities[0].pkgName).toBe('lodash');
      expect(result.durationMs).toBe(5000);
    });

    it('returns null when getScanWithResults returns null', async () => {
      scanService.getScan.mockResolvedValue({
        id: 'scan-1',
        status: ScanStatus.Finished,
        repositoryUrl: 'https://github.com/org/repo',
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      scanService.getScanWithResults.mockResolvedValue(null);

      const result = await resolver.scan('scan-1');
      expect(result).toBeNull();
    });
  });

  describe('scans', () => {
    it('returns paginated scan list', async () => {
      const now = new Date();
      scanService.getScans.mockResolvedValue({
        items: [
          {
            id: 'scan-1',
            repositoryUrl: 'https://github.com/org/repo',
            status: ScanStatus.Finished,
            errorMessage: null,
            createdAt: now,
            updatedAt: now,
            durationMs: 5000,
          },
        ],
        total: 1,
      });

      const result = await resolver.scans(10, 0);

      expect(scanService.getScans).toHaveBeenCalledWith(10, 0);
      expect(result.total).toBe(1);
      expect(result.items).toHaveLength(1);
      expect(result.items[0].id).toBe('scan-1');
    });

    it('caps limit at 50', async () => {
      scanService.getScans.mockResolvedValue({ items: [], total: 0 });

      await resolver.scans(100, 0);

      expect(scanService.getScans).toHaveBeenCalledWith(50, 0);
    });
  });
});
