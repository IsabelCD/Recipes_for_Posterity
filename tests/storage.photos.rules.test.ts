// Photo Phase 4c: who can upload, open and delete the photo files themselves.
// Run the same way as the other rule test files — via `npm run test:rules`,
// which starts the Storage emulator next to Firestore's. Every file here is a
// run of zeroes: the rules only ever see a name, a type and a size.
//
// Storage's emulator looks documents up under the project the emulators were
// started with, so unlike the other files this one can't use its own id.
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { deleteDoc, doc, setDoc, type Firestore } from 'firebase/firestore';
import {
  deleteObject, getBytes, getMetadata, listAll, ref, updateMetadata, uploadBytes, type FirebaseStorage,
} from 'firebase/storage';
import type { CompressedPhoto } from '../src/lib/compressPhoto';

const app = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock('../src/lib/firebase', () => ({ get db() { return app.db; } }));
const { draftPhotoRecord } = await import('../src/lib/photoAssets');
const { amendRecipe } = await import('../src/lib/recipesRepo');
const { removeReportedRecipe } = await import('../src/lib/reportsRepo');
const { applyAmendment, publishSubmission } = await import('../src/lib/submissionsRepo');
const { setMyCircleEmails } = await import('../src/lib/usersRepo');

vi.setConfig({ testTimeout: 30000 });
const __dirname = dirname(fileURLToPath(import.meta.url));
const read = (name: string) => readFileSync(resolve(__dirname, '..', name), 'utf8');
const emulator = (address: string) => ({ host: address.split(':')[0], port: Number(address.split(':')[1]) });

type User = { uid: string; email: string };
const ALICE = { uid: 'alice-uid', email: 'alice@example.com' };
const BOB = { uid: 'bob-uid', email: 'bob@example.com' };
const EVE = { uid: 'eve-uid', email: 'eve@example.com' };
const EDITOR = { uid: 'editor-uid', email: 'editor@example.com' };
const PEOPLE: Record<string, User | undefined> = { visitor: undefined, eve: EVE, bob: BOB, alice: ALICE, editor: EDITOR };

let env: RulesTestEnvironment;
beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: process.env.GCLOUD_PROJECT!,
    firestore: { rules: read('firestore.rules'), ...emulator(process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080') },
    storage: { rules: read('storage.rules'), ...emulator(process.env.FIREBASE_STORAGE_EMULATOR_HOST || '127.0.0.1:9199') },
  });
});
afterAll(async () => { await env.cleanup(); });
beforeEach(async () => {
  await Promise.all([env.clearFirestore(), env.clearStorage()]);
  await seed({
    [`users/${ALICE.uid}`]: { email: ALICE.email, role: 'reader', displayName: 'Alice', createdAt: new Date(), circleEmails: [BOB.email] },
    [`users/${BOB.uid}`]: { email: BOB.email, role: 'reader', circleEmails: [] },
    [`users/${EVE.uid}`]: { email: EVE.email, role: 'reader', circleEmails: [] },
    [`users/${EDITOR.uid}`]: { email: EDITOR.email, role: 'editor', circleEmails: [] },
  });
});

const context = (u?: User) => (u ? env.authenticatedContext(u.uid, { email: u.email }) : env.unauthenticatedContext());
const storageAs = (u?: User) => context(u).storage() as unknown as FirebaseStorage;
const dbAs = (u?: User) => context(u).firestore() as unknown as Firestore;
const signedInAs = <T>(u: User, run: () => Promise<T>) => { app.db = dbAs(u); return run(); };
const seed = (docs: Record<string, Record<string, unknown>>) => env.withSecurityRulesDisabled(async (ctx) => {
  await Promise.all(Object.entries(docs).map(([path, data]) => setDoc(doc(ctx.firestore(), path), data)));
});

const FULL = 900;
const THUMB = 90;
const at = (u: User | undefined, id: string, name = 'full.webp', owner = ALICE.uid) =>
  ref(storageAs(u), `photo-assets/${owner}/${id}/${name}`);
const webp = { contentType: 'image/webp' };
const zeroes = (n: number) => new Uint8Array(n);
const record = (id: string, full = FULL, thumb = THUMB) => draftPhotoRecord(ALICE.uid, id, { kind: 'recipe', stepId: null }, {
  contentType: 'image/webp', full: { width: 1600, height: 1200, bytes: full }, thumb: { width: 480, height: 360, bytes: thumb },
} as CompressedPhoto);

// `n` photos in this state, with their files, as if they had got there normally.
async function photos(n: number, over: Record<string, unknown>) {
  const ids = Array.from({ length: n }, () => randomUUID() as string);
  await seed(Object.fromEntries(ids.map((id) => [`photoAssets/${id}`, { ...record(id), ...over }])));
  await env.withSecurityRulesDisabled(async (ctx) => {
    const storage = ctx.storage() as unknown as FirebaseStorage;
    await Promise.all(ids.flatMap((id) => (['full', 'thumb'] as const).map((f) =>
      uploadBytes(ref(storage, `photo-assets/${ALICE.uid}/${id}/${f}.webp`), zeroes(f === 'full' ? FULL : THUMB), webp))));
  });
  return ids;
}
// Which of these people can open both files of every one of these photos.
// Fails if anyone can open only some of them.
async function whoCanOpen(ids: string[]) {
  const names = await Promise.all(Object.entries(PEOPLE).map(async ([name, u]) => {
    const opened = await Promise.all(ids.flatMap((id) => ['full.webp', 'thumb.webp'].map((f) =>
      getBytes(at(u, id, f)).then(() => true, () => false))));
    expect(new Set(opened).size, `${name} can open only some of the files`).toBe(1);
    return opened[0] ? [name] : [];
  }));
  return names.flat();
}

describe('uploading', () => {
  test('needs the uploader\'s own draft record, and a file that matches it exactly', async () => {
    const id = randomUUID();
    await assertFails(uploadBytes(at(ALICE, id), zeroes(FULL), webp));
    await setDoc(doc(dbAs(ALICE), 'photoAssets', id), record(id));

    for (const u of [undefined, BOB, EDITOR]) await assertFails(uploadBytes(at(u, id), zeroes(FULL), webp));
    await assertFails(uploadBytes(at(ALICE, id), zeroes(FULL + 1), webp));
    await assertFails(uploadBytes(at(ALICE, id), zeroes(FULL), { contentType: 'image/jpeg' }));
    await assertFails(uploadBytes(at(ALICE, id), zeroes(FULL)));
    await assertFails(uploadBytes(at(ALICE, id, 'thumb.webp'), zeroes(FULL), webp));
    await assertFails(uploadBytes(at(ALICE, id, 'original.webp'), zeroes(FULL), webp));
    await assertFails(uploadBytes(at(EVE, id, 'full.webp', EVE.uid), zeroes(FULL), webp));
    await assertFails(uploadBytes(ref(storageAs(ALICE), 'elsewhere.webp'), zeroes(FULL), webp));

    await assertSucceeds(uploadBytes(at(ALICE, id), zeroes(FULL), webp));
    await assertSucceeds(uploadBytes(at(ALICE, id, 'thumb.webp'), zeroes(THUMB), webp));
  });

  test('is allowed up to the size limits and never past them, whatever the record says', async () => {
    const [ok, big] = [randomUUID(), randomUUID()];
    await seed({
      [`photoAssets/${ok}`]: { ...record(ok, 1048576, 102400) }, [`photoAssets/${big}`]: { ...record(big, 1048577, 102401) },
    });
    await assertSucceeds(uploadBytes(at(ALICE, ok), zeroes(1048576), webp));
    await assertSucceeds(uploadBytes(at(ALICE, ok, 'thumb.webp'), zeroes(102400), webp));
    await assertFails(uploadBytes(at(ALICE, big), zeroes(1048577), webp));
    await assertFails(uploadBytes(at(ALICE, big, 'thumb.webp'), zeroes(102401), webp));
  });

  test('never replaces a file, changes its metadata, or adds one after the draft stage', async () => {
    const [draft] = await photos(1, {});
    await assertFails(uploadBytes(at(ALICE, draft), zeroes(FULL), webp));
    await assertFails(updateMetadata(at(ALICE, draft), { contentType: 'text/html' }));
    for (const status of ['submission', 'published', 'retired']) {
      const id = randomUUID();
      await seed({ [`photoAssets/${id}`]: { ...record(id), status } });
      await assertFails(uploadBytes(at(ALICE, id), zeroes(FULL), webp));
    }
  });
});

describe('opening', () => {
  test.each([
    ['a draft', { status: 'draft' }, ['alice']],
    ['a submitted photo', { status: 'submission' }, ['alice', 'editor']],
    ['a public recipe\'s', { status: 'published', access: 'public' }, ['visitor', 'eve', 'bob', 'alice', 'editor']],
    ['a circle recipe\'s', { status: 'published', access: 'circle', circleEmails: [BOB.email] }, ['bob', 'alice', 'editor']],
    ['a private recipe\'s', { status: 'published', access: 'owner' }, ['alice', 'editor']],
    ['a private recipe\'s with a leftover circle', { status: 'published', access: 'owner', circleEmails: [BOB.email] }, ['alice', 'editor']],
    ['a retired photo', { status: 'retired' }, []],
    ['a retired photo that still looks public', { status: 'retired', access: 'public', circleEmails: [BOB.email] }, []],
  ])('%s', async (_what, over, expected) => {
    expect(await whoCanOpen(await photos(1, over))).toEqual(expected);
  });

  test('nobody can list files, or open one whose record is missing or belongs to another folder', async () => {
    const [id, orphan] = await photos(2, { status: 'published', access: 'public' });
    await env.withSecurityRulesDisabled(async (ctx) => {
      await deleteDoc(doc(ctx.firestore(), 'photoAssets', orphan));
      await uploadBytes(ref(ctx.storage() as unknown as FirebaseStorage, `photo-assets/${EVE.uid}/${id}/full.webp`), zeroes(9), webp);
    });
    for (const u of [undefined, ALICE, EDITOR]) {
      await assertFails(listAll(ref(storageAs(u), `photo-assets/${ALICE.uid}/${id}`)));
      await assertFails(getBytes(at(u, orphan)));
      await assertFails(getBytes(at(u, id, 'full.webp', EVE.uid)));
    }
    await assertSucceeds(getMetadata(at(undefined, id)));
  });
});

test('deleting: only drafts by their owner, and retired photos by their owner or an editor', async () => {
  const allowed: Record<string, User[]> = { draft: [ALICE], submission: [], published: [], retired: [ALICE, EDITOR] };
  for (const [status, who] of Object.entries(allowed)) {
    for (const u of [undefined, EVE, BOB, ALICE, EDITOR]) {
      const [id] = await photos(1, { status, access: 'circle', circleEmails: [BOB.email] });
      await (u && who.includes(u) ? assertSucceeds : assertFails)(deleteObject(at(u, id)));
    }
  }
});

test('the owner of a retired photo can\'t open its files again with a new record', async () => {
  const [id] = await photos(1, { status: 'retired', recipeId: 'r' });
  await assertFails(deleteDoc(doc(dbAs(ALICE), 'photoAssets', id)));
  await assertFails(setDoc(doc(dbAs(ALICE), 'photoAssets', id), record(id)));
  expect(await whoCanOpen([id])).toEqual([]);
});

// The files after the app's own functions have run: what closes a recipe has
// to close every photo on it.
describe('through the app', () => {
  const steps = (ids: string[] = []) => Array.from({ length: 12 }, (_, i) => ({
    id: `s${i}`, text: 'Stir.', uses: [], ...(ids[i] ? { photoId: ids[i] } : {}),
  }));
  const refs = (ids: string[]) => ({ photoIds: ids.slice(0, 3), photoAssetIds: ids, steps: steps(ids.slice(3)) });
  const content = {
    title: 'Caldo Verde', author: 'Rosa', nationality: 'Portuguese', meal: 'Starter', tastes: [], time: 40, difficulty: 1,
    portions: 6, source: '', notes: '', ingredients: [], photos: [],
  };
  const owner = { submitter: 'Alice', ownerUid: ALICE.uid, ownerEmail: ALICE.email };
  const edited = { editedOn: '2026-12-27', editedBy: 'Editor' };
  const CIRCLE = { access: 'circle' as const, circleEmails: [BOB.email] };
  const INSIDE = ['bob', 'alice', 'editor'];

  async function circleRecipe() {
    const ids = await photos(12, { status: 'published', recipeId: 'r', submissionId: 'earlier', ...CIRCLE });
    await seed({ 'recipes/r': { ...content, ...owner, ...refs(ids), ...CIRCLE, rating: 0, votes: 0, ratingSum: 0 } });
    expect(await whoCanOpen(ids)).toEqual(INSIDE);
    return ids;
  }
  const submitted = async (n: number, target: string | null) => {
    const ids = await photos(n, { status: 'submission', submissionId: 's', recipeId: target });
    await seed({ 'submissions/s': {
      ...content, ...owner, ...refs(ids), kind: target ? 'amendment' : 'new', targetRecipeId: target, status: 'pending', access: 'circle',
    } });
    return ids;
  };

  test('approving a circle recipe opens all 12 photos to the circle and nobody else', async () => {
    const ids = await submitted(12, null);
    expect(await whoCanOpen(ids)).toEqual(['alice', 'editor']);
    await signedInAs(EDITOR, () => publishSubmission({ id: 's', ...content, ...owner, steps: steps(), access: 'circle', blurb: '' }));
    expect(await whoCanOpen(ids)).toEqual(INSIDE);
  });

  test('a removed circle member can open none of the 12', async () => {
    const ids = await circleRecipe();
    await signedInAs(ALICE, () => setMyCircleEmails(ALICE.uid, [BOB.email], [EVE.email]));
    expect(await whoCanOpen(ids)).toEqual(['eve', 'alice', 'editor']);
  });

  test('photos an editor removes can be opened by nobody; the rest are unaffected', async () => {
    const ids = await circleRecipe();
    await signedInAs(EDITOR, () => amendRecipe('r', {
      ...content, ...edited, submitter: 'Alice', access: 'circle', steps: steps(ids.slice(3, 7)), photoIds: ids.slice(0, 3),
    }));
    expect(await whoCanOpen(ids.slice(7))).toEqual([]);
    expect(await whoCanOpen(ids.slice(0, 7))).toEqual(INSIDE);
  });

  test('making a recipe private closes all 12, and a takedown closes them to everyone', async () => {
    const ids = await circleRecipe();
    await signedInAs(EDITOR, () => amendRecipe('r', { ...content, ...edited, submitter: 'Alice', access: 'owner', steps: steps() }));
    expect(await whoCanOpen(ids)).toEqual(['alice', 'editor']);
    await seed({ 'reports/x': {
      recipeId: 'r', recipeTitle: 'Caldo Verde', reporterUid: BOB.uid, reporterName: 'Bob', kind: 'other', reason: 'Wrong',
      status: 'open', createdAt: new Date(), closedAt: null, closedBy: '',
    } });
    await signedInAs(EDITOR, () => removeReportedRecipe('x', 'r', 'Editor'));
    expect(await whoCanOpen(ids)).toEqual([]);
  });

  test('an amendment replacing all 12 opens the new ones and closes every old one', async () => {
    const old = await circleRecipe();
    const added = await submitted(12, 'r');
    await signedInAs(EDITOR, () => applyAmendment('s', 'r', { ...content, ...edited, access: 'circle', steps: steps() }));
    expect(await whoCanOpen(old)).toEqual([]);
    expect(await whoCanOpen(added)).toEqual(INSIDE);
  });
});

// The emulator doesn't enforce the real service's limit of two documents per
// request, so nothing above would notice a third.
test('storage.rules reads only a photo\'s own record and the caller\'s profile', () => {
  const code = read('storage.rules').replace(/\/\/.*$/gm, '');
  const reads = [...code.matchAll(/firestore\.(?:get|exists)\(([^\n]*?)\)\.data/g)].map((m) => m[1]);
  expect(reads.sort()).toEqual([
    '/databases/(default)/documents/photoAssets/$(photoId)', '/databases/(default)/documents/users/$(request.auth.uid)',
  ]);
  expect(code.match(/firestore\./g)).toHaveLength(2);
});
