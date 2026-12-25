'use client';

// How a tournament is shaped, drawing each stage, and moving it on.
//
// A tournament can run as one format or as a chain of them: groups into a
// playoff, Swiss into a double elimination, a GSL group phase into a knockout.
// Each stage owns its own matches.
//
// Folded (inbox 720, B5): a stage is one row until opened, the press that comes
// next is on that row, and a plan starts from a shape worked out for the field.
//
//  * READING the plan is public.
//  * COMPOSING it belongs to the organiser. It stays editable until the
//    tournament ends (inbox 450, 452): a drawn stage keeps its format, groups
//    and match rules and still changes its name, time, place and how many go
//    through; its draw can be undone or its format changed from its row.
//  * DRAWING and ADVANCING are decisions, each asked once. Advancing shows who
//    the server's table sends through before anything is committed.

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LuPlus } from 'react-icons/lu';
import { apiMessage } from '@/lib/apiMessage';
import { formatLabel, stageName } from '@/lib/formatLabel';
import { titleOf } from '@/lib/formatDecision';
import { isoToLocalInput, localInputToISO } from '@/lib/datetime';
import { useAutoRefresh } from '@/lib/useLiveData';
import StageGraph from '@/components/stage-graph/StageGraph';
import { LeaveAsk, askToLeave, useUnsaved } from '@/components/overlays/leaveGuard';
import { useT } from '@/i18n/LanguageProvider';
import { defaultBR } from './br/BRSettingsFields';
import FeedsPanel from './FeedsPanel';
import {
  GROUPABLE, TABLE, UNDECIDED, blankRow, defaultSettings, draftFromRows, draftLinesFrom, isDrawn,
  newLine, planBody,
} from './stages/model';
import { dropStage, isPlainLine, mayTrade, plainChain, tradeStages } from './stages/options';
import { decidingStage, fitShapes, shapePlan, sizesNeeded, stageFields, stageMatches } from './stages/shapes';
import { currentStage, pressNow, waitsOn } from './stages/press';
import { planChanges } from './stages/changes';
import { holdPlace } from './stages/holdPlace';
import { changeWords, linkWords, matchesOf, plainLinkWords } from './stages/words';
import { pickPlace } from './stages/PlacePairs';
import EditorRow from './stages/EditorRow';
import SavedRow from './stages/SavedRow';
import ShapePicker from './stages/ShapePicker';
import { capacityOf } from '@/lib/slots';
import styles from './stages-panel.module.css';

const API = process.env.NEXT_PUBLIC_API_URL;
const OPEN_FOR_ENTRY = new Set(['draft', 'registration_open', 'upcoming']);

export default function StagesPanel({ tournamentRef, token, can = {}, showToast, onChanged }) {
  const tt = useT();
  const canShape = Boolean(can.structure);
  const canPlace = Boolean(can.place);
  const canManage = Boolean(can.manage);

  const [rows, setRows] = useState([]);
  const [lines, setLines] = useState([]);
  const [catalogue, setCatalogue] = useState([]);
  const [preset, setPreset] = useState(null);
  const [formatPresets, setFormatPresets] = useState({});
  const [customPresets, setCustomPresets] = useState([]);
  const [entrants, setEntrants] = useState(null);
  // The field this plan is for, and whether the game is a battle royale.
  const [tour, setTour] = useState(null);
  const [brInfo, setBrInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [meta, setMeta] = useState({ oneFormat: false, finished: false, played: {} });
  // The saved plan's version, and what the draft was opened against.
  const [version, setVersion] = useState('');
  const [base, setBase] = useState(null);
  // Somebody else's save met ours: their plan, and whether ours was a removal.
  const [clash, setClash] = useState(null);
  // Their version is on screen while our draft is held.
  const [looking, setLooking] = useState(false);
  // "Back to one format" being asked, and whether another tournament is linked.
  const [removing, setRemoving] = useState(false);
  const [outside, setOutside] = useState(null);
  const [finishing, setFinishing] = useState(null);

  // 'view' the saved plan, 'shapes' the ready shapes, 'edit' the draft.
  const [mode, setMode] = useState('view');
  const [draft, setDraft] = useState([]);
  const [draftLines, setDraftLines] = useState([]);
  const [openKey, setOpenKey] = useState('');
  // Saved view: the row whose "More" is open, the message on a row, the draw
  // being asked about, the list of who goes through, and a stage tool.
  const [openRow, setOpenRow] = useState(null);
  const [said, setSaid] = useState(null);
  const [asking, setAsking] = useState(null);
  const [closing, setClosing] = useState(null);
  const [closeProblem, setCloseProblem] = useState('');
  const [acting, setActing] = useState(null);
  const [preview, setPreview] = useState(null);
  const [actProblem, setActProblem] = useState('');
  const [idRequired, setIdRequired] = useState(null);
  const [extras, setExtras] = useState(false);
  // Matches per format for a field size, as the server counts them.
  const [counts, setCounts] = useState({});

  const keySeq = useRef(0);
  const previewSeq = useRef(0);
  const panel = useRef(null);
  const savedAt = useRef(0);
  const savedDraft = useRef(false);
  const newKey = () => { keySeq.current += 1; return `new-${keySeq.current}`; };

  const auth = token ? { Authorization: `Bearer ${token}` } : {};
  const unreachable = () => tt('api.NETWORK_UNREACHABLE',
    'Could not reach the server. Check the connection and try again.');

  /** One request, answered as {ok, body}; never throws. */
  const call = async (path, method = 'GET', payload) => {
    try {
      const res = await fetch(`${API}/tournament/${path}`, {
        method,
        headers: { ...(payload ? { 'Content-Type': 'application/json' } : {}), ...auth },
        ...(payload ? { body: JSON.stringify(payload) } : {}),
      });
      const body = await res.json().catch(() => ({}));
      return { ok: res.ok && body.status === 'success', body };
    } catch {
      return { ok: false, body: {}, offline: true };
    }
  };
  const why = (answer, key, fallback) => (answer.offline ? unreachable()
    : apiMessage(tt, answer.body, key, fallback));

  const take = data => {
    setRows(data.stages || []);
    setLines(data.progressions || []);
    setVersion(data.version || '');
    if (data.catalogue) setCatalogue(data.catalogue);
    if ('preset' in data) setPreset(data.preset || null);
    if (data.format_presets) setFormatPresets(data.format_presets);
    if (data.custom_presets) setCustomPresets(data.custom_presets);
    setMeta({
      oneFormat: Boolean(data.one_format_drawn),
      finished: Boolean(data.finished),
      played: data.played || {},
    });
  };

  const load = useCallback(async ({ quiet = false } = {}) => {
    if (!tournamentRef) { setLoading(false); return; }
    const answer = await call(`${tournamentRef}/stages/`);
    if (answer.ok) {
      take(answer.body.data);
      setLoadFailed('');
    } else if (!quiet) {
      // A quiet refresh leaves what is on screen where it is.
      setLoadFailed(why(answer, 'stages.loadFailed', 'Could not load how this tournament is shaped.'));
    }
    setLoading(false);
  }, [tournamentRef, token]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadEntrants = useCallback(async () => {
    const answer = await call(`get-tournament-participants/${tournamentRef}/`);
    if (answer.ok) {
      setEntrants((answer.body.data.participants || []).filter(p => ['confirmed', 'pending'].includes(p.status)));
    }
  }, [tournamentRef, token]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(); }, [load]);
  // Current without a reload (inbox 312), except right after our own save,
  // whose answer already carried the plan (inbox 487).
  useAutoRefresh(() => (Date.now() - savedAt.current < 2000 ? false
    : Promise.all([load({ quiet: true }), needsField ? loadEntrants() : null])));

  // Somebody who only draws reads the same rows, so needs the same field.
  const needsField = canShape || canPlace;
  useEffect(() => { if (needsField && tournamentRef) loadEntrants(); }, [needsField, tournamentRef, loadEntrants]);

  // Once: reading the tournament counts a view, and its size does not move
  // while this panel is open.
  useEffect(() => {
    if (!needsField || !tournamentRef) return;
    (async () => {
      const [view, br] = await Promise.all([
        call(`view-tournament/${tournamentRef}/`), call(`${tournamentRef}/br/`)]);
      if (view.ok) setTour(view.body.data.tournament || view.body.data);
      if (br.ok) setBrInfo(br.body.data);
    })();
  }, [needsField, tournamentRef]); // eslint-disable-line react-hooks/exhaustive-deps

  const br = useMemo(() => (brInfo?.is_battle_royale
    ? { ...defaultBR(tour?.game), ...(brInfo.settings || {}) } : defaultBR()), [brInfo, tour]);

  // --------------------------------------------------------------- the field
  const confirmed = entrants ? entrants.filter(p => p.status === 'confirmed').length : null;
  const teams = tour?.tournament_access === 'team';
  const stillOpen = OPEN_FOR_ENTRY.has(tour?.status);
  const places = capacityOf(tour);
  const usingPlaces = stillOpen && places > 0;
  const field = usingPlaces ? places : (entrants ? entrants.length : null);

  const shapes = useMemo(() => (mode === 'shapes' && catalogue.length
    ? fitShapes(field, { br: Boolean(brInfo?.is_battle_royale), lobby: Number(br.lobby_size) || 0 })
    : []), [mode, catalogue, field, brInfo, br]);

  const shownStages = mode === 'edit' ? draft : rows;
  const shownLines = mode === 'edit' ? draftLines : lines;
  const idKey = mode === 'edit' ? 'key' : 'id';
  const sizes = stageFields(shownStages, shownLines, field, idKey);

  // Ask the server once per field size and legs.
  const wanted = useMemo(() => {
    const out = new Set(sizesNeeded(shownStages, sizes));
    shapes.forEach(shape => {
      const plan = shapePlan(shape);
      if (!plan) return;
      const stages = plan.stages.map((s, i) => ({ ...s, key: i }));
      sizesNeeded(stages, stageFields(stages, plan.links, field, 'key')).forEach(k => out.add(k));
    });
    return [...out].sort().join(' ');
  }, [shownStages, sizes, shapes, field]);
  const asked = useRef(new Set());
  useEffect(() => {
    wanted.split(' ').filter(Boolean).forEach(async key => {
      if (asked.current.has(key)) return;
      asked.current.add(key);
      const [n, legs] = key.split(':');
      const answer = await call(`formats/?participants=${n}&legs=${legs}`);
      if (!answer.ok) { asked.current.delete(key); return; }
      const found = Object.fromEntries((answer.body.data.formats || [])
        .map(f => [f.key, f.shape?.games ?? f.shape?.matches ?? null]));
      setCounts(prev => ({ ...prev, [key]: found }));
    });
  }, [wanted]); // eslint-disable-line react-hooks/exhaustive-deps
  const shapeOf = (format, n, legs) => counts[`${n}:${legs}`]?.[format] ?? null;
  const matches = shownStages.map((s, i) => stageMatches(s, sizes[i], shapeOf));

  const shapeList = shapes.map(shape => {
    const plan = shapePlan(shape);
    if (!plan) return shape;
    const stages = plan.stages.map((s, i) => ({ ...s, key: i }));
    const n = stageFields(stages, plan.links, field, 'key');
    const each = stages.map((s, i) => stageMatches(s, n[i], shapeOf));
    return { ...shape, matches: each.every(m => m !== null) ? each.reduce((a, b) => a + b, 0) : null };
  });

  // ------------------------------------------------------------ the draft
  const patchRow = (index, change) => setDraft(prev => prev.map((row, i) => (i === index ? change(row) : row)));
  const setField = (index, key, value) => {
    patchRow(index, row => (key === 'format'
      // A new format brings its own switches; the old ones mean nothing.
      ? { ...row, format: value, settings: defaultSettings(value, br),
          groups: GROUPABLE.has(value) ? row.groups : 0,
          rules: { ...(row.rules || {}), tiebreakers: [] } }
      : { ...row, [key]: value }));
  };
  const patchSettings = (index, patch) => patchRow(index, row => ({ ...row, settings: { ...row.settings, ...patch } }));
  const setSetting = (index, key, value) => patchSettings(index, { [key]: value });
  const replaceSettings = (index, settings) => patchRow(index, row => ({ ...row, settings }));
  const setRule = (index, key, value) => patchRow(index, row => ({ ...row, rules: { ...(row.rules || {}), [key]: value } }));
  const setTies = (index, change) => patchRow(index, row => ({
    ...row, rules: { ...(row.rules || {}), tiebreakers: change([...((row.rules || {}).tiebreakers || [])]) } }));
  const addTie = (index, key) => setTies(index, list => (list.includes(key) ? list : [...list, key]));
  const removeTie = (index, at) => setTies(index, list => list.filter((_k, i) => i !== at));
  const moveTie = (index, at, by) => setTies(index, list => {
    const to = at + by;
    if (to < 0 || to >= list.length) return list;
    [list[at], list[to]] = [list[to], list[at]];
    return list;
  });
  const applyFormatPreset = (index, key) => patchRow(index, row => {
    const chosen = formatPresets[key];
    if (!chosen || chosen.format !== row.format) return row;
    return { ...row, settings: { ...row.settings, ...chosen.settings }, rules: { ...(row.rules || {}), ...chosen.rules } };
  });
  const applyPreset = index => patchRow(index, row => (preset
    ? { ...row, settings: { ...row.settings, ...(TABLE.has(row.format) ? preset.group : preset.knockout) } } : row));
  const toggleDirect = (index, regId) => patchRow(index, row => ({
    ...row,
    direct_entrants: row.direct_entrants.includes(regId)
      ? row.direct_entrants.filter(x => x !== regId) : [...row.direct_entrants, regId],
  }));
  // A drawn stage stays where it was played: it neither moves nor is passed.
  const move = (index, by) => {
    if (!mayTrade(draft, draftLines, index, index + by)) return;
    const next = tradeStages(draft, draftLines, index, index + by);
    setDraft(next.stages);
    setDraftLines(next.lines);
  };
  const removeRow = index => {
    const row = draft[index];
    if (!row || row.drawn) return;
    const next = dropStage(draft, draftLines, index);
    setDraft(next.stages);
    setDraftLines(next.lines);
    setOpenKey('');
  };
  // A stage added at the end is fed from the one before it, when it can be.
  const addRow = () => {
    const last = draft[draft.length - 1];
    const format = brInfo?.is_battle_royale ? 'battle_royale' : 'single_elimination';
    const row = blankRow(newKey(), format, br);
    setDraft([...draft, row]);
    const into = catalogue.find(f => f.key === last?.format)?.can_feed_into || [];
    if (last && into.includes(row.format)) {
      setDraftLines([...draftLines, newLine(newKey(), last.key, row.key)]);
    }
    setOpenKey(row.key);
  };
  const setLine = (k, key, value) => setDraftLines(prev => prev.map(l => (l.k === k ? { ...l, [key]: value } : l)));
  // Changing where a link goes clears a side the new stage does not have.
  const setLineTarget = (k, key) => setDraftLines(prev => prev.map(l => {
    if (l.k !== k) return l;
    const target = draft.find(r => r.key === key);
    return { ...l, target: key, side: target?.format === 'double_elimination' ? l.side : 'any' };
  }));
  const removeLine = k => setDraftLines(prev => prev.filter(l => l.k !== k || l.fired));
  const addLine = sourceKey => {
    const at = draft.findIndex(r => r.key === sourceKey);
    const target = draft[at + 1];
    if (target) setDraftLines([...draftLines, newLine(newKey(), sourceKey, target.key)]);
  };
  // "How many go through" for a chain: the number and the link, together.
  const setThrough = (index, n) => {
    const row = draft[index];
    const next = draft[index + 1];
    const out = draftLines.find(l => l.source === row.key);
    patchRow(index, r => ({ ...r, advances: n }));
    if (!n) setDraftLines(draftLines.filter(l => l !== out));
    else if (out) setDraftLines(draftLines.map(l => (l === out ? { ...l, place_to: n } : l)));
    else if (next) setDraftLines([...draftLines, newLine(newKey(), row.key, next.key, n)]);
  };

  const edit = {
    draft, draftLines, catalogue, busy, br, preset, formatPresets, customPresets,
    entrants: entrants || [], setField, setSetting, patchSettings, replaceSettings, setRule, addTie,
    removeTie, moveTie, applyFormatPreset, applyPreset, toggleDirect, move, removeRow, setThrough,
    setLine, setLineTarget, removeLine, addLine,
  };

  const snapshot = (stages, links) => JSON.stringify(planBody(stages, links, v => v));

  /** Put a draft on screen, remembering the saved plan it was made from. */
  const openDraft = (stages, links) => {
    savedDraft.current = false;
    setDraft(stages);
    setDraftLines(links);
    setBase({ version, rows, lines, snapshot: snapshot(stages, links) });
    setClash(null);
    setLooking(false);
    setRemoving(false);
    setProblem('');
    setOpenKey('');
    setMode('edit');
  };

  /** Feeds to or from another tournament, which keep the stages in place. */
  const loadOutside = async () => {
    setOutside(null);
    const answer = await call(`${tournamentRef}/feeds/`);
    if (answer.ok) {
      const { incoming = [], outgoing = [] } = answer.body.data;
      setOutside([...incoming, ...outgoing].some(f => f.source?.tournament?.slug !== f.target?.tournament?.slug));
    }
  };

  const closeDraft = () => {
    setMode('view');
    setBase(null);
    setClash(null);
    setLooking(false);
    setRemoving(false);
    setProblem('');
  };

  const startEditing = () => {
    // A draw, a list or a tool left open is for the plan as it was (K69).
    setFinishing(null);
    setAsking(null);
    setClosing(null);
    setActing(null);
    setProblem('');
    setSaid(null);
    setOpenKey('');
    keySeq.current = 0;
    if (!rows.length) { setMode('shapes'); return; }
    openDraft(draftFromRows(rows, br, isoToLocalInput), draftLinesFrom(lines, newKey));
    loadEntrants();
    loadOutside();
  };

  const emptyPlan = () => openDraft([blankRow(newKey(), brInfo?.is_battle_royale
    ? 'battle_royale' : 'single_elimination', br)], []);

  // A shape the server has a preset for is the server's to write; the two
  // that are only "these stages, the top N through" are built here.
  const pickShape = async shape => {
    const query = {
      swiss: { kind: 'swiss_top_cut', entrants: field, cut: shape.cut },
      split: { kind: 'split_league', entrants: field, legs: 1, top: shape.top },
      ffa: { kind: 'ffa_bracket', entrants: field, lobby_size: shape.lobby, through: shape.through, maps: 4, final_maps: 6 },
    }[shape.key];
    if (!query) {
      const plan = shapePlan(shape);
      const made = plan.stages.map((s, i) => ({
        ...blankRow(newKey(), s.format, br),
        groups: s.groups,
        advances: i === 0 ? 2 : 0,
        label: s.format === 'single_elimination' ? tt('stages.knockoutLabel', 'Knockout')
          : tt('stages.groupsLabel', 'Groups'),
      }));
      openDraft(made, plan.links.map(l => newLine(newKey(), made[l.source].key, made[l.target].key, l.place_to)));
      return;
    }
    setBusy(true);
    setProblem('');
    const answer = await call(`${tournamentRef}/stages/preset/?${new URLSearchParams(query)}`);
    setBusy(false);
    if (!answer.ok) {
      setProblem(why(answer, 'stages.presetFailed', 'That plan could not be built.'));
      return;
    }
    const data = answer.body.data;
    const labelFor = s => {
      if (shape.key === 'ffa') {
        return s.kind === 'final' ? tt('stages.ffaFinal', 'Final lobby')
          : tt('stages.ffaRound', 'Round {n}').replace('{n}', s.round);
      }
      if (shape.key === 'swiss') {
        return s.format === 'swiss' ? tt('stages.swissRoundsLabel', 'Swiss') : tt('stages.swissCutLabel', 'Top cut');
      }
      if (s.kind === 'top') return tt('stages.splitTop', 'Top league');
      if (s.kind === 'bottom') return tt('stages.splitBottom', 'Bottom league');
      return tt('stages.splitLeague', 'League');
    };
    const made = (data.stages || []).map(s => {
      const format = shape.key === 'ffa' ? 'battle_royale' : s.format;
      return {
        ...blankRow(newKey(), format, br),
        label: labelFor(s),
        advances: s.advances,
        settings: { ...defaultSettings(format, br), ...s.settings },
        // A preset may set the tie-breaks too.
        rules: s.rules || {},
      };
    });
    openDraft(made, (data.lines || []).map(l => ({
      ...newLine(newKey(), made[l.source].key, made[l.target].key, l.place_to),
      place_from: l.place_from,
      carry_points: Boolean(l.carry_points),
    })));
  };

  // What stops this draft being saved, in words, before the server is asked.
  const draftProblem = (() => {
    if (mode !== 'edit') return null;
    for (let i = 0; i < draft.length; i += 1) {
      const s = draft[i].settings || {};
      if (draft[i].format === 'custom_bracket' && !s.preset && !String(s.schema_text || '').trim()) {
        return { index: i, text: tt('stages.needsSchema', 'Stage {n} has no bracket written yet.').replace('{n}', i + 1) };
      }
      if (draft[i].format === UNDECIDED && (s.decide_by || 'vote') === 'vote' && (s.options || []).length < 2) {
        return { index: i, text: tt('stages.needsOptions', 'Stage {n} needs two to five formats to vote on.').replace('{n}', i + 1) };
      }
    }
    return null;
  })();
  const [refused, setRefused] = useState(null);
  useEffect(() => { setRefused(null); }, [draft, draftLines]);

  const goToRow = index => {
    const row = draft[index];
    if (!row) return;
    setOpenKey(row.key);
    requestAnimationFrame(() => panel.current?.querySelector(`[data-stage-index="${index}"]`)
      ?.scrollIntoView({ block: 'start' }));
  };

  const rowAt = index => () => panel.current?.querySelector(`[data-stage-index="${index}"]`);

  /** Somebody else saved meanwhile: fetch theirs and say what differs. The
   *  draft stays as it is. */
  const meetTheirs = async removal => {
    const theirs = await call(`${tournamentRef}/stages/`);
    if (!theirs.ok) {
      setProblem(why(theirs, 'stages.loadFailed', 'Could not load how this tournament is shaped.'));
      return;
    }
    take(theirs.body.data);
    const data = theirs.body.data;
    setClash({
      version: data.version, removal, stages: data.stages || [],
      changes: planChanges(base.rows, base.lines, data.stages || [], data.progressions || []),
    });
    setRemoving(false);
    setLooking(false);
    setMode('edit');
  };

  /** Save the draft, or with `removal` an empty plan. `over` is their version,
   *  when the organiser chose to save over it. True when it saved. */
  const savePlan = async ({ over, removal = false } = {}) => {
    if (!removal && draftProblem) { setLooking(false); setMode('edit'); goToRow(draftProblem.index); return false; }
    setBusy(true);
    setProblem('');
    setRefused(null);
    const sending = over || base?.version;
    const answer = await call(`${tournamentRef}/stages/set/`, 'PUT', {
      ...(removal ? { stages: [], progressions: [] } : planBody(draft, draftLines, localInputToISO)),
      ...(sending ? { version: sending } : {}),
    });
    if (!answer.ok && answer.body.code === 'PLAN_CHANGED') {
      await meetTheirs(removal);
      setBusy(false);
      return false;
    }
    setBusy(false);
    if (answer.ok && removal) {
      savedDraft.current = true;
      savedAt.current = 0;
      closeDraft();
      await load({ quiet: true });
      if (showToast) showToast(tt('stages.backDone', 'This tournament runs as one format again.'));
      if (onChanged) onChanged();
      return true;
    }
    if (answer.ok) {
      savedDraft.current = true;
      setBase(null);
      setClash(null);
      setLooking(false);
      const at = Math.max(draft.findIndex(r => r.key === openKey), 0);
      const hold = holdPlace(rowAt(at));
      savedAt.current = Date.now();
      take(answer.body.data);
      setMode('view');
      setOpenRow(null);
      const saved = (answer.body.data.stages || [])[at];
      if (saved) setSaid({ rowId: saved.id, text: tt('stages.saved', 'The plan is saved.') });
      hold.settle();
      if (showToast) showToast(tt('stages.saved', 'The plan is saved.'));
      if (onChanged) onChanged();
      return true;
    }
    setRemoving(false);
    if (removal) {
      setProblem(why(answer, 'stages.saveFailed', 'That plan was not saved.'));
      return false;
    }
    setLooking(false);
    setMode('edit');
    const body = answer.body;
    const index = Number.isInteger(body.stage_index) ? body.stage_index : null;
    const where = index !== null ? ` ${tt('stages.atStage', '(stage {n})').replace('{n}', index + 1)}`
      : Number.isInteger(body.detail?.line_index)
        ? ` ${tt('stages.atLine', '(link {n})').replace('{n}', body.detail.line_index + 1)}` : '';
    const atLine = draftLines[body.detail?.line_index];
    setRefused({
      index: index ?? (atLine ? draft.findIndex(r => r.key === atLine.source) : 0),
      text: why(answer, 'stages.saveFailed', 'That plan was not saved.') + where,
    });
    return false;
  };

  // A draft is unsaved work: a shape just picked, or a saved plan changed.
  const holding = Boolean(base) && (mode === 'edit' || looking);
  const touched = holding && mode !== 'shapes' && snapshot(draft, draftLines) !== base.snapshot;
  const guard = useUnsaved(holding && (touched || base.rows.length === 0),
    { save: () => savePlan(), discard: closeDraft });

  // ------------------------------------------------- moving the plan on
  const labelOf = id => titleOf(tt, rows.find(r => r.id === id) || {});

  /** Keep the pressed row where it is, run, print the outcome on it. */
  const onRow = async (row, run) => {
    const index = rows.findIndex(r => r.id === row.id);
    setBusy(true);
    setSaid(null);
    setProblem('');
    const hold = holdPlace(rowAt(index));
    const out = await run(index);
    if (out?.changed) {
      savedAt.current = 0;
      await load({ quiet: true });
      if (onChanged) onChanged();
    }
    if (out) {
      setSaid({ rowId: out.rowId || row.id, text: out.text, bad: out.bad, code: out.code });
      if (!out.bad && showToast) showToast(out.text);
    }
    setBusy(false);
    hold.settle();
    return out;
  };

  // `everyone`: also those who never checked in, the organiser's answer to that refusal.
  const drawStage = (row, early = false, round = null, everyone = false) => onRow(row, async index => {
    const answer = await call(`${tournamentRef}/stages/${row.id}/draw/`, 'POST',
      { ...(early ? { early: true } : {}), ...(everyone ? { ignore_check_in: true } : {}) });
    setAsking(null);
    if (!answer.ok) {
      return { bad: true, code: answer.body.code, text: why(answer, 'stages.drawFailed', 'That stage was not drawn.') };
    }
    const made = answer.body.data?.draw?.matches_created ?? answer.body.data?.matches_created ?? 0;
    // The same number the row said before the press: byes are drawn, not played.
    const played = matches[index] ?? made;
    return {
      changed: true,
      // A challenge ladder draws nothing: its matches are the challenges.
      text: !made ? tt('stages.drawnOpen', '{stage} is open.').replace('{stage}', () => titleOf(tt, row))
        : round
        ? tt('stages.drawnRound', 'Round {round} is drawn: {matches}.')
          .replace('{round}', round).replace('{matches}', () => matchesOf(tt, made))
        : tt('stages.drawn', '{stage} is drawn: {n} matches.')
          .replace('{stage}', () => titleOf(tt, row)).replace('{n}', played),
    };
  });

  const finishStage = row => onRow(row, async () => {
    const answer = await call(`${tournamentRef}/stages/${row.id}/finish/`, 'POST', {});
    setFinishing(null);
    if (!answer.ok) return { bad: true, text: why(answer, 'stages.toolFailed', 'That change was not made.') };
    return { changed: true, text: tt('stages.finishedToast', '{stage} is finished.').replace('{stage}', () => titleOf(tt, row)) };
  });

  // `order`: its people as the organiser placed them (inbox 705).
  const sendNow = (row, line, order) => onRow(row, async () => {
    const answer = await call(`${tournamentRef}/stages/${row.id}/lines/${line.id}/pull/`, 'POST', order ? { order } : {});
    if (!answer.ok && answer.body.code === 'ALREADY_ADVANCED') {
      // Sent from another screen while this one was open: show it as it is now.
      setClosing(null);
      return {
        bad: true, changed: true,
        text: tt('stages.lines.alreadySent', 'These have already been sent to {target}. Nothing was sent twice.')
          .replace('{target}', () => labelOf(line.target)),
      };
    }
    if (!answer.ok && order) {
      // The list stays open with what was placed; the reason is beside its button.
      setCloseProblem(why(answer, 'stages.lines.sendFailed', 'That link was not sent.'));
      return null;
    }
    if (!answer.ok) return { bad: true, text: why(answer, 'stages.lines.sendFailed', 'That link was not sent.') };
    setClosing(null);
    setOpenRow(line.target);
    return { changed: true, text: tt('stages.lines.sentToast', 'Sent to {target}.').replace('{target}', () => labelOf(line.target)) };
  });

  // Who goes through, and from which place, can change while the list is open
  // (a result corrected at the desk). What was read is kept beside the list and
  // read again just before sending: a different answer is shown, never sent over.
  const readAs = (through, sending) => JSON.stringify([
    (through || []).map(r => [r.registration_id, r.group, r.rank]),
    (sending || []).map(l => [l.id, (l.rows || []).map(r => r.registration_id), l.pairs || null]),
  ]);
  const movedOn = () => tt('stages.byHand.changed', 'A result changed since you opened this, so this list is new. Check it, then send.');

  /** Who a waiting link sends, and the first round they would make. */
  const readLine = async (row, line) => {
    const answer = await call(`${tournamentRef}/stages/${row.id}/advance/preview/`);
    const found = answer.ok && (answer.body.data.lines || []).find(l => l.id === line.id);
    return found ? { found } : { answer };
  };
  const sendLine = (row, line) => {
    const next = rows.find(r => r.id === line.target);
    if (next?.placement !== 'manual' || next.drawn_at) return sendNow(row, line);
    setAsking(null);
    setActing(null);
    setCloseProblem('');
    return onRow(row, async () => {
      const { found, answer } = await readLine(row, line);
      if (!found) return { bad: true, text: why(answer, 'stages.previewFailed', 'Could not work out who goes through.') };
      setClosing({
        state: {
          row, line, next, finished: true, through: found.rows || [], lines: [], perLine: false,
          pairs: found.pairs || null, picked: null, read: readAs(found.rows, [found]),
        },
      });
      return null;
    });
  };
  const sendPlaced = async () => {
    const { row, line, through, read } = closing.state;
    setCloseProblem('');
    let stale = false;
    await onRow(row, async () => {
      const { found, answer } = await readLine(row, line);
      if (!found) {
        stale = true;
        setCloseProblem(why(answer, 'stages.previewFailed', 'Could not work out who goes through.'));
      } else if (readAs(found.rows, [found]) !== read) {
        stale = true;
        setClosing(prev => prev && {
          state: { ...prev.state, through: found.rows || [], pairs: found.pairs || null, picked: null, read: readAs(found.rows, [found]) },
        });
        setCloseProblem(movedOn());
      }
      return null;
    });
    return stale ? null : sendNow(row, line, through.map(r => r.registration_id));
  };
  const pickThrough = id => setClosing(prev => prev && { state: pickPlace(prev.state, id) });

  /** The list of who goes through, from what the server answered. */
  const closingOf = (row, data) => {
    const sending = (data.lines || []).filter(l => !l.fired_at);
    const perLine = sending.length > 1 || sending.some(l => l.fire === 'manual');
    return {
      row, next: data.next, finished: data.finished, open: data.open_matches,
      disputes: data.open_disputes > 0, through: data.advancing || [], lines: sending,
      perLine,
      // Placed by hand (inbox 705): the next stage's first round, to
      // rearrange before it is drawn.
      pairs: !perLine && data.next?.placement === 'manual' ? (sending[0]?.pairs || null) : null,
      picked: null,
      manualOnly: sending.length > 0 && sending.every(l => l.fire === 'manual'),
      seatsWaiting: Boolean(data.next?.drawn_at),
      read: readAs(data.advancing, sending),
    };
  };

  const seeThrough = async row => {
    if (closing?.state.row.id === row.id) { setClosing(null); return; }
    setAsking(null);
    setActing(null);
    setCloseProblem('');
    const out = await onRow(row, async () => {
      const answer = await call(`${tournamentRef}/stages/${row.id}/advance/preview/`);
      if (!answer.ok) return { bad: true, text: why(answer, 'stages.previewFailed', 'Could not work out who goes through.') };
      setClosing({ state: closingOf(row, answer.body.data) });
      return null;
    });
    return out;
  };

  const moveThrough = (index, by) => setClosing(prev => {
    const list = [...prev.state.through];
    const to = index + by;
    if (to < 0 || to >= list.length) return prev;
    [list[index], list[to]] = [list[to], list[index]];
    return { state: { ...prev.state, through: list, reordered: true } };
  });

  const confirmClose = (ignoreDisputes = false) => {
    const state = closing.state;
    if (state.line) return sendPlaced();
    setCloseProblem('');
    return onRow(state.row, async () => {
      const again = await call(`${tournamentRef}/stages/${state.row.id}/advance/preview/`);
      if (!again.ok) {
        setCloseProblem(why(again, 'stages.previewFailed', 'Could not work out who goes through.'));
        return null;
      }
      const fresh = closingOf(state.row, again.body.data);
      if (fresh.read !== state.read || fresh.finished !== state.finished) {
        setClosing({ state: fresh });
        setCloseProblem(movedOn());
        return null;
      }
      const answer = await call(`${tournamentRef}/stages/${state.row.id}/advance/`, 'POST', {
        ...(state.reordered && !state.perLine ? { order: state.through.map(r => r.registration_id) } : {}),
        ...(ignoreDisputes ? { ignore_disputes: true } : {}),
      });
      if (!answer.ok) {
        if (answer.body.code === 'DISPUTES_OPEN') {
          setClosing({ state: { ...state, disputes: true } });
          setCloseProblem(tt('stages.disputesOpen',
            'Results in this stage are still being disputed. Settle them first, or advance anyway and the disputes stay open.'));
        } else {
          setCloseProblem(why(answer, 'stages.advanceFailed', 'That stage was not closed.'));
        }
        return null;
      }
      setClosing(null);
      const nextId = state.next?.id;
      // The next stage's row opens itself.
      if (nextId && !state.manualOnly) setOpenRow(nextId);
      const nextName = state.next ? titleOf(tt, state.next) : stageName(tt, answer.body.data.next?.label);
      return {
        changed: true,
        text: state.manualOnly
          ? tt('stages.closedWaiting', '{stage} is closed. Press send when you want them in {next}.')
            .replace('{stage}', () => titleOf(tt, state.row)).replace('{next}', () => nextName)
          : (state.lines || []).filter(l => l.fire !== 'manual').length > 1
            ? tt('stages.advancedSeveral', '{n} players are placed in the stages below.')
              .replace('{n}', (answer.body.data.advanced || []).length)
          : tt('stages.advanced', '{n} go through to {next}.')
            .replace('{n}', (answer.body.data.advanced || []).length).replace('{next}', () => nextName),
      };
    });
  };

  // ------------------------------------------------- the stage tools
  const reformatBody = (row, index, a) => {
    const out = lines.filter(l => l.source === row.id);
    const plain = out.length === 1 && isPlainLine(out[0], index, rows.findIndex(r => r.id === out[0].target));
    return {
      format: a.format,
      groups: GROUPABLE.has(a.format) ? Number(a.groups) || 0 : 0,
      ...(plain ? { advances: a.format === 'gsl' ? 2 : (Number(a.advances) || 0) } : {}),
      seed_strategy: a.seeding || 'ranked',
      discard_results: Number(meta.played[row.id] || 0) > 0,
      draw: true,
    };
  };
  const toolRequest = a => {
    const path = a.kind === 'undo' ? 'undraw' : a.kind === 'reopen' ? 'reopen' : 'reformat';
    const payload = a.kind === 'undo' ? { discard_results: Number(meta.played[a.row.id] || 0) > 0 }
      : a.kind === 'reopen' ? {} : reformatBody(a.row, a.index, a);
    return [`${tournamentRef}/stages/${a.row.id}/${path}/`, payload];
  };

  const act = (row, kind, index) => {
    setClosing(null);
    setSaid(null);
    setAsking(null);
    setActProblem('');
    setActing({ row, kind, index, format: row.format, groups: row.groups || 0,
                advances: row.advances || 0, seeding: 'ranked' });
  };

  // Asked as the confirm opens, and again when its choices change. A late
  // answer for a choice already left behind is dropped.
  useEffect(() => {
    setPreview(null);
    if (!acting) return;
    previewSeq.current += 1;
    const seq = previewSeq.current;
    const [path, payload] = toolRequest(acting);
    call(path, 'POST', { ...payload, preview: true }).then(answer => {
      if (seq !== previewSeq.current) return;
      setActProblem('');
      if (answer.ok) setPreview(answer.body.data || {});
      else setActProblem(why(answer, 'stages.toolFailed', 'That change was not made.'));
    });
    // Keyed on the choices themselves: the row object is rebuilt on every load.
  }, [acting?.kind, acting?.row?.id, acting?.format, acting?.groups, acting?.advances, acting?.seeding]); // eslint-disable-line react-hooks/exhaustive-deps

  const goActing = () => {
    const a = acting;
    setActProblem('');
    return onRow(a.row, async () => {
      const [path, payload] = toolRequest(a);
      const answer = await call(path, 'POST', payload);
      if (!answer.ok) {
        setActProblem(why(answer, 'stages.toolFailed', 'That change was not made.'));
        return null;
      }
      setActing(null);
      const stage = titleOf(tt, a.row);
      const text = a.kind === 'undo'
        ? tt('stages.undrawn', 'The draw for {stage} is undone. Change it and draw it again when you are ready.')
        : a.kind === 'reopen' ? tt('stages.reopened', '{stage} is open again.')
          // A stage whose turn has not come is changed and drawn later (K126).
          : (answer.body.data?.draw
            ? tt('stages.reformatted', '{stage} is now {format}, drawn again: {n} matches.')
            : tt('stages.reformattedLater', '{stage} is now {format}. It is drawn when the stage before it is finished.'))
            .replace('{format}', () => formatLabel(tt, a.format, ''))
            .replace('{n}', answer.body.data?.draw?.matches_created ?? 0);
      return { changed: true, text: text.replace('{stage}', () => stage) };
    });
  };

  const settle = (row, format) => onRow(row, async () => {
    const answer = await call(`${tournamentRef}/stages/${row.id}/format/settle/`, 'POST', format ? { format } : {});
    if (!answer.ok) return { bad: true, text: why(answer, 'stages.toolFailed', 'That change was not made.') };
    return {
      changed: true,
      text: tt('stages.settled', '{stage} is now {format}.')
        .replace('{stage}', () => titleOf(tt, row))
        .replace('{format}', () => formatLabel(tt, answer.body.data.format_decision?.format, '')),
    };
  });

  const adoptBracket = async () => {
    setBusy(true);
    setProblem('');
    const answer = await call(`${tournamentRef}/stages/adopt/`, 'POST', {});
    if (answer.ok) {
      await load({ quiet: true });
      if (onChanged) onChanged();
      if (showToast) showToast(tt('stages.adopted', 'The bracket is the first stage now. Add stages after it, or change its format.'));
    } else {
      setProblem(why(answer, 'stages.toolFailed', 'That change was not made.'));
    }
    setBusy(false);
  };

  // ------------------------------------- more for the whole tournament
  const loadIdRequirement = useCallback(async () => {
    const answer = await call(`${tournamentRef}/requirements/`);
    // Unknown is shown as nothing, never as "not required".
    if (answer.ok) {
      const list = answer.body.data.requirements || [];
      setIdRequired({ on: list.some(r => r.kind === 'game_details'), rows: list });
    }
  }, [tournamentRef]); // eslint-disable-line react-hooks/exhaustive-deps
  // On whether there is a preset, not on the object, which is new every read.
  const hasPreset = Boolean(preset);
  useEffect(() => { if (canManage && hasPreset) loadIdRequirement(); }, [canManage, hasPreset, loadIdRequirement]);

  // The set endpoint replaces the list, so the list is written whole.
  const requireGameId = async () => {
    if (!idRequired || idRequired.on) return;
    setBusy(true);
    setProblem('');
    const requirements = [
      ...idRequired.rows.map(r => ({ kind: r.kind, config: r.config || {}, required: r.required !== false })),
      { kind: 'game_details', config: {}, required: true },
    ];
    const answer = await call(`${tournamentRef}/requirements/set/`, 'PUT', { requirements });
    setBusy(false);
    if (answer.ok) {
      setIdRequired({ on: true, rows: answer.body.data.requirements || [] });
      if (showToast) showToast(tt('stages.idRequiredDone', 'Entrants now need their in-game ID on their profile to enter.'));
      return;
    }
    setProblem(why(answer, 'api.requirementsSaveFailed', 'Could not save the entry requirements.'));
  };

  // ---------------------------------------------------------------- drawn
  if (loading) {
    return (
      <section className={styles.panel} aria-busy="true">
        <p className={styles.state}>{tt('ui.loading.33ce', 'Loading…')}</p>
        <div className={styles.skeleton} />
        <div className={styles.skeleton} />
      </section>
    );
  }
  if (loadFailed) {
    return (
      <section className={styles.panel}>
        <p className={styles.problem} role="alert">{loadFailed}</p>
        <div className={styles.barActions}>
          <button type="button" className={styles.quiet} onClick={() => { setLoading(true); load(); }}>
            {tt('stages.tryAgain', 'Try again')}
          </button>
        </div>
      </section>
    );
  }

  /** What press.js offers on a saved stage, for both views. */
  const offeredOn = row => pressNow(row, {
    rows, lines, can: { place: canPlace, structure: canShape }, finished: meta.finished,
    field: confirmed, minimum: catalogue.find(f => f.key === row.format)?.min_participants || 0,
  });
  // The server refuses an emptied plan with a drawn stage, or with places
  // moving to or from another tournament.
  const canRemove = Boolean(base?.rows.length) && !rows.some(isDrawn);

  // One format from start to finish: it reads as that, not as a plan.
  const single = rows.length === 1 && lines.length === 0;
  const chain = plainChain(shownStages, shownLines, idKey);
  const current = currentStage(rows);
  const planLocked = rows.some(isDrawn);
  const total = matches.length && matches.every(m => m !== null) ? matches.reduce((a, b) => a + b, 0) : null;
  const blocking = refused || draftProblem;

  const linksUnder = row => {
    const out = shownLines.filter(l => l.source === row[idKey]);
    const at = shownStages.indexOf(row);
    if (!out.length || at === shownStages.length - 1) return null;
    const sentNow = mode === 'view' && out.every(l => l.fired_at);
    const words = chain
      ? plainLinkWords(tt, row, shownStages[at + 1], out[0].place_to)
      : out.map(l => linkWords(tt, l, row, titleOf(tt, shownStages.find(r => r[idKey] === l.target) || {}))).join(' ');
    return (
      <li className={`${styles.link} ${sentNow ? styles.linkDone : ''}`}>
        <span>{words}</span>
      </li>
    );
  };

  const heading = mode === 'shapes' ? tt('stages.compose2', 'Run it in stages')
    : mode === 'edit' || rows.length > 1 ? tt('stages.planTitle', 'The plan')
      : single ? tt('stages.formatHead', 'Format') : tt('stages.title2', 'Stages');

  return (
    <section className={styles.panel} ref={panel}>
      <div className={styles.head}>
        <h3 className={styles.title}>{heading}</h3>
        {mode === 'view' && !looking && canShape && !meta.finished && rows.length > 0 && (
          <button type="button" className={styles.quiet} disabled={busy} onClick={startEditing}>
            {tt('stages.edit', 'Change the plan')}
          </button>
        )}
      </div>

      {problem && <p className={styles.problem} role="alert">{problem}</p>}
      <LeaveAsk />

      {looking && mode === 'view' && (
        <div className={styles.confirm}>
          <p className={styles.note}>
            {tt('stages.clash.looking', 'This is their version, as it is saved now. Your draft is kept.')}
          </p>
          <div className={styles.barActions}>
            <button type="button" className={styles.save} disabled={busy}
                    onClick={() => { setLooking(false); setMode('edit'); }}>
              {tt('stages.clash.back', 'Back to my draft')}
            </button>
            <button type="button" className={styles.quiet} disabled={busy}
                    onClick={() => askToLeave(closeDraft, [guard], { save: false })}>
              {tt('stages.clash.drop', 'Drop my draft')}
            </button>
          </div>
        </div>
      )}

      {mode === 'shapes' && (
        field === null
          ? <div className={styles.skeleton} />
          : <ShapePicker shapes={shapeList} field={field} places={usingPlaces} teams={teams} busy={busy}
                         onPick={pickShape} onEmpty={emptyPlan} onKeep={() => { setMode('view'); setProblem(''); }} />
      )}

      {mode === 'view' && rows.length === 0 && (
        <>
          <p className={styles.empty}>
            {meta.finished
              ? tt('stages.wasOne', 'This tournament ran as one format from start to finish.')
              : tt('stages.none', 'This tournament runs as one format from start to finish, which is how most of them run.')}
          </p>
          {canShape && !meta.finished && (
            <div className={styles.barActions}>
              {meta.oneFormat ? (
                <>
                  <p className={styles.note}>
                    {tt('stages.adoptHint', 'The bracket is drawn. To add stages after it, or to play it as a different format, make it the first stage. Every match and result stays as it is.')}
                  </p>
                  <button type="button" className={styles.quiet} disabled={busy} onClick={adoptBracket}>
                    {tt('stages.adopt', 'Add stages or change the format')}
                  </button>
                </>
              ) : (
                <button type="button" className={styles.quiet} disabled={busy} onClick={startEditing}>
                  {tt('stages.compose', 'Run this in stages')}
                </button>
              )}
            </div>
          )}
        </>
      )}

      {mode === 'view' && rows.length > 0 && (
        <>
          {!chain && rows.length > 1 && (
            <div className={styles.graphWrap}><StageGraph stages={rows} lines={lines} showState /></div>
          )}
          <ol className={styles.list}>
            {rows.map((row, index) => {
              const now = offeredOn(row);
              const ins = lines.filter(l => l.target === row.id);
              return (
                <Fragment key={row.id}>
                  <SavedRow row={row} index={index} single={single} now={now} catalogue={catalogue}
                            canShape={canShape} busy={busy}
                            info={{
                              field: row.entrant_count || sizes[index], matches: matches[index], teams,
                              waits: waitsOn(row, rows, lines), labelOf, fed: ins.length > 0,
                              ends: {
                                onward: lines.some(l => l.source === row.id),
                                tournament: !lines.some(l => l.source === row.id)
                                  && rows.every(r => r.id === row.id || r.status === 'complete'),
                              },
                              decides: decidingStage(rows, lines) === row.id,
                            }}
                            message={said?.rowId === row.id ? said : null}
                            open={openRow === row.id}
                            onToggle={() => { setOpenRow(openRow === row.id ? null : row.id); setActing(null); }}
                            asking={asking === row.id}
                            finishing={finishing === row.id}
                            closing={closing?.state.row.id === row.id ? { state: closing.state, problem: closeProblem } : null}
                            acting={acting?.row.id === row.id ? {
                              acting, token, rows, lines, field: row.entrant_count || sizes[index],
                              played: meta.played[row.id], preview, problem: actProblem,
                              nameOfEntrant: id => (entrants || []).find(p => String(p.registration_id) === String(id))?.participant?.name || '',
                            } : null}
                            handlers={{
                              tournamentRef,
                              ask: r => { setAsking(r && asking !== r.id ? r.id : null); setClosing(null); setSaid(null); },
                              askFinish: r => {
                                setFinishing(r && finishing !== r.id ? r.id : null);
                                setAsking(null); setClosing(null); setActing(null); setSaid(null);
                              },
                              draw: drawStage, seeThrough, finish: finishStage, send: sendLine, settle,
                              moveThrough, pickThrough, confirmClose,
                              cancel: () => { setClosing(null); setActing(null); },
                              act, changeActing: patch => setActing(prev => ({ ...prev, ...patch })), goActing,
                            }} />
                  {linksUnder(row)}
                </Fragment>
              );
            })}
          </ol>
          {planLocked && canShape && !single && !meta.finished && !current?.drawn_at && (
            <p className={styles.note}>
              {tt('stages.afterStartNote2', 'A drawn stage keeps its format, groups and match rules. Stages not drawn yet change freely.')}
            </p>
          )}
        </>
      )}

      {mode === 'edit' && (
        <>
          {!chain && draft.length > 1 && (
            <div className={styles.graphWrap}>
              <StageGraph stages={draft.map(r => ({ ...r, id: r.key }))} lines={draftLines} />
            </div>
          )}
          <ol className={styles.list}>
            {draft.map((row, index) => (
              <Fragment key={row.key}>
                <EditorRow row={row} index={index} edit={edit} open={openKey === row.key}
                           onToggle={() => setOpenKey(openKey === row.key ? '' : row.key)}
                           info={{ field: sizes[index], matches: matches[index], teams,
                                   offered: row.drawn ? offeredOn(rows.find(r => r.id === row.id) || row) : null }}
                           problem={blocking?.index === index ? blocking.text : ''} />
                {linksUnder(row)}
              </Fragment>
            ))}
          </ol>
          {draft.length === 1 && !rows.length && ['single_elimination', 'double_elimination'].includes(draft[0].format) && (
            <p className={styles.note}>
              {tt('stages.groupsFirst', 'Want groups before the knockout? Open this stage and change what it is played as to groups, then press Add a stage for the knockout.')}
            </p>
          )}
          <div className={styles.barActions}>
            <button type="button" className={styles.quiet} onClick={addRow} disabled={busy}>
              <LuPlus aria-hidden="true" /> {tt('stages.addStage', 'Add a stage')}
            </button>
            {!rows.length && (
              <button type="button" className={styles.quiet} disabled={busy}
                      onClick={() => {
                        const go = () => { if (!savedDraft.current) { setBase(null); setMode('shapes'); } };
                        if (touched) askToLeave(go, [guard], { save: false }); else go();
                      }}>
                {tt('stages.otherShape', 'Pick another shape')}
              </button>
            )}
            {canRemove && outside === false && !removing && (
              <button type="button" className={styles.quiet} disabled={busy} onClick={() => setRemoving(true)}>
                {tt('stages.backToOne', 'Back to one format')}
              </button>
            )}
          </div>
          {canRemove && outside && (
            <p className={styles.note}>
              {tt('stages.backHeld', 'Places move between this tournament and another one, so the stages stay. Remove those under More options for this tournament to go back to one format.')}
            </p>
          )}
          {removing && (
            <div className={styles.confirm}>
              <p className={styles.confirmTitle}>{tt('stages.backAsk', 'Go back to one format?')}</p>
              <p className={styles.note}>
                {tt('stages.backAskText', 'The saved stages and the links between them are removed, with anything changed here. The tournament then runs as one format from start to finish. Entrants stay.')}
              </p>
              <div className={styles.barActions}>
                <button type="button" className={styles.danger} disabled={busy} onClick={() => savePlan({ removal: true })}>
                  {tt('stages.backGo', 'Remove the stages')}
                </button>
                <button type="button" className={styles.quiet} disabled={busy} onClick={() => setRemoving(false)}>
                  {tt('ui.cancel.0f8e', 'Cancel')}
                </button>
              </div>
            </div>
          )}
          {clash && (
            <div className={styles.confirm} role="alert">
              <p className={styles.confirmTitle}>
                {tt('stages.clash.title', 'Somebody else changed this plan while you had it open.')}
              </p>
              <ul className={styles.previewList}>
                {(clash.changes.length ? changeWords(tt, clash.changes, clash.stages)
                  : [tt('stages.clash.detail', 'They saved a change to a detail of the plan.')])
                  .map((text, i) => <li key={i} className={styles.previewRow}>{text}</li>)}
              </ul>
              <p className={styles.note}>
                {clash.removal
                  ? tt('stages.clash.keptRemoval', 'Nothing has been removed yet. Removing the stages takes out theirs and yours.')
                  : tt('stages.clash.kept', 'Nothing of yours is lost. Saving yours replaces what they changed.')}
              </p>
              <div className={styles.barActions}>
                <button type="button" className={styles.quiet} disabled={busy}
                        onClick={() => { setLooking(true); setMode('view'); }}>
                  {tt('stages.clash.look', 'Look at theirs')}
                </button>
                <button type="button" className={clash.removal ? styles.danger : styles.save} disabled={busy}
                        onClick={() => savePlan({ over: clash.version, removal: clash.removal })}>
                  {clash.removal ? tt('stages.clash.removeAnyway', 'Remove the stages anyway')
                    : tt('stages.clash.over', 'Save mine over theirs')}
                </button>
              </div>
            </div>
          )}
          <div className={styles.bar}>
            {blocking
              ? <button type="button" className={styles.barProblem} role="alert" onClick={() => goToRow(blocking.index)}>{blocking.text}</button>
              : <p>
                  {total !== null ? `${matchesOf(tt, total)}. ` : ''}
                  {planLocked
                    ? tt('stages.barDrawn', 'Drawn stages stay as they were played.')
                    : tt('stages.barNothing', 'Nothing is drawn yet.')}
                </p>}
            <button type="button" className={styles.quiet} disabled={busy}
                    onClick={() => askToLeave(closeDraft, [guard], { save: false })}>
              {tt('ui.cancel.0f8e', 'Cancel')}
            </button>
            <button type="button" className={styles.save} onClick={() => savePlan()} disabled={busy || !draft.length}>
              {busy ? tt('stages.saving', 'Saving…') : tt('stages.savePlan', 'Save the plan')}
            </button>
          </div>
        </>
      )}

      {/* The things that are the tournament's, not a stage's (N36). */}
      {mode === 'view' && canManage && !meta.finished && ((preset && idRequired) || rows.length > 0) && (
        <div className={styles.extras}>
          <button type="button" className={styles.moreBtn} data-goto="more-tournament" aria-expanded={extras} onClick={() => setExtras(!extras)}>
            <span>{tt('stages.moreTournament', 'More options for this tournament')}</span>
            <span className={styles.moreSide}>{extras ? tt('stages.close', 'Close') : tt('stages.change', 'Change')}</span>
          </button>
          {extras && (
            <>
              {preset && idRequired && (
                <div className={styles.idRow}>
                  <p className={styles.stageLine}>
                    {idRequired.on
                      ? tt('stages.idRequiredOn', 'Entrants must have their in-game ID on their profile to enter.')
                      : tt('stages.idRequiredOff', 'Entrants are not asked for their in-game ID yet.')}
                  </p>
                  {!idRequired.on && (
                    <button type="button" className={styles.quiet} disabled={busy} onClick={requireGameId}>
                      {tt('stages.idRequire', 'Ask every entrant for their in-game ID')}
                    </button>
                  )}
                </div>
              )}
              {rows.length > 0 && (
                <FeedsPanel tournamentRef={tournamentRef} stages={rows} token={token}
                            showToast={showToast} onChanged={() => { load({ quiet: true }); if (onChanged) onChanged(); }} />
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}
