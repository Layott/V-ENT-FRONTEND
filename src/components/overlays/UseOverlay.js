'use client';

// "Use it" on a public page: an account first, then which tournament or event.
// The design is added there and its editor opens.

import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import NeedsAccount from '@/components/needs-account/NeedsAccount';
import useRunList from '@/components/tournament-lib/useRunList';
import { useT } from '@/i18n/LanguageProvider';
import { useViewer } from '@/lib/gating';
import { addTemplate, openWhenThere } from './addTemplate';
import { otherGame } from './shelfModel';
import styles from './shelf.module.css';

function Chooser({ format, games }) {
  const tt = useT();
  const router = useRouter();
  const { token } = useViewer();
  const { tournaments, helping, events, doorOnly, loading, error, load } = useRunList();
  const [adding, setAdding] = useState('');
  const [refused, setRefused] = useState('');

  const forTournament = format.for.includes('tournament');
  const forEvent = format.for.includes('event');
  const owners = [
    ...(forTournament ? [...tournaments, ...helping].map((t) => ({
      kind: 'tournament', ref: t.slug || t.id, name: t.name || t.tournament_title,
      other: otherGame(format, t, games),
    })) : []),
    ...(forEvent ? events.map((e) => ({ kind: 'event', ref: e.slug || e.id, name: e.name })) : []),
  ];

  const use = async (owner) => {
    const mark = `${owner.kind}:${owner.ref}`;
    setAdding(mark);
    setRefused('');
    const answer = await addTemplate(tt, { ...owner, token, key: format.key, name: format.name });
    if (!answer.overlay) {
      setRefused(answer.error);
      setAdding('');
      return;
    }
    openWhenThere(owner, answer.overlay.id);
    router.push(`/${owner.kind}s/${owner.ref}/manage?tab=production`);
  };

  if (loading) return <p className={styles.says}>{tt('production.loading', 'Loading what you run...')}</p>;
  if (error) {
    return (
      <div className={styles.choose} role="alert">
        <p className={styles.error}>{error}</p>
        <button type="button" className={styles.btn} onClick={() => load()}>{tt('overlay.retry', 'Try again')}</button>
      </div>
    );
  }
  if (!owners.length) {
    return (
      <div className={styles.choose}>
        <p className={styles.says}>
          {forTournament
            ? tt('library.noTournament', 'You are not running anything this overlay can go on yet. Create it first.')
            : tt('library.noEvent', 'This overlay is made for events, and you are not running one yet.')}
        </p>
        {doorOnly && (
          <p className={styles.says}>{tt('library.doorStaff', 'Door staff cannot change overlays.')}</p>
        )}
        <div className={styles.acts}>
          {forTournament && (
            <Link href="/tournaments/create-tournament" className={styles.linkBtn}>
              {tt('production.createTournament', 'Create a tournament')}
            </Link>
          )}
          {forEvent && (
            <Link href="/events/create-event" className={styles.linkBtn}>
              {tt('production.createEvent', 'Create an event')}
            </Link>
          )}
        </div>
      </div>
    );
  }
  return (
    <div className={styles.choose}>
      <p className={styles.says}>{tt('library.whichOne', 'Add it to which one?')}</p>
      <div className={styles.owners}>
        {owners.map((o) => {
          const mark = `${o.kind}:${o.ref}`;
          return (
            <button key={mark} type="button" className={styles.owner} disabled={Boolean(adding)}
                    onClick={() => use(o)}>
              <span className={styles.ownerName}>
                <span>{o.name}</span>
                {o.other && (
                  <span className={styles.needs}>
                    {tt('library.madeFor', 'Made for {game}.').replace('{game}', () => o.other)}
                  </span>
                )}
              </span>
              <span className={styles.tag}>
                {adding === mark
                  ? tt('library.adding', 'Adding')
                  : o.kind === 'event' ? tt('library.event', 'Event') : tt('library.tournament', 'Tournament')}
              </span>
            </button>
          );
        })}
      </div>
      {refused && <p className={styles.error} role="alert">{refused}</p>}
    </div>
  );
}

export default function UseOverlay({ format, games }) {
  const tt = useT();
  return (
    <NeedsAccount action={tt('library.useAction', 'use this overlay')} returnTo={`/overlays/${format.slug}`}>
      <Chooser format={format} games={games} />
    </NeedsAccount>
  );
}
