'use client';

// The production kit of one tournament or event: its colours, fonts and logos,
// given to the whole kit or only to the overlays ticked, with a picture of each
// (inbox 727). One door for the kit: it saves through /kit/, with the version it
// read, so it never writes over somebody else.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import { moving, usedByNames } from '@/lib/overlayLooks';
import DesignedCanvas from '@/components/studio/DesignedCanvas';
import { DESIGNS } from '@/lib/overlays';
import useShowKit from './useShowKit';
import KitThumb from './KitThumb';
import { useUnsaved } from './leaveGuard';
import { refusalText } from './refusal';
import { Chip, ColourChoice, FontSelect, Group, Swatch } from './controls';
import {
  changedKitKeys, fontsForPage, kitForPage, kitStyle, nextKey, rebase, setKit, stable,
} from './lookModel';
import chips from '@/components/studio/on-air-picker.module.css';
import look from './look.module.css';
import styles from './kit-screen.module.css';

const GROUPS = { colours: ['colour', 4], fonts: ['font', 3] };

// `designs` are V-ENT's own graphics of the broadcast on air and `saveDesign`
// saves one; with no broadcast there is nothing of theirs to tick.
export default function KitScreen({ kind, ownerRef, token, overlays = [], labels, designs, saveDesign, onSaved, onGuard }) {
  const tt = useT();
  const show = useShowKit(kind, ownerRef, token);
  const { api, kit: saved, assets, builtin, logos, reload } = show;
  const [draft, setDraft] = useState(null);
  const [scope, setScope] = useState('all');
  const [ticked, setTicked] = useState([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState('');
  const [moved, setMoved] = useState(false);
  const [naming, setNaming] = useState({ colours: '', fonts: '' });
  const [removing, setRemoving] = useState(null); // an uploaded font asked about
  const fontInput = useRef(null);
  const logoInput = useRef(null);
  const uploadFor = useRef('');
  const readFrom = useRef(''); // the stored kit the draft started from
  const version = useRef(''); // and the version a save of the draft is made on
  const [given, setGiven] = useState({ draft: '', to: [] }); // the draft the ticked overlays were given, and which
  const [resetting, setResetting] = useState(false); // asked: back to the defaults?
  const draftNow = useRef(null);
  draftNow.current = draft;

  // A fresh read replaces the draft only when nothing was being changed. With
  // changes in hand, a kit somebody else changed keeps the old version, so the
  // save is refused rather than written over theirs.
  useEffect(() => {
    if (!saved) return;
    const stored = stable(saved);
    const held = draftNow.current ? stable(draftNow.current) : '';
    if (!held || held === readFrom.current || held === stored) {
      setDraft(saved);
      setMoved(false);
    } else if (stored !== readFrom.current) {
      setMoved(true);
      setProblem(tt('api.CHANGED_SINCE_YOU_OPENED', 'Somebody else changed this since you opened it. Your changes are still here and are not saved.'));
      return;
    }
    readFrom.current = stored;
    version.current = show.version;
  }, [saved, show.version, tt]);

  const dirty = !!draft && !!saved && stable(draft) !== stable(saved);
  const changed = useMemo(() => (draft && saved ? changedKitKeys(saved, draft) : []), [saved, draft]);
  const logosChanged = dirty && stable(draft.logos) !== stable(saved.logos);
  const known = useMemo(() => new Set([...(saved?.colours || []), ...(saved?.fonts || [])].map((e) => e.key)), [saved]);

  // The picture of each logo in the draft.
  const addresses = useMemo(() => Object.fromEntries(Object.entries(draft?.logos || {}).map(([key, value]) => [key,
    value === saved?.logos?.[key] ? logos?.[key] || ''
      : value === 'default' ? '/overlays/v-ent-logo-white.png'
        : assets?.find((a) => String(a.id) === value)?.url || ''])), [draft, saved, logos, assets]);
  const pageKit = useMemo(() => (draft ? kitForPage(draft, addresses) : null), [draft, addresses]);
  const savedPageKit = useMemo(() => (saved ? kitForPage(saved, logos) : null), [saved, logos]);
  const pageFonts = useMemo(() => fontsForPage(builtin, assets).slice(0, 40), [builtin, assets]);

  // What the change does to one overlay's own values.
  const toAll = useCallback((looks) => changed.reduce((out, key) => setKit(out, key, ''), looks), [changed]);
  const toTicked = useCallback((looks) => {
    const values = Object.fromEntries([...(draft?.colours || []), ...(draft?.fonts || [])].map((e) => [e.key, e.value]));
    return changed.filter((k) => known.has(k)).reduce((out, key) => setKit(out, key, values[key]), looks);
  }, [changed, draft, known]);
  const untouched = useCallback((looks) => looks, []);

  const names = { entries: [...(draft?.colours || []), ...(draft?.fonts || [])] };
  const say = (answer, key, fallback) => setProblem(refusalText(tt, answer, key, fallback, names));

  const setEntry = (group, key, patch) => {
    setNote('');
    setDraft((d) => ({ ...d, [group]: d[group].map((e) => (e.key === key ? { ...e, ...patch } : e)) }));
  };
  const addEntry = (group) => {
    const name = naming[group].trim();
    if (!name) return;
    setDraft((d) => ({ ...d, [group]: [...d[group], { key: nextKey(d[group], ...GROUPS[group]), name, value: '' }] }));
    setNaming((n) => ({ ...n, [group]: '' }));
  };
  const dropEntry = (group, key) => setDraft((d) => ({ ...d, [group]: d[group].filter((e) => e.key !== key) }));
  // The five every kit has carry no number, and cannot be removed.
  const added = (key) => /_\d+$/.test(key);

  const done = async (text) => {
    await reload();
    setNote(text);
    onSaved?.();
  };

  /** Save the whole kit as `next`; resolves true when it saved. */
  const saveKitAs = async (next) => {
    setBusy(true); setProblem(''); setNote(''); setMoved(false);
    // Overlays that had their own value for what changed follow the kit again.
    const differ = changedKitKeys(saved, next);
    const saidSo = await moving(async () => {
      const answer = await api.saveKit(next, version.current);
      if (!answer.ok) {
        say(answer, 'kit.couldNotSave', 'The kit did not save.');
        setMoved(answer.code === 'CHANGED_SINCE_YOU_OPENED');
        return false;
      }
      const still = [...answer.data.kit.colours, ...answer.data.kit.fonts].map((e) => e.key);
      const keys = differ.filter((k) => still.includes(k));
      readFrom.current = stable(next);
      setDraft(next);
      if (keys.length && overlays.length) {
        const applied = await api.applyKit(keys, 'all');
        if (!applied.ok) say(applied, 'kit.applyFailed', 'The kit is saved. The overlays with their own values kept them.');
      }
      return true;
    });
    if (saidSo) await done(tt('kit.savedAll', 'Saved. Every overlay that uses the kit has changed, on air too.'));
    setBusy(false);
    return saidSo;
  };

  // Every colour, font and logo back to the design's own; added ones keep their names.
  const defaults = () => {
    setResetting(false);
    const empty = (list) => list.map((e) => ({ ...e, value: '' }));
    saveKitAs({
      ...draft,
      colours: empty(draft.colours),
      fonts: empty(draft.fonts),
      logos: Object.fromEntries(Object.keys(draft.logos).map((k) => [k, ''])),
    });
  };

  // Mine on top of what is stored now, to look at and then save.
  const keepMine = async () => {
    setBusy(true); setProblem('');
    const now = await api.kit();
    if (now.ok) {
      const merged = rebase(JSON.parse(readFrom.current), draftNow.current, now.data.kit);
      readFrom.current = stable(now.data.kit);
      version.current = now.data.version;
      setDraft(merged);
      setMoved(false);
      await reload();
    } else say(now, 'look.kitFailed', 'The kit colours and your files could not be read.');
    setBusy(false);
  };

  // Only the ticked ones: the new values become their own, the kit stays.
  const giveTicked = async () => {
    setBusy(true); setProblem(''); setNote(''); setMoved(false);
    const failed = [];
    let count = 0;
    await moving(async () => {
      for (const design of Object.keys(DESIGNS).filter((d) => ticked.includes(d))) {
        const element = designs?.[design];
        const held = element?.payload?.design || {};
        const answer = await saveDesign(design, { ...held, looks: toTicked(held.looks || {}) }, element?.design_version);
        if (answer.ok) count += 1;
        else failed.push(`${labels?.[design] || design}: ${refusalText(tt, { code: answer.body?.code, body: answer.body }, 'kit.couldNotSave', 'The kit did not save.', names)}`);
      }
      for (const row of overlays.filter((r) => ticked.includes(r.id))) {
        const read = await api.looks(row.id);
        const answer = read.ok ? await api.saveLooks(row.id, toTicked(read.data.looks || {}), read.data.version) : read;
        if (answer.ok) count += 1;
        else failed.push(`${row.name}: ${refusalText(tt, answer, 'kit.couldNotSave', 'The kit did not save.', names)}`);
      }
    });
    if (failed.length) setProblem(failed.join(' '));
    if (count) {
      setNote(count === 1
        ? tt('kit.givenToOne', '1 overlay has these values as its own. The kit itself is unchanged.')
        : tt('kit.givenTo', '{count} overlays have these values as their own. The kit itself is unchanged.').replace('{count}', () => count));
    }
    // Given out: nothing is waiting to be saved any more.
    if (!failed.length) setGiven({ draft: stable(draft), to: ticked });
    setBusy(false);
    return !failed.length;
  };

  const uploadFonts = async (files) => {
    setBusy(true); setProblem(''); setNote('');
    const failed = [];
    let added_ = 0;
    for (const file of Array.from(files || [])) {
      const { failed: refused } = await show.upload(file);
      if (refused) failed.push(`${file.name}: ${refusalText(tt, refused, 'media.addFailed', 'That file was not added.')}`);
      else added_ += 1;
    }
    if (fontInput.current) fontInput.current.value = '';
    if (failed.length) setProblem(failed.join(' '));
    if (added_) {
      setNote(added_ === 1 ? tt('kit.fontUploaded', '1 font uploaded. Choose it above.')
        : tt('kit.fontsUploaded', '{count} fonts uploaded. Choose them above.').replace('{count}', added_));
    }
    setBusy(false);
  };

  const uploadLogo = async (file) => {
    if (logoInput.current) logoInput.current.value = '';
    if (!file) return;
    setBusy(true); setProblem('');
    const { asset, failed } = await show.upload(file);
    if (asset) setDraft((d) => ({ ...d, logos: { ...d.logos, [uploadFor.current]: String(asset.id) } }));
    else say(failed, 'media.addFailed', 'That file was not added.');
    setBusy(false);
  };

  const removeFile = async (asset) => {
    setBusy(true); setProblem('');
    const answer = await moving(() => api.deleteAsset(asset.id));
    setRemoving(null);
    if (!answer.ok) say(answer, 'media.removeFailed', 'That was not removed.');
    else await done(tt('media.removed', '{name} removed.').replace('{name}', asset.name));
    setBusy(false);
  };

  // Unsaved: changed here, and not yet given to the ticked ones.
  const waiting = dirty && !(given.draft === stable(draft) && ticked.every((id) => given.to.includes(id)));
  const guard = useUnsaved(waiting, {
    save: scope === 'all' ? () => saveKitAs(draft) : undefined,
    discard: () => setDraft(saved),
  });
  useEffect(() => { onGuard?.(guard); });

  if (show.loading) return <p className={chips.sub}>{tt('ui.loading', 'Loading...')}</p>;
  if (!draft || !saved) {
    return (
      <div className={look.panel}>
        <p className={chips.problem} role="alert">
          {refusalText(tt, show.failed, 'look.kitFailed', 'The kit colours and your files could not be read.')}
        </p>
        <div className={chips.chips}><Chip onClick={reload}>{tt('design.tryAgain', 'Try again')}</Chip></div>
      </div>
    );
  }

  const fontFiles = assets.filter((a) => a.kind === 'font');
  const all = scope === 'all';
  const lost = !all && (logosChanged || changed.some((k) => !known.has(k)));

  return (
    <div className={styles.screen}>
      <h3 className={chips.title}>{tt('kit.title', 'Production kit')}</h3>
      <p className={chips.sub}>{tt('kit.sub', 'The colours, fonts and logos of this show. Change one here and every overlay that uses it changes, or only the ones you tick.')}</p>

      <div className={styles.columns}>
        <div className={styles.panel}>
          <h4 className={look.heading}>{tt('kit.colours', 'Colours')}</h4>
          {draft.colours.map((c) => (
            <Group key={c.key} label={c.name}>
              {c.value && <span className={look.from}><Swatch colour={c.value} />{c.value}</span>}
              <ColourChoice label={c.name} value={c.value} looks={{}} ownLabel={tt('kit.designsOwn', "The design's own")}
                            onChange={(v) => setEntry('colours', c.key, { value: v })} />
              {added(c.key) && (
                <div className={chips.chips}><Chip onClick={() => dropEntry('colours', c.key)}>{tt('kit.removeEntry', 'Remove {name}').replace('{name}', c.name)}</Chip></div>
              )}
            </Group>
          ))}
          <div className={styles.addRow}>
            <input className={styles.input} value={naming.colours} maxLength={40}
                   aria-label={tt('kit.colourName', 'Name of the new colour')} placeholder={tt('kit.colourName', 'Name of the new colour')}
                   onChange={(e) => setNaming((n) => ({ ...n, colours: e.target.value }))} />
            <Chip disabled={!naming.colours.trim()} onClick={() => addEntry('colours')}>{tt('kit.addColour', 'Add a colour')}</Chip>
          </div>
        </div>

        <div className={styles.panel}>
          <h4 className={look.heading}>{tt('kit.fonts', 'Fonts')}</h4>
          {draft.fonts.map((f) => (
            <div key={f.key} className={look.entry}>
              <FontSelect label={f.name} value={f.value} builtin={builtin} assets={assets}
                          ownLabel={tt('kit.designsOwn', "The design's own")}
                          onChange={(v) => setEntry('fonts', f.key, { value: v })} />
              {added(f.key) && (
                <div className={chips.chips}><Chip onClick={() => dropEntry('fonts', f.key)}>{tt('kit.removeEntry', 'Remove {name}').replace('{name}', f.name)}</Chip></div>
              )}
            </div>
          ))}
          <div className={styles.addRow}>
            <input className={styles.input} value={naming.fonts} maxLength={40}
                   aria-label={tt('kit.fontName', 'Name of the new font place')} placeholder={tt('kit.fontName', 'Name of the new font place')}
                   onChange={(e) => setNaming((n) => ({ ...n, fonts: e.target.value }))} />
            <Chip disabled={!naming.fonts.trim()} onClick={() => addEntry('fonts')}>{tt('kit.addFont', 'Add a font place')}</Chip>
          </div>

          <input ref={fontInput} type="file" hidden multiple accept=".woff2,.woff,.ttf,.otf"
                 onChange={(e) => uploadFonts(e.target.files)} />
          <div className={chips.chips}>
            <Chip disabled={busy} onClick={() => fontInput.current?.click()}>{tt('kit.uploadFonts', 'Upload fonts')}</Chip>
          </div>
          {fontFiles.length === 0 && (
            <p className={chips.sub}>{tt('kit.noFontFiles', 'No font uploaded yet. Upload one to use a face that is not built in.')}</p>
          )}
          {fontFiles.map((a) => {
            const names = usedByNames(a.used_by, tt('kit.theKit', 'the kit'));
            return (
              <div key={a.id} className={look.inset}>
                <span className={look.from}>{a.name}</span>
                {removing === a.id ? (
                  <>
                    <p className={chips.sub} role="status">
                      {names.length
                        ? tt('kit.usedBy', 'Used by: {names}. Removing it takes it off them.').replace('{names}', names.join(', '))
                        : tt('kit.usedNowhere', 'Nothing uses it.')}
                    </p>
                    <div className={chips.chips}>
                      <Chip disabled={busy} onClick={() => removeFile(a)}>{tt('kit.removeYes', 'Remove this font')}</Chip>
                      <Chip onClick={() => setRemoving(null)}>{tt('overlay.keep', 'Keep it')}</Chip>
                    </div>
                  </>
                ) : (
                  <div className={chips.chips}>
                    <Chip onClick={() => setRemoving(a.id)}>{tt('media.remove', 'Remove')}</Chip>
                  </div>
                )}
              </div>
            );
          })}

          <h4 className={look.heading}>{tt('kit.logos', 'Logos')}</h4>
          <input ref={logoInput} type="file" hidden accept="image/png,image/jpeg,image/webp"
                 onChange={(e) => uploadLogo(e.target.files?.[0])} />
          {Object.keys(draft.logos).map((key) => {
            const label = key === 'logo' ? tt('kit.mainLogo', 'Main logo') : tt('kit.secondLogo', 'Second logo');
            return (
              <Group key={key} label={label}>
                {addresses[key] && <img className={look.logo} src={addresses[key]} alt={label} />}
                <select className={chips.select} aria-label={label} value={draft.logos[key]}
                        onChange={(e) => setDraft((d) => ({ ...d, logos: { ...d.logos, [key]: e.target.value } }))}>
                  <option value="">{tt('kit.designsOwn', "The design's own")}</option>
                  <option value="default">{tt('overlay.logoVent', 'V-ENT logo')}</option>
                  <option value="none">{tt('overlay.logoNone', 'No logo')}</option>
                  {assets.filter((a) => a.kind === 'image').map((a) => <option key={a.id} value={String(a.id)}>{a.name}</option>)}
                </select>
                <div className={chips.chips}>
                  <Chip disabled={busy} onClick={() => { uploadFor.current = key; logoInput.current?.click(); }}>
                    {tt('kit.uploadLogo', 'Upload a logo')}
                  </Chip>
                </div>
              </Group>
            );
          })}
        </div>
      </div>

      <div className={styles.panel}>
        <h4 className={look.heading}>{tt('kit.where', 'Where it goes')}</h4>
        <div className={chips.chips}>
          <Chip on={all} onClick={() => setScope('all')}>{tt('kit.whole', 'The whole kit')}</Chip>
          <Chip on={!all} onClick={() => setScope('some')}>{tt('kit.ticked', 'Only the ones I tick')}</Chip>
        </div>
        {overlays.length === 0 && <p className={chips.sub}>{tt('kit.noOverlays', 'No overlay of your own yet. The kit still dresses the designed graphics below.')}</p>}
        <div className={styles.thumbs}>
          {overlays.map((row) => {
            const on = ticked.includes(row.id);
            return (
              <figure key={row.id} className={styles.card}>
                <KitThumb row={row} api={api} fonts={pageFonts}
                          kit={all || on ? pageKit : savedPageKit} change={all ? toAll : on ? toTicked : untouched} />
                <figcaption>
                  {all ? <span className={styles.name}>{row.name}</span> : (
                    <Chip on={on} onClick={() => setTicked((t) => (on ? t.filter((id) => id !== row.id) : [...t, row.id]))}>
                      {row.name}
                    </Chip>
                  )}
                </figcaption>
              </figure>
            );
          })}
          {Object.keys(DESIGNS).filter((design) => all || (saveDesign && designs?.[design])).map((design) => {
            const on = ticked.includes(design);
            const held = designs?.[design]?.payload?.design;
            const shown = !all && on ? { ...held, looks: toTicked(held?.looks || {}) } : held;
            const values = kitStyle(all || on ? draft : saved);
            const label = labels?.[design] || design;
            return (
              <figure key={design} className={styles.card}>
                <div className={styles.thumb}>
                  <DesignedCanvas kind={design} design={shown} style={values} kit={values}
                                  assets={assets} still className={styles.canvas} title={label} />
                </div>
                <figcaption>
                  {all ? <span className={styles.name}>{label}</span> : (
                    <Chip on={on} onClick={() => setTicked((t) => (on ? t.filter((id) => id !== design) : [...t, design]))}>
                      {label}
                    </Chip>
                  )}
                </figcaption>
              </figure>
            );
          })}
        </div>
        {!all && !saveDesign && <p className={chips.sub}>{tt('kit.designedNeedLive', 'Start a broadcast to tick the V-ENT graphics. Until then they follow the whole kit.')}</p>}
        {lost && <p className={look.note} role="status">{tt('kit.wholeOnly', 'A logo and a newly added colour or font belong to the whole show. Choose The whole kit to save them.')}</p>}

        {problem && <p className={chips.problem} role="alert">{problem}</p>}
        {moved && (
          <div className={chips.chips}>
            <Chip on disabled={busy} onClick={keepMine}>{tt('design.loadKeep', 'Load the latest and keep my changes')}</Chip>
            <Chip disabled={busy} onClick={async () => { readFrom.current = stable(draft); setProblem(''); setMoved(false); await reload(); }}>
              {tt('design.loadTheirs', 'Load the latest and drop my changes')}
            </Chip>
          </div>
        )}
        {note && <p className={look.from} role="status">{note}</p>}
        <div className={chips.chips}>
          {all ? (
            <Chip on disabled={busy || !dirty} onClick={() => saveKitAs(draft)}>
              {busy ? tt('design.saving', 'Saving...') : tt('kit.save', 'Save the kit')}
            </Chip>
          ) : (
            <Chip on disabled={busy || !ticked.length || !changed.some((k) => known.has(k))} onClick={giveTicked}>
              {busy ? tt('design.saving', 'Saving...') : tt('kit.useOn', 'Use on {count} ticked').replace('{count}', ticked.length)}
            </Chip>
          )}
          {dirty && <Chip disabled={busy} onClick={() => { setDraft(saved); setNote(''); setProblem(''); }}>{tt('kit.undo', 'Drop my changes')}</Chip>}
          {!resetting && (
            <Chip disabled={busy} onClick={() => setResetting(true)}>{tt('kit.defaults', 'Back to the V-ENT defaults')}</Chip>
          )}
        </div>
        {resetting && (
          <div className={look.inset} role="alertdialog" aria-label={tt('kit.defaultsAsk', 'Go back to the V-ENT defaults? Every colour, font and logo of the kit is emptied and saved, on air too.')}>
            <p className={chips.sub}>{tt('kit.defaultsAsk', 'Go back to the V-ENT defaults? Every colour, font and logo of the kit is emptied and saved, on air too.')}</p>
            <div className={chips.chips}>
              <Chip disabled={busy} onClick={defaults}>{tt('kit.defaultsYes', 'Yes, go back')}</Chip>
              <Chip onClick={() => setResetting(false)}>{tt('look.backNo', 'Keep my changes')}</Chip>
            </div>
          </div>
        )}
        {all && dirty && overlays.length > 0 && (
          <p className={chips.sub}>{tt('kit.ownFollow', 'Overlays that had their own value for something you changed here follow the kit again.')}</p>
        )}
      </div>
    </div>
  );
}
