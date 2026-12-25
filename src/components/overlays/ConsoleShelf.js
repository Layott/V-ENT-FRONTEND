'use client';

// The shelf inside a console's Production tab: the owner's own list of ready
// overlays, the tournament's game already chosen, and "Use it" that adds one and
// hands it to the editor.

import { useEffect, useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import OverlayShelf, { LibraryWait } from './OverlayShelf';
import useLibrary from './useLibrary';
import { addTemplate } from './addTemplate';
import { gameOfTournament } from './shelfModel';
import styles from './shelf.module.css';

const API = process.env.NEXT_PUBLIC_API_URL;

export default function ConsoleShelf({ kind, ownerRef, token, onUsed, ask }) {
  const tt = useT();
  const { library, failed, load } = useLibrary(`${kind}/${ownerRef}/overlays/library/`);
  const [tournament, setTournament] = useState(null);
  const [adding, setAdding] = useState('');
  const [refused, setRefused] = useState({ slug: '', text: '' });

  useEffect(() => {
    if (kind !== 'tournament' || !token) return undefined;
    let gone = false;
    const read = (ref) => fetch(`${API}/tournament/view-tournament/${ref}/`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json());
    read(ownerRef)
      // Renamed while this console was open: its new address is asked once.
      .then((body) => (body?.status === 'moved' && body.data?.slug ? read(body.data.slug) : body))
      .then((body) => { if (!gone && body?.status === 'success') setTournament(body.data); })
      // Without it the shelf opens on every game.
      .catch(() => {});
    return () => { gone = true; };
  }, [kind, ownerRef, token]);

  // Asked before anything is added: "Keep editing" adds nothing.
  const use = (format) => { if (!adding) ask(() => add(format)); };

  const add = async (format) => {
    setAdding(format.slug);
    setRefused({ slug: '', text: '' });
    const answer = await addTemplate(tt, { kind, ref: ownerRef, token, key: format.key, name: format.name });
    if (answer.overlay) await onUsed(answer.overlay.id);
    else setRefused({ slug: format.slug, text: answer.error });
    setAdding('');
  };

  if (!library) return <LibraryWait failed={failed} onRetry={load} />;
  return (
    <OverlayShelf kind={kind} library={library} initialGame={gameOfTournament(tournament)}
                  tournament={tournament}
                  onUse={use} busy={Boolean(adding)} level={4}
                  under={(f) => (refused.slug === f.slug
                    ? <p className={styles.error} role="alert">{refused.text}</p> : null)} />
  );
}
