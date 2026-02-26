import { HttpException } from '@nestjs/common';
import { ScanService } from './scan.service';
import { ScanStatus } from './entities/scan.entity';
import { CheckStatus } from './entities/scan-check.entity';

describe('ScanService', () => {
  const scanRepository = {
    save: jest.fn(),
    create: jest.fn((v) => v),
    findOne: jest.fn(),
    createQueryBuilder: jest.fn(),
    update: jest.fn(),
  };

  const scanCheckRepository = {
    save: jest.fn(),
    create: jest.fn((v) => v),
    update: jest.fn(),
    createQueryBuilder: jest.fn(),
  };

  const findingRepository = {
    createQueryBuilder: jest.fn(),
  };

  const vulnerabilityRepository = {
    createQueryBuilder: jest.fn(),
  };

  const queue = {
    getWaitingCount: jest.fn(),
    getDelayedCount: jest.fn(),
    getActiveCount: jest.fn(),
    add: jest.fn(),
  };

  const config = { get: jest.fn((key: string, fallback: unknown) => fallback) };
  const engine = { cleanupOrphanedTempDirs: jest.fn() };
  const tracker = { cleanupDockerByLabel: jest.fn() };

  const service = new ScanService(
    scanRepository as any,
    scanCheckRepository as any,
    findingRepository as any,
    vulnerabilityRepository as any,
    queue as any,
    config as any,
    engine as any,
    tracker as any,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    queue.getWaitingCount.mockResolvedValue(0);
    queue.getDelayedCount.mockResolvedValue(0);
    queue.getActiveCount.mockResolvedValue(0);
  });

  it('creates scan and enqueues job', async () => {
    scanRepository.save.mockResolvedValue({
      id: 'scan-1',
      status: ScanStatus.Queued,
      repositoryUrl: 'url',
    });

    const result = await service.createScan('https://github.com/org/repo.git');

    expect(result.id).toBe('scan-1');
    expect(queue.add).toHaveBeenCalledTimes(1);
  });

  it('throws when queue is full', async () => {
    config.get.mockImplementation((key: string, fallback: unknown) =>
      key === 'SCAN_QUEUE_MAX_SIZE' ? 1 : fallback,
    );
    queue.getWaitingCount.mockResolvedValue(1);

    await expect(
      service.createScan('https://github.com/org/repo.git'),
    ).rejects.toBeInstanceOf(HttpException);
  });

  it('marks scanning statuses as failed on init', async () => {
    const scanExecute = jest.fn().mockResolvedValue(undefined);
    const scanWhere = jest.fn(() => ({ execute: scanExecute }));
    const scanSet = jest.fn(() => ({ where: scanWhere }));
    const scanUpdate = jest.fn(() => ({ set: scanSet }));
    scanRepository.createQueryBuilder.mockReturnValue({ update: scanUpdate });

    const checkExecute = jest.fn().mockResolvedValue(undefined);
    const checkWhere = jest.fn(() => ({ execute: checkExecute }));
    const checkSet = jest.fn(() => ({ where: checkWhere }));
    const checkUpdate = jest.fn(() => ({ set: checkSet }));
    scanCheckRepository.createQueryBuilder.mockReturnValue({
      update: checkUpdate,
    });

    await service.onModuleInit();

    expect(scanUpdate).toHaveBeenCalled();
    expect(checkUpdate).toHaveBeenCalled();
    expect(engine.cleanupOrphanedTempDirs).toHaveBeenCalledWith(1);
  });

  it('creates scan checks for providers', async () => {
    scanCheckRepository.save.mockResolvedValue([
      { id: 'check-1', providerName: 'trivy', status: CheckStatus.Pending },
    ]);

    await service.createScanChecks('scan-1', ['trivy']);

    expect(scanCheckRepository.create).toHaveBeenCalledWith({
      scanId: 'scan-1',
      providerName: 'trivy',
      status: CheckStatus.Pending,
    });
    expect(scanCheckRepository.save).toHaveBeenCalled();
  });

  it('updates check status with timestamps', async () => {
    await service.updateCheckStatus('check-1', CheckStatus.Running);

    expect(scanCheckRepository.update).toHaveBeenCalledWith(
      { id: 'check-1' },
      expect.objectContaining({
        status: CheckStatus.Running,
        startedAt: expect.any(Date),
      }),
    );
  });

  it('saves findings in batches', async () => {
    const execute = jest.fn().mockResolvedValue(undefined);
    const values = jest.fn(() => ({ execute }));
    const into = jest.fn(() => ({ values }));
    const insert = jest.fn(() => ({ into }));
    findingRepository.createQueryBuilder.mockReturnValue({ insert });

    const findings = [
      {
        findingId: 'CVE-1',
        findingType: 'vulnerability',
        severity: 'CRITICAL',
        title: 'Test',
        description: 'Desc',
        target: 'pkg.json',
        metadata: { pkgName: 'lodash' },
      },
    ];

    await service.saveFindings('scan-1', 'check-1', 'trivy', findings);

    expect(execute).toHaveBeenCalledTimes(1);
    expect(values).toHaveBeenCalledWith([
      expect.objectContaining({
        scanId: 'scan-1',
        scanCheckId: 'check-1',
        providerName: 'trivy',
        findingId: 'CVE-1',
      }),
    ]);
  });
});
