import { Controller, Get } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectQueue } from '@nestjs/bullmq';
import { SkipThrottle } from '@nestjs/throttler';
import {
  HealthCheck,
  HealthCheckService,
  HealthIndicatorResult,
  TypeOrmHealthIndicator,
} from '@nestjs/terminus';
import { Queue } from 'bullmq';
import { DockerHealthIndicator } from './docker-health.indicator';

@Controller('health')
@SkipThrottle()
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly configService: ConfigService,
    private readonly typeOrmIndicator: TypeOrmHealthIndicator,
    private readonly dockerIndicator: DockerHealthIndicator,
    @InjectQueue('scan') private readonly scanQueue: Queue,
  ) {}

  @Get('liveness')
  liveness() {
    return { status: 'ok' };
  }

  @Get('readiness')
  @HealthCheck()
  readiness() {
    const checks = [
      () => this.typeOrmIndicator.pingCheck('postgres'),
      async (): Promise<HealthIndicatorResult> => {
        const redisClient = await this.scanQueue.client;
        await redisClient.ping();
        return { redis: { status: 'up' } };
      },
    ];

    if (this.configService.get<string>('TRIVY_MODE', 'docker') === 'docker') {
      checks.push(() => this.dockerIndicator.isHealthy('docker'));
    }

    return this.health.check(checks);
  }
}
