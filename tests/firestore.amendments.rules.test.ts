// Phase 2c security-rules tests: owner-submitted amendments to published
// recipes. Run the same way as the other rule test files — via
// `npm run test:rules`, which wraps every file in `tests/` under one
// `firebase emulators:exec` invocation.
//
// Own emulator projectId, for the same reason as
// tests/firestore.submissions.rules.test.ts: vitest runs files concurrently,
// and each file's `afterEach` clears its own project.
//
// An amendment is a submission with `kind: 'amendment'` and a
// `targetRecipeId`. Approving one updates that existing recipe in place and
// deletes the submission, in one transaction — never a second recipe. Rules
// evaluate the recipe write and the submission delete independently, so the
// transaction tests below replay the exact operation set
// src/lib/submissionsRepo.ts's applyAmendment() issues.
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import {
  assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection, deleteDoc, doc, getDoc, getDocs, runTransaction, serverTimestamp, setDoc, updateDoc, writeBatch,
} from 'firebase/firestore';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PROJECT_ID = 'demo-recipes-for-posterity-amendments';

const [emulatorHost, emulatorPortStr] = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080').split(':');
const FIRESTORE_PORT = Number(emulatorPortStr);

const ALICE_UID = 'alice-uid';
const ALICE_EMAIL = 'alice@example.com';
const BOB_UID = 'bob-uid';
const BOB_EMAIL = 'bob@example.com';
const EDITOR_UID = 'editor-uid';
const EDITOR_EMAIL = 'editor@example.com';

const step = (id: string, text: string) => ({ id, text, uses: [] });

// A published recipe, shaped like what publishSubmission() writes.
function recipeDoc(overrides: Record<string, unknown> = {}) {
  return {
    title: 'Caldo Verde', author: 'Rosa Marques', submitter: 'Alice', nationality: 'Portuguese',
    meal: 'Starter', tastes: ['Umami'], time: 40, difficulty: 1, rating: 0, votes: 0, ratingSum: 0,
    date: '2026-09-02', portions: 6, source: '', blurb: 'A soup.', notes: '',
    ingredients: [{ q: 750, u: 'g', n: 'potatoes' }],
    steps: [step('s1', 'Boil the potatoes.')], photos: [], comments: [],
    access: 'public', ownerUid: ALICE_UID, ownerEmail: ALICE_EMAIL, circleEmails: [],
    ...overrides,
  };
}

// A well-formed submission document — a new recipe by default.
function submissionDoc(overrides: Record<string, unknown> = {}) {
  return {
    kind: 'new', targetRecipeId: null,
    ownerUid: ALICE_UID, ownerEmail: ALICE_EMAIL, submitter: 'Alice', status: 'pending',
    title: 'Caldo Verde', author: 'Rosa Marques', nationality: 'Portuguese', meal: 'Starter',
    tastes: ['Umami'], time: 40, difficulty: 1, portions: 6, source: '',
    notes: '', access: 'public',
    ingredients: [{ q: 750, u: 'g', n: 'potatoes' }],
    steps: [step('s1', 'Boil the potatoes.')],
    photos: [], summary: '1 ingredient and 1 step.', flag: '',
    reason: '', note: '', decidedBy: '', decidedAt: null,
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    ...overrides,
  };
}

function amendmentDoc(target: string, overrides: Record<string, unknown> = {}) {
  return submissionDoc({ kind: 'amendment', targetRecipeId: target, ...overrides });
}

// What approving an amendment writes onto the recipe (AmendmentContent plus
// editedOn/editedBy in src/lib/submissionsRepo.ts).
function amendedContent(overrides: Record<string, unknown> = {}) {
  return {
    title: 'Caldo Verde (revised)', author: 'Rosa Marques', nationality: 'Portuguese', meal: 'Starter',
    tastes: ['Umami'], time: 45, difficulty: 1, portions: 6, source: '', notes: 'Use waxy potatoes.',
    access: 'public', ingredients: [{ q: 800, u: 'g', n: 'potatoes' }],
    steps: [step('s1', 'Boil the potatoes until soft.')], photos: [],
    editedOn: '2026-11-01', editedBy: 'Editor Whitcombe',
    ...overrides,
  };
}

let testEnv: RulesTestEnvironment;

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: readFileSync(resolve(__dirname, '../firestore.rules'), 'utf8'),
      host: emulatorHost,
      port: FIRESTORE_PORT,
    },
  });
});

afterAll(async () => {
  await testEnv.cleanup();
});

afterEach(async () => {
  await testEnv.clearFirestore();
});

async function seed(path: string, id: string, data: Record<string, unknown>) {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), path, id), data);
  });
}
const seedRecipe = (id: string, overrides: Record<string, unknown> = {}) => seed('recipes', id, recipeDoc(overrides));
const seedSubmission = (id: string, data: Record<string, unknown>) => seed('submissions', id, data);
const seedEditor = () => seed('users', EDITOR_UID, {
  displayName: 'Editor', email: EDITOR_EMAIL, role: 'editor', createdAt: new Date(),
});

const asAlice = () => testEnv.authenticatedContext(ALICE_UID, { email: ALICE_EMAIL }).firestore();
const asBob = () => testEnv.authenticatedContext(BOB_UID, { email: BOB_EMAIL }).firestore();
const asEditor = () => testEnv.authenticatedContext(EDITOR_UID, { email: EDITOR_EMAIL }).firestore();

async function readRecipe(id: string) {
  let data: Record<string, unknown> | undefined;
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    data = (await getDoc(doc(ctx.firestore(), 'recipes', id))).data();
  });
  return data;
}
async function recipeIds(): Promise<string[]> {
  let ids: string[] = [];
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    ids = (await getDocs(collection(ctx.firestore(), 'recipes'))).docs.map((d) => d.id).sort();
  });
  return ids;
}
async function submissionExists(id: string): Promise<boolean> {
  let exists = false;
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    exists = (await getDoc(doc(ctx.firestore(), 'submissions', id))).exists();
  });
  return exists;
}

// applyAmendment()'s operation set, minus its application-level checks.
function applyAmendmentTx(db: ReturnType<typeof asEditor>, subId: string, recipeId: string, content: Record<string, unknown>) {
  return runTransaction(db, async (tx) => {
    const subRef = doc(db, 'submissions', subId);
    const recipeRef = doc(db, 'recipes', recipeId);
    await tx.get(subRef);
    await tx.get(recipeRef);
    tx.update(recipeRef, content);
    tx.delete(subRef);
  });
}

describe('firestore.rules — amendments: creating one', () => {
  test('1. the owner of a published recipe can create an amendment to it', async () => {
    await seedRecipe('r1');
    await assertSucceeds(setDoc(doc(asAlice(), 'submissions', 'a1'), amendmentDoc('r1')));
  });

  test('2. a user cannot create an amendment to another user\'s recipe', async () => {
    await seedRecipe('r1'); // Alice's
    await assertFails(setDoc(doc(asBob(), 'submissions', 'a1'), amendmentDoc('r1', { ownerUid: BOB_UID, ownerEmail: BOB_EMAIL })));
  });

  test('2b. nor can the owner point an amendment at someone else\'s recipe', async () => {
    await seedRecipe('bobs', { ownerUid: BOB_UID, ownerEmail: BOB_EMAIL });
    await assertFails(setDoc(doc(asAlice(), 'submissions', 'a1'), amendmentDoc('bobs')));
  });

  test('2c. a seeded recipe with no owner cannot be amended by anyone', async () => {
    await seedRecipe('seeded', { ownerUid: null, ownerEmail: '' });
    await assertFails(setDoc(doc(asAlice(), 'submissions', 'a1'), amendmentDoc('seeded')));
  });

  test('2d. an amendment must target a recipe that exists', async () => {
    await assertFails(setDoc(doc(asAlice(), 'submissions', 'a1'), amendmentDoc('does-not-exist')));
  });

  test('2e. an amendment needs a real targetRecipeId', async () => {
    await seedRecipe('r1');
    await assertFails(setDoc(doc(asAlice(), 'submissions', 'a1'), submissionDoc({ kind: 'amendment', targetRecipeId: null })));
    await assertFails(setDoc(doc(asAlice(), 'submissions', 'a2'), amendmentDoc('')));
    const { targetRecipeId: _omit, ...noTarget } = amendmentDoc('r1');
    void _omit;
    await assertFails(setDoc(doc(asAlice(), 'submissions', 'a3'), noTarget));
  });

  test('2f. a new-recipe submission cannot carry a target, and an unknown kind is refused', async () => {
    await seedRecipe('r1');
    await assertFails(setDoc(doc(asAlice(), 'submissions', 'n1'), submissionDoc({ kind: 'new', targetRecipeId: 'r1' })));
    await assertFails(setDoc(doc(asAlice(), 'submissions', 'n2'), submissionDoc({ kind: 'rewrite', targetRecipeId: 'r1' })));
  });

  test('2g. an amendment cannot start with a different access than the live recipe', async () => {
    await seedRecipe('r1', { access: 'public' });
    await assertFails(setDoc(doc(asAlice(), 'submissions', 'a1'), amendmentDoc('r1', { access: 'owner' })));
    await assertFails(setDoc(doc(asAlice(), 'submissions', 'a2'), amendmentDoc('r1', { access: 'circle' })));
  });

  test('9a. a new-recipe submission is still accepted, with or without the new fields (backward compatible)', async () => {
    const { kind: _k, targetRecipeId: _t, ...legacyShape } = submissionDoc();
    void _k; void _t;
    await assertSucceeds(setDoc(doc(asAlice(), 'submissions', 'legacy'), legacyShape));
    await assertSucceeds(setDoc(doc(asAlice(), 'submissions', 'explicit'), submissionDoc()));
  });
});

describe('firestore.rules — amendments: the live recipe is never touched directly', () => {
  test('3. the published recipe is unchanged while an amendment is pending', async () => {
    await seedRecipe('r1');
    const before = await readRecipe('r1');
    await assertSucceeds(setDoc(doc(asAlice(), 'submissions', 'a1'), amendmentDoc('r1', { title: 'Totally different' })));
    expect(await readRecipe('r1')).toEqual(before);
    expect(await recipeIds()).toEqual(['r1']);
  });

  test('10. the owner cannot write the published recipe directly', async () => {
    await seedRecipe('r1');
    const db = asAlice();
    await assertFails(updateDoc(doc(db, 'recipes', 'r1'), { title: 'Mine now' }));
    await assertFails(updateDoc(doc(db, 'recipes', 'r1'), { steps: [step('s1', 'Rewritten.')] }));
    await assertFails(updateDoc(doc(db, 'recipes', 'r1'), { access: 'owner' }));
    await assertFails(updateDoc(doc(db, 'recipes', 'r1'), { photos: ['x'] }));
    await assertFails(updateDoc(doc(db, 'recipes', 'r1'), amendedContent()));
    await assertFails(deleteDoc(doc(db, 'recipes', 'r1')));
    expect((await readRecipe('r1'))?.title).toBe('Caldo Verde');
  });

  test('10b. nobody else can either', async () => {
    await seedRecipe('r1');
    await assertFails(updateDoc(doc(asBob(), 'recipes', 'r1'), { title: 'Hijacked' }));
    await assertFails(updateDoc(doc(asBob(), 'recipes', 'r1'), amendedContent()));
  });
});

describe('firestore.rules — amendments: revision, resubmission, rejection', () => {
  test('4. an editor can request revision of an amendment', async () => {
    await seedEditor();
    await seedRecipe('r1');
    await seedSubmission('a1', amendmentDoc('r1', { createdAt: new Date(), updatedAt: new Date() }));
    await assertSucceeds(updateDoc(doc(asEditor(), 'submissions', 'a1'), {
      status: 'needs_revision', reason: 'Quantities incomplete', note: 'Add the salt amount.',
      decidedBy: 'Editor Whitcombe', decidedAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }));
  });

  test('5. the owner can revise and resubmit their own needs_revision amendment', async () => {
    await seedRecipe('r1');
    await seedSubmission('a1', amendmentDoc('r1', { status: 'needs_revision', reason: 'Quantities incomplete' }));
    await assertSucceeds(updateDoc(doc(asAlice(), 'submissions', 'a1'), {
      title: 'Caldo Verde (revised)', notes: 'More detail.', status: 'pending', updatedAt: serverTimestamp(),
    }));
  });

  test('5b. only their own, and only while it is needs_revision', async () => {
    await seedRecipe('r1');
    await seedSubmission('pending', amendmentDoc('r1', { status: 'pending' }));
    await seedSubmission('revision', amendmentDoc('r1', { status: 'needs_revision' }));
    await assertFails(updateDoc(doc(asAlice(), 'submissions', 'pending'), { title: 'Sneaky', status: 'pending', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(asBob(), 'submissions', 'revision'), { status: 'pending', updatedAt: serverTimestamp() }));
  });

  test('5c. resubmitting cannot change the amendment\'s kind, its target, or its access', async () => {
    await seedRecipe('r1');
    await seedRecipe('bobs', { ownerUid: BOB_UID, ownerEmail: BOB_EMAIL });
    await seedSubmission('a1', amendmentDoc('r1', { status: 'needs_revision' }));
    const db = asAlice();
    const resubmit = (extra: Record<string, unknown>) => updateDoc(doc(db, 'submissions', 'a1'), { status: 'pending', updatedAt: serverTimestamp(), ...extra });
    await assertFails(resubmit({ kind: 'new' }));
    await assertFails(resubmit({ kind: 'new', targetRecipeId: null }));
    await assertFails(resubmit({ targetRecipeId: 'bobs' }));
    await assertFails(resubmit({ targetRecipeId: null }));
    await assertFails(resubmit({ access: 'owner' }));
    await assertSucceeds(resubmit({ title: 'Still fine' }));
  });

  test('5d. a new submission cannot be turned into an amendment (or the reverse) after creation', async () => {
    await seedRecipe('r1');
    await seedSubmission('n1', submissionDoc({ status: 'needs_revision' }));
    await assertFails(updateDoc(doc(asAlice(), 'submissions', 'n1'), {
      kind: 'amendment', targetRecipeId: 'r1', status: 'pending', updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(asAlice(), 'submissions', 'n1'), {
      targetRecipeId: 'r1', status: 'pending', updatedAt: serverTimestamp(),
    }));
  });

  test('5e. a resubmit cannot rewrite the moderation trail or identity', async () => {
    await seedRecipe('r1');
    await seedSubmission('a1', amendmentDoc('r1', { status: 'needs_revision', reason: 'Quantities incomplete', decidedBy: 'Editor Whitcombe' }));
    const db = asAlice();
    const resubmit = (extra: Record<string, unknown>) => updateDoc(doc(db, 'submissions', 'a1'), { status: 'pending', updatedAt: serverTimestamp(), ...extra });
    await assertFails(resubmit({ reason: '' }));
    await assertFails(resubmit({ decidedBy: 'Alice' }));
    await assertFails(resubmit({ note: 'all good' }));
    await assertFails(resubmit({ createdAt: new Date() }));
    await assertFails(resubmit({ extraField: 1 }));
    await assertFails(resubmit({ ownerUid: BOB_UID }));
  });

  test('6. an editor can reject an amendment, and the owner can then discard it', async () => {
    await seedEditor();
    await seedRecipe('r1');
    await seedSubmission('a1', amendmentDoc('r1', { createdAt: new Date(), updatedAt: new Date() }));
    await assertSucceeds(updateDoc(doc(asEditor(), 'submissions', 'a1'), {
      status: 'rejected', reason: 'Not a recipe', note: 'No.',
      decidedBy: 'Editor Whitcombe', decidedAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }));
    await assertSucceeds(deleteDoc(doc(asAlice(), 'submissions', 'a1')));
    expect((await readRecipe('r1'))?.title).toBe('Caldo Verde');
  });

  test('6b. an editor cannot change an amendment\'s kind or target while deciding or correcting it', async () => {
    await seedEditor();
    await seedRecipe('r1');
    await seedRecipe('other');
    await seedSubmission('a1', amendmentDoc('r1', { createdAt: new Date(), updatedAt: new Date() }));
    const db = asEditor();
    await assertFails(updateDoc(doc(db, 'submissions', 'a1'), { kind: 'new', title: 'x', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(db, 'submissions', 'a1'), { targetRecipeId: 'other', title: 'x', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(db, 'submissions', 'a1'), {
      kind: 'new', targetRecipeId: null, status: 'needs_revision', reason: 'r',
      decidedAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }));
    // A plain content correction, kind and target untouched, still works.
    await assertSucceeds(updateDoc(doc(db, 'submissions', 'a1'), { title: 'Corrected', updatedAt: serverTimestamp() }));
  });
});

describe('firestore.rules — amendments: approval', () => {
  test('7 & 8. an editor approving updates the EXISTING recipe and removes the amendment, creating nothing', async () => {
    await seedEditor();
    await seedRecipe('r1');
    await seedSubmission('a1', amendmentDoc('r1', { createdAt: new Date(), updatedAt: new Date() }));
    const before = await recipeIds();
    await assertSucceeds(applyAmendmentTx(asEditor(), 'a1', 'r1', amendedContent()));

    // Same recipe id, no new recipe, new content, ownership untouched.
    expect(await recipeIds()).toEqual(before);
    const after = await readRecipe('r1');
    expect(after?.title).toBe('Caldo Verde (revised)');
    expect(after?.steps).toEqual([step('s1', 'Boil the potatoes until soft.')]);
    expect(after?.editedBy).toBe('Editor Whitcombe');
    expect(after?.ownerUid).toBe(ALICE_UID);
    expect(after?.rating).toBe(0);
    expect(await submissionExists('a1')).toBe(false);
  });

  test('7b. the same transaction by anyone but an editor is refused, and nothing changes', async () => {
    await seedRecipe('r1');
    await seedSubmission('a1', amendmentDoc('r1', { createdAt: new Date(), updatedAt: new Date() }));
    const before = await readRecipe('r1');
    await assertFails(applyAmendmentTx(asAlice(), 'a1', 'r1', amendedContent()));
    await assertFails(applyAmendmentTx(asBob(), 'a1', 'r1', amendedContent()));
    expect(await readRecipe('r1')).toEqual(before);
    expect(await submissionExists('a1')).toBe(true);
  });

  test('7c. approval cannot reassign the recipe or touch its ratings', async () => {
    await seedEditor();
    await seedRecipe('r1');
    await seedSubmission('a1', amendmentDoc('r1', { createdAt: new Date(), updatedAt: new Date() }));
    await assertFails(applyAmendmentTx(asEditor(), 'a1', 'r1', amendedContent({ ownerUid: BOB_UID })));
    await assertFails(applyAmendmentTx(asEditor(), 'a1', 'r1', amendedContent({ rating: 5, votes: 100 })));
    await assertFails(applyAmendmentTx(asEditor(), 'a1', 'r1', amendedContent({ circleEmails: ['x@example.com'] })));
    expect((await readRecipe('r1'))?.ownerUid).toBe(ALICE_UID);
  });

  test('9. approving a NEW-recipe submission still creates a new recipe with a new id', async () => {
    await seedEditor();
    await seedRecipe('existing');
    await seedSubmission('n1', submissionDoc({ createdAt: new Date(), updatedAt: new Date() }));
    const db = asEditor();
    const batch = writeBatch(db);
    const newRef = doc(collection(db, 'recipes'));
    batch.set(newRef, recipeDoc({ title: 'Brand new' }));
    batch.delete(doc(db, 'submissions', 'n1'));
    await assertSucceeds(batch.commit());

    const ids = await recipeIds();
    expect(ids).toHaveLength(2);
    expect(ids).toContain('existing');
    expect(newRef.id).not.toBe('existing');
    expect(ids).toContain(newRef.id);
    expect(await submissionExists('n1')).toBe(false);
  });
});
