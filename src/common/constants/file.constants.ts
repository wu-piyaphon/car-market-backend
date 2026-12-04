export const MAX_IMAGE_SIZE = 5242880; // 5MB

// Multer rejects larger files while reading them, before they are buffered
export const IMAGE_UPLOAD_LIMITS = { fileSize: MAX_IMAGE_SIZE };

export const MAX_ESTIMATE_REQUEST_IMAGES = 12;

export const MAX_CAR_IMAGES = 30;

export const MAX_PDF_SIZE = 10_000_000; // 10MB

export const DEFAULT_CAR_IMAGE =
  'https://car-market-storage-bucket.s3.ap-southeast-7.amazonaws.com/imports/default-car.webp';
