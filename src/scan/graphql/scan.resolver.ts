import { Args, Int, Mutation, Query, Resolver } from '@nestjs/graphql';
import { BadRequestException } from '@nestjs/common';
import { ScanService } from '../scan.service';
import { ScanModel, ScansListModel } from './scan.model';
import { ScanStatus } from '../entities/scan.entity';
import { GITHUB_REPO_URL_REGEX } from '../constants';
import { mapVulnerabilities, toScanModel } from '../scan.mapper';

@Resolver(() => ScanModel)
export class ScanResolver {
  constructor(private readonly scanService: ScanService) {}

  @Mutation(() => ScanModel)
  async startScan(
    @Args('repositoryUrl', { type: () => String }) repositoryUrl: string,
  ): Promise<ScanModel> {
    if (!GITHUB_REPO_URL_REGEX.test(repositoryUrl)) {
      throw new BadRequestException('Only GitHub repository URLs are allowed');
    }

    const scan = await this.scanService.createScan(repositoryUrl);
    return toScanModel(scan) as ScanModel;
  }

  @Query(() => ScanModel, { nullable: true })
  async scan(
    @Args('id', { type: () => String }) id: string,
  ): Promise<ScanModel | null> {
    const existing = await this.scanService.getScan(id);
    if (!existing) {
      return null;
    }

    if (existing.status !== ScanStatus.Finished) {
      return toScanModel(existing) as ScanModel;
    }

    const withResults = await this.scanService.getScanWithResults(id);
    if (!withResults) {
      return null;
    }

    return {
      ...toScanModel(withResults),
      vulnerabilities: mapVulnerabilities(withResults.vulnerabilities ?? []),
    } as ScanModel;
  }

  @Query(() => ScansListModel)
  async scans(
    @Args('limit', { type: () => Int, defaultValue: 10 }) limit: number,
    @Args('offset', { type: () => Int, defaultValue: 0 }) offset: number,
  ): Promise<ScansListModel> {
    const { items, total } = await this.scanService.getScans(
      Math.min(limit, 50),
      offset,
    );
    return {
      items: items.map((s) => toScanModel(s) as ScanModel),
      total,
    };
  }
}
