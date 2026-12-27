// Canvas -> WebP. Uses the browser's own encoder where there is one. Safari
// (and so every iPhone browser) has none: asked for WebP, its canvas quietly
// returns a PNG instead. There, libwebp compiled to WebAssembly is loaded —
// only then, so other browsers never download it.
import { isWebp } from './photoFormat';

// `quality` is 0–1. Rejects if encoding fails; never resolves with anything
// that isn't genuinely WebP.
export type WebpEncoder = (canvas: HTMLCanvasElement, quality: number) => Promise<Blob>;

async function hasWebpBytes(blob: Blob): Promise<boolean> {
  return isWebp(new Uint8Array(await blob.slice(0, 12).arrayBuffer()));
}

function toBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', quality));
}

async function encodeNatively(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  const blob = await toBlob(canvas, quality);
  if (!blob) throw new Error('The browser could not encode the canvas.');
  if (blob.type !== 'image/webp' || !(await hasWebpBytes(blob))) throw new Error(`Asked for WebP, got ${blob.type}.`);
  return blob;
}

// Asked of a 1x1 canvas, so finding out costs nothing.
async function canEncodeNatively(): Promise<boolean> {
  const probe = document.createElement('canvas');
  probe.width = 1;
  probe.height = 1;
  probe.getContext('2d');
  const blob = await toBlob(probe, 0.8);
  return blob !== null && blob.type === 'image/webp' && hasWebpBytes(blob);
}

type WasmEncode = (typeof import('@jsquash/webp/encode.js'))['default'];
let wasmEncode: Promise<WasmEncode> | null = null;

// Loaded once per page. A failed load (offline, say) is forgotten, so the
// next photo tries again instead of failing until a reload.
function loadWasmEncoder(): Promise<WasmEncode> {
  wasmEncode ??= import('@jsquash/webp/encode.js')
    .then(async (m) => { await m.init(); return m.default; })
    .catch((e) => { wasmEncode = null; throw e; });
  return wasmEncode;
}

async function encodeWithWasm(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  const encode = await loadWasmEncoder();
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No 2d canvas context.');
  const buffer = await encode(ctx.getImageData(0, 0, canvas.width, canvas.height), { quality: Math.round(quality * 100) });
  const blob = new Blob([buffer], { type: 'image/webp' });
  if (!(await hasWebpBytes(blob))) throw new Error('The fallback encoder did not produce WebP.');
  return blob;
}

// The encoder this browser can use, or null if it can't make WebP at all.
export async function getWebpEncoder(): Promise<WebpEncoder | null> {
  if (await canEncodeNatively()) return encodeNatively;
  return typeof WebAssembly === 'object' ? encodeWithWasm : null;
}
