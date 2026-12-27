// Test images for compressPhoto.browser.ts, made on the fly with the real
// browser's encoders so no photographs (or anyone's GPS data) sit in the repo.

// Written into fixtures' metadata; must never turn up in an output.
export const PRIVATE_MARKER = 'PRIVATE-GPS-38.7223N-9.1393W';

// Kept from before any test replaces it.
export const realToBlob = HTMLCanvasElement.prototype.toBlob;

export function encodeCanvas(canvas: HTMLCanvasElement, type: string, quality = 0.92): Promise<Blob> {
  return new Promise((resolve, reject) => {
    realToBlob.call(canvas, (b) => (b && b.type === type ? resolve(b) : reject(new Error(`could not make ${type}`))), type, quality);
  });
}

export async function bytesOf(blob: Blob): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await blob.arrayBuffer());
}

export function fileOf(data: BlobPart, type: string, name = 'privado.bin'): File {
  return new File([data], name, { type });
}

function newCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return [canvas, canvas.getContext('2d')!];
}

// Smooth colour with some grain over it: compresses roughly like a photo.
export function photoLike(width: number, height: number): HTMLCanvasElement {
  const [canvas, ctx] = newCanvas(width, height);
  const gradient = ctx.createLinearGradient(0, 0, width, height);
  ['#8a3b12', '#e0b04a', '#4d7a2f', '#f4ead2', '#5a2a1a'].forEach((c, i) => gradient.addColorStop(i / 4, c));
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
  const [grain, g] = newCanvas(256, 256);
  g.drawImage(noise(256, 256), 0, 0);
  ctx.globalAlpha = 0.25;
  ctx.fillStyle = ctx.createPattern(grain, 'repeat')!;
  ctx.fillRect(0, 0, width, height);
  return canvas;
}

// Random pixels, the hardest thing there is to compress.
export function noise(width: number, height: number, randomAlpha = false): HTMLCanvasElement {
  const [canvas, ctx] = newCanvas(width, height);
  const image = ctx.createImageData(width, height);
  for (let i = 0; i < image.data.length; i += 65536) crypto.getRandomValues(image.data.subarray(i, i + 65536));
  if (!randomAlpha) for (let i = 3; i < image.data.length; i += 4) image.data[i] = 255;
  ctx.putImageData(image, 0, 0);
  return canvas;
}

// Red, green, blue, white: top-left, top-right, bottom-left, bottom-right.
export function quadrants(width: number, height: number): HTMLCanvasElement {
  const [canvas, ctx] = newCanvas(width, height);
  [['#f00', 0, 0], ['#0f0', 1, 0], ['#00f', 0, 1], ['#fff', 1, 1]].forEach(([colour, x, y]) => {
    ctx.fillStyle = colour as string;
    ctx.fillRect((x as number) * width / 2, (y as number) * height / 2, width / 2, height / 2);
  });
  return canvas;
}

// A half-transparent red square in the middle of nothing.
export function transparentSquare(size: number): HTMLCanvasElement {
  const [canvas, ctx] = newCanvas(size, size);
  ctx.fillStyle = 'rgba(255, 0, 0, 0.5)';
  ctx.fillRect(size / 4, size / 4, size / 2, size / 2);
  return canvas;
}

// Which colour each quadrant of an encoded image has, e.g. "RGBW".
export async function readQuadrants(blob: Blob): Promise<string> {
  return (await Promise.all([[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]].map(async ([x, y]) => {
    const [r, g, b] = await readPixel(blob, x, y);
    if (r > 200 && g > 200 && b > 200) return 'W';
    return r > 200 ? 'R' : g > 200 ? 'G' : b > 200 ? 'B' : '?';
  }))).join('');
}

export async function readPixel(blob: Blob, x: number, y: number): Promise<number[]> {
  const bitmap = await createImageBitmap(blob);
  const [, ctx] = newCanvas(bitmap.width, bitmap.height);
  ctx.drawImage(bitmap, 0, 0);
  return [...ctx.getImageData(Math.floor(bitmap.width * x), Math.floor(bitmap.height * y), 1, 1).data];
}

const text = (s: string) => [...new TextEncoder().encode(s)];
const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const le32 = (n: number) => be32(n).reverse();
const le16 = (n: number) => le32(n).slice(0, 2);
const le24 = (n: number) => le32(n).slice(0, 3);

export function join(...parts: (Uint8Array | number[])[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

// A TIFF block with an orientation, a description holding PRIVATE_MARKER, and
// a GPS directory (38° 43' 20" N).
function exif(orientation: number): number[] {
  const marker = text(`${PRIVATE_MARKER}\0`);
  const entry = (tag: number, type: number, count: number, value: number[]) => [...le16(tag), ...le16(type), ...le32(count), ...value];
  const markerAt = 8 + 2 + 3 * 12 + 4;
  const gpsAt = markerAt + marker.length;
  const degreesAt = gpsAt + 2 + 2 * 12 + 4;
  return [
    ...text('II'), 42, 0, ...le32(8),
    ...le16(3),
    ...entry(0x010e, 2, marker.length, le32(markerAt)),
    ...entry(0x0112, 3, 1, le32(orientation)),
    ...entry(0x8825, 4, 1, le32(gpsAt)),
    ...le32(0),
    ...marker,
    ...le16(2),
    ...entry(0x0001, 2, 2, [...text('N'), 0, 0, 0]),
    ...entry(0x0002, 5, 3, le32(degreesAt)),
    ...le32(0),
    ...[38, 43, 20].flatMap((n) => [...le32(n), ...le32(1)]),
  ];
}

export async function jpegWithExif(canvas: HTMLCanvasElement, orientation: number): Promise<File> {
  const jpeg = await bytesOf(await encodeCanvas(canvas, 'image/jpeg'));
  const data = [...text('Exif'), 0, 0, ...exif(orientation)];
  const length = data.length + 2;
  return fileOf(join(jpeg.subarray(0, 2), [0xff, 0xe1, length >> 8, length & 255], data, jpeg.subarray(2)), 'image/jpeg', 'IMG_0001.jpg');
}

function crc32(data: Uint8Array): number {
  let crc = ~0;
  for (const byte of data) {
    crc ^= byte;
    for (let k = 0; k < 8; k++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  }
  return ~crc >>> 0;
}

function pngChunk(type: string, data: Uint8Array | number[]): Uint8Array {
  const body = join(text(type), data);
  return join(be32(data.length), body, be32(crc32(body)));
}

// Puts a chunk straight after IHDR, which always ends at byte 33.
const afterIhdr = (png: Uint8Array, ...chunks: Uint8Array[]) => join(png.subarray(0, 33), ...chunks, png.subarray(33));

export async function pngWithMetadata(canvas: HTMLCanvasElement): Promise<File> {
  const png = await bytesOf(await encodeCanvas(canvas, 'image/png'));
  return fileOf(afterIhdr(png, pngChunk('tEXt', text(`Comment\0${PRIVATE_MARKER}`)), pngChunk('eXIf', exif(1))), 'image/png');
}

export async function animatedPng(): Promise<File> {
  const png = await bytesOf(await encodeCanvas(quadrants(64, 48), 'image/png'));
  const frame = [...be32(0), ...be32(64), ...be32(48), ...be32(0), ...be32(0), 0, 1, 0, 10, 0, 0];
  return fileOf(afterIhdr(png, pngChunk('acTL', [...be32(1), ...be32(0)]), pngChunk('fcTL', frame)), 'image/png');
}

// The names of a WebP's chunks, in order; throws if it isn't one.
export function webpChunks(b: Uint8Array): { type: string; start: number; end: number }[] {
  const name = (at: number) => String.fromCharCode(...b.subarray(at, at + 4));
  if (name(0) !== 'RIFF' || name(8) !== 'WEBP') throw new Error('not a WebP file');
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const out = [];
  for (let at = 12; at + 8 <= b.length;) {
    const length = v.getUint32(at + 4, true);
    const end = at + 8 + length + (length % 2);
    out.push({ type: name(at), start: at, end });
    at = end;
  }
  return out;
}

const riffChunk = (type: string, data: Uint8Array | number[]) => join(text(type), le32(data.length), data, data.length % 2 ? [0] : []);
const riff = (...chunks: Uint8Array[]) => {
  const body = join(text('WEBP'), ...chunks);
  return join(text('RIFF'), le32(body.length), body);
};

async function webpFrame(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  const b = await bytesOf(await encodeCanvas(canvas, 'image/webp', 0.9));
  const frame = webpChunks(b).find((c) => c.type === 'VP8 ')!;
  return b.slice(frame.start, frame.end);
}

export async function webpWithExif(canvas: HTMLCanvasElement): Promise<File> {
  const header = riffChunk('VP8X', [0x08, 0, 0, 0, ...le24(canvas.width - 1), ...le24(canvas.height - 1)]);
  return fileOf(riff(header, await webpFrame(canvas), riffChunk('EXIF', exif(1))), 'image/webp');
}

export async function animatedWebp(): Promise<File> {
  const size = [...le24(63), ...le24(47)];
  const frame = async (c: HTMLCanvasElement) => riffChunk('ANMF', join([0, 0, 0, 0, 0, 0, ...size, ...le24(100), 0], await webpFrame(c)));
  return fileOf(riff(
    riffChunk('VP8X', [0x02, 0, 0, 0, ...size]),
    riffChunk('ANIM', [0, 0, 0, 0, 0, 0]),
    await frame(quadrants(64, 48)),
    await frame(photoLike(64, 48)),
  ), 'image/webp');
}

// A PNG that claims these dimensions; there are no such pixels behind it.
export async function pngClaiming(width: number, height: number): Promise<File> {
  const png = await bytesOf(await encodeCanvas(quadrants(8, 8), 'image/png'));
  return fileOf(join(png.subarray(0, 8), pngChunk('IHDR', [...be32(width), ...be32(height), 8, 6, 0, 0, 0]), png.subarray(33)), 'image/png');
}

export function contains(haystack: Uint8Array, needle: string): boolean {
  const n = text(needle);
  for (let at = haystack.indexOf(n[0]); at >= 0; at = haystack.indexOf(n[0], at + 1)) {
    if (n.every((x, i) => haystack[at + i] === x)) return true;
  }
  return false;
}
