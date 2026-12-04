import { CarBrandsService } from '@/car-brands/car-brands.service';
import { AwsS3Service } from '@/common/aws-s3.service';
import { PublicImageFileValidationPipe } from '@/common/pipes/file-validation.presets';
import { AuthService } from '@/auth/auth.service';
import {
  assertPublicHttpsUrl,
  readBodyWithLimit,
} from '@/common/utils/url.utils';
import { getDatabaseSslOptions, RDS_CA_PATH } from '@/config/ssl';
import { EstimateRequestsService } from '@/estimate-requests/estimate-requests.service';
import { ImportBrandsDto } from '@/imports/dtos/import-brands.dto';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

describe('public estimate request upload', () => {
  it('rejects SVG files', () => {
    const svg = { mimetype: 'image/svg+xml', size: 10 } as Express.Multer.File;

    expect(() => PublicImageFileValidationPipe.transform([svg])).toThrow(
      /not supported/,
    );
  });

  it('uploads nothing when the brand does not exist', async () => {
    const awsS3Service = { uploadFile: jest.fn() };
    const carBrandsService = {
      findOne: jest.fn().mockRejectedValue(new NotFoundException()),
    };
    const service = new EstimateRequestsService(
      {} as any,
      carBrandsService as unknown as CarBrandsService,
      awsS3Service as unknown as AwsS3Service,
    );

    await expect(
      service.create({ brand: 'NOPE' } as any, [{} as Express.Multer.File]),
    ).rejects.toThrow(NotFoundException);

    expect(awsS3Service.uploadFile).not.toHaveBeenCalled();
  });
});

describe('getDatabaseSslOptions', () => {
  it('verifies the server certificate against the bundled CA', () => {
    const options = getDatabaseSslOptions({ SSL: 'true' }, RDS_CA_PATH);

    expect(options).toMatchObject({ rejectUnauthorized: true });
    expect(options && options.ca).toContain('BEGIN CERTIFICATE');
  });

  it('fails loudly when the CA bundle is missing', () => {
    expect(() =>
      getDatabaseSslOptions({ SSL: 'true' }, '/no/such/bundle.pem'),
    ).toThrow(/CA bundle is missing/);
  });

  it.each(['sslmode=require', 'sslmode=no-verify', 'ssl=true'])(
    'refuses a DATABASE_URL that overrides TLS with %s',
    (param) => {
      const env = {
        SSL: 'true',
        DATABASE_URL: `postgresql://u:p@db.example.com:5432/x?${param}`,
      };

      expect(() => getDatabaseSslOptions(env, RDS_CA_PATH)).toThrow(
        /DATABASE_URL sets/,
      );
    },
  );

  it('disables TLS when SSL is not enabled', () => {
    expect(getDatabaseSslOptions({})).toBe(false);
  });
});

describe('ImportBrandsDto', () => {
  const errorsFor = (body: unknown) =>
    validate(plainToInstance(ImportBrandsDto, body));

  it('validates each brand', async () => {
    const errors = await errorsFor({
      brands: [{ id: 'honda', name: '', imageUrl: 'not-a-url' }],
    });

    expect(errors).toHaveLength(1);
    expect(errors[0].property).toBe('brands');
  });

  it('accepts a well-formed brand list', async () => {
    const errors = await errorsFor({
      brands: [
        { id: 'HONDA', name: 'Honda', imageUrl: 'https://example.com/h.png' },
      ],
    });

    expect(errors).toHaveLength(0);
  });

  it('rejects an empty list', async () => {
    expect(await errorsFor({ brands: [] })).toHaveLength(1);
  });
});

describe('assertPublicHttpsUrl', () => {
  it.each([
    'http://example.com/a.png',
    'https://127.0.0.1/a.png',
    'https://169.254.169.254/latest/meta-data',
    'https://10.0.0.5/a.png',
    'https://[::1]/a.png',
    'https://[::ffff:127.0.0.1]/a.png',
    'https://localhost/a.png',
    'file:///etc/passwd',
  ])('rejects %s', async (url) => {
    await expect(assertPublicHttpsUrl(url)).rejects.toThrow();
  });

  it('accepts a public https address', async () => {
    await expect(
      assertPublicHttpsUrl('https://93.184.216.34/a.png'),
    ).resolves.toBeUndefined();
  });
});

describe('readBodyWithLimit', () => {
  it('returns a body within the limit', async () => {
    const body = await readBodyWithLimit(new Response('12345'), 5);

    expect(body.toString()).toBe('12345');
  });

  it('rejects a body that declares a larger size', async () => {
    const response = new Response('123456', {
      headers: { 'content-length': '6' },
    });

    await expect(readBodyWithLimit(response, 5)).rejects.toThrow(/larger/);
  });

  it('stops reading a stream that passes the limit', async () => {
    let chunksSent = 0;
    const stream = new ReadableStream({
      pull(controller) {
        chunksSent++;
        controller.enqueue(new Uint8Array(4));
      },
    });

    await expect(readBodyWithLimit(new Response(stream), 10)).rejects.toThrow(
      /larger/,
    );
    expect(chunksSent).toBeLessThan(10);
  });
});

describe('AuthService.signUp', () => {
  it('reports an existing user when the insert hits the unique constraint', async () => {
    const usersService = {
      findOne: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockRejectedValue({ code: '23505' }),
    };
    const service = new AuthService({} as any, usersService as any);

    await expect(
      service.signUp({
        email: 'a@example.com',
        password: 'pw',
        firstName: 'A',
        lastName: 'B',
      }),
    ).rejects.toThrow(new BadRequestException('User already exists'));
  });
});
