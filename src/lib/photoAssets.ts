// The photoAssets/{photoId} record behind every uploaded photo, and the
// writes that keep it in step with whatever refers to it. Nothing in the app
// creates one yet: uploading is a later phase.
//
// Cloud Storage's rules can't look at a recipe, so each photo carries a copy
// of its recipe's visibility. firestore.rules refuses any commit in which the
// two would come apart, which is why everything here runs inside the caller's
// transaction, alongside the recipe or submission change it belongs to.
import { doc, serverTimestamp, type FieldValue, type Transaction } from 'firebase/firestore';
import type { CompressedPhoto } from './compressPhoto';
import { db } from './firebase';
import type { FirestoreRecipeStep } from './firestoreRecipes';
import { normalizeStoredSteps } from './recipeSteps';
import type { Access, PhotoAsset, PhotoPlacement } from '../types';

export const PHOTO_ASSETS_COLLECTION = 'photoAssets';

// `general` is the photos of the dish itself; `total` counts those and every
// step's photo together. `perCommit` is how many photos one commit can publish,
// update or retire before the rules run out of documents they may read.
export const PHOTO_LIMITS = { general: 3, total: 12, perCommit: 15 } as const;

export function photoPaths(ownerUid: string, photoId: string) {
  const folder = `photo-assets/${ownerUid}/${photoId}`;
  return { full: `${folder}/full.webp`, thumb: `${folder}/thumb.webp` };
}

// The record for a photo about to be uploaded. It has to exist before the
// files do: Storage's rules check each file against the sizes given here.
export function draftPhotoRecord(
  ownerUid: string, photoId: string, placement: PhotoPlacement, photo: CompressedPhoto,
): Omit<PhotoAsset, 'createdAt'> & { createdAt: FieldValue } {
  const paths = photoPaths(ownerUid, photoId);
  const { full, thumb } = photo;
  return {
    ownerUid, ...placement, status: 'draft', submissionId: null, recipeId: null,
    full: { path: paths.full, width: full.width, height: full.height, bytes: full.bytes },
    thumb: { path: paths.thumb, width: thumb.width, height: thumb.height, bytes: thumb.bytes },
    contentType: photo.contentType, createdAt: serverTimestamp(),
    access: 'owner', circleEmails: [], syncedAt: null, retiredAt: null,
  };
}

// ── what a recipe or submission refers to ──

export interface PhotoRefs {
  steps: FirestoreRecipeStep[];
  photoIds: string[];
  // Every photo above, once each: the general ones, then the steps'. The rules
  // can't look inside `steps`, so this list is what they go by.
  photoAssetIds: string[];
}

interface StoredRefs { steps?: FirestoreRecipeStep[]; photoIds?: string[]; photoAssetIds?: string[] }

function collectRefs(steps: FirestoreRecipeStep[], photoIds: string[]): PhotoRefs {
  const photoAssetIds = [...photoIds, ...steps.flatMap((s) => (s.photoId ? [s.photoId] : []))];
  if (photoIds.length > PHOTO_LIMITS.general) throw new Error(`A recipe can have at most ${PHOTO_LIMITS.general} photos of the dish.`);
  if (photoAssetIds.length > PHOTO_LIMITS.total) throw new Error(`A recipe can have at most ${PHOTO_LIMITS.total} photos in all.`);
  if (new Set(photoAssetIds).size !== photoAssetIds.length) throw new Error('The same photo is used twice in this recipe.');
  return { steps, photoIds, photoAssetIds };
}

// The references for new content replacing `stored`. Content with no
// `photoIds` comes from a form that doesn't know about photos, so it keeps
// what is stored, including the photo of each step that is still there.
export function refsFor(content: { steps: FirestoreRecipeStep[]; photoIds?: string[] }, stored: StoredRefs): PhotoRefs {
  if (content.photoIds) return collectRefs(content.steps, content.photoIds);
  const photoOf = new Map(normalizeStoredSteps(stored.steps ?? []).map((s) => [s.id, s.photoId]));
  const steps = content.steps.map((s) => {
    const photoId = s.photoId ?? photoOf.get(s.id ?? '');
    return photoId ? { ...s, photoId } : s;
  });
  return collectRefs(steps, stored.photoIds ?? []);
}

export function withoutPhotos(refs: PhotoRefs, unwanted: string[]): PhotoRefs {
  return collectRefs(
    refs.steps.map(({ photoId, ...s }) => (photoId && !unwanted.includes(photoId) ? { ...s, photoId } : s)),
    refs.photoIds.filter((id) => !unwanted.includes(id)),
  );
}

// ── recipes ──

export interface RecipePhotos { access: Access; circleEmails: string[]; photoAssetIds?: string[] }

// The photos a change to a recipe has to touch: all of them if who can see the
// recipe changes, otherwise only those added, plus any it no longer lists.
// The same list as photosToSettle() in firestore.rules.
export function photosToSettle(before: RecipePhotos | null, after: RecipePhotos | null): string[] {
  const old = before?.photoAssetIds ?? [];
  const now = after?.photoAssetIds ?? [];
  const moved = !!before && !!after
    && (before.access !== after.access || before.circleEmails.join() !== after.circleEmails.join());
  return [...(moved ? now : now.filter((id) => !old.includes(id))), ...old.filter((id) => !now.includes(id))];
}

const CLOSED = { status: 'retired', access: 'owner', circleEmails: [] as string[] } as const;

// Brings the photos in line with a recipe change made in the same transaction.
// `after` is null when the recipe is being deleted. A photo the recipe no
// longer lists becomes unreadable at once; its files are cleaned up later.
export function settleRecipePhotos(
  tx: Transaction, recipeId: string, before: RecipePhotos | null, after: RecipePhotos | null,
): void {
  photosToSettle(before, after).forEach((id) => {
    const listed = after?.photoAssetIds?.includes(id);
    tx.update(doc(db, PHOTO_ASSETS_COLLECTION, id), listed
      ? { status: 'published', recipeId, access: after!.access, circleEmails: after!.circleEmails, syncedAt: serverTimestamp() }
      : { ...CLOSED, syncedAt: serverTimestamp(), retiredAt: serverTimestamp() });
  });
}

// ── submissions ──

// The rules answer "permission denied", not "not found", for a document that
// is gone: they have nothing left to tell whose it was.
export const isDenied = (e: unknown) => (e as { code?: string }).code === 'permission-denied';

// The photos that are still there, by id. A list can outlive a photo on it:
// an amendment may name one that was since removed and cleaned up.
async function readPhotos(tx: Transaction, ids: string[]): Promise<Map<string, PhotoAsset>> {
  const found = new Map<string, PhotoAsset>();
  await Promise.all(ids.map(async (id) => {
    try {
      const snap = await tx.get(doc(db, PHOTO_ASSETS_COLLECTION, id));
      if (snap.exists()) found.set(id, snap.data() as PhotoAsset);
    } catch (e) {
      if (!isDenied(e)) throw e;
    }
  }));
  return found;
}

const waitingIn = (photo: PhotoAsset | undefined, submissionId: string) =>
  photo?.status === 'submission' && photo.submissionId === submissionId;

function withdraw(tx: Transaction, id: string): void {
  tx.update(doc(db, PHOTO_ASSETS_COLLECTION, id), { ...CLOSED, retiredAt: serverTimestamp() });
}

// Attaches the drafts a submission now lists, and retires the ones it has
// stopped listing. A live photo an amendment keeps, or proposes to drop, is
// left alone: only approval changes those. Reads before it writes, so call it
// after the caller's own reads.
export async function settleSubmissionPhotos(
  tx: Transaction, submissionId: string, targetRecipeId: string | null, before: string[], after: string[],
): Promise<void> {
  const added = after.filter((id) => !before.includes(id));
  const dropped = before.filter((id) => !after.includes(id));
  const photos = await readPhotos(tx, [...added, ...dropped]);
  added.forEach((id) => {
    const photo = photos.get(id);
    if (photo?.status === 'draft') {
      tx.update(doc(db, PHOTO_ASSETS_COLLECTION, id), { status: 'submission', submissionId, recipeId: targetRecipeId });
    } else if (!(photo?.status === 'published' && photo.recipeId === targetRecipeId)) {
      throw new Error('One of these photos can no longer be used. Remove it and try again.');
    }
  });
  dropped.filter((id) => waitingIn(photos.get(id), submissionId)).forEach((id) => withdraw(tx, id));
}

// Approval: which of the submission's photos the recipe can actually take. One
// that is neither already on the recipe nor waiting in this submission — a
// moderator removed it in the meantime, say — is left out rather than brought
// back. `leftOver` is what the submission holds that the recipe won't use.
export async function approvablePhotos(
  tx: Transaction, submissionId: string, refs: PhotoRefs, submitted: string[], live: string[],
): Promise<{ refs: PhotoRefs; leftOver: string[] }> {
  const photos = await readPhotos(tx, [...new Set([...refs.photoAssetIds, ...submitted])].filter((id) => !live.includes(id)));
  const usable = withoutPhotos(refs, refs.photoAssetIds.filter((id) => !live.includes(id) && !waitingIn(photos.get(id), submissionId)));
  const leftOver = submitted.filter((id) => waitingIn(photos.get(id), submissionId) && !usable.photoAssetIds.includes(id));
  return { refs: usable, leftOver };
}

export function withdrawPhotos(tx: Transaction, ids: string[]): void {
  ids.forEach((id) => withdraw(tx, id));
}
