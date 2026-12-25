'use client';

// The game house's branches, stations and connected system (inbox 757), held
// once for both sections. Every write answers the whole body, which replaces it.

import { useCallback, useEffect, useRef, useState } from 'react';
import { apiMessage } from '@/lib/apiMessage';
import { useAutoRefresh } from '@/lib/useLiveData';
import { useT } from '@/i18n/LanguageProvider';

const API = process.env.NEXT_PUBLIC_API_URL;

export default function useHouse(orgRef, token) {
  const tt = useT();
  const [house, setHouse] = useState(null);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  // A refresh that left before a write must not draw over its answer.
  const turn = useRef(0);
  const base = `/organization/${encodeURIComponent(orgRef || '')}/house/`;

  const request = useCallback(async (method, path, body) => {
    const res = await fetch(`${API}${base}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok && data?.status === 'success', data };
  }, [base, token]);

  const load = useCallback(async ({ quiet = false } = {}) => {
    if (!orgRef || !token) return;
    const mine = turn.current;
    const fallback = tt('orgHouse.loadFailed', 'The stations could not be loaded.');
    if (!quiet) setProblem('');
    try {
      const { ok, data } = await request('GET', '');
      if (mine !== turn.current) return;
      if (ok) {
        setHouse(data.data);
        setProblem('');
      } else if (!quiet) setProblem(apiMessage(tt, data, 'orgHouse.loadFailed', 'The stations could not be loaded.'));
    } catch {
      if (!quiet) setProblem(fallback);
    }
  }, [orgRef, token, request, tt]);

  useEffect(() => { load(); }, [load]);
  useAutoRefresh(() => load({ quiet: true }), [base, token], { interval: 30000, enabled: !busy });

  // Answers '' when it worked, else the sentence to show beside what was pressed.
  const send = async (method, path, body, key, fallback) => {
    turn.current += 1;
    setBusy(true);
    try {
      const { ok, data } = await request(method, path, body);
      if (!ok) {
        // The list may have moved under them (a system connected, a row removed).
        load({ quiet: true });
        return apiMessage(tt, data, key, fallback);
      }
      setHouse(data.data);
      return '';
    } catch {
      return tt(key, fallback);
    } finally {
      setBusy(false);
    }
  };

  return { house, problem, busy, load, send };
}
