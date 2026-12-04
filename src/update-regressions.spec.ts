import { CarBrandsService } from '@/car-brands/car-brands.service';
import { CarsService } from '@/cars/cars.service';
import { UpdateCarDto } from '@/cars/dtos/update-car.dto';
import { AwsS3Service } from '@/common/aws-s3.service';
import { RequestContactStatus } from '@/common/enums/request.enum';
import { EstimateRequestsService } from '@/estimate-requests/estimate-requests.service';
import { instanceToPlain, plainToInstance } from 'class-transformer';

const file = { originalname: 'a.webp' } as Express.Multer.File;

describe('EstimateRequestsService.update', () => {
  const setup = () => {
    const existing = { id: 'req-1', brand: { id: 'HONDA' }, note: '' };
    const repository = {
      findOne: jest.fn().mockResolvedValue(existing),
      merge: jest.fn((target, source) => Object.assign(target, source)),
      save: jest.fn((entity) => Promise.resolve(entity)),
    };
    const carBrandsService = {
      findOne: jest.fn().mockResolvedValue({ id: 'TOYOTA' }),
    };
    const service = new EstimateRequestsService(
      repository as any,
      carBrandsService as unknown as CarBrandsService,
      {} as AwsS3Service,
    );
    return { service, carBrandsService };
  };

  it('keeps the brand when the payload has no brand', async () => {
    const { service, carBrandsService } = setup();

    const saved = await service.update(
      'req-1',
      { note: 'called', status: RequestContactStatus.CONTACTED } as any,
      'user-1',
    );

    expect(carBrandsService.findOne).not.toHaveBeenCalled();
    expect(saved.brand).toEqual({ id: 'HONDA' });
  });

  it('changes the brand when the payload names one', async () => {
    const { service } = setup();

    const saved = await service.update(
      'req-1',
      { brand: 'TOYOTA', status: RequestContactStatus.CONTACTED } as any,
      'user-1',
    );

    expect(saved.brand).toEqual({ id: 'TOYOTA' });
  });
});

describe('UpdateCarDto', () => {
  it('does not set isActive when the payload omits it', () => {
    const dto = plainToInstance(UpdateCarDto, { model: 'Civic' });

    expect(instanceToPlain(dto)).toEqual({ model: 'Civic' });
  });
});

describe('CarsService', () => {
  const setup = () => {
    const calls: string[] = [];
    const existing = {
      id: 'car-1',
      images: ['https://b.s3.r.amazonaws.com/cars/HONDA/old.webp'],
      brand: { id: 'HONDA' },
    };
    const queryBuilder: any = {};
    for (const method of [
      'withDeleted',
      'leftJoinAndSelect',
      'skip',
      'take',
      'andWhere',
    ]) {
      queryBuilder[method] = jest.fn().mockReturnValue(queryBuilder);
    }
    queryBuilder.getManyAndCount = jest.fn().mockResolvedValue([[], 0]);
    const repository = {
      findOne: jest.fn().mockResolvedValue(existing),
      merge: jest.fn((target, source) => Object.assign(target, source)),
      save: jest.fn((entity) => {
        calls.push('save');
        return Promise.resolve(entity);
      }),
      createQueryBuilder: jest.fn().mockReturnValue(queryBuilder),
    };
    const awsS3Service = {
      uploadFile: jest.fn((_file, dir) => {
        calls.push('upload');
        return Promise.resolve(`https://b.s3.r.amazonaws.com/${dir}/new.webp`);
      }),
      deleteFile: jest.fn(() => {
        calls.push('delete');
        return Promise.resolve();
      }),
    };
    const service = new CarsService(
      repository as any,
      {} as CarBrandsService,
      awsS3Service as unknown as AwsS3Service,
    );
    return { service, awsS3Service, repository, queryBuilder, calls };
  };

  it('deletes old images only after the new ones are uploaded and saved', async () => {
    const { service, calls } = setup();

    await service.update('car-1', { model: 'Civic' }, [file], 'user-1');

    expect(calls).toEqual(['upload', 'save', 'delete']);
  });

  it('keeps the old images when an upload fails', async () => {
    const { service, awsS3Service, repository } = setup();
    awsS3Service.uploadFile.mockRejectedValue(new Error('S3 down'));

    await expect(
      service.update('car-1', { model: 'Civic' }, [file], 'user-1'),
    ).rejects.toThrow('S3 down');

    expect(awsS3Service.deleteFile).not.toHaveBeenCalled();
    expect(repository.save).not.toHaveBeenCalled();
  });

  it('uploads to the existing brand folder when the payload has no brandId', async () => {
    const { service, awsS3Service } = setup();

    await service.update('car-1', { model: 'Civic' }, [file], 'user-1');

    expect(awsS3Service.uploadFile).toHaveBeenCalledWith(file, 'cars/HONDA');
  });

  it('filters the list by isActive=false', async () => {
    const { service, queryBuilder } = setup();

    await service.findAllPaginated(
      { page: 1, pageSize: 10, isActive: false },
      { audience: 'admin' },
    );

    expect(queryBuilder.andWhere).toHaveBeenCalledWith(
      'car.is_active = :isActive',
      { isActive: false },
    );
  });
});
