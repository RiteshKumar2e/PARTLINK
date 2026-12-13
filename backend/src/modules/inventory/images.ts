import fs from 'node:fs/promises';
import path from 'node:path';
import multer from 'multer';
import { env } from '../../config/env.js';
import { AppError } from '../../lib/errors.js';
import { newId } from '../../lib/ids.js';

export const uploadRoot = path.resolve(process.cwd(), env.UPLOAD_DIR);
const inventoryDir = path.join(uploadRoot, 'inventory');

export const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024, files: 1 },
});

export const spreadsheetUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
});

/** Identify by magic bytes — the client-supplied MIME type and extension are not trusted. */
function sniffImage(buf: Buffer): { mime: string; ext: string } | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { mime: 'image/png', ext: 'png' };
  }
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    return { mime: 'image/webp', ext: 'webp' };
  }
  return null;
}

/**
 * Validates an uploaded image and names it. The bytes are stored in the database by the caller
 * (inventory_images.data), so photos persist on hosts without a permanent disk such as Vercel.
 */
export function prepareImage(buf: Buffer): { fileName: string; mime: string; size: number } {
  const kind = sniffImage(buf);
  if (!kind) throw new AppError('UNSUPPORTED_MEDIA', 'Only JPEG, PNG or WebP images are accepted.');
  const fileName = `${newId()}.${kind.ext}`; // server-generated name: no path traversal possible
  return { fileName, mime: kind.mime, size: buf.length };
}

/** Images uploaded before they were kept in the database still live on disk. */
export const legacyImagePath = (fileName: string) =>
  /^[0-9a-f-]{36}\.(jpg|png|webp)$/.test(fileName) ? path.join(inventoryDir, fileName) : null;

export async function deleteImageFile(fileName: string): Promise<void> {
  if (!/^[0-9a-f-]{36}\.(jpg|png|webp)$/.test(fileName)) return;
  await fs.unlink(path.join(inventoryDir, fileName)).catch(() => undefined);
}
