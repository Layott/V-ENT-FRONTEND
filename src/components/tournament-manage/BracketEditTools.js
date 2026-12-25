'use client';

// Changing who is where inside a bracket that is already drawn (inbox 452).
//
// CEO, 13 October 2026: "note that the bracket system and formathas to be
// really fluid fr editing everything inside." The stage tools above this
// (StagesPanel) change a stage as a whole; these change the people in it:
//
//   * swap two entrants, in every match neither has played yet
//   * replace an entrant with somebody else entered in the tournament
//   * the record of every change made after the start, by whom and when
//
// Taking a result back off a match and changing how one match is played live
// in the match room, opened from the bracket below, because that is where an
// organiser is looking at the match. Every rule is the server's
// (bracket_edit.py); refusals come back as codes and are said here in the
// reader's language.

import { useCallback, useEffect, useState } from 'react';
import { apiMessage } from '@/lib/apiMessage';
import { formatDateTime } from '@/lib/datetime';
import { useT } from '@/i18n/LanguageProvider';
import { stageName } from '@/lib/formatLabel';
import { useAutoRefresh } from '@/lib/useLiveData';
import { plural } from '@/lib/plural';
import { PREVIEW_SHOWN, matchLine, undoSentence } from '@/lib/undoPreview';
import { matchTitles } from '@/lib/matchTitles';
import { useUnsaved } from '@/components/overlays/leaveGuard';
import { bracketPeople, groupsToReopen } from '@/lib/consoleState';
import styles from './bracket-edit-tools.module.css';

const API = process.env.NEXT_PUBLIC_API_URL;

// The English behind each kind of change, which is also the fallback.
const KIND_WORDS = {
  adopt: 'Made the bracket the first stage',
  undraw: 'Undid a draw',
  unadvance: 'Opened a closed stage again',
  reformat: 'Changed a stage’s format and drew it again',
  swap: 'Swapped two entrants',
  replace: 'Replaced an entrant',
  reopen: 'Took a result off a match',
  rules: 'Changed how a match is played',
  plan: 'Changed the plan',
  reopen_group: 'Opened a group again',
  drop_round: 'Deleted a Swiss round',
  regen_round: 'Paired a Swiss round again',
  decided: 'Settled the format',
  dispute: 'Ruled on a dispute',
  auto_confirm: 'A report was confirmed by itself',
};

export default function BracketEditTools({ tournamentRef, token, showToast, over = false, onChanged }) {
  const tt = useT();
  // Closed until somebody wants it (N32).
  const [open, setOpen] = useState(false);
  const [lines, setLines] = useState([]);
  // Which press a refusal belongs to, so it is said beside that button (K30).
  const [at, setAt] = useState('');
  const [entrants, setEntrants] = useState([]);
  const [stages, setStages] = useState([]);
  const [edits, setEdits] = useState([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [said, setSaid] = useState('');
  const [swap, setSwap] = useState({ a: '', b: '' });
  const [repl, setRepl] = useState({ out: '', in: '' });
  const [stageId, setStageId] = useState('');
  // The rounds and groups of the chosen stage, for the repairs below (P4b).
  const [rounds, setRounds] = useState([]);
  // A repair waiting for its confirm press: { kind, n, preview }.
  const [repair, setRepair] = useState(null);

  const auth = token ? { Authorization: `Bearer ${token}` } : {};

  const load = useCallback(async ({ quiet = false } = {}) => {
    if (!tournamentRef) { setLoading(false); return; }
    try {
      const [p, s, e] = await Promise.all([
        // With the token: a draft's entrants answer its organiser only.
        fetch(`${API}/tournament/get-tournament-participants/${tournamentRef}/`, { headers: auth }).then(r => r.json()),
        fetch(`${API}/tournament/${tournamentRef}/stages/`, { headers: auth }).then(r => r.json()),
        fetch(`${API}/tournament/${tournamentRef}/bracket/edits/`, { headers: auth }).then(r => r.json()),
      ]);
      if (p?.status !== 'success') throw new Error('participants');
      setEntrants((p.data.participants || []).filter(x => ['confirmed', 'pending'].includes(x.status)));
      // Closed stages too: a group in one can still be opened again (K75).
      const drawn = (s?.data?.stages || []).filter(x => x.drawn_at);
      setLines(s?.data?.progressions || []);
      setStages(drawn);
      const first = drawn.find(x => x.status !== 'complete') || drawn[0];
      setStageId(prev => (prev && drawn.some(x => String(x.id) === String(prev)) ? prev : (first ? String(first.id) : '')));
      setEdits(e?.status === 'success' ? (e.data.edits || []) : []);
      setFailed(false);
    } catch {
      if (!quiet) setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [tournamentRef, token]); // eslint-disable-line react-hooks/exhaustive-deps

  // The chosen stage's fixtures, so the repairs know which groups are finished
  // and which Swiss round is the last one with nobody having played it.
  const loadRounds = useCallback(async () => {
    if (!tournamentRef) { setRounds([]); return; }
    try {
      const res = await fetch(`${API}/tournament/get-tournament-brackets/${tournamentRef}/${stageId ? `?stage=${encodeURIComponent(stageId)}` : ''}`, { headers: auth });
      const body = await res.json().catch(() => ({}));
      setRounds(body?.status === 'success' ? (body.data.rounds || []) : []);
    } catch {
      setRounds([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tournamentRef, token, stageId]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { loadRounds(); }, [loadRounds]);
  // A repair confirmed for one stage must not be pressed for another.
  useEffect(() => { setRepair(null); }, [stageId]);
  useAutoRefresh(() => { load({ quiet: true }); loadRounds(); });

  const nameOf = id => entrants.find(x => String(x.registration_id) === String(id))?.participant?.name || '';

  const send = async (from, path, payload, done) => {
    setAt(from);
    setBusy(true);
    setProblem('');
    setSaid('');
    try {
      const res = await fetch(`${API}/tournament/${tournamentRef}/${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...auth },
        body: JSON.stringify({ ...payload, ...(stageId ? { stage_id: Number(stageId) } : {}) }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.status === 'success') {
        const text = done(body.data || {});
        setSaid(text);
        if (showToast) showToast(text);
        load({ quiet: true });
        loadRounds();
        onChanged?.();
        return true;
      }
      setProblem(apiMessage(tt, body, 'bracketEdit.failed', 'That change was not made.'));
    } catch {
      setProblem(tt('api.NETWORK_UNREACHABLE', 'Could not reach the server. Check the connection and try again.'));
    } finally {
      setBusy(false);
    }
    return false;
  };

  useUnsaved(Boolean(swap.a || swap.b || repl.out || repl.in),
    { discard: () => { setSwap({ a: '', b: '' }); setRepl({ out: '', in: '' }); } });

  const doSwap = async () => {
    const ok = await send('swap', 'bracket/swap/', { a: Number(swap.a), b: Number(swap.b) }, d =>
      plural(tt, d.matches_changed ?? 0,
        'bracketEdit.swappedOne', '{a} and {b} have swapped places in 1 match.',
        'bracketEdit.swapped', '{a} and {b} have swapped places in {n} matches.')
        .replace('{a}', nameOf(swap.a)).replace('{b}', nameOf(swap.b)));
    if (ok) setSwap({ a: '', b: '' });
  };

  const doReplace = async () => {
    const ok = await send('replace', 'bracket/replace/', { out: Number(repl.out), in: Number(repl.in) }, d =>
      plural(tt, d.matches_changed ?? 0,
        'bracketEdit.replacedOne', '{in} takes {out}’s place in 1 match.',
        'bracketEdit.replaced', '{in} takes {out}’s place in {n} matches.')
        .replace('{in}', nameOf(repl.in)).replace('{out}', nameOf(repl.out)));
    if (ok) setRepl({ out: '', in: '' });
  };

  // Who can still be moved, and the repairs the server would accept.
  const chosen = stages.find(x => String(x.id) === String(stageId));
  // The list's own names for the matches, for the previews and the history.
  const titles = matchTitles(tt, rounds, chosen?.format);
  const people = bracketPeople(rounds, { pairedByRound: chosen?.format === 'swiss' });
  const finishedGroups = chosen ? groupsToReopen(rounds, lines, chosen.id) : [];
  const deletable = chosen?.swiss_rounds?.delete || [];
  const regenerable = chosen?.swiss_rounds?.regenerate || [];
  const swissRounds = [...new Set([...deletable, ...regenerable])].sort((a, b) => a - b);

  const repairPath = r => (r.kind === 'group'
    ? `stages/${stageId}/groups/${r.n}/reopen/`
    : `stages/${stageId}/rounds/${r.n}/${r.kind === 'delete' ? 'delete' : 'regenerate'}/`);

  // One request to a repair door. The preview asks what would go; the real
  // press discards results only when the preview said some would be cleared.
  const postRepair = async (r, preview) => {
    setAt('repair');
    setBusy(true);
    setProblem('');
    setSaid('');
    try {
      const res = await fetch(`${API}/tournament/${tournamentRef}/${repairPath(r)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...auth },
        body: JSON.stringify(preview ? { preview: true } : { discard_results: Boolean(r.preview?.results_cleared) }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.status === 'success') return body.data || {};
      setProblem(apiMessage(tt, body, 'bracketEdit.failed', 'That change was not made.'));
    } catch {
      setProblem(tt('api.NETWORK_UNREACHABLE', 'Could not reach the server. Check the connection and try again.'));
    } finally {
      setBusy(false);
    }
    return null;
  };

  const startRepair = async (kind, n) => {
    const r = { kind, n, preview: null };
    setRepair(r);
    const data = await postRepair(r, true);
    if (data) setRepair({ ...r, preview: data });
    else setRepair(null);
  };

  const confirmRepair = async () => {
    const r = repair;
    const data = await postRepair(r, false);
    if (!data) return;
    setRepair(null);
    const text = r.kind === 'group'
      ? tt('bracketEdit.groupDone', 'Group {g} is open again. Its places are decided again when it finishes.')
        .replace('{g}', String.fromCharCode(64 + r.n))
      : r.kind === 'delete'
        ? tt('bracketEdit.roundDone', 'Round {n} is removed.').replace('{n}', r.n)
        : tt('bracketEdit.roundRegen', 'Round {n} is paired again.').replace('{n}', r.n);
    setSaid(text);
    if (showToast) showToast(text);
    load({ quiet: true });
    loadRounds();
    onChanged?.();
  };

  const repairTitle = r => (r.kind === 'group'
    ? tt('bracketEdit.groupTitle', 'Reopen group {g}').replace('{g}', String.fromCharCode(64 + r.n))
    : r.kind === 'delete'
      ? tt('bracketEdit.deleteTitle', 'Delete round {n}').replace('{n}', r.n)
      : tt('bracketEdit.regenTitle', 'Pair round {n} again').replace('{n}', r.n));

  const repairGo = r => (r.kind === 'group' ? tt('bracketEdit.groupGo', 'Reopen the group')
    : r.kind === 'delete' ? tt('bracketEdit.deleteGo', 'Delete the round')
      : tt('bracketEdit.regenGo', 'Pair it again'));

  if (loading) return null;
  if (failed) {
    return (
      <section className={styles.panel}>
        <p className={styles.problem} role="alert">{tt('bracketEdit.loadFailed', 'The bracket tools could not be loaded.')}</p>
        <button type="button" className={styles.quiet} onClick={() => { setLoading(true); load(); }}>
          {tt('ui.tryAgain', 'Try again')}
        </button>
      </section>
    );
  }

  const options = ids => entrants.filter(x => ids.includes(x.registration_id)).map(x => (
    <option key={x.registration_id} value={x.registration_id}>{x.participant?.name || '-'}</option>
  ));
  // A tool that could only be refused is not there (K73, K74).
  const canSwap = !over && people.swappable.length > 1;
  const outside = entrants.map(x => x.registration_id).filter(id => !people.all.includes(id));
  const canReplace = !over && people.leaving.length > 0 && outside.length > 0;
  const groups = over ? [] : finishedGroups;
  const repairs = !over && (groups.length > 0 || swissRounds.length > 0);
  // Over, with nothing ever changed: nothing to offer and nothing to tell.
  if (over && edits.length === 0) return null;
  const refusal = where => problem && at === where && <p className={styles.problem} role="alert">{problem}</p>;
  const heading = over ? tt('bracketEdit.openHistory', 'Changes made to the bracket')
    : tt('bracketEdit.title', 'Change who is in the bracket');

  if (!open) {
    return (
      <button type="button" className={styles.opener} aria-expanded="false" onClick={() => setOpen(true)}>
        {heading}
      </button>
    );
  }

  return (
    <section className={styles.panel}>
      <div className={styles.head}>
        <h3 className={styles.title}>{heading}</h3>
        <button type="button" className={styles.quiet} aria-expanded="true"
                onClick={() => { setOpen(false); setRepair(null); setProblem(''); setSaid(''); }}>
          {tt('ui.close', 'Close')}
        </button>
      </div>
      {!over && (
        <p className={styles.sub}>
          {tt('bracketEdit.sub', 'For matches nobody has played yet. Results already in stay as they were played. To take a result off a match, or change how one is played, open the match in the bracket below.')}
        </p>
      )}

      {said && <p className={styles.said} role="status">{said}</p>}

      {stages.length > 1 && (
        <label className={styles.field}>
          <span className={styles.label}>{tt('bracketEdit.stage', 'In which stage')}</span>
          <select className={styles.select} value={stageId} disabled={busy}
                  onChange={e => setStageId(e.target.value)}>
            {stages.map(s => <option key={s.id} value={s.id}>{stageName(tt, s.label, s.format)}</option>)}
          </select>
        </label>
      )}

      {!over && !canSwap && !canReplace && !repairs && (
        <p className={styles.muted}>{tt('bracketEdit.nothingToMove', 'There is nobody who can be moved here now.')}</p>
      )}
      {(canSwap || canReplace) && (
        <div className={styles.tools}>
          {canSwap && <div className={styles.tool}>
            <p className={styles.toolTitle}>{tt('bracketEdit.swapTitle', 'Swap two entrants')}</p>
            <label className={styles.field}>
              <span className={styles.label}>{tt('bracketEdit.swapA', 'This one')}</span>
              <select className={styles.select} value={swap.a} disabled={busy}
                      onChange={e => setSwap(prev => ({ ...prev, a: e.target.value }))}>
                <option value="">{tt('bracketEdit.pick', 'Choose an entrant')}</option>
                {options(people.swappable)}
              </select>
            </label>
            <label className={styles.field}>
              <span className={styles.label}>{tt('bracketEdit.swapB', 'Trades places with')}</span>
              <select className={styles.select} value={swap.b} disabled={busy}
                      onChange={e => setSwap(prev => ({ ...prev, b: e.target.value }))}>
                <option value="">{tt('bracketEdit.pick', 'Choose an entrant')}</option>
                {options(people.swappable)}
              </select>
            </label>
            <button type="button" className={styles.primary}
                    disabled={busy || !swap.a || !swap.b || swap.a === swap.b} onClick={doSwap}>
              {tt('bracketEdit.swapGo', 'Swap them')}
            </button>
            {refusal('swap')}
          </div>}

          {canReplace && <div className={styles.tool}>
            <p className={styles.toolTitle}>{tt('bracketEdit.replaceTitle', 'Replace an entrant')}</p>
            <label className={styles.field}>
              <span className={styles.label}>{tt('bracketEdit.replaceOut', 'Leaves the bracket')}</span>
              <select className={styles.select} value={repl.out} disabled={busy}
                      onChange={e => setRepl(prev => ({ ...prev, out: e.target.value }))}>
                <option value="">{tt('bracketEdit.pick', 'Choose an entrant')}</option>
                {options(people.leaving)}
              </select>
            </label>
            <label className={styles.field}>
              <span className={styles.label}>{tt('bracketEdit.replaceIn', 'Takes their place')}</span>
              <select className={styles.select} value={repl.in} disabled={busy}
                      onChange={e => setRepl(prev => ({ ...prev, in: e.target.value }))}>
                <option value="">{tt('bracketEdit.pick', 'Choose an entrant')}</option>
                {options(outside)}
              </select>
            </label>
            <button type="button" className={styles.primary}
                    disabled={busy || !repl.out || !repl.in} onClick={doReplace}>
              {tt('bracketEdit.replaceGo', 'Replace')}
            </button>
            {refusal('replace')}
          </div>}
        </div>
      )}

      {repairs && (
        <div className={styles.tool}>
          <p className={styles.toolTitle}>{tt('bracketEdit.repairTitle', 'Groups and rounds')}</p>
          <p className={styles.muted}>
            {tt('bracketEdit.repairSub', 'Each one shows what it would undo before it does it. Nothing changes until you confirm.')}
          </p>
          {groups.map(g => (
            <div key={`g${g}`} className={styles.repairRow}>
              <span className={styles.historyWhat}>
                {tt('bracket.groupN', 'Group {g}').replace('{g}', String.fromCharCode(64 + g))}
              </span>
              <button type="button" className={styles.quiet} disabled={busy || Boolean(repair)}
                      onClick={() => startRepair('group', g)}>
                {tt('bracketEdit.reopenGroup', 'Reopen this group')}
              </button>
            </div>
          ))}
          {swissRounds.map(n => (
            <div key={`r${n}`} className={styles.repairRow}>
              <span className={styles.historyWhat}>
                {tt('bracketEdit.roundN', 'Round {n}').replace('{n}', n)}
              </span>
              <span className={styles.repairButtons}>
                {deletable.includes(n) && (
                  <button type="button" className={styles.quiet} disabled={busy || Boolean(repair)}
                          onClick={() => startRepair('delete', n)}>
                    {tt('bracketEdit.deleteRound', 'Delete the last round')}
                  </button>
                )}
                {regenerable.includes(n) && (
                  <button type="button" className={styles.quiet} disabled={busy || Boolean(repair)}
                          onClick={() => startRepair('regen', n)}>
                    {tt('bracketEdit.regenRound', 'Regenerate this round')}
                  </button>
                )}
              </span>
            </div>
          ))}

          {refusal('repair')}
          {repair && (
            <div className={styles.confirm}>
              <p className={styles.toolTitle}>{repairTitle(repair)}</p>
              {repair.preview && (
                <>
                  <p className={styles.muted}>{undoSentence(tt, repair.preview)}</p>
                  <ul className={styles.previewList}>
                    {(repair.preview.matches_undone || []).slice(0, PREVIEW_SHOWN).map((m, i) => (
                      <li key={i} className={styles.previewRow}>{matchLine(tt, m, chosen.format, nameOf, titles)}</li>
                    ))}
                  </ul>
                  {(repair.preview.matches_undone || []).length > PREVIEW_SHOWN && (
                    <p className={styles.muted}>
                      {tt('undo.more', 'and {n} more').replace('{n}', repair.preview.matches_undone.length - PREVIEW_SHOWN)}
                    </p>
                  )}
                </>
              )}
              <span className={styles.repairButtons}>
                <button type="button" className={repair.preview?.results_cleared ? styles.danger : styles.primary}
                        disabled={busy || !repair.preview} onClick={confirmRepair}>
                  {repairGo(repair)}
                </button>
                <button type="button" className={styles.quiet} disabled={busy} onClick={() => { setRepair(null); setProblem(''); }}>
                  {tt('ui.cancel.0f8e', 'Cancel')}
                </button>
              </span>
            </div>
          )}
        </div>
      )}

      <p className={styles.toolTitle}>{tt('bracketEdit.historyTitle', 'Changes made after the start')}</p>
      {edits.length === 0 ? (
        <p className={styles.muted}>{tt('bracketEdit.historyNone', 'Nothing has been changed since the bracket was drawn.')}</p>
      ) : (
        <ul className={styles.history}>
          {edits.map(e => (
            <li key={e.id} className={styles.historyRow}>
              <span className={styles.historyWhat}>
                {tt(`bracketEdit.kind.${e.kind}`, KIND_WORDS[e.kind] || e.kind)}
                {e.stage?.label ? ` · ${stageName(tt, e.stage.label, e.stage.format)}` : ''}
              </span>
              {/* A result taken back keeps what it was and who entered it (B10). */}
              {e.kind === 'reopen' && e.detail?.was && (
                <span className={styles.muted}>
                  {(titles.has(e.detail.was.match)
                    ? tt('bracketEdit.wasNamed', 'Was: {match} · {a} {s} {b}')
                      .replace('{match}', () => titles.get(e.detail.was.match))
                    : tt('bracketEdit.wasResult', 'Was: Round {r}, match {m} · {a} {s} {b}')
                      .replace('{r}', e.detail.was.round_number).replace('{m}', e.detail.was.match_number))
                    .replace('{a}', () => e.detail.was.p1 || '').replace('{b}', () => e.detail.was.p2 || '')
                    .replace('{s}', Array.isArray(e.detail.was.score) ? `${e.detail.was.score[0]} - ${e.detail.was.score[1]}` : '')}
                  {e.detail.was.recorded_by ? ` · ${tt('bracketEdit.enteredBy', 'entered by @{who}').replace('{who}', () => e.detail.was.recorded_by)}` : ''}
                  {e.detail.because ? ` · ${tt('bracketEdit.becauseEarlier', 'taken back with an earlier result')}` : ''}
                </span>
              )}
              <span className={styles.muted}>
                {[e.by ? `@${e.by}` : null, formatDateTime(e.at)].filter(Boolean).join(' · ')}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
