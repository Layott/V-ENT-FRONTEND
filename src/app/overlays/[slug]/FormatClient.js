'use client';

import Link from 'next/link';
import { useState } from 'react';
import FormatPreview, { takePreview } from '@/components/overlays/FormatPreview';
import { LibraryWait } from '@/components/overlays/OverlayShelf';
import UseOverlay from '@/components/overlays/UseOverlay';
import useLibrary from '@/components/overlays/useLibrary';
import { needsLine } from '@/components/overlays/needsWords';
import { kindFor, twinOf } from '@/components/overlays/shelfModel';
import { useT } from '@/i18n/LanguageProvider';
import OverlayShell from '../OverlayShell';
import styles from '../overlays.module.css';

export default function FormatClient({ slug, initial }) {
  const tt = useT();
  const { library, failed, load } = useLibrary('tournament/overlay-library/', initial);
  const [replay, setReplay] = useState(0);
  const format = library?.formats.find((f) => f.slug === slug);

  if (!library || !format) {
    return (
      <OverlayShell>
        <h1 className={styles.title}>{tt('library.title', 'Overlays ready to use')}</h1>
        {library
          ? <p className={styles.intro}>{tt('library.gone', 'There is no overlay at this address.')}</p>
          : <LibraryWait failed={failed} onRetry={load} />}
        <Link href="/overlays" className={styles.back}>{tt('library.all', 'All overlays')}</Link>
      </OverlayShell>
    );
  }

  const kind = kindFor(format, null);
  const own = tt(`overlay.tpl.${kind}.${format.key}.name`, format.name);
  // Two designs can share a name, one for each kind of owner.
  const twin = twinOf(format, library.formats);
  let name = own;
  if (twin === 'event') name = tt('library.nameForEvents', '{name} for events').replace('{name}', () => own);
  if (twin === 'tournament') {
    name = tt('library.nameForTournaments', '{name} for tournaments').replace('{name}', () => own);
  }
  let how = tt('library.useHow', 'It is added to your tournament or event, fills itself from it, and opens so you can change its colours, words, fonts and logo.');
  if (!format.for.includes('event')) {
    how = tt('library.useHowTournament', 'It is added to your tournament, fills itself from it, and opens so you can change its colours, words, fonts and logo.');
  } else if (!format.for.includes('tournament')) {
    how = tt('library.useHowEvent', 'It is added to your event, fills itself from it, and opens so you can change its colours, words, fonts and logo.');
  }
  const needs = needsLine(format.needs, tt);
  const labels = (keys, list) => keys.map((k) => list.find((x) => x.key === k)?.label).filter(Boolean).join(', ');
  const alike = library.formats.filter((f) => f.slug !== slug && f.moments[0] === format.moments[0]
    && f.for.some((o) => format.for.includes(o))).slice(0, 8);
  const facts = [
    [tt('library.game', 'Game'), labels(format.games, library.games)],
    [tt('library.when', 'When'), labels(format.moments, library.moments)],
    [tt('library.size', 'Size'), tt('library.sizeValue', '{w} by {h} pixels')
      .replace('{w}', String(format.size[0])).replace('{h}', String(format.size[1]))],
    [tt('library.covers', 'Covers'), format.full_screen
      ? tt('library.wholeScreen', 'The whole screen')
      : tt('library.overPicture', 'Part of the screen, over your picture')],
    // What to size a camera, a game or a clip to in OBS.
    ...(format.windows || []).map(([x, y, w, h], i, all) => [
      all.length > 1 ? tt('library.windowNumber', 'Video window {n}').replace('{n}', String(i + 1)) : tt('library.window', 'Video window'),
      tt('library.windowValue', '{w} by {h} pixels, {x} from the left and {y} from the top')
        .replace('{w}', String(w)).replace('{h}', String(h)).replace('{x}', String(x)).replace('{y}', String(y)),
    ]),
  ];

  return (
    <OverlayShell>
      <Link href="/overlays" className={styles.back}>{tt('library.all', 'All overlays')}</Link>
      <h1 className={styles.title}>{name}</h1>
      <p className={styles.intro}>{tt(`overlay.tpl.${kind}.${format.key}.detail`, format.says)}</p>

      <div className={styles.two}>
        <div className={styles.panel}>
          <FormatPreview kind={kind} format={format} replay={replay} />
          <button type="button" className={styles.play}
                  onClick={() => { takePreview(kind, format.key); setReplay((n) => n + 1); }}>
            {tt('library.play', 'Play it')}
          </button>
          <dl className={styles.facts}>
            {facts.map(([term, value]) => (
              <div key={term}>
                <dt>{term}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          {needs && <p className={styles.needs}>{needs}</p>}
        </div>

        <section className={styles.panel} id="use">
          <h2 className={styles.h2}>{tt('library.use', 'Use it')}</h2>
          <p className={styles.intro}>{how}</p>
          <UseOverlay format={format} games={library.games} />
        </section>
      </div>

      {/* Reviews of this design belong here (R90). The site has no Reviews
          model yet (inbox 721), so nothing is drawn: no invented reviews. */}

      {alike.length > 0 && (
        <section className={styles.alike}>
          <h2 className={styles.h2}>{tt('library.alike', 'For the same moment')}</h2>
          <div className={styles.links}>
            {alike.map((f) => (
              <Link key={f.slug} href={`/overlays/${f.slug}`} className={styles.alikeLink}>{f.name}</Link>
            ))}
          </div>
        </section>
      )}
    </OverlayShell>
  );
}
