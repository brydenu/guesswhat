import {
  DEFAULT_SQUARE_CROP,
  processSquareImage,
  type SquareCropParams,
} from './validation';

const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_SOURCE_FILE_BYTES = 15 * 1024 * 1024; // 15 MB pre-compression safety cap

export interface ProcessedCardImage {
  blob: Blob;
  ext: 'webp' | 'jpg';
  mimeType: 'image/webp' | 'image/jpeg';
  previewUrl: string;
}

export function deriveLabelFromFilename(filename: string): string {
  const withoutExt = filename.replace(/\.[^.]+$/, '');
  const cleaned = withoutExt
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return 'Untitled Card';

  // Capitalize first letter of each word, max 60 chars
  return cleaned
    .split(' ')
    .map((word) => (word ? word[0].toUpperCase() + word.slice(1) : ''))
    .join(' ')
    .slice(0, 60);
}

export function validateImageFile(file: File): string | null {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    return `${file.name}: only JPEG, PNG, and WebP images are supported.`;
  }
  if (file.size > MAX_SOURCE_FILE_BYTES) {
    return `${file.name}: file is larger than 15 MB.`;
  }
  return null;
}

export async function prepareCardImage(
  file: File,
  crop: SquareCropParams = DEFAULT_SQUARE_CROP
): Promise<ProcessedCardImage> {
  const validationError = validateImageFile(file);
  if (validationError) {
    throw new Error(validationError);
  }

  const processed = await processSquareImage(file, 512, 0.85, crop);
  const previewUrl = URL.createObjectURL(processed.blob);
  return {
    ...processed,
    previewUrl,
  };
}

export function parseTagsInput(raw: string): string[] {
  const seen = new Set<string>();
  const tags: string[] = [];

  for (const part of raw.split(',')) {
    const clean = part.trim().toLowerCase().slice(0, 24);
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      tags.push(clean);
    }
    if (tags.length >= 10) break;
  }

  return tags;
}
