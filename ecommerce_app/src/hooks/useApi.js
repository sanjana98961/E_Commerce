import { useCallback, useEffect, useRef, useState } from "react";
import { getErrorMessage } from "../requestMethod";

// Runs an async loader and tracks { data, loading, error }. Re-runs when deps change;
// results of a stale request (deps changed meanwhile) are ignored.
export const useApi = (loader, deps = [], { initialData = null, enabled = true } = {}) => {
  const [state, setState] = useState({ data: initialData, loading: enabled, error: null });
  const requestId = useRef(0);

  const run = useCallback(async () => {
    const id = ++requestId.current;
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const data = await loader();
      if (id === requestId.current) setState({ data, loading: false, error: null });
      return data;
    } catch (err) {
      if (id === requestId.current) setState((s) => ({ ...s, loading: false, error: getErrorMessage(err) }));
      return undefined;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => {
    if (enabled) run();
  }, [run, enabled]);

  const setData = useCallback((updater) => {
    setState((s) => ({ ...s, data: typeof updater === "function" ? updater(s.data) : updater }));
  }, []);

  return { ...state, reload: run, setData };
};
