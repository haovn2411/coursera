'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from './api';

type Resource<T> = { path: string | null; data: T | null; error: unknown; loading: boolean };
export function useResource<T>(path: string | null, identity = '') {
  const requestKey = `${path}::${identity}`;
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<Resource<T>>({
    path: null,
    data: null,
    error: null,
    loading: true,
  });
  useEffect(() => {
    if (!path) return;
    let active = true;
    const controller = new AbortController();
    // A microtask avoids synchronously updating React state inside an effect.
    Promise.resolve()
      .then(() => {
        if (active) setState({ path: requestKey, data: null, error: null, loading: true });
        return api<T>(path, { signal: controller.signal });
      })
      .then((data) => {
        if (active) setState({ path: requestKey, data, error: null, loading: false });
      })
      .catch((error: unknown) => {
        if (active) setState({ path: requestKey, data: null, error, loading: false });
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [path, requestKey, revision]);
  const reload = useCallback(() => setRevision((value) => value + 1), []);
  // Never render the preceding route's data while a new path is loading.
  return {
    ...(state.path === requestKey ? state : { path, data: null, error: null, loading: true }),
    reload,
  };
}
