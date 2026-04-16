import { describe, it, expect } from 'vitest';
import {
  initialFilters,
  reduceFilters,
  createStore,
  type FiltersState,
  type FiltersAction,
} from './filters-state';

describe('reduceFilters', () => {
  it('initial state has empty types (no filter), any radius, anchored to user', () => {
    const s = initialFilters();
    expect(s.types.size).toBe(0);
    expect(s.radius).toBe('any');
    expect(s.anchorToUser).toBe(true);
  });

  it('toggle-type on adds to the set', () => {
    const s = reduceFilters(initialFilters(), { type: 'toggle-type', key: 'coffee-shop', on: true });
    expect(s.types.has('coffee-shop')).toBe(true);
    expect(s.types.size).toBe(1);
  });

  it('toggle-type off removes from the set', () => {
    const s1 = reduceFilters(initialFilters(), { type: 'toggle-type', key: 'coffee-shop', on: true });
    const s2 = reduceFilters(s1, { type: 'toggle-type', key: 'coffee-shop', on: false });
    expect(s2.types.has('coffee-shop')).toBe(false);
    expect(s2.types.size).toBe(0);
  });

  it('toggle-type on then on again for a different key adds both', () => {
    const s1 = reduceFilters(initialFilters(), { type: 'toggle-type', key: 'coffee-shop', on: true });
    const s2 = reduceFilters(s1, { type: 'toggle-type', key: 'bakery', on: true });
    expect(s2.types.has('coffee-shop')).toBe(true);
    expect(s2.types.has('bakery')).toBe(true);
    expect(s2.types.size).toBe(2);
  });

  it('toggle-type returns a new Set instance (immutability)', () => {
    const s1 = initialFilters();
    const s2 = reduceFilters(s1, { type: 'toggle-type', key: 'cafe', on: true });
    expect(s2.types).not.toBe(s1.types);
  });

  it('clear-types empties the set', () => {
    const s1 = reduceFilters(initialFilters(), { type: 'toggle-type', key: 'coffee-shop', on: true });
    const s2 = reduceFilters(s1, { type: 'toggle-type', key: 'bakery', on: true });
    expect(s2.types.size).toBe(2);
    const s3 = reduceFilters(s2, { type: 'clear-types' });
    expect(s3.types.size).toBe(0);
  });

  it('clear-types on already-empty state returns same reference (no-op)', () => {
    const s1 = initialFilters();
    const s2 = reduceFilters(s1, { type: 'clear-types' });
    // Same reference -> store won't notify subscribers. Cheap optimization
    // that avoids a spurious render on, e.g., mount-time "clear" calls.
    expect(s2).toBe(s1);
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
    // Reducer returns same state reference -> listener NOT called.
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
