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

export interface SquareCropParams {
  /** Zoom factor from 1 (fit shortest side) to 2.5 */
  zoom: number;
  /** Horizontal pan normalized to [-1, 1] where 0 is centered */
  offsetX: number;
  /** Vertical pan normalized to [-1, 1] where 0 is centered */
  offsetY: number;
}

export const DEFAULT_SQUARE_CROP: SquareCropParams = {
  zoom: 1,
  offsetX: 0,
  offsetY: 0,
};

/**
 * Computes the exact source square crop rectangle for a given image size and crop parameters.
 * Shared by ImageCropModal and processSquareImage so the preview matches the saved card 1:1.
 */
export function computeSquareCropRect(
  imgWidth: number,
  imgHeight: number,
  crop: SquareCropParams = DEFAULT_SQUARE_CROP
): { sx: number; sy: number; side: number; maxPanX: number; maxPanY: number } {
  const zoom = Math.min(2.5, Math.max(1, crop.zoom || 1));
  const offsetX = Math.min(1, Math.max(-1, crop.offsetX || 0));
  const offsetY = Math.min(1, Math.max(-1, crop.offsetY || 0));

  const baseSide = Math.min(imgWidth, imgHeight);
  const side = baseSide / zoom;
  const maxPanX = Math.max(0, (imgWidth - side) / 2);
  const maxPanY = Math.max(0, (imgHeight - side) / 2);

  const sx = (imgWidth - side) / 2 + offsetX * maxPanX;
  const sy = (imgHeight - side) / 2 + offsetY * maxPanY;

  return { sx, sy, side, maxPanX, maxPanY };
}

/**
 * Crops an image file to a square (using optional pan/zoom crop params) and compresses it to WebP (with JPEG fallback).
 */
export async function processSquareImage(
  file: File,
  size = 512,
  quality = 0.86,
  crop: SquareCropParams = DEFAULT_SQUARE_CROP
): Promise<{ blob: Blob; ext: 'webp' | 'jpg'; mimeType: 'image/webp' | 'image/jpeg' }> {
  const bitmap = await createImageBitmap(file);
  const { sx, sy, side } = computeSquareCropRect(bitmap.width, bitmap.height, crop);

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
