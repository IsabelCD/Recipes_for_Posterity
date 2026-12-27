import type { AppState, FormState } from '../types';
import { INITIAL_PANTRY } from '../data/content';
import { newStepId } from '../lib/recipeSteps';

export function freshForm(submitter = ''): FormState {
  return {
    title: '', author: '', submitter, source: '', nationality: '', meal: 'Prato principal',
    tastes: [], portions: 4, time: 30, difficulty: 2, notes: '', access: 'public',
    ingredients: [{ q: '', u: '', n: '' }, { q: '', u: '', n: '' }, { q: '', u: '', n: '' }],
    steps: [
      { id: newStepId(), text: '', uses: [] },
      { id: newStepId(), text: '', uses: [] },
      { id: newStepId(), text: '', uses: [] },
    ],
    photos: [],
  };
}

export function initialAppState(): AppState {
  return {
    page: 'home', recipeId: 'bacalhau',
    signedIn: false, role: 'reader', currentUser: null, authLoading: true,
    pendingPage: '', signRole: 'reader', signMode: 'in',
    // The Admin page's real, Firestore-backed editor list — see
    // src/lib/usersRepo.ts's queryEditors and the auth-driven refresh in
    // AppStateContext.tsx.
    editors: [],
    signName: '', signEmail: '', signPass: '', signError: '',
    editorDraft: '', editorError: '',
    // Recipes now come from Firestore — see src/lib/recipesRepo.ts and the
    // auth-driven refresh in AppStateContext.tsx. Starts empty/loading;
    // src/data/recipes.ts's RECIPES array is still the seed script's input
    // (scripts/seedFirestoreRecipes.ts), just no longer read directly here.
    recipes: [], recipesLoading: true,
    // The moderation queue (editors only) and "my own submissions" (any
    // signed-in reader) both now come from Firestore — see
    // src/lib/submissionsRepo.ts and the auth-driven refresh in
    // AppStateContext.tsx.
    pending: [],
    mySubmissions: [], submissionsLoading: true,
    // Reports and asks now come from Firestore — see
    // src/lib/reportsRepo.ts, src/lib/asksRepo.ts, and the auth-driven
    // refresh in AppStateContext.tsx.
    takedowns: [],
    f: { q: '', nationality: 'Todas', meal: 'Todas', author: 'Todos', since: 'Qualquer altura', rating: 'Qualquer', time: 'Qualquer', difficulty: 'Qualquer', sort: 'Melhor avaliadas', tasteList: [] },
    circle: [], circleDraft: '', circleError: '',
    myRatings: {}, extraComments: {}, commentDraft: '', portionsById: {},
    commentReplies: {}, replyDrafts: {}, openReplies: {},
    pantry: INITIAL_PANTRY.slice(),
    pantryQuery: '', pantryOnlyComplete: false,
    rejected: [],
    queueReason: {}, queueNote: {},
    selected: [], ticked: {},
    reportOpen: false, reportText: '', reportKind: 'Ingrediente errado',
    asks: [], myAsks: [], publicAsks: [],
    askKind: 'Uma pergunta', askSubject: '', askText: '', askError: '', askReply: {}, askPublish: {},
    formStep: 1, formDone: false, formError: '',
    form: freshForm(),
    toast: '', lastTitle: '', openQ: 'q1',
    draftId: 'd' + Date.now(),
    editTarget: null,
  };
}
