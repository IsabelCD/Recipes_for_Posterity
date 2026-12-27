// Plain unit tests for src/lib/photoFormat.ts — byte parsing only, so no
// browser is needed. The files here are minimal hand-built headers; real
// encoded images are covered by tests/browser/compressPhoto.browser.ts.
import { describe, expect, test } from 'vitest';
import { inspectPhoto, isWebp } from '../src/lib/photoFormat';

const text = (s: string) => [...s].map((c) => c.charCodeAt(0));
const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const le32 = (n: number) => be32(n).reverse();
const le24 = (n: number) => le32(n).slice(0, 3);
const be16 = (n: number) => be32(n).slice(2);
const bytes = (...parts: number[][]) => new Uint8Array(parts.flat());

const segment = (marker: number, data: number[]) => [0xff, marker, ...be16(data.length + 2), ...data];
const sof = (w: number, h: number, marker = 0xc0) => segment(marker, [8, ...be16(h), ...be16(w), 3, 0, 0, 0]);
const scan = [...segment(0xda, [1, 2, 3]), 0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56];
const SOI = [0xff, 0xd8];
const EOI = [0xff, 0xd9];

const pngChunk = (type: string, data: number[]) => [...be32(data.length), ...text(type), ...data, 0, 0, 0, 0];
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const ihdr = (w: number, h: number) => pngChunk('IHDR', [...be32(w), ...be32(h), 8, 6, 0, 0, 0]);

const riffChunk = (type: string, data: number[]) => [...text(type), ...le32(data.length), ...data, ...(data.length % 2 ? [0] : [])];
const webp = (...chunks: number[][]) => {
  const body = [...text('WEBP'), ...chunks.flat()];
  return bytes(text('RIFF'), le32(body.length), body);
};
const vp8 = (w: number, h: number) => riffChunk('VP8 ', [0, 0, 0, 0x9d, 0x01, 0x2a, w & 255, w >> 8, h & 255, h >> 8]);
const vp8x = (flags: number, w: number, h: number) => riffChunk('VP8X', [flags, 0, 0, 0, ...le24(w - 1), ...le24(h - 1)]);
const ftyp = (major: string, ...compatible: string[]) =>
  bytes(be32(16 + 4 * compatible.length), text('ftyp'), text(major), [0, 0, 0, 0], ...compatible.map(text));

const ok = (format: string, width: number, height: number) => ({ ok: true, format, width, height });
const problem = (p: string) => ({ ok: false, problem: p });

describe('JPEG', () => {
  test('dimensions come from the frame header, baseline or progressive', () => {
    expect(inspectPhoto(bytes(SOI, sof(4032, 3024), scan, EOI))).toEqual(ok('image/jpeg', 4032, 3024));
    expect(inspectPhoto(bytes(SOI, sof(640, 480, 0xc2), scan, segment(0xc4, [0xff, 0xd9]), scan, EOI))).toEqual(ok('image/jpeg', 640, 480));
  });

  test('an embedded thumbnail in the metadata is not mistaken for the photo', () => {
    const thumbnail = [...SOI, ...sof(160, 120), ...EOI];
    expect(inspectPhoto(bytes(SOI, segment(0xe1, thumbnail), sof(4032, 3024), scan, EOI))).toEqual(ok('image/jpeg', 4032, 3024));
  });

  test('extra data after the end of the image is allowed (phones append it)', () => {
    expect(inspectPhoto(bytes(SOI, sof(100, 50), scan, EOI, [1, 2, 3, 4]))).toEqual(ok('image/jpeg', 100, 50));
  });

  test('truncated or malformed is undecodable', () => {
    const whole = [...SOI, ...sof(100, 50), ...scan];
    for (let n = 3; n <= whole.length; n++) expect(inspectPhoto(bytes(whole.slice(0, n)))).toEqual(problem('undecodable'));
    expect(inspectPhoto(bytes(SOI, scan, EOI))).toEqual(problem('undecodable'));
    expect(inspectPhoto(bytes(SOI, sof(0, 50), scan, EOI))).toEqual(problem('undecodable'));
  });
});

describe('PNG', () => {
  test('dimensions come from IHDR', () => {
    expect(inspectPhoto(bytes(PNG, ihdr(800, 600), pngChunk('IDAT', [1, 2]), pngChunk('IEND', [])))).toEqual(ok('image/png', 800, 600));
  });

  test('an animated PNG is recognised', () => {
    expect(inspectPhoto(bytes(PNG, ihdr(8, 6), pngChunk('acTL', [...be32(2), ...be32(0)]), pngChunk('IEND', [])))).toEqual(problem('animated-image'));
  });

  test('truncated or malformed is undecodable', () => {
    expect(inspectPhoto(bytes(PNG))).toEqual(problem('undecodable'));
    expect(inspectPhoto(bytes(PNG, ihdr(8, 6), pngChunk('IDAT', [1, 2])))).toEqual(problem('undecodable'));
    expect(inspectPhoto(bytes(PNG, ihdr(8, 6), be32(0xffffffff), text('IDAT'), be32(0)))).toEqual(problem('undecodable'));
  });
});

describe('WebP', () => {
  test('dimensions from lossy, lossless and extended files', () => {
    expect(inspectPhoto(webp(vp8(1600, 1200)))).toEqual(ok('image/webp', 1600, 1200));
    expect(inspectPhoto(webp(riffChunk('VP8L', [0x2f, ...le32((299 << 14) | 399)])))).toEqual(ok('image/webp', 400, 300));
    expect(inspectPhoto(webp(vp8x(0, 20000, 10), vp8(100, 10)))).toEqual(ok('image/webp', 20000, 10));
  });

  test('an animated WebP is recognised', () => {
    expect(inspectPhoto(webp(vp8x(2, 64, 48)))).toEqual(problem('animated-image'));
    expect(inspectPhoto(webp(vp8x(0, 64, 48), riffChunk('ANIM', [0, 0, 0, 0, 0, 0])))).toEqual(problem('animated-image'));
  });

  test('truncated or without an image is undecodable', () => {
    const whole = webp(vp8(1600, 1200));
    expect(inspectPhoto(whole.slice(0, -2))).toEqual(problem('undecodable'));
    expect(inspectPhoto(webp(riffChunk('EXIF', [1, 2])))).toEqual(problem('undecodable'));
  });

  test('isWebp only accepts the real signature', () => {
    expect(isWebp(webp(vp8(1, 1)))).toBe(true);
    expect(isWebp(bytes(PNG, ihdr(1, 1)))).toBe(false);
    expect(isWebp(bytes(text('RIFF')))).toBe(false);
  });
});

describe('everything else', () => {
  test('HEIC and HEIF get their own answer', () => {
    expect(inspectPhoto(ftyp('heic', 'mif1', 'heic'))).toEqual(problem('heic-unsupported'));
    expect(inspectPhoto(ftyp('mif1', 'heic'))).toEqual(problem('heic-unsupported'));
  });

  test('AVIF and video share the container but are not HEIC', () => {
    expect(inspectPhoto(ftyp('avif', 'mif1'))).toEqual(problem('unsupported-format'));
    expect(inspectPhoto(ftyp('isom', 'mp42'))).toEqual(problem('unsupported-format'));
  });

  test('SVG, GIF and text are unsupported; an empty file is undecodable', () => {
    expect(inspectPhoto(bytes(text('<svg xmlns="http://www.w3.org/2000/svg"/>')))).toEqual(problem('unsupported-format'));
    expect(inspectPhoto(bytes(text('GIF89a'), [1, 0, 1, 0]))).toEqual(problem('unsupported-format'));
    expect(inspectPhoto(bytes(text('hello')))).toEqual(problem('unsupported-format'));
    expect(inspectPhoto(new Uint8Array())).toEqual(problem('undecodable'));
  });
});
