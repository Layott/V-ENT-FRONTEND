'use client';

/**
 * The one place a one-format bracket is made (inbox 720, B4: N12, K25, K13,
 * K81): the format in words, who is in and who is needed, how round one is
 * paired, and one button. It is gone once the bracket is drawn. A plan in
 * stages draws from the plan below, and a battle royale from its console.
 */
import { useRef, useState } from 'react';
import Link from 'next/link';
import { LuChevronDown, LuChevronUp, LuShuffle } from 'react-icons/lu';
import InfoTip from '@/components/info-tip/InfoTip';
import { useUnsaved } from '@/components/overlays/leaveGuard';
import { API as DOORS } from '@/components/tournament-lib/tournamentApi';
import { useT } from '@/i18n/LanguageProvider';
import { apiMessage } from '@/lib/apiMessage';
import { entrantsNeeded, firstRound } from '@/lib/consoleState';
import { useFormatShape } from '@/lib/formatCatalogue';
import { formatKey, formatLabel } from '@/lib/formatLabel';
import { runsAlone } from '@/lib/tournamentChoices';
import { capacityOf } from '@/lib/slots';
import styles from './draw-box.module.css';

const BASE = process.env.NEXT_PUBLIC_API_URL;

export default function DrawBox({
  tournament, participants, tournamentRef, token, isDraft = false, canEdit = false, onDrawn,
}) {
  const tt = useT();
  const format = formatKey(tournament.bracket_type || tournament.format);
  const confirmed = (participants || []).filter(p => String(p.status).toLowerCase() === 'confirmed');
  const waiting = (participants || []).filter(p => String(p.status).toLowerCase() === 'pending').length;
  const count = confirmed.length;
  const { entry } = useFormatShape(format, count, tournament.players_per_team);
  const { need, missing } = entrantsNeeded({
    confirmed: count,
    tournamentMin: tournament.min_number_of_teams,
    formatMin: entry?.min_participants,
  });
  const round = firstRound(format, count);
  // A format that ends with several going through is played in stages: the
  // plan below draws it, so nothing here offers a draw the server refuses.
  const inStages = !runsAlone(entry);
  const slug = tournament.slug || tournament.tournament_id;
  // Seeding only where it decides something: the catalogue says which formats.
  const seeds = entry ? (entry.uses || []).includes('seeding') : true;

  const chosenAtCreation = tournament.options?.seeding_method === 'seed_field'
    ? 'ranked' : tournament.options?.seeding_method;
  const [picked, setPicked] = useState(null);
  const strategy = picked || chosenAtCreation || 'ranked';
  const [order, setOrder] = useState([]);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);
  const sending = useRef(false);
  // A seeding choice or an order set by hand is kept only by drawing.
  const dirty = picked !== null || order.length > 0;
  useUnsaved(dirty, { discard: () => { setPicked(null); setOrder([]); } });

  const choices = [
    ['ranked', tt('draw.seed.ranked', 'Best kept apart, by past results')],
    ['rating', tt('draw.seed.rating', 'Best kept apart, by rating')],
    ['random', tt('seed.random', 'Draw at random')],
    ['registration', tt('draw.seed.registration', 'In the order they signed up')],
    ['manual_order', tt('draw.seed.manual', 'I set the order')],
  ];

  // The organiser's order, with anybody who registered since added at the end.
  const rows = confirmed.map(p => ({ id: p.registration_id, name: p.participant?.name || tt('draw.noName', 'No name') }));
  const byId = new Map(rows.map(r => [r.id, r]));
  const ordered = [...order.map(id => byId.get(id)).filter(Boolean), ...rows.filter(r => !order.includes(r.id))];
  const move = (index, by) => {
    const ids = ordered.map(r => r.id);
    [ids[index], ids[index + by]] = [ids[index + by], ids[index]];
    setOrder(ids);
  };

  // `everyone`: also those who never checked in. The organiser's own answer to
  // the refusal, since closing check-in is refused when hardly anybody came.
  const draw = async (everyone = false) => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setProblem(null);
    try {
      const res = await fetch(`${BASE}${DOORS.TOURNAMENT.GENERATE_BRACKET(tournamentRef)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ seed_strategy: strategy, manual_order: ordered.map(r => r.id),
          ...(everyone ? { ignore_check_in: true } : {}) }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.status === 'success') {
        setAsking(false);
        await onDrawn?.();
        return;
      }
      setAsking(false);
      setProblem({
        code: body.code,
        text: apiMessage(tt, body, 'api.couldNotGenerateTheBracket', 'Could not generate the bracket.'),
      });
    } catch {
      setProblem({ text: tt('api.NETWORK_UNREACHABLE', 'Could not reach the server. Check the connection and try again.') });
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  const facts = [
    [tt('draw.format', 'Format'), formatLabel(tt, format)],
    [tt('draw.players', 'Entrants in'), capacityOf(tournament)
      ? tt('draw.countOf', '{n} of {max}').replace('{n}', () => count).replace('{max}', () => capacityOf(tournament))
      : String(count)],
    [tt('draw.needed', 'Needed to draw'), String(need)],
  ];
  if (round && !missing) {
    facts.push([tt('draw.firstRound', 'Round 1'), (round.byes
      ? tt('draw.firstRoundByes', '{matches} to play, {byes} straight through')
      : tt('draw.firstRoundNoByes', '{matches} to play, nobody sits out'))
      .replace('{matches}', () => round.matches).replace('{byes}', () => round.byes)]);
  }

  return (
    <section className={styles.box} aria-labelledby="draw-title">
      <h2 id="draw-title" className={styles.title}>{tt('draw.title', 'Draw the bracket')}</h2>

      <dl className={styles.facts}>
        {facts.map(([label, value]) => (
          <div key={label} className={styles.fact}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>

      {waiting > 0 && (
        <p className={styles.note}>
          {(waiting === 1
            ? tt('draw.waitingOne', '1 entry is still waiting to be accepted and would not be in the draw.')
            : tt('draw.waitingMany', '{n} entries are still waiting to be accepted and would not be in the draw.'))
            .replace('{n}', () => waiting)}
        </p>
      )}

      {seeds && !isDraft && !inStages && missing === 0 && (
        <div className={styles.seeding}>
          <p className={styles.label} id="draw-seeding">
            {tt('draw.whoMeets', 'Who meets who in round 1')}
            <InfoTip label={tt('draw.whoMeetsTip', 'About seeding')}
                     text={tt('draw.whoMeetsHelp', 'Seeding decides where each entrant starts. Kept apart means the strongest cannot meet until late. Anybody with no record is placed in sign up order.')} />
          </p>
          <div className={styles.chips} role="group" aria-labelledby="draw-seeding">
            {choices.map(([value, label]) => (
              <button key={value} type="button" className={styles.chip} disabled={busy}
                      aria-pressed={strategy === value} onClick={() => setPicked(value)}>
                {label}
              </button>
            ))}
          </div>
          {strategy === 'manual_order' && (
            <ol className={styles.order}>
              {ordered.map((row, index) => (
                <li key={row.id} className={styles.orderRow}>
                  <span className={styles.rank}>{index + 1}</span>
                  <span className={styles.name}>{row.name}</span>
                  <button type="button" className={styles.move} disabled={busy || index === 0}
                          aria-label={`${tt('league.moveUp', 'Move up')}: ${row.name}`} onClick={() => move(index, -1)}>
                    <LuChevronUp aria-hidden="true" />
                  </button>
                  <button type="button" className={styles.move} disabled={busy || index === ordered.length - 1}
                          aria-label={`${tt('league.moveDown', 'Move down')}: ${row.name}`} onClick={() => move(index, 1)}>
                    <LuChevronDown aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}

      {isDraft ? (
        <p className={styles.say}>{tt('draw.draft', 'This tournament is still a draft. Publish it, and draw the bracket once people have entered.')}</p>
      ) : inStages ? (
        <p className={styles.say}>{tt('draw.inStages', 'This format is played in stages. Press Run this in stages below, then draw the first one.')}</p>
      ) : missing > 0 ? (
        <p className={styles.say}>
          {(missing === 1
            ? tt('draw.missingOne', '1 more entrant is needed before the bracket can be drawn.')
            : tt('draw.missingMany', '{n} more entrants are needed before the bracket can be drawn.'))
            .replace('{n}', () => missing)}
        </p>
      ) : null}

      {asking && <p className={styles.say} role="alert">{tt('actions.drawAsk', 'Nobody else can register once the bracket is drawn, and it cannot be drawn again.')}</p>}
      <div className={styles.buttons}>
        {asking ? (
          <>
            <button type="button" className={styles.main} disabled={busy} onClick={() => {
              // The draw keeps them, so it asks about nothing of its own.
              setPicked(strategy);
              draw();
            }}>
              <LuShuffle aria-hidden="true" />
              {busy ? tt('draw.drawing', 'Drawing...') : tt('actions.drawYes', 'Yes, close registration and draw')}
            </button>
            <button type="button" className={styles.quiet} disabled={busy} onClick={() => setAsking(false)}>
              {tt('slots.keep', 'Keep it')}
            </button>
          </>
        ) : (
          <button type="button" className={styles.main} disabled={isDraft || inStages || missing > 0} data-goto="draw"
                  onClick={() => { setProblem(null); setAsking(true); }}>
            <LuShuffle aria-hidden="true" /> {tt('draw.title', 'Draw the bracket')}
          </button>
        )}
        {canEdit && !asking && (
          <Link className={styles.quiet} href={`/tournaments/${slug}/edit`}>
            {isDraft ? tt('draw.finishDraft', 'Finish and publish') : tt('draw.changeFormat', 'Change the format')}
          </Link>
        )}
      </div>
      {problem && <p className={styles.problem} role="alert">{problem.text}</p>}
      {problem?.code === 'CHECK_IN_OPEN' && (
        <div className={styles.buttons}>
          <button type="button" className={styles.main} disabled={busy} data-press="draw-everyone"
                  onClick={() => { setPicked(strategy); draw(true); }}>
            {busy ? tt('draw.drawing', 'Drawing...') : tt('draw.everyone', 'Draw with everyone')}
          </button>
          <Link className={styles.quiet} href={`/tournaments/${slug}`}>
            {tt('draw.closeCheckIn', 'Close check-in first')}
          </Link>
        </div>
      )}
    </section>
  );
}
