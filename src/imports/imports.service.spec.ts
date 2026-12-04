import { Test, TestingModule } from '@nestjs/testing';
import { CarBrandsService } from '@/car-brands/car-brands.service';
import { CarTypesService } from '@/car-types/car-types.service';
import { CarsService } from '@/cars/cars.service';
import { AwsS3Service } from '@/common/aws-s3.service';
import { ImportsService } from './imports.service';

describe('ImportsService', () => {
  it('should be defined', async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ImportsService,
        { provide: CarsService, useValue: {} },
        { provide: CarBrandsService, useValue: {} },
        { provide: CarTypesService, useValue: {} },
        { provide: AwsS3Service, useValue: {} },
      ],
    }).compile();

    expect(module.get(ImportsService)).toBeDefined();
  });
});
