// Plain unit tests for src/lib/recipeSteps.ts — no Firestore/emulator
// needed, so this runs directly via `npm run test:unit`. It also gets swept
// up by `npm run test:rules`, harmlessly, same as ingredientNormalization.
import { describe, expect, test } from 'vitest';
import { legacyStepId, newStepId, normalizeStoredSteps } from '../src/lib/recipeSteps';
import type { FirestoreRecipeStep } from '../src/lib/firestoreRecipes';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('newStepId', () => {
  test('is a standard v4 UUID', () => {
    expect(newStepId()).toMatch(UUID_V4);
  });

  test('does not repeat', () => {
    const ids = new Set(Array.from({ length: 1000 }, () => newStepId()));
    expect(ids.size).toBe(1000);
  });

  test('falls back to getRandomValues when randomUUID is unavailable (plain-http pages)', () => {
    const original = crypto.randomUUID;
    Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true });
    try {
      expect(newStepId()).toMatch(UUID_V4);
    } finally {
      Object.defineProperty(crypto, 'randomUUID', { value: original, configurable: true });
    }
  });
});

describe('legacyStepId', () => {
  test('is legacy-{0-based index}', () => {
    expect(legacyStepId(0)).toBe('legacy-0');
    expect(legacyStepId(3)).toBe('legacy-3');
  });
});

describe('normalizeStoredSteps', () => {
  test('keeps an existing id', () => {
    const out = normalizeStoredSteps([{ id: 'abc', text: 'Boil.', uses: [] }]);
    expect(out[0].id).toBe('abc');
  });

  test('gives id-less (legacy) steps legacy-{index} by stored position', () => {
    const stored: FirestoreRecipeStep[] = [
      { text: 'One.', uses: [] },
      { text: 'Two.', uses: [] },
      { text: 'Three.', uses: [] },
    ];
    expect(normalizeStoredSteps(stored).map((s) => s.id)).toEqual(['legacy-0', 'legacy-1', 'legacy-2']);
  });

  test('a mix of stored and missing ids keeps the stored ones and uses the position for the rest', () => {
    const out = normalizeStoredSteps([
      { id: 'keep', text: 'One.', uses: [] },
      { text: 'Two.', uses: [] },
    ]);
    expect(out.map((s) => s.id)).toEqual(['keep', 'legacy-1']);
  });

  test('an empty or non-string id is treated as missing', () => {
    const stored = [
      { id: '', text: 'One.', uses: [] },
      { id: 42, text: 'Two.', uses: [] },
    ] as unknown as FirestoreRecipeStep[];
    expect(normalizeStoredSteps(stored).map((s) => s.id)).toEqual(['legacy-0', 'legacy-1']);
  });

  test('carries text and uses through, and photoSlotId only when present', () => {
    const uses = [{ q: 2, u: 'tbsp', n: 'oil' }];
    const out = normalizeStoredSteps([
      { id: 'a', text: 'Fry.', uses, photoSlotId: 'step-d1-1' },
      { id: 'b', text: 'Serve.', uses: [] },
    ]);
    expect(out[0]).toEqual({ id: 'a', text: 'Fry.', uses, photoSlotId: 'step-d1-1' });
    expect(out[1]).toEqual({ id: 'b', text: 'Serve.', uses: [] });
    expect('photoSlotId' in out[1]).toBe(false);
  });
});
