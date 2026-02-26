import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { ScanService } from './scan.service';
import { ScanStatus } from './entities/scan.entity';
import { CheckStatus } from './entities/scan-check.entity';
import { ScanEngineService } from './scan-engine.service';
import { CheckRegistryService } from './providers/check-registry.service';
import { CheckProvider } from './interfaces/check-provider.interface';

const ERROR_PATTERNS: [RegExp, string][] = [
  [/timeout after/i, 'Repository scanning timed out. The repository may be too large or the server is under heavy load. Please try again later.'],
  [/OOM killed/i, 'Scan ran out of memory. The repository may be too large to analyze.'],
  [/SSRF blocked/i, 'The provided URL is not allowed. Only public GitHub repositories are supported.'],
  [/Low disk space/i, 'The server is temporarily unable to process scans. Please try again later.'],
  [/not found|404/i, 'Repository not found. Please check that the URL is correct and the repository is public.'],
  [/Authentication failed|could not read Username|terminal prompts disabled/i, 'Unable to access the repository. Make sure it is a public GitHub repository.'],
  [/Interrupted by server restart/i, 'Scan was interrupted due to a server restart. Please start a new scan.'],
  [/exited with code/i, 'An unexpected error occurred during scanning. Please try again.'],
];

function humanizeErrorMessage(rawMessage: string): string {
  for (const [pattern, humanMessage] of ERROR_PATTERNS) {
    if (pattern.test(rawMessage)) {
      return humanMessage;
    }
  }
  return 'An unexpected error occurred. Please try again later.';
}

@Processor('scan', {
  concurrency: Number(process.env.SCAN_CONCURRENCY) || 1,
  stalledInterval: 60000,
  lockDuration: 600000,
  lockRenewTime: 300000,
})
export class ScanProcessor extends WorkerHost {
  private readonly logger = new Logger(ScanProcessor.name);

  constructor(
    private readonly scanService: ScanService,
    private readonly scanEngine: ScanEngineService,
    private readonly checkRegistry: CheckRegistryService,
  ) {
    super();
  }

  async process(job: Job<{ scanId: string }>): Promise<void> {
    const { scanId } = job.data;
    const scan = await this.scanService.getScan(scanId);

    if (!scan) {
      throw new Error(`Scan ${scanId} not found`);
    }

    await this.scanService.updateStatus(scanId, ScanStatus.Scanning);

    const providers = this.checkRegistry.getProviders();
    if (providers.length === 0) {
      this.logger.warn('No check providers registered');
      await this.scanService.updateStatus(scanId, ScanStatus.Finished);
      return;
    }

    const { scanDir, repoDir } = await this.scanEngine.prepareScanDir(
      scan.repositoryUrl,
    );

    try {
      const checkRecords = await this.scanService.createScanChecks(
        scanId,
        providers.map((p) => p.name),
      );

      const results = await Promise.allSettled(
        providers.map(async (provider) => {
          const checkRecord = checkRecords.find(
            (c) => c.providerName === provider.name,
          );
          await this.scanService.updateCheckStatus(
            checkRecord.id,
            CheckStatus.Running,
          );

          const workDir = await this.scanEngine.createProviderWorkDir(
            scanDir,
            provider.name,
          );
          const startTime = Date.now();

          try {
            const result = await this.executeWithTimeout(
              provider,
              repoDir,
              workDir,
            );
            const durationMs = Date.now() - startTime;

            await this.scanService.saveFindings(
              scanId,
              checkRecord.id,
              provider.name,
              result.findings,
            );
            await this.scanService.saveVulnerabilitiesFromFindings(
              scanId,
              result.findings,
            );
            await this.scanService.updateCheckStatus(
              checkRecord.id,
              CheckStatus.Finished,
              undefined,
              durationMs,
            );
          } catch (error) {
            const durationMs = Date.now() - startTime;
            const fullMessage =
              error instanceof Error ? error.message : String(error);
            this.logger.error(
              `Provider ${provider.name} failed for scan ${scanId}: ${fullMessage}`,
            );
            await this.scanService.updateCheckStatus(
              checkRecord.id,
              CheckStatus.Failed,
              humanizeErrorMessage(fullMessage),
              durationMs,
            );
            throw error;
          }
        }),
      );

      const allFailed = results.every((r) => r.status === 'rejected');

      if (allFailed) {
        const errors = results
          .filter((r): r is PromiseRejectedResult => r.status === 'rejected')
          .map((r) =>
            r.reason instanceof Error ? r.reason.message : String(r.reason),
          );
        await this.scanService.updateStatus(
          scanId,
          ScanStatus.Failed,
          humanizeErrorMessage(errors.join('; ')),
        );
      } else {
        await this.scanService.updateStatus(scanId, ScanStatus.Finished);
      }
    } finally {
      await this.scanEngine.cleanup(scanDir);
    }
  }

  private executeWithTimeout(
    provider: CheckProvider,
    repoDir: string,
    workDir: string,
  ) {
    return Promise.race([
      provider.execute(repoDir, workDir),
      new Promise<never>((_, reject) =>
        setTimeout(
          () =>
            reject(
              new Error(
                `Provider ${provider.name} timeout after ${provider.timeoutMs}ms`,
              ),
            ),
          provider.timeoutMs,
        ),
      ),
    ]);
  }

  @OnWorkerEvent('failed')
  async onFailed(job: Job<{ scanId: string }>, error: Error): Promise<void> {
    if (!job?.data?.scanId) {
      return;
    }

    this.logger.error(`Scan job failed: ${job.data.scanId} - ${error.message}`);
    await this.scanService.updateStatus(
      job.data.scanId,
      ScanStatus.Failed,
      humanizeErrorMessage(error.message),
    );
  }

  @OnWorkerEvent('stalled')
  onStalled(jobId: string): void {
    this.logger.warn(`Job ${jobId} stalled and will be retried by BullMQ`);
  }
}
