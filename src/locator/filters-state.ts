import type { CafeCategory } from '../services/types';
import type { Radius } from '../lib/filterCafes';

/** Filter state: the three knobs the user can twist that affect which cafes
 *  appear in the list and how distances are measured. Pure, serializable,
 *  unit-testable. Deliberately excludes transient UI state (expanded card,
 *  popup, animations) — those live in the component. */
export interface FiltersState {
  categories: Set<CafeCategory>;
  radius: Radius;
  anchorToUser: boolean;
}

export type FiltersAction =
  | { type: 'toggle-category'; cat: CafeCategory; on: boolean }
  | { type: 'set-radius'; radius: Radius }
  | { type: 'toggle-anchor' }
  | { type: 'set-anchor'; anchorToUser: boolean };

export function initialFilters(): FiltersState {
  return {
    categories: new Set<CafeCategory>(['coffeeshop', 'cafe', 'other']),
    radius: 'any',
    anchorToUser: true,
  };
}

export function reduceFilters(s: FiltersState, a: FiltersAction): FiltersState {
  switch (a.type) {
    case 'toggle-category': {
      const next = new Set(s.categories);
      if (a.on) next.add(a.cat);
      else next.delete(a.cat);
      return { ...s, categories: next };
    }
    case 'set-radius':
      return { ...s, radius: a.radius };
    case 'toggle-anchor':
      return { ...s, anchorToUser: !s.anchorToUser };
    case 'set-anchor':
      return { ...s, anchorToUser: a.anchorToUser };
  }
}

/** Lightweight store: reduce on dispatch, notify subscribers. ~15 lines,
 *  no dependency. Subscribers receive the new state; they should pull
 *  whatever they need via render/side-effect functions. */
export interface Store<S, A> {
  getState(): S;
  dispatch(action: A): void;
  subscribe(listener: (s: S) => void): () => void;
}

export function createStore<S, A>(
  reducer: (s: S, a: A) => S,
  initial: S,
): Store<S, A> {
  let state = initial;
  const listeners = new Set<(s: S) => void>();
  return {
    getState: () => state,
    dispatch: (action) => {
      const next = reducer(state, action);
      if (next === state) return;
      state = next;
      for (const l of listeners) l(state);
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}
