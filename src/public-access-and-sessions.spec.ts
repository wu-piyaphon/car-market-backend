import { AuthService } from '@/auth/auth.service';
import { JwtStrategy } from '@/auth/jwt.strategy';
import { OptionalJwtAuthGuard } from '@/auth/optional-jwt-auth.guard';
import { CarBrandsService } from '@/car-brands/car-brands.service';
import { CarsService } from '@/cars/cars.service';
import { AwsS3Service } from '@/common/aws-s3.service';
import {
  assertPublicHttpsUrl,
  publicOnlyLookup,
} from '@/common/utils/url.utils';
import { UsersService } from '@/users/users.service';
import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

const car = {
  id: 'car-1',
  slug: 'honda-civic',
  brand: { id: 'HONDA' },
  type: { id: 'SEDAN' },
  category: null,
  images: [],
  model: 'Civic',
  transmission: 'AUTOMATIC',
  originalLicensePlate: 'กข 1234',
  currentLicensePlate: 'ขค 5678',
  isActive: true,
};

describe('car data for the public site', () => {
  const setup = () => {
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
    queryBuilder.getManyAndCount = jest.fn().mockResolvedValue([[car], 1]);
    const repository = {
      createQueryBuilder: jest.fn().mockReturnValue(queryBuilder),
      findOne: jest.fn().mockResolvedValue(car),
    };
    const service = new CarsService(
      repository as any,
      {} as CarBrandsService,
      {} as AwsS3Service,
    );
    const whereClauses = () =>
      queryBuilder.andWhere.mock.calls.map(([sql]) => sql).join('\n');
    return { service, queryBuilder, whereClauses };
  };
  const query = { page: 1, pageSize: 10 };

  it('lists only active cars, even when asked for inactive ones', async () => {
    const { service, queryBuilder } = setup();

    await service.findAllPaginated(
      { ...query, isActive: false },
      { audience: 'public' },
    );

    expect(queryBuilder.andWhere).toHaveBeenCalledWith(
      'car.is_active = :isActive',
      { isActive: true },
    );
  });

  it('leaves license plates out of the list', async () => {
    const { service } = setup();

    const { items } = await service.findAllPaginated(query, {
      audience: 'public',
    });

    expect(items[0]).not.toHaveProperty('originalLicensePlate');
    expect(items[0]).not.toHaveProperty('currentLicensePlate');
    expect(items[0]).toMatchObject({ id: 'car-1', model: 'Civic' });
  });

  it('does not search by license plate', async () => {
    const { service, whereClauses } = setup();

    await service.findAllPaginated(
      { ...query, keyword: '1234' },
      { audience: 'public' },
    );

    expect(whereClauses()).toContain('car.model ILIKE :keyword');
    expect(whereClauses()).not.toContain('license_plate');
  });

  it('treats a caller with no stated audience as public', async () => {
    const { service } = setup();

    const { items } = await service.findAllPaginated(query);

    expect(items[0]).not.toHaveProperty('currentLicensePlate');
  });

  it('gives the admin plates, plate search and inactive cars', async () => {
    const { service, queryBuilder, whereClauses } = setup();

    const { items } = await service.findAllPaginated(
      { ...query, keyword: '1234', isActive: false },
      { audience: 'admin' },
    );

    expect(items[0]).toMatchObject({ currentLicensePlate: 'ขค 5678' });
    expect(whereClauses()).toContain('current_license_plate');
    expect(queryBuilder.andWhere).toHaveBeenCalledWith(
      'car.is_active = :isActive',
      { isActive: false },
    );
  });

  it('leaves license plates out of the car page', async () => {
    const { service } = setup();

    const result = await service.findOneBySlug('honda-civic');

    expect(result).not.toHaveProperty('originalLicensePlate');
    expect(result).not.toHaveProperty('currentLicensePlate');
    expect(result).toMatchObject({ slug: 'honda-civic', model: 'Civic' });
  });
});

describe('OptionalJwtAuthGuard', () => {
  const contextWith = (headers: Record<string, string>) =>
    ({
      switchToHttp: () => ({
        getRequest: () => ({ headers }),
        getResponse: () => ({}),
      }),
    }) as unknown as ExecutionContext;

  it('lets a request without a token through as anonymous', () => {
    expect(new OptionalJwtAuthGuard().canActivate(contextWith({}))).toBe(true);
  });

  it('rejects a request that sends a bad token', async () => {
    // Constructing the strategy registers it with passport
    new JwtStrategy({ get: () => 'test-secret' } as any);
    const guard = new OptionalJwtAuthGuard();

    await expect(
      guard.canActivate(contextWith({ authorization: 'Bearer not-a-token' })),
    ).rejects.toThrow(UnauthorizedException);
  });
});

describe('refresh token revocation', () => {
  const setup = () => {
    const user = {
      id: 'user-1',
      email: 'admin@example.com',
      tokenVersion: 0,
    };
    const usersService = {
      findOne: jest.fn().mockResolvedValue(user),
      incrementTokenVersion: jest.fn(async () => {
        user.tokenVersion += 1;
      }),
    };
    const jwtService = new JwtService({ secret: 'test-secret' });
    const service = new AuthService(
      jwtService,
      usersService as unknown as UsersService,
    );
    return { service, jwtService, user };
  };

  it('refreshes with a token issued for the current session', async () => {
    const { service } = setup();
    const { refresh_token } = await (service as any).generateTokens({
      id: 'user-1',
      email: 'admin@example.com',
      tokenVersion: 0,
    });

    const tokens = await service.refreshToken({ refreshToken: refresh_token });

    expect(tokens.access_token).toEqual(expect.any(String));
  });

  it('rejects a refresh token after sign-out', async () => {
    const { service, user } = setup();
    const { refresh_token } = await (service as any).generateTokens(user);

    await service.signOut(user.id);

    await expect(
      service.refreshToken({ refreshToken: refresh_token }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('accepts a token issued before versions existed until the first sign-out', async () => {
    const { service, jwtService, user } = setup();
    const legacyToken = jwtService.sign(
      { id: user.id, email: user.email, type: 'refresh' },
      { expiresIn: '7d' },
    );

    await expect(
      service.refreshToken({ refreshToken: legacyToken }),
    ).resolves.toBeDefined();

    await service.signOut(user.id);

    await expect(
      service.refreshToken({ refreshToken: legacyToken }),
    ).rejects.toThrow(UnauthorizedException);
  });
});

describe('outgoing URL guard', () => {
  it.each([
    'https://[64:ff9b::7f00:1]/a.png',
    'https://[2002:7f00:1::]/a.png',
    'https://198.18.0.1/a.png',
    'https://192.0.2.1/a.png',
    'https://224.0.0.1/a.png',
    'https://240.0.0.1/a.png',
    'https://[ff02::1]/a.png',
  ])('rejects %s', async (url) => {
    await expect(assertPublicHttpsUrl(url)).rejects.toThrow(/public host/);
  });

  it('refuses to connect when a host name resolves to a private address', (done) => {
    publicOnlyLookup('localhost', {}, (error) => {
      expect(error?.message).toMatch(/private address/);
      done();
    });
  });
});

describe('CarBrandsService.create for a brand that was deleted before', () => {
  it('uploads the image once', async () => {
    const deleted = { id: 'HONDA', deletedAt: new Date(), image: 'old-url' };
    const restored = { id: 'HONDA', deletedAt: null, image: 'old-url' };
    const repository = {
      findOne: jest
        .fn()
        .mockResolvedValueOnce(deleted)
        .mockResolvedValueOnce(deleted)
        .mockResolvedValue(restored),
      restore: jest.fn().mockResolvedValue(undefined),
      merge: jest.fn((target, source) => Object.assign(target, source)),
      save: jest.fn((entity) => Promise.resolve(entity)),
    };
    const awsS3Service = {
      uploadFile: jest.fn().mockResolvedValue('new-url'),
      deleteFile: jest.fn().mockResolvedValue(undefined),
    };
    const service = new CarBrandsService(
      repository as any,
      awsS3Service as unknown as AwsS3Service,
    );

    const brand = await service.create(
      { id: 'HONDA', name: 'Honda' } as any,
      { originalname: 'honda.webp' } as Express.Multer.File,
    );

    expect(awsS3Service.uploadFile).toHaveBeenCalledTimes(1);
    expect(brand).toMatchObject({ id: 'HONDA', image: 'new-url' });
  });
});
