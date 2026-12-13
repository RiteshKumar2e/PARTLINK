/** Largest side of an uploaded photo. Plenty to read a part number, small enough to load fast. */
const MAX_SIDE = 1600;
/** Phone cameras produce 3–12 MB photos; they are shrunk in the browser before upload. */
export const MAX_SOURCE_BYTES = 25 * 1024 * 1024;
/** What the server accepts per image (Vercel also caps request bodies at 4.5 MB). */
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp'];

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/**
 * Resizes a photo to at most `maxSide` (default 1600) px on its longest side and re-encodes it (WebP, or JPEG where WebP
 * encoding is unavailable). The original is kept when it is already small and smaller than the result.
 */
export async function preparePhoto(file: File, maxSide = MAX_SIDE): Promise<File> {
  if (!ACCEPTED.includes(file.type)) throw new Error('Use a JPEG, PNG or WebP photo.');
  if (file.size > MAX_SOURCE_BYTES) throw new Error('This photo is larger than 25 MB.');

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('This image could not be read. Try another photo.');
  }
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return file;
  ctx.fillStyle = '#ffffff'; // transparent PNG areas become white rather than black in JPEG
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  let blob = await canvasToBlob(canvas, 'image/webp', 0.82);
  if (!blob || blob.type !== 'image/webp') blob = await canvasToBlob(canvas, 'image/jpeg', 0.85);
  if (!blob) return file;
  if (scale === 1 && file.size <= blob.size && file.size <= MAX_UPLOAD_BYTES) return file;
  if (blob.size > MAX_UPLOAD_BYTES) throw new Error('This photo is still too large after resizing.');
  const ext = blob.type === 'image/webp' ? 'webp' : 'jpg';
  return new File([blob], `${file.name.replace(/\.[^.]+$/, '') || 'photo'}.${ext}`, { type: blob.type });
}
