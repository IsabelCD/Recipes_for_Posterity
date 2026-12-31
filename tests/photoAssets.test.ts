// Plain unit tests for the parts of src/lib/photoAssets.ts that only compute
// something — no Firestore/emulator needed, so this runs directly via
// `npm run test:unit`. The writes are tested against the rules themselves in
// firestore.photoAssets.rules.test.ts.
import { describe, expect, test, vi } from 'vitest';
import type { CompressedPhoto } from '../src/lib/compressPhoto';

vi.mock('../src/lib/firebase', () => ({ db: {} }));
const { draftPhotoRecord, photosToSettle, refsFor, withoutPhotos } = await import('../src/lib/photoAssets');

const step = (id: string, photoId?: string) => ({ id, text: id, uses: [], ...(photoId ? { photoId } : {}) });
const names = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}${i}`);

describe('refsFor', () => {
  test('lists the photos of the dish first, then each step\'s', () => {
    const refs = refsFor({ photoIds: ['a', 'b'], steps: [step('s1', 'c'), step('s2'), step('s3', 'd')] }, {});
    expect(refs.photoIds).toEqual(['a', 'b']);
    expect(refs.photoAssetIds).toEqual(['a', 'b', 'c', 'd']);
  });

  test('allows 3 of the dish and 12 in all, step photos included', () => {
    const steps = (n: number) => names('s', n).map((id) => step(id, `p-${id}`));
    expect(refsFor({ photoIds: names('g', 3), steps: steps(9) }, {}).photoAssetIds).toHaveLength(12);
    expect(refsFor({ photoIds: [], steps: steps(12) }, {}).photoAssetIds).toHaveLength(12);
    expect(() => refsFor({ photoIds: names('g', 3), steps: steps(10) }, {})).toThrow('at most 12');
    expect(() => refsFor({ photoIds: names('g', 4), steps: [] }, {})).toThrow('at most 3');
  });

  test('refuses the same photo in two places', () => {
    expect(() => refsFor({ photoIds: ['a'], steps: [step('s1', 'a')] }, {})).toThrow('twice');
    expect(() => refsFor({ photoIds: [], steps: [step('s1', 'a'), step('s2', 'a')] }, {})).toThrow('twice');
  });

  test('content from a form that has no photos keeps the stored ones, for the steps that remain', () => {
    const stored = { photoIds: ['a'], steps: [step('s1', 'b'), step('s2', 'c')] };
    const refs = refsFor({ steps: [step('s2'), step('new')] }, stored);
    expect(refs.photoIds).toEqual(['a']);
    expect(refs.steps).toEqual([step('s2', 'c'), step('new')]);
    expect(refs.photoAssetIds).toEqual(['a', 'c']);
  });

  test('a recipe from before photos has none', () => {
    expect(refsFor({ steps: [step('s1')] }, {})).toEqual({ steps: [step('s1')], photoIds: [], photoAssetIds: [] });
  });
});

test('withoutPhotos takes a photo out of the list and off its step', () => {
  const refs = refsFor({ photoIds: ['a', 'b'], steps: [step('s1', 'c'), step('s2', 'd')] }, {});
  expect(withoutPhotos(refs, ['a', 'c'])).toEqual({
    photoIds: ['b'], steps: [step('s1'), step('s2', 'd')], photoAssetIds: ['b', 'd'],
  });
});

describe('photosToSettle', () => {
  const r = (photoAssetIds: string[] | undefined, access: 'public' | 'circle' = 'public', circleEmails: string[] = []) =>
    ({ access, circleEmails, photoAssetIds });

  test('is what was added and dropped when visibility stays put', () => {
    expect(photosToSettle(r(['a', 'b']), r(['b', 'c']))).toEqual(['c', 'a']);
    expect(photosToSettle(r(['a']), r(['a']))).toEqual([]);
  });

  test('is every photo when who can see the recipe changes', () => {
    expect(photosToSettle(r(['a', 'b']), r(['b'], 'circle', ['x']))).toEqual(['b', 'a']);
    expect(photosToSettle(r(['a'], 'circle', ['x']), r(['a'], 'circle', ['x', 'y']))).toEqual(['a']);
  });

  test('covers a recipe being created, deleted, or without the field', () => {
    expect(photosToSettle(null, r(['a']))).toEqual(['a']);
    expect(photosToSettle(r(['a']), null)).toEqual(['a']);
    expect(photosToSettle(r(undefined), r(undefined, 'circle'))).toEqual([]);
  });
});

test('a new record is private, a draft, and keeps nothing of the original photo', () => {
  const blob = new Blob(['x']);
  const photo = {
    contentType: 'image/webp',
    full: { blob, width: 1600, height: 1200, bytes: 9 }, thumb: { blob, width: 480, height: 360, bytes: 5 },
  } as CompressedPhoto;
  const record = draftPhotoRecord('u1', 'p1', { kind: 'step', stepId: 's1' }, photo);
  expect(record).toMatchObject({
    ownerUid: 'u1', kind: 'step', stepId: 's1', status: 'draft', access: 'owner', circleEmails: [],
    submissionId: null, recipeId: null, syncedAt: null, retiredAt: null,
    full: { path: 'photo-assets/u1/p1/full.webp', width: 1600, height: 1200, bytes: 9 },
    thumb: { path: 'photo-assets/u1/p1/thumb.webp', width: 480, height: 360, bytes: 5 },
  });
  expect(Object.keys(record.full).sort()).toEqual(['bytes', 'height', 'path', 'width']);
  expect(Object.keys(record)).toHaveLength(14);
});
