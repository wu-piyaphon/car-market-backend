import { AwsS3Service } from '@/common/aws-s3.service';
import { defaultCarImageUrl } from '@/common/constants/file.constants';
import { extractS3KeyFromUrl } from '@/common/utils/s3.utils';
import { S3Client } from '@aws-sdk/client-s3';
import { ConfigService } from '@nestjs/config';

jest.mock('@aws-sdk/client-s3', () => ({
  ...jest.requireActual('@aws-sdk/client-s3'),
  S3Client: jest.fn(),
}));

const send = jest.fn();

const S3_ENV = {
  AWS_REGION: 'ap-southeast-7',
  AWS_ACCESS_KEY_ID: 'key-id',
  AWS_SECRET_ACCESS_KEY: 'secret',
  AWS_S3_BUCKET: 'car-bucket',
};

const R2_ENV = {
  ...S3_ENV,
  AWS_REGION: 'auto',
  STORAGE_ENDPOINT: 'https://account.r2.example.com',
  STORAGE_PUBLIC_URL: 'https://img.goodcarmarket.com',
};

const serviceFor = (env: Record<string, string>) =>
  new AwsS3Service({
    get: (name: string) => env[name],
  } as unknown as ConfigService);

const file = {
  originalname: 'front.webp',
  buffer: Buffer.from('x'),
  mimetype: 'image/webp',
} as Express.Multer.File;

beforeEach(() => {
  send.mockReset().mockResolvedValue({});
  (S3Client as jest.Mock).mockReset().mockImplementation(() => ({ send }));
});

describe('AwsS3Service with the storage variables unset', () => {
  it('creates the client with the AWS config only', () => {
    serviceFor(S3_ENV);

    expect(S3Client).toHaveBeenCalledTimes(1);
    expect((S3Client as jest.Mock).mock.calls[0][0]).toStrictEqual({
      region: 'ap-southeast-7',
      credentials: { accessKeyId: 'key-id', secretAccessKey: 'secret' },
    });
  });

  it('treats empty storage variables as unset', () => {
    serviceFor({ ...S3_ENV, STORAGE_ENDPOINT: '', STORAGE_PUBLIC_URL: '' });

    expect((S3Client as jest.Mock).mock.calls[0][0]).not.toHaveProperty(
      'endpoint',
    );
  });

  it('returns the S3 URL of the uploaded object', async () => {
    const url = await serviceFor(S3_ENV).uploadFile(file, 'cars/HONDA');

    const { Bucket, Key } = send.mock.calls[0][0].input;
    expect(Bucket).toBe('car-bucket');
    expect(url).toBe(
      `https://car-bucket.s3.ap-southeast-7.amazonaws.com/${Key}`,
    );
  });
});

describe('AwsS3Service pointed at R2', () => {
  it('creates the client with the R2 endpoint', () => {
    serviceFor(R2_ENV);

    expect((S3Client as jest.Mock).mock.calls[0][0]).toStrictEqual({
      region: 'auto',
      endpoint: 'https://account.r2.example.com',
      credentials: { accessKeyId: 'key-id', secretAccessKey: 'secret' },
    });
  });

  it('returns the public image URL of the uploaded object', async () => {
    const url = await serviceFor(R2_ENV).uploadFile(file, 'cars/HONDA');

    const { Key } = send.mock.calls[0][0].input;
    expect(Key).toMatch(/^cars\/HONDA\/front-/);
    expect(url).toBe(`https://img.goodcarmarket.com/${Key}`);
  });

  it('ignores a trailing slash on the public URL', async () => {
    const url = await serviceFor({
      ...R2_ENV,
      STORAGE_PUBLIC_URL: 'https://img.goodcarmarket.com/',
    }).uploadFile(file, 'cars');

    expect(url).toMatch(/^https:\/\/img\.goodcarmarket\.com\/cars\/front-/);
  });

  it('refuses to start with an endpoint but no public URL', () => {
    expect(() =>
      serviceFor({ ...R2_ENV, STORAGE_PUBLIC_URL: undefined }),
    ).toThrow(/STORAGE_PUBLIC_URL/);
  });

  it('deletes objects stored under either host by the same key', async () => {
    await serviceFor(R2_ENV).deleteFile([
      'https://car-bucket.s3.ap-southeast-7.amazonaws.com/cars/HONDA/a.webp',
      'https://img.goodcarmarket.com/cars/HONDA/b.webp',
    ]);

    expect(send.mock.calls[0][0].input).toEqual({
      Bucket: 'car-bucket',
      Delete: {
        Objects: [{ Key: 'cars/HONDA/a.webp' }, { Key: 'cars/HONDA/b.webp' }],
      },
    });
  });
});

describe('extractS3KeyFromUrl', () => {
  it.each([
    'https://car-bucket.s3.ap-southeast-7.amazonaws.com/cars/HONDA/รูป-1.webp',
    'https://img.goodcarmarket.com/cars/HONDA/รูป-1.webp',
    'https://img.goodcarmarket.com/cars/HONDA/%E0%B8%A3%E0%B8%B9%E0%B8%9B-1.webp',
  ])('reads the key from %s', (url) => {
    expect(extractS3KeyFromUrl(url)).toBe('cars/HONDA/รูป-1.webp');
  });
});

describe('defaultCarImageUrl', () => {
  it('is the S3 URL when no public URL is configured', () => {
    expect(defaultCarImageUrl(undefined)).toBe(
      'https://car-market-storage-bucket.s3.ap-southeast-7.amazonaws.com/imports/default-car.webp',
    );
    expect(defaultCarImageUrl('')).toBe(defaultCarImageUrl(undefined));
  });

  it('follows the configured public URL', () => {
    expect(defaultCarImageUrl('https://img.goodcarmarket.com/')).toBe(
      'https://img.goodcarmarket.com/imports/default-car.webp',
    );
  });
});
