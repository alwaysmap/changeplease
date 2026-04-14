import { describe, it, expect } from 'vitest';
import {
  initialFilters,
  reduceFilters,
  createStore,
  type FiltersState,
  type FiltersAction,
} from './filters-state';

describe('reduceFilters', () => {
  it('initial state has all three categories, any radius, anchored to user', () => {
    const s = initialFilters();
    expect(s.categories).toEqual(new Set(['coffeeshop', 'cafe', 'other']));
    expect(s.radius).toBe('any');
    expect(s.anchorToUser).toBe(true);
  });

  it('toggle-category off removes from the set', () => {
    const s = reduceFilters(initialFilters(), { type: 'toggle-category', cat: 'cafe', on: false });
    expect(s.categories.has('cafe')).toBe(false);
    expect(s.categories.size).toBe(2);
  });

  it('toggle-category on adds back', () => {
    const s1 = reduceFilters(initialFilters(), { type: 'toggle-category', cat: 'cafe', on: false });
    const s2 = reduceFilters(s1, { type: 'toggle-category', cat: 'cafe', on: true });
    expect(s2.categories.has('cafe')).toBe(true);
  });

  it('toggle-category returns a new Set instance (immutability)', () => {
    const s1 = initialFilters();
    const s2 = reduceFilters(s1, { type: 'toggle-category', cat: 'cafe', on: false });
    expect(s2.categories).not.toBe(s1.categories);
  });

  it('set-radius updates radius', () => {
    const s = reduceFilters(initialFilters(), { type: 'set-radius', radius: 3 });
    expect(s.radius).toBe(3);
  });

  it('toggle-anchor flips', () => {
    const s1 = reduceFilters(initialFilters(), { type: 'toggle-anchor' });
    expect(s1.anchorToUser).toBe(false);
    const s2 = reduceFilters(s1, { type: 'toggle-anchor' });
    expect(s2.anchorToUser).toBe(true);
  });

  it('set-anchor true/false', () => {
    const s = reduceFilters(initialFilters(), { type: 'set-anchor', anchorToUser: false });
    expect(s.anchorToUser).toBe(false);
  });
});

describe('createStore', () => {
  it('dispatches actions and notifies subscribers', () => {
    const store = createStore<FiltersState, FiltersAction>(reduceFilters, initialFilters());
    let calls = 0;
    let last: FiltersState | null = null;
    store.subscribe((s) => { calls++; last = s; });
    store.dispatch({ type: 'set-radius', radius: 3 });
    expect(calls).toBe(1);
    expect((last as FiltersState | null)?.radius).toBe(3);
  });

  it('does not notify subscribers when state is unchanged (identity)', () => {
    const store = createStore<FiltersState, FiltersAction>((s) => s, initialFilters());
    let calls = 0;
    store.subscribe(() => { calls++; });
    store.dispatch({ type: 'set-radius', radius: 3 });
    // Reducer returns same state reference → listener NOT called.
    expect(calls).toBe(0);
  });

  it('unsubscribe stops notifications', () => {
    const store = createStore<FiltersState, FiltersAction>(reduceFilters, initialFilters());
    let calls = 0;
    const off = store.subscribe(() => { calls++; });
    store.dispatch({ type: 'set-radius', radius: 1 });
    off();
    store.dispatch({ type: 'set-radius', radius: 3 });
    expect(calls).toBe(1);
  });
});
