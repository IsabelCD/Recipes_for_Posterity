// Stable step ids, and the read-side fallback for steps stored before they
// had one. A step's `id` is what lets a step be referred to by something
// other than its position (photos, in later phases), so it has to survive
// reordering and removal of the steps around it.
import type { RecipeStep } from '../types';
import type { FirestoreRecipeStep } from './firestoreRecipes';

// A fresh id for a step created in the form. A standard UUID: unique
// without any coordination between clients. `randomUUID` only exists in
// secure contexts (https/localhost), so a plain-http page falls back to
// building the same v4 shape from `getRandomValues`, which doesn't.
export function newStepId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// Steps written before ids existed get one derived from their position in
// the stored array. Nothing is rewritten in Firestore: the id simply
// becomes real the next time the document is saved.
export function legacyStepId(index: number): string {
  return `legacy-${index}`;
}

// The first step id that appears more than once, or null. Steps with no id
// (stored before ids existed) are skipped: they are given distinct
// `legacy-{index}` ids on read, so they can't collide.
export function findDuplicateStepId(steps: { id?: string }[]): string | null {
  const seen = new Set<string>();
  for (const s of steps) {
    if (typeof s.id !== 'string' || s.id === '') continue;
    if (seen.has(s.id)) return s.id;
    seen.add(s.id);
  }
  return null;
}

// The write-side guard: every path that persists steps calls this first, so
// a duplicate id can never reach Firestore through the app. Firestore Rules
// can't check this (no loops over list elements).
export function assertUniqueStepIds(steps: { id?: string }[]): void {
  const dup = findDuplicateStepId(steps);
  if (dup !== null) throw new Error(`Duplicate step id "${dup}" — step ids must be unique within a recipe.`);
}

// Form-state repair: keeps the first step with each id and gives any repeat
// a fresh one. Applied only to what the form holds in memory when a recipe
// or submission is loaded into it; nothing is written back to Firestore
// until the user saves.
export function dedupeStepIds<T extends { id: string }>(steps: T[]): T[] {
  const seen = new Set<string>();
  return steps.map((s) => {
    if (s.id !== '' && !seen.has(s.id)) {
      seen.add(s.id);
      return s;
    }
    const id = newStepId();
    seen.add(id);
    return { ...s, id };
  });
}

// Stored steps -> app steps. Used by every read path, so a document with
// or without ids comes out in the same shape.
export function normalizeStoredSteps(stored: FirestoreRecipeStep[]): RecipeStep[] {
  return stored.map((s, i) => ({
    id: typeof s.id === 'string' && s.id !== '' ? s.id : legacyStepId(i),
    text: s.text,
    uses: s.uses,
    ...(s.photoSlotId ? { photoSlotId: s.photoSlotId } : {}),
    ...(s.photoId ? { photoId: s.photoId } : {}),
  }));
}
