import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { mkdir, readdir, rm, stat, statfs } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { ProcessTrackerService } from '../common/process-tracker.service';
import { NetworkValidatorService } from '../common/network-validator.service';

@Injectable()
export class ScanEngineService {
  private readonly logger = new Logger(ScanEngineService.name);
  private readonly tempDir: string;

  constructor(
    private readonly configService: ConfigService,
    private readonly processTracker: ProcessTrackerService,
    private readonly networkValidator: NetworkValidatorService,
  ) {
    this.tempDir = this.configService.get<string>(
      'TEMP_DIR',
      '/tmp/oxguard-scans',
    );
  }

  async prepareScanDir(
    repositoryUrl: string,
  ): Promise<{ scanDir: string; repoDir: string }> {
    const scanDir = join(this.tempDir, randomUUID());
    const repoDir = join(scanDir, 'repo');

    await mkdir(scanDir, { recursive: true });
    try {
      await this.checkDiskSpace(this.tempDir, 500 * 1024 * 1024);
      await this.networkValidator.validateNotPrivate(repositoryUrl);
      await this.withRetry(
        () => this.cloneRepo(repositoryUrl, repoDir),
        1,
        5000,
        this.isTransientGitError,
      );
      return { scanDir, repoDir };
    } catch (error) {
      await this.cleanup(scanDir);
      throw error;
    }
  }

  async createProviderWorkDir(
    scanDir: string,
    providerName: string,
  ): Promise<string> {
    const workDir = join(scanDir, `provider-${providerName}`);
    await mkdir(workDir, { recursive: true });
    return workDir;
  }

  async cleanup(scanDir: string): Promise<void> {
    await rm(scanDir, { recursive: true, force: true, maxRetries: 3 });
  }

  async cleanupOrphanedTempDirs(hours = 1): Promise<void> {
    const maxAgeMs = hours * 60 * 60 * 1000;
    const now = Date.now();

    await mkdir(this.tempDir, { recursive: true });
    const entries = await readdir(this.tempDir, { withFileTypes: true });

    await Promise.all(
      entries
        .filter((entry) => entry.isDirectory())
        .map(async (entry) => {
          const dirPath = join(this.tempDir, entry.name);
          const dirStat = await stat(dirPath);
          if (now - dirStat.mtimeMs > maxAgeMs) {
            await this.cleanup(dirPath);
          }
        }),
    );
  }

  async runCommand(
    command: string,
    args: string[],
    timeoutMs: number,
    envOverrides: Record<string, string> = {},
  ): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      const child = spawn(command, args, {
        detached: true,
        env: { ...process.env, ...envOverrides },
      });

      this.processTracker.trackProcess(child.pid);

      let stderr = '';
      const timer = setTimeout(async () => {
        this.processTracker.killProcessGroup(child.pid);
        try {
          await this.processTracker.cleanupTrackedContainers();
        } catch {
          this.logger.warn(
            'Failed to cleanup tracked containers after timeout',
          );
        }
        reject(new Error(`${command} timeout after ${timeoutMs}ms`));
      }, timeoutMs);

      child.stderr?.on('data', (chunk: Buffer) => {
        stderr += chunk.toString();
      });

      child.on('error', (error) => {
        clearTimeout(timer);
        this.processTracker.untrackProcess(child.pid);
        reject(error);
      });

      child.on('close', (code) => {
        clearTimeout(timer);
        this.processTracker.untrackProcess(child.pid);

        if (code === 0) {
          resolve();
          return;
        }

        if (code === 137) {
          reject(new Error(`${command} OOM killed (exit 137)`));
          return;
        }

        const trimmed = stderr.trim();
        reject(
          new Error(
            trimmed || `${command} exited with code ${code ?? 'unknown'}`,
          ),
        );
      });
    });
  }

  async withRetry(
    operation: () => Promise<void>,
    retries: number,
    backoffMs: number,
    isRetryable: (error: unknown) => boolean,
  ): Promise<void> {
    let attempt = 0;

    while (attempt <= retries) {
      try {
        await operation();
        return;
      } catch (error) {
        if (attempt >= retries || !isRetryable(error)) {
          throw error;
        }

        await new Promise((resolve) =>
          setTimeout(resolve, backoffMs * (attempt + 1)),
        );
        attempt += 1;
      }
    }
  }

  private async cloneRepo(
    repositoryUrl: string,
    repoDir: string,
  ): Promise<void> {
    await this.runCommand(
      'git',
      ['clone', '--depth=1', '--single-branch', repositoryUrl, repoDir],
      this.configService.get<number>('GIT_CLONE_TIMEOUT_MS', 120000),
      { GIT_TERMINAL_PROMPT: '0' },
    );
  }

  private async checkDiskSpace(
    pathToCheck: string,
    requiredBytes: number,
  ): Promise<void> {
    const stats = await statfs(pathToCheck);
    const available = stats.bavail * stats.bsize;
    if (available < requiredBytes) {
      throw new Error('Low disk space');
    }
  }

  private isTransientGitError = (error: unknown): boolean => {
    const message = error instanceof Error ? error.message.toLowerCase() : '';
    return message.includes('timeout') || message.includes('etimedout');
  };
}
