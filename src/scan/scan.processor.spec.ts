import { ScanProcessor } from './scan.processor';
import { ScanStatus } from './entities/scan.entity';
import { CheckStatus } from './entities/scan-check.entity';

describe('ScanProcessor', () => {
  const scanService = {
    getScan: jest.fn(),
    updateStatus: jest.fn(),
    createScanChecks: jest.fn(),
    updateCheckStatus: jest.fn(),
    saveFindings: jest.fn(),
    saveVulnerabilitiesFromFindings: jest.fn(),
  };

  const scanEngine = {
    prepareScanDir: jest.fn(),
    createProviderWorkDir: jest.fn(),
    cleanup: jest.fn(),
  };

  const trivyProvider = {
    name: 'trivy',
    displayName: 'Trivy',
    timeoutMs: 300000,
    execute: jest.fn(),
  };

  const checkRegistry = {
    getProviders: jest.fn(),
  };

  const processor = new ScanProcessor(
    scanService as any,
    scanEngine as any,
    checkRegistry as any,
  );

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('processes job with single provider end-to-end', async () => {
    scanService.getScan.mockResolvedValue({
      id: 'scan-1',
      repositoryUrl: 'https://github.com/org/repo.git',
    });
    scanEngine.prepareScanDir.mockResolvedValue({
      scanDir: '/tmp/s1',
      repoDir: '/tmp/s1/repo',
    });
    scanEngine.createProviderWorkDir.mockResolvedValue(
      '/tmp/s1/provider-trivy',
    );
    checkRegistry.getProviders.mockReturnValue([trivyProvider]);
    scanService.createScanChecks.mockResolvedValue([
      { id: 'check-1', providerName: 'trivy' },
    ]);
    trivyProvider.execute.mockResolvedValue({
      findings: [{ findingId: 'CVE-1' }],
    });

    await processor.process({ data: { scanId: 'scan-1' } } as any);

    expect(scanService.updateStatus).toHaveBeenCalledWith(
      'scan-1',
      ScanStatus.Scanning,
    );
    expect(scanEngine.prepareScanDir).toHaveBeenCalledWith(
      'https://github.com/org/repo.git',
    );
    expect(scanService.createScanChecks).toHaveBeenCalledWith('scan-1', [
      'trivy',
    ]);
    expect(scanService.updateCheckStatus).toHaveBeenCalledWith(
      'check-1',
      CheckStatus.Running,
    );
    expect(trivyProvider.execute).toHaveBeenCalledWith(
      '/tmp/s1/repo',
      '/tmp/s1/provider-trivy',
    );
    expect(scanService.saveFindings).toHaveBeenCalledWith(
      'scan-1',
      'check-1',
      'trivy',
      [{ findingId: 'CVE-1' }],
    );
    expect(scanService.updateCheckStatus).toHaveBeenCalledWith(
      'check-1',
      CheckStatus.Finished,
      undefined,
      expect.any(Number),
    );
    expect(scanService.updateStatus).toHaveBeenCalledWith(
      'scan-1',
      ScanStatus.Finished,
    );
    expect(scanEngine.cleanup).toHaveBeenCalledWith('/tmp/s1');
  });

  it('marks scan as failed when all providers fail', async () => {
    scanService.getScan.mockResolvedValue({
      id: 'scan-1',
      repositoryUrl: 'https://github.com/org/repo.git',
    });
    scanEngine.prepareScanDir.mockResolvedValue({
      scanDir: '/tmp/s1',
      repoDir: '/tmp/s1/repo',
    });
    scanEngine.createProviderWorkDir.mockResolvedValue(
      '/tmp/s1/provider-trivy',
    );
    checkRegistry.getProviders.mockReturnValue([trivyProvider]);
    scanService.createScanChecks.mockResolvedValue([
      { id: 'check-1', providerName: 'trivy' },
    ]);
    trivyProvider.execute.mockRejectedValue(new Error('trivy crashed'));

    await processor.process({ data: { scanId: 'scan-1' } } as any);

    expect(scanService.updateCheckStatus).toHaveBeenCalledWith(
      'check-1',
      CheckStatus.Failed,
      'An unexpected error occurred. Please try again later.',
      expect.any(Number),
    );
    expect(scanService.updateStatus).toHaveBeenCalledWith(
      'scan-1',
      ScanStatus.Failed,
      'An unexpected error occurred. Please try again later.',
    );
    expect(scanEngine.cleanup).toHaveBeenCalledWith('/tmp/s1');
  });

  it('marks scan as finished when at least one provider succeeds', async () => {
    const failProvider = {
      name: 'gitleaks',
      displayName: 'Gitleaks',
      timeoutMs: 60000,
      execute: jest.fn().mockRejectedValue(new Error('gitleaks failed')),
    };

    scanService.getScan.mockResolvedValue({
      id: 'scan-1',
      repositoryUrl: 'https://github.com/org/repo.git',
    });
    scanEngine.prepareScanDir.mockResolvedValue({
      scanDir: '/tmp/s1',
      repoDir: '/tmp/s1/repo',
    });
    scanEngine.createProviderWorkDir.mockResolvedValue('/tmp/s1/provider-x');
    checkRegistry.getProviders.mockReturnValue([trivyProvider, failProvider]);
    scanService.createScanChecks.mockResolvedValue([
      { id: 'check-1', providerName: 'trivy' },
      { id: 'check-2', providerName: 'gitleaks' },
    ]);
    trivyProvider.execute.mockResolvedValue({ findings: [] });

    await processor.process({ data: { scanId: 'scan-1' } } as any);

    expect(scanService.updateCheckStatus).toHaveBeenCalledWith(
      'check-2',
      CheckStatus.Failed,
      'An unexpected error occurred. Please try again later.',
      expect.any(Number),
    );
    expect(scanService.updateStatus).toHaveBeenCalledWith(
      'scan-1',
      ScanStatus.Finished,
    );
  });

  it('finishes immediately when no providers registered', async () => {
    scanService.getScan.mockResolvedValue({
      id: 'scan-1',
      repositoryUrl: 'https://github.com/org/repo.git',
    });
    checkRegistry.getProviders.mockReturnValue([]);

    await processor.process({ data: { scanId: 'scan-1' } } as any);

    expect(scanService.updateStatus).toHaveBeenCalledWith(
      'scan-1',
      ScanStatus.Finished,
    );
    expect(scanEngine.prepareScanDir).not.toHaveBeenCalled();
  });

  it('cleans up even when providers throw', async () => {
    scanService.getScan.mockResolvedValue({
      id: 'scan-1',
      repositoryUrl: 'https://github.com/org/repo.git',
    });
    scanEngine.prepareScanDir.mockResolvedValue({
      scanDir: '/tmp/s1',
      repoDir: '/tmp/s1/repo',
    });
    scanEngine.createProviderWorkDir.mockResolvedValue(
      '/tmp/s1/provider-trivy',
    );
    checkRegistry.getProviders.mockReturnValue([trivyProvider]);
    scanService.createScanChecks.mockResolvedValue([
      { id: 'check-1', providerName: 'trivy' },
    ]);
    trivyProvider.execute.mockRejectedValue(new Error('boom'));

    await processor.process({ data: { scanId: 'scan-1' } } as any);

    expect(scanEngine.cleanup).toHaveBeenCalledWith('/tmp/s1');
  });

  it('updates failed status on event', async () => {
    await processor.onFailed(
      { data: { scanId: 'scan-1' } } as any,
      new Error('boom'),
    );
    expect(scanService.updateStatus).toHaveBeenCalledWith(
      'scan-1',
      ScanStatus.Failed,
      'An unexpected error occurred. Please try again later.',
    );
  });
});
