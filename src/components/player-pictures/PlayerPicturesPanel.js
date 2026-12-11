'use client';

// Player pictures for this tournament, for anyone on its staff (inbox 660).
//
// CEO, 10 December 2026: "ANY OF THE STAFFS ADDED TO THE EVENT OR TOURNAMENT ON
// V-ENT WILL BE ABLE TO SNAP AND UPLOAD, THERE SHOULD BE A TAKE A PICTURE
// OPTION ON THE SITE ... WHEN THEY TAKE IT PICTURE, IT SHOWS HOW THE PICTURE
// WILL BE FRAMED." Pick the player, take a picture or choose one from the
// gallery, see it framed, press Use. It becomes that player's studio picture
// (the newest is the one the overlays use). Both ways go through the framing in
// src/lib/headFraming.js.

import { useRef, useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import { apiMessage } from '@/lib/apiMessage';
import { frameFile } from '@/lib/headFraming';
import UserPicker from '@/components/user-picker/UserPicker';
import UserChip from '@/components/user-chip/UserChip';
import PictureCapture from './PictureCapture';
import styles from './player-pictures-panel.module.css';

const API = process.env.NEXT_PUBLIC_API_URL;

export default function PlayerPicturesPanel({ tournamentRef, token, participants = [] }) {
  const tt = useT();
  const fileRef = useRef(null);
  const [player, setPlayer] = useState('');
  const [typed, setTyped] = useState('');
  const [capture, setCapture] = useState(null);   // null | { blob }
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState([]);

  const solo = (participants || [])
    .map((p) => ({ username: p?.participant?.username, name: p?.participant?.name }))
    .filter((p) => p.username);

  const chosen = (typed.trim().replace(/^@/, '') || player).trim();

  const open = (blob) => { setError(''); setNote(''); setCapture({ blob }); };

  const needPlayer = () => {
    if (chosen) return false;
    setError(tt('pictures.pickFirst', 'Choose which player this is first.'));
    return true;
  };

  const onGallery = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || needPlayer()) return;
    try {
      open(await frameFile(file));
    } catch {
      setError(tt('pictures.notImage', 'That file could not be read as a picture.'));
    }
  };

  const save = async (blob) => {
    setBusy(true);
    setError('');
    try {
      const form = new FormData();
      form.append('file', blob, 'player.jpg');
      form.append('player', chosen);
      form.append('name', `${chosen} picture`);
      const res = await fetch(`${API}/tournament/${tournamentRef}/studio/player-picture/`, {
        method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form,
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.status === 'success') {
        setDone((list) => [{ username: chosen, url: body.data?.added?.url }, ...list]);
        setNote(tt('pictures.saved', 'Saved. This is now the picture of @{player} on air.').replace('{player}', chosen));
        setCapture(null);
      } else {
        setError(apiMessage(tt, body, 'pictures.saveFailed', 'The picture was not saved. Try again.'));
      }
    } catch {
      setError(tt('pictures.saveFailed', 'The picture was not saved. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.panel}>
      <h2 className={styles.title}>{tt('pictures.title', 'Player pictures')}</h2>
      <p className={styles.sub}>
        {tt('pictures.sub', 'Choose the player, take their picture and check how it is framed. The newest picture of a player is the one the overlays use.')}
      </p>

      {error && <p className={styles.error} role="alert">{error}</p>}
      {note && <p className={styles.note} role="status">{note}</p>}

      {solo.length > 0 && (
        <div className={styles.chips} role="group" aria-label={tt('pictures.players', 'Players')}>
          {solo.map((p) => (
            <button key={p.username} type="button" aria-pressed={!typed.trim() && player === p.username}
                    className={styles.chip}
                    onClick={() => { setPlayer(p.username); setTyped(''); }}>
              {p.name || p.username}
            </button>
          ))}
        </div>
      )}

      <div className={styles.field}>
        <span className={styles.label}>{tt('pictures.otherPlayer', 'Or search for a player')}</span>
        <UserPicker value={typed} onChange={(v) => setTyped(v || '')} token={token}
                    placeholder={tt('pictures.usernamePlaceholder', 'username')} />
      </div>

      <div className={styles.actions}>
        <button type="button" className={styles.primary}
                onClick={() => { if (!needPlayer()) open(null); }}>
          {tt('pictures.take', 'Take a picture')}
        </button>
        <button type="button" className={styles.secondary}
                onClick={() => { if (!needPlayer()) fileRef.current?.click(); }}>
          {tt('pictures.gallery', 'Upload from gallery')}
        </button>
        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp"
               className={styles.hidden} onChange={onGallery} />
      </div>

      {done.length > 0 && (
        <ul className={styles.done}>
          {done.map((d, i) => (
            <li key={`${d.username}-${i}`} className={styles.doneRow}>
              {d.url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img className={styles.thumb} src={d.url} alt={`@${d.username}`} />
              )}
              <UserChip user={{ username: d.username }} size={24} />
            </li>
          ))}
        </ul>
      )}

      {capture && (
        <PictureCapture blob={capture.blob} busy={busy}
                        onUse={save} onClose={() => setCapture(null)} />
      )}
    </div>
  );
}
