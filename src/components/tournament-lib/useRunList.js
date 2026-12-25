'use client';

// What the signed-in person runs or helps to run: their tournaments, the ones
// they were given Production on, and their events. One reader for the production
// hub and for "Use it" on the public overlay pages.

import { useCallback, useEffect, useState } from 'react';
import { apiMessage } from '@/lib/apiMessage';
import { useViewer } from '@/lib/gating';
import { useT } from '@/i18n/LanguageProvider';
import { useAutoRefresh } from '@/lib/useLiveData';
import { API, ventFetch, toTournamentArray, tournamentStatus } from './tournamentApi';

const API_URL = process.env.NEXT_PUBLIC_API_URL;

/** Whether this row's broadcast is this person's to run. The server decides
    (`may_run_production`); every screen that offers Production asks here. */
export const mayRunBroadcast = (row) => row?.may_run_production !== false;

export default function useRunList() {
  const tt = useT();
  const viewer = useViewer();
  const [tournaments, setTournaments] = useState([]);
  const [events, setEvents] = useState([]);
  // Somebody else's tournaments this person was given Production on.
  const [helping, setHelping] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async ({ quiet = false } = {}) => {
    if (!viewer.token) return;
    if (!quiet) setLoading(true);
    if (!quiet) setError('');
    try {
      const [tRes, hRes, eRes] = await Promise.all([
        ventFetch(API.TOURNAMENT.ORGANIZER_LIST, { token: viewer.token }),
        ventFetch(API.TOURNAMENT.HELPING_LIST, { token: viewer.token }).catch(() => null),
        fetch(`${API_URL}/event/my-events/`, {
          headers: { Authorization: `Bearer ${viewer.token}` },
        }).then((r) => r.json()).catch(() => null),
      ]);
      setTournaments(toTournamentArray(tRes?.data ?? tRes).filter((t) => {
        const s = tournamentStatus(t);
        return s !== 'draft' && s !== 'cancelled';
      }));
      setHelping(toTournamentArray(hRes?.data ?? hRes)
        .filter((t) => mayRunBroadcast(t) && tournamentStatus(t) !== 'cancelled'));
      setEvents(eRes?.status === 'success' ? (eRes.data?.results || []) : []);
    } catch (err) {
      setError(apiMessage(tt, err, 'production.loadFailed', 'Could not load what you run.'));
    } finally {
      setLoading(false);
    }
  }, [viewer.token]); // eslint-disable-line react-hooks/exhaustive-deps

  // Decide nothing while the session is still being asked about.
  useEffect(() => {
    if (viewer.loading) return;
    if (!viewer.signedIn) { setLoading(false); return; }
    load();
  }, [viewer.loading, viewer.signedIn, load]);

  useAutoRefresh(() => load({ quiet: true }));

  const runnable = events.filter(mayRunBroadcast);
  // Somebody on a door is told why that event is not offered.
  const doorOnly = events.some((e) => e.role === 'door' && !mayRunBroadcast(e));
  return { tournaments, helping, events: runnable, doorOnly, loading, error, load };
}
