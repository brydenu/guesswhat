export const USERNAME_REGEX = /^[a-z0-9_]{3,20}$/;

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase().replace(/^@+/, '');
}

export function validateUsername(raw: string): string | null {
  const normalized = normalizeUsername(raw);
  if (normalized.length < 3) {
    return 'Username must be at least 3 characters.';
  }
  if (normalized.length > 20) {
    return 'Username must be 20 characters or fewer.';
  }
  if (!USERNAME_REGEX.test(normalized)) {
    return 'Use only lowercase letters, numbers, and underscores.';
  }
  return null;
}

/**
 * Center-crops an image file to a square and compresses it to WebP (with JPEG fallback).
 */
export async function processSquareImage(
  file: File,
  size = 512,
  quality = 0.86
): Promise<{ blob: Blob; ext: 'webp' | 'jpg'; mimeType: 'image/webp' | 'image/jpeg' }> {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const sx = Math.floor((bitmap.width - side) / 2);
  const sy = Math.floor((bitmap.height - side) / 2);

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap.close();
    throw new Error('Could not initialize image canvas.');
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, size, size);
  bitmap.close();

  const tryEncode = (mimeType: 'image/webp' | 'image/jpeg') =>
    new Promise<Blob | null>((resolve) => {
      canvas.toBlob((blob) => resolve(blob), mimeType, quality);
    });

  const webp = await tryEncode('image/webp');
  if (webp && webp.type === 'image/webp') {
    return { blob: webp, ext: 'webp', mimeType: 'image/webp' };
  }

  const jpeg = await tryEncode('image/jpeg');
  if (!jpeg) {
    throw new Error('Failed to encode image.');
  }
  return { blob: jpeg, ext: 'jpg', mimeType: 'image/jpeg' };
}
