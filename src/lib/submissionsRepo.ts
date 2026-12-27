// Centralized Firestore access for the submission/publishing workflow —
// mirrors src/lib/recipesRepo.ts's shape so every caller (create, resubmit,
// discard, the editor's moderation actions, and the auth-driven refresh in
// AppStateContext.tsx) goes through one place rather than repeating query
// or transaction logic. See firestore.rules for the access rules these
// queries are shaped to satisfy — especially the note on list-query
// provability under `match /submissions/{submissionId}`.
import {
  collection, deleteDoc, doc, getDocs, query, runTransaction, serverTimestamp, setDoc, Timestamp, updateDoc, where,
} from 'firebase/firestore';
import { db } from './firebase';
import type { FirestoreRecipeStep } from './firestoreRecipes';
import { assertUniqueStepIds, normalizeStoredSteps } from './recipeSteps';
import type { RecipeAmendment } from './recipesRepo';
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
    photos: data.photos,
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
  await setDoc(ref, data);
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
  await updateDoc(doc(db, SUBMISSIONS_COLLECTION, id), {
    ...content, status: 'pending', updatedAt: serverTimestamp(),
  });
}

// Owner discarding their own needs_revision/rejected submission.
export async function discardSubmission(id: string): Promise<void> {
  await deleteDoc(doc(db, SUBMISSIONS_COLLECTION, id));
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
  await updateDoc(doc(db, SUBMISSIONS_COLLECTION, id), { ...content, updatedAt: serverTimestamp() });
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
  ingredients: Ingredient[]; steps: FirestoreRecipeStep[]; photos: string[]; blurb: string;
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
// Known gap, deliberately not fixed here: `circleEmails: []` below means a
// recipe published with access 'circle' has an empty circle until its owner
// next edits their inner circle. Tracked separately — see the README.
export async function publishSubmission(p: PublishSource): Promise<void> {
  assertUniqueStepIds(p.steps);
  await runTransaction(db, async (tx) => {
    const subRef = doc(db, SUBMISSIONS_COLLECTION, p.id);
    const subSnap = await tx.get(subRef);
    if (!subSnap.exists()) throw new Error('This submission no longer exists — it may have just been published or discarded.');
    if (((subSnap.data() as FirestoreSubmissionData).kind ?? 'new') === 'amendment') {
      throw new Error('This submission is an amendment to an existing recipe — apply it with applyAmendment, never publish it as a new recipe.');
    }
    const recipeRef = doc(collection(db, RECIPES_COLLECTION));
    tx.set(recipeRef, {
      title: p.title, author: p.author, submitter: p.submitter, nationality: p.nationality, meal: p.meal,
      tastes: p.tastes, time: p.time, difficulty: p.difficulty, rating: 0, votes: 0,
      ratingSum: 0,
      date: new Date().toISOString().slice(0, 10), portions: p.portions, source: p.source, blurb: p.blurb,
      notes: p.notes, ingredients: p.ingredients, steps: p.steps, photos: p.photos, comments: [],
      access: p.access, ownerUid: p.ownerUid, ownerEmail: p.ownerEmail, circleEmails: [],
    });
    tx.delete(subRef);
  });
}

// What an approved amendment writes onto the existing recipe: exactly the
// content fields an editor's own amend can move (RecipeAmendment), minus
// `submitter`, which an amendment never changes.
export type AmendmentContent = Omit<RecipeAmendment, 'submitter'>;

// Approving an amendment: update the EXISTING recipes/{targetRecipeId} and
// remove the amendment submission, as one transaction. Never creates a
// recipe. Aborts — writing nothing — unless the stored submission really is
// an amendment for this recipe and the recipe is still there and still
// owned by the submitter (it can be gone: an editor may have taken it down
// while the amendment waited). Firestore rules check each half
// independently (a recipe content amend and a submissions delete, both
// editor-only) and cannot tie them together; this transaction is what does.
export async function applyAmendment(
  submissionId: string, targetRecipeId: string, content: AmendmentContent,
): Promise<void> {
  assertUniqueStepIds(content.steps);
  await runTransaction(db, async (tx) => {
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
    if ((recipeSnap.data() as { ownerUid?: string | null }).ownerUid !== sub.ownerUid) {
      throw new Error('The recipe this amendment targets does not belong to its author.');
    }
    tx.update(recipeRef, { ...content });
    tx.delete(subRef);
  });
}
