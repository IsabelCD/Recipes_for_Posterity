// What a picked file really is, read from its own bytes. The filename and
// the browser-reported type are never trusted: both can be wrong. Nothing is
// decoded here, so an oversized or animated image is recognised before it
// can cost any memory. No browser APIs, so this is unit-testable in Node.

export type PhotoFormat = 'image/jpeg' | 'image/png' | 'image/webp';

// These are also PhotoCompressionError codes — see compressPhoto.ts.
export type PhotoProblem = 'unsupported-format' | 'heic-unsupported' | 'animated-image' | 'undecodable';

export type PhotoInspection =
  // `width`/`height` are as stored, before any EXIF rotation.
  | { ok: true; format: PhotoFormat; width: number; height: number }
  | { ok: false; problem: PhotoProblem };

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const HEIF_BRANDS = ['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx', 'hevm', 'hevs', 'heif', 'mif1', 'msf1'];

const damaged: PhotoInspection = { ok: false, problem: 'undecodable' };
const animated: PhotoInspection = { ok: false, problem: 'animated-image' };

function ascii(b: Uint8Array, at: number, length: number): string {
  return String.fromCharCode(...b.subarray(at, at + length));
}

function view(b: Uint8Array): DataView {
  return new DataView(b.buffer, b.byteOffset, b.byteLength);
}

function sized(format: PhotoFormat, width: number, height: number): PhotoInspection {
  return width > 0 && height > 0 ? { ok: true, format, width, height } : damaged;
}

export function isWebp(b: Uint8Array): boolean {
  return b.length >= 12 && ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP';
}

// HEIC/HEIF is an ISO media file whose `ftyp` box lists its brands. AVIF uses
// the same container (and can share the generic `mif1` brand), so it is told
// apart by its own brand and treated as any other unsupported format.
function isHeif(b: Uint8Array): boolean {
  if (b.length < 12 || ascii(b, 4, 4) !== 'ftyp') return false;
  const end = Math.min(view(b).getUint32(0), b.length, 256);
  const brands = [ascii(b, 8, 4)];
  for (let at = 16; at + 4 <= end; at += 4) brands.push(ascii(b, at, 4));
  return !brands.some((x) => x === 'avif' || x === 'avis') && brands.some((x) => HEIF_BRANDS.includes(x));
}

// Walks the segments to the end-of-image marker, so a truncated file is
// caught. Stops there: phones append extra data (depth maps, motion clips)
// after it, which is valid.
function inspectJpeg(b: Uint8Array): PhotoInspection {
  const v = view(b);
  let size: PhotoInspection = damaged;
  let at = 2;
  while (at + 1 < b.length) {
    if (b[at] !== 0xff) return damaged;
    const marker = b[at + 1];
    if (marker === 0xff) { at += 1; continue; } // padding
    if (marker === 0xd9) return size;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { at += 2; continue; } // no payload
    if (at + 4 > b.length) return damaged;
    const length = v.getUint16(at + 2);
    if (length < 2) return damaged;
    // Start-of-frame markers, C0–CF minus the three that aren't frames.
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      if (at + 9 > b.length) return damaged;
      size = sized('image/jpeg', v.getUint16(at + 7), v.getUint16(at + 5));
    }
    at += 2 + length;
    if (marker === 0xda) {
      // Compressed data runs to the next real marker (FF00 is an escaped
      // byte, FFD0–FFD7 are restart markers inside the data).
      for (;;) {
        at = b.indexOf(0xff, at);
        if (at < 0 || at + 1 >= b.length) return damaged;
        const next = b[at + 1];
        if (next !== 0x00 && !(next >= 0xd0 && next <= 0xd7)) break;
        at += 2;
      }
    }
  }
  return damaged;
}

function inspectPng(b: Uint8Array): PhotoInspection {
  const v = view(b);
  if (b.length < 33 || ascii(b, 12, 4) !== 'IHDR') return damaged;
  const size = sized('image/png', v.getUint32(16), v.getUint32(20));
  let at = 8;
  while (at + 12 <= b.length) {
    const type = ascii(b, at + 4, 4);
    if (type === 'acTL') return animated;
    if (type === 'IEND') return size;
    at += 12 + v.getUint32(at);
  }
  return damaged;
}

function inspectWebp(b: Uint8Array): PhotoInspection {
  const v = view(b);
  const end = 8 + v.getUint32(4, true);
  if (end > b.length) return damaged;
  let canvas: PhotoInspection | null = null;
  let at = 12;
  while (at + 8 <= end) {
    const type = ascii(b, at, 4);
    const length = v.getUint32(at + 4, true);
    const data = at + 8;
    if (data + length > end) return damaged;
    if (type === 'ANIM' || type === 'ANMF') return animated;
    if (type === 'VP8X') {
      if (length < 10) return damaged;
      if (b[data] & 0x02) return animated;
      const u24 = (o: number) => b[o] | (b[o + 1] << 8) | (b[o + 2] << 16);
      canvas = sized('image/webp', u24(data + 4) + 1, u24(data + 7) + 1);
    }
    if (type === 'VP8 ') {
      if (length < 10) return damaged;
      return canvas ?? sized('image/webp', v.getUint16(data + 6, true) & 0x3fff, v.getUint16(data + 8, true) & 0x3fff);
    }
    if (type === 'VP8L') {
      if (length < 5 || b[data] !== 0x2f) return damaged;
      const bits = v.getUint32(data + 1, true);
      return canvas ?? sized('image/webp', (bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1);
    }
    at = data + length + (length % 2);
  }
  return damaged;
}

export function inspectPhoto(b: Uint8Array): PhotoInspection {
  if (b.length === 0) return damaged;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return inspectJpeg(b);
  if (PNG_SIGNATURE.every((x, i) => b[i] === x)) return inspectPng(b);
  if (isWebp(b)) return inspectWebp(b);
  if (isHeif(b)) return { ok: false, problem: 'heic-unsupported' };
  return { ok: false, problem: 'unsupported-format' };
}
