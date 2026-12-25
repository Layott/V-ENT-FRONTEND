'use client';

// One stage of the plan being edited: a row until opened, then four things,
// then More options, closed.

import { LuArrowDown, LuArrowUp, LuChevronDown, LuChevronUp, LuX } from 'react-icons/lu';
import { useEffect, useState } from 'react';
import { formatLabel } from '@/lib/formatLabel';
import { titleOf } from '@/lib/formatDecision';
import { useT } from '@/i18n/LanguageProvider';
import FormatFields from './FormatFields';
import { DatesFields, DayFields, DecideFields, PointsFields, RuleFields } from './OtherFields';
import { Chips } from './parts';
import { groupsWords, linkWords, optionGroups, rowLine } from './words';
import { GROUPABLE, KNOCKOUT, TABLE, UNDECIDED } from './model';
import { decidingStage } from './shapes';
import { mayTrade, formatChoices, groupChoices, groupCount, hasGroups, isPlainLine, throughChoices, usesOf } from './options';
import styles from '../stages-panel.module.css';

const BEST_OF = [1, 2, 3, 5, 7];
const GROUPS = { format: FormatFields, rules: RuleFields, day: DayFields, points: PointsFields, dates: DatesFields };

/** How many go through, and where. The fourth thing. */
const Through = ({ row, index, field, edit, onLinks }) => {
  const tt = useT();
  const { draft, draftLines, busy, setThrough } = edit;
  const out = draftLines.filter(l => l.source === row.key);
  const next = draft[index + 1];
  const plain = out.length === 0 || (out.length === 1 && !out[0].fired
    && isPlainLine(out[0], index, draft.findIndex(r => r.key === out[0].target)));
  const fixed = text => (
    <div className={styles.field}>
      <span className={styles.fieldLabel}>{tt('stages.advances', 'How many go through')}</span>
      <p className={styles.fixed}>{text}</p>
    </div>
  );
  if (!plain) {
    return (
      <div className={`${styles.field} ${styles.fieldWide}`}>
        <span className={styles.fieldLabel}>{tt('stages.lines.title', 'Where they go')}</span>
        {out.map(l => {
          const target = draft.find(r => r.key === l.target);
          return <p key={l.k} className={styles.fixed}>{linkWords(tt, l, row, target ? titleOf(tt, target) : '')}</p>;
        })}
        {out.some(l => !l.fired) && (
          <button type="button" className={styles.quiet} disabled={busy} onClick={onLinks}>
            {tt('stages.changeLinks', 'Change where they go')}
          </button>
        )}
      </div>
    );
  }
  if (!next) {
    return fixed(draft.length === 1 || decidingStage(draft, draftLines, r => r.key) === row.key
      ? tt('stages.nobodyWins', 'Nobody: its winner wins the tournament')
      : tt('stages.nobodyOn', 'Nobody: this is the last stage they play'));
  }
  const value = out.length ? Number(out[0].place_to) || 0 : 0;
  const choices = throughChoices(row, field, value);
  const groups = hasGroups(row) ? groupCount(row, field) : null;
  const label = n => {
    if (row.format === 'battle_royale' && row.settings?.advance_by === 'lobby') {
      return tt('stages.topLobby', 'Top {n} of each lobby').replace('{n}', n);
    }
    if (hasGroups(row)) {
      return groups ? tt('stages.topEachTotal', 'Top {n} of each group ({total})').replace('{n}', n).replace('{total}', n * groups)
        : tt('stages.topEach', 'Top {n} of each group').replace('{n}', n);
    }
    return tt('stages.topN', 'Top {n}').replace('{n}', n);
  };
  return (
    <label className={styles.field}>
      <span className={styles.fieldLabel}>
        {tt('stages.goThroughTo', 'Go through to {stage}').replace('{stage}', () => titleOf(tt, next))}
      </span>
      <select className={styles.select} value={value} disabled={busy || row.closed || row.format === 'gsl' && value === 2}
              onChange={e => setThrough(index, Number(e.target.value))}>
        {row.format !== 'gsl' && <option value={0}>{tt('stages.nobodyGoes', 'Nobody goes on')}</option>}
        {choices.map(n => <option key={n} value={n}>{label(n)}</option>)}
        {row.format === 'gsl' && value !== 2 && <option value={value} disabled>{tt('stages.nobodyGoes', 'Nobody goes on')}</option>}
      </select>
    </label>
  );
};

/** Why a drawn stage is partly locked, naming only the presses its row on the
 *  plan offers (`offered` is press.js's answer for the saved stage). */
const DrawnNote = ({ row, offered }) => {
  const tt = useT();
  const has = kind => Boolean(offered?.more.some(a => a.kind === kind));
  const held = offered?.held
    ? tt('stages.heldByNext', '{stage} is already drawn from this one. Undo that draw first to change this stage.')
      .replace('{stage}', () => titleOf(tt, offered.held))
    : '';
  let text;
  if (row.closed) {
    text = has('reopen')
      ? tt('stages.drawnClosedNote', 'Drawn and closed: its format, groups, match rules and who went through stay as played. Its name, time and place still change. To change the rest, open it again from the plan.')
      : tt('stages.drawnClosedKept', 'Drawn and closed: its format, groups, match rules and who went through stay as played. Its name, time and place still change.');
  } else if (has('format') && has('undo')) {
    text = tt('stages.drawnRunningNote', 'Drawn: its format, groups and match rules stay as played. Its name, time, place and how many go through still change. To change the rest, use Change the format or Undo the draw on the plan.');
  } else {
    text = tt('stages.drawnKept', 'Drawn: its format, groups and match rules stay as played. Its name, time, place and how many go through still change.');
    if (has('format')) text += ` ${tt('stages.drawnUseFormat', 'To change the rest, use Change the format on the plan.')}`;
  }
  return <p className={styles.note}>{held ? `${text} ${held}` : text}</p>;
};

export default function EditorRow({ row, index, open, onToggle, info, edit, problem }) {
  const tt = useT();
  const [more, setMore] = useState(false);
  const [fold, setFold] = useState('');
  const { draft, draftLines, catalogue, busy, setField, br } = edit;
  const { field, matches, teams } = info;
  const s = row.settings || {};
  const last = index === draft.length - 1;
  const locked = Boolean(row.drawn);
  // A custom bracket with nothing written is not finished: its box opens itself.
  const unwritten = row.format === 'custom_bracket' && !s.preset && !String(s.schema_text || '').trim();
  useEffect(() => {
    if (open && unwritten) { setMore(true); setFold('format'); }
  }, [open, row.format]); // eslint-disable-line react-hooks/exhaustive-deps
  const out = draftLines.filter(l => l.source === row.key);
  const fed = draftLines.some(l => l.target === row.key);
  const uses = usesOf(catalogue, row, { fed, field });
  const sources = draftLines.filter(l => l.target === row.key).map(l => draft.find(r => r.key === l.source)).filter(Boolean);
  const offered = (catalogue.find(f => f.key === row.format) || {}).scoring_tiebreakers || [];
  const groups = optionGroups(tt, row, { br, offered, lines: out.length, direct: index ? row.direct_entrants.length : 0 });
  const changed = groups.filter(g => g.changed).length;
  const move = draft.length > 1;
  const pinned = step => !mayTrade(draft, edit.draftLines, index, index + step);
  const groupOptions = GROUPABLE.has(row.format) ? groupChoices(row, field) : [];

  return (
    <li className={styles.stage} data-stage-index={index}>
      <div className={styles.stageRow}>
        <span className={styles.order}>{index + 1}</span>
        <div className={styles.stageText}>
          <span className={styles.stageName}>{titleOf(tt, row)}</span>
          <span className={styles.stageLine}>
            {row.format === UNDECIDED ? tt('stages.decideLater', 'Decide later')
              : rowLine(tt, row, { field, matches, teams, decides: decidingStage(draft, edit.draftLines, r => r.key) === row.key })}
          </span>
          {problem && <span className={styles.problem}>{problem}</span>}
        </div>
        <div className={styles.acts}>
          <button type="button" className={styles.quiet} aria-expanded={open} onClick={onToggle}>
            {open ? tt('stages.done', 'Done') : tt('stages.change', 'Change')}
          </button>
        </div>
      </div>

      {open && (
        <div className={styles.openBody}>
          {locked && <DrawnNote row={row} offered={info.offered} />}
          <div className={styles.four}>
            <label className={styles.field}>
              <span className={styles.fieldLabel}>{tt('stages.format', 'Played as')}</span>
              <select className={styles.select} value={row.format} disabled={busy || locked}
                      onChange={e => setField(index, 'format', e.target.value)}>
                <option value={UNDECIDED}>{tt('stages.decideLater', 'Decide later')}</option>
                {formatChoices(catalogue, row, sources).map(f => (
                  <option key={f.key} value={f.key}>{formatLabel(tt, f.key, f.label)}</option>
                ))}
              </select>
            </label>

            {groupOptions.length > 0 && (
              <label className={styles.field}>
                <span className={styles.fieldLabel}>{tt('stages.groups', 'Groups')}</span>
                <select className={styles.select} value={Number(row.groups) || 0} disabled={busy || locked}
                        onChange={e => setField(index, 'groups', Number(e.target.value))}>
                  {groupOptions.map(g => (
                    <option key={g} value={g}>
                      {g ? groupsWords(tt, g, field)
                        : row.format === 'bracket_groups'
                          ? tt('stages.groupsBySize', 'Groups of {n}').replace('{n}', s.group_size || 4)
                          : tt('stages.oneGroup', 'One group')}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {row.format === 'gsl' && (
              <div className={styles.field}>
                <span className={styles.fieldLabel}>{tt('stages.groups', 'Groups')}</span>
                <p className={styles.fixed}>
                  {field ? groupsWords(tt, Math.max(Math.floor(field / 4), 1), field)
                    : tt('stages.groupsFour', 'Groups of four')}
                </p>
              </div>
            )}

            {uses.has('best_of') && !(KNOCKOUT.has(row.format) && Number(s.knockout_legs) > 1) && (
              <div className={styles.field}>
                <span className={styles.fieldLabel}>{tt('stages.bestOf', 'Best of')}</span>
                <Chips value={Number(s.best_of || 1)} disabled={busy || locked} label={tt('stages.bestOf', 'Best of')}
                       options={BEST_OF.filter(n => TABLE.has(row.format) || n !== 2).map(n => [n, String(n)])}
                       onChange={v => edit.setSetting(index, 'best_of', v)} />
              </div>
            )}

            <Through row={row} index={index} field={field} edit={edit}
                     onLinks={() => { setMore(true); setFold('format'); }} />
          </div>

          {row.format === UNDECIDED && <DecideFields row={row} index={index} edit={edit} />}

          <button type="button" className={styles.moreBtn} aria-expanded={more} onClick={() => setMore(!more)}>
            <span>{tt('stages.moreOptions', 'More options')}</span>
            <span className={styles.moreSide}>
              {more ? tt('stages.close', 'Close')
                : changed ? tt('stages.changedN', '{n} changed').replace('{n}', changed)
                  : tt('stages.allUsual', 'All as usual')}
              {more ? <LuChevronUp aria-hidden="true" /> : <LuChevronDown aria-hidden="true" />}
            </span>
          </button>

          {more && (
            <div className={styles.folds}>
              {groups.map(group => {
                const Body = GROUPS[group.key];
                const shown = fold === group.key;
                return (
                  <div key={group.key} className={styles.fold}>
                    <button type="button" className={styles.foldHead} aria-expanded={shown}
                            onClick={() => setFold(shown ? '' : group.key)}>
                      <b>{group.title}</b>
                      <small>{group.now}</small>
                      <span>{shown ? tt('stages.close', 'Close') : tt('stages.change', 'Change')}</span>
                    </button>
                    {shown && <div className={styles.foldBody}><Body row={row} index={index} uses={uses} edit={edit} /></div>}
                  </div>
                );
              })}
              <div className={styles.rowActions}>
                {move && (
                  <>
                    <button type="button" className={styles.iconBtn} disabled={busy || pinned(-1)}
                            aria-label={tt('rules.moveUp', 'Move up')} onClick={() => edit.move(index, -1)}>
                      <LuArrowUp aria-hidden="true" />
                    </button>
                    <button type="button" className={styles.iconBtn} disabled={busy || pinned(1)}
                            aria-label={tt('rules.moveDown', 'Move down')} onClick={() => edit.move(index, 1)}>
                      <LuArrowDown aria-hidden="true" />
                    </button>
                    {!locked && (
                      <button type="button" className={styles.quiet} disabled={busy} onClick={() => edit.removeRow(index)}>
                        <LuX aria-hidden="true" /> {tt('stages.removeStage', 'Remove this stage')}
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </li>
  );
}
