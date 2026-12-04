import { registerAs } from '@nestjs/config';
import { TypeOrmModuleOptions } from '@nestjs/typeorm';
import { config } from 'dotenv';
import { register } from 'tsconfig-paths';
import { DataSource } from 'typeorm';
import * as path from 'path';
import { getDatabaseSslOptions } from './ssl';

// Register TypeScript path mappings (needed for @/ imports in entities)
try {
  register({
    baseUrl: path.join(__dirname, '..'),
    paths: {
      '@/*': ['./*'],
    },
  });
} catch (error) {
  // Path registration failed - this is expected in production
  // where tsconfig-paths cannot find the tsconfig.json file
  console.warn('Failed to register TypeScript path mappings:', error.message);
}

// Load environment variables (only if not in production)
if (process.env.NODE_ENV !== 'production') {
  const envFile = process.env.NODE_ENV
    ? `.env.${process.env.NODE_ENV}`
    : '.env.local';
  config({ path: envFile });
}

// Database configuration
const databaseConfig = {
  type: 'postgres' as const,
  url: process.env.DATABASE_URL,
  ssl: getDatabaseSslOptions(),
  entities: [path.join(__dirname, '..', '**', '*.entity{.ts,.js}')],
  migrations: [path.join(__dirname, '..', '..', 'migrations', '*{.ts,.js}')],
  migrationsTableName: 'migrations',
  synchronize: false,
};

// DataSource for TypeORM CLI
const AppDataSource = new DataSource(databaseConfig);

// NestJS configuration application
export const DatabaseConfig = registerAs(
  'database',
  (): TypeOrmModuleOptions => ({
    ...databaseConfig,
    migrationsRun: process.env.NODE_ENV === 'test',
  }),
);

export default AppDataSource;
