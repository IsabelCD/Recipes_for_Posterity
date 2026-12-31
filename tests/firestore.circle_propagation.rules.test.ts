// Photo Phase 4a: a recipe's `circleEmails` always matches its `access` and
// its owner's inner circle, whichever way either one changes. Run the same
// way as the other rule test files — via `npm run test:rules`.
//
// Unlike those, this file runs the app's own functions from src/lib, signed
// in as an ordinary client, because the guarantee is made by the functions
// and the rules together. Two modules are replaced: src/lib/firebase, so the
// functions talk to the emulator as whichever user a test chooses, and
// `runTransaction`, only to let a test fail or interleave with the nth one.
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection, doc, getDoc, getDocs, setDoc, updateDoc, writeBatch, type Firestore,
  type Transaction,
} from 'firebase/firestore';

const app = vi.hoisted(() => ({
  db: undefined as unknown,
  transactions: 0,
  // Called just before the nth transaction starts, and just before it commits.
  beforeStart: (async () => {}) as (n: number) => Promise<void>,
  beforeCommit: (async () => {}) as (n: number) => Promise<void>,
}));

vi.mock('../src/lib/firebase', () => ({ get db() { return app.db; } }));
vi.mock('firebase/firestore', async (original) => {
  const actual = await original<typeof import('firebase/firestore')>();
  return {
    ...actual,
    runTransaction: async (db: Firestore, body: (tx: Transaction) => Promise<unknown>) => {
      app.transactions += 1;
      const n = app.transactions;
      await app.beforeStart(n);
      return actual.runTransaction(db, async (tx) => {
        const result = await body(tx);
        await app.beforeCommit(n);
        return result;
      });
    },
  };
});

const { amendRecipe, queryCircleRecipes } = await import('../src/lib/recipesRepo');
const { applyAmendment, publishSubmission } = await import('../src/lib/submissionsRepo');
const { CircleChangedElsewhere, setMyCircleEmails } = await import('../src/lib/usersRepo');
const { removeReportedRecipe } = await import('../src/lib/reportsRepo');
// The same code loaded a second time: another device, which knows nothing of
// an edit running in this one.
vi.resetModules();
const otherDevice = await import('../src/lib/usersRepo');

const __dirname = dirname(fileURLToPath(import.meta.url));
const PROJECT_ID = 'demo-recipes-for-posterity-circle-propagation';
const [emulatorHost, emulatorPortStr] = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080').split(':');

const ALICE = { uid: 'alice-uid', email: 'alice@example.com' };
const BOB = { uid: 'bob-uid', email: 'bob@example.com' };
const CAROL = { uid: 'carol-uid', email: 'carol@example.com' };
const EDITOR = { uid: 'editor-uid', email: 'editor@example.com' };

let testEnv: RulesTestEnvironment;
const as = (u: { uid: string; email: string }) =>
  testEnv.authenticatedContext(u.uid, { email: u.email }).firestore() as unknown as Firestore;

// Runs app code as this user, then goes back to whoever was signed in.
async function signedInAs<T>(u: { uid: string; email: string }, run: () => Promise<T>): Promise<T> {
  const before = app.db;
  app.db = as(u);
  try { return await run(); } finally { app.db = before; }
}

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: readFileSync(resolve(__dirname, '../firestore.rules'), 'utf8'),
      host: emulatorHost,
      port: Number(emulatorPortStr),
    },
  });
});
afterAll(async () => { await testEnv.cleanup(); });
beforeEach(async () => {
  await seed('users', ALICE.uid, profile(ALICE.email, 'reader', [BOB.email]));
  await seed('users', BOB.uid, profile(BOB.email, 'reader', []));
  await seed('users', EDITOR.uid, profile(EDITOR.email, 'editor', []));
});
afterEach(async () => {
  app.transactions = 0;
  app.beforeStart = async () => {};
  app.beforeCommit = async () => {};
  await testEnv.clearFirestore();
});

const profile = (email: string, role: string, circleEmails: string[]) =>
  ({ displayName: email, email, role, createdAt: new Date(), circleEmails });
const steps = [{ id: 's1', text: 'Boil.', uses: [] }];
const content = {
  title: 'Caldo Verde', author: 'Rosa', nationality: 'Portuguese', meal: 'Starter', tastes: [], time: 40,
  difficulty: 1, portions: 6, source: '', notes: '', ingredients: [], steps, photos: [],
};
const recipe = (over: Record<string, unknown> = {}) => ({
  ...content, submitter: 'Alice', rating: 0, votes: 0, ratingSum: 0, date: '2026-09-02', blurb: '', comments: [],
  access: 'circle', ownerUid: ALICE.uid, ownerEmail: ALICE.email, circleEmails: [BOB.email], ...over,
});
const submission = (over: Record<string, unknown> = {}) => ({
  ...content, kind: 'new', targetRecipeId: null, ownerUid: ALICE.uid, ownerEmail: ALICE.email, submitter: 'Alice',
  status: 'pending', access: 'circle', summary: '', flag: '', reason: '', note: '', decidedBy: '', decidedAt: null,
  createdAt: new Date(), updatedAt: new Date(), ...over,
});

async function seed(path: string, id: string, data: Record<string, unknown>) {
  await testEnv.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(ctx.firestore(), path, id), data); });
}
async function stored(path: string, id: string) {
  let data: Record<string, unknown> | undefined;
  await testEnv.withSecurityRulesDisabled(async (ctx) => { data = (await getDoc(doc(ctx.firestore(), path, id))).data(); });
  return data;
}
async function allRecipes() {
  let out: Record<string, unknown>[] = [];
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    out = (await getDocs(collection(ctx.firestore(), 'recipes'))).docs.map((d) => ({ id: d.id, ...d.data() }));
  });
  return out;
}
const canRead = (u: { uid: string; email: string }, id: string) =>
  getDoc(doc(as(u), 'recipes', id)).then(() => true, () => false);
const circleRecipesOf = async (u: { uid: string; email: string }) =>
  (await signedInAs(u, () => queryCircleRecipes(u.email))).map((r) => r.id).sort();

const publish = (id: string, access: 'public' | 'circle' | 'owner') => signedInAs(EDITOR, () => publishSubmission({
  id, ...content, access, submitter: 'Alice', ownerUid: ALICE.uid, ownerEmail: ALICE.email, blurb: '',
}));
const editorAmend = (id: string, access: 'public' | 'circle' | 'owner') => signedInAs(EDITOR, () => amendRecipe(id, {
  ...content, access, submitter: 'Alice', editedOn: '2026-12-27', editedBy: 'Editor',
}));
// `shown` is the circle on the page being edited: the saved one, unless a test
// says the page was opened before that changed.
const editCircle = async (circle: string[], shown?: string[]) => {
  const page = shown ?? ((await stored('users', ALICE.uid))?.circleEmails as string[]);
  await signedInAs(ALICE, () => setMyCircleEmails(ALICE.uid, page, circle));
};
const report = (id: string, recipeId: string) => seed('reports', id, {
  recipeId, recipeTitle: 'Caldo Verde', reporterUid: BOB.uid, reporterName: 'Bob', kind: 'other', reason: 'Wrong',
  status: 'open', createdAt: new Date(), closedAt: null, closedBy: '',
});
const takeDown = async (id: string) => {
  await report('x', id);
  await signedInAs(EDITOR, () => removeReportedRecipe('x', id, 'Editor'));
};

describe('publishing a new recipe', () => {
  test('a circle recipe is readable by the owner\'s circle straight away, and by nobody else', async () => {
    await seed('submissions', 'sub1', submission());
    await publish('sub1', 'circle');
    const [r] = await allRecipes();
    expect(r.circleEmails).toEqual([BOB.email]);
    expect(await circleRecipesOf(BOB)).toEqual([r.id]);
    expect(await canRead(CAROL, r.id as string)).toBe(false);
  });

  test.each(['public', 'owner'] as const)('a %s recipe carries no circle', async (access) => {
    await seed('submissions', 'sub1', submission({ access }));
    await publish('sub1', access);
    const [r] = await allRecipes();
    expect(r.circleEmails).toEqual([]);
    expect(await canRead(BOB, r.id as string)).toBe(access === 'public');
  });

  test('the rules refuse a published recipe whose circle is not its owner\'s', async () => {
    const at = (id: string) => doc(as(EDITOR), 'recipes', id);
    await assertFails(setDoc(at('r'), recipe({ circleEmails: [] })));
    await assertFails(setDoc(at('r'), recipe({ circleEmails: [BOB.email, CAROL.email] })));
    await assertFails(setDoc(at('r'), recipe({ access: 'owner', circleEmails: [BOB.email] })));
    await assertSucceeds(setDoc(at('r'), recipe()));
  });
});

describe('an editor changing who can see a recipe', () => {
  const lists = { public: [], circle: [BOB.email], owner: [] };
  const pairs = (['public', 'circle', 'owner'] as const).flatMap((from) =>
    (['public', 'circle', 'owner'] as const).map((to) => [from, to] as const));

  test.each(pairs)('%s to %s', async (from, to) => {
    await seed('recipes', 'r', recipe({ access: from, circleEmails: lists[from] }));
    await editorAmend('r', to);
    expect(await stored('recipes', 'r')).toMatchObject({ access: to, circleEmails: lists[to] });
    expect(await canRead(BOB, 'r')).toBe(to !== 'owner');
    expect(await canRead(CAROL, 'r')).toBe(to === 'public');
    expect(await canRead(ALICE, 'r')).toBe(true);
  });

  test('the rules refuse a change of access that leaves the old circle behind', async () => {
    await seed('recipes', 'r', recipe());
    await assertFails(updateDoc(doc(as(EDITOR), 'recipes', 'r'), { access: 'owner' }));
    await assertFails(updateDoc(doc(as(EDITOR), 'recipes', 'r'), { circleEmails: [BOB.email, CAROL.email] }));
  });

  test('a circle recipe published before this fix gets its circle at the next amend', async () => {
    await seed('recipes', 'r', recipe({ circleEmails: [] }));
    await editorAmend('r', 'circle');
    expect(await canRead(BOB, 'r')).toBe(true);
  });

  test('a seeded recipe with no owner keeps the circle it has', async () => {
    await seed('recipes', 'r', recipe({ ownerUid: null, circleEmails: [CAROL.email] }));
    await editorAmend('r', 'circle');
    expect((await stored('recipes', 'r'))?.circleEmails).toEqual([CAROL.email]);
    await assertFails(updateDoc(doc(as(EDITOR), 'recipes', 'r'), { circleEmails: [] }));
  });
});

describe('approving an owner\'s amendment', () => {
  const apply = (access: 'public' | 'circle' | 'owner') => signedInAs(EDITOR, () => applyAmendment('a1', 'r', {
    ...content, title: 'Revised', access, editedOn: '2026-12-27', editedBy: 'Editor',
  }));

  test.each([
    ['public', 'owner', []], ['circle', 'owner', []], ['public', 'circle', [BOB.email]], ['circle', 'public', []],
  ] as const)('written while %s, applied once %s: the recipe keeps its current access', async (then, now, circleEmails) => {
    await seed('recipes', 'r', recipe({ access: now, circleEmails: [...circleEmails] }));
    await seed('submissions', 'a1', submission({ kind: 'amendment', targetRecipeId: 'r', access: then }));
    await apply(then);
    expect(await stored('recipes', 'r')).toMatchObject({ title: 'Revised', access: now, circleEmails });
    expect(await stored('submissions', 'a1')).toBeUndefined();
  });
});

describe('taking a recipe down', () => {
  test('works even if a recipe with the same id was taken down before', async () => {
    await seed('recipes', 'c1', recipe());
    await seed('removedRecipes', 'c1', { removedAt: new Date(0) });
    await takeDown('c1');
    expect(await stored('recipes', 'c1')).toBeUndefined();
    expect((await stored('reports', 'x'))?.status).toBe('resolved');
  });

  // Left to chance, so tried a few times.
  test.each([1, 2, 3, 4, 5])('two editors handling different reports about it at once both succeed (%i)', async () => {
    await seed('recipes', 'c1', recipe());
    for (const id of ['x', 'y']) await report(id, 'c1');
    app.db = as(EDITOR);
    await Promise.all(['x', 'y'].map((id) => removeReportedRecipe(id, 'c1', 'Editor')));
    expect(await stored('recipes', 'c1')).toBeUndefined();
    for (const id of ['x', 'y']) expect((await stored('reports', id))?.status).toBe('resolved');
  }, 30000);
});

describe('the owner changing their circle', () => {
  test('adding and removing reaches every circle recipe and no other', async () => {
    await seed('recipes', 'c1', recipe());
    await seed('recipes', 'c2', recipe());
    await seed('recipes', 'private', recipe({ access: 'owner', circleEmails: [] }));
    await editCircle([BOB.email, CAROL.email]);
    expect(await circleRecipesOf(CAROL)).toEqual(['c1', 'c2']);
    await editCircle([CAROL.email]);
    expect(await circleRecipesOf(BOB)).toEqual([]);
    expect(await circleRecipesOf(CAROL)).toEqual(['c1', 'c2']);
    expect(await canRead(CAROL, 'private')).toBe(false);
    expect((await stored('users', ALICE.uid))?.circleEmails).toEqual([CAROL.email]);
  });

  test('works for an owner with more recipes than one commit could check', async () => {
    const ids = Array.from({ length: 25 }, (_, i) => `c${i}`);
    await Promise.all(ids.map((id) => seed('recipes', id, recipe())));
    await editCircle([]);
    expect(await circleRecipesOf(BOB)).toEqual([]);
    expect((await allRecipes()).every((r) => (r.circleEmails as string[]).length === 0)).toBe(true);
  });

  test('the owner can only save their real circle, or take people out', async () => {
    await seed('recipes', 'r', recipe());
    const at = doc(as(ALICE), 'recipes', 'r');
    await assertFails(updateDoc(at, { circleEmails: [CAROL.email] }));
    await assertFails(updateDoc(at, { circleEmails: [BOB.email, BOB.email] }));
    await assertFails(updateDoc(at, { circleEmails: [BOB.email], access: 'public' }));
    await assertSucceeds(updateDoc(at, { circleEmails: [] }));
    await assertSucceeds(updateDoc(at, { circleEmails: [BOB.email] }));
  });

  // Three recipes: transaction 1 reads the saved circle, 2 to 4 take Bob out, 5
  // saves the profile, 6 to 8 are the last pass and 9 checks the result.
  test.each([1, 2, 3, 4, 5, 6, 7, 8, 9])('a removal interrupted at write %i is reported, and can be repeated', async (failing) => {
    for (const id of ['c1', 'c2', 'c3']) await seed('recipes', id, recipe());
    app.beforeStart = async (n) => { if (n === failing) throw new Error('connection lost'); };
    await expect(editCircle([])).rejects.toThrow('connection lost');

    const listed = ((await stored('users', ALICE.uid))?.circleEmails as string[]).includes(BOB.email);
    // Either Bob is still in the owner's list, or he has already lost
    // everything: never gone from the list while a recipe still lets him in.
    if (!listed) expect(await circleRecipesOf(BOB)).toEqual([]);
    expect(listed).toBe(failing <= 5);

    // Repeated from the same page, which still shows Bob.
    app.beforeStart = async () => {};
    await editCircle([], [BOB.email]);
    expect(await circleRecipesOf(BOB)).toEqual([]);
    for (const id of ['c1', 'c2', 'c3']) expect(await canRead(BOB, id)).toBe(false);
    expect((await stored('users', ALICE.uid))?.circleEmails).toEqual([]);
  });

  test('an interrupted addition can be repeated too, and never lets in anyone unlisted', async () => {
    for (const id of ['c1', 'c2']) await seed('recipes', id, recipe());
    // 2 and 3 have nobody to take out, 4 saves the profile, 5 updates c1.
    app.beforeStart = async (n) => { if (n === 6) throw new Error('connection lost'); };
    await expect(editCircle([BOB.email, CAROL.email])).rejects.toThrow('connection lost');
    expect((await stored('users', ALICE.uid))?.circleEmails).toEqual([BOB.email, CAROL.email]);
    app.beforeStart = async () => {};
    await editCircle([BOB.email, CAROL.email], [BOB.email]);
    expect(await circleRecipesOf(CAROL)).toEqual(['c1', 'c2']);
  });

  // With one recipe, transaction 2 takes Bob out of it and 3 saves the profile.
  describe.each([
    ['just before the profile is saved', 'beforeStart'], ['while the profile is being saved', 'beforeCommit'],
  ] as const)('something happening %s', (_when, hook) => {
    const once = (action: () => Promise<unknown>) => {
      let done = false;
      app[hook] = async (n) => { if (n === 3 && !done) { done = true; await action(); } };
    };

    test('a recipe published then does not keep the removed member', async () => {
      await seed('recipes', 'c1', recipe());
      await seed('submissions', 'sub1', submission());
      let publishedWith: unknown;
      once(async () => {
        await publish('sub1', 'circle');
        publishedWith = (await allRecipes()).find((r) => r.id !== 'c1')?.circleEmails;
      });
      await editCircle([]);
      // It really was published with Bob in it.
      expect(publishedWith).toEqual([BOB.email]);
      expect(await allRecipes()).toHaveLength(2);
      expect(await circleRecipesOf(BOB)).toEqual([]);
      for (const r of await allRecipes()) expect(await canRead(BOB, r.id as string)).toBe(false);
    });

    test('nor does a recipe an editor opens to the circle then', async () => {
      await seed('recipes', 'c1', recipe({ access: 'owner', circleEmails: [] }));
      once(() => editorAmend('c1', 'circle'));
      await editCircle([]);
      expect(await stored('recipes', 'c1')).toMatchObject({ access: 'circle', circleEmails: [] });
      expect(await canRead(BOB, 'c1')).toBe(false);
    });

    test('a recipe taken down then does not stop the edit', async () => {
      await seed('recipes', 'c1', recipe());
      once(() => takeDown('c1'));
      await editCircle([]);
      expect(await stored('recipes', 'c1')).toBeUndefined();
      expect((await stored('users', ALICE.uid))?.circleEmails).toEqual([]);
    });
  });

  describe('two edits at once', () => {
    // Bob and Carol both start in the circle; `during` runs once, just before
    // transaction n of removing Bob: 1 read, 2-3 narrow, 4 save, 5-6 last
    // pass, 7 check.
    const setUp = async (n: number, during: () => Promise<void>) => {
      await seed('users', ALICE.uid, profile(ALICE.email, 'reader', [BOB.email, CAROL.email]));
      for (const id of ['c1', 'c2']) await seed('recipes', id, recipe({ circleEmails: [BOB.email, CAROL.email] }));
      app.beforeStart = async (at) => { if (at === n) { app.beforeStart = async () => {}; await during(); } };
    };

    test('a second one in the same tab is refused until the first is done', async () => {
      let second: unknown;
      await setUp(3, async () => { second = await setMyCircleEmails(ALICE.uid, [BOB.email, CAROL.email], [BOB.email]).catch((e: Error) => e); });
      await editCircle([CAROL.email]);
      expect(String(second)).toContain('still being saved');
      expect(await circleRecipesOf(BOB)).toEqual([]);
      expect(await circleRecipesOf(CAROL)).toEqual(['c1', 'c2']);
      await editCircle([]);
      expect(await circleRecipesOf(CAROL)).toEqual([]);
    });

    // Another device, still showing Bob, saves its own list: Dave is new.
    test.each([2, 3, 4, 5, 6, 7])('one from another device before write %i is noticed, never reported as success', async (n) => {
      const theirs = [BOB.email, CAROL.email, 'dave@example.com'];
      await setUp(n, () => updateDoc(doc(as(ALICE), 'users', ALICE.uid), { circleEmails: theirs }));
      await expect(editCircle([CAROL.email])).rejects.toThrow('changed somewhere else');
      expect((await stored('users', ALICE.uid))?.circleEmails).toEqual(theirs);
      // Up to the start of the last pass, the recipes get what was saved there.
      if (n <= 5) expect(await circleRecipesOf({ uid: 'dave-uid', email: 'dave@example.com' })).toEqual(['c1', 'c2']);
      await editCircle([CAROL.email]);
      expect((await stored('users', ALICE.uid))?.circleEmails).toEqual([CAROL.email]);
      expect(await circleRecipesOf(BOB)).toEqual([]);
      expect(await circleRecipesOf(CAROL)).toEqual(['c1', 'c2']);
    });

    // Both devices show Bob and Carol, and both run the app's own code. This
    // one removes Bob; the other starts just before or during transaction n.
    const both = [BOB.email, CAROL.email];
    const outcome = (edit: Promise<void>) => edit.then(() => 'saved', (e: Error) => e.message);
    const theirEdits = [['adds Dave', [...both, 'dave@example.com']], ['removes Carol', [BOB.email]]] as const;
    const overlaps = theirEdits.flatMap(([what, theirs]) => [1, 2, 3, 4, 5, 6, 7].map((n) => [what, n, theirs] as const));

    async function expectOnlyOneSaved(mine: string, other: string, theirs: readonly string[]) {
      expect([mine, other].sort()).toEqual(['Your circle was changed somewhere else.', 'saved']);
      const saved = mine === 'saved' ? [CAROL.email] : [...theirs];
      expect((await stored('users', ALICE.uid))?.circleEmails).toEqual(saved);
      for (const u of [BOB, CAROL]) expect(await circleRecipesOf(u)).toEqual(saved.includes(u.email) ? ['c1', 'c2'] : []);
    }

    test.each(overlaps)('another device that %s before write %i of this one: only one is saved', async (_what, n, theirs) => {
      let other = 'never ran';
      await setUp(n, async () => { other = await outcome(otherDevice.setMyCircleEmails(ALICE.uid, both, [...theirs])); });
      const mine = await outcome(editCircle([CAROL.email], both));
      await expectOnlyOneSaved(mine, other, theirs);
    });

    // Left to chance, so tried five times each. The two wait for each other's
    // locks in the emulator, which can take longer than the usual limit.
    const rounds = theirEdits.flatMap(([what, theirs]) => [1, 2, 3, 4, 5].map((round) => [what, round, theirs] as const));
    test.each(rounds)('another device that %s at the very same time (%i): never are both saved', async (_what, _round, theirs) => {
      await setUp(0, async () => {});
      app.db = as(ALICE);
      const results = await Promise.all([
        outcome(setMyCircleEmails(ALICE.uid, both, [CAROL.email])),
        outcome(otherDevice.setMyCircleEmails(ALICE.uid, both, [...theirs])),
      ]);
      expect(results.filter((r) => r === 'saved').length, results.join(' / ')).toBeLessThanOrEqual(1);
      // Whoever was told their removal worked can rely on it.
      if (results[0] === 'saved') expect(await circleRecipesOf(BOB)).toEqual([]);
      if (results[1] === 'saved' && !theirs.includes(CAROL.email)) expect(await circleRecipesOf(CAROL)).toEqual([]);
    }, 30000);

    test('a page left open since before a removal can\'t bring the person back', async () => {
      await setUp(0, async () => {});
      await editCircle([CAROL.email]);
      const before = await allRecipes();
      await expect(editCircle([...both, 'dave@example.com'], both)).rejects.toBeInstanceOf(CircleChangedElsewhere);
      expect((await stored('users', ALICE.uid))?.circleEmails).toEqual([CAROL.email]);
      expect(await allRecipes()).toEqual(before);
      expect(await circleRecipesOf(BOB)).toEqual([]);
    });

    // The last pass is transaction 5 (c1) and 6 (c2).
    test.each(['beforeStart', 'beforeCommit'] as const)('an editor changing a recipe during the last pass (%s) does not fail it', async (hook) => {
      await setUp(0, async () => {});
      const once = (at: number, action: () => Promise<unknown>) => async (n: number) => {
        if (n === at) { app[hook] = async () => {}; await action(); }
      };
      app[hook] = once(5, () => editorAmend('c1', 'owner'));
      await editCircle([BOB.email, CAROL.email, EDITOR.email]);
      expect(await stored('recipes', 'c1')).toMatchObject({ access: 'owner', circleEmails: [] });
      expect((await stored('recipes', 'c2'))?.circleEmails).toEqual([BOB.email, CAROL.email, EDITOR.email]);
    });
  });

  test('saving the circle and a recipe in one commit is judged by the new circle', async () => {
    await seed('recipes', 'r', recipe());
    const both = (circleEmails: string[]) => {
      const db = as(ALICE);
      const batch = writeBatch(db);
      batch.update(doc(db, 'users', ALICE.uid), { circleEmails: [CAROL.email] });
      batch.update(doc(db, 'recipes', 'r'), { circleEmails });
      return batch.commit();
    };
    await assertFails(both([CAROL.email, BOB.email]));
    await assertSucceeds(both([CAROL.email]));
  });

  // One recipe: 1 reads, 2 narrows, 3 saves, 4 is the last pass, 5 checks.
  test.each([1, 2, 3, 4])('someone else signing in after transaction %i is never taken for success', async (n) => {
    await seed('recipes', 'c1', recipe());
    app.db = as(ALICE);
    app.beforeCommit = async (at) => { if (at === n) app.db = as(BOB); };
    await expect(setMyCircleEmails(ALICE.uid, [BOB.email], [])).rejects.toThrow();
    app.beforeCommit = async () => {};
    await editCircle([], [BOB.email]);
    expect(await circleRecipesOf(BOB)).toEqual([]);
  });

  test('an account from before circles existed counts as having an empty one', async () => {
    const { circleEmails, ...older } = profile(ALICE.email, 'reader', []);
    expect(circleEmails).toEqual([]);
    await seed('users', ALICE.uid, older);
    await seed('submissions', 'sub1', submission());
    await publish('sub1', 'circle');
    expect((await allRecipes())[0].circleEmails).toEqual([]);
  });

  test('it gives up with an error, still listing the member, if recipes keep changing', async () => {
    await seed('recipes', 'c1', recipe());
    let i = 0;
    app.beforeStart = async (n) => {
      if (n > 1 && n % 2 === 1) { i += 1; await seed('recipes', 'c1', recipe({ title: `Edit ${i}` })); }
    };
    await expect(editCircle([])).rejects.toThrow();
    expect((await stored('users', ALICE.uid))?.circleEmails).toEqual([BOB.email]);
  });
});
