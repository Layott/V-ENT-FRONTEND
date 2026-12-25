'use client';

// Needs you, at the top of the console (P4a, design section 12).
//
// Everything the people running this tournament have to settle: disputes, a
// match nobody is moving, a tie that a line cuts through, places a qualifier
// declined, pulls waiting for a preview, check-in that has ended. Each row
// names the tab that settles it, and the server only sends the kinds this
// viewer's permissions reach, so a helper who records results never sees the
// draw. The console adds what the server's list does not carry (`extra`): the
// bracket still to draw, the matches waiting for a result. With nothing to do,
// there is no box at all (inbox 720, N15). Every button takes the person to
// the control itself: the tab, scrolled under the header, with focus on it.

import Link from 'next/link';
import { useT } from '@/i18n/LanguageProvider';
import { formatWithZone } from '@/lib/datetime';
import { todoText, TAB_FOR_KIND } from '@/lib/nextActions';
import useLiveData from '@/lib/useLiveData';
import bringIntoView from '@/lib/bringIntoView';
import { crosses } from '@/lib/feedSend';
import { ventFetch, API } from '@/components/tournament-lib/tournamentApi';
import styles from './actions-list.module.css';

export default function ActionsList({
  tournamentRef, token, slug, onOpenTab, onOpenMatch, extra = [], battleRoyale = false,
  canPlace = false, lobbiesDue = false,
}) {
  const tt = useT();
  const { data: items, loading, error, refresh } = useLiveData(
    async ({ signal }) => {
      const body = await ventFetch(API.TOURNAMENT.ACTIONS_LIST(tournamentRef), { token, signal });
      return body?.items || [];
    },
    [tournamentRef, token],
  );
  // What the list does not say by itself: which lines lead to another
  // tournament, and the stages (a Swiss round to pair again, lobbies to set).
  const { data: around } = useLiveData(
    async ({ signal }) => {
      const [feeds, stages] = await Promise.all([
        ventFetch(`/tournament/${tournamentRef}/feeds/`, { token, signal }).catch(() => null),
        ventFetch(`/tournament/${tournamentRef}/stages/`, { token, signal }).catch(() => null),
      ]);
      return {
        feeds: [...(feeds?.incoming || []).map(f => ({ ...f, way: 'in' })),
          ...(feeds?.outgoing || []).map(f => ({ ...f, way: 'out' }))],
        stages: stages?.stages || null,
      };
    },
    [tournamentRef, token],
  );

  const goTo = (tab, selector, options) => {
    onOpenTab?.(tab);
    bringIntoView(selector, options);
  };
  const stageRow = (id, press) => {
    const row = `[data-stage-id="${id}"]`;
    return press ? `${row} [data-press="${press}"] || ${row}` : `${row} [data-press] || ${row}`;
  };

  // The planner's own steps that no server item carries.
  const own = [];
  if (canPlace) {
    (around?.stages || []).forEach(stage => {
      const round = stage.swiss_rounds?.pair_next;
      if (!round) return;
      own.push({
        key: `pair-${stage.id}`,
        text: tt('todo.pairRound', 'Round {n} of {stage} is not paired yet.')
          .replace('{n}', () => round).replace('{stage}', () => stage.label),
        label: tt('stages.drawRound', 'Draw round {n}').replace('{n}', round),
        tone: 'green',
        onPress: () => goTo('brackets', stageRow(stage.id, 'pairNext')),
      });
    });
    const lobbies = (around?.stages || []).find(s => s.format === 'battle_royale');
    if (lobbiesDue && around?.stages && !lobbies?.drawn_at) {
      own.push({
        key: 'lobbies',
        text: tt('todo.lobbies', 'Entries are in and the lobbies are not drawn yet.'),
        label: lobbies ? tt('br.drawLobbies', 'Draw the lobbies') : tt('br.setup', 'Set up the lobbies'),
        onPress: () => goTo('match-control', '[data-goto="br-setup"]'),
      });
    }
  }

  // A stage that waits for places from another tournament cannot be drawn
  // yet: the line that sends them is the thing to do.
  const waits = (around?.feeds || []).some(f => f.way === 'in' && !f.fired_at && !f.source.circuit);
  const extras = extra.filter(x => !(waits && x.key === 'draw'));

  const rows = items || [];
  const failed = items === null && !loading;
  if (!failed && rows.length === 0 && extras.length === 0 && own.length === 0) return null;

  const feedOf = item => (around?.feeds || [])
    .find(f => f.id === item.detail?.line_id && crosses(f));

  // The match a row is about opens itself; anything else goes to its control.
  const press = item => {
    if (item.match?.id && onOpenMatch) return onOpenMatch(item.match.id);
    const tab = TAB_FOR_KIND[item.kind];
    if (item.kind === 'finish') {
      return battleRoyale
        ? goTo('match-control', '[data-goto="br-finish"] || [data-goto="br"]')
        : goTo(tab, stageRow(item.stage?.id, 'finish'));
    }
    if (item.kind === 'advance' || item.kind === 'pull') {
      const feed = feedOf(item);
      return goTo(tab, feed ? `[data-feed="${feed.id}"] button` : stageRow(item.stage?.id, 'send'));
    }
    if (item.kind === 'tie') return goTo(tab, stageRow(item.stage?.id));
    if (item.kind === 'declined') {
      return goTo(tab, '[data-declined] button || [data-declined]', { open: ['[data-goto="more-tournament"]'] });
    }
    if (tab === 'match-control') return goTo(tab, '[data-goto="tie-score"] || [data-goto="matches"]');
    return onOpenTab?.(tab);
  };

  // A line into or out of another tournament names it.
  const sayIt = item => {
    const feed = (item.kind === 'advance' || item.kind === 'pull') && feedOf(item);
    if (!feed) return todoText(tt, item);
    return (feed.way === 'out'
      ? tt('todo.feedOut', '{stage} has finished. Send its places to {tournament}.')
        .replace('{tournament}', () => feed.target.tournament.title)
      : tt('todo.feedIn', '{tournament} has finished {stage}. Bring its places into this tournament.')
        .replace('{tournament}', () => feed.source.tournament.title))
      .replace('{stage}', () => feed.source.stage);
  };

  const fromServer = (item, index) => ({
    key: `${index}-${item.kind}`,
    text: sayIt(item),
    // Green where the control it leads to is a green one on the plan.
    tone: (item.kind === 'advance' || item.kind === 'pull' || (item.kind === 'finish' && !battleRoyale))
      ? 'green' : undefined,
    since: item.since,
    href: item.kind === 'close_check_in' ? `/tournaments/${slug || tournamentRef}` : null,
    label: item.kind === 'close_check_in'
      ? tt('todo.openTournament', 'Open the tournament') : tt('todo.open', 'Open'),
    onPress: TAB_FOR_KIND[item.kind] || item.match?.id ? () => press(item) : null,
  });
  // A dispute or two sides that never checked in hold the bracket up, so they
  // come before the results still to record.
  const urgent = item => item.kind === 'dispute' || item.kind === 'no_show';
  const list = [...rows.filter(urgent).map(fromServer), ...extras, ...own,
    ...rows.filter(item => !urgent(item)).map(fromServer)];

  return <section className={styles.panel} aria-label={tt('todo.title', 'Needs you')}>
    <p className={styles.label}>{tt('todo.title', 'Needs you')}</p>
    {failed && <div className={styles.errorRow}>
      <p className={styles.error}>{error || tt('todo.loadFailed', 'The list could not be loaded.')}</p>
      <button type="button" className={styles.btnGhost} onClick={refresh}>
        {tt('ui.retry.9f5c', 'Retry')}
      </button>
    </div>}
    {list.length > 0 && <ul className={styles.list}>
      {list.map((item, index) => {
        // One main button: the first thing in the list.
        const look = index > 0 ? styles.btnGhost : item.tone === 'green' ? styles.btnGreen : styles.btn;
        return <li key={item.key} className={styles.row}>
          <div className={styles.body}>
            <p className={styles.text}>{item.text}</p>
            {item.since && <p className={styles.meta}>
              {tt('todo.since', 'Since {when}.').replace('{when}', formatWithZone(item.since))}
            </p>}
          </div>
          <div className={styles.action}>
            {item.href
              ? <Link href={item.href} className={look}>{item.label}</Link>
              : item.onPress && <button type="button" className={look} onClick={item.onPress}>{item.label}</button>}
          </div>
        </li>;
      })}
    </ul>}
  </section>;
}
