import type { Radius } from '../lib/filterLocations';

/** Filter state: the knobs the user can twist that affect which locations
 *  appear in the list and how distances are measured. Pure, serializable,
 *  unit-testable. Deliberately excludes transient UI state (expanded card,
 *  popup, animations) — those live in the component. */
export interface FiltersState {
  types: Set<string>;
  radius: Radius;
  anchorToUser: boolean;
}

export type FiltersAction =
  | { type: 'toggle-type'; key: string; on: boolean }
  | { type: 'clear-types' }
  | { type: 'set-radius'; radius: Radius }
  | { type: 'toggle-anchor' }
  | { type: 'set-anchor'; anchorToUser: boolean };

export function initialFilters(): FiltersState {
  return {
    types: new Set<string>(),
    radius: 'any',
    anchorToUser: true,
  };
}

export function reduceFilters(s: FiltersState, a: FiltersAction): FiltersState {
  switch (a.type) {
    case 'toggle-type': {
      const next = new Set(s.types);
      if (a.on) next.add(a.key);
      else next.delete(a.key);
      return { ...s, types: next };
    }
    case 'clear-types': {
      // No-op if already empty — preserve the state identity so the store's
      // change-detection skips notifying subscribers for a no-op dispatch.
      if (s.types.size === 0) return s;
      return { ...s, types: new Set<string>() };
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
