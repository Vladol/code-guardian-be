import 'dotenv/config';
import { json } from 'express';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

const scanConcurrency = Number(process.env.SCAN_CONCURRENCY);
if (
  process.env.SCAN_CONCURRENCY !== undefined &&
  (Number.isNaN(scanConcurrency) || scanConcurrency < 1 || scanConcurrency > 4)
) {
  // eslint-disable-next-line no-console
  console.error('SCAN_CONCURRENCY must be an integer between 1 and 4');
  process.exit(1);
}

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.enableShutdownHooks();
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.use(json({ limit: '1kb' }));
  app.enableCors({
    origin: process.env.CORS_ORIGIN || '*',
    methods: ['GET', 'POST'],
  });

  await app.listen(process.env.PORT ?? 3000);
}

bootstrap();
