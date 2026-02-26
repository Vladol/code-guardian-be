import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';
import { ThrottlerModule } from '@nestjs/throttler';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { configValidationSchema } from './config/config.validation';
import { Scan } from './scan/entities/scan.entity';
import { ScanCheck } from './scan/entities/scan-check.entity';
import { Finding } from './scan/entities/finding.entity';
import { Vulnerability } from './scan/entities/vulnerability.entity';
import { ScanModule } from './scan/scan.module';
import { CommonModule } from './common/common.module';
import { HealthModule } from './health/health.module';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const optionalGraphqlImports: any[] = [];
if (process.env.GRAPHQL_ENABLED === 'true') {
  // Lazy load GraphQL to avoid heap overhead by default.
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { GraphQLModule } = require('@nestjs/graphql');
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { ApolloDriver } = require('@nestjs/apollo');

  optionalGraphqlImports.push(
    GraphQLModule.forRoot({
      driver: ApolloDriver,
      autoSchemaFile: true,
      playground: process.env.NODE_ENV !== 'production',
      path: '/graphql',
    }),
  );
}

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validationSchema: configValidationSchema,
    }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres',
        host: config.get<string>('DB_HOST', 'localhost'),
        port: config.get<number>('DB_PORT', 5432),
        username: config.get<string>('DB_USERNAME', 'oxguard'),
        password: config.get<string>('DB_PASSWORD', 'oxguard'),
        database: config.get<string>('DB_DATABASE', 'oxguard'),
        entities: [Scan, ScanCheck, Finding, Vulnerability],
        synchronize: true,
        extra: {
          max: 5,
          min: 1,
          idleTimeoutMillis: 30000,
          connectionTimeoutMillis: 5000,
        },
      }),
    }),
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        connection: {
          host: config.get<string>('REDIS_HOST', 'localhost'),
          port: config.get<number>('REDIS_PORT', 6379),
          maxRetriesPerRequest: null,
        },
      }),
    }),
    ThrottlerModule.forRoot([
      { name: 'short', ttl: 60000, limit: 5 },
      { name: 'long', ttl: 3600000, limit: 50 },
    ]),
    CommonModule,
    HealthModule,
    ScanModule,
    ...optionalGraphqlImports,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
