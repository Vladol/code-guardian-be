import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { StartupChecksService } from './startup-checks.service';
import { ProcessTrackerService } from './process-tracker.service';
import { NetworkValidatorService } from './network-validator.service';

@Module({
  imports: [BullModule.registerQueue({ name: 'scan' })],
  providers: [
    StartupChecksService,
    ProcessTrackerService,
    NetworkValidatorService,
  ],
  exports: [
    StartupChecksService,
    ProcessTrackerService,
    NetworkValidatorService,
  ],
})
export class CommonModule {}
