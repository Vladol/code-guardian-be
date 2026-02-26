import { ScanEngineService } from './scan-engine.service';

describe('ScanEngineService', () => {
  const config = {
    get: jest.fn((key: string, fallback: unknown) => fallback),
  };

  const tracker = {
    trackProcess: jest.fn(),
    untrackProcess: jest.fn(),
    killProcessGroup: jest.fn(),
    cleanupTrackedContainers: jest.fn(),
    trackContainer: jest.fn(),
    untrackContainer: jest.fn(),
  };

  const networkValidator = {
    validateNotPrivate: jest.fn(),
  };

  const service = new ScanEngineService(
    config as any,
    tracker as any,
    networkValidator as any,
  );

  it('withRetry retries on retryable errors', async () => {
    let calls = 0;
    const operation = jest.fn(async () => {
      calls++;
      if (calls < 3) {
        throw new Error('timeout');
      }
    });

    await service.withRetry(operation, 3, 10, (err) => {
      const msg = err instanceof Error ? err.message : '';
      return msg.includes('timeout');
    });

    expect(operation).toHaveBeenCalledTimes(3);
  });

  it('withRetry throws on non-retryable errors', async () => {
    const operation = jest.fn(async () => {
      throw new Error('fatal');
    });

    await expect(
      service.withRetry(operation, 3, 10, () => false),
    ).rejects.toThrow('fatal');

    expect(operation).toHaveBeenCalledTimes(1);
  });
});
