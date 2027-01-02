'use client';

// Choosing a picture, and where it stands (inbox 775). The server checks the
// file and redraws it; the host approves it before it reaches the screen.
import { useEffect, useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import { mediaUrl } from '@/lib/mediaUrl';
import styles from './phone.module.css';

const MOST = 5 * 1024 * 1024;

export default function Picture({ file, kept, state, busy, onPick, onRemove }) {
  const tt = useT();
  const [preview, setPreview] = useState('');
  const [tooBig, setTooBig] = useState(false);
  useEffect(() => {
    if (!file) { setPreview(''); return undefined; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const shown = preview || mediaUrl(kept);
  const said = {
    waiting: tt('crowd.play.pictureWaiting', 'Waiting for the host to approve it.'),
    approved: tt('crowd.play.pictureApproved', 'Approved. It shows on the stream.'),
    refused: tt('crowd.play.pictureRefused', 'The host did not use it. Try another.'),
  }[state];

  return (
    <div className={styles.field}>
      {tt('crowd.play.picture', 'Your picture')}
      <div className={styles.picrow}>
        {/* A file on the phone or our own media, at 56px: nothing for next/image to do. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {shown && <img src={shown} alt={tt('crowd.play.pictureAlt', 'The picture you chose')} />}
        <label className={styles.file}>
          {busy ? tt('crowd.play.pictureSending', 'Sending…')
            : shown ? tt('crowd.play.pictureChange', 'Change it') : tt('crowd.play.pictureAdd', 'Add a picture')}
          <input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy}
            onChange={(e) => {
              const picked = e.target.files?.[0];
              e.target.value = '';
              if (!picked) return;
              setTooBig(picked.size > MOST);
              if (picked.size <= MOST) onPick(picked);
            }} />
        </label>
        {shown && onRemove && (
          <button type="button" className={styles.btn} disabled={busy} onClick={onRemove}>
            {tt('crowd.play.pictureRemove', 'Remove')}
          </button>
        )}
      </div>
      {tooBig && <p className={styles.problem} role="alert">{tt('crowd.play.pictureBig', 'Use a picture of 5 MB or less.')}</p>}
      {said && <p className={styles.meta} role="status">{said}</p>}
    </div>
  );
}
