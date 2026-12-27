import type { Access, Recipe } from '../types';
import { INGREDIENT_ALIASES } from '../data/ingredientAliases';

export function stars(n: number): string {
  const k = Math.round(n);
  return '★★★★★'.slice(0, k) + '☆☆☆☆☆'.slice(0, 5 - k);
}

export function dateLabel(iso: string): string {
  const d = new Date(iso + 'T12:00:00');
  return d.toLocaleDateString('pt-PT', { day: 'numeric', month: 'long', year: 'numeric' });
}

export function timeText(m: number): string {
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60 ? `${m % 60}m` : ''}`.trim() : `${m} min`;
}

// Round to 2dp, dropping trailing zeroes; whole numbers show with no decimal.
export function fmt(n: number): string {
  const v = Math.round(n * 100) / 100;
  if (Math.abs(v - Math.round(v)) < 0.01) return String(Math.round(v));
  return String(v >= 10 ? Math.round(v) : Math.round(v * 10) / 10);
}

const MEAL_ICONS: Record<string, string> = {
  'Pequeno-almoço': 'ph-coffee', Entrada: 'ph-bowl-food', 'Prato principal': 'ph-cooking-pot',
  Acompanhamento: 'ph-carrot', Sobremesa: 'ph-cake', Pastelaria: 'ph-bread', Lanche: 'ph-cookie',
  Bebida: 'ph-wine',
};

export function mealIcon(meal: string): string {
  return MEAL_ICONS[meal] || 'ph-fork-knife';
}

export function host(u: string): string {
  try {
    return new URL(u).hostname.replace('www.', '');
  } catch {
    return u;
  }
}

// The canonical key for an ingredient line — used exclusively for
// matching/aggregation (cupboard ticking, recipe-match, shopping-list
// totals). Never used as the display name: callers keep showing
// whatever the recipe/pantry actually says (see src/state/selectors.ts).
//
// Two steps only: (1) take the head phrase before the first comma,
// lowercase it and collapse whitespace — "Tomatoes, chopped" →
// "tomatoes"; (2) look the whole phrase up in INGREDIENT_ALIASES. A
// phrase not in that list is returned exactly as cleaned — there is no
// generic singularization step, so an uncountable word that happens to
// end in "s" ("hummus", "couscous", "asparagus") is never corrupted, and
// a multi-word distinction ("tomato paste" vs "tomato sauce" vs "cherry
// tomato") can never collapse onto a shorter word by accident, since the
// lookup is always on the entire phrase.
export function normalizeIngredient(name: string): string {
  const cleaned = name.split(',')[0].trim().toLowerCase().replace(/\s+/g, ' ');
  return INGREDIENT_ALIASES[cleaned] || cleaned;
}

// Basics are assumed to be in every kitchen and never counted as missing.
export function isBasic(name: string): boolean {
  const n = name.toLowerCase();
  return n.indexOf('water') === 0 || n.indexOf('salt,') === 0 || n === 'salt' || n.indexOf('pepper') === 0;
}

export function accessWords(a: Access): string {
  return a === 'owner' ? 'Só eu' : a === 'circle' ? 'O meu círculo restrito' : 'Todos';
}

// A plain-text version of a recipe (title, ingredients, method), handed
// straight to Google Translate's text tool via URL params. Recipes are
// always submitted in English now (see src/types.ts), so the source
// language is fixed. This app has no per-recipe URL for Google's own
// page-translate proxy to fetch — it's a client-only SPA with a single
// static shell, never server-rendered per recipe — so translating the
// recipe's own text directly is what actually works here, rather than
// pointing Google at a page it could only see empty.
export function translateUrl(r: Recipe): string {
  const ingredientLines = r.ingredients.map((i) => (i.qb ? `q.b. ${i.n}` : `${i.q}${i.u ? ` ${i.u}` : ''} ${i.n}`.trim()));
  const stepLines = r.steps.map((st, i) => `${i + 1}. ${st.text}`);
  const text = [r.title, '', 'Ingredients:', ...ingredientLines, '', 'Method:', ...stepLines].join('\n');
  return `https://translate.google.com/?sl=en&tl=pt&text=${encodeURIComponent(text)}&op=translate`;
}
