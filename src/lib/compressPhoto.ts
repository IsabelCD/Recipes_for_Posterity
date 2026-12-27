// The one way a user's photo becomes something the app may upload: two WebP
// files re-encoded from its pixels, so EXIF, GPS and every other piece of
// the original's metadata is left behind. The original is never returned,
// whatever goes wrong. Nothing is uploaded here.
import { inspectPhoto, type PhotoProblem } from './photoFormat';
import { getWebpEncoder, type WebpEncoder } from './webpEncoder';

interface VariantSettings {
  maxEdge: number;
  maxBytes: number;
  qualities: readonly number[];
  scales: readonly number[];
}

// Every setting lives here. Each variant tries its qualities in order, then
// shrinks to the next scale and tries them again, stopping at the first
// result within `maxBytes` — nine attempts at most.
//
// The input limits are provisional until tested on real phones. Decoding
// takes 4 bytes per pixel whatever the file size, so a photo at the pixel
// limit needs about 200 MB before any other overhead.
export const PHOTO_SETTINGS = {
  input: { maxBytes: 30 * 1024 * 1024, maxPixels: 50_000_000, maxEdge: 16_384 },
  full: { maxEdge: 1600, maxBytes: 1024 * 1024, qualities: [0.8, 0.7, 0.6], scales: [1, 0.85, 0.7225] },
  thumb: { maxEdge: 480, maxBytes: 100 * 1024, qualities: [0.75, 0.65, 0.55], scales: [1, 0.85, 0.7225] },
} as const;

export interface PhotoVariant {
  blob: Blob;
  width: number;
  height: number;
  bytes: number;
}

export interface CompressedPhoto {
  contentType: 'image/webp';
  full: PhotoVariant;
  thumb: PhotoVariant;
  // Diagnostics only: the size of the file the user picked.
  originalBytes: number;
}

export type PhotoErrorCode =
  | PhotoProblem
  | 'file-too-large'
  | 'dimensions-too-large'
  | 'webp-unsupported'
  | 'compression-failed'
  | 'output-too-large';

export class PhotoCompressionError extends Error {
  readonly code: PhotoErrorCode;
  // What went wrong underneath, for the console.
  readonly cause?: unknown;

  constructor(code: PhotoErrorCode, cause?: unknown) {
    super(`Photo compression failed: ${code}`);
    this.name = 'PhotoCompressionError';
    this.code = code;
    this.cause = cause;
  }
}

const ERROR_MESSAGES: Record<PhotoErrorCode, string> = {
  'unsupported-format': 'Este formato não é suportado. Usa uma fotografia JPEG, PNG ou WebP.',
  'heic-unsupported': 'As fotografias HEIC/HEIF ainda não são suportadas. Escolhe uma fotografia em JPEG ou converte esta para JPEG.',
  'animated-image': 'As imagens animadas não são suportadas. Escolhe uma fotografia.',
  'file-too-large': `Este ficheiro é demasiado grande. O máximo é ${PHOTO_SETTINGS.input.maxBytes / 1024 / 1024} MB.`,
  'dimensions-too-large': 'Esta fotografia tem dimensões demasiado grandes. Escolhe uma versão mais pequena.',
  undecodable: 'Não foi possível abrir esta fotografia. O ficheiro pode estar danificado.',
  'webp-unsupported': 'O teu navegador não consegue preparar fotografias. Atualiza-o ou experimenta outro.',
  'compression-failed': 'Não foi possível preparar esta fotografia. Tenta de novo.',
  'output-too-large': 'Não foi possível reduzir esta fotografia o suficiente. Experimenta outra.',
};

// The text to show the user for anything compressPhoto rejects with.
export function photoErrorMessage(e: unknown): string {
  return ERROR_MESSAGES[e instanceof PhotoCompressionError ? e.code : 'compression-failed'];
}

function assertDimensions(width: number, height: number): void {
  const { maxEdge, maxPixels } = PHOTO_SETTINGS.input;
  if (Math.max(width, height) > maxEdge || width * height > maxPixels) throw new PhotoCompressionError('dimensions-too-large');
}

// Checks the file before decoding it, and returns it labelled with the type
// its bytes say it is. The bytes read here go out of scope on return, before
// decoding needs the memory.
async function validate(file: File): Promise<Blob> {
  if (file.size > PHOTO_SETTINGS.input.maxBytes) throw new PhotoCompressionError('file-too-large');
  const bytes = await file.arrayBuffer().catch((e) => { throw new PhotoCompressionError('undecodable', e); });
  const found = inspectPhoto(new Uint8Array(bytes));
  if (!found.ok) throw new PhotoCompressionError(found.problem);
  assertDimensions(found.width, found.height);
  return file.slice(0, file.size, found.format);
}

function drawScaled(canvas: HTMLCanvasElement, source: ImageBitmap, edge: number): void {
  const ratio = edge / Math.max(source.width, source.height);
  canvas.width = Math.max(1, Math.round(source.width * ratio));
  canvas.height = Math.max(1, Math.round(source.height * ratio));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No 2d canvas context.');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
}

async function makeVariant(source: ImageBitmap, encode: WebpEncoder, settings: VariantSettings): Promise<PhotoVariant> {
  // Never larger than the source, so a small photo is not upscaled.
  const startEdge = Math.min(settings.maxEdge, Math.max(source.width, source.height));
  const canvas = document.createElement('canvas');
  try {
    for (const scale of settings.scales) {
      drawScaled(canvas, source, Math.max(1, Math.round(startEdge * scale)));
      for (const quality of settings.qualities) {
        const blob = await encode(canvas, quality);
        if (blob.size <= settings.maxBytes) return { blob, width: canvas.width, height: canvas.height, bytes: blob.size };
      }
    }
  } finally {
    // Frees the pixels now rather than at some later garbage collection.
    canvas.width = 0;
    canvas.height = 0;
  }
  throw new PhotoCompressionError('output-too-large');
}

async function compress(file: File): Promise<CompressedPhoto> {
  const photo = await validate(file);
  const encode = await getWebpEncoder();
  if (!encode) throw new PhotoCompressionError('webp-unsupported');
  // `from-image` has the browser apply the EXIF orientation while decoding.
  // Nothing here rotates anything, so it can't be applied twice.
  const source = await createImageBitmap(photo, { imageOrientation: 'from-image' })
    .catch((e) => { throw new PhotoCompressionError('undecodable', e); });
  try {
    // Again, on what was really decoded: headers can lie.
    assertDimensions(source.width, source.height);
    const full = await makeVariant(source, encode, PHOTO_SETTINGS.full);
    const thumb = await makeVariant(source, encode, PHOTO_SETTINGS.thumb);
    return { contentType: 'image/webp', full, thumb, originalBytes: file.size };
  } finally {
    source.close();
  }
}

let previous: Promise<unknown> = Promise.resolve();

// Rejects only with PhotoCompressionError. Calls made while another photo is
// being processed wait their turn, so only one is ever decoded in memory.
export function compressPhoto(file: File): Promise<CompressedPhoto> {
  const result = previous.then(() => compress(file)).catch((e) => {
    throw e instanceof PhotoCompressionError ? e : new PhotoCompressionError('compression-failed', e);
  });
  // Keeps neither the outcome nor the photos alive, and one failure doesn't
  // stop the photos behind it.
  previous = result.then(() => undefined, () => undefined);
  return result;
}
