'use client';

// A picture for a game that is already added: the server checks it and answers
// with the name the game keeps and the address it shows at.
import { useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import { crowd, showPath } from '@/lib/crowd/api';
import { mediaUrl } from '@/lib/mediaUrl';
import { Problem, useAction } from '../ui';
import styles from '../host.module.css';
import more from './more.module.css';

export function usePictures({ slug, token, game }) {
  const tt = useT();
  const { busy, problem, run } = useAction();
  const [added, setAdded] = useState({});
  const urlOf = (id) => (id ? mediaUrl(added[id] || game?.pictures?.[id]) : null);
  const upload = async (file, keep) => {
    const body = new FormData();
    body.append('picture', file);
    await run(async () => {
      const got = await crowd(showPath(slug, `games/${game.id}/picture/`), { token, body });
      setAdded((was) => ({ ...was, [got.picture]: got.url }));
      keep(got.picture);
    }, '', ['crowd.host.pictureFailed', 'The picture was not saved. Try again.']);
  };
  const picker = (id, keep, name) => (game ? (
    <div className={styles.row}>
      {/* Our own media at a small size: nothing for next/image to do. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {urlOf(id) && <img className={more.thumb} src={urlOf(id)} alt={name} />}
      <label className={more.file}>
        {busy ? tt('crowd.play.pictureSending', 'Sending…') : id ? tt('crowd.play.pictureChange', 'Change it') : tt('crowd.play.pictureAdd', 'Add a picture')}
        <input type="file" accept="image/png,image/jpeg,image/webp" aria-label={name} disabled={busy}
          onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) upload(file, keep); }} />
      </label>
      {id && <button type="button" className={styles.quiet} onClick={() => keep('')}>{tt('crowd.play.pictureRemove', 'Remove')}</button>}
    </div>
  ) : null);
  return { picker, urlOf, problem: <Problem text={problem} /> };
}
