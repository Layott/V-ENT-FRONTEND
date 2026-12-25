'use client';

// The show's kit, built in fonts and studio files, as the server says them.
// One hook for the overlay editor and the kit screen, so both offer the same
// colours, fonts and pictures.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { looksApi, onMoving } from '@/lib/overlayLooks';

export default function useShowKit(kind, ownerRef, token, on = true) {
  const api = useMemo(() => looksApi(kind, ownerRef, token), [kind, ownerRef, token]);
  const [state, setState] = useState({ kit: null, assets: [], failed: null, loading: true });

  const reload = useCallback(async () => {
    const [kit, files] = await Promise.all([api.kit(), api.assets()]);
    if (!kit.ok || !files.ok) {
      setState((s) => ({ ...s, loading: false, failed: kit.ok ? files : kit }));
      return null;
    }
    const next = {
      kit: kit.data.kit, version: kit.data.version, logos: kit.data.logos || {},
      builtin: kit.data.builtin_fonts || [], assets: files.data.assets || [],
      accepts: files.data.accepts || [], failed: null, loading: false,
    };
    setState(next);
    return next;
  }, [api]);

  useEffect(() => { if (on && ownerRef && token) reload(); }, [on, ownerRef, token, reload]);
  useEffect(() => {
    if (!on) return undefined;
    return onMoving(() => reload);
  }, [on, reload]);

  /** Upload one file; resolves to `{asset}` or `{failed}`. */
  const upload = useCallback(async (file) => {
    const answer = await api.upload(file);
    if (!answer.ok) return { failed: answer };
    const assets = answer.data.assets || [];
    setState((s) => ({ ...s, assets }));
    const asset = assets.reduce((best, a) => (!best || a.id > best.id ? a : best), null);
    return { asset };
  }, [api]);

  return { ...state, api, reload, upload };
}
