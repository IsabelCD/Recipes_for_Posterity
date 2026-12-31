# Recipes for Posterity

Family recipe website — a client-side React + TypeScript SPA (Vite), suitable
for static hosting (e.g. Firebase Hosting). No backend, no server-side
rendering.

## Getting started

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # outputs to dist/
npm run preview  # serve the production build locally
```

## Project structure

```
src/
  main.tsx                 entry point
  App.tsx                  app shell: sidebar + routed page content
  types.ts                 shared TypeScript interfaces
  state/
    AppStateContext.tsx     mocked "backend": app state + every action
                             (sign in/up, search, ratings, shopping list,
                             pantry matching, contribute form, admin queue)
    selectors.ts             pure derived-data functions (filtering,
                              visibility/access rules, shopping list totals…)
    helpers.ts                small pure formatters (dates, stars, units…)
    initialState.ts            the app's initial in-memory state
  data/                     seed/mock content (recipes, FAQ, accounts…)
  components/               shared UI: Sidebar, ImageSlot, CmykNumeral,
                             HeroBanner, Toast, ReportDialog
  pages/                    one component per page (Home, Search, Recipe,
                             Contribute, ShoppingList, Cupboard, My page,
                             About, FAQ, SignIn, Admin)
  styles/                   tokens.css (design-system base, reused verbatim
                             from the Claude Design import) + theme.css
                             (the site's retheme, layout classes, responsive
                             and print rules)
  images/                   real photographs, imported directly by the
                             pages that use them (Vite bundles + hashes them)

design-reference/           the original Claude Design output — kept as
                             reference only, not used by the app at runtime
```

## Firebase backend

Authentication and data are real, backed by Firebase Auth + Cloud Firestore
(see `src/lib/firebase.ts` for setup, `firestore.rules` for access control,
and `src/lib/*Repo.ts` for the one service module per collection that every
read/write goes through — nothing outside those files calls Firestore or
Auth directly). `src/state/AppStateContext.tsx` holds UI state and wires
user actions to those repo calls; it is not a mock backend itself.

Firestore-backed, real, and durable across reloads:
- **Accounts** — Firebase Auth for identity, `users/{uid}` for `displayName`,
  `role`, and `circleEmails` (the source of truth for authorization; a
  reader can never grant themselves the editor role).
- **Recipes** — `recipes/{id}`, including the `public`/`circle`/`owner`
  visibility split and the rating aggregate.
- **Submissions** — `submissions/{id}`: the pending → needs_revision/rejected
  → published lifecycle. A submission is either a new recipe (`kind: 'new'`;
  approval creates a recipe with the submission's own id) or an owner's proposed change to one of
  their own published recipes (`kind: 'amendment'` + `targetRecipeId`;
  approval updates that same recipe in place and never creates another).
  Submissions written before amendments existed have neither field and read
  as `'new'`.
- **Ratings, comments, replies** — `recipes/{id}/ratings/*`,
  `recipes/{id}/comments/*` and their `replies` subcollection.
- **Reports and asks** — `reports/{id}` and `asks/{id}`.
- **Ids of removed recipes** — `removedRecipes/{id}`, holding only when it was
  taken down. A recipe's comments and ratings outlive it, so its id can never be
  used by a new submission.

Still local/mock by design, not a gap to close later:
- **Pantry and shopping list** (`pantry`, `selected`, `ticked` in app state)
  — session-only, out of scope for Firestore persistence for now.
- **Photo "uploads"** — the contribute form's photo slots are placeholder
  IDs only and no file ever leaves the browser. The records and rules that real
  photos need are in place (see "Photo records and access"), but nothing
  creates one yet.
- **The Admin page's "Editors" list** (`src/data/accounts.ts`'s
  `INITIAL_ACCOUNTS`) — a cosmetic demo list so the page has something to
  show; adding or removing a "mocked editor" there never touches anyone's
  real `role`.

## Known gaps

Open on purpose — each is a separate task, not something to fix in passing:

- **Editing the inner circle from two devices.** Each edit saves the whole
  list the page was showing, so it is refused if that is no longer the saved
  one; the page then loads the current list and asks for the change again. Only
  the app checks this. The rules can't, but the only circle anyone can overwrite
  is their own.
- **A circle edit that fails right at the end** has already saved the new
  circle, although the page says it couldn't. Repeating it before reloading the
  page finishes the job; after a reload, any other circle edit does.
  Access is only ever missing, not left over, except on a recipe submitted
  *and* published during the few seconds the edit was running.
- **Recipes taken down before `removedRecipes` existed** left no record, so
  their ids can still be reused.
- **Circle recipes published before the circle was copied at publishing** may
  still have an empty one. Each is put right the next time its owner edits
  their circle, or an editor corrects it or approves an amendment to it.
- **Circle members are matched by email address, and addresses aren't
  verified.** See "Before photos go live".
- **Amendments: one open per recipe is a client-side convenience only.**
  Firestore Rules can't enforce uniqueness across documents, so a
  determined owner could file two; an editor applying them in turn has the
  second overwrite the first.
- **Amendments can go stale.** Rules only see a recipe as it is now, so
  nothing stops an editor applying an amendment after the recipe has since
  been edited (the apply silently overwrites that edit), and a takedown does
  not close a pending amendment to the deleted recipe — applying it aborts
  with an error and the editor rejects it instead.
- **Step ids are unique by application validation only.** Firestore Rules
  have no loops, so uniqueness of `steps[].id` is checked in the app (form
  validation plus a guard on every write), not enforced by rules. For the same
  reason, so is a recipe's `steps[].photoId` agreeing with its `photoAssetIds`.

## Security Rules tests

`tests/*.rules.test.ts` runs against real local Firestore and Storage emulators
(never production — every test uses a `demo-`-prefixed project id, which the
Firebase SDKs specifically refuse to route anywhere but an emulator):

```bash
npm run test:rules   # starts the emulators, runs every tests/*.test.ts file, tears them down
npm run seed:emulator # separately: seed src/data/recipes.ts into a running emulator
```

## Local development against the emulators

`npm run dev` connects to the local Auth + Firestore emulators by default
(see `src/lib/firebase.ts`) whenever the app is built in dev mode — this
never happens in a production build (`npm run build`), where the emulator
connection code is compiled out entirely rather than just skipped at
runtime. Set `VITE_USE_FIREBASE_EMULATORS=false` in `.env.local` to point a
dev server at the real Firebase project instead.

## Photo compression

`compressPhoto(file)` in `src/lib/compressPhoto.ts` turns a picked photo into
two WebP files, `full` (longest edge up to 1600 px, 1 MiB) and `thumb` (480 px,
100 KiB), re-encoded from its pixels so no EXIF or GPS data is carried over.
**Nothing in the app calls it yet**, and nothing is uploaded. All limits and
quality steps are in `PHOTO_SETTINGS` in that file.

- Accepts JPEG, PNG and still WebP, judged by the file's contents rather than
  its name (`src/lib/photoFormat.ts`). Anything else is rejected with a
  `PhotoCompressionError`; `photoErrorMessage` gives the text to show. The
  original is never returned as a fallback.
- The output can be larger than an original that was already heavily
  compressed. That is accepted: re-encoding is what removes the metadata.
- Safari can't encode WebP, so there (and only there) `src/lib/webpEncoder.ts`
  loads `@jsquash/webp`, libwebp compiled to WebAssembly.
- Memory: decoding takes 4 bytes per pixel, so a photo at the 50-megapixel
  limit needs about 200 MB, plus the output canvas and the encoder's own
  memory. Photos are therefore processed one at a time, even when several
  calls are made at once.

```bash
npm run test:browser   # real encoding and decoding, in the installed Chrome
```

**Before production, on a real iPhone** — the automated tests force the
fallback encoder to run in Chrome, which proves nothing about Safari itself.
Still unverified:

- compression works at all in Safari, with correct orientation, and how long
  the page freezes while the fallback encodes;
- whether the input limits (30 MiB, 50 megapixels, 16,384 px) are safe for a
  phone's memory. They are provisional: reassess them after this test;
- whether iOS hands over a JPEG when a HEIC photo is picked. Don't assume so:
  HEIC is rejected, with a message asking for a JPEG.

## Photo records and access

Each photo is two files in Cloud Storage and one `photoAssets/{photoId}`
document that says who may open them (`src/lib/photoAssets.ts`, `PhotoAsset` in
`src/types.ts`). A photo is exactly as visible as the recipe it is on.

**Limits.** A recipe has at most 3 photos of the dish and at most 12 photos in
all. Step photos, one per step, count towards the 12: with 3 of the dish there
is room for 9 steps with a photo, and with none, for 12. `photoIds` lists the
photos of the dish; `photoAssetIds` lists every photo.

**Life of a photo.**

| Status | Meaning | Who can open the files |
|---|---|---|
| `draft` | uploaded, not sent in | its owner |
| `submission` | waiting for an editor | its owner, editors |
| `published` | on a live recipe | whoever can read that recipe |
| `retired` | removed, files awaiting deletion | nobody |

It only moves forwards. A submission's photos can be published only on the
recipe that submission becomes, or the one its amendment is for. An editor can
take photos away; the only ones they can add are those the owner sent in for
that recipe. A record also says whether the photo was meant for the dish or for
a step (`kind`, `stepId`), but nothing checks yet that it is used there.

**How it is enforced.** Storage's rules can read only two Firestore documents,
so they can't look at the recipe. Each photo carries a copy of its recipe's
`access` and `circleEmails`, and `firestore.rules` refuses any commit that
changes who can see a recipe, or which photos it lists, unless every affected
photo changes with it. Removing 5 photos and retiring 4 of them is refused.

- One commit can change up to 15 photos. An amendment that replaces nearly all
  of 12 is therefore applied as two: some old photos go first, then the rest.
- `storage.rules` must not read a third document. The emulator allows it, the
  real service doesn't; a test counts them.
- The largest of these commits already read every document the rules may read
  (10 per write, 20 per commit). Adding one more read to them would break them.
- Files of retired photos stay in Storage, unreadable, until a cleanup step
  exists. Delete the files first and the record after: without the record
  nobody is allowed to delete them, and their owner could make them readable to
  themselves and editors again with a new record under the same id. For that
  reason only an editor can delete the record of a retired photo.

**Before photos go live** — none of this has been done or tried outside the
emulators:

1. **Verify email addresses.** The inner circle is a list of addresses, and
   anyone can currently sign up with someone else's. Required first.
2. **Open files with `getBlob()`, never `getDownloadURL()`.** A download URL
   keeps working after access is revoked (confirmed in the emulator). Check in a
   *test* Firebase project whether someone who may open a photo can obtain such
   a link themselves and still use it after being removed.
3. **Try the largest commits in that same test project**: publishing, removing
   and taking down 12 photos, with a circle of ten. The emulator allows 1,000
   rule expressions per *write*; if the real service counts the whole commit
   together, these are refused. Check there too that a commit writing the same
   photo twice (retired, then public) is refused, as it is in the emulator.
4. **Billing.** Cloud Storage needs the Blaze plan. Set a budget alert.
5. **CORS** on the bucket, for the site's own origins. `getBlob()` fails
   without it.
6. **Permission for Storage's rules to read Firestore** (the "Firebase Rules
   Firestore Service Agent" role). The Firebase CLI offers to grant it the
   first time these rules are deployed.
7. **Deploy in this order:** Firestore indexes, and wait until they are built;
   the site; straight after it, Firestore rules; then Storage rules. Pages left
   open from before need a reload to load recipes. Between the site and the
   Firestore rules, circle recipes can't be published, and editors can't
   correct or take down a published recipe, or approve an amendment. Leave
   Storage rules until uploading exists: once live, any signed-in user can store
   files with them.
8. **App Check:** watch its metrics before turning enforcement on.
9. **Test on a real iPhone**, as listed under "Photo compression", including
   its memory limits.

## Images

`src/images/` holds the real photographs, imported directly (as ES
modules) by the pages that use them, so Vite bundles, hashes, and
content-addresses them like any other build asset:

| File | Used by |
|---|---|
| `Presentation1.png` | Home hero banner, About hero banner (`HeroBanner`) |
| `IMG_3605.jpg` | About page photo box |
| `Picturewaffle.jpg` | Home page cut-out #1 (`cut-waffle`) |
| `Picture3.jpg` | Home page cut-out #2 (`cut-tomatoes`) |
| `eat-the-rainbow-…jpg` | Home page cut-out #3 (`cut-cake`, "Where everything is" section) |

`HeroBanner` and `ImageSlot` both still fall back gracefully (plain
gradient panel / empty drop-a-photo placeholder) if a referenced image is
ever missing, so a future missing asset degrades rather than breaking the
page.

## Design reference

`design-reference/` holds the original Claude Design output (`Common
Table.dc.html` and its runtime) as visual/interaction reference material.
It still opens directly in a browser (self-contained, no build step) but is
not part of the shipped app — see the PR/commit description for the full
breakdown of what's still required vs. reference-only.
