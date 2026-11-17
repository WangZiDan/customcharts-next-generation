import { useEffect, useMemo, useState } from "react";

export interface ListLoadState<T> {
  data: T[] | null;
  loading: boolean;
  error: string;
}

/** Keep the last successful list, and ignore responses superseded by a newer load. */
export function createListLoader<T>(notify: (state: ListLoadState<T>) => void) {
  let state: ListLoadState<T> = { data: null, loading: true, error: "" };
  let generation = 0;
  return {
    invalidate() { generation += 1; },
    async load(fetchList: () => Promise<T[]>): Promise<T[] | undefined> {
      const request = ++generation;
      state = { ...state, loading: true };
      notify(state);
      try {
        const data = await fetchList();
        if (request !== generation) return;
        state = { data, loading: false, error: "" };
        notify(state);
        return data;
      } catch (error) {
        if (request !== generation) return;
        state = {
          ...state,
          loading: false,
          error: error instanceof Error && error.message ? error.message : "加载失败，请重试",
        };
        notify(state);
      }
    },
  };
}

export function useListLoad<T>() {
  const [state, setState] = useState<ListLoadState<T>>({ data: null, loading: true, error: "" });
  const loader = useMemo(() => createListLoader<T>(setState), []);
  useEffect(() => () => loader.invalidate(), [loader]);
  return { ...state, load: loader.load };
}
