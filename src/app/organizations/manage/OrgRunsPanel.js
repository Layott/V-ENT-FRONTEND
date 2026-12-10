'use client';

// What the organisation runs, on its console.
//
// CEO, 10 December 2026, inbox 643, on the CADE ESPORTS console: "there should
// be a way to view tournaments and/or events we create". The console listed
// members, teams and money, and not one tournament or event; a draft lived
// only in its creator's own My tournaments, out of sight of everybody else
// running the organisation.
//
// The rows are the shape My tournaments and My events already read (the
// server builds both lists with the same function), and each says whether the
// console would open for THIS viewer, from the rule every tournament and event
// door asks. Manage is offered only where it opens.

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { FiPlus } from 'react-icons/fi';
import Image from '@/components/media-image/MediaImage';
import { mediaUrl } from '@/lib/mediaUrl';
import { apiMessage } from '@/lib/apiMessage';
import { useAutoRefresh } from '@/lib/useLiveData';
import { formatDate } from '@/lib/datetime';
import { plural } from '@/lib/plural';
import { tournamentStatusLabel } from '@/lib/tournamentStatus';
import { useT } from '@/i18n/LanguageProvider';
import styles from './manage-organization.module.css';

const API = process.env.NEXT_PUBLIC_API_URL;

// The server's run status as the one status model names it: an ended
// tournament is "Completed" everywhere else on the site.
const TOURNAMENT_STATUS = { draft: 'draft', upcoming: 'upcoming', live: 'live', ended: 'completed' };

/**
 * @param kind     'tournaments' or 'events'
 * @param orgRef   the organisation's slug
 * @param orgName  for the sentences
 * @param token    the viewer's session token
 */
export default function OrgRunsPanel({ kind, orgRef, orgName, token }) {
  const tt = useT();
  const isTournaments = kind === 'tournaments';
  const [rows, setRows] = useState(null);
  const [problem, setProblem] = useState('');

  // `quiet` is the refresh behind the screen: it never blanks the list into
  // the skeleton, and a failed refresh leaves what is shown (and any refusal
  // already on screen) alone rather than trading it for a guess.
  const load = useCallback(async ({ quiet = false } = {}) => {
    if (!orgRef || !token) return;
    if (!quiet) {
      setProblem('');
      setRows(null);
    }
    try {
      const res = await fetch(`${API}/organization/${encodeURIComponent(orgRef)}/${kind}/?view=manage`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || body?.status !== 'success') {
        if (!quiet) setProblem(apiMessage(tt, body, 'api.somethingWentWrong', 'Something went wrong. Try again in a moment.'));
        return;
      }
      setRows(body.data?.[kind] || []);
      setProblem('');
    } catch (err) {
      if (!quiet) setProblem(apiMessage(tt, err, 'api.somethingWentWrong', 'Something went wrong. Try again in a moment.'));
    }
  }, [orgRef, token, kind, tt]);

  useEffect(() => { load(); }, [load]);
  // Live by default: a tournament made or published by another manager shows
  // here without a reload (the shared refresh: backs off, stops while hidden).
  useAutoRefresh(() => load({ quiet: true }), [orgRef, kind, token]);

  const createHref = isTournaments
    ? `/tournaments/create-tournament?org=${encodeURIComponent(orgRef || '')}`
    : `/events/create-event?org=${encodeURIComponent(orgRef || '')}`;

  return <section className={styles.panel}>
      <div className={styles.panelHeader}>
        <h2 className={styles.panelTitle}>
          {isTournaments ? tt('orgRuns.tournamentsTitle', 'Tournaments') : tt('orgRuns.eventsTitle', 'Events')}
          {rows && <span className={styles.countPill}>{rows.length}</span>}
        </h2>
        <Link href={createHref} className={styles.primaryBtn}>
          <FiPlus aria-hidden="true" /> {isTournaments
            ? tt('orgRuns.createTournament', 'Create a tournament')
            : tt('orgRuns.createEvent', 'Create an event')}
        </Link>
      </div>
      <p className={styles.bioText}>
        {(isTournaments
          ? tt('orgRuns.tournamentsIntro', 'Every tournament run as {org}, drafts included. Only the people who run its tournaments see this list.')
          : tt('orgRuns.eventsIntro', 'Every event run as {org}, unlisted and cancelled ones included. Only the people who run its events see this list.'))
          .replace('{org}', orgName || '')}
      </p>

      {problem ? <div className={styles.runsProblem} role="alert">
          <p className={styles.bioText}>{problem}</p>
          <button type="button" className={styles.miniBtn} onClick={() => load()}>
            {tt('orgRuns.tryAgain', 'Try again')}
          </button>
        </div>
        : rows === null ? <ul className={styles.teamList} aria-busy="true" aria-label={tt('orgRuns.loading', 'Loading')}>
            {[0, 1, 2].map(i => <li key={i} className={`${styles.teamRow} ${styles.runSkeleton}`} />)}
          </ul>
        : rows.length === 0 ? <p className={styles.sectionEmpty}>
            {(isTournaments
              ? tt('orgRuns.noTournaments', 'Nothing run as {org} yet. A tournament made with "Running this as {org}" chosen appears here, drafts too.')
              : tt('orgRuns.noEvents', 'Nothing run as {org} yet. An event made with "Running this as {org}" chosen appears here.'))
              .split('{org}').join(orgName || '')}
          </p>
        : <ul className={styles.teamList}>
            {rows.map(row => isTournaments
              ? <TournamentRow key={row.id} row={row} tt={tt} />
              : <EventRow key={row.id} row={row} tt={tt} />)}
          </ul>}
    </section>;
}

function Thumb({ src, alt }) {
  return <div className={styles.teamLogo}>
      {src && <Image src={mediaUrl(src)} alt={alt} width={36} height={36} />}
    </div>;
}

function By({ row, tt }) {
  if (!row.created_by) return null;
  return <span>{tt('orgRuns.by', 'by @{name}').replace('{name}', row.created_by)}</span>;
}

function TournamentRow({ row, tt }) {
  const status = TOURNAMENT_STATUS[row.computed_status] || row.computed_status || 'upcoming';
  const draft = status === 'draft';
  const ref = row.slug;
  const name = row.name || row.title || tt('orgRuns.untitled', 'Untitled tournament');
  return <li className={`${styles.teamRow} ${styles.runRow}`}>
      <Thumb src={row.banner || row.logo} alt={tt('orgRuns.bannerOf', 'Banner of {name}').replace('{name}', name)} />
      <div className={styles.teamMeta}>
        <span className={styles.teamName}>{name}</span>
        <span className={`${styles.teamSub} ${styles.runSub}`}>
          <span className={draft ? styles.runChipQuiet : styles.runChip}>{tournamentStatusLabel(tt, status)}</span>
          {row.game && <span>{row.game}</span>}
          {row.start_date && <span>{formatDate(row.start_date)}</span>}
          {!draft && <span>{plural(tt, Number(row.registrations || 0), 'orgRuns.entryOne', '{n} entry', 'orgRuns.entries', '{n} entries')}</span>}
          <By row={row} tt={tt} />
        </span>
      </div>
      <div className={styles.runActions}>
        {!draft && ref && <Link href={`/tournaments/${ref}`} className={styles.miniBtn}>
            {tt('myTournaments.view', 'View')}
          </Link>}
        {row.can_manage && ref && (draft
          ? <Link href={`/tournaments/create-tournament?draft_id=${encodeURIComponent(ref)}`} className={`${styles.miniBtn} ${styles.miniBtnSuccess}`}>
              {tt('orgRuns.continueDraft', 'Continue the draft')}
            </Link>
          : <Link href={`/tournaments/${ref}/manage`} className={`${styles.miniBtn} ${styles.miniBtnSuccess}`}>
              {tt('ui.manage.bf58', 'Manage')}
            </Link>)}
        {!row.can_manage && draft && <span className={styles.runNote}>
            {tt('orgRuns.draftIsTheirs', 'Only @{name} can open this draft').replace('{name}', row.created_by || '')}
          </span>}
      </div>
    </li>;
}

function EventRow({ row, tt }) {
  const ref = row.slug;
  return <li className={`${styles.teamRow} ${styles.runRow}`}>
      <Thumb src={row.banner} alt={tt('orgRuns.bannerOf', 'Banner of {name}').replace('{name}', row.name)} />
      <div className={styles.teamMeta}>
        <span className={styles.teamName}>{row.name}</span>
        <span className={`${styles.teamSub} ${styles.runSub}`}>
          {!row.is_active && <span className={styles.runChipQuiet}>{tt('orgRuns.cancelled', 'Cancelled')}</span>}
          {row.is_active && !row.is_listed && <span className={styles.runChipQuiet}>{tt('myEvents.notListed', 'Not listed')}</span>}
          {row.start_date && <span>{formatDate(row.start_date)}</span>}
          {row.location && <span>{row.location}</span>}
          <span>{plural(tt, Number(row.tickets_sold || 0), 'orgRuns.ticketOne', '{n} ticket sold', 'orgRuns.tickets', '{n} tickets sold')}</span>
          <By row={row} tt={tt} />
        </span>
      </div>
      <div className={styles.runActions}>
        {ref && <Link href={`/events/${ref}`} className={styles.miniBtn}>
            {tt('myTournaments.view', 'View')}
          </Link>}
        {row.can_manage && ref && <Link href={`/events/${ref}/manage`} className={`${styles.miniBtn} ${styles.miniBtnSuccess}`}>
            {tt('ui.manage.bf58', 'Manage')}
          </Link>}
      </div>
    </li>;
}
