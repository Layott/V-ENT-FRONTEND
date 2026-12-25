'use client';

// The organiser's game settings in the console (build list B5, inbox 608-4):
// "something the organizers can set on the site and decide if they want
// participants to be able to see it". The list is the tournament's; a stage,
// or one round of it, can change a value, and one match can from its match
// room. The nearest value wins (game_settings.py) and the match room says where
// each came from.
//
// Built from the staff panel's surfaces: a filled panel, rows one step up,
// filled chips, no strokes, nothing moves.

import { useCallback, useEffect, useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import { apiMessage } from '@/lib/apiMessage';
import { useAutoRefresh } from '@/lib/useLiveData';
import GameSettingsList from '@/components/game-settings/GameSettingsList';
import { useUnsaved } from '@/components/overlays/leaveGuard';
import base from './staff-panel.module.css';
import gs from '@/components/game-settings/game-settings.module.css';

const API = process.env.NEXT_PUBLIC_API_URL;

export default function GameSettingsPanel({ tournamentRef, token, showToast, over = false }) {
  const tt = useT();
  const [list, setList] = useState([]);
  const [draft, setDraft] = useState(null); // the list being edited, or null
  const [mayEdit, setMayEdit] = useState(false);
  const [stages, setStages] = useState([]);
  const [scope, setScope] = useState(null); // {stageId, round, values}
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async ({ quiet = false } = {}) => {
    const auth = token ? { Authorization: `Bearer ${token}` } : {};
    try {
      const [res, stageRes] = await Promise.all([
        fetch(`${API}/tournament/${tournamentRef}/game-settings/`, { headers: auth }),
        fetch(`${API}/tournament/${tournamentRef}/stages/`, { headers: auth }),
      ]);
      const body = await res.json();
      if (!res.ok || body.status !== 'success') {
        if (!quiet) setProblem(apiMessage(tt, body, 'gameSettings.couldNotLoad', 'Could not load the game settings.'));
        return;
      }
      setList(body.data.settings || []);
      setMayEdit(Boolean(body.data.may_edit));
      const stageBody = await stageRes.json().catch(() => ({}));
      if (stageRes.ok && stageBody.status === 'success') setStages(stageBody.data.stages || []);
      // A quiet refresh never clears a refusal the organiser is still reading.
      if (!quiet) setProblem('');
    } catch {
      if (!quiet) setProblem(tt('api.networkProblem', 'The network is not answering. Try again.'));
    } finally {
      setLoading(false);
    }
  }, [tournamentRef, token, tt]);

  useEffect(() => { load(); }, [load]);
  // Another organiser's change arrives without a reload; paused while editing
  // so a refresh never moves the row being typed in.
  useAutoRefresh(() => load({ quiet: true }), [tournamentRef, token],
    { interval: 30000, enabled: draft === null && scope === null });

  const stored = scope && stages.find(s => String(s.id) === scope.stageId)?.game_settings;
  const storedValues = (scope?.round ? stored?.rounds?.[String(scope.round)] : stored?.all) || {};
  useUnsaved(Boolean(draft && JSON.stringify(draft) !== JSON.stringify(list))
    || Boolean(scope && JSON.stringify(scope.values) !== JSON.stringify(storedValues)),
    { discard: () => { setDraft(null); setScope(null); } });

  const post = async (path, body, okText) => {
    setBusy(true);
    setProblem('');
    try {
      const res = await fetch(`${API}/tournament/${tournamentRef}/${path}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const got = await res.json();
      if (!res.ok || got.status !== 'success') {
        setProblem(apiMessage(tt, got, 'gameSettings.couldNotSave', 'That did not save.'));
        return false;
      }
      showToast?.(okText);
      await load({ quiet: true });
      return true;
    } catch {
      setProblem(tt('api.networkProblem', 'The network is not answering. Try again.'));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const saveList = async () => {
    const settings = draft.filter(r => (r.label || '').trim())
      .map(r => ({ label: r.label.trim(), value: (r.value || '').trim(), shown: r.shown !== false }));
    if (await post('game-settings/', { settings }, tt('gameSettings.saved', 'Game settings saved.'))) setDraft(null);
  };

  const openScope = (stageId, round) => {
    const stage = stages.find(s => String(s.id) === String(stageId));
    const store = stage?.game_settings || {};
    const values = (round ? store.rounds?.[String(round)] : store.all) || {};
    setScope({ stageId: String(stageId), round: round || '', values: { ...values } });
  };

  const saveScope = async () => {
    const values = Object.fromEntries(list.map(s => [s.label, scope.values[s.label] ?? '']));
    const body = scope.round ? { round: Number(scope.round), values } : { values };
    const ok = await post(`stages/${scope.stageId}/game-settings/`, body,
      scope.round ? tt('gameSettings.savedRound', 'Saved for that round.') : tt('gameSettings.savedStage', 'Saved for that stage.'));
    if (ok) setScope(null);
  };

  return (
    <section className={base.panel} aria-labelledby="game-settings-title">
      <h2 id="game-settings-title" className={base.title}>{tt('gameSettings.title', 'Game settings')}</h2>
      <p className={base.sub}>
        {tt('gameSettings.consoleSub', 'How each match is set up in the game: half length, team rating, difficulty. Players see the ones marked for them on the tournament page and in their match room. A stage, a round or one match can use a different value.')}
      </p>

      {loading ? <p className={base.muted}>{tt('ui.loading', 'Loading...')}</p> : draft ? (
        <>
          <GameSettingsList value={draft} onChange={setDraft} disabled={busy} idPrefix="console-gs" />
          {problem && <p className={base.error} role="alert">{problem}</p>}
          <div className={gs.rowEnd}>
            <button type="button" className={base.primary} disabled={busy} onClick={saveList}>
              {busy ? tt('stations.saving', 'Saving...') : tt('gameSettings.save', 'Save game settings')}
            </button>
            <button type="button" className={base.ghost} disabled={busy} onClick={() => setDraft(null)}>
              {tt('ui.cancel', 'Cancel')}
            </button>
          </div>
        </>
      ) : (
        <>
          {list.length === 0
            ? <p className={base.muted}>{tt('gameSettings.noneYet', 'No game settings yet.')}</p>
            : (
              <ul className={base.rows}>
                {list.map(s => (
                  <li key={s.label} className={base.row}>
                    <div className={base.rowMain}>
                      <span className={base.rowName}>{s.label}</span>
                      <span className={base.rowMeta}>
                        {s.value || tt('match.gsNoValue', 'Not set')}
                        {' · '}
                        {s.shown === false ? tt('gameSettings.hidden', 'Staff only') : tt('gameSettings.shown', 'Players see it')}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          {problem && !scope && <p className={base.error} role="alert">{problem}</p>}
          {mayEdit && !over && (
            <button type="button" className={base.ghost} onClick={() => setDraft(list.map(s => ({ ...s })))}>
              {list.length ? tt('gameSettings.edit', 'Change the game settings') : tt('gameSettings.add', 'Add a setting')}
            </button>
          )}
        </>
      )}

      {mayEdit && !over && !draft && list.length > 0 && stages.length > 0 && (
        <div className={base.add}>
          <p className={base.addTitle}>{tt('gameSettings.scopeTitle', 'A different value for one stage or round')}</p>
          <div className={base.addRow}>
            <label className={gs.field}>
              <span className={gs.fieldLabel}>{tt('gameSettings.stage', 'Stage')}</span>
              <select className={gs.input} value={scope?.stageId || ''} disabled={busy}
                      onChange={e => (e.target.value ? openScope(e.target.value, scope?.round) : setScope(null))}>
                <option value="">{tt('gameSettings.pickStage', 'Choose a stage')}</option>
                {stages.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select>
            </label>
            {scope && (
              <label className={gs.field}>
                <span className={gs.fieldLabel}>{tt('gameSettings.round', 'Round (empty for the whole stage)')}</span>
                <input className={gs.input} inputMode="numeric" value={scope.round} disabled={busy}
                       onChange={e => openScope(scope.stageId, e.target.value.replace(/\D/g, '').slice(0, 2))} />
              </label>
            )}
          </div>
          {scope && (
            <>
              <p className={gs.intro}>
                {tt('gameSettings.scopeHelp', 'Leave a box empty to use the tournament value.')}
              </p>
              <div className={base.addRow}>
                {list.map(s => (
                  <label key={`scope-${s.label}`} className={gs.field}>
                    <span className={gs.fieldLabel}>{s.label}</span>
                    <input className={gs.input} value={scope.values[s.label] ?? ''} maxLength={80} disabled={busy}
                           placeholder={s.value}
                           onChange={e => setScope(prev => ({ ...prev, values: { ...prev.values, [s.label]: e.target.value } }))} />
                  </label>
                ))}
              </div>
              {problem && <p className={base.error} role="alert">{problem}</p>}
              <div className={gs.rowEnd}>
                <button type="button" className={base.primary} disabled={busy} onClick={saveScope}>
                  {scope.round ? tt('gameSettings.saveRound', 'Save for this round') : tt('gameSettings.saveStage', 'Save for this stage')}
                </button>
                <button type="button" className={base.ghost} disabled={busy} onClick={() => setScope(null)}>
                  {tt('ui.cancel', 'Cancel')}
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
