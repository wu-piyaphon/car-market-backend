import { CarBrandsService } from '@/car-brands/car-brands.service';
import { AwsS3Service } from '@/common/aws-s3.service';
import { PublicImageFileValidationPipe } from '@/common/pipes/file-validation.presets';
import { assertPublicHttpsUrl } from '@/common/utils/url.utils';
import { getDatabaseSslOptions, RDS_CA_PATH } from '@/config/ssl';
import { EstimateRequestsService } from '@/estimate-requests/estimate-requests.service';
import { ImportBrandsDto } from '@/imports/dtos/import-brands.dto';
import { NotFoundException } from '@nestjs/common';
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
