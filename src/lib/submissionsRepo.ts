// Centralized Firestore access for the submission/publishing workflow —
// mirrors src/lib/recipesRepo.ts's shape so every caller (create, resubmit,
// discard, the editor's moderation actions, and the auth-driven refresh in
// AppStateContext.tsx) goes through one place rather than repeating query
// or transaction logic. See firestore.rules for the access rules these
// queries are shaped to satisfy — especially the note on list-query
// provability under `match /submissions/{submissionId}`.
import {
  collection, doc, getDocs, query, runTransaction, serverTimestamp, Timestamp, updateDoc, where,
} from 'firebase/firestore';
import { db } from './firebase';
import type { FirestoreRecipeData, FirestoreRecipeStep } from './firestoreRecipes';
import {
  approvablePhotos, PHOTO_LIMITS, photosToSettle, refsFor, settleRecipePhotos, settleSubmissionPhotos, withdrawPhotos,
  withoutPhotos, type PhotoRefs,
} from './photoAssets';
import { assertUniqueStepIds, normalizeStoredSteps } from './recipeSteps';
import { circleFor, type RecipeAmendment } from './recipesRepo';
import type {
  Access, Ingredient, PendingSubmission, RecipeStep, RejectedSubmission, Submission, SubmissionKind,
  SubmissionStatus,
} from '../types';

const SUBMISSIONS_COLLECTION = 'submissions';
const RECIPES_COLLECTION = 'recipes';

interface FirestoreSubmissionData {
  // Both absent on submissions written before amendments existed — read as
  // kind 'new', no target. New writes always set both; 'amendment' targets
  // an existing published recipe owned by `ownerUid` (enforced by
  // firestore.rules) and is applied to that same recipe id on approval.
  kind?: SubmissionKind;
  targetRecipeId?: string | null;
  ownerUid: string;
  ownerEmail: string;
  submitter: string;
  status: SubmissionStatus;
  title: string;
  author: string;
  nationality: string;
  meal: string;
  tastes: string[];
  time: number;
  difficulty: number;
  portions: number;
  source: string;
  notes: string;
  access: Access;
  ingredients: Ingredient[];
  steps: FirestoreRecipeStep[];
  photos: string[];
  // Both absent unless the submission was written by a form that deals in
  // uploaded photos — see PhotoRefs in src/lib/photoAssets.ts.
  photoIds?: string[];
  photoAssetIds?: string[];
  summary: string;
  flag: string;
  reason: string;
  note: string;
  decidedBy: string;
  decidedAt: Timestamp | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

// Content fields a reader supplies from the contribute form — everything
// in FirestoreSubmissionData except the identity/status/moderation/time
// fields the caller (not the form) is responsible for.
export interface SubmissionContent {
  title: string; author: string; nationality: string; meal: string;
  tastes: string[]; time: number; difficulty: number; portions: number; source: string;
  notes: string; access: Access; ingredients: Ingredient[]; steps: FirestoreRecipeStep[]; photos: string[];
  photoIds?: string[];
  summary: string; flag: string;
}

// The contribute form's `formFields()` output, converted into a
// FirestoreSubmissionData content patch.
export function contentFromFormFields(v: {
  title: string; author: string; nationality: string; meal: string;
  tastes: string[]; time: number; difficulty: number; portions: number; source: string;
  notes: string; access: Access; ingredients: Ingredient[]; steps: RecipeStep[]; photos: string[];
}, summary: string, flag: string): SubmissionContent {
  assertUniqueStepIds(v.steps);
  return {
    title: v.title, author: v.author, nationality: v.nationality, meal: v.meal,
    tastes: v.tastes, time: v.time, difficulty: v.difficulty, portions: v.portions, source: v.source,
    notes: v.notes, access: v.access, ingredients: v.ingredients,
    steps: v.steps,
    photos: v.photos, summary, flag,
  };
}

function toDateString(ts: Timestamp | null | undefined): string {
  return ts instanceof Timestamp ? ts.toDate().toISOString().slice(0, 10) : '';
}

// Firestore → the shapes AdminPage/MyPage already render. `wait` is
// computed from the real createdAt timestamp rather than stored as a
// canned string like the old mock's 'Submitted 2 days ago'.
function toPendingSubmission(id: string, data: FirestoreSubmissionData): PendingSubmission {
  return {
    id, kind: data.kind ?? 'new', ...(data.targetRecipeId ? { targetRecipeId: data.targetRecipeId } : {}),
    title: data.title, author: data.author, submitter: data.submitter,
    nationality: data.nationality, meal: data.meal, tastes: data.tastes,
    time: data.time, difficulty: data.difficulty, portions: data.portions, source: data.source,
    wait: waitLabel(data.createdAt), summary: data.summary, flag: data.flag,
    ingredients: data.ingredients,
    steps: normalizeStoredSteps(data.steps),
    access: data.access, ownerUid: data.ownerUid, ownerEmail: data.ownerEmail, notes: data.notes,
    photos: data.photos, ...(data.photoIds ? { photoIds: data.photoIds } : {}),
  };
}

function toRejectedSubmission(id: string, data: FirestoreSubmissionData): RejectedSubmission {
  return {
    ...toPendingSubmission(id, data),
    status: data.status === 'rejected' ? 'Rejected' : 'Pending revision',
    reason: data.reason, note: data.note, rejectedOn: toDateString(data.decidedAt), by: data.decidedBy,
  };
}

function toSubmission(id: string, data: FirestoreSubmissionData): Submission {
  return {
    ...toPendingSubmission(id, data),
    ownerUid: data.ownerUid, status: data.status, reason: data.reason || undefined,
    note: data.note || undefined, decidedBy: data.decidedBy || undefined,
    decidedOn: data.decidedAt ? toDateString(data.decidedAt) : undefined,
  };
}

// "Submitted 3 days ago" — computed from the real createdAt timestamp
// instead of the old mock's hardcoded string.
export function waitLabel(ts: Timestamp | null | undefined): string {
  if (!(ts instanceof Timestamp)) return 'Acabada de submeter';
  const days = Math.floor((Date.now() - ts.toDate().getTime()) / 86400000);
  if (days <= 0) {
    const hours = Math.floor((Date.now() - ts.toDate().getTime()) / 3600000);
    return hours <= 0 ? 'Submetida há instantes' : `Submetida há ${hours} hora${hours === 1 ? '' : 's'}`;
  }
  return `Submetida há ${days} dia${days === 1 ? '' : 's'}`;
}

// ── reader: own submissions ──

// With `amendmentOf` this is a proposed change to that published recipe
// (kind 'amendment'); without, a new recipe. Either way nothing about a live
// recipe changes until an editor approves.
export async function createSubmission(
  owner: { uid: string; email: string }, submitter: string, content: SubmissionContent,
  amendmentOf?: { targetRecipeId: string },
): Promise<void> {
  const ref = doc(collection(db, SUBMISSIONS_COLLECTION));
  const data: FirestoreSubmissionData = {
    kind: amendmentOf ? 'amendment' : 'new', targetRecipeId: amendmentOf ? amendmentOf.targetRecipeId : null,
    ownerUid: owner.uid, ownerEmail: owner.email, submitter, status: 'pending',
    ...content,
    reason: '', note: '', decidedBy: '', decidedAt: null,
    createdAt: serverTimestamp() as unknown as Timestamp,
    updatedAt: serverTimestamp() as unknown as Timestamp,
  };
  await runTransaction(db, async (tx) => {
    if (content.photoIds) {
      const refs = refsFor(content, {});
      await settleSubmissionPhotos(tx, ref.id, data.targetRecipeId ?? null, [], refs.photoAssetIds);
      Object.assign(data, refs);
    }
    tx.set(ref, data);
  });
}

// Replaces a submission's content, and brings its photos along: new ones are
// attached to it and any it no longer uses are retired.
async function replaceContent(id: string, content: SubmissionContent, also: Record<string, unknown>): Promise<void> {
  await runTransaction(db, async (tx) => {
    const ref = doc(db, SUBMISSIONS_COLLECTION, id);
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error('This submission no longer exists.');
    const stored = snap.data() as FirestoreSubmissionData;
    const refs: Partial<PhotoRefs> = content.photoIds || stored.photoAssetIds ? refsFor(content, stored) : {};
    if (refs.photoAssetIds) {
      await settleSubmissionPhotos(tx, id, stored.targetRecipeId ?? null, stored.photoAssetIds ?? [], refs.photoAssetIds);
    }
    tx.update(ref, { ...content, ...refs, ...also });
  });
}

export async function queryMySubmissions(uid: string): Promise<Submission[]> {
  const q = query(collection(db, SUBMISSIONS_COLLECTION), where('ownerUid', '==', uid));
  const snap = await getDocs(q);
  return snap.docs.map((d) => toSubmission(d.id, d.data() as FirestoreSubmissionData));
}

// Owner resubmitting a needs_revision submission — status returns to
// 'pending'. Firestore rules only allow this exact transition on a doc
// the caller owns.
export async function resubmitSubmission(id: string, content: SubmissionContent): Promise<void> {
  await replaceContent(id, content, { status: 'pending', updatedAt: serverTimestamp() });
}

// Owner discarding their own needs_revision/rejected submission, along with
// the photos that were only ever part of it. A discarded amendment leaves the
// live recipe's photos alone.
export async function discardSubmission(id: string): Promise<void> {
  await runTransaction(db, async (tx) => {
    const ref = doc(db, SUBMISSIONS_COLLECTION, id);
    const stored = (await tx.get(ref)).data() as FirestoreSubmissionData | undefined;
    await settleSubmissionPhotos(tx, id, null, stored?.photoAssetIds ?? [], []);
    tx.delete(ref);
  });
}

// ── editor: moderation queue ──

export async function queryModerationQueue(): Promise<{ pending: PendingSubmission[]; rejected: RejectedSubmission[] }> {
  const q = query(collection(db, SUBMISSIONS_COLLECTION), where('status', 'in', ['pending', 'needs_revision']));
  const snap = await getDocs(q);
  const pending: PendingSubmission[] = [];
  const rejected: RejectedSubmission[] = [];
  snap.docs.forEach((d) => {
    const data = d.data() as FirestoreSubmissionData;
    if (data.status === 'pending') pending.push(toPendingSubmission(d.id, data));
    else rejected.push(toRejectedSubmission(d.id, data));
  });
  return { pending, rejected };
}

// Editor content-only amend ("Amend before approving" / "Save, keep in
// the queue") — status is left exactly as it was.
export async function amendSubmissionContent(id: string, content: SubmissionContent): Promise<void> {
  await replaceContent(id, content, { updatedAt: serverTimestamp() });
}

export async function requestRevision(id: string, decidedBy: string, reason: string, note: string): Promise<void> {
  await updateDoc(doc(db, SUBMISSIONS_COLLECTION, id), {
    status: 'needs_revision', reason, note, decidedBy, decidedAt: serverTimestamp(), updatedAt: serverTimestamp(),
  });
}

export async function rejectSubmission(id: string, decidedBy: string, reason: string, note: string): Promise<void> {
  await updateDoc(doc(db, SUBMISSIONS_COLLECTION, id), {
    status: 'rejected', reason, note, decidedBy, decidedAt: serverTimestamp(), updatedAt: serverTimestamp(),
  });
}

export interface PublishSource {
  id: string; title: string; author: string; submitter: string; nationality: string; meal: string;
  tastes: string[]; time: number; difficulty: number; portions: number; source: string;
  notes: string; access: Access; ownerUid: string; ownerEmail: string;
  ingredients: Ingredient[]; steps: FirestoreRecipeStep[]; photos: string[]; photoIds?: string[]; blurb: string;
}

// Publishing: create the real recipes/{id} doc and remove the submission,
// as one transaction so nothing can half-succeed. Firestore rules check
// each half independently (recipes/create and submissions/delete), both
// gated to editors — see firestore.rules.
//
// Only for kind 'new'. An amendment is applied to its existing recipe by
// applyAmendment() below; this function refuses one outright (checked
// against the stored document, not just the caller's copy), because the
// create path would mint a second recipe id for it.
//
// The recipe takes the submission's own id. That is what ties the two
// together for the rules: a submission's photos can be published only on the
// recipe with its id. A submission can't be created with the id of a recipe
// that exists, so this is always a new recipe.
//
// A recipe published for its owner's circle starts with that circle as it is
// at this moment (circleFor), so its members can read it straight away.
export async function publishSubmission(p: PublishSource): Promise<void> {
  assertUniqueStepIds(p.steps);
  await runTransaction(db, async (tx) => {
    const subRef = doc(db, SUBMISSIONS_COLLECTION, p.id);
    const subSnap = await tx.get(subRef);
    if (!subSnap.exists()) throw new Error('This submission no longer exists — it may have just been published or discarded.');
    if (((subSnap.data() as FirestoreSubmissionData).kind ?? 'new') === 'amendment') {
      throw new Error('This submission is an amendment to an existing recipe — apply it with applyAmendment, never publish it as a new recipe.');
    }
    const recipeRef = doc(db, RECIPES_COLLECTION, p.id);
    if ((await tx.get(recipeRef)).exists()) throw new Error('This submission has already been published.');
    const circleEmails = await circleFor(tx, p.access, p.ownerUid);
    const stored = subSnap.data() as FirestoreSubmissionData;
    const { refs, leftOver } = await approvablePhotos(tx, p.id, refsFor(p, stored), stored.photoAssetIds ?? [], []);
    withdrawPhotos(tx, leftOver);
    settleRecipePhotos(tx, p.id, null, { access: p.access, circleEmails, ...refs });
    tx.set(recipeRef, {
      title: p.title, author: p.author, submitter: p.submitter, nationality: p.nationality, meal: p.meal,
      tastes: p.tastes, time: p.time, difficulty: p.difficulty, rating: 0, votes: 0,
      ratingSum: 0,
      date: new Date().toISOString().slice(0, 10), portions: p.portions, source: p.source, blurb: p.blurb,
      notes: p.notes, ingredients: p.ingredients, photos: p.photos, ...refs, comments: [],
      access: p.access, ownerUid: p.ownerUid, ownerEmail: p.ownerEmail, circleEmails,
    });
    tx.delete(subRef);
  });
}

// What an approved amendment writes onto the existing recipe: exactly the
// content fields an editor's own amend can move (RecipeAmendment), minus
// `submitter`, which an amendment never changes. Its `access` is ignored: see
// applyAmendment.
export type AmendmentContent = Omit<RecipeAmendment, 'submitter'>;

// Approving an amendment: update the EXISTING recipes/{targetRecipeId} and
// remove the amendment submission, as one transaction. Never creates a
// recipe. Aborts — writing nothing — unless the stored submission really is
// an amendment for this recipe and the recipe is still there and still
// owned by the submitter (it can be gone: an editor may have taken it down
// while the amendment waited). Firestore rules check each half
// independently (a recipe content amend and a submissions delete, both
// editor-only) and cannot tie them together; this transaction is what does.
//
// The recipe keeps the access it has *now*. An amendment carries the access
// from when it was written, so applying that would undo an editor having made
// the recipe more private while the amendment waited.
//
// Photos the amendment adds go live, and ones it leaves out are retired, in
// that same transaction. The one exception is an amendment that changes more
// photos than the rules can check at once (15, so replacing nearly all of 12):
// some of the outgoing photos are then taken off the recipe first, and the
// amendment itself applied right after. Stopping in between leaves those few
// photos gone and the amendment still waiting, so approving again finishes it.
export async function applyAmendment(
  submissionId: string, targetRecipeId: string, content: AmendmentContent,
): Promise<void> {
  assertUniqueStepIds(content.steps);
  while (!(await applyOrMakeRoom(submissionId, targetRecipeId, content)));
}

// True once the amendment is applied; false if it only made room for it.
async function applyOrMakeRoom(
  submissionId: string, targetRecipeId: string, content: AmendmentContent,
): Promise<boolean> {
  return runTransaction(db, async (tx) => {
    const subRef = doc(db, SUBMISSIONS_COLLECTION, submissionId);
    const recipeRef = doc(db, RECIPES_COLLECTION, targetRecipeId);
    const subSnap = await tx.get(subRef);
    const recipeSnap = await tx.get(recipeRef);
    if (!subSnap.exists()) throw new Error('This amendment no longer exists — it may have just been applied or discarded.');
    const sub = subSnap.data() as FirestoreSubmissionData;
    if (sub.kind !== 'amendment' || sub.targetRecipeId !== targetRecipeId) {
      throw new Error('This submission is not an amendment to that recipe.');
    }
    if (!recipeSnap.exists()) throw new Error('The recipe this amendment targets no longer exists.');
    const live = recipeSnap.data() as FirestoreRecipeData;
    if (live.ownerUid !== sub.ownerUid) {
      throw new Error('The recipe this amendment targets does not belong to its author.');
    }
    const circleEmails = await circleFor(tx, live.access, live.ownerUid, live.circleEmails);
    const submitted = sub.photoAssetIds ?? [];
    // An amendment that says nothing about photos keeps the recipe's own.
    const wanted = refsFor(content, sub.photoAssetIds ? sub : live);
    const { refs, leftOver } = await approvablePhotos(tx, submissionId, wanted, submitted, live.photoAssetIds ?? []);
    const after = { ...content, ...refs, access: live.access, circleEmails };

    const excess = photosToSettle(live, after).length - PHOTO_LIMITS.perCommit;
    if (excess > 0) {
      const current = refsFor({ steps: normalizeStoredSteps(live.steps) }, live);
      const outgoing = current.photoAssetIds.filter((id) => !refs.photoAssetIds.includes(id));
      const trimmed = { ...withoutPhotos(current, outgoing.slice(0, excess)), circleEmails };
      settleRecipePhotos(tx, targetRecipeId, live, { access: live.access, ...trimmed });
      tx.update(recipeRef, trimmed);
      return false;
    }

    withdrawPhotos(tx, leftOver);
    settleRecipePhotos(tx, targetRecipeId, live, after);
    tx.update(recipeRef, after);
    tx.delete(subRef);
    return true;
  });
}
