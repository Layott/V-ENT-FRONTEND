'use client';

// The overlay editor: one screen, one preview and one picker for two jobs.
// "Connect" wires a designer's file to its tournament or event, element by
// element (build list B9, inbox 608-9 and 719). "Look" changes colours, fonts,
// words, places and pictures and adds pieces (inbox 725 to 729).
//
// The CEO, 23 December: "IT DIDNT EVEN FIND THE RIGHT PLACE FOR DATA TO BE ABLE
// TO CONNECT TO AND THERE WAS NO WAY FOR YOU TO SELECT WHAT YOU WANTED IT TO
// CONNECT TO." So the list comes from the page as drawn in the preview, and a
// press in the picture chooses. The page and this screen talk with postMessage;
// the server's static read of the file is the fallback for a preview that does
// not answer. Nothing is written into the file.

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import ConnectPanel from './ConnectPanel';
import LookPanel from './LookPanel';
import OverlayAnimationControls from './OverlayAnimationControls';
import { askToLeave, useUnsaved } from './leaveGuard';
import { refusalText } from './refusal';
import useShowKit from './useShowKit';
import { newPiece, pieceNameOf, piecesOf } from './editorPieces';
import { missingGroups, needsLine, sampleFor } from './needsWords';
import {
  buildBindings, connectParts, keysToAsk, notOnPage, nothingDrawn,
  drawsItself, markedField, openSuggestions, readingOrder, undoParts, sameBindings, wiringFromSaved, overlayAddress, scriptedLinks,
} from './bindingModel';
import { commit, mapHistory, start, undo } from './history';
import {
  addedIdOf, addedSelector, adoptSaved, fontsForPage, isUntouched, kitForPage, looksForSave,
  rebase, removeAdded, resetLook, setAdded, setPiece, stable,
} from './lookModel';
import { moving, onMoving } from '@/lib/overlayLooks';
import styles from '@/components/studio/on-air-picker.module.css';
import own from './design-binder.module.css';

const API = process.env.NEXT_PUBLIC_API_URL;
const PAGE_ANSWER_MS = 5000;
const SUGGEST_AFTER_MS = 800;
// The page reports the first 60 characters of a text; a longer one is not
// copied into "my own words" half finished.
const SAMPLE_MAX = 60;
const DOUBLE_PRESS_MS = 600;

export default function DesignBinder({
  kind = 'tournament', ownerRef, overlayId, token, url = '', onSaved, scripted = false,
  animationControls = true, onDirtyChange, onAir, onAnimation, startOpen = false, filled,
}) {
  const tt = useT();
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(null); // the server's elements, fields and row fields
  const [pageElements, setPageElements] = useState(null); // null until the page answers
  const [noAnswer, setNoAnswer] = useState(false);
  // Looks and wiring together, so one undo covers both.
  const [hist, setHist] = useState(() => start({ looks: {}, wiring: {} }));
  const { looks, wiring } = hist.now;
  const [savedLooks, setSavedLooks] = useState({});
  const [tab, setTab] = useState('connect');
  const [shapes, setShapes] = useState([]);
  const [pagePalette, setPagePalette] = useState(null);
  const [piecePalette, setPiecePalette] = useState(null); // {selector, palette}
  const [fresh, setFresh] = useState(''); // an added piece, opened on "Connected to"
  const [savedBindings, setSavedBindings] = useState([]);
  const [values, setValues] = useState({});
  const [suggestions, setSuggestions] = useState([]);
  // Parts of wired lists the server matched: {lists: asked, parts: answered}.
  const [matched, setMatched] = useState({ lists: {}, parts: {} });
  const [connected, setConnected] = useState({}); // list selector to what one press added
  const [selected, setSelected] = useState(null);
  const [choosing, setChoosing] = useState(null);
  const [busy, setBusy] = useState(false);
  const [loadProblem, setLoadProblem] = useState('');
  const [problem, setProblem] = useState('');
  const [justSaved, setJustSaved] = useState(false);
  // Bumped each time the server confirms a save, so the preview reloads the
  // saved page from the address with a new version on it.
  const [savedVersion, setSavedVersion] = useState(0);
  const [scale, setScale] = useState(0.3);
  const [stuck, setStuck] = useState(0);
  const saving = useRef(false);
  const self = useRef(null); // this editor's own listener, not told of its own save
  const version = useRef(''); // what this wiring was read from, sent back with a save
  const [moved, setMoved] = useState(false); // somebody else saved since
  const stage = useRef(null);
  const frame = useRef(null);
  const column = useRef(null);
  const controls = useRef(null);
  const lastPick = useRef({ selector: '', at: 0 });

  const edit = useCallback((change, tag) => {
    setJustSaved(false);
    setHist(h => commit(h, change(h.now), tag));
  }, []);
  const setWiring = useCallback((change, tag) => {
    edit(now => ({ ...now, wiring: change(now.wiring) }), tag);
  }, [edit]);

  const show = useShowKit(kind, ownerRef, token, open);
  const { api } = show;
  // What the file itself marks with data-vent fills from the data, so its words
  // will change. Read from the served file: the preview does not say.
  const [marked, setMarked] = useState(null);
  useEffect(() => {
    if (!open || !url) return undefined;
    let gone = false;
    fetch(url).then((res) => (res.ok ? res.text() : ''))
      .then((text) => { if (!gone) setMarked(new DOMParser().parseFromString(text, 'text/html')); })
      .catch(() => {});
    return () => { gone = true; };
  }, [open, url, savedVersion]);
  const isMarked = useCallback((selector) => !!markedField(marked, selector), [marked]);

  const base = overlayAddress(API, kind, ownerRef, overlayId);
  const forEvent = kind === 'event';
  const links = scriptedLinks(kind, ownerRef);
  // `always`: a file is wired before it goes on air, and off air it hides itself.
  const previewSrc = url ? `${url}${url.includes('?') ? '&' : '?'}always=1&vent_wv=${savedVersion}` : '';

  const load = useCallback(async (quiet = false) => {
    setLoadProblem('');
    if (!quiet) setLoaded(null);
    let [read, dressed] = await Promise.all([api.elements(overlayId), api.looks(overlayId)]);
    // Saved between the two reads: read the wiring again, so both are of one moment.
    if (read.ok && dressed.ok && read.data.version !== dressed.data.version) {
      [read, dressed] = await Promise.all([api.elements(overlayId), api.looks(overlayId)]);
    }
    const failed = !read.ok ? read : !dressed.ok ? dressed : null;
    if (failed) {
      setLoadProblem(refusalText(tt, failed, 'design.couldNotRead', 'The file could not be read.'));
      return;
    }
    const d = read.data;
    const now = wiringFromSaved(d.bindings || []);
    setHist(start({ looks: dressed.data.looks || {}, wiring: now }));
    setSavedLooks(dressed.data.looks || {});
    setSavedBindings(buildBindings(now));
    setLoaded({
      elements: d.elements || [], fields: d.fields || [],
      rowFields: d.row_fields || {}, rowLabels: d.row_field_labels || {},
      ownWords: d.own_words || null, palette: dressed.data.palette || null,
    });
    version.current = dressed.data.version || '';
    setMoved(false);
    setProblem('');
  }, [api, overlayId, tt]);

  const elements = useMemo(() => pageElements ?? loaded?.elements ?? [], [pageElements, loaded]);
  const fields = useMemo(() => loaded?.fields ?? [], [loaded]);
  const bindings = useMemo(() => buildBindings(wiring, elements), [wiring, elements]);
  const looksDirty = !!loaded && stable(looksForSave(looks)) !== stable(savedLooks);
  const dirty = !!loaded && (looksDirty || !sameBindings(bindings, savedBindings));
  const offered = useMemo(
    () => (!marked || drawsItself(marked) ? [] : openSuggestions(suggestions, elements, fields, wiring, isMarked)),
    [suggestions, elements, fields, wiring, marked, isMarked],
  );
  const keys = useMemo(
    () => (loaded ? keysToAsk(loaded.fields, wiring, loaded.rowFields) : []),
    [loaded, wiring],
  );
  const keyList = JSON.stringify(keys);

  const send = useCallback((message) => {
    frame.current?.contentWindow?.postMessage(message, '*');
  }, []);

  // Everything the page needs to know, for when it has just started.
  const latest = useRef({});
  const page = useMemo(() => ({
    type: 'vent-looks', looks: looksForSave(looks), edit: tab === 'look',
    ...(show.kit ? { kit: kitForPage(show.kit, show.logos), fonts: fontsForPage(show.builtin, show.assets).slice(0, 40) } : {}),
  }), [looks, tab, show.kit, show.logos, show.builtin, show.assets]);
  const [borrowed, setBorrowed] = useState(null);
  latest.current = { ...latest.current, loaded, bindings, selected, keys, elements, page, borrowed };
  const greet = useCallback(() => {
    const now = latest.current;
    if (now.borrowed) send({ type: 'vent-sample', data: now.borrowed });
    // Before the saved wiring is here, an empty one would undraw it.
    if (now.loaded) {
      send(now.page);
      send({ type: 'vent-bindings', bindings: now.bindings });
      send({ type: 'vent-fields', keys: now.keys });
    }
    send({ type: 'vent-pick', on: true });
    send({ type: 'vent-outline', selector: now.selected });
  }, [send]);

  // Every change goes into the preview at once, unsaved. Compared as text: each
  // report from the page rebuilds the list without changing what is wired.
  const bindingList = JSON.stringify(bindings);
  // The added pieces are drawn from the looks, so these go first.
  useEffect(() => { if (open && loaded) send(page); }, [open, loaded, page, send]);
  useEffect(() => {
    if (open && loaded) send({ type: 'vent-bindings', bindings: JSON.parse(bindingList) });
  }, [open, loaded, bindingList, send]);
  useEffect(() => { if (open) send({ type: 'vent-outline', selector: selected }); }, [open, selected, send]);
  useEffect(() => { if (open) send({ type: 'vent-fields', keys: JSON.parse(keyList) }); }, [open, keyList, send]);

  const pick = useCallback((selector) => {
    const now = latest.current;
    if (!now.known?.has(selector)) return;
    const again = lastPick.current.selector === selector && Date.now() - lastPick.current.at < DOUBLE_PRESS_MS;
    lastPick.current = { selector, at: Date.now() };
    setSelected(selector);
    setChoosing(selector);
    setFresh('');
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
      if (now.tab !== 'look') controls.current?.querySelector(`[data-row="${CSS.escape(selector)}"]`)?.scrollIntoView({ block: 'nearest' });
      else {
        // Pressed twice: straight to the words inside it.
        const words = again ? controls.current?.querySelector('[data-words]') : null;
        (words || controls.current)?.scrollIntoView({ block: words ? 'start' : 'nearest' });
      }
    }));
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const onMessage = (event) => {
      if (!frame.current || event.source !== frame.current.contentWindow) return;
      const data = event.data || {};
      if (data.type === 'vent-bindings-ready') greet();
      else if (data.type === 'vent-elements' && Array.isArray(data.elements)) {
        setPageElements(readingOrder(data.elements));
        if (data.palette) setPagePalette(data.palette);
        if (Array.isArray(data.shapes)) setShapes(data.shapes.filter(x => typeof x?.selector === 'string'));
      } else if (data.type === 'vent-picked') {
        if (data.palette) setPiecePalette({ selector: data.selector, palette: data.palette });
        pick(data.selector);
      } else if (data.type === 'vent-palette' && data.palette) {
        setPiecePalette({ selector: data.selector, palette: data.palette });
      } else if (data.type === 'vent-moved' && typeof data.selector === 'string') {
        // Dragged, or moved with the arrow keys, in the picture itself.
        edit(now => ({ ...now, looks: setPiece(now.looks, data.selector, { dx: Number(data.dx) || 0, dy: Number(data.dy) || 0 }) }), `move:${data.selector}`);
      } else if (data.type === 'vent-sized' && addedIdOf(data.selector) && Array.isArray(data.box)) {
        edit(now => ({ ...now, looks: setAdded(now.looks, addedIdOf(data.selector), { box: data.box.map(Number) }) }), `box:${data.selector}`);
      }
      else if (data.type === 'vent-values' && data.values) setValues(v => ({ ...v, ...data.values }));
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [open, greet, pick, edit]);

  // What is stored now becomes what the draft stands on: the unsaved work is
  // put on top of it, in the undo steps too.
  const adopt = useCallback((read, dressed) => {
    const had = latest.current.savedLooks;
    const got = dressed.data.looks || {};
    const hadWires = wiringFromSaved(latest.current.savedBindings);
    const gotWires = wiringFromSaved(read.data.bindings || []);
    setHist(h => mapHistory(h, step => ({
      looks: looksForSave(rebase(had, step.looks, got)),
      wiring: rebase(hadWires, step.wiring, gotWires),
    })));
    setSavedLooks(got);
    setSavedBindings(buildBindings(gotWires));
    version.current = dressed.data.version || '';
    setSavedVersion(v => v + 1);
    setMoved(false);
    setProblem('');
  }, []);

  const readBoth = useCallback(async () => {
    const [read, dressed] = await Promise.all([api.elements(overlayId), api.looks(overlayId)]);
    return read.ok && dressed.ok ? { read, dressed } : null;
  }, [api, overlayId]);

  // The kit or a file changed from this same page. Looked at before and after:
  // when what was stored was still what this editor read, the difference is
  // this page's own doing and the unsaved work simply moves onto it.
  const isLoaded = !!loaded;
  useEffect(() => {
    if (!open || !isLoaded) return undefined;
    const listener = async () => {
      const before = await api.looks(overlayId);
      const mine = before.ok && before.data.version === version.current;
      return async () => {
        if (!latest.current.dirty) { load(true); return; }
        const now = await readBoth();
        if (!now) return;
        const same = stable(now.dressed.data.looks || {}) === stable(latest.current.savedLooks)
          && sameBindings(buildBindings(wiringFromSaved(now.read.data.bindings || [])), latest.current.savedBindings);
        if (mine || same) adopt(now.read, now.dressed);
        else {
          setMoved(true);
          setProblem(tt('api.CHANGED_SINCE_YOU_OPENED', 'Somebody else changed this since you opened it. Your changes are still here and are not saved.'));
        }
      };
    };
    self.current = listener;
    return onMoving(listener);
  }, [open, isLoaded, load, adopt, readBoth, api, overlayId, tt]);

  // Theirs with my own changes on top, to look at and then save.
  const keepMine = async () => {
    setBusy(true);
    const now = await readBoth();
    setBusy(false);
    if (now) adopt(now.read, now.dressed);
    else setProblem(tt('api.networkProblem', 'The network is not answering. Try again.'));
  };

  // What the design reads that is not there yet, asked of the same feed the
  // page draws from. Until it is there the preview borrows a sample of it.
  const [waiting, setWaiting] = useState([]);
  useEffect(() => {
    const feed = marked?.querySelector('#vent-overlay-runtime')?.getAttribute('data-feed');
    if (!open || !feed) return undefined;
    let gone = false;
    fetch(feed).then((res) => res.json())
      .then((body) => {
        const missing = missingGroups(filled, body?.data);
        if (gone) return null;
        setWaiting(missing);
        if (!missing.length) { setBorrowed(null); return null; }
        const kind = forEvent ? 'event' : 'tournament';
        return fetch(`${process.env.NEXT_PUBLIC_API_URL}/tournament/overlay-library/${kind}/sample-feed/`)
          .then((res) => res.json())
          .then((sample) => { if (!gone && sample?.data) setBorrowed(sampleFor(missing, sample.data)); });
      })
      .catch(() => {});
    return () => { gone = true; };
  }, [open, marked, filled, forEvent]);
  useEffect(() => { if (open && borrowed) send({ type: 'vent-sample', data: borrowed }); }, [open, borrowed, send]);

  // A page that never says what it holds leaves the list read from the file.
  useEffect(() => {
    if (!open) return undefined;
    const timer = setTimeout(() => setNoAnswer(true), previewSrc ? PAGE_ANSWER_MS : 0);
    return () => clearTimeout(timer);
  }, [open, previewSrc]);

  // Suggestions for the page's list, asked again only when the list changes.
  // They are offered, never applied; without an answer there are simply none.
  const chosenLists = JSON.stringify(Object.fromEntries(Object.entries(wiring)
    .filter(([, w]) => w?.kind === 'repeat' && w.field)
    .map(([selector, w]) => [selector, w.field])));
  const signature = (pageElements || []).map(e => [
    e.selector, e.kind, ...(e.row_fields || []).map(r => `${r.selector}:${r.heading || ''}`),
  ].join('|')).sort().join('\n');
  useEffect(() => {
    if (!open || !signature) return undefined;
    let gone = false;
    const timer = setTimeout(async () => {
      let found = [];
      let parts = {};
      const lists = JSON.parse(chosenLists);
      try {
        const res = await fetch(`${base}/suggest/`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ elements: latest.current.elements, lists }),
        });
        const body = await res.json();
        if (res.ok && body.status === 'success') {
          found = body.data?.suggestions || [];
          parts = body.data?.parts || {};
        }
      } catch {
        found = [];
      }
      if (gone) return;
      setSuggestions(found);
      setMatched({ lists, parts });
    }, SUGGEST_AFTER_MS);
    return () => { gone = true; clearTimeout(timer); };
  }, [open, signature, chosenLists, base, token]);

  // The 1920 wide page scaled to whatever width the box has, and how tall the
  // pinned picture is, so a row scrolled to is not left underneath it.
  useEffect(() => {
    if (!open || !stage.current) return undefined;
    const measure = () => {
      if (stage.current) setScale(Math.max(0.1, stage.current.clientWidth / 1920));
      if (column.current) setStuck(column.current.offsetHeight);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const watcher = new ResizeObserver(measure);
    watcher.observe(stage.current);
    watcher.observe(column.current);
    return () => watcher.disconnect();
  }, [open]);

  latest.current.dirty = dirty;
  latest.current.tab = tab;
  latest.current.savedLooks = savedLooks;
  latest.current.savedBindings = savedBindings;


  const close = () => {
    setOpen(false);
    setSelected(null);
    setChoosing(null);
  };

  const toggle = () => {
    if (open) {
      askToLeave(close, [guardId]);
      return;
    }
    setOpen(true);
    setPageElements(null);
    setNoAnswer(false);
    setValues({});
    setSuggestions([]);
    setMatched({ lists: {}, parts: {} });
    setConnected({});
    setShapes([]);
    setPagePalette(null);
    setPiecePalette(null);
    setFresh('');
    setProblem('');
    setMoved(false);
    setJustSaved(false);
    load();
  };

  // "Use it" on the shelf lands in the editor already open.
  useEffect(() => { if (startOpen && !open) toggle(); }, [startOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  const refused = (answer, key, fallback) => {
    setProblem(refusalText(tt, answer, key, fallback, { pieces, pieceName }));
    // Theirs is never written over from here: this work stays on screen until
    // the person asks for the latest.
    setMoved(answer.code === 'CHANGED_SINCE_YOU_OPENED');
  };

  // Looks first, then wiring with the version the looks answered: a new piece
  // can only be wired once the server has given it its id.
  const save = async () => {
    // One save at a time: a second press while one is on its way does nothing,
    // rather than racing it.
    if (saving.current) return false;
    saving.current = true;
    setBusy(true);
    setProblem('');
    setJustSaved(false);
    let wires = wiring;
    let had = savedBindings;
    let shown = elements;
    try {
      return await moving(async () => {
        if (looksDirty) {
          const sent = looksForSave(looks);
          const answer = await api.saveLooks(overlayId, sent, version.current);
          if (!answer.ok) { refused(answer, 'look.couldNotSave', 'Those changes did not save.'); return false; }
          version.current = answer.data.version || '';
          const got = answer.data.looks || {};
          const { selectorOf, rename } = adoptSaved(sent, got, {});
          const renamed = w => adoptSaved(sent, got, w).wiring;
          wires = renamed(wires);
          shown = elements.map(e => ({ ...e, selector: selectorOf(e.selector) }));
          setHist(h => {
            const same = stable(h.now.looks) === stable(looks);
            const next = mapHistory(h, step => ({ looks: rename(step.looks), wiring: renamed(step.wiring) }));
            return same ? { ...next, now: { ...next.now, looks: got } } : next;
          });
          setSavedLooks(got);
          setSelected(x => (x ? selectorOf(x) : x));
          setFresh('');
          // The server drops the wiring of a piece that was taken away.
          const kept = new Set((got.added || []).map(r => addedSelector(r.id)));
          had = had.filter(x => !addedIdOf(x.selector) || kept.has(x.selector));
          setSavedBindings(had);
        }
        const sent = buildBindings(wires, shown);
        if (!sameBindings(sent, had)) {
          const answer = await api.saveWiring(overlayId, sent, version.current);
          if (!answer.ok) { refused(answer, 'design.couldNotSave', 'That wiring did not save.'); return false; }
          version.current = answer.data.version || '';
          setSavedBindings(sent);
          setSavedVersion(v => v + 1);
        }
        setMoved(false);
        setJustSaved(true);
        if (onSaved) onSaved();
        return true;
      }, self.current);
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };

  const guardId = useUnsaved(open && dirty, { save, discard: close });
  // The panel above keeps an unsaved editor mounted, and asks before hiding it.
  useEffect(() => { onDirtyChange?.(open && dirty, guardId); }, [open, dirty, onDirtyChange, guardId]);

  const change = (element, patch) => setWiring(w => ({
    ...w, [element.selector]: { ...(w[element.selector] || {}), kind: element.kind, ...patch },
  }), `wire:${element.selector}:${Object.keys(patch).join()}`);

  const choose = (element, field) => {
    setWiring(w => {
      const before = w[element.selector] || {};
      const next = { ...before, kind: element.kind, field };
      // Own words start as what the box says now, so choosing changes nothing.
      const own = loaded.ownWords;
      if (own && field === own.key) {
        const said = element.empty ? '' : String(element.sample || '');
        next.words = before.words ?? (said.length < SAMPLE_MAX ? said : '');
      } else {
        delete next.words;
      }
      if (element.kind === 'repeat' && field) {
        next.limit = before.limit ?? element.rows;
        // Parts already chosen stay only where the new list has them too.
        const has = loaded.rowFields[field] || [];
        next.rows = Object.fromEntries(Object.entries(before.rows || {}).filter(([, k]) => has.includes(k)));
      }
      return { ...w, [element.selector]: next };
    });
    setConnected(({ [element.selector]: gone, ...rest }) => rest);
    setChoosing(null);
  };

  const chooseRow = (element, row, key) => {
    setWiring(w => {
      const before = w[element.selector] || {};
      return {
        ...w,
        [element.selector]: {
          ...before,
          rows: { ...(before.rows || {}), [row.selector]: key },
          rowKinds: { ...(before.rowKinds || {}), [row.selector]: row.kind },
        },
      };
    });
    setChoosing(null);
  };

  const useAll = () => offered.forEach(s => choose(elements.find(e => e.selector === s.selector), s.field));

  // The answer counts only for the list it was asked about.
  const matchedFor = selector => (matched.lists[selector] === wiring[selector]?.field
    ? matched.parts[selector] : undefined);

  const connect = (element) => {
    const { patch, added } = connectParts(element, wiring[element.selector], matchedFor(element.selector));
    change(element, patch);
    setConnected(c => ({ ...c, [element.selector]: added }));
  };

  const disconnect = (element) => {
    change(element, undoParts(wiring[element.selector], connected[element.selector] || {}));
    setConnected(({ [element.selector]: gone, ...rest }) => rest);
  };

  const labelOf = key => (key === loaded?.ownWords?.key
    ? tt('design.ownWords', 'Write my own words') : fields.find(f => f.key === key)?.label || key);
  // What an unwired piece shows: what the file fills it from, or what was drawn.
  const unwired = (selector) => {
    const from = markedField(marked, selector);
    const name = from && fields.find(f => f.key === from)?.label;
    if (name) return tt('design.filledFrom', '{name}, set by the design').replace('{name}', name);
    const drawn = drawsItself(marked) && !selector.includes('data-vent-added');
    return from || drawn
      ? tt('design.asDesignedShort', 'As designed') : tt('design.notConnected', 'Not connected');
  };
  // Only said once the page has had its chance to draw them.
  const missing = pageElements !== null || noAnswer
    ? notOnPage(wiring, elements).filter(x => !(looks.added || []).some(r => addedSelector(r.id) === x)) : [];

  const pieces = piecesOf(elements, shapes, looks);
  latest.current.known = new Set(pieces.map(p => p.selector));
  const pieceName = p => pieceNameOf(tt, p);

  const add = (what) => {
    const { id, kind: added, looks: next } = newPiece(tt, looks, what);
    edit(now => ({ ...now, looks: next }));
    setSelected(addedSelector(id));
    if (added !== 'shape') setFresh(addedSelector(id));
  };

  const takeOff = (id) => {
    edit(now => ({ ...now, ...removeAdded(now.looks, now.wiring, id) }));
    setSelected(null);
  };

  let pickLine = tt('design.readingPage', 'Reading what is on the page...');
  if (pageElements !== null) pickLine = tt('design.pressToChoose', 'Press anything in the picture to choose it');
  else if (noAnswer) {
    pickLine = tt('design.pageSilent', 'The picture is not answering, so this list is read from the file. Choose from the list.');
  }

  return (
    <section className={`${styles.picker} ${own.screen}`}>
      {animationControls && (
        <OverlayAnimationControls kind={kind} ownerRef={ownerRef} overlayId={overlayId} token={token}
                                  onAir={onAir} onAnimation={onAnimation} />
      )}

      <div className={own.head}>
        <h4 className={styles.title}>
          {tt('design.editTitle', 'Connect and change the look')}
        </h4>
        <button type="button" className={styles.chip} aria-expanded={open} onClick={toggle}>
          {open ? tt('design.close', 'Close') : tt('design.openEditor', 'Open the editor')}
        </button>
      </div>

      {open && scripted && (
        <div className={own.explain}>
          <p className={own.explainText}>
            {forEvent
              ? tt('design.scriptedWhatEvent', 'This overlay fills itself from the event: what is on now, what is next, the door count and your sponsors update on their own.')
              : tt('design.scriptedWhat', 'This overlay fills itself from the tournament: scores, names, pictures and the bracket update on their own. What it shows comes from Match Control (scores) and from On air now at the top of this page (which match).')}
          </p>
          {links.length > 0 && (
            <div className={styles.chips}>
              {links.map(link => (
                <Link key={link.id} className={styles.chip} href={link.href}>
                  {link.id === 'matchControl'
                    ? tt('design.openMatchControl', 'Open Match Control')
                    : tt('design.openOnAir', 'Choose the match')}
                </Link>
              ))}
            </div>
          )}
          <p className={own.explainText}>
            {tt('design.scriptedPicker', 'This design fills itself. You can still connect any piece of it to something else.')}
          </p>
        </div>
      )}

      {open && (
        <div className={own.workspace} style={{ '--stuck': `${stuck}px` }}>
          <div className={own.previewColumn} ref={column}>
            <div className={own.previewStick}>
              <p className={own.pickLine} role="status">{pickLine}</p>
              <div className={own.stage} ref={stage}>
                {previewSrc
                  ? (
                    <iframe ref={frame} key={previewSrc} className={own.frame} style={{ transform: `scale(${scale})` }}
                            title={tt('design.previewTitle', 'Live preview of this wiring')} src={previewSrc}
                            scrolling="no" onLoad={greet} />
                  )
                  : <span className={own.resting}>{tt('design.noPreview', 'No preview address for this overlay.')}</span>}
                {!waiting.length && pageElements !== null && nothingDrawn(pageElements) && (
                  <p className={own.emptyNote} role="status">
                    {tt('design.drawsNothing', 'This design is empty until its pieces have words. Choose a piece from the list.')}
                  </p>
                )}
              </div>
              {waiting.length > 0 && (
                <p className={own.pickLine} role="status">
                  {borrowed
                    ? tt('library.sampleShown', 'These names and scores are made up, so you can set the design up now. On stream it waits for the real ones.')
                    : needsLine(waiting, tt)}
                </p>
              )}
              {loaded && (
                <div className={own.saveBar}>
                  <button type="button" className={styles.chipOn} disabled={busy || !dirty} onClick={save}>
                    {busy ? tt('design.saving', 'Saving...') : tt('ui.save', 'Save')}
                  </button>
                  <button type="button" className={styles.chip} disabled={busy || !hist.past.length}
                          onClick={() => { setJustSaved(false); setHist(undo); }}>
                    {tt('design.undo', 'Undo')}
                  </button>
                  {dirty && <span className={own.unsaved}>{tt('design.notSaved', 'Not saved yet')}</span>}
                  {!dirty && justSaved && (
                    <span className={own.said} role="status">
                      {tt('design.savedSources', 'Saved. Open sources update on their own within a minute.')}
                    </span>
                  )}
                </div>
              )}
              {problem && <p className={styles.problem} role="alert">{problem}</p>}
              {moved && (
                <div className={styles.chips}>
                  <button type="button" className={styles.chipOn} disabled={busy} onClick={keepMine}>
                    {tt('design.loadKeep', 'Load the latest and keep my changes')}
                  </button>
                  <button type="button" className={styles.chip} disabled={busy}
                          onClick={() => { setProblem(''); load(true); }}>
                    {tt('design.loadTheirs', 'Load the latest and drop my changes')}
                  </button>
                </div>
              )}
              <p className={own.previewNote}>
                {borrowed
                  ? tt('design.previewNoteSample', 'This preview shows every change as you make it. Saving keeps it for the stream.')
                  : forEvent
                  ? tt('design.previewNoteEvent', 'This preview shows every change as you make it, with the event\'s real data. Saving keeps it for the stream.')
                  : tt('design.previewNote', 'This preview shows every change as you make it, with the tournament\'s real data. Saving keeps it for the stream.')}
              </p>
              {show.failed && (
                <p className={styles.problem} role="alert">
                  {refusalText(tt, show.failed, 'look.kitFailed', 'The kit colours and your files could not be read.')}
                </p>
              )}
            </div>
          </div>

          <div className={own.controls} ref={controls}>
            <div className={styles.chips} role="group" aria-label={tt('design.whichJob', 'What to do')}>
              {[['connect', tt('design.tabConnect', 'Connect')], ['look', tt('design.tabLook', 'Look')]].map(([id, label]) => (
                <button key={id} type="button" className={tab === id ? styles.chipOn : styles.chip}
                        aria-pressed={tab === id} onClick={() => { setTab(id); setChoosing(null); }}>
                  {label}
                </button>
              ))}
            </div>
            {loadProblem && (
              <>
                <p className={styles.problem} role="alert">{loadProblem}</p>
                <div className={styles.chips}>
                  <button type="button" className={styles.chip} onClick={() => load()}>
                    {tt('design.tryAgain', 'Try again')}
                  </button>
                </div>
              </>
            )}
            {!loaded && !loadProblem && <p className={styles.sub}>{tt('ui.loading', 'Loading...')}</p>}
            {loaded && tab === 'connect' && (
              <ConnectPanel
                elements={elements} listed={pageElements !== null || noAnswer} wiring={wiring} loaded={loaded}
                values={values} offered={offered} missing={missing} matchedFor={matchedFor} connected={connected}
                selected={selected} choosing={choosing} busy={busy} labelOf={labelOf} unwired={unwired}
                onUseAll={useAll} onConnect={connect} onUndo={disconnect} onOpen={setChoosing}
                onToggle={(e) => {
                  const next = selected === e.selector ? null : e.selector;
                  setSelected(next);
                  setChoosing(next);
                }}
                onChoose={(e, field) => { setSelected(e.selector); choose(e, field); }}
                onChooseRow={chooseRow} onChange={change}
                onRemove={(selector) => setWiring(({ [selector]: gone, ...rest }) => rest)}
              />
            )}
            {loaded && tab === 'look' && (
              <LookPanel
                pieces={pieces} selected={selected} fresh={fresh} pieceName={pieceName}
                onSelect={(x) => { setSelected(x); setFresh(''); }} onAdd={add}
                pagePalette={pagePalette || loaded.palette}
                piecePalette={piecePalette?.selector === selected ? piecePalette.palette : null}
                looks={looks} wiring={wiring}
                show={{ kit: show.kit, builtin: show.builtin, assets: show.assets, logos: show.logos, looks }}
                edit={edit} upload={show.upload} isMarked={isMarked} unwired={unwired} fields={fields} values={values} ownWords={loaded.ownWords}
                onRemoveAdded={takeOff}
                onReset={() => { edit(now => ({ ...now, ...resetLook(now.looks, now.wiring) })); setSelected(null); }}
              />
            )}
            {loaded && tab === 'look' && isUntouched(looks) && (
              <p className={styles.sub}>{tt('look.untouched', 'This design is as it was made.')}</p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
