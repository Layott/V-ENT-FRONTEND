'use client';

// The other groups of More options: match rules, match day, points and ties,
// dates and place; and how an undecided stage is to be decided.

import { LuArrowDown, LuArrowUp, LuPlus, LuX } from 'react-icons/lu';
import DateField from '@/components/date-field/DateField';
import { formatLabel } from '@/lib/formatLabel';
import { decideSentence } from '@/lib/formatDecision';
import { useT } from '@/i18n/LanguageProvider';
import { ChipField, Chips } from './parts';
import { presetButton, roomText } from './words';
import { KNOCKOUT, TABLE } from './model';
import styles from '../stages-panel.module.css';

const CHECK_IN = [0, 5, 10, 15, 30];
// The tie-breaks that read opponents' win percentages, which have a floor.
const OWP_KEYS = ['opponents_win_pct', 'opp_opp_win_pct'];

export function RuleFields({ row, index, uses, edit }) {
  const tt = useT();
  const s = row.settings || {};
  const table = TABLE.has(row.format);
  const locked = edit.busy || Boolean(row.drawn);
  const set = key => v => edit.setSetting(index, key, v);
  return (
    <>
      {edit.preset && !row.drawn && (
        <button type="button" className={styles.ghost} disabled={edit.busy} onClick={() => edit.applyPreset(index)}>
          {presetButton(tt, edit.preset.key)}
        </button>
      )}
      <div className={styles.fields}>
        {uses.has('final_length') && KNOCKOUT.has(row.format) && (
          <ChipField title={tt('stages.finalBestOf', 'The final')} disabled={locked} value={Number(s.final_best_of || 0)}
                     options={[[0, tt('stages.same', 'Same')], [3, tt('stages.bo3', 'Best of 3')],
                       [5, tt('stages.bo5', 'Best of 5')], [7, tt('stages.bo7', 'Best of 7')]]}
                     onChange={set('final_best_of')} />
        )}
        {uses.has('legs') && KNOCKOUT.has(row.format) && (
          <ChipField title={tt('stages.knockoutLegs', 'A tie is')} disabled={locked} value={Number(s.knockout_legs || 1)}
                     options={[[1, tt('stages.oneMatch', 'One match')], [2, tt('stages.twoLegsAgg', 'Two legs, total goals')]]}
                     onChange={set('knockout_legs')} />
        )}
        {!table && (
          <ChipField title={tt('stages.ifLevel', 'When it ends level')} disabled={locked} value={s.draws || 'penalties'}
                     options={[['penalties', tt('stages.drawPens', 'Penalties')],
                       ['winner_named', tt('stages.drawNamed', 'The organiser names the winner')]]}
                     onChange={set('draws')} />
        )}
        {table && <p className={styles.note}>{tt('stages.drawsCountNote', 'A level match is a draw here and both sides get the draw points.')}</p>}
        {row.format === 'swiss' && (
          <ChipField title={tt('stages.decisive', 'A match that can send a side through or out')} disabled={locked}
                     value={Number(s.decisive_best_of || 0)}
                     options={[[0, tt('stages.decisiveSame', 'Like any other')],
                       ...[3, 5].map(n => [n, tt('stages.bestOfN', 'best of {n}').replace('{n}', n)])]}
                     onChange={set('decisive_best_of')} />
        )}
      </div>
    </>
  );
}

export function DayFields({ row, index, edit }) {
  const tt = useT();
  const s = row.settings || {};
  const locked = edit.busy || Boolean(row.drawn);
  const set = key => v => edit.setSetting(index, key, v);
  return (
    <>
      <div className={styles.fields}>
        <ChipField title={tt('stages.checkIn', 'Check in before each match')} disabled={locked}
                   value={Number(s.check_in_minutes || 0)}
                   options={CHECK_IN.map(n => [n, n ? tt('stages.minutesN', '{n} min').replace('{n}', n) : tt('stages.off', 'Off')])}
                   onChange={set('check_in_minutes')} />
        <ChipField title={tt('stages.roomHost', 'Who makes the room in the game')} disabled={locked} value={s.room_host || 'p1'}
                   options={[['p1', tt('stages.hostFirst', 'The side listed first')],
                     ['p2', tt('stages.hostSecond', 'The side listed second')], ['organiser', tt('stages.hostOrganiser', 'The organiser')]]}
                   onChange={set('room_host')} />
      </div>
      <label className={styles.field}>
        <span className={styles.fieldLabel}>{tt('stages.roomSettings', 'What to set up in the game (players see this on every match)')}</span>
        <input className={styles.text} maxLength={400} disabled={locked} value={roomText(tt, s.room_settings)}
               placeholder={tt('stages.roomSettingsPlaceholder', 'For example: 6 minute halves, extra time and penalties on')}
               onChange={e => edit.setSetting(index, 'room_settings', e.target.value)} />
      </label>
    </>
  );
}

/** How a table ranks: points, then tie-breakers in order. Open after the draw
 *  too: the server lets the scoring change. */
export function PointsFields({ row, index, edit }) {
  const tt = useT();
  const r = row.rules || {};
  const busy = edit.busy;
  const offered = (edit.catalogue.find(f => f.key === row.format) || {}).scoring_tiebreakers || [];
  const chosen = Array.isArray(r.tiebreakers) ? r.tiebreakers : [];
  const name = key => tt(`tiebreak.${key}`, (offered.find(o => o.key === key) || {}).label || key.replace(/_/g, ' '));
  const winStandard = r.points_win !== '' && r.points_win !== undefined ? String(r.points_win) : '3';
  const points = [
    ['points_win', tt('stages.pointsWin', 'A win'), '3'],
    ['points_draw', tt('stages.pointsDraw', 'A draw'), '1'],
    ['points_loss', tt('stages.pointsLoss', 'A loss'), '0'],
    ...(row.format === 'swiss' ? [['points_bye', tt('stages.pointsBye', 'A bye'), winStandard]] : []),
  ];
  return (
    <div>
      <p className={styles.note}>
        {tt('stages.scoringHint', 'How this stage ranks its table. Leave a number empty to use the tournament’s own, or 3, 1 and 0.')}
      </p>
      <div className={styles.fields}>
        {points.map(([key, label, standard]) => (
          <label key={key} className={styles.field}>
            <span className={styles.fieldLabel}>{label}</span>
            <input className={styles.number} type="number" min="0" max="100" inputMode="numeric"
                   value={r[key] ?? ''} placeholder={standard} disabled={busy}
                   onChange={e => edit.setRule(index, key, e.target.value)} />
          </label>
        ))}
      </div>
      {row.format === 'swiss' && (
        <ChipField title={tt('stages.buchholzForm', 'The strength of the opponents counts their')} disabled={busy}
                   value={r.buchholz || 'wins'}
                   options={[['wins', tt('stages.buchholzWins', 'Wins')], ['points', tt('stages.buchholzPoints', 'Points')],
                     ['wins_minus_losses', tt('stages.buchholzWL', 'Wins minus losses')]]}
                   onChange={v => edit.setRule(index, 'buchholz', v)} />
      )}
      <p className={styles.subhead}>{tt('stages.tiebreakers', 'When level on points, then')}</p>
      {chosen.length ? (
        <ol className={styles.tieList}>
          {chosen.map((key, at) => (
            <li key={key} className={styles.tieRow}>
              <span className={styles.tieName}>{`${at + 1}. ${name(key)}`}</span>
              <button type="button" className={styles.iconBtn} disabled={busy || at === 0}
                      aria-label={tt('rules.moveUp', 'Move up')} onClick={() => edit.moveTie(index, at, -1)}>
                <LuArrowUp aria-hidden="true" />
              </button>
              <button type="button" className={styles.iconBtn} disabled={busy || at === chosen.length - 1}
                      aria-label={tt('rules.moveDown', 'Move down')} onClick={() => edit.moveTie(index, at, 1)}>
                <LuArrowDown aria-hidden="true" />
              </button>
              <button type="button" className={styles.iconBtn} disabled={busy}
                      aria-label={tt('stages.tiebreakRemove', 'Remove {name}').replace('{name}', name(key))}
                      onClick={() => edit.removeTie(index, at)}>
                <LuX aria-hidden="true" />
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <p className={styles.note}>
          {tt('stages.tiebreakStandard', 'The standard order is used until you add one: the tournament’s own, else the usual order for this format.')}
        </p>
      )}
      {offered.some(o => !chosen.includes(o.key)) && (
        <div className={styles.chips} role="group" aria-label={tt('stages.tiebreakAdd', 'Add a tie-breaker')}>
          {offered.filter(o => !chosen.includes(o.key)).map(o => (
            <button key={o.key} type="button" className={`${styles.chip} ${styles.chipAdd}`} disabled={busy}
                    onClick={() => edit.addTie(index, o.key)}>
              <LuPlus aria-hidden="true" /> {name(o.key)}
            </button>
          ))}
        </div>
      )}
      {chosen.some(k => OWP_KEYS.includes(k)) && (
        <label className={styles.field}>
          <span className={styles.fieldLabel}>{tt('stages.owpFloor', 'The lowest win percentage an opponent counts as')}</span>
          <input className={styles.number} type="number" min="0" max="50" inputMode="numeric" value={r.owp_floor ?? ''}
                 placeholder="25" disabled={busy} onChange={e => edit.setRule(index, 'owp_floor', e.target.value)} />
        </label>
      )}
      <p className={styles.note}>{tt('stages.tiebreakShared', 'Sides still level on all of them share a place, and share its prize.')}</p>
    </div>
  );
}

/** When and where. Blank is the tournament's own. */
export function DatesFields({ row, index, edit }) {
  const tt = useT();
  const { busy, setField } = edit;
  return (
    <>
      <p className={styles.note}>{tt('stages.blankIsOwn', 'Blank is the tournament’s own.')}</p>
      <div className={styles.fields}>
        <label className={styles.field}>
          <span className={styles.fieldLabel}>{tt('stages.startsAt', 'Starts')}</span>
          <DateField withTime value={row.starts_at} disabled={busy}
                     onChange={e => setField(index, 'starts_at', e.target.value)} />
        </label>
        <label className={styles.field}>
          <span className={styles.fieldLabel}>{tt('stages.endsAt', 'Ends')}</span>
          <DateField withTime value={row.ends_at} disabled={busy}
                     onChange={e => setField(index, 'ends_at', e.target.value)} />
        </label>
        <label className={styles.field}>
          <span className={styles.fieldLabel}>{tt('stages.placeType', 'Played')}</span>
          <select className={styles.select} value={row.place_type} disabled={busy}
                  onChange={e => setField(index, 'place_type', e.target.value)}>
            <option value="">{tt('stages.placeSame', 'Same as the tournament')}</option>
            <option value="online">{tt('stages.place.online', 'Online')}</option>
            <option value="physical">{tt('stages.place.physical', 'At a venue')}</option>
            <option value="hybrid">{tt('stages.place.hybrid', 'Online and at a venue')}</option>
          </select>
        </label>
      </div>
      {(row.place_type === 'physical' || row.place_type === 'hybrid') && (
        <label className={styles.field}>
          <span className={styles.fieldLabel}>{tt('stages.location', 'Where')}</span>
          <input className={styles.text} value={row.location} disabled={busy}
                 placeholder={tt('stages.locationPlaceholder', 'The address people turn up to')}
                 onChange={e => setField(index, 'location', e.target.value)} />
        </label>
      )}
      {(row.place_type === 'online' || row.place_type === 'hybrid') && (
        <label className={styles.field}>
          <span className={styles.fieldLabel}>{tt('stages.virtualLink', 'The link')}</span>
          <input className={styles.text} value={row.virtual_link} disabled={busy} placeholder="https://"
                 onChange={e => setField(index, 'virtual_link', e.target.value)} />
        </label>
      )}
    </>
  );
}

/** A stage whose format is chosen later (P4c): how it is decided. */
export function DecideFields({ row, index, edit }) {
  const tt = useT();
  const d = row.settings || {};
  const by = d.decide_by || 'vote';
  const options = d.options || [];
  const bands = d.bands || [];
  const { busy, setSetting, catalogue } = edit;
  const locked = busy || Boolean(row.drawn);
  const setBands = next => setSetting(index, 'bands', next);
  const nextFrom = bands.reduce((top, b) => Math.max(top, (b.max === null || b.max === '' || b.max === undefined
    ? Number(b.min) : Number(b.max)) + 1), 0);
  const ways = [['vote', tt('stages.decideVote', 'The entrants vote')],
    ['bands', tt('stages.decideBands', 'By the number who register')],
    ['organiser', tt('stages.decideOrganiser', 'I pick before the draw')]];
  return (
    <>
      <ChipField title={tt('stages.decideHow', 'How the format is decided')} disabled={locked} value={by} options={ways}
                 onChange={v => setSetting(index, 'decide_by', v)}
                 note={by === 'vote' && options.length < 2
                   ? tt('stages.decideOfferNeed', 'Offer two to five formats for the entrants to choose from.')
                   : decideSentence(tt, { ...d, decide_by: by })} />
      {by === 'vote' && (
        <div className={styles.field}>
          <span className={styles.fieldLabel}>{tt('stages.decideOffer', 'Formats to choose from (2 to 5)')}</span>
          <div className={styles.chips} role="group" aria-label={tt('stages.decideOffer', 'Formats to choose from (2 to 5)')}>
            {catalogue.filter(f => f.key !== 'custom_bracket').map(f => {
              const on = options.includes(f.key);
              return (
                <button key={f.key} type="button" disabled={locked || (!on && options.length >= 5)}
                        className={`${styles.chip} ${on ? styles.chipOn : ''}`} aria-pressed={on}
                        onClick={() => setSetting(index, 'options', on ? options.filter(k => k !== f.key) : [...options, f.key])}>
                  {formatLabel(tt, f.key, f.label)}
                </button>
              );
            })}
          </div>
        </div>
      )}
      {by === 'bands' && (
        <>
          <span className={styles.fieldLabel}>{tt('stages.bandsHead', 'Format by how many are confirmed')}</span>
          {bands.map((band, at) => (
            <div key={at} className={styles.bandRow}>
              <label className={styles.field}>
                <span className={styles.fieldLabel}>{tt('stages.bandFromLabel', 'From')}</span>
                <input className={styles.number} type="number" min="0" inputMode="numeric" value={band.min} disabled={locked}
                       onChange={e => setBands(bands.map((b, i) => (i === at ? { ...b, min: e.target.value } : b)))} />
              </label>
              <label className={styles.field}>
                <span className={styles.fieldLabel}>{tt('stages.bandToLabel', 'To')}</span>
                <input className={styles.number} type="number" min="0" inputMode="numeric" value={band.max ?? ''}
                       placeholder={tt('stages.bandNoTop', 'No limit')} disabled={locked}
                       onChange={e => setBands(bands.map((b, i) => (i === at ? { ...b, max: e.target.value } : b)))} />
              </label>
              <label className={styles.field}>
                <span className={styles.fieldLabel}>{tt('stages.bandFormat', 'Format')}</span>
                <select className={styles.select} value={band.format} disabled={locked}
                        onChange={e => setBands(bands.map((b, i) => (i === at ? { ...b, format: e.target.value } : b)))}>
                  {catalogue.filter(f => f.key !== 'custom_bracket').map(f => (
                    <option key={f.key} value={f.key}>{formatLabel(tt, f.key, f.label)}</option>
                  ))}
                </select>
              </label>
              <button type="button" className={styles.iconBtn} disabled={locked}
                      aria-label={tt('stages.bandRemove', 'Remove this band')}
                      onClick={() => setBands(bands.filter((_, i) => i !== at))}>
                <LuX aria-hidden="true" />
              </button>
            </div>
          ))}
          <button type="button" className={styles.ghost} disabled={locked}
                  onClick={() => setBands([...bands, { min: nextFrom, max: null, format: catalogue[0]?.key || 'round_robin' }])}>
            <LuPlus aria-hidden="true" /> {tt('stages.bandAdd', 'Add a band')}
          </button>
          <div className={styles.field}>
            <span className={styles.fieldLabel}>{tt('stages.applyWhen', 'When registration closes')}</span>
            <Chips value={d.apply || 'auto'} disabled={locked} label={tt('stages.applyWhen', 'When registration closes')}
                   options={[['auto', tt('stages.applyAuto', 'Apply it')], ['confirm', tt('stages.applyConfirm', 'Ask me first')]]}
                   onChange={v => setSetting(index, 'apply', v)} />
          </div>
        </>
      )}
    </>
  );
}
