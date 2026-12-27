// src/lib/compressPhoto.ts against a real browser's decoders and encoders:
// `npm run test:browser`. Every image test runs twice, once with Chrome's
// own WebP encoder and once with it taken away — the way Safari behaves —
// so the real WebAssembly fallback does the work. This shows the fallback is
// correct; it says nothing about Safari's decoding, speed or memory, which
// need a real iPhone.
import { afterEach, describe, expect, test, vi } from 'vitest';
import {
  compressPhoto, PHOTO_SETTINGS, PhotoCompressionError, photoErrorMessage,
  type CompressedPhoto, type PhotoErrorCode, type PhotoVariant,
} from '../../src/lib/compressPhoto';
import aboutPhoto from '../../src/images/IMG_3605.jpg?url';
import heroPng from '../../src/images/Presentation1.png?url';
import wafflePhoto from '../../src/images/Picturewaffle.jpg?url';
import {
  animatedPng, animatedWebp, bytesOf, contains, encodeCanvas, fileOf, jpegWithExif, noise, photoLike,
  pngClaiming, pngWithMetadata, PRIVATE_MARKER, quadrants, readPixel, readQuadrants, realToBlob, transparentSquare,
  webpChunks, webpWithExif,
} from './photoFixtures';

const KB = 1024;

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

// What Safari does: asked for WebP, hands back a PNG and says nothing.
function removeNativeWebp() {
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (this: HTMLCanvasElement, done, type, quality) {
    realToBlob.call(this, done, type === 'image/webp' ? 'image/png' : type, quality);
  });
}

const wasmRequests = () => performance.getEntriesByType('resource').filter((r) => /webp_enc\w*\.wasm/.test(r.name));

async function failure(file: File): Promise<PhotoCompressionError> {
  const e = await compressPhoto(file).then(() => { throw new Error('expected a rejection'); }, (x: unknown) => x);
  expect(e).toBeInstanceOf(PhotoCompressionError);
  return e as PhotoCompressionError;
}

async function expectCode(file: File, code: PhotoErrorCode) {
  expect((await failure(file)).code).toBe(code);
}

async function checkVariant(v: PhotoVariant, limits: { maxEdge: number; maxBytes: number }, aspect: number) {
  const b = await bytesOf(v.blob);
  const chunks = webpChunks(b).map((c) => c.type); // throws unless really WebP
  expect(chunks.some((c) => c === 'VP8 ' || c === 'VP8L')).toBe(true);
  expect(chunks).not.toContain('EXIF');
  expect(chunks).not.toContain('XMP ');
  expect(contains(b, PRIVATE_MARKER)).toBe(false);
  expect(v.blob.type).toBe('image/webp');
  expect(v.bytes).toBe(b.length);
  expect(v.bytes).toBeLessThanOrEqual(limits.maxBytes);
  const decoded = await createImageBitmap(v.blob);
  expect([decoded.width, decoded.height]).toEqual([v.width, v.height]);
  decoded.close();
  expect(Math.max(v.width, v.height)).toBeLessThanOrEqual(limits.maxEdge);
  // As close to the original shape as whole pixels allow.
  expect(Math.abs(v.width - v.height * aspect)).toBeLessThanOrEqual(Math.max(1, aspect));
}

// Everything that must hold for any photo that is accepted.
async function checkResult(out: CompressedPhoto, file: File, aspect: number) {
  expect(Object.keys(out).sort()).toEqual(['contentType', 'full', 'originalBytes', 'thumb']);
  expect(out.contentType).toBe('image/webp');
  expect(out.originalBytes).toBe(file.size);
  await checkVariant(out.full, PHOTO_SETTINGS.full, aspect);
  await checkVariant(out.thumb, PHOTO_SETTINGS.thumb, aspect);
  const original = await bytesOf(file);
  for (const v of [out.full, out.thumb]) {
    expect(v.blob).not.toBeInstanceOf(File);
    expect(await bytesOf(v.blob)).not.toEqual(original);
  }
}

const size = (v: PhotoVariant) => [v.width, v.height];

// These two must stay first: once the fallback has loaded, it stays loaded.
test('a browser with its own WebP encoder never downloads the fallback', async () => {
  await compressPhoto(fileOf(await encodeCanvas(photoLike(800, 600), 'image/jpeg'), 'image/jpeg'));
  expect(wasmRequests()).toHaveLength(0);
});

test('if the fallback fails to download, the next photo tries again', async () => {
  const file = fileOf(await encodeCanvas(photoLike(200, 100), 'image/jpeg'), 'image/jpeg');
  removeNativeWebp();
  const offline = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
  await expectCode(file, 'compression-failed');
  expect(offline).toHaveBeenCalled();
  offline.mockRestore();
  expect((await compressPhoto(file)).full.width).toBe(200);
});

describe.each([['native encoder', false], ['WebAssembly fallback', true]])('%s', (_label, fallback) => {
  const compress = (file: File) => {
    if (fallback) removeNativeWebp();
    return compressPhoto(file);
  };

  test('uses the encoder this run is meant to test', async () => {
    const toBlob = vi.spyOn(HTMLCanvasElement.prototype, 'toBlob');
    await compress(fileOf(await encodeCanvas(photoLike(100, 80), 'image/png'), 'image/png'));
    if (fallback) expect(wasmRequests().length).toBeGreaterThan(0);
    else expect(toBlob.mock.calls.length).toBeGreaterThanOrEqual(3); // probe, full, thumb
  });

  test('large smartphone photo: 12 MP, rotated, with GPS', async () => {
    const file = await jpegWithExif(photoLike(4032, 3024), 6);
    expect(contains(await bytesOf(file), PRIVATE_MARKER)).toBe(true);
    const out = await compress(file);
    await checkResult(out, file, 3 / 4);
    expect([size(out.full), size(out.thumb)]).toEqual([[1200, 1600], [360, 480]]);
  });

  test.each([['landscape', 2000, 1500, [1600, 1200], [480, 360]], ['portrait', 1500, 2000, [1200, 1600], [360, 480]]])(
    '%s photo', async (_name, w, h, full, thumb) => {
      const file = fileOf(await encodeCanvas(quadrants(w, h), 'image/jpeg'), 'image/jpeg');
      const out = await compress(file);
      await checkResult(out, file, w / h);
      expect([size(out.full), size(out.thumb)]).toEqual([full, thumb]);
      expect(await readQuadrants(out.full.blob)).toBe('RGBW');
    },
  );

  // What each EXIF orientation should turn RGBW into, by the EXIF definition.
  test.each([[1, 'RGBW'], [2, 'GRWB'], [3, 'WBGR'], [4, 'BWRG'], [5, 'RBGW'], [6, 'BRWG'], [7, 'WGBR'], [8, 'GWRB']])(
    'EXIF orientation %i is applied exactly once', async (orientation, expected) => {
      const file = await jpegWithExif(quadrants(800, 600), orientation);
      const out = await compress(file);
      const turned = orientation >= 5;
      await checkResult(out, file, turned ? 3 / 4 : 4 / 3);
      expect(size(out.full)).toEqual(turned ? [600, 800] : [800, 600]);
      expect(await readQuadrants(out.full.blob)).toBe(expected);
      expect(await readQuadrants(out.thumb.blob)).toBe(expected);
    },
  );

  test('a small image is not upscaled', async () => {
    const file = fileOf(await encodeCanvas(photoLike(300, 200), 'image/jpeg'), 'image/jpeg');
    const out = await compress(file);
    await checkResult(out, file, 3 / 2);
    expect([size(out.full), size(out.thumb)]).toEqual([[300, 200], [300, 200]]);
  });

  test('an extremely thin image keeps at least one pixel', async () => {
    const out = await compress(fileOf(await encodeCanvas(photoLike(6000, 2), 'image/png'), 'image/png'));
    expect([size(out.full), size(out.thumb)]).toEqual([[1600, 1], [480, 1]]);
  });

  test('PNG transparency survives', async () => {
    const file = fileOf(await encodeCanvas(transparentSquare(800), 'image/png'), 'image/png');
    const out = await compress(file);
    await checkResult(out, file, 1);
    for (const v of [out.full, out.thumb]) {
      expect((await readPixel(v.blob, 0.05, 0.05))[3]).toBe(0);
      const [r, , , a] = await readPixel(v.blob, 0.5, 0.5);
      expect(r).toBeGreaterThan(240);
      expect(Math.abs(a - 128)).toBeLessThanOrEqual(3);
    }
  });

  test('metadata in PNG and WebP files is left behind too', async () => {
    for (const file of [await pngWithMetadata(photoLike(640, 480)), await webpWithExif(photoLike(640, 480))]) {
      expect(contains(await bytesOf(file), PRIVATE_MARKER)).toBe(true);
      await checkResult(await compress(file), file, 4 / 3);
      vi.restoreAllMocks();
    }
  });

  test('a photo that is already WebP is re-encoded, not passed through', async () => {
    const file = fileOf(await encodeCanvas(photoLike(1000, 500), 'image/webp', 0.8), 'image/webp');
    await checkResult(await compress(file), file, 2);
  });

  test('a file with the wrong name and type is judged by its contents', async () => {
    const file = fileOf(await encodeCanvas(photoLike(400, 300), 'image/jpeg'), 'text/plain', 'notas.txt');
    await checkResult(await compress(file), file, 4 / 3);
  });

  test('a very detailed image is compressed further until it fits', async () => {
    const file = fileOf(await encodeCanvas(noise(1600, 1600), 'image/png'), 'image/png');
    const out = await compress(file);
    await checkResult(out, file, 1);
    // Quality alone isn't enough for pure noise, so it was also shrunk.
    expect([1360, 1156]).toContain(out.full.width);
    // Scaling big noise down smooths it, so the thumbnail needs its own.
    const small = fileOf(await encodeCanvas(noise(480, 480), 'image/png'), 'image/png');
    const smallOut = await compress(small);
    await checkResult(smallOut, small, 1);
    expect(smallOut.full.width).toBe(480);
    expect([408, 347]).toContain(smallOut.thumb.width);
  });

  test('an image that can never fit is an error, not an oversized result', async () => {
    const file = fileOf(await encodeCanvas(noise(1600, 1600, true), 'image/png'), 'image/png');
    if (fallback) removeNativeWebp();
    await expectCode(file, 'output-too-large');
  });
});

describe('rejected files', () => {
  test('corrupted: truncated, or a photo in its first bytes only', async () => {
    for (const type of ['image/jpeg', 'image/png', 'image/webp']) {
      const whole = await bytesOf(await encodeCanvas(photoLike(800, 600), type));
      await expectCode(fileOf(whole.slice(0, whole.length / 2), type), 'undecodable');
    }
    // Well-formed structure around garbage, so only the real decoder can tell.
    const png = await bytesOf(await encodeCanvas(photoLike(800, 600), 'image/png'));
    await expectCode(fileOf(png.fill(7, 200, png.length - 200), 'image/png'), 'undecodable');
    await expectCode(fileOf('', 'image/jpeg'), 'undecodable');
  });

  test('unsupported formats, whatever they claim to be', async () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>';
    await expectCode(fileOf(svg, 'image/svg+xml'), 'unsupported-format');
    await expectCode(fileOf(svg, 'image/png'), 'unsupported-format');
    await expectCode(fileOf('GIF89a\x01\x00\x01\x00', 'image/jpeg'), 'unsupported-format');
    await expectCode(fileOf('hello', 'image/jpeg'), 'unsupported-format');
  });

  test('HEIC, with a message that says to use JPEG', async () => {
    const e = await failure(fileOf('\0\0\0\x18ftypheic\0\0\0\0mif1heic', 'image/heic'));
    expect(e.code).toBe('heic-unsupported');
    expect(photoErrorMessage(e)).toMatch(/HEIC.*JPEG/);
  });

  test('animated WebP and PNG, both of which Chrome would open as a still', async () => {
    for (const file of [await animatedWebp(), await animatedPng()]) {
      (await createImageBitmap(file)).close(); // a valid file, not a broken one
      await expectCode(file, 'animated-image');
    }
  });

  test('too large a file or too many pixels, before anything is decoded', async () => {
    const decode = vi.spyOn(globalThis, 'createImageBitmap');
    await expectCode(fileOf(new Uint8Array(PHOTO_SETTINGS.input.maxBytes + 1), 'image/jpeg'), 'file-too-large');
    await expectCode(await pngClaiming(7072, 7072), 'dimensions-too-large'); // just over 50 MP
    await expectCode(await pngClaiming(16_385, 10), 'dimensions-too-large');
    expect(decode).not.toHaveBeenCalled();
  });
});

describe('failures while compressing', () => {
  const photo = async () => fileOf(await encodeCanvas(photoLike(400, 300), 'image/jpeg'), 'image/jpeg');

  test('the browser gives no result', async () => {
    const file = await photo();
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (this: HTMLCanvasElement, done, type, quality) {
      if (this.width === 1) realToBlob.call(this, done, type, quality); // let the probe pass
      else done(null);
    });
    const e = await failure(file);
    expect(e.code).toBe('compression-failed');
    expect(e.cause).toBeInstanceOf(Error);
  });

  test('neither a native encoder nor WebAssembly', async () => {
    const file = await photo();
    removeNativeWebp();
    vi.stubGlobal('WebAssembly', undefined);
    await expectCode(file, 'webp-unsupported');
  });

  test('every error has its own Portuguese message', async () => {
    const codes: PhotoErrorCode[] = [
      'unsupported-format', 'heic-unsupported', 'animated-image', 'undecodable', 'file-too-large',
      'dimensions-too-large', 'webp-unsupported', 'compression-failed', 'output-too-large',
    ];
    const messages = codes.map((c) => photoErrorMessage(new PhotoCompressionError(c)));
    expect(new Set(messages).size).toBe(codes.length);
    expect(photoErrorMessage(new PhotoCompressionError('file-too-large'))).toContain('30 MB');
    expect(photoErrorMessage(new TypeError('anything else'))).toBe(photoErrorMessage(new PhotoCompressionError('compression-failed')));
  });
});

describe('memory', () => {
  // Counts decoded photos that haven't been released yet.
  function trackBitmaps() {
    const counts = { live: 0, most: 0, total: 0 };
    const real = globalThis.createImageBitmap;
    vi.stubGlobal('createImageBitmap', async (...args: Parameters<typeof real>) => {
      counts.live += 1;
      counts.total += 1;
      counts.most = Math.max(counts.most, counts.live);
      const bitmap = await real(...args);
      const close = bitmap.close.bind(bitmap);
      bitmap.close = () => { counts.live -= 1; close(); };
      return bitmap;
    });
    return counts;
  }

  test('simultaneous calls run one at a time, and a failure does not block the rest', async () => {
    const good = fileOf(await encodeCanvas(photoLike(1200, 900), 'image/jpeg'), 'image/jpeg');
    const bad = fileOf('hello', 'image/jpeg');
    const counts = trackBitmaps();
    const results = await Promise.allSettled([good, bad, good, good].map(compressPhoto));
    expect(results.map((r) => r.status)).toEqual(['fulfilled', 'rejected', 'fulfilled', 'fulfilled']);
    expect(counts).toEqual({ live: 0, most: 1, total: 3 });
  });

  test('bitmaps and canvases are released on success and on failure', async () => {
    const good = fileOf(await encodeCanvas(photoLike(800, 600), 'image/jpeg'), 'image/jpeg');
    const impossible = fileOf(await encodeCanvas(noise(1600, 1600, true), 'image/png'), 'image/png');
    const counts = trackBitmaps();
    const canvases: HTMLCanvasElement[] = [];
    const create = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      const el = create(tag);
      if (el instanceof HTMLCanvasElement) canvases.push(el);
      return el;
    });
    await compressPhoto(good);
    await expectCode(impossible, 'output-too-large');
    expect(counts).toEqual({ live: 0, most: 1, total: 2 });
    expect(canvases.length).toBeGreaterThan(2);
    expect(canvases.every((c) => c.width <= 1 && c.height <= 1)).toBe(true);
  });
});

test('representative results (printed)', async () => {
  const fetched = async (url: string, type: string) => fileOf(await (await fetch(url)).blob(), type);
  const cases: [string, File][] = [
    ['Site photo IMG_3605.jpg', await fetched(aboutPhoto, 'image/jpeg')],
    ['Site photo Picturewaffle.jpg', await fetched(wafflePhoto, 'image/jpeg')],
    ['Site image Presentation1.png', await fetched(heroPng, 'image/png')],
    ['Generated 12 MP phone JPEG', await jpegWithExif(photoLike(4032, 3024), 6)],
    ['Generated noise PNG', fileOf(await encodeCanvas(noise(1600, 1600), 'image/png'), 'image/png')],
    ['Generated small JPEG', fileOf(await encodeCanvas(photoLike(300, 200), 'image/jpeg'), 'image/jpeg')],
  ];
  const kb = (n: number) => `${(n / KB).toFixed(0)} KB`;
  const lines = ['photo | encoder | original | full | thumbnail | full vs original | time'];
  for (const [name, file] of cases) {
    for (const encoder of ['native', 'fallback']) {
      if (encoder === 'fallback') removeNativeWebp();
      const start = performance.now();
      const { full, thumb, originalBytes } = await compressPhoto(file);
      const time = performance.now() - start;
      vi.restoreAllMocks();
      lines.push([
        name, encoder, kb(originalBytes),
        `${kb(full.bytes)} ${full.width}x${full.height}`, `${kb(thumb.bytes)} ${thumb.width}x${thumb.height}`,
        `${((full.bytes / originalBytes - 1) * 100).toFixed(0)}%`, `${time.toFixed(0)} ms`,
      ].join(' | '));
      expect(full.bytes).toBeLessThanOrEqual(PHOTO_SETTINGS.full.maxBytes);
      expect(thumb.bytes).toBeLessThanOrEqual(PHOTO_SETTINGS.thumb.maxBytes);
    }
  }
  console.info(lines.join('\n'));
});
