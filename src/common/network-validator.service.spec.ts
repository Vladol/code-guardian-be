import { NetworkValidatorService } from './network-validator.service';

describe('NetworkValidatorService', () => {
  const service = new NetworkValidatorService();

  describe('isPrivateIp', () => {
    const privateCases = [
      ['127.0.0.1', 'loopback'],
      ['127.0.0.2', 'loopback range'],
      ['10.0.0.1', 'class A'],
      ['10.255.255.255', 'class A end'],
      ['172.16.0.1', 'class B start'],
      ['172.31.255.255', 'class B end'],
      ['192.168.0.1', 'class C'],
      ['192.168.255.255', 'class C end'],
      ['0.0.0.0', 'current network'],
      ['0.1.2.3', 'current network range'],
      ['169.254.1.1', 'link-local'],
      ['224.0.0.1', 'multicast'],
      ['240.0.0.1', 'reserved'],
      ['255.255.255.255', 'broadcast'],
      ['100.64.0.1', 'shared address space'],
      ['::1', 'IPv6 loopback'],
      ['fc00::1', 'IPv6 ULA fc'],
      ['fd00::1', 'IPv6 ULA fd'],
      ['fe80::1', 'IPv6 link-local'],
    ];

    for (const [ip, desc] of privateCases) {
      it(`blocks ${ip} (${desc})`, () => {
        expect(service.isPrivateIp(ip)).toBe(true);
      });
    }

    it('blocks IPv4-mapped IPv6 (::ffff:127.0.0.1)', () => {
      expect(service.isPrivateIp('::ffff:127.0.0.1')).toBe(true);
    });

    it('blocks IPv4-mapped IPv6 (::ffff:10.0.0.1)', () => {
      expect(service.isPrivateIp('::ffff:10.0.0.1')).toBe(true);
    });

    it('blocks IPv4-mapped IPv6 (::ffff:192.168.1.1)', () => {
      expect(service.isPrivateIp('::ffff:192.168.1.1')).toBe(true);
    });

    const publicCases = [
      ['8.8.8.8', 'Google DNS'],
      ['1.1.1.1', 'Cloudflare DNS'],
      ['140.82.121.3', 'GitHub'],
      ['203.0.113.1', 'documentation range (public)'],
    ];

    for (const [ip, desc] of publicCases) {
      it(`allows ${ip} (${desc})`, () => {
        expect(service.isPrivateIp(ip)).toBe(false);
      });
    }
  });
});
