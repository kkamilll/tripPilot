"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export interface AsyncState<T> {
  data: T | undefined;
  error: unknown;
  loading: boolean;
  reload: () => void;
}

/** Ładuje dane, gdy zmieni się `key` (null = nie ładuj). Ignoruje odpowiedzi nieaktualnych zapytań. */
export function useAsync<T>(key: string | null, load: () => Promise<T>): AsyncState<T> {
  const [state, setState] = useState<{ key: string | null; data?: T; error?: unknown; loading: boolean }>({ key: null, loading: false });
  const [tick, setTick] = useState(0);
  const loader = useRef(load);
  loader.current = load;

  useEffect(() => {
    if (!key) {
      setState({ key, loading: false });
      return;
    }
    let alive = true;
    setState((s) => ({ key, loading: true, data: s.key === key ? s.data : undefined }));
    loader.current().then(
      (data) => alive && setState({ key, data, loading: false }),
      (error) => alive && setState({ key, error, loading: false })
    );
    return () => {
      alive = false;
    };
  }, [key, tick]);

  const reload = useCallback(() => setTick((n) => n + 1), []);
  return { data: state.key === key ? state.data : undefined, error: state.key === key ? state.error : undefined, loading: state.loading || state.key !== key, reload };
}
