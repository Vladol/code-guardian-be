import { Injectable, Logger, OnApplicationShutdown } from '@nestjs/common';
import { spawn } from 'node:child_process';

@Injectable()
export class ProcessTrackerService implements OnApplicationShutdown {
  private readonly logger = new Logger(ProcessTrackerService.name);
  private readonly trackedPids = new Set<number>();
  private readonly trackedContainers = new Set<string>();

  trackProcess(pid?: number): void {
    if (!pid) {
      return;
    }

    this.trackedPids.add(pid);
  }

  untrackProcess(pid?: number): void {
    if (!pid) {
      return;
    }

    this.trackedPids.delete(pid);
  }

  killProcessGroup(pid?: number): void {
    if (!pid) {
      return;
    }

    try {
      process.kill(-pid, 'SIGKILL');
    } catch {
      this.logger.warn(`Failed to kill process group for pid ${pid}`);
    }
  }

  trackContainer(containerName: string): void {
    this.trackedContainers.add(containerName);
  }

  untrackContainer(containerName: string): void {
    this.trackedContainers.delete(containerName);
  }

  async cleanupTrackedContainers(): Promise<void> {
    if (this.trackedContainers.size === 0) {
      return;
    }

    await Promise.all(
      [...this.trackedContainers].map(async (containerName) => {
        await this.removeContainer(containerName);
      }),
    );
  }

  async cleanupDockerByLabel(): Promise<void> {
    await new Promise<void>((resolve) => {
      const child = spawn('docker', [
        'ps',
        '-aq',
        '--filter',
        'label=app=oxguard',
      ]);

      let output = '';
      child.stdout.on('data', (chunk: Buffer) => {
        output += chunk.toString();
      });

      child.on('close', async () => {
        const ids = output
          .split('\n')
          .map((line) => line.trim())
          .filter(Boolean);

        await Promise.all(ids.map((id) => this.removeContainer(id)));
        resolve();
      });

      child.on('error', () => resolve());
    });
  }

  async onApplicationShutdown(): Promise<void> {
    for (const pid of this.trackedPids) {
      this.killProcessGroup(pid);
    }

    await this.cleanupTrackedContainers();
  }

  private async removeContainer(containerName: string): Promise<void> {
    await new Promise<void>((resolve) => {
      const child = spawn('docker', ['rm', '-f', containerName]);
      child.on('close', () => resolve());
      child.on('error', () => resolve());
    });

    this.untrackContainer(containerName);
  }
}
