import { CheckRegistryService } from './check-registry.service';
import { CheckProvider } from '../interfaces/check-provider.interface';

describe('CheckRegistryService', () => {
  const makeProvider = (name: string): CheckProvider => ({
    name,
    displayName: `${name} provider`,
    timeoutMs: 60000,
    execute: jest.fn(),
  });

  it('registers providers and retrieves them', () => {
    const trivy = makeProvider('trivy');
    const gitleaks = makeProvider('gitleaks');

    const registry = new CheckRegistryService([trivy, gitleaks]);

    expect(registry.getProviders()).toHaveLength(2);
    expect(registry.getProvider('trivy')).toBe(trivy);
    expect(registry.getProvider('gitleaks')).toBe(gitleaks);
    expect(registry.getProviderNames()).toEqual(['trivy', 'gitleaks']);
  });

  it('throws on duplicate provider names', () => {
    const p1 = makeProvider('trivy');
    const p2 = makeProvider('trivy');

    expect(() => new CheckRegistryService([p1, p2])).toThrow(
      'Duplicate check provider name: trivy',
    );
  });

  it('handles empty providers list', () => {
    const registry = new CheckRegistryService([]);

    expect(registry.getProviders()).toHaveLength(0);
    expect(registry.getProvider('trivy')).toBeUndefined();
  });

  it('handles undefined providers (optional injection)', () => {
    const registry = new CheckRegistryService(undefined);

    expect(registry.getProviders()).toHaveLength(0);
  });
});
