import * as Joi from 'joi';

export const configValidationSchema = Joi.object({
  NODE_ENV: Joi.string()
    .valid('development', 'test', 'production')
    .default('development'),
  PORT: Joi.number().port().default(3000),
  DB_HOST: Joi.string().default('localhost'),
  DB_PORT: Joi.number().port().default(5432),
  DB_USERNAME: Joi.when('NODE_ENV', {
    is: 'production',
    then: Joi.string().required(),
    otherwise: Joi.string().default('oxguard'),
  }),
  DB_PASSWORD: Joi.when('NODE_ENV', {
    is: 'production',
    then: Joi.string().required(),
    otherwise: Joi.string().default('oxguard'),
  }),
  DB_DATABASE: Joi.when('NODE_ENV', {
    is: 'production',
    then: Joi.string().required(),
    otherwise: Joi.string().default('oxguard'),
  }),
  REDIS_HOST: Joi.string().default('localhost'),
  REDIS_PORT: Joi.number().port().default(6379),
  SCAN_CONCURRENCY: Joi.number().integer().min(1).max(4).default(1),
  SCAN_QUEUE_MAX_SIZE: Joi.number().integer().min(1).default(100),
  GRAPHQL_ENABLED: Joi.boolean().truthy('true').falsy('false').default(false),
  TRIVY_MODE: Joi.string().valid('docker', 'local').default('docker'),
  TRIVY_IMAGE: Joi.string().default('aquasec/trivy:latest'),
  GIT_CLONE_TIMEOUT_MS: Joi.number().integer().min(1).default(120000),
  TRIVY_SCAN_TIMEOUT_MS: Joi.number().integer().min(1).default(300000),
  CORS_ORIGIN: Joi.string().default('*'),
  TEMP_DIR: Joi.string().default('/tmp/oxguard-scans'),
});
