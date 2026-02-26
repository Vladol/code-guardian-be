import { Module, Provider } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';
import { Scan } from './entities/scan.entity';
import { ScanCheck } from './entities/scan-check.entity';
import { Finding } from './entities/finding.entity';
import { Vulnerability } from './entities/vulnerability.entity';
import { ScanController } from './scan.controller';
import { ScanService } from './scan.service';
import { ScanProcessor } from './scan.processor';
import { ScanEngineService } from './scan-engine.service';
import { CheckRegistryService } from './providers/check-registry.service';
import { TrivyCheckProvider } from './providers/trivy/trivy-check.provider';
import {
  CHECK_PROVIDERS,
  CheckProvider,
} from './interfaces/check-provider.interface';
import { ScanResolver } from './graphql/scan.resolver';
import { CommonModule } from '../common/common.module';

const providers: Provider[] = [
  ScanService,
  ScanProcessor,
  ScanEngineService,
  CheckRegistryService,
  TrivyCheckProvider,
  {
    provide: CHECK_PROVIDERS,
    useFactory: (...checkProviders: CheckProvider[]) => checkProviders,
    inject: [TrivyCheckProvider],
  },
];
if (process.env.GRAPHQL_ENABLED === 'true') {
  providers.push(ScanResolver);
}

@Module({
  imports: [
    TypeOrmModule.forFeature([Scan, ScanCheck, Finding, Vulnerability]),
    BullModule.registerQueue({ name: 'scan' }),
    CommonModule,
  ],
  controllers: [ScanController],
  providers,
  exports: [ScanService],
})
export class ScanModule {}
