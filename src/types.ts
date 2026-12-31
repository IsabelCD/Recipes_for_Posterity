import type { Timestamp } from 'firebase/firestore';

export type Access = 'public' | 'circle' | 'owner';
export type Role = 'reader' | 'editor';

export interface Ingredient {
  q: number;
  u: string;
  n: string;
  qb?: boolean;
}

export interface RecipeComment {
  by: string;
  when: string;
  text: string;
  rating?: number;
  // Present only for a Firestore-backed comment (Phase 3+) — its real
  // document ID, used to key its replies and drafts. Absent on the
  // recipe's seeded `comments` array, which has no document behind it
  // and so cannot receive new replies.
  id?: string;
}

export interface CommentReply {
  by: string;
  when: string;
  text: string;
  id?: string;
}

// One step of a recipe. `id` is stable for the life of the step (see
// src/lib/recipeSteps.ts); `uses` is how much of each ingredient this step
// uses; `photoSlotId` is still the placeholder it always was. `photoId` is a
// real uploaded photo (see PhotoAsset), at most one per step.
export interface RecipeStep {
  id: string;
  text: string;
  uses: Ingredient[];
  photoSlotId?: string;
  photoId?: string;
}

// Where in a recipe a photo belongs. Fixed when the photo is created.
export type PhotoPlacement = { kind: 'recipe'; stepId: null } | { kind: 'step'; stepId: string };

// 'draft' — uploaded, not part of anything yet; only its owner can see it.
// 'submission' — part of a submission waiting for an editor. 'published' — on
// a live recipe, and exactly as visible as that recipe. 'retired' — removed,
// readable by nobody, waiting for its files to be deleted. It only ever moves
// forwards through these, and firestore.rules decides who may move it.
export type PhotoStatus = 'draft' | 'submission' | 'published' | 'retired';

export interface PhotoFile {
  path: string;
  width: number;
  height: number;
  bytes: number;
}

// A photoAssets/{photoId} document: everything about one uploaded photo except
// its pixels. See src/lib/photoAssets.ts.
export type PhotoAsset = PhotoPlacement & {
  ownerUid: string;
  status: PhotoStatus;
  submissionId: string | null;
  // The recipe it is on or, while in a submission, the one its amendment
  // targets (null for a new recipe).
  recipeId: string | null;
  full: PhotoFile;
  thumb: PhotoFile;
  contentType: 'image/webp';
  createdAt: Timestamp;
  // Copied from the recipe once published; 'owner' and [] before and after.
  access: Access;
  circleEmails: string[];
  // When that copy was last checked against the recipe.
  syncedAt: Timestamp | null;
  retiredAt: Timestamp | null;
};

export interface Recipe {
  id: string;
  title: string;
  author: string;
  submitter: string;
  nationality: string;
  meal: string;
  tastes: string[];
  time: number;
  difficulty: number;
  rating: number;
  votes: number;
  date: string;
  portions: number;
  source: string;
  blurb: string;
  notes: string;
  ingredients: Ingredient[];
  steps: RecipeStep[];
  comments: RecipeComment[];
  access?: Access;
  ownerUid?: string | null;
  ownerEmail?: string;
  circleEmails?: string[];
  photos?: string[];
  // Uploaded photos of the dish itself; the first is the cover.
  photoIds?: string[];
  photoKey?: string;
  editedOn?: string;
  editedBy?: string;
}

// A submission is either a brand-new recipe or a proposed change to one the
// submitter already owns and has published — see src/lib/submissionsRepo.ts.
export type SubmissionKind = 'new' | 'amendment';

export interface PendingSubmission {
  id: string;
  kind?: SubmissionKind;
  targetRecipeId?: string;
  title: string;
  author: string;
  submitter: string;
  nationality: string;
  meal: string;
  tastes: string[];
  time: number;
  difficulty: number;
  portions: number;
  source: string;
  wait: string;
  summary: string;
  flag: string;
  ingredients: Ingredient[];
  steps: RecipeStep[];
  access?: Access;
  ownerUid?: string;
  ownerEmail?: string;
  notes?: string;
  blurb?: string;
  photos?: string[];
  photoIds?: string[];
  photoKey?: string;
}

export interface RejectedSubmission extends PendingSubmission {
  status: string;
  reason: string;
  note: string;
  rejectedOn: string;
  by: string;
}

// A submission's real state in Firestore — see src/lib/submissionsRepo.ts.
// 'pending' waits in the editor queue; 'needs_revision' has been sent back
// to the submitter to fix; 'rejected' is a terminal editor decision the
// submitter may still discard. Nothing is ever silently deleted by an
// editor — only the owner discards a needs_revision/rejected submission.
export type SubmissionStatus = 'pending' | 'needs_revision' | 'rejected';

// The single Firestore-backed shape used everywhere a submission is read
// as "my own", across all three statuses — MyPage filters one array of
// these into its buckets instead of trusting a submitter-name string
// match. The editor's moderation queue (state.pending / state.rejected)
// still uses PendingSubmission/RejectedSubmission, unchanged, since that
// UI already branches on which array an item is in rather than a status
// field.
export interface Submission extends PendingSubmission {
  ownerUid: string;
  status: SubmissionStatus;
  reason?: string;
  note?: string;
  decidedBy?: string;
  decidedOn?: string;
}

// A real users/{uid} account, as looked up or listed by an editor
// managing roles — see src/lib/usersRepo.ts's findUserByEmail/queryEditors.
export interface EditorAccount {
  uid: string;
  displayName: string;
  email: string;
  role: Role;
  createdAt: string;
}

export interface Ask {
  id: string;
  kind: string;
  subject: string;
  by: string;
  sentOn: string;
  text: string;
  status: 'Waiting' | 'Answered' | 'Closed';
  reply: string;
  repliedBy: string;
  repliedOn: string;
  published: boolean;
}

export interface Takedown {
  id: string;
  recipeId: string;
  title: string;
  by: string;
  kind: string;
  reason: string;
}

export interface FaqItem {
  id: string;
  q: string;
  a: string;
}

export interface FaqGroup {
  heading: string;
  items: FaqItem[];
}

export interface RejectReason {
  label: string;
  note: string;
}

export interface ReportKind {
  label: string;
  hint: string;
  placeholder: string;
}

export interface FormIngredient {
  q: string;
  u: string;
  n: string;
  qb?: boolean;
}

export interface FormUse {
  q: string;
  u: string;
  n: string;
  qb?: boolean;
}

export interface FormStep {
  id: string;
  text: string;
  uses: FormUse[];
  photo?: boolean;
  photoId?: string;
}

export interface FormState {
  title: string;
  author: string;
  submitter: string;
  source: string;
  nationality: string;
  meal: string;
  tastes: string[];
  portions: number | string;
  time: number | string;
  difficulty: number | string;
  notes: string;
  access: Access;
  ingredients: FormIngredient[];
  steps: FormStep[];
  photos: string[];
}

export interface Filters {
  q: string;
  nationality: string;
  meal: string;
  author: string;
  since: string;
  rating: string;
  time: string;
  difficulty: string;
  sort: string;
  tasteList: string[];
}

export type EditTarget = {
  // 'pending' — an editor amending someone else's queued submission.
  // 'mine' — the owning reader editing their own needs_revision submission
  // to resubmit it. 'recipe' — an editor amending an already-published
  // recipe. 'amendment' — the owner starting a proposed change to their
  // own published recipe (`id` is that recipe's id).
  kind: 'pending' | 'mine' | 'recipe' | 'amendment';
  id: string;
  title: string;
  reportId: string | null;
  // Set whenever the form is editing an amendment — a new proposal, or an
  // existing amendment submission being revised or corrected — and holds
  // the id of the published recipe it targets. The form locks `access`
  // while this is set.
  amendsRecipeId?: string;
} | null;

export type PageKey =
  | 'signin' | 'home' | 'search' | 'recipe' | 'contribute'
  | 'list' | 'me' | 'cupboard' | 'about' | 'faq' | 'admin';

export interface Me {
  name: string;
  joined: string;
  ratingsGiven: Record<string, number>;
}

// The signed-in identity, sourced from Firebase Auth + the user's own
// users/{uid} Firestore doc. Firestore's `role` is the single source of
// truth for authorization — see src/state/AppStateContext.tsx.
export interface CurrentUser {
  uid: string;
  email: string;
  displayName: string;
  role: Role;
  createdAt: string;
  circleEmails: string[];
}

export interface AppState {
  page: PageKey;
  recipeId: string;
  signedIn: boolean;
  role: Role;
  currentUser: CurrentUser | null;
  authLoading: boolean;
  pendingPage: PageKey | '';
  signRole: Role;
  signMode: 'in' | 'new';
  // The Admin page's real, Firestore-backed list of current editors — see
  // src/lib/usersRepo.ts's queryEditors. Only ever populated for a
  // signed-in editor; firestore.rules' users/{userId} list rule would
  // reject the underlying query for anyone else.
  editors: EditorAccount[];
  signName: string;
  signEmail: string;
  signPass: string;
  signError: string;
  editorDraft: string;
  editorError: string;
  recipes: Recipe[];
  recipesLoading: boolean;
  // The editor moderation queue — everyone's pending/needs_revision
  // submissions. Only ever populated for a signed-in editor; Firestore
  // rules would reject the underlying query for anyone else. See
  // src/lib/submissionsRepo.ts.
  pending: PendingSubmission[];
  // The current reader's OWN submissions, any status — used by MyPage.
  // Loaded via where('ownerUid','==',uid), which is what a reader is
  // actually allowed to query.
  mySubmissions: Submission[];
  submissionsLoading: boolean;
  // The editor moderation queue for reports — open ones only, everyone's.
  // Only ever populated for a signed-in editor. See src/lib/reportsRepo.ts.
  takedowns: Takedown[];
  f: Filters;
  circle: string[];
  circleDraft: string;
  circleError: string;
  myRatings: Record<string, number>;
  extraComments: Record<string, RecipeComment[]>;
  commentReplies: Record<string, CommentReply[]>;
  replyDrafts: Record<string, string>;
  openReplies: Record<string, boolean>;
  commentDraft: string;
  portionsById: Record<string, number>;
  pantry: string[];
  pantryQuery: string;
  pantryOnlyComplete: boolean;
  rejected: RejectedSubmission[];
  queueReason: Record<string, string>;
  queueNote: Record<string, string>;
  selected: string[];
  ticked: Record<string, boolean>;
  reportOpen: boolean;
  reportText: string;
  reportKind: string;
  // The editor's unconstrained view of every ask (AdminPage) — unchanged
  // shape/name from the mock. "My own asks" and "published for everyone"
  // are now separate Firestore-backed slices, since a reader is never
  // allowed the unconstrained query this one relies on. See
  // src/lib/asksRepo.ts.
  asks: Ask[];
  myAsks: Ask[];
  publicAsks: Ask[];
  askKind: string;
  askSubject: string;
  askText: string;
  askError: string;
  askReply: Record<string, string>;
  askPublish: Record<string, boolean>;
  formStep: number;
  formDone: boolean;
  formError: string;
  form: FormState;
  toast: string;
  lastTitle: string;
  openQ: string | null;
  draftId: string;
  editTarget: EditTarget;
}
