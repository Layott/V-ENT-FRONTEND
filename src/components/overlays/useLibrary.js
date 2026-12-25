'use client';

// The server's list of ready overlays: what the server page already had, or
// asked for here, with a way to ask again after a failure.

import { useCallback, useEffect, useState } from 'react';

const API = process.env.NEXT_PUBLIC_API_URL;

export default function useLibrary(path = 'tournament/overlay-library/', initial = null) {
  const [library, setLibrary] = useState(initial);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const res = await fetch(`${API}/${path}`);
      const body = await res.json();
      if (body?.status === 'success') setLibrary(body.data);
      else setFailed(true);
    } catch {
      setFailed(true);
    }
  }, [path]);

  const have = !!initial;
  useEffect(() => { if (!have) load(); }, [have, load]);

  return { library, failed, load };
}
