import { mkdtemp, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { TrivyCheckProvider } from './trivy-check.provider';

describe('TrivyCheckProvider', () => {
  const config = {
    get: jest.fn((key: string, fallback: unknown) => fallback),
  };

  const scanEngine = {
    runCommand: jest.fn(),
    withRetry: jest.fn(async (op) => op()),
  };

  const tracker = {
    trackContainer: jest.fn(),
    untrackContainer: jest.fn(),
  };

  const provider = new TrivyCheckProvider(
    config as any,
    scanEngine as any,
    tracker as any,
  );

  it('has correct name and displayName', () => {
    expect(provider.name).toBe('trivy');
    expect(provider.displayName).toBe('Trivy Vulnerability Scanner');
    expect(provider.timeoutMs).toBe(300000);
  });

  it('parses only critical vulnerabilities and maps to ParsedFinding', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'oxguard-test-'));
    const resultFile = join(dir, 'results.json');
    const workDir = dir;

    await writeFile(
      resultFile,
      JSON.stringify({
        Results: [
          {
            Target: 'package-lock.json',
            Vulnerabilities: [
              {
                VulnerabilityID: 'CVE-1',
                PkgName: 'lodash',
                InstalledVersion: '4.17.20',
                FixedVersion: '4.17.21',
                Severity: 'CRITICAL',
                Title: 'Prototype Pollution',
                Description: 'A vulnerability',
              },
              {
                VulnerabilityID: 'CVE-2',
                PkgName: 'express',
                InstalledVersion: '4.0.0',
                Severity: 'HIGH',
              },
            ],
          },
        ],
      }),
    );

    const testProvider = new TrivyCheckProvider(
      config as any,
      scanEngine as any,
      tracker as any,
    );

    // Mock withRetry to not call runTrivy but file is already at workDir/results.json
    scanEngine.withRetry.mockImplementation(async () => {});

    const result = await testProvider.execute('/fake/repo', workDir);

    expect(result.findings).toHaveLength(1);
    expect(result.findings[0]).toEqual({
      findingId: 'CVE-1',
      findingType: 'vulnerability',
      severity: 'CRITICAL',
      title: 'Prototype Pollution',
      description: 'A vulnerability',
      target: 'package-lock.json',
      metadata: {
        pkgName: 'lodash',
        installedVersion: '4.17.20',
        fixedVersion: '4.17.21',
      },
    });
  });
});
