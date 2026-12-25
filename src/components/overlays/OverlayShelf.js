'use client';

// The shelf of ready overlays: game first, then by moment, a search box, the
// real file playing with sample words, and "Use it". The console and the public
// page both draw this; what "Use it" does is theirs (`onUse`, `under`).

import Link from 'next/link';
import { useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import FormatPreview, { takePreview } from './FormatPreview';
import { FIRST, byMoment, forGame, gamesFor, kindFor, otherGame, searchFormats } from './shelfModel';
import { needsLine } from './needsWords';
import styles from './shelf.module.css';

function Card({ format, kind, linked, title: Title, onUse, busy, opened, under, hidden, other }) {
  const tt = useT();
  const [replay, setReplay] = useState(0);
  const shown = kindFor(format, kind);
  const name = tt(`overlay.tpl.${shown}.${format.key}.name`, format.name);
  const play = () => { takePreview(shown, format.key); setReplay((n) => n + 1); };
  const needs = needsLine(format.needs, tt);
  return (
    <article className={styles.card} hidden={hidden}>
      <FormatPreview kind={shown} format={format} replay={replay} />
      <div className={styles.body}>
        <Title className={styles.name}>
          {linked ? <Link href={`/overlays/${format.slug}`} className={styles.nameLink}>{name}</Link> : name}
          {linked && !format.for.includes('tournament') && (
            <span className={styles.tag}>{tt('library.forEvents', 'For events')}</span>
          )}
        </Title>
        <p className={styles.says}>{tt(`overlay.tpl.${shown}.${format.key}.detail`, format.says)}</p>
        {other && (
          <p className={styles.needs}>
            {tt('library.madeFor', 'Made for {game}.').replace('{game}', () => other)}
          </p>
        )}
        {needs && <p className={styles.needs}>{needs}</p>}
        <div className={styles.acts}>
          <button type="button" className={styles.use} disabled={busy} aria-expanded={opened}
                  onClick={() => onUse(format)}>
            {tt('library.use', 'Use it')}
          </button>
          <button type="button" className={styles.btn} onClick={play}>
            {tt('library.play', 'Play it')}
          </button>
        </div>
        {under}
      </div>
    </article>
  );
}

/** Loading, or the list that did not come, with a way to ask again. */
export function LibraryWait({ failed, onRetry }) {
  const tt = useT();
  if (failed) {
    return (
      <div className={styles.wait} role="alert">
        <p className={styles.says}>{tt('library.failed', 'The list of overlays did not load.')}</p>
        <button type="button" className={styles.btn} onClick={onRetry}>{tt('overlay.retry', 'Try again')}</button>
      </div>
    );
  }
  return <p className={styles.says} aria-live="polite">{tt('library.loading', 'Loading the overlays.')}</p>;
}

export default function OverlayShelf({
  kind = null, library, initialGame = 'any', onUse, busy = false, openedSlug = '', expands = false, under,
  linked = false, level = 2, tournament = null,
}) {
  const tt = useT();
  // Null until the person presses a chip: the tournament's own game may arrive
  // after the list does.
  const [chosen, setChosen] = useState(null);
  const [query, setQuery] = useState('');
  const [moment, setMoment] = useState('all');
  // Moments opened past their first few.
  const [open, setOpen] = useState({});

  const { formats, moments } = library;
  const games = gamesFor(library.games, formats, kind);
  const wanted = chosen ?? initialGame;
  const game = games.some((g) => g.key === wanted) ? wanted : 'any';

  const fitting = forGame(formats, game);
  const inGame = byMoment(fitting, moments, game);
  const picked = inGame.some((g) => g.key === moment) ? moment : 'all';
  const words = query.trim();
  const inMoment = picked === 'all' ? fitting : fitting.filter((f) => f.moments[0] === picked);
  // A search reads as one list, best first; otherwise by moment.
  const found = searchFormats(inMoment, words, library.games, moments);
  let groups = byMoment(found, moments, game);
  if (words) {
    groups = found.length
      ? [{ key: 'found', label: tt('library.matches', 'Matches'), formats: found }] : [];
  }
  const whole = Boolean(words) || picked !== 'all';
  const GroupTitle = `h${level}`;
  const CardTitle = `h${level + 1}`;

  return (
    <div className={styles.shelf}>
      <input type="search" className={styles.find} value={query}
             placeholder={tt('library.find', 'Find: score, winner, sponsors')}
             aria-label={tt('library.findLabel', 'Find an overlay')}
             onChange={(e) => setQuery(e.target.value)} />
      {games.length > 0 && (
        <div className={styles.chips} role="group" aria-label={tt('library.game', 'Game')}>
          {games.map((g) => (
            <button key={g.key} type="button" aria-pressed={g.key === game}
                    className={g.key === game ? styles.chipOn : styles.chip}
                    onClick={() => setChosen(g.key)}>
              {g.label}
            </button>
          ))}
        </div>
      )}

      {inGame.length > 1 && (
        <div className={styles.chips} role="group" aria-label={tt('library.when', 'When')}>
          {[{ key: 'all', label: tt('library.anyMoment', 'Every moment') }, ...inGame].map((m) => (
            <button key={m.key} type="button" aria-pressed={m.key === picked}
                    className={m.key === picked ? styles.chipOn : styles.chip}
                    onClick={() => setMoment(m.key)}>
              {m.label}
            </button>
          ))}
        </div>
      )}

      {groups.map((group) => (
        <section key={group.key} className={styles.group}>
          <div className={styles.groupHead}>
            <GroupTitle className={styles.groupTitle}>{group.label}</GroupTitle>
            <span className={styles.count}>{group.formats.length}</span>
          </div>
          <div className={styles.cards}>
            {group.formats.map((f, i) => (
              // Past the first few they stay in the page, unshown, so a reader
              // of the served HTML still finds every one.
              <Card key={f.slug} format={f} kind={kind} linked={linked} title={CardTitle}
                    onUse={onUse} busy={busy} opened={expands ? openedSlug === f.slug : undefined}
                    under={under?.(f)} hidden={!whole && !open[group.key] && i >= FIRST}
                    other={otherGame(f, tournament, library.games)} />
            ))}
          </div>
          {!whole && group.formats.length > FIRST && (
            <button type="button" className={`${styles.btn} ${styles.more}`} aria-expanded={Boolean(open[group.key])}
                    onClick={() => setOpen((was) => ({ ...was, [group.key]: !was[group.key] }))}>
              {open[group.key]
                ? tt('library.showFewer', 'Show fewer')
                : tt('library.showAllCount', 'Show all {count}').replace('{count}', () => String(group.formats.length))}
            </button>
          )}
        </section>
      ))}

      {groups.length === 0 && (
        <div className={styles.wait}>
          <p className={styles.says}>
            {query.trim()
              ? tt('library.none', 'No overlay matches "{words}" for this game.').replace('{words}', () => query.trim())
              : tt('library.noneForGame', 'No overlay is listed for this yet.')}
          </p>
          <button type="button" className={styles.btn}
                  onClick={() => { setQuery(''); setChosen('any'); setMoment('all'); }}>
            {tt('library.showAll', 'Show all')}
          </button>
        </div>
      )}
    </div>
  );
}
