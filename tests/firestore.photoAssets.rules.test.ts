// Photo Phase 4b: the photoAssets/{photoId} record, and the promise that a
// published photo is always listed by its recipe and exactly as visible. Run
// the same way as the other rule test files — via `npm run test:rules`.
//
// The first half sends the commits a hostile or broken client could, with one
// photo left out in turn: the rules alone have to refuse each. The second half
// runs the app's own functions (see firestore.circle_propagation.rules.test.ts
// for how) and checks what they leave behind.
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where, writeBatch,
  type Firestore, type WriteBatch,
} from 'firebase/firestore';
import type { CompressedPhoto } from '../src/lib/compressPhoto';

const app = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock('../src/lib/firebase', () => ({ get db() { return app.db; } }));

const { draftPhotoRecord } = await import('../src/lib/photoAssets');
const { amendRecipe } = await import('../src/lib/recipesRepo');
const { removeReportedRecipe } = await import('../src/lib/reportsRepo');
const {
  amendSubmissionContent, applyAmendment, createSubmission, discardSubmission, publishSubmission, rejectSubmission,
  requestRevision, resubmitSubmission,
} = await import('../src/lib/submissionsRepo');
const { setMyCircleEmails } = await import('../src/lib/usersRepo');

const RULES = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../firestore.rules'), 'utf8');
// Each scenario is many commits, and several scenarios run at once.
vi.setConfig({ testTimeout: 30000 });
const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080').split(':');

type User = { uid: string; email: string };
const ALICE = { uid: 'alice-uid', email: 'alice@example.com' };
const BOB = { uid: 'bob-uid', email: 'bob@example.com' };
const EVE = { uid: 'eve-uid', email: 'eve@example.com' };
const EDITOR = { uid: 'editor-uid', email: 'editor@example.com' };
// A circle of ten: the comparisons in the rules get dearer with its size.
const CIRCLE = [BOB.email, ...Array.from({ length: 9 }, (_, i) => `relative${i}@example.com`)];
type Access = 'public' | 'circle' | 'owner';
const visibility = (access: Access, circle = CIRCLE) => ({ access, circleEmails: access === 'circle' ? circle : [] });

const uuids = (n: number) => Array.from({ length: n }, () => randomUUID() as string);
const steps = (photos: string[] = []) => Array.from({ length: 12 }, (_, i) => ({
  id: `s${i}`, text: 'Stir.', uses: [], ...(photos[i] ? { photoId: photos[i] } : {}),
}));
// Splits a list of photos the way a full recipe would hold them.
const refs = (ids: string[]) => ({ photoIds: ids.slice(0, 3), photoAssetIds: ids, steps: steps(ids.slice(3)) });
const file = (id: string, name: string, edge: number, bytes: number, owner = ALICE.uid) =>
  ({ path: `photo-assets/${owner}/${id}/${name}.webp`, width: edge, height: edge, bytes });
const photo = (id: string, over: Record<string, unknown> = {}) => ({
  ownerUid: ALICE.uid, kind: 'recipe', stepId: null, status: 'draft', submissionId: null, recipeId: null,
  full: file(id, 'full', 1600, 1048576), thumb: file(id, 'thumb', 480, 102400), contentType: 'image/webp',
  createdAt: serverTimestamp(), access: 'owner', circleEmails: [], syncedAt: null, retiredAt: null, ...over,
});
const content = {
  title: 'Caldo Verde', author: 'Rosa', nationality: 'Portuguese', meal: 'Starter', tastes: [], time: 40,
  difficulty: 1, portions: 6, source: '', notes: '', ingredients: [], photos: [],
};
const recipe = (ids: string[], access: Access = 'public') => ({
  ...content, ...refs(ids), submitter: 'Alice', rating: 0, votes: 0, ratingSum: 0, date: '2026-09-02', blurb: '',
  comments: [], ownerUid: ALICE.uid, ownerEmail: ALICE.email, ...visibility(access),
});
const submission = (ids: string[], over: Record<string, unknown> = {}) => ({
  ...content, ...refs(ids), kind: 'new', targetRecipeId: null, ownerUid: ALICE.uid, ownerEmail: ALICE.email,
  submitter: 'Alice', status: 'pending', access: 'public', summary: '', flag: '', reason: '', note: '', decidedBy: '',
  decidedAt: null, createdAt: serverTimestamp(), updatedAt: serverTimestamp(), ...over,
});
// As written before photos existed: without either field.
const withoutPhotoFields = (data: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(data).filter(([k]) => k !== 'photoIds' && k !== 'photoAssetIds'));
const profile = (u: User, role: string, circleEmails: string[]) =>
  ({ displayName: u.uid, email: u.email, role, createdAt: new Date(), circleEmails });

const envs: RulesTestEnvironment[] = [];
afterAll(async () => { await Promise.all(envs.map((e) => e.cleanup())); });

// A database of its own for each scenario, so they can run side by side.
async function world(name: string) {
  const env = await initializeTestEnvironment({
    projectId: `demo-rfp-photos-${name}`, firestore: { rules: RULES, host, port: Number(port) },
  });
  envs.push(env);
  const as = (u?: User) =>
    (u ? env.authenticatedContext(u.uid, { email: u.email }) : env.unauthenticatedContext()).firestore() as unknown as Firestore;
  const seed = (docs: Record<string, Record<string, unknown>>) => env.withSecurityRulesDisabled(async (ctx) => {
    await Promise.all(Object.entries(docs).map(([path, data]) => setDoc(doc(ctx.firestore(), path), data)));
  });
  const read = async (path: string) => {
    let data: Record<string, unknown> | undefined;
    await env.withSecurityRulesDisabled(async (ctx) => { data = (await getDoc(doc(ctx.firestore(), path))).data(); });
    return data;
  };
  const commit = (u: User, write: (b: WriteBatch, at: (path: string) => ReturnType<typeof doc>) => void) => {
    const db = as(u);
    const batch = writeBatch(db);
    write(batch, (path) => doc(db, path));
    return batch.commit();
  };
  const seedPeople = () => seed({
    [`users/${ALICE.uid}`]: profile(ALICE, 'reader', CIRCLE), [`users/${BOB.uid}`]: profile(BOB, 'reader', []),
    [`users/${EVE.uid}`]: profile(EVE, 'reader', []), [`users/${EDITOR.uid}`]: profile(EDITOR, 'editor', []),
  });
  const seedPhotos = (ids: string[], over: Record<string, unknown>) =>
    seed(Object.fromEntries(ids.map((id) => [`photoAssets/${id}`, photo(id, over)])));
  await seedPeople();
  return { env, as, seed, read, commit, seedPeople, seedPhotos };
}
type World = Awaited<ReturnType<typeof world>>;

const published = (recipeId: string, access: Access = 'public') =>
  ({ status: 'published', recipeId, submissionId: 'earlier', ...visibility(access) });
const waiting = (submissionId: string, recipeId: string | null = null) => ({ status: 'submission', submissionId, recipeId });
const retire = () => ({
  status: 'retired', access: 'owner', circleEmails: [], syncedAt: serverTimestamp(), retiredAt: serverTimestamp(),
});
const publishTo = (recipeId: string, access: Access = 'public') =>
  ({ status: 'published', recipeId, ...visibility(access), syncedAt: serverTimestamp() });

// ── the rules on their own ──

describe.concurrent('a photo record', () => {
  test('starts as the uploader\'s own private draft, and nothing else', async () => {
    const w = await world('create');
    const [id] = uuids(1);
    const make = (u: User | undefined, over: Record<string, unknown> = {}, at = id) =>
      setDoc(doc(w.as(u), 'photoAssets', at), photo(at, over));
    await assertFails(make(undefined));
    await assertFails(make(EVE));
    await assertFails(make(EDITOR));
    const refused: Promise<unknown>[] = [];
    for (const over of [
      { access: 'public' }, { circleEmails: [BOB.email] }, { status: 'published', recipeId: 'r' }, { submissionId: 's' },
      { syncedAt: serverTimestamp() }, { createdAt: new Date(0) }, { contentType: 'image/jpeg' }, { originalName: 'x.jpg' },
      { kind: 'step' }, { stepId: 's1' }, { full: file(id, 'full', 1601, 10) }, { full: file(id, 'full', 1600, 1048577) },
      { thumb: file(id, 'thumb', 481, 10) }, { thumb: file(id, 'thumb', 480, 102401) }, { full: file(id, 'full', 10, 0) },
      { full: file(id, 'full', 10, 10, EVE.uid) }, { full: { ...file(id, 'full', 10, 10), url: 'https://x' } },
    ]) refused.push(assertFails(make(ALICE, over)));
    await Promise.all(refused);
    await assertFails(make(ALICE, {}, 'not-a-uuid'));
    await assertSucceeds(make(ALICE, { kind: 'step', stepId: 'legacy-0' }));
    await assertFails(make(ALICE));
  });

  test('can be read by exactly who can read its recipe', async () => {
    const w = await world('read');
    const ids = Object.fromEntries(['draft', 'submission', 'public', 'circle', 'owner', 'retired'].map((k) => [k, randomUUID()]));
    await w.seedPhotos([ids.draft], {});
    await w.seedPhotos([ids.submission], waiting('s'));
    for (const access of ['public', 'circle', 'owner'] as const) await w.seedPhotos([ids[access]], published('r', access));
    await w.seedPhotos([ids.retired], { status: 'retired', recipeId: 'r' });
    const readable = async (u?: User) => {
      const db = w.as(u);
      const seen = await Promise.all(Object.entries(ids).map(([k, id]) =>
        getDoc(doc(db, 'photoAssets', id)).then(() => [k], () => [])));
      return seen.flat();
    };
    expect(await readable()).toEqual(['public']);
    expect(await readable(EVE)).toEqual(['public']);
    expect(await readable(BOB)).toEqual(['public', 'circle']);
    expect(await readable(EDITOR)).toEqual(['submission', 'public', 'circle', 'owner', 'retired']);
    expect(await readable(ALICE)).toEqual(Object.keys(ids));

    const list = (u: User, ...filters: Parameters<typeof where>[]) =>
      getDocs(query(collection(w.as(u), 'photoAssets'), ...filters.map((f) => where(...f))));
    await assertSucceeds(list(ALICE, ['ownerUid', '==', ALICE.uid]));
    await assertFails(list(EVE, ['ownerUid', '==', ALICE.uid]));
    await assertFails(list(BOB, ['circleEmails', 'array-contains', BOB.email]));
    await assertSucceeds(list(EDITOR, ['status', '==', 'retired']));
    await assertFails(list(EDITOR));
  });

  test('never moves backwards, changes hands or files, or is opened up by its owner', async () => {
    const w = await world('frozen');
    const [live, sent, old, draft] = uuids(4);
    await w.seed({ 'recipes/r': recipe([live], 'circle'), 'submissions/s': submission([sent]) });
    await w.seedPhotos([live], published('r', 'circle'));
    await w.seedPhotos([sent], waiting('s'));
    await w.seedPhotos([old], { status: 'retired', recipeId: 'r' });
    await w.seedPhotos([draft], {});
    const set = (u: User, id: string, over: Record<string, unknown>) =>
      updateDoc(doc(w.as(u), 'photoAssets', id), { ...over });
    for (const u of [ALICE, EDITOR]) {
      for (const id of [live, sent, old, draft]) {
        await assertFails(set(u, id, { ownerUid: EVE.uid }));
        await assertFails(set(u, id, { full: file(id, 'full', 10, 10) }));
        await assertFails(set(u, id, { status: 'draft', access: 'public' }));
        await assertFails(set(u, id, publishTo('r', 'public')));
      }
      await assertFails(set(u, old, publishTo('r', 'circle')));
      await assertFails(set(u, live, { access: 'public', circleEmails: [], syncedAt: serverTimestamp() }));
      await assertFails(set(u, live, retire()));
      await assertFails(deleteDoc(doc(w.as(u), 'photoAssets', live)));
      await assertFails(deleteDoc(doc(w.as(u), 'photoAssets', sent)));
    }
    await assertFails(set(ALICE, sent, publishTo('s')));
    await assertFails(deleteDoc(doc(w.as(EVE), 'photoAssets', old)));
    await assertFails(deleteDoc(doc(w.as(EDITOR), 'photoAssets', draft)));
    // Nor can its owner replace a retired record with a fresh draft.
    await assertFails(deleteDoc(doc(w.as(ALICE), 'photoAssets', old)));
    await assertFails(setDoc(doc(w.as(ALICE), 'photoAssets', old), photo(old)));
    await assertFails(w.commit(ALICE, (b, at) => { b.delete(at(`photoAssets/${old}`)); b.set(at(`photoAssets/${old}`), photo(old)); }));
    await assertSucceeds(deleteDoc(doc(w.as(EDITOR), 'photoAssets', old)));
    await assertSucceeds(deleteDoc(doc(w.as(ALICE), 'photoAssets', draft)));
  });
});

describe.concurrent('which photos a document may list', () => {
  test('at most 3 of the dish and 12 in all, each once, and none is required', async () => {
    const w = await world('counts');
    const send = (name: string, over: Record<string, unknown>) =>
      setDoc(doc(w.as(ALICE), 'submissions', name), submission([], over));
    const ids = uuids(13);
    await assertFails(send('a', { photoAssetIds: ids }));
    await assertFails(send('a', { photoAssetIds: ids.slice(0, 4), photoIds: ids.slice(0, 4) }));
    await assertFails(send('a', { photoAssetIds: [ids[0], ids[0]] }));
    await assertFails(send('a', { photoIds: [ids[0]] }));
    await assertFails(send('a', { photoAssetIds: 'x' }));
    await assertSucceeds(setDoc(doc(w.as(ALICE), 'submissions', 'b'), withoutPhotoFields(submission([]))));
  });

  test('an editor can take photos out of a submission but not put one in', async () => {
    const w = await world('editor-submission');
    const [a, b, c] = uuids(3);
    await w.seed({ 'submissions/s': submission([a, b]) });
    await w.seedPhotos([a, b, c], waiting('s'));
    const set = (ids: string[]) => updateDoc(doc(w.as(EDITOR), 'submissions/s'), { ...refs(ids), updatedAt: serverTimestamp() });
    await assertFails(set([a, b, c]));
    await assertFails(set([a, c]));
    await assertSucceeds(set([a]));
  });

  test('a submission can\'t take the id of a recipe that exists', async () => {
    const w = await world('taken-id');
    await w.seed({ 'recipes/r': recipe([]) });
    await assertFails(setDoc(doc(w.as(ALICE), 'submissions/r'), submission([])));
    await assertSucceeds(setDoc(doc(w.as(ALICE), 'submissions/free'), submission([])));
  });

  test('a draft joins only its owner\'s submission, and only one that lists it', async () => {
    const w = await world('attach');
    const [mine, unlisted, theirs] = uuids(3);
    await w.seedPhotos([mine, unlisted], {});
    await w.seedPhotos([theirs], { ownerUid: EVE.uid });
    const send = (ids: string[], attach: string[], target: string | null = null) => w.commit(ALICE, (b, at) => {
      b.set(at('submissions/s'), submission(ids));
      attach.forEach((id) => b.update(at(`photoAssets/${id}`), waiting('s', target)));
    });
    await assertFails(send([mine], [mine, unlisted]));
    await assertFails(send([mine, theirs], [mine, theirs]));
    await assertFails(send([mine], [mine], 'some-recipe'));
    await assertSucceeds(send([mine], [mine]));
  });
});

describe.concurrent.each(['public', 'circle'] as const)('a %s recipe', (access) => {
  // Runs the commit once for every photo it touches, leaving that one out, and
  // then in full. Only the full one may go through.
  async function needsEvery(ids: string[], run: (included: string[]) => Promise<void>) {
    await Promise.all(ids.map((missed) => assertFails(run(ids.filter((id) => id !== missed)))));
    await assertSucceeds(run(ids));
  }
  const setUp = async (name: string, live: number, pending = 0) => {
    const w = await world(`${name}-${access}`);
    const ids = uuids(live);
    const added = uuids(pending);
    await w.seed({ 'recipes/r': recipe(ids, access), 'submissions/s': submission(added, { kind: 'amendment', targetRecipeId: 'r' }) });
    await w.seedPhotos(ids, published('r', access));
    await w.seedPhotos(added, waiting('s', 'r'));
    return { w, ids, added };
  };
  const retireAll = (b: WriteBatch, at: (p: string) => ReturnType<typeof doc>, ids: string[]) =>
    ids.forEach((id) => b.update(at(`photoAssets/${id}`), retire()));

  test.each([1, 5, 12])('losing %i of its 12 photos has to retire every one of them', async (n) => {
    const { w, ids } = await setUp(`remove${n}`, 12);
    const out = ids.slice(12 - n);
    await needsEvery(out, (included) => w.commit(EDITOR, (b, at) => {
      b.update(at('recipes/r'), refs(ids.slice(0, 12 - n)));
      retireAll(b, at, included);
    }));
  });

  test('being taken down has to retire all 12', async () => {
    const { w, ids } = await setUp('takedown', 12);
    await assertFails(deleteDoc(doc(w.as(EDITOR), 'recipes/r')));
    await assertFails(w.commit(EDITOR, (b, at) => { b.delete(at('recipes/r')); retireAll(b, at, ids); }));
    const remove = (u: User, included: string[]) => w.commit(u, (b, at) => {
      b.delete(at('recipes/r'));
      b.set(at('removedRecipes/r'), { removedAt: serverTimestamp() });
      retireAll(b, at, included);
    });
    await assertFails(remove(ALICE, ids));
    await needsEvery(ids, (included) => remove(EDITOR, included));
  });

  test('becoming private has to close all 12', async () => {
    const { w, ids } = await setUp('close', 12);
    await needsEvery(ids, (included) => w.commit(EDITOR, (b, at) => {
      b.update(at('recipes/r'), visibility('owner'));
      included.forEach((id) => b.update(at(`photoAssets/${id}`), { ...visibility('owner'), syncedAt: serverTimestamp() }));
    }));
  });

  test.each([[3, 12], [12, 3], [7, 8]])('an amendment adding %i photos and dropping %i settles all 15', async (add, drop) => {
    const { w, ids, added } = await setUp(`swap${add}-${drop}`, drop, add);
    await needsEvery([...added, ...ids], (included) => w.commit(EDITOR, (b, at) => {
      b.update(at('recipes/r'), refs(added));
      b.delete(at('submissions/s'));
      added.filter((id) => included.includes(id)).forEach((id) => b.update(at(`photoAssets/${id}`), publishTo('r', access)));
      retireAll(b, at, ids.filter((id) => included.includes(id)));
    }));
  });
});

describe.concurrent('the id of a recipe that was taken down', () => {
  test('is closed by an editor, only along with the recipe, and for good', async () => {
    const w = await world('closed-ids');
    await w.seed({ 'recipes/r': recipe([]), 'recipes/other': recipe([]) });
    const close = (u: User, id: string, over: Record<string, unknown> = {}) =>
      setDoc(doc(w.as(u), 'removedRecipes', id), { removedAt: serverTimestamp(), ...over });
    await assertFails(close(EDITOR, 'other'));
    await assertFails(close(ALICE, 'free'));
    await assertFails(close(EDITOR, 'free', { title: 'Caldo Verde' }));
    await assertFails(close(EDITOR, 'free', { removedAt: new Date(0) }));
    await assertFails(deleteDoc(doc(w.as(EDITOR), 'recipes', 'r')));
    await assertSucceeds(w.commit(EDITOR, (b, at) => {
      b.delete(at('recipes/r'));
      b.set(at('removedRecipes/r'), { removedAt: serverTimestamp() });
    }));
    for (const u of [ALICE, EDITOR]) {
      await assertFails(deleteDoc(doc(w.as(u), 'removedRecipes', 'r')));
      await assertFails(getDoc(doc(w.as(u), 'removedRecipes', 'r')));
    }
    // An editor may only write the same thing again.
    await assertFails(close(ALICE, 'r'));
    await assertFails(close(EDITOR, 'r', { title: 'Caldo Verde' }));
    await assertFails(close(EDITOR, 'r', { removedAt: new Date(0) }));
    await assertSucceeds(close(EDITOR, 'r'));
  });

  test('can\'t be used by a new submission, whoever sends it', async () => {
    const w = await world('reused-ids');
    await w.seed({ 'removedRecipes/r': { removedAt: new Date() }, 'recipes/mine': recipe([]) });
    for (const over of [{}, { kind: 'amendment', targetRecipeId: 'mine' }]) {
      const send = (id: string) => setDoc(doc(w.as(ALICE), 'submissions', id), submission([], over));
      await assertFails(send('r'));
      await assertSucceeds(send(`free-${Object.keys(over).length}`));
    }
    await assertFails(setDoc(doc(w.as(EVE), 'submissions', 'r'), submission([], { ownerUid: EVE.uid, ownerEmail: EVE.email })));
  });
});

describe.concurrent('who can change a circle recipe\'s photos', () => {
  test('its owner narrowing the circle has to reach all 12', async () => {
    const w = await world('narrow');
    const ids = uuids(12);
    await w.seed({ 'recipes/r': recipe(ids, 'circle') });
    await w.seedPhotos(ids, published('r', 'circle'));
    const narrow = (included: string[], circleEmails = CIRCLE.slice(1), photoCircle = circleEmails) => w.commit(ALICE, (b, at) => {
      b.update(at('recipes/r'), { circleEmails });
      included.forEach((id) => b.update(at(`photoAssets/${id}`), { circleEmails: photoCircle, syncedAt: serverTimestamp() }));
    });
    await Promise.all(ids.map((missed) => assertFails(narrow(ids.filter((id) => id !== missed)))));
    await assertFails(narrow(ids, CIRCLE.slice(1), CIRCLE));
    await assertFails(narrow(ids, [...CIRCLE, EVE.email]));
    await assertSucceeds(narrow(ids));
    await assertFails(getDoc(doc(w.as(BOB), 'photoAssets', ids[11])));
  });
});

describe.concurrent('where an approved photo can go', () => {
  const setUp = async (name: string, target: string | null) => {
    const w = await world(name);
    const ids = uuids(2);
    await w.seed({
      'recipes/r': recipe([]), 'recipes/other': recipe([]),
      'submissions/s': submission(ids, target ? { kind: 'amendment', targetRecipeId: target } : {}),
    });
    await w.seedPhotos(ids, waiting('s', target));
    const onto = (id: string, exists: boolean) => w.commit(EDITOR, (b, at) => {
      if (exists) b.update(at(`recipes/${id}`), refs(ids)); else b.set(at(`recipes/${id}`), recipe(ids));
      ids.forEach((p) => b.update(at(`photoAssets/${p}`), publishTo(id)));
    });
    return { w, ids, onto };
  };

  test('from a new submission: only the recipe that submission becomes', async () => {
    const { onto } = await setUp('bind-new', null);
    await assertFails(onto('elsewhere', false));
    await assertFails(onto('other', true));
    await assertSucceeds(onto('s', false));
  });

  test('from an amendment: only the recipe it amends', async () => {
    const { onto } = await setUp('bind-amendment', 'r');
    await assertFails(onto('other', true));
    await assertFails(onto('s', false));
    await assertSucceeds(onto('r', true));
  });

  test('a recipe can\'t borrow another recipe\'s photo', async () => {
    const w = await world('borrow');
    const [id] = uuids(1);
    await w.seed({ 'recipes/r': recipe([id], 'circle'), 'recipes/other': recipe([]) });
    await w.seedPhotos([id], published('r', 'circle'));
    await assertFails(updateDoc(doc(w.as(EDITOR), 'recipes/other'), refs([id])));
    await assertFails(w.commit(EDITOR, (b, at) => {
      b.update(at('recipes/other'), refs([id]));
      b.update(at(`photoAssets/${id}`), publishTo('other'));
    }));
  });
});

// ── the app's functions ──

describe('through the app', () => {
  let w: World;
  const as = async <T>(u: User, run: () => Promise<T>) => { app.db = w.as(u); return run(); };
  const uploaded: CompressedPhoto = {
    contentType: 'image/webp',
    full: { blob: new Blob(), width: 1600, height: 1200, bytes: 900 }, thumb: { blob: new Blob(), width: 480, height: 360, bytes: 90 },
  } as CompressedPhoto;
  async function draftPhotos(n: number) {
    const ids = uuids(n);
    const db = w.as(ALICE);
    await Promise.all(ids.map((id) => setDoc(doc(db, 'photoAssets', id), draftPhotoRecord(ALICE.uid, id, { kind: 'recipe', stepId: null }, uploaded))));
    return ids;
  }
  const form = (ids?: string[], access: Access = 'public') => ({
    ...content, access, summary: '', flag: '', steps: steps(ids?.slice(3)), ...(ids ? { photoIds: ids.slice(0, 3) } : {}),
  });
  const me = { uid: ALICE.uid, email: ALICE.email };
  async function onlySubmission() {
    let id = '';
    await w.env.withSecurityRulesDisabled(async (ctx) => { id = (await getDocs(collection(ctx.firestore(), 'submissions'))).docs[0].id; });
    return id;
  }
  const publish = (id: string, access: Access, photoIds?: string[]) => as(EDITOR, () => publishSubmission({
    id, ...content, steps: steps(), access, submitter: 'Alice', ownerUid: ALICE.uid, ownerEmail: ALICE.email, blurb: '',
    ...(photoIds ? { photoIds } : {}),
  }));
  const edited = { editedOn: '2026-12-27', editedBy: 'Editor' };

  // Every photo is either published, listed by its recipe and as visible as
  // it, or readable by nobody but its owner and editors.
  async function expectConsistent() {
    await w.env.withSecurityRulesDisabled(async (ctx) => {
      const recipes = new Map((await getDocs(collection(ctx.firestore(), 'recipes'))).docs.map((d) => [d.id, d.data()]));
      for (const p of (await getDocs(collection(ctx.firestore(), 'photoAssets'))).docs) {
        const d = p.data();
        if (d.status !== 'published') { expect(d).toMatchObject({ access: 'owner', circleEmails: [] }); continue; }
        const r = recipes.get(d.recipeId)!;
        expect(r.photoAssetIds).toContain(p.id);
        expect({ access: d.access, circleEmails: d.circleEmails }).toEqual({ access: r.access, circleEmails: r.circleEmails });
      }
      for (const [id, r] of recipes) for (const p of r.photoAssetIds ?? []) {
        expect((await getDoc(doc(ctx.firestore(), 'photoAssets', p))).data()).toMatchObject({ status: 'published', recipeId: id });
      }
    });
  }
  const statuses = async (ids: string[]) =>
    [...new Set(await Promise.all(ids.map(async (id) => (await w.read(`photoAssets/${id}`))?.status)))];

  beforeAll(async () => { w = await world('app'); });
  beforeEach(async () => { await w.seedPeople(); });
  afterEach(async () => { await expectConsistent(); await w.env.clearFirestore(); });

  async function liveRecipe(n: number, access: Access = 'public') {
    const ids = uuids(n);
    await w.seed({ 'recipes/r': recipe(ids, access) });
    await w.seedPhotos(ids, published('r', access));
    return ids;
  }
  async function amendment(ids: string[], added: string[]) {
    await w.seed({ 'submissions/a': submission(ids, { kind: 'amendment', targetRecipeId: 'r' }) });
    await w.seedPhotos(added, waiting('a', 'r'));
  }
  const approve = () => as(EDITOR, () => applyAmendment('a', 'r', {
    ...content, access: 'public', steps: steps(), ...edited,
  }));

  test('from draft to submission to a published circle recipe, with 12 photos', async () => {
    const ids = await draftPhotos(12);
    await as(ALICE, () => createSubmission(me, 'Alice', form(ids, 'circle')));
    const id = await onlySubmission();
    expect(await statuses(ids)).toEqual(['submission']);
    await publish(id, 'circle');
    expect(await w.read(`recipes/${id}`)).toMatchObject({ ...refs(ids), circleEmails: CIRCLE });
    await assertSucceeds(getDoc(doc(w.as(BOB), 'photoAssets', ids[11])));
    await assertFails(getDoc(doc(w.as(EVE), 'photoAssets', ids[11])));
    await expect(publish(id, 'circle')).rejects.toThrow();
  });

  test('forms that know nothing of photos keep working, and keep the photos', async () => {
    await as(ALICE, () => createSubmission(me, 'Alice', form()));
    const plain = await onlySubmission();
    expect(await w.read(`submissions/${plain}`)).not.toHaveProperty('photoAssetIds');
    await as(EDITOR, () => amendSubmissionContent(plain, form()));
    await publish(plain, 'public');
    const ids = await liveRecipe(12);
    await as(EDITOR, () => amendRecipe('r', { ...content, title: 'Fixed', access: 'circle', submitter: 'Alice', steps: steps(), ...edited }));
    expect(await w.read('recipes/r')).toMatchObject({ title: 'Fixed', ...refs(ids), ...visibility('circle') });
  });

  test('a step removed by an editor takes its photo down with it', async () => {
    const ids = await liveRecipe(12);
    await as(EDITOR, () => amendRecipe('r', { ...content, access: 'public', submitter: 'Alice', steps: steps().slice(2), ...edited }));
    expect(await statuses([ids[3], ids[4]])).toEqual(['retired']);
    expect((await w.read('recipes/r'))?.photoAssetIds).toEqual([...ids.slice(0, 3), ...ids.slice(5)]);
  });

  test('revising, rejecting and discarding a submission retires what it leaves behind', async () => {
    const ids = await draftPhotos(3);
    await as(ALICE, () => createSubmission(me, 'Alice', form(ids.slice(0, 2))));
    const id = await onlySubmission();
    await as(EDITOR, () => requestRevision(id, 'Editor', 'Too dark', ''));
    await as(ALICE, () => resubmitSubmission(id, form([ids[1], ids[2]])));
    expect(await statuses([ids[0]])).toEqual(['retired']);
    expect(await statuses(ids.slice(1))).toEqual(['submission']);
    await expect(as(ALICE, () => resubmitSubmission(id, form([ids[0]])))).rejects.toThrow('no longer be used');
    await as(EDITOR, () => rejectSubmission(id, 'Editor', 'Still too dark', ''));
    await as(ALICE, () => discardSubmission(id));
    expect(await statuses(ids)).toEqual(['retired']);
  });

  test('photos an editor leaves out when approving are retired', async () => {
    const ids = uuids(2);
    await w.seed({ 'submissions/n': submission(ids) });
    await w.seedPhotos(ids, waiting('n'));
    await publish('n', 'public', [ids[0]]);
    expect(await statuses([ids[0]])).toEqual(['published']);
    expect(await statuses([ids[1]])).toEqual(['retired']);
  });

  test('an amendment that says nothing about photos leaves them alone', async () => {
    const ids = await liveRecipe(12);
    await w.seed({ 'submissions/a': withoutPhotoFields(submission([], { kind: 'amendment', targetRecipeId: 'r' })) });
    await approve();
    expect((await w.read('recipes/r'))?.photoAssetIds).toEqual(ids);
  });

  test('an amendment keeping one photo, dropping two and adding one', async () => {
    const [a, b, c] = await liveRecipe(3, 'circle');
    const [added] = uuids(1);
    await amendment([a, added], [added]);
    await approve();
    expect((await w.read('recipes/r'))?.photoAssetIds).toEqual([a, added]);
    expect(await statuses([b, c])).toEqual(['retired']);
    await assertSucceeds(getDoc(doc(w.as(BOB), 'photoAssets', added)));
  });

  test('an amendment replacing all 12 photos, which takes two commits', async () => {
    const old = await liveRecipe(12);
    const added = uuids(12);
    await amendment(added, added);
    await approve();
    expect(await w.read('recipes/r')).toMatchObject(refs(added));
    expect(await statuses(old)).toEqual(['retired']);
    expect(await w.read('submissions/a')).toBeUndefined();
  });

  test('approving does not bring back a photo removed in the meantime, even once cleaned up', async () => {
    const [a, b, c] = await liveRecipe(3);
    await amendment([a, b, c], []);
    await as(EDITOR, () => amendRecipe('r', { ...content, access: 'public', submitter: 'Alice', steps: steps(), photoIds: [a], ...edited }));
    await deleteDoc(doc(w.as(EDITOR), 'photoAssets', c));
    await approve();
    expect((await w.read('recipes/r'))?.photoAssetIds).toEqual([a]);
    expect(await statuses([b])).toEqual(['retired']);
  });

  test('discarding an amendment leaves the live recipe\'s photos up', async () => {
    const ids = await liveRecipe(2);
    const [added] = uuids(1);
    await amendment([...ids, added], [added]);
    await as(EDITOR, () => rejectSubmission('a', 'Editor', 'No', ''));
    await as(ALICE, () => discardSubmission('a'));
    expect(await statuses(ids)).toEqual(['published']);
    expect(await statuses([added])).toEqual(['retired']);
  });

  const report = {
    recipeId: 'r', recipeTitle: 'Caldo Verde', reporterUid: BOB.uid, reporterName: 'Bob', kind: 'other', reason: 'Wrong',
    status: 'open', createdAt: new Date(), closedAt: null, closedBy: '',
  };

  test('taking a reported recipe down retires all of its photos', async () => {
    const ids = await liveRecipe(12, 'circle');
    await w.seed({ 'reports/x': report, 'reports/y': report });
    await as(EDITOR, () => removeReportedRecipe('x', 'r', 'Editor'));
    expect(await w.read('recipes/r')).toBeUndefined();
    expect(await statuses(ids)).toEqual(['retired']);
    for (const id of ids) await assertFails(getDoc(doc(w.as(BOB), 'photoAssets', id)));
    const closed = await w.read('removedRecipes/r');
    expect(Object.keys(closed ?? {})).toEqual(['removedAt']);
    // Someone else had reported it too: that report can still be resolved.
    await as(EDITOR, () => removeReportedRecipe('y', 'r', 'Editor'));
    expect((await w.read('reports/y'))?.status).toBe('resolved');
    expect(await w.read('removedRecipes/r')).toEqual(closed);
  });

  // Left to chance, so each is tried a few times.
  test.each([1, 1, 1, 12, 12, 12])('two different reports about it can be handled at once, with %i photos', async (n) => {
    const ids = await liveRecipe(n, 'circle');
    await w.seed({ 'reports/x': report, 'reports/y': report });
    await as(EDITOR, () => Promise.all(['x', 'y'].map((id) => removeReportedRecipe(id, 'r', 'Editor'))));
    expect(await w.read('recipes/r')).toBeUndefined();
    expect(await statuses(ids)).toEqual(['retired']);
    for (const id of ['x', 'y']) expect((await w.read(`reports/${id}`))?.status).toBe('resolved');
  });

  test.each([1, 2, 3, 4, 5])('it can be taken down while another editor is removing some of its photos (%i)', async () => {
    const ids = await liveRecipe(12);
    await w.seed({ 'reports/x': report });
    // The other editor's change may come first, or find the recipe gone.
    const [down] = await as(EDITOR, () => Promise.allSettled([
      removeReportedRecipe('x', 'r', 'Editor'),
      amendRecipe('r', { ...content, access: 'public', submitter: 'Alice', steps: steps().slice(2), ...edited }),
    ]));
    expect(down).toMatchObject({ status: 'fulfilled' });
    expect(await w.read('recipes/r')).toBeUndefined();
    expect(await statuses(ids)).toEqual(['retired']);
  });

  test('a circle change reaches every photo of every circle recipe', async () => {
    const ids = await liveRecipe(12, 'circle');
    const [other] = uuids(1);
    await w.seed({ 'recipes/r2': recipe([other], 'circle') });
    await w.seedPhotos([other], published('r2', 'circle'));
    await as(ALICE, () => setMyCircleEmails(ALICE.uid, CIRCLE, [EVE.email]));
    for (const id of [...ids, other]) {
      await assertFails(getDoc(doc(w.as(BOB), 'photoAssets', id)));
      await assertSucceeds(getDoc(doc(w.as(EVE), 'photoAssets', id)));
    }
  });
});
