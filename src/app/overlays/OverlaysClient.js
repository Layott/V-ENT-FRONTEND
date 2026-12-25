'use client';

import { useState } from 'react';
import OverlayShelf, { LibraryWait } from '@/components/overlays/OverlayShelf';
import UseOverlay from '@/components/overlays/UseOverlay';
import useLibrary from '@/components/overlays/useLibrary';
import { useT } from '@/i18n/LanguageProvider';
import OverlayShell from './OverlayShell';
import styles from './overlays.module.css';

export default function OverlaysClient({ initial }) {
  const tt = useT();
  const { library, failed, load } = useLibrary('tournament/overlay-library/', initial);
  // The card whose "Use it" is open.
  const [using, setUsing] = useState('');
  return (
    <OverlayShell>
      <h1 className={styles.title}>{tt('library.title', 'Overlays ready to use')}</h1>
      <p className={styles.intro}>
        {tt('library.intro', 'Pick your game, then the moment of the show. Each one fills itself from your tournament or event, and you can change its colours, words, fonts and logo.')}
      </p>
      {library
        ? (
          <OverlayShelf library={library} linked expands openedSlug={using}
                        onUse={(f) => setUsing((was) => (was === f.slug ? '' : f.slug))}
                        under={(f) => (using === f.slug ? <UseOverlay format={f} games={library.games} /> : null)} />
        )
        : <LibraryWait failed={failed} onRetry={load} />}
    </OverlayShell>
  );
}
