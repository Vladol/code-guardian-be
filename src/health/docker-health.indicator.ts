import {
  HealthIndicatorResult,
  HealthIndicatorService,
} from '@nestjs/terminus';
import { Injectable } from '@nestjs/common';
import { spawn } from 'node:child_process';

@Injectable()
export class DockerHealthIndicator {
  constructor(
    private readonly healthIndicatorService: HealthIndicatorService,
  ) {}

  async isHealthy(key: string): Promise<HealthIndicatorResult> {
    const indicator = this.healthIndicatorService.check(key);

    await new Promise<void>((resolve, reject) => {
      const child = spawn('docker', ['info']);
      child.on('error', (error) => reject(error));
      child.on('close', (code) => {
        if (code === 0) {
          resolve();
          return;
        }

        reject(new Error(`docker info exited with code ${code ?? 'unknown'}`));
      });
    });

    return indicator.up();
  }
}
