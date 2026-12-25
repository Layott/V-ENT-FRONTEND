'use client';

// The whole competition as one diagram, for the Match control tab (inbox 682).
//
// Every stage is drawn side by side: each group as its own block with its
// standings and its matches, a knockout as a tree with its rounds running left
// to right, a stage that is not drawn yet as a plain line saying when it will
// be. It reads the SAME payload the public bracket reads
// (`get-tournament-brackets`, one call per stage through its `?stage=`
// parameter), so the diagram and the bracket can never disagree.
//
// The diagram is a canvas the person moves around: drag to pan, the buttons or
// ctrl and the wheel to zoom, two fingers on a phone, "Fit" to see all of it.
// Where they leave it is kept (state, and sessionStorage per tournament), and a
// refresh only swaps the data underneath: the canvas element is never keyed or
// remounted, so nothing jumps, resets or scrolls back.
//
// Pressing a match hands it to `onPressMatch`; the panel opens the SAME match
// room the list opens, so a score is entered here and shows here after it is
// saved, in the same place.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import { apiMessage } from '@/lib/apiMessage';
import { useAutoRefresh } from '@/lib/useLiveData';
import { formatDayShort, formatTime } from '@/lib/datetime';
import { formatKey, formatLabel } from '@/lib/formatLabel';
import { slotLabel, slotOf } from '@/lib/slotLabel';
import { titleOf } from '@/lib/formatDecision';
import { roundTitle } from '@/components/view-tournament/bracket-visualizer/BracketVisualizer';
import styles from './match-diagram.module.css';
import { halfTimeLine } from '@/lib/halfTime';

const API = process.env.NEXT_PUBLIC_API_URL;

const NODE_W = 232;
const NODE_H = 80;
const NODE_GAP = 14;
const COL_GAP = 52;
const HEAD_H = 34;
const MIN_ZOOM = 0.15;
const MAX_ZOOM = 2;
const DRAG_PX = 6;

const DECIDED = ['completed', 'walkover_p1', 'walkover_p2'];
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const groupLetter = n => String.fromCharCode(64 + Number(n || 1));
const TABLE = new Set(['round_robin', 'ladder', 'aggregate_2v2', 'swiss', 'league', 'league_phase']);
const TREE_SIDES = ['winners', 'losers', 'placement', 'grand_final'];

/* Where each match of a column sits. The first column stacks; a later column
   sits between the two matches it is fed by (a bye passes straight through),
   and a column of the same length as the one before sits level with it. */
function columnPositions(rounds) {
  const out = [];
  rounds.forEach((round, index) => {
    const count = (round.matches || []).length;
    if (index === 0) {
      out.push(Array.from({ length: count }, (_, i) => i * (NODE_H + NODE_GAP)));
      return;
    }
    const prev = out[index - 1];
    if (count === prev.length) { out.push([...prev]); return; }
    const pos = [];
    for (let i = 0; i < count; i += 1) {
      const a = prev[2 * i];
      const b = prev[2 * i + 1];
      if (a != null && b != null) pos.push((a + b) / 2);
      else if (a != null) pos.push(a);
      else pos.push((pos[i - 1] ?? 0) + NODE_H + NODE_GAP);
    }
    out.push(pos);
  });
  return out;
}

const sideName = (tt, match, n, format) => {
  const who = n === 1 ? match.participant_1 : match.participant_2;
  return who?.name
    || slotLabel(tt, slotOf(match, n), format)
    || tt('bracket.tbd', 'To be decided');
};

/** One match, drawn the same wherever it sits. A filled surface, no outline. */
const Node = ({ match, tt, format, onPress, style }) => {
  const decided = DECIDED.includes(match.status);
  const live = match.status === 'in_progress';
  const winner = match.winner_registration_id;
  const pens = match.penalties_p1 != null && match.penalties_p2 != null;
  const side = n => {
    const who = n === 1 ? match.participant_1 : match.participant_2;
    const score = n === 1 ? match.score_p1 : match.score_p2;
    const pen = n === 1 ? match.penalties_p1 : match.penalties_p2;
    const won = decided && winner && who?.registration_id === winner;
    return <span className={`${styles.side} ${won ? styles.sideWon : ''} ${!who ? styles.sideTbd : ''}`}>
      <span className={styles.sideName}>{sideName(tt, match, n, format)}</span>
      <span className={styles.sideScore}>
        {decided || live ? score ?? 0 : ''}
        {decided && pens ? <span className={styles.pen}>({pen})</span> : null}
      </span>
    </span>;
  };
  const meta = [
    live ? tt('diagram.live', 'Live')
      : match.status === 'disputed' ? tt('bracket.disputed', 'Disputed')
        : match.forfeit_reason === 'both_no_show' ? tt('bracket.neitherTurnedUp', 'Neither side turned up')
        : match.status === 'pending_opponent_confirm' ? tt('bracket.pending', 'Waiting to be confirmed')
          : match.status === 'bye' ? tt('bracket.bye', 'Through without playing')
            : decided ? tt('diagram.done', 'Done') : null,
    // The card is a fixed height, so half time shares its one small line.
    halfTimeLine(tt, match) || null,
    match.scheduled_at && !decided
      ? `${formatDayShort(match.scheduled_at)}, ${formatTime(match.scheduled_at)}` : null,
    match.station || null,
    match.wave || null,
  ].filter(Boolean).join(' · ');
  return <button type="button"
                 data-node="1"
                 className={`${styles.node} ${live ? styles.nodeLive : ''} ${decided ? styles.nodeDone : ''}`}
                 style={style}
                 onClick={() => onPress(match)}
                 aria-label={`${sideName(tt, match, 1, format)} v ${sideName(tt, match, 2, format)}`}>
    <span className={styles.meta}>{meta || tt('diagram.notPlayed', 'Not played yet')}</span>
    {side(1)}
    {side(2)}
  </button>;
};

/** A knockout side drawn as a tree: columns of matches, joined by their lines. */
const Tree = ({ rounds, side, tt, format, onPress, title }) => {
  const pos = useMemo(() => columnPositions(rounds), [rounds]);
  const height = Math.max(0, ...pos.map((col, c) => Math.max(0, ...col) + NODE_H));
  const width = rounds.length * NODE_W + Math.max(0, rounds.length - 1) * COL_GAP;
  const x = c => c * (NODE_W + COL_GAP);
  const lines = [];
  rounds.forEach((round, c) => {
    if (c === 0) return;
    const prev = pos[c - 1];
    const here = pos[c];
    const level = here.length === prev.length;
    here.forEach((y, i) => {
      const outX = x(c - 1) + NODE_W;
      const inX = x(c);
      const midX = outX + COL_GAP / 2;
      const mine = y + NODE_H / 2;
      const feeders = level ? [prev[i]] : [prev[2 * i], prev[2 * i + 1]];
      feeders.filter(v => v != null).forEach((fy, k) => {
        const from = fy + NODE_H / 2;
        lines.push(<path key={`${c}-${i}-${k}`} className={styles.link}
                         d={`M ${outX} ${from} H ${midX} V ${mine} H ${inX}`} />);
      });
    });
  });
  return <section className={styles.treeBlock}>
    {title && <p className={styles.blockTitle}>{title}</p>}
    <div className={styles.tree} style={{ width, height: height + HEAD_H }}>
      {rounds.map((round, c) => <p key={`h${c}`} className={styles.colTitle}
                                    style={{ left: x(c), width: NODE_W }}>
        {roundTitle(tt, round, c, rounds.length, side, format)}
      </p>)}
      <svg className={styles.links} width={width} height={height}
           style={{ top: HEAD_H }} aria-hidden="true">{lines}</svg>
      {rounds.map((round, c) => (round.matches || []).map((match, i) => (
        <Node key={match.match_id} match={match} tt={tt} format={format} onPress={onPress}
              style={{ left: x(c), top: HEAD_H + pos[c][i], width: NODE_W, height: NODE_H }} />
      )))}
    </div>
  </section>;
};

/** Standings in a few columns, the way a group is read at a glance. */
const Standings = ({ rows, advancing, tt }) => {
  if (!rows?.length) return null;
  const through = new Set(advancing || []);
  return <div className={styles.table} role="table">
    <div className={`${styles.trow} ${styles.thead}`} role="row">
      <span className={styles.cRank}>#</span>
      <span className={styles.cName}>{tt('bracket.col.name', 'Name')}</span>
      <span className={styles.cNum} title={tt('bracket.col.playedLong', 'Played')}>{tt('bracket.col.played', 'P')}</span>
      <span className={styles.cNum} title={tt('bracket.col.gdLong', 'Goal difference')}>{tt('bracket.col.gd', 'GD')}</span>
      <span className={styles.cNum} title={tt('bracket.col.pointsLong', 'Points')}>{tt('bracket.col.points', 'Pts')}</span>
    </div>
    {rows.map(row => <div key={row.registration_id}
                          className={`${styles.trow} ${through.has(row.registration_id) || row.status === 'qualified' ? styles.trowThrough : ''}`}
                          role="row">
      <span className={styles.cRank}>{row.rank ?? '-'}</span>
      <span className={styles.cName}>{row.name}</span>
      <span className={styles.cNum}>{row.played}</span>
      <span className={styles.cNum}>{row.goal_difference > 0 ? `+${row.goal_difference}` : row.goal_difference}</span>
      <span className={`${styles.cNum} ${styles.cPts}`}>{row.points}</span>
    </div>)}
  </div>;
};

/** A group, or a league: its table, then every match it holds. */
const GroupBlock = ({ title, rows, advancing, rounds, tt, format, onPress }) => {
  const matches = rounds.flatMap(r => r.matches || []);
  return <section className={styles.group}>
    <p className={styles.blockTitle}>{title}</p>
    <Standings rows={rows} advancing={advancing} tt={tt} />
    <div className={styles.groupMatches}>
      {matches.map(m => <Node key={m.match_id} match={m} tt={tt} format={format} onPress={onPress}
                              style={{ height: NODE_H }} />)}
    </div>
  </section>;
};

const StageBody = ({ stage, data, tt, onPress }) => {
  const format = data?.bracket_type || stage.format;
  const key = formatKey(format);
  const rounds = data?.rounds || [];
  const standings = data?.standings || [];
  if (key === 'battle_royale') {
    return <p className={styles.line}>{tt('diagram.battleRoyale', 'This stage is played in lobbies. They are run above.')}</p>;
  }
  if (!rounds.length) {
    return <p className={styles.line}>
      {stage.drawn === false
        ? tt('bracket.stageNotDrawn', 'This stage is drawn when the one before it finishes.')
        : tt('bracket.empty', 'No fixtures yet. They appear once the organiser generates them.')}
    </p>;
  }
  const groups = [...new Set(rounds.map(r => r.group_number).filter(Boolean))];
  if (groups.length) {
    const cols = groups.length <= 2 ? groups.length : groups.length <= 6 ? 3 : 4;
    return <div className={styles.groupGrid} style={{ gridTemplateColumns: `repeat(${cols}, ${NODE_W + 56}px)` }}>
      {groups.map(g => <GroupBlock key={g}
                                   title={tt('bracket.groupN', 'Group {g}').replace('{g}', groupLetter(g))}
                                   rows={standings.filter(r => r.group === g)} advancing={data.advancing}
                                   rounds={rounds.filter(r => r.group_number === g)}
                                   tt={tt} format={format} onPress={onPress} />)}
    </div>;
  }
  if (TABLE.has(key) || key === 'swiss_system') {
    return <GroupBlock title={formatLabel(tt, format, data.format_label || format)}
                       rows={standings} advancing={data.advancing} rounds={rounds}
                       tt={tt} format={format} onPress={onPress} />;
  }
  return <div className={styles.trees}>
    {TREE_SIDES.map(side => {
      const list = rounds.filter(r => (r.bracket_side || 'winners') === side);
      if (!list.length) return null;
      const title = side === 'losers' ? tt('bracket.losersBracket', 'Losers bracket')
        : side === 'grand_final' ? tt('bracket.grandFinal', 'Grand final')
          : side === 'placement' ? tt('diagram.placement', 'Places')
            : (rounds.some(r => r.bracket_side === 'losers') ? tt('bracket.winnersBracket', 'Winners bracket') : null);
      return <Tree key={side} rounds={list} side={side} tt={tt} format={format} onPress={onPress} title={title} />;
    })}
  </div>;
};

const storeKey = ref => `vent.matchDiagram.${ref}`;
const readView = ref => {
  try {
    const raw = window.sessionStorage.getItem(storeKey(ref));
    const v = raw ? JSON.parse(raw) : null;
    if (v && [v.x, v.y, v.z].every(Number.isFinite)) return v;
  } catch { /* private mode: the view simply is not kept */ }
  return null;
};

export default function MatchDiagram({ tournamentRef, token = null, revision = '', onPressMatch }) {
  const tt = useT();
  const [stages, setStages] = useState(null);   // [{ stage, data }]
  const [error, setError] = useState('');
  const [view, setView] = useState(null);       // { x, y, z }, null until placed
  const viewRef = useRef(null);
  const viewport = useRef(null);
  const content = useRef(null);
  const pointers = useRef(new Map());
  const gesture = useRef(null);
  const moved = useRef(false);

  const headers = useMemo(() => (token ? { Authorization: `Bearer ${token}` } : {}), [token]);

  const load = useCallback(async ({ quiet = false } = {}) => {
    if (!tournamentRef) return;
    try {
      const base = `${API}/tournament/get-tournament-brackets/${encodeURIComponent(tournamentRef)}/`;
      const first = await fetch(base, { headers });
      const body = await first.json().catch(() => ({}));
      if (!first.ok || body.status !== 'success') {
        if (!quiet) setError(apiMessage(tt, body, 'bracket.failed', 'Could not load the fixtures.'));
        return;
      }
      const listed = body.data.stages || [];
      const rest = await Promise.all(listed.filter(s => s.id !== body.data.stage_id).map(async s => {
        const res = await fetch(`${base}?stage=${encodeURIComponent(s.id)}`, { headers });
        const b = await res.json().catch(() => ({}));
        return res.ok && b.status === 'success' ? { stage: s, data: b.data } : { stage: s, data: null };
      }));
      const byId = new Map(rest.map(r => [r.stage.id, r]));
      const all = listed.length
        ? listed.map(s => (s.id === body.data.stage_id ? { stage: s, data: body.data } : byId.get(s.id)))
        : [{ stage: { id: body.data.stage_id || 'main', format: body.data.bracket_type, drawn: true }, data: body.data }];
      setStages(all);
      setError('');
    } catch {
      // A failed quiet refresh keeps what is on screen.
      if (!quiet) setError(tt('api.NETWORK_UNREACHABLE', 'Could not reach the server. Check the connection and try again.'));
    }
  }, [tournamentRef, headers, tt]);

  useEffect(() => { load(); }, [load]);
  useAutoRefresh(() => load({ quiet: true }));
  // A score saved from the match room reaches the page's own data first; this
  // reads the diagram's again at once instead of waiting for the next tick.
  const firstRevision = useRef(true);
  useEffect(() => {
    if (firstRevision.current) { firstRevision.current = false; return; }
    load({ quiet: true });
  }, [revision, load]);

  const place = useCallback(next => {
    viewRef.current = next;
    setView(next);
  }, []);
  const remember = useCallback(() => {
    try {
      if (viewRef.current) window.sessionStorage.setItem(storeKey(tournamentRef), JSON.stringify(viewRef.current));
    } catch { /* not kept */ }
  }, [tournamentRef]);

  const fit = useCallback(() => {
    const vp = viewport.current;
    const ct = content.current;
    if (!vp || !ct) return;
    const w = ct.offsetWidth || 1;
    const h = ct.offsetHeight || 1;
    const z = clamp(Math.min((vp.clientWidth - 24) / w, (vp.clientHeight - 24) / h, 1), MIN_ZOOM, MAX_ZOOM);
    place({ x: (vp.clientWidth - w * z) / 2, y: Math.max(12, (vp.clientHeight - h * z) / 2), z });
    remember();
  }, [place, remember]);

  // First placement only: the kept view if there is one, else fit the whole
  // diagram. Never again on a refresh, which is the point.
  const placed = useRef(false);
  useLayoutEffect(() => {
    if (placed.current || !stages) return;
    placed.current = true;
    const kept = readView(tournamentRef);
    if (kept) place(kept); else fit();
  }, [stages, tournamentRef, place, fit]);

  const zoomAt = useCallback((factor, cx, cy) => {
    const v = viewRef.current;
    if (!v) return;
    const vp = viewport.current;
    const px = cx ?? vp.clientWidth / 2;
    const py = cy ?? vp.clientHeight / 2;
    const z = clamp(v.z * factor, MIN_ZOOM, MAX_ZOOM);
    const k = z / v.z;
    place({ x: px - (px - v.x) * k, y: py - (py - v.y) * k, z });
    remember();
  }, [place, remember]);

  // Ctrl or cmd and the wheel zoom (a pinch on a trackpad arrives that way);
  // a plain wheel scrolls the page, so the diagram never traps it.
  useEffect(() => {
    const vp = viewport.current;
    if (!vp) return undefined;
    const onWheel = e => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const rect = vp.getBoundingClientRect();
      zoomAt(Math.exp(-e.deltaY * 0.0025), e.clientX - rect.left, e.clientY - rect.top);
    };
    vp.addEventListener('wheel', onWheel, { passive: false });
    return () => vp.removeEventListener('wheel', onWheel);
  }, [zoomAt, stages]);

  const onPointerDown = e => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const v = viewRef.current;
    if (!v) return;
    moved.current = false;
    if (pointers.current.size === 1) {
      gesture.current = { kind: 'pan', sx: e.clientX, sy: e.clientY, ox: v.x, oy: v.y, live: false };
    } else if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      gesture.current = {
        kind: 'pinch', d: Math.hypot(a.x - b.x, a.y - b.y) || 1, z: v.z, ox: v.x, oy: v.y,
        mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2,
      };
      moved.current = true;
    }
  };
  const onPointerMove = e => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    const v = viewRef.current;
    if (!g || !v) return;
    if (g.kind === 'pan' && pointers.current.size === 1) {
      const dx = e.clientX - g.sx;
      const dy = e.clientY - g.sy;
      if (!g.live && Math.hypot(dx, dy) < DRAG_PX) return;
      if (!g.live) {
        g.live = true;
        moved.current = true;
        try { viewport.current.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      }
      place({ ...v, x: g.ox + dx, y: g.oy + dy });
    } else if (g.kind === 'pinch' && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const rect = viewport.current.getBoundingClientRect();
      const z = clamp(g.z * (d / g.d), MIN_ZOOM, MAX_ZOOM);
      const px = g.mx - rect.left;
      const py = g.my - rect.top;
      const k = z / g.z;
      const mx = (a.x + b.x) / 2 - g.mx;
      const my = (a.y + b.y) / 2 - g.my;
      place({ x: px - (px - g.ox) * k + mx, y: py - (py - g.oy) * k + my, z });
    }
  };
  const onPointerUp = e => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size === 0) {
      if (gesture.current?.live || gesture.current?.kind === 'pinch') remember();
      gesture.current = null;
    } else if (pointers.current.size === 1) {
      const [p] = [...pointers.current.values()];
      const v = viewRef.current;
      gesture.current = { kind: 'pan', sx: p.x, sy: p.y, ox: v.x, oy: v.y, live: true };
    }
  };
  // A drag that ends over a match is not a press on it.
  const onClickCapture = e => {
    if (moved.current) {
      e.stopPropagation();
      e.preventDefault();
      moved.current = false;
    }
  };
  const onKeyDown = e => {
    const v = viewRef.current;
    if (!v) return;
    const step = 80;
    const moves = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    if (moves[e.key]) {
      e.preventDefault();
      place({ ...v, x: v.x + moves[e.key][0], y: v.y + moves[e.key][1] });
      remember();
    } else if (e.key === '+' || e.key === '=') { e.preventDefault(); zoomAt(1.25); }
    else if (e.key === '-') { e.preventDefault(); zoomAt(0.8); }
    else if (e.key === '0') { e.preventDefault(); fit(); }
  };

  if (error && !stages) {
    return <div className={styles.state}>
      <p>{error}</p>
      <button type="button" className={styles.tool} onClick={() => load()}>{tt('ui.retry.9f5c', 'Retry')}</button>
    </div>;
  }
  if (!stages) return <p className={styles.state}>{tt('ui.loading', 'Loading…')}</p>;

  const percent = view ? Math.round(view.z * 100) : 100;
  return <div className={styles.wrap}>
    <div className={styles.toolbar} role="group" aria-label={tt('diagram.controls', 'Move around the diagram')}>
      <button type="button" className={styles.tool} onClick={() => zoomAt(0.8)}
              aria-label={tt('diagram.zoomOut', 'Zoom out')}>-</button>
      <span className={styles.percent} aria-live="polite">{percent}%</span>
      <button type="button" className={styles.tool} onClick={() => zoomAt(1.25)}
              aria-label={tt('diagram.zoomIn', 'Zoom in')}>+</button>
      <button type="button" className={styles.tool} onClick={fit}>{tt('diagram.fit', 'Fit to screen')}</button>
      <button type="button" className={styles.tool} onClick={() => {
        const v = viewRef.current;
        if (!v) return;
        const vp = viewport.current;
        zoomAt(1 / v.z, vp.clientWidth / 2, vp.clientHeight / 2);
      }}>{tt('diagram.actual', 'Actual size')}</button>
      <span className={styles.hint}>{tt('diagram.hint', 'Drag to move. Press a match to open it.')}</span>
    </div>
    <div ref={viewport} className={styles.viewport} tabIndex={0}
         role="application"
         aria-label={tt('diagram.label', 'Diagram of every stage, group and match')}
         onPointerDown={onPointerDown} onPointerMove={onPointerMove}
         onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
         onClickCapture={onClickCapture} onKeyDown={onKeyDown}>
      <div ref={content} className={styles.canvas}
           style={view ? { transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})` } : { visibility: 'hidden' }}>
        {stages.map(({ stage, data }) => <section key={stage.id} className={styles.stage}>
          <div className={styles.stageHead}>
            <p className={styles.stageName}>{titleOf(tt, stage)}</p>
            <p className={styles.stageFormat}>
              {formatLabel(tt, data?.bracket_type || stage.format, data?.format_label || stage.format || '-')}
            </p>
          </div>
          <StageBody stage={stage} data={data} tt={tt} onPress={onPressMatch} />
        </section>)}
      </div>
    </div>
  </div>;
}
