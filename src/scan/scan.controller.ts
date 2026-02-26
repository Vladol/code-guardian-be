import {
  Body,
  Controller,
  DefaultValuePipe,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { ScanService } from './scan.service';
import { CreateScanDto } from './dto/create-scan.dto';
import { ScanResponseDto } from './dto/scan-response.dto';
import { ScanStatus } from './entities/scan.entity';
import { mapVulnerabilities, toScanModel } from './scan.mapper';

@Controller('api/scan')
export class ScanController {
  constructor(private readonly scanService: ScanService) {}

  @Get()
  @SkipThrottle()
  async getScans(
    @Query('limit', new DefaultValuePipe(10), ParseIntPipe) limit: number,
    @Query('offset', new DefaultValuePipe(0), ParseIntPipe) offset: number,
  ) {
    return this.scanService.getScans(Math.min(limit, 50), offset);
  }

  @Post()
  @HttpCode(202)
  async createScan(@Body() dto: CreateScanDto): Promise<ScanResponseDto> {
    const scan = await this.scanService.createScan(dto.repositoryUrl);
    return toScanModel(scan) as ScanResponseDto;
  }

  @Get(':scanId')
  @SkipThrottle()
  async getScan(
    @Param('scanId', ParseUUIDPipe) scanId: string,
  ): Promise<ScanResponseDto> {
    const baseScan = await this.scanService.getScan(scanId);
    if (!baseScan) {
      throw new NotFoundException('Scan not found');
    }

    if (baseScan.status !== ScanStatus.Finished) {
      return toScanModel(baseScan) as ScanResponseDto;
    }

    const fullScan = await this.scanService.getScanWithResults(scanId);
    if (!fullScan) {
      throw new NotFoundException('Scan not found');
    }

    return {
      ...toScanModel(fullScan),
      vulnerabilities: mapVulnerabilities(fullScan.vulnerabilities ?? []),
    } as ScanResponseDto;
  }
}
