import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import {
  CHECK_PROVIDERS,
  CheckProvider,
} from '../interfaces/check-provider.interface';

@Injectable()
export class CheckRegistryService {
  private readonly logger = new Logger(CheckRegistryService.name);
  private readonly providerMap = new Map<string, CheckProvider>();

  constructor(
    @Optional()
    @Inject(CHECK_PROVIDERS)
    providers: CheckProvider[] = [],
  ) {
    for (const provider of providers) {
      if (this.providerMap.has(provider.name)) {
        throw new Error(`Duplicate check provider name: ${provider.name}`);
      }
      this.providerMap.set(provider.name, provider);
      this.logger.log(
        `Registered check provider: ${provider.name} (${provider.displayName})`,
      );
    }
  }

  getProviders(): CheckProvider[] {
    return [...this.providerMap.values()];
  }

  getProvider(name: string): CheckProvider | undefined {
    return this.providerMap.get(name);
  }

  getProviderNames(): string[] {
    return [...this.providerMap.keys()];
  }
}
