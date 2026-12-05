import { randomUUID } from 'crypto';
import slugify from 'slugify';

/**
 * Builds the object key for an upload. The original name is reduced to
 * URL-safe characters so the public URL and the stored key always agree.
 */
export function buildS3Key(dir: string, originalname: string): string {
  const dotIndex = originalname.lastIndexOf('.');
  const hasExtension = dotIndex >= 0;
  const baseName = hasExtension
    ? originalname.slice(0, dotIndex)
    : originalname;
  const extension = hasExtension ? originalname.slice(dotIndex + 1) : '';

  const safeName = slugify(baseName, { lower: true, strict: true }) || 'file';
  const safeExtension =
    extension.toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin';
  const unique = `${Date.now()}-${randomUUID().slice(0, 8)}`;

  return `${dir}/${safeName}-${unique}.${safeExtension}`;
}

export function trimTrailingSlashes(url: string): string {
  return url.replace(/\/+$/, '');
}

/**
 * Extracts the object key from a public image URL. Only the path is read, so
 * the same key comes back whichever host serves the object.
 * @param url The full public URL.
 * @returns The object key (the URL path without its leading slash).
 */
export function extractS3KeyFromUrl(url: string): string {
  const { pathname } = new URL(url);
  const encodedKey = pathname.startsWith('/') ? pathname.slice(1) : pathname;
  // URL percent-encodes the path; older objects were stored under the raw name
  try {
    return decodeURIComponent(encodedKey);
  } catch {
    return encodedKey;
  }
}
