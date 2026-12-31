// Centralized Firestore access for the users/{uid} collection: a signed-in
// user's own profile (today just the inner-circle list — nothing in the
// UI edits displayName yet, though firestore.rules' update rule allows it
// too) and an editor's account-role management (find an account by email,
// list current editors, promote/demote). Mirrors the other *Repo.ts
// files' one-collection-per-concern convention.
import {
  collection, doc, getDocs, getDocsFromServer, query, runTransaction, Timestamp, updateDoc, where, type Transaction,
} from 'firebase/firestore';
import { db } from './firebase';
import { isDenied, settleRecipePhotos, type RecipePhotos } from './photoAssets';
import type { EditorAccount, Role } from '../types';

const USERS_COLLECTION = 'users';
const RECIPES_COLLECTION = 'recipes';
const SUBMISSIONS_COLLECTION = 'submissions';
const CIRCLE_ATTEMPTS = 5;

function toEditorAccount(uid: string, data: Record<string, unknown>): EditorAccount {
  return {
    uid,
    displayName: typeof data.displayName === 'string' ? data.displayName : '',
    email: typeof data.email === 'string' ? data.email : '',
    role: data.role === 'editor' ? 'editor' : 'reader',
    createdAt: data.createdAt instanceof Timestamp ? data.createdAt.toDate().toISOString().slice(0, 10) : '',
  };
}

// Editor-only (see firestore.rules' users/{userId} `list` rule): find the
// one account signed up with this email, to promote or demote it. Not a
// security boundary in itself — the actual role change is gated by
// firestore.rules' isEditorRoleChange(), which re-checks isEditor() and
// exactly-role-field-moves independently of whatever this lookup found.
export async function findUserByEmail(email: string): Promise<EditorAccount | null> {
  const snap = await getDocs(query(collection(db, USERS_COLLECTION), where('email', '==', email)));
  if (snap.empty) return null;
  const d = snap.docs[0];
  return toEditorAccount(d.id, d.data());
}

// Editor-only: every account currently holding the editor role, for the
// Admin page's "Editors" list.
export async function queryEditors(): Promise<EditorAccount[]> {
  const snap = await getDocs(query(collection(db, USERS_COLLECTION), where('role', '==', 'editor')));
  return snap.docs.map((d) => toEditorAccount(d.id, d.data()));
}

// Promotes or demotes an account by uid. firestore.rules' users/{userId}
// update rule only allows this for a caller who isEditor(), moving
// nothing but the role field, and never on the caller's own document —
// see isEditorRoleChange().
export async function setUserRole(uid: string, role: Role): Promise<void> {
  await updateDoc(doc(db, USERS_COLLECTION, uid), { role });
}

// Raised when a recipe appeared or changed while a circle edit was running.
class CircleChangedMeanwhile extends Error {}

// Raised when the circle being edited isn't the saved one any more.
export class CircleChangedElsewhere extends Error {
  constructor() { super('Your circle was changed somewhere else.'); }
}

const sameCircle = (a: string[], b: string[]) => a.length === b.length && a.every((e, i) => e === b[i]);

type CircleCopy = Partial<RecipePhotos>;

// One of the caller's own documents, or null once it is gone (see isDenied).
async function readOwn(tx: Transaction, name: string, id: string): Promise<CircleCopy | null> {
  try {
    return ((await tx.get(doc(db, name, id))).data() as CircleCopy | undefined) ?? null;
  } catch (e) {
    if (isDenied(e)) return null;
    throw e;
  }
}

// Unlike readOwn, fails if refused. A profile is never deleted, so that means
// its owner is no longer signed in, not that the circle is empty.
const savedCircle = async (tx: Transaction, uid: string) =>
  ((await tx.get(doc(db, USERS_COLLECTION, uid))).data() as CircleCopy | undefined)?.circleEmails ?? [];

const ownDocs = (name: string, uid: string) =>
  getDocsFromServer(query(collection(db, name), where('ownerUid', '==', uid)));

// Runs a step again if something it relied on changed under it. A document
// deleted, or taken out of the circle, between being read and the commit is
// refused by the rules, so a denial can mean that too.
async function retrying(step: () => Promise<void>): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    try { return await step(); } catch (e) {
      if (attempt === CIRCLE_ATTEMPTS || !(e instanceof CircleChangedMeanwhile || isDenied(e))) throw e;
    }
  }
}

// Sets one of the caller's circle recipes' `circleEmails`, and that of every
// photo on it, to whatever `next` makes of the current list. Does nothing if
// the recipe is gone, is no longer a circle recipe, or already matches.
async function updateRecipeCircle(
  id: string, next: (current: string[], tx: Transaction) => string[] | Promise<string[]>,
): Promise<void> {
  await runTransaction(db, async (tx) => {
    const data = await readOwn(tx, RECIPES_COLLECTION, id);
    if (data?.access !== 'circle') return;
    const current = data.circleEmails ?? [];
    const circleEmails = await next(current, tx);
    if (sameCircle(current, circleEmails)) return;
    const before: RecipePhotos = { access: 'circle', circleEmails: current, photoAssetIds: data.photoAssetIds };
    settleRecipePhotos(tx, id, before, { ...before, circleEmails });
    tx.update(doc(db, RECIPES_COLLECTION, id), { circleEmails });
  });
}

// Steps 1 and 2 below. Saves nothing if the saved circle is no longer `base`.
async function narrowAndSave(uid: string, base: string[], circleEmails: string[]): Promise<void> {
  await retrying(async () => {
    const [recipes, submissions] = await Promise.all([
      ownDocs(RECIPES_COLLECTION, uid), ownDocs(SUBMISSIONS_COLLECTION, uid),
    ]);
    for (const r of recipes.docs) {
      await updateRecipeCircle(r.id, (current) => current.filter((e) => circleEmails.includes(e)));
    }
    await runTransaction(db, async (tx) => {
      if (!sameCircle(await savedCircle(tx, uid), base)) return;
      const [liveRecipes, liveSubmissions] = await Promise.all([
        Promise.all(recipes.docs.map((d) => readOwn(tx, RECIPES_COLLECTION, d.id))),
        Promise.all(submissions.docs.map((d) => readOwn(tx, SUBMISSIONS_COLLECTION, d.id))),
      ]);
      const stale = liveRecipes.some((r) => r?.access === 'circle'
        && (r.circleEmails ?? []).some((e) => !circleEmails.includes(e)));
      if (stale || liveSubmissions.includes(null)) throw new CircleChangedMeanwhile();
      tx.update(doc(db, USERS_COLLECTION, uid), { circleEmails });
    });
  });
}

let editingCircle = false;

// Persists a signed-in user's inner circle, and brings every one of their
// circle recipes in line with it. A recipe's `circleEmails` is a copy (so
// Firestore can query "recipes visible to me" with a plain array-contains —
// see recipesRepo.ts's queryCircleRecipes), so this is a fan-out: one commit
// per recipe and its photos, which firestore.rules only accepts together.
//
// The order is what makes it safe to interrupt and to repeat:
//   1. Whoever is being removed is taken out of every recipe.
//   2. Only then is the profile saved. Until that happens the person is still
//      listed there, so a failure never looks like a finished removal.
//   3. Every recipe is given the circle as saved, which adds whoever is new.
// It resolves only once all three are done. If step 3 fails the new circle is
// saved but the caller is told it isn't finished, and repeating it finishes.
//
// Something can also be published between steps 1 and 2, copying the circle
// from before the change. Step 2 therefore reads every recipe and submission
// the owner has: publishing deletes the submission and an editor's change
// rewrites the recipe, so either one is noticed there and the edit starts
// again. Step 3 looks for recipes afresh, for one submitted and published in
// that same moment. Anything published later copies the new circle.
//
// `circleEmails` is a whole list, worked out from the one the page was showing
// (`shown`), so saving it over any other list would undo someone's change. It
// is refused unless `shown` is still what is saved, or the list being saved
// already is, which is an unfinished edit being repeated. A second edit in this
// tab is refused while the first runs, and of two different ones from other
// tabs or devices only one can succeed.
export async function setMyCircleEmails(uid: string, shown: string[], circleEmails: string[]): Promise<void> {
  if (editingCircle) throw new Error('Another change to your circle is still being saved.');
  editingCircle = true;
  try {
    const readCircle = () => runTransaction(db, (tx) => savedCircle(tx, uid));
    const saved = await readCircle();
    if (!sameCircle(saved, shown) && !sameCircle(saved, circleEmails)) throw new CircleChangedElsewhere();
    await narrowAndSave(uid, saved, circleEmails);
    await retrying(async () => {
      for (const r of (await ownDocs(RECIPES_COLLECTION, uid)).docs) {
        await updateRecipeCircle(r.id, (_current, tx) => savedCircle(tx, uid));
      }
    });
    if (!sameCircle(await readCircle(), circleEmails)) throw new CircleChangedElsewhere();
  } finally {
    editingCircle = false;
  }
}
