import {
  buildS3Key,
  extractS3KeyFromUrl,
  trimTrailingSlashes,
} from '@/common/utils/s3.utils';
import {
  DeleteObjectsCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class AwsS3Service {
  private s3: S3Client;
  private bucket: string;
  private publicBaseUrl: string;

  constructor(private readonly configService: ConfigService) {
    const region = this.configService.get('AWS_REGION');
    // Set only for S3-compatible storage that is not AWS, such as Cloudflare R2
    const endpoint = this.configService.get('STORAGE_ENDPOINT');
    const publicUrl = this.configService.get('STORAGE_PUBLIC_URL');
    this.bucket = this.configService.get('AWS_S3_BUCKET');

    if (endpoint && !publicUrl) {
      throw new Error(
        'STORAGE_PUBLIC_URL is required when STORAGE_ENDPOINT is set',
      );
    }

    this.s3 = new S3Client({
      region,
      ...(endpoint ? { endpoint } : {}),
      credentials: {
        accessKeyId: this.configService.get('AWS_ACCESS_KEY_ID'),
        secretAccessKey: this.configService.get('AWS_SECRET_ACCESS_KEY'),
      },
    });
    this.publicBaseUrl = publicUrl
      ? trimTrailingSlashes(publicUrl)
      : `https://${this.bucket}.s3.${region}.amazonaws.com`;
  }

  async uploadFile(file: Express.Multer.File, dir: string): Promise<string> {
    const key = buildS3Key(dir, file.originalname);

    await this.s3.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: file.buffer,
        ContentType: file.mimetype,
        CacheControl: 'no-cache',
      }),
    );

    return `${this.publicBaseUrl}/${key}`;
  }

  async deleteFile(urls: string[] | string) {
    const urlsArray = Array.isArray(urls) ? urls : [urls];

    const keys = urlsArray.map((url) => ({ Key: extractS3KeyFromUrl(url) }));
    await this.s3.send(
      new DeleteObjectsCommand({
        Bucket: this.bucket,
        Delete: { Objects: keys },
      }),
    );
  }
}
