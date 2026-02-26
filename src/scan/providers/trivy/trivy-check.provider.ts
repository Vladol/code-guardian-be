import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createReadStream } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { chain } from 'stream-chain';
import { parser } from 'stream-json';
import { pick } from 'stream-json/filters/Pick';
import { streamArray } from 'stream-json/streamers/StreamArray';
import {
  CheckProvider,
  CheckProviderResult,
  ParsedFinding,
} from '../../interfaces/check-provider.interface';
import { ScanEngineService } from '../../scan-engine.service';
import { ProcessTrackerService } from '../../../common/process-tracker.service';
import { TrivyResult, TrivyVulnerability } from './trivy.interfaces';

@Injectable()
export class TrivyCheckProvider implements CheckProvider {
  readonly name = 'trivy';
  readonly displayName = 'Trivy Vulnerability Scanner';
  readonly timeoutMs: number;

  private readonly logger = new Logger(TrivyCheckProvider.name);

  constructor(
    private readonly configService: ConfigService,
    private readonly scanEngine: ScanEngineService,
    private readonly processTracker: ProcessTrackerService,
  ) {
    this.timeoutMs = this.configService.get<number>(
      'TRIVY_SCAN_TIMEOUT_MS',
      300000,
    );
  }

  async execute(
    repoDir: string,
    workDir: string,
  ): Promise<CheckProviderResult> {
    const resultFile = join(workDir, 'results.json');

    await this.scanEngine.withRetry(
      () => this.runTrivy(repoDir, resultFile),
      2,
      10000,
      this.isTransientDockerError,
    );

    const findings: ParsedFinding[] = [];
    for await (const batch of this.parseResults(resultFile)) {
      findings.push(...batch);
    }

    return { findings };
  }

  private async runTrivy(repoDir: string, resultFile: string): Promise<void> {
    const mode = this.configService.get<string>('TRIVY_MODE', 'docker');

    if (mode === 'local') {
      await this.scanEngine.runCommand(
        'trivy',
        [
          'fs',
          '--format',
          'json',
          '--output',
          resultFile,
          '--scanners',
          'vuln',
          '--no-progress',
          repoDir,
        ],
        this.timeoutMs,
      );
      return;
    }

    const containerName = `oxguard-trivy-${randomUUID()}`;
    const trivyImage = this.configService.get<string>(
      'TRIVY_IMAGE',
      'aquasec/trivy:latest',
    );
    const trivyCacheDir = this.configService.get<string>(
      'TRIVY_CACHE_DIR',
      '/tmp/oxguard-trivy-cache',
    );
    const outDir = dirname(resultFile);

    await mkdir(trivyCacheDir, { recursive: true });

    this.processTracker.trackContainer(containerName);
    try {
      await this.scanEngine.runCommand(
        'docker',
        [
          'run',
          '--rm',
          '--name',
          containerName,
          '--label',
          'app=oxguard',
          '--memory=512m',
          '--cpus=1',
          '-v',
          `${repoDir}:/src:ro`,
          '-v',
          `${outDir}:/out`,
          '-v',
          `${trivyCacheDir}:/root/.cache/trivy`,
          trivyImage,
          'fs',
          '--format',
          'json',
          '--output',
          '/out/results.json',
          '--scanners',
          'vuln',
          '--no-progress',
          '/src',
        ],
        this.timeoutMs,
      );
    } finally {
      this.processTracker.untrackContainer(containerName);
    }
  }

  private async *parseResults(
    resultFile: string,
  ): AsyncGenerator<ParsedFinding[]> {
    const pipeline = chain([
      createReadStream(resultFile, { highWaterMark: 16 * 1024 }),
      parser(),
      pick({ filter: 'Results' }),
      streamArray(),
    ]);

    const batch: ParsedFinding[] = [];
    const batchSize = 500;

    for await (const item of pipeline) {
      const result = item.value as TrivyResult;
      if (!result?.Vulnerabilities?.length) {
        continue;
      }

      for (const vuln of result.Vulnerabilities) {
        if ((vuln as TrivyVulnerability).Severity !== 'CRITICAL') {
          continue;
        }

        batch.push({
          findingId: vuln.VulnerabilityID,
          findingType: 'vulnerability',
          severity: vuln.Severity,
          title: (vuln.Title ?? '').slice(0, 500),
          description: (vuln.Description ?? '').slice(0, 2000),
          target: result.Target ?? 'unknown',
          metadata: {
            pkgName: vuln.PkgName,
            installedVersion: vuln.InstalledVersion,
            fixedVersion: vuln.FixedVersion ?? null,
          },
        });

        if (batch.length >= batchSize) {
          yield [...batch];
          batch.length = 0;
        }
      }
    }

    if (batch.length > 0) {
      yield batch;
    }
  }

  private isTransientDockerError = (error: unknown): boolean => {
    const message = error instanceof Error ? error.message.toLowerCase() : '';
    return (
      message.includes('cannot connect to the docker daemon') ||
      message.includes('timeout')
    );
  };
}
