import { trimTrailingSlashes } from '@/common/utils/s3.utils';

export const MAX_IMAGE_SIZE = 5242880; // 5MB

// Multer rejects larger files while reading them, before they are buffered
export const IMAGE_UPLOAD_LIMITS = { fileSize: MAX_IMAGE_SIZE };

export const MAX_ESTIMATE_REQUEST_IMAGES = 12;

export const MAX_CAR_IMAGES = 30;

export const MAX_PDF_SIZE = 10_000_000; // 10MB

const S3_DEFAULT_CAR_IMAGE_BASE =
  'https://car-market-storage-bucket.s3.ap-southeast-7.amazonaws.com';

/**
 * @param publicBaseUrl The STORAGE_PUBLIC_URL setting; the S3 bucket URL is
 * used when it is empty.
 */
export function defaultCarImageUrl(publicBaseUrl: string | undefined): string {
  const base = trimTrailingSlashes(publicBaseUrl || S3_DEFAULT_CAR_IMAGE_BASE);

  return `${base}/imports/default-car.webp`;
}
