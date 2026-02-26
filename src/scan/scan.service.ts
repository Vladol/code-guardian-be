import {
  HttpException,
  HttpStatus,
  Injectable,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectQueue } from '@nestjs/bullmq';
import { InjectRepository } from '@nestjs/typeorm';
import { Queue } from 'bullmq';
import { Repository } from 'typeorm';
import { Scan, ScanStatus } from './entities/scan.entity';
import { ScanCheck, CheckStatus } from './entities/scan-check.entity';
import { Finding } from './entities/finding.entity';
import { Vulnerability } from './entities/vulnerability.entity';
import {
  ParsedFinding,
  isVulnerabilityMetadata,
} from './interfaces/check-provider.interface';
import { ScanEngineService } from './scan-engine.service';
import { ProcessTrackerService } from '../common/process-tracker.service';

@Injectable()
export class ScanService implements OnModuleInit {
  constructor(
    @InjectRepository(Scan)
    private readonly scanRepository: Repository<Scan>,
    @InjectRepository(ScanCheck)
    private readonly scanCheckRepository: Repository<ScanCheck>,
    @InjectRepository(Finding)
    private readonly findingRepository: Repository<Finding>,
    @InjectRepository(Vulnerability)
    private readonly vulnerabilityRepository: Repository<Vulnerability>,
    @InjectQueue('scan')
    private readonly scanQueue: Queue,
    private readonly configService: ConfigService,
    private readonly scanEngineService: ScanEngineService,
    private readonly processTracker: ProcessTrackerService,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.scanRepository
      .createQueryBuilder()
      .update(Scan)
      .set({
        status: ScanStatus.Failed,
        errorMessage: 'Scan was interrupted due to a server restart. Please start a new scan.',
        completedAt: new Date(),
      })
      .where('status = :status', { status: ScanStatus.Scanning })
      .execute();

    await this.scanCheckRepository
      .createQueryBuilder()
      .update(ScanCheck)
      .set({
        status: CheckStatus.Failed,
        errorMessage: 'Scan was interrupted due to a server restart. Please start a new scan.',
        completedAt: new Date(),
      })
      .where('status IN (:...statuses)', {
        statuses: [CheckStatus.Pending, CheckStatus.Running],
      })
      .execute();

    await this.scanEngineService.cleanupOrphanedTempDirs(1);
    await this.processTracker.cleanupDockerByLabel();
  }

  async createScan(repositoryUrl: string): Promise<Scan> {
    const queueMaxSize = this.configService.get<number>(
      'SCAN_QUEUE_MAX_SIZE',
      100,
    );
    const waitingCount = await this.scanQueue.getWaitingCount();
    const delayedCount = await this.scanQueue.getDelayedCount();
    const activeCount = await this.scanQueue.getActiveCount();

    if (waitingCount + delayedCount + activeCount >= queueMaxSize) {
      throw new HttpException(
        'Scan queue is full',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }

    let scan: Scan;
    try {
      scan = await this.scanRepository.save(
        this.scanRepository.create({
          repositoryUrl,
          status: ScanStatus.Queued,
        }),
      );
    } catch (error) {
      const pgCode = (error as { code?: string })?.code;
      if (pgCode === '23505') {
        const existing = await this.scanRepository.findOne({
          where: { repositoryUrl, status: ScanStatus.Queued },
          order: { createdAt: 'DESC' },
        });

        if (existing) {
          return existing;
        }

        const active = await this.scanRepository
          .createQueryBuilder('scan')
          .where('scan.repositoryUrl = :repositoryUrl', { repositoryUrl })
          .andWhere('scan.status IN (:...statuses)', {
            statuses: [ScanStatus.Queued, ScanStatus.Scanning],
          })
          .orderBy('scan.createdAt', 'DESC')
          .getOne();

        if (active) {
          return active;
        }
      }

      throw error;
    }

    await this.scanQueue.add(
      'scan',
      { scanId: scan.id },
      {
        jobId: scan.id,
        attempts: 1,
        removeOnComplete: true,
        removeOnFail: 100,
      },
    );

    return scan;
  }

  async getScans(limit: number, offset: number) {
    const [items, total] = await this.scanRepository.findAndCount({
      order: { createdAt: 'DESC' },
      take: limit,
      skip: offset,
      select: [
        'id',
        'repositoryUrl',
        'status',
        'errorMessage',
        'createdAt',
        'updatedAt',
        'durationMs',
      ],
    });
    return { items, total };
  }

  async getScan(scanId: string): Promise<Scan | null> {
    return this.scanRepository.findOne({ where: { id: scanId } });
  }

  async getScanWithResults(scanId: string): Promise<Scan | null> {
    return this.scanRepository.findOne({
      where: { id: scanId },
      relations: ['vulnerabilities'],
    });
  }

  async updateStatus(
    scanId: string,
    status: ScanStatus,
    errorMessage?: string,
  ): Promise<void> {
    const existing = await this.scanRepository.findOne({
      where: { id: scanId },
    });
    if (!existing) {
      return;
    }

    const now = new Date();
    const patch: Partial<Scan> = {
      status,
      errorMessage: errorMessage ?? null,
    };

    if (status === ScanStatus.Scanning && !existing.startedAt) {
      patch.startedAt = now;
    }

    if (status === ScanStatus.Finished || status === ScanStatus.Failed) {
      patch.completedAt = now;
      patch.durationMs = existing.startedAt
        ? now.getTime() - existing.startedAt.getTime()
        : null;
    }

    await this.scanRepository.update({ id: scanId }, patch);
  }

  async createScanChecks(
    scanId: string,
    providerNames: string[],
  ): Promise<ScanCheck[]> {
    const checks = providerNames.map((name) =>
      this.scanCheckRepository.create({
        scanId,
        providerName: name,
        status: CheckStatus.Pending,
      }),
    );
    return this.scanCheckRepository.save(checks);
  }

  async updateCheckStatus(
    checkId: string,
    status: CheckStatus,
    errorMessage?: string,
    durationMs?: number,
  ): Promise<void> {
    const patch: Partial<ScanCheck> = { status };

    if (status === CheckStatus.Running) {
      patch.startedAt = new Date();
    }

    if (status === CheckStatus.Finished || status === CheckStatus.Failed) {
      patch.completedAt = new Date();
      if (durationMs !== undefined) {
        patch.durationMs = durationMs;
      }
    }

    if (errorMessage) {
      patch.errorMessage = errorMessage;
    }

    await this.scanCheckRepository.update({ id: checkId }, patch);
  }

  async saveFindings(
    scanId: string,
    scanCheckId: string,
    providerName: string,
    findings: ParsedFinding[],
  ): Promise<void> {
    if (!findings.length) {
      return;
    }

    const chunkSize = 500;
    for (let i = 0; i < findings.length; i += chunkSize) {
      const chunk = findings.slice(i, i + chunkSize).map((f) => ({
        scanId,
        scanCheckId,
        providerName,
        findingId: f.findingId,
        findingType: f.findingType,
        severity: f.severity,
        title: f.title,
        description: f.description,
        target: f.target,
        metadata: f.metadata,
      }));

      await this.findingRepository
        .createQueryBuilder()
        .insert()
        .into(Finding)
        .values(chunk)
        .execute();
    }
  }

  async saveVulnerabilitiesFromFindings(
    scanId: string,
    findings: ParsedFinding[],
  ): Promise<void> {
    if (!findings.length) {
      return;
    }

    const vulnFindings = findings.filter(
      (f) =>
        f.findingType === 'vulnerability' &&
        isVulnerabilityMetadata(f.metadata),
    );
    if (!vulnFindings.length) {
      return;
    }

    const chunkSize = 500;
    for (let i = 0; i < vulnFindings.length; i += chunkSize) {
      const chunk = vulnFindings.slice(i, i + chunkSize).map((f) => {
        const meta = f.metadata as {
          pkgName: string;
          installedVersion: string;
          fixedVersion: string | null;
        };
        return {
          scanId,
          vulnerabilityId: f.findingId,
          pkgName: meta.pkgName,
          installedVersion: meta.installedVersion,
          fixedVersion: meta.fixedVersion ?? null,
          severity: f.severity,
          title: f.title,
          description: f.description,
          target: f.target,
        };
      });

      await this.vulnerabilityRepository
        .createQueryBuilder()
        .insert()
        .into(Vulnerability)
        .values(chunk)
        .execute();
    }
  }
}
