import { AuthModule } from '@/auth/auth.module';
import { CarBrandsModule } from '@/car-brands/car-brands.module';
import { CarCategoriesModule } from '@/car-categories/car-categories.module';
import { CarTypesModule } from '@/car-types/car-types.module';
import { CarsModule } from '@/cars/cars.module';
import { CommonModule } from '@/common/common.module';
import { EstimateRequestsModule } from '@/estimate-requests/estimate-requests.module';
import { SellingRequestsModule } from '@/selling-requests/selling-requests.module';
import { UsersModule } from '@/users/users.module';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppConfig } from './config';
import { DatabaseConfig } from './config/data-source';
import { ImportsModule } from './imports/imports.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      load: [AppConfig, DatabaseConfig],
    }),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) =>
        configService.get('database'),
      inject: [ConfigService],
    }),
    // Only routes that add ThrottlerGuard are limited; each sets its own limit
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 60 }]),
    UsersModule,
    AuthModule,
    CarsModule,
    CarBrandsModule,
    CarCategoriesModule,
    CarTypesModule,
    CarBrandsModule,
    SellingRequestsModule,
    EstimateRequestsModule,
    CommonModule,
    ImportsModule,
  ],
})
export class AppModule {}
