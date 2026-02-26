import { Injectable, Logger } from '@nestjs/common';
import { lookup } from 'node:dns/promises';

const PRIVATE_IPV4_RANGES = [
  { prefix: '0.', description: 'Current network' },
  { prefix: '10.', description: 'Private Class A' },
  { prefix: '100.64.', description: 'Shared address space' },
  { prefix: '127.', description: 'Loopback' },
  { prefix: '169.254.', description: 'Link-local' },
  { prefix: '192.168.', description: 'Private Class C' },
];

@Injectable()
export class NetworkValidatorService {
  private readonly logger = new Logger(NetworkValidatorService.name);

  async validateNotPrivate(url: string): Promise<void> {
    const hostname = new URL(url).hostname;
    const { address } = await lookup(hostname);

    if (this.isPrivateIp(address)) {
      this.logger.warn(
        `SSRF blocked: ${hostname} resolved to private IP ${address}`,
      );
      throw new Error(`SSRF blocked: ${hostname} -> private IP`);
    }
  }

  isPrivateIp(address: string): boolean {
    const normalized = this.normalizeIp(address);

    for (const range of PRIVATE_IPV4_RANGES) {
      if (normalized.startsWith(range.prefix)) {
        return true;
      }
    }

    // 172.16.0.0/12
    if (normalized.startsWith('172.')) {
      const secondOctet = Number(normalized.split('.')[1]);
      if (secondOctet >= 16 && secondOctet <= 31) {
        return true;
      }
    }

    // 192.0.0.0/24 (IETF Protocol Assignments)
    if (normalized.startsWith('192.0.0.')) {
      return true;
    }

    // 224.0.0.0/4 (multicast)
    const firstOctet = Number(normalized.split('.')[0]);
    if (firstOctet >= 224) {
      return true;
    }

    // IPv6
    if (
      address === '::1' ||
      address === '::' ||
      address.startsWith('fc') ||
      address.startsWith('fd') ||
      address.startsWith('fe80:')
    ) {
      return true;
    }

    return false;
  }

  private normalizeIp(address: string): string {
    // Handle IPv4-mapped IPv6 (::ffff:127.0.0.1)
    const v4Mapped = address.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
    if (v4Mapped) {
      return v4Mapped[1];
    }

    return address;
  }
}
