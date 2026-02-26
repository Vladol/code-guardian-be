import { Module } from '@nestjs/common';
import { TerminusModule, TypeOrmHealthIndicator } from '@nestjs/terminus';
import { BullModule } from '@nestjs/bullmq';
import { HealthController } from './health.controller';
import { DockerHealthIndicator } from './docker-health.indicator';

@Module({
  imports: [TerminusModule, BullModule.registerQueue({ name: 'scan' })],
  controllers: [HealthController],
  providers: [TypeOrmHealthIndicator, DockerHealthIndicator],
})
export class HealthModule {}
