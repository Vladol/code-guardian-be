import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { Queue } from 'bullmq';
import { spawn } from 'node:child_process';
import { access, mkdir } from 'node:fs/promises';
import { constants } from 'node:fs';
import { DataSource } from 'typeorm';

@Injectable()
export class StartupChecksService implements OnModuleInit {
  private readonly logger = new Logger(StartupChecksService.name);

  constructor(
    private readonly configService: ConfigService,
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectQueue('scan') private readonly scanQueue: Queue,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.ensureCommand('git', ['--version']);

    const trivyMode = this.configService.get<string>('TRIVY_MODE', 'docker');
    if (trivyMode === 'docker') {
      await this.ensureCommand('docker', ['info']);
    } else {
      await this.ensureCommand('trivy', ['--version']);
    }

    const tempDir = this.configService.get<string>(
      'TEMP_DIR',
      '/tmp/oxguard-scans',
    );
    await mkdir(tempDir, { recursive: true });
    await access(tempDir, constants.W_OK);

    await this.dataSource.query('SELECT 1');
    const redisClient = await this.scanQueue.client;
    await redisClient.ping();

    this.logger.log('Startup checks passed');
  }

  private async ensureCommand(command: string, args: string[]): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      const child = spawn(command, args);
      child.on('error', (error) => reject(error));
      child.on('close', (code) => {
        if (code === 0) {
          resolve();
          return;
        }

        reject(
          new Error(`${command} check failed with code ${code ?? 'unknown'}`),
        );
      });
    });
  }
}
