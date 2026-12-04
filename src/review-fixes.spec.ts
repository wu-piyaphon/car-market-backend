import { CarBrandsService } from '@/car-brands/car-brands.service';
import { CarsService } from '@/cars/cars.service';
import { CarListQueryDto } from '@/cars/dtos/car-list-query.dto';
import { UpdateCarDto } from '@/cars/dtos/update-car.dto';
import { AwsS3Service } from '@/common/aws-s3.service';
import { buildS3Key, extractS3KeyFromUrl } from '@/common/utils/s3.utils';
import { EstimateRequestListResponseDto } from '@/estimate-requests/dtos/estimate-request-list-response.dto';
import { EstimateRequestListQueryDto } from '@/estimate-requests/dtos/estimate-request-list-query.dto';
import { SellingRequestListQueryDto } from '@/selling-requests/dtos/selling-request-list-query.dto';
import { instanceToPlain, plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

describe('S3 keys', () => {
  it.each(['รูป รถ 1.JPG', '50% off?.png', '../../etc/passwd', '.webp'])(
    'builds a URL-safe key from %s',
    (originalname) => {
      const key = buildS3Key('cars/HONDA', originalname);

      expect(key).toMatch(/^cars\/HONDA\/[a-z0-9-]+\.[a-z0-9]+$/);
    },
  );

  it('gives two uploads of the same file different keys', () => {
    expect(buildS3Key('cars', 'a.webp')).not.toBe(buildS3Key('cars', 'a.webp'));
  });

  it('recovers the stored key of an object uploaded with a non-ASCII name', () => {
    const url = 'https://b.s3.r.amazonaws.com/cars/HONDA/รูป รถ-1.webp';

    expect(extractS3KeyFromUrl(url)).toBe('cars/HONDA/รูป รถ-1.webp');
  });

  it('keeps a key that is not valid percent-encoding', () => {
    const url = 'https://b.s3.r.amazonaws.com/cars/50%-1.webp';

    expect(extractS3KeyFromUrl(url)).toBe('cars/50%-1.webp');
  });
});

describe('EstimateRequestListResponseDto', () => {
  it('lists a request whose brand could not be loaded', () => {
    const dto = new EstimateRequestListResponseDto({
      id: 'req-1',
      brand: null,
      images: [],
    } as any);

    expect(dto.brand).toBe('');
  });
});

describe('list pagination', () => {
  const dtos = [
    CarListQueryDto,
    EstimateRequestListQueryDto,
    SellingRequestListQueryDto,
  ];
  const errorsFor = (dto: any, query: object) =>
    validate(plainToInstance(dto, query));

  it.each(dtos)('%p rejects page 0', async (dto) => {
    const errors = await errorsFor(dto, { page: '0', pageSize: '10' });

    expect(errors.map((error) => error.property)).toEqual(['page']);
  });

  it.each(dtos)('%p rejects an oversized page', async (dto) => {
    const errors = await errorsFor(dto, { page: '1', pageSize: '100000' });

    expect(errors.map((error) => error.property)).toEqual(['pageSize']);
  });

  it.each(dtos)('%p accepts the sitemap page size', async (dto) => {
    expect(await errorsFor(dto, { page: '1', pageSize: '1000' })).toEqual([]);
  });
});

describe('clearing optional car fields', () => {
  it('reads empty form fields as null', async () => {
    const dto = plainToInstance(UpdateCarDto, {
      categoryId: '',
      mileage: '',
      originalLicensePlate: '',
    });

    expect(await validate(dto)).toEqual([]);
    expect(instanceToPlain(dto)).toEqual({
      categoryId: null,
      mileage: null,
      originalLicensePlate: null,
    });
  });

  it('removes the category when the update clears it', async () => {
    const existing = {
      id: 'car-1',
      images: [],
      brand: { id: 'HONDA' },
      category: { id: 'NEW' },
    };
    const repository = {
      findOne: jest.fn().mockResolvedValue(existing),
      merge: jest.fn((target, source) => Object.assign(target, source)),
      save: jest.fn((entity) => Promise.resolve(entity)),
    };
    const service = new CarsService(
      repository as any,
      {} as CarBrandsService,
      { uploadFile: jest.fn() } as unknown as AwsS3Service,
    );

    const saved = await service.update(
      'car-1',
      { categoryId: null },
      [],
      'user-1',
    );

    expect(saved.category).toBeNull();
  });

  it('keeps the category when the update does not mention it', async () => {
    const existing = {
      id: 'car-1',
      images: [],
      brand: { id: 'HONDA' },
      category: { id: 'NEW' },
    };
    const repository = {
      findOne: jest.fn().mockResolvedValue(existing),
      merge: jest.fn((target, source) => Object.assign(target, source)),
      save: jest.fn((entity) => Promise.resolve(entity)),
    };
    const service = new CarsService(
      repository as any,
      {} as CarBrandsService,
      { uploadFile: jest.fn() } as unknown as AwsS3Service,
    );

    const saved = await service.update('car-1', { model: 'X' }, [], 'user-1');

    expect(saved.category).toEqual({ id: 'NEW' });
  });
});

describe('CarBrandsService.createWithImageUrl', () => {
  it('saves a restored brand without its old deletion date', async () => {
    const deleted = {
      id: 'HONDA',
      name: 'Old',
      image: '',
      deletedAt: new Date(),
    };
    const restored = { id: 'HONDA', name: 'Old', image: '', deletedAt: null };
    const repository = {
      findOne: jest
        .fn()
        .mockResolvedValueOnce(deleted)
        .mockResolvedValueOnce(deleted)
        .mockResolvedValue(restored),
      restore: jest.fn().mockResolvedValue(undefined),
      save: jest.fn((entity) => Promise.resolve(entity)),
    };
    const service = new CarBrandsService(repository as any, {} as AwsS3Service);

    const saved = await service.createWithImageUrl('HONDA', 'Honda', 'url');

    expect(saved).toMatchObject({
      name: 'Honda',
      image: 'url',
      deletedAt: null,
    });
  });
});
