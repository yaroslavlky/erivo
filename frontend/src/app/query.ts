import { useEffect, useState } from "react";

import { errorMessage } from "../api";

interface QueryState<T> {
  data: T | undefined;
  error: string | null;
  loading: boolean;
}

export function useQuery<T>(fetcher: (() => Promise<T>) | null, deps: unknown[]) {
  const [state, setState] = useState<QueryState<T>>({
    data: undefined,
    error: null,
    loading: fetcher !== null,
  });
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!fetcher) {
      setState({ data: undefined, error: null, loading: false });
      return;
    }
    let active = true;
    setState((current) => ({ ...current, loading: true, error: null }));
    fetcher()
      .then((data) => {
        if (active) setState({ data, error: null, loading: false });
      })
      .catch((error: unknown) => {
        if (active) setState((current) => ({ ...current, error: errorMessage(error), loading: false }));
      });
    return () => {
      active = false;
    };
    // The caller controls the dependency list; fetcher is recreated on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revision, ...deps]);

  return { ...state, reload: () => setRevision((value) => value + 1) };
}
