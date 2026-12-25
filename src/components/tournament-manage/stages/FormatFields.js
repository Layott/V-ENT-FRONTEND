'use client';

// The "Format" group of a stage's More options: its name, the format's own
// switches, who is seeded straight in and where its people go.

import { useState } from 'react';
import { LuPlus, LuX } from 'react-icons/lu';
import WatchFormat from '@/components/format-explainer/WatchFormat';
import { formatLabel, stageName } from '@/lib/formatLabel';
import { titleOf } from '@/lib/formatDecision';
import { useT } from '@/i18n/LanguageProvider';
import BRSettingsFields from '../br/BRSettingsFields';
import { ChipField, Chips, NumberBox } from './parts';
import { SWISS_PAIRINGS, linkWords } from './words';
import { BERGER, TABLE, UNDECIDED } from './model';
import { linkTargets } from './options';
import styles from '../stages-panel.module.css';

// Stop when this many are left (P3 W1). 0 plays to one winner; in a double
// elimination 2 is the same as no grand final.
const THRESHOLDS = [0, 2, 4, 8, 16];
// How many go through each bracket group: 1 is the group's winner.
const GROUP_THROUGH = [1, 2, 4, 8];

const Switches = ({ row, index, uses, edit }) => {
  const tt = useT();
  const s = row.settings || {};
  const { busy, setSetting, patchSettings } = edit;
  const locked = busy || Boolean(row.drawn);
  const yesNo = [[false, tt('stages.no', 'No')], [true, tt('stages.yes', 'Yes')]];
  const set = key => value => setSetting(index, key, value);
  const chips = { disabled: locked };
  const number = (key, label, max) => (
    <label className={styles.field}>
      <span className={styles.fieldLabel}>{label}</span>
      <NumberBox value={s[key] ?? 0} max={max} disabled={locked} onChange={v => setSetting(index, key, v)} />
    </label>
  );
  const one = row.format;
  return (
    <div className={styles.fields}>
      {['single_elimination', 'double_elimination'].includes(one) && (
        <ChipField {...chips} title={tt('stages.threshold', 'Stop when this many are left')}
                   value={Number(s.threshold || 0)}
                   options={THRESHOLDS.map(n => [n, n ? String(n) : tt('stages.thresholdNone', 'Play to one winner')])}
                   onChange={v => patchSettings(index, { threshold: v,
                     ...(v && one === 'single_elimination' ? { third_place: false, every_place: false } : {}) })}
                   note={Number(s.threshold) > 1 ? (one === 'double_elimination'
                     ? tt('stages.thresholdNoteDouble', 'Half go through from the winners bracket and half from the losers bracket, the winners bracket first. There is no grand final.')
                     : tt('stages.thresholdNote', 'The rounds between them are not played. They all go through, the best seeds first.')) : null} />
      )}
      {one === 'single_elimination' && !s.every_place && (
        <ChipField {...chips} title={tt('stages.reseed', 'Pair again by seed each round')} value={Boolean(s.reseed)}
                   options={yesNo} onChange={set('reseed')}
                   note={s.reseed ? tt('stages.reseedNote', 'After each round the best seed still in plays the lowest seed still in, instead of following the lines of the bracket.') : null} />
      )}
      {uses.has('third_place') && (
        <ChipField {...chips} title={tt('stages.thirdPlace', 'Third-place match')} value={Boolean(s.third_place)}
                   options={yesNo} onChange={set('third_place')} />
      )}
      {uses.has('every_place') && (
        <ChipField {...chips} title={tt('stages.everyPlace', 'Play for every place')} value={Boolean(s.every_place)}
                   options={yesNo}
                   onChange={v => patchSettings(index, { every_place: v, ...(v ? { third_place: false, reseed: false } : {}) })} />
      )}
      {one === 'winner_stays_on' && <>
        {number('streak_target', tt('stages.streakTarget', 'Wins in a row that end it (0 for one challenge each)'), 20)}
        {Number(s.streak_target) > 0 && number('max_matches', tt('stages.maxMatches', 'Most matches before it stops (0 works it out)'), 200)}
      </>}
      {one === 'stepladder' && (
        <p className={styles.note}>{tt('stages.stepladderNote', 'The lowest seeds play first and each winner climbs to meet the next seed up; the top seed waits in the final. Seed it from the stage before.')}</p>
      )}
      {one === 'page_playoff' && (
        <p className={styles.note}>{tt('stages.pageNote', 'Exactly four: first against second for the final, third against fourth to stay alive, then the second chance.')}</p>
      )}
      {one === 'double_elimination' && !(Number(s.threshold) > 1) && (
        <ChipField {...chips} title={tt('stages.grandFinal', 'Grand final')} value={s.grand_final || 'reset'}
                   options={[['reset', tt('stages.gfReset', 'With a reset')], ['single', tt('stages.gfSingle', 'One match')],
                     ['none', tt('stages.gfNone', 'None: both bracket winners go through')]]}
                   onChange={set('grand_final')} />
      )}
      {uses.has('legs') && BERGER.has(one) && (
        <ChipField {...chips} title={tt('stages.legs', 'Everybody plays everybody')}
                   value={Number(s.legs || (one === 'league' ? 2 : 1))}
                   options={[[1, tt('stages.once', 'Once')], [2, tt('stages.twiceHomeAway', 'Twice, home and away')]]}
                   onChange={set('legs')} />
      )}
      {one === 'aggregate_2v2' && <>
        <ChipField {...chips} title={tt('stages.tieRule', 'Decide each tie by')} value={s.tie_rule || 'goals'}
                   options={[['goals', tt('stages.tieRuleGoals', 'Total goals')], ['sub_wins', tt('stages.tieRuleSubWins', 'Games won')],
                     ['crew', tt('stages.tieRuleCrew', 'Crew battle')]]}
                   onChange={set('tie_rule')}>
          <WatchFormat formats="team_ties" />
        </ChipField>
        {(s.tie_rule || 'goals') !== 'crew' && (
          <ChipField {...chips} title={tt('stages.teamGame', 'A team game after the seats')} value={Boolean(s.team_game)}
                     options={[[false, tt('stages.teamGameNo', 'No')], [true, tt('stages.teamGameYes', 'Yes')]]}
                     onChange={set('team_game')} />
        )}
      </>}
      {one === 'league_phase' && <>
        <ChipField {...chips} title={tt('stages.pots', 'Pots')} value={Number(s.pots || 4)}
                   options={[2, 3, 4, 5, 6, 8].map(n => [n, String(n)])} onChange={set('pots')} />
        <ChipField {...chips} title={tt('stages.perPot', 'Opponents from each pot')} value={Number(s.per_pot || 2)}
                   options={[1, 2, 3, 4].map(n => [n, String(n)])} onChange={set('per_pot')} />
      </>}
      {one === 'challenge_ladder' && <>
        <ChipField {...chips} title={tt('stages.shape', 'Shape')} value={s.shape || 'ladder'}
                   options={[['ladder', tt('stages.shapeLadder', 'Ladder')], ['pyramid', tt('stages.shapePyramid', 'Pyramid')]]}
                   onChange={set('shape')} />
        {(s.shape || 'ladder') === 'ladder' && (
          <ChipField {...chips} title={tt('stages.reach', 'Challenge up to')} value={Number(s.reach || 3)}
                     options={[1, 2, 3, 5].map(n => [n, n === 1 ? tt('stages.reachOne', '1 place')
                       : tt('stages.reachN', '{n} places').replace('{n}', n)])}
                     onChange={set('reach')} />
        )}
      </>}
      {one === 'swiss' && <>
        {number('rounds', tt('stages.swissRounds', 'Rounds (0 works it out)'), 15)}
        {number('win_target', tt('stages.winTarget', 'Wins to qualify (0 for none)'), 10)}
        {number('loss_limit', tt('stages.lossLimit', 'Losses to be out (0 for none)'), 10)}
        <ChipField {...chips} title={tt('stages.swissPairing', 'Pair the later rounds')} value={s.pairing || 'monrad'}
                   options={SWISS_PAIRINGS.map(([v, key, text]) => [v, tt(key, text)])} onChange={set('pairing')}
                   note={(s.pairing || 'monrad') === 'dutch'
                     ? tt('stages.pairDutchNote', 'The chess way: the top half of each score group plays its bottom half, first against the one half way down.')
                     : s.pairing === 'valve'
                       ? tt('stages.pairValveNote', 'The Counter-Strike Major way: the strongest on a record plays the weakest on it.')
                       : tt('stages.pairMonradNote', 'First against second, third against fourth, on the same record.')} />
        <ChipField {...chips} title={tt('stages.mcmahon', 'Starting scores (McMahon)')} value={Number(s.mcmahon_bands || 0)}
                   options={[[0, tt('stages.mcmahonOff', 'Everybody on 0')],
                     ...[2, 3, 4].map(n => [n, tt('stages.mcmahonBands', '{n} bands').replace('{n}', n)])]}
                   onChange={set('mcmahon_bands')}
                   note={Number(s.mcmahon_bands || 0) > 1
                     ? tt('stages.mcmahonNote', 'The field is split by seed. The top band starts on 0, the next on -1, and so on. Every round pairs equal scores, so games are even from round one.')
                     : tt('stages.mcmahonOffNote', 'An ordinary Swiss: everybody starts level.')}>
          <WatchFormat formats="mcmahon" />
        </ChipField>
        {edit.formatPresets.valve_major && !row.drawn && (
          <button type="button" className={styles.ghost} disabled={busy}
                  onClick={() => edit.applyFormatPreset(index, 'valve_major')}>
            {tt('stages.valvePreset', 'Use the Counter-Strike Major setup: three wins through, three losses out, decisive matches best of three')}
          </button>
        )}
      </>}
      {one === 'gsl' && (
        <p className={styles.note}>{tt('stages.gslNote', 'Groups of four, drawn automatically. Two openers, a winners match, a losers match and a decider.')}</p>
      )}
      {one === 'bracket_groups' && <>
        <ChipField {...chips} title={tt('stages.bracket', 'Each group plays')} value={s.bracket || 'double'}
                   options={[['single', formatLabel(tt, 'single_elimination', '')], ['double', formatLabel(tt, 'double_elimination', '')]]}
                   onChange={set('bracket')} />
        <ChipField {...chips} title={tt('stages.groupThrough', 'Go through from each group')}
                   value={Number(s.threshold) > 1 ? Number(s.threshold) : 1}
                   options={GROUP_THROUGH.map(n => [n, String(n)])}
                   onChange={v => setSetting(index, 'threshold', v > 1 ? v : 0)} />
        {!(Number(row.groups) > 1) && (
          <label className={styles.field}>
            <span className={styles.fieldLabel}>{tt('stages.groupSize', 'Group size, when no number of groups is set')}</span>
            <NumberBox value={s.group_size ?? 4} usual={4} min={2} max={64} disabled={locked}
                       onChange={v => setSetting(index, 'group_size', v)} />
          </label>
        )}
        {s.bracket !== 'single' && !(Number(s.threshold) > 1) && (
          <ChipField {...chips} title={tt('stages.grandFinal', 'Grand final')}
                     value={s.grand_final && s.grand_final !== 'none' ? s.grand_final : 'single'}
                     options={[['reset', tt('stages.gfReset', 'With a reset')], ['single', tt('stages.gfSingle', 'One match')]]}
                     onChange={set('grand_final')} />
        )}
        <p className={styles.note}>{tt('stages.bracketGroupsNote', 'Each group is a knockout of its own and everybody stays in their group. The matches between the ones who go through are not played.')}</p>
      </>}
      {one === 'custom_bracket' && <>
        <ChipField {...chips} title={tt('stages.customFrom', 'Start from')} value={s.preset || ''}
                   options={[['', tt('stages.customOwn', 'A bracket I write')],
                     ...edit.customPresets.map(p => [p.key, tt(`stages.customPreset.${p.key}`, p.key)])]}
                   onChange={set('preset')}
                   note={s.preset ? `${tt(`stages.customPresetNote.${s.preset}`, '')} ${tt('stages.customSizes', 'Ready for {sizes} entrants.')
                     .replace('{sizes}', ((edit.customPresets.find(p => p.key === s.preset) || {}).sizes || []).join(', '))}` : null} />
        {!s.preset && (
          <label className={styles.field}>
            <span className={styles.fieldLabel}>{tt('stages.customSchema', 'The bracket, one match a line')}</span>
            <textarea className={styles.schemaBox} rows={8} spellCheck={false} disabled={locked}
                      value={s.schema_text || ''} placeholder={'A=[1,4]\nB=[2,3]\nC=[W:A,W:B]! >1,2'}
                      onChange={e => setSetting(index, 'schema_text', e.target.value)} />
            <span className={styles.note}>
              {tt('stages.customHelp', 'A=[1,4] is seed 1 against seed 4. C=[W:A,W:B] puts the winners of A and B together, L: takes a loser instead, and - is a bye. #round 2 starts a round, [PL] puts the matches below it on the placement side, @east names a part of the bracket. ! marks the final, and >3,4 gives the places a match decides.')}
              {' '}
              {tt('stages.customHelpMore', 'R:GF1 in both seats of a [GF] match plays GF1 again if its second seat wins it, and X:F:1:2 is whoever lost to the finalist in seat 1 of F in round 2.')}
            </span>
          </label>
        )}
      </>}
      {uses.has('legs') && BERGER.has(one) && (
        <ChipField {...chips} title={tt('stages.pairing', 'Fixture order')} value={s.pairing || 'circle'}
                   options={[['circle', tt('stages.pairingCircle', 'Rotation')], ['berger', tt('stages.pairingBerger', 'FIDE Berger tables')]]}
                   onChange={set('pairing')}
                   note={s.pairing === 'berger' ? tt('stages.bergerNote', 'The order chess federations publish. Home and away alternate, and in a home and away league nobody has the same side three rounds running.') : null} />
      )}
    </div>
  );
};

/** Who is placed where on arrival, and who skips straight here. */
const Arrival = ({ row, index, edit }) => {
  const tt = useT();
  const { draft, draftLines, busy, setField, toggleDirect, entrants } = edit;
  const [choosing, setChoosing] = useState(false);
  const locked = busy || Boolean(row.drawn);
  const knockout = !TABLE.has(row.format) && row.format !== 'battle_royale' && row.format !== UNDECIDED;
  const grouped = draftLines.filter(l => l.target === row.key).some(l => {
    const from = draft.find(r => r.key === l.source);
    return from && (from.format === 'gsl' || from.format === 'bracket_groups' || Number(from.groups) > 1);
  });
  // Confirmed people only: the draw drops anybody still pending (K80).
  const offered = entrants.filter(p => p.status === 'confirmed' || row.direct_entrants.includes(p.registration_id));
  const skipping = offered.filter(p => row.direct_entrants.includes(p.registration_id))
    .map(p => p.participant?.name || '-');
  return (
    <>
      {knockout && (
        <ChipField title={tt('stages.placement', 'How the ones coming through are placed')} disabled={locked}
                   value={row.placement || 'cross'}
                   options={[['cross', grouped ? tt('stages.placeCross', 'Group winners meet runners-up of another group')
                     : tt('stages.placeFinish', 'By where they finished')],
                   ['by_record', tt('stages.placeRecord', 'By record')], ['random', tt('stages.placeRandom', 'At random')],
                   ['manual', tt('stages.placeManual', 'By hand')]]}
                   onChange={v => setField(index, 'placement', v)} />
      )}
      {knockout && row.placement === 'manual' && (
        <p className={styles.note}>
          {tt('stages.placeManualNote', 'Before this stage is drawn you see who comes through. In a knockout you see its first-round matches and can swap any two players before anyone is sent.')}
        </p>
      )}
      <div className={styles.field}>
        <span className={styles.fieldLabel}>{tt('stages.direct', 'Seeded straight into this stage (they skip the stages before)')}</span>
        {offered.length === 0
          ? <p className={styles.note}>{tt('stages.directNone', 'Nobody has entered yet.')}</p>
          // Every name drawn as a chip read as if every name were seeded (CEO,
          // inbox 694): say who skips, and open the list only to choose.
          : <>
            <p className={styles.note}>{skipping.length === 0
              ? tt('stages.directNobody', 'Nobody skips the stages before this one.')
              : tt('stages.directPicked', 'Skipping the stages before: {names}').replace('{names}', () => skipping.join(', '))}</p>
            <button type="button" className={styles.quiet} disabled={locked} aria-expanded={choosing}
                    onClick={() => setChoosing(open => !open)}>
              {choosing ? tt('stages.directDone', 'Done choosing') : tt('stages.directChoose', 'Choose who skips them')}
            </button>
            {choosing && <div className={styles.chips}>
              {offered.map(p => (
                <button key={p.registration_id} type="button" disabled={locked}
                        className={`${styles.chip} ${row.direct_entrants.includes(p.registration_id) ? styles.chipOn : ''}`}
                        aria-pressed={row.direct_entrants.includes(p.registration_id)}
                        onClick={() => toggleDirect(index, p.registration_id)}>
                  {p.participant?.name || '-'}
                </button>
              ))}
            </div>}
          </>}
      </div>
    </>
  );
};

/** Where they go: the links out of this stage. A drawn stage's links still
 *  change until they have sent people. */
const Links = ({ row, index, edit }) => {
  const tt = useT();
  const { draft, draftLines, catalogue, busy, setLine, setLineTarget, removeLine, addLine } = edit;
  const mine = draftLines.filter(l => l.source === row.key);
  const targets = linkTargets(catalogue, draft, index);
  const groups = Number(row.groups) || 0;
  if (!mine.length && !targets.length) return null;
  return (
    <div className={styles.lines}>
      <p className={styles.subhead}>{tt('stages.lines.title', 'Where they go')}</p>
      {mine.length === 0 && (
        <p className={styles.note}>{tt('stages.lines.none', 'Nobody goes on from this stage. Its places are final.')}</p>
      )}
      {mine.map(l => {
        const target = draft.find(r => r.key === l.target);
        if (l.fired) {
          return (
            <div key={l.k} className={styles.lineRow}>
              <p className={styles.stageLine}>{linkWords(tt, l, row, target ? titleOf(tt, target) : '')}</p>
              <p className={styles.note}>{tt('stages.lines.firedNote', 'Already sent, so it stays as it is.')}</p>
            </div>
          );
        }
        const choices = draft.filter(r => r.key === l.target || targets.includes(r));
        return (
          <div key={l.k} className={styles.lineRow}>
            <div className={styles.fields}>
              <label className={styles.field}>
                <span className={styles.fieldLabel}>{tt('stages.lines.from', 'From place')}</span>
                <input className={styles.number} type="number" min="1" inputMode="numeric" value={l.place_from}
                       disabled={busy} onChange={e => setLine(l.k, 'place_from', e.target.value)} />
              </label>
              <label className={styles.field}>
                <span className={styles.fieldLabel}>{tt('stages.lines.to', 'To place')}</span>
                <input className={styles.number} type="number" min="1" inputMode="numeric" value={l.place_to}
                       disabled={busy} onChange={e => setLine(l.k, 'place_to', e.target.value)} />
              </label>
              {groups > 1 && (
                <label className={styles.field}>
                  <span className={styles.fieldLabel}>{tt('stages.lines.of', 'Of')}</span>
                  <select className={styles.select} value={l.group ?? ''} disabled={busy}
                          onChange={e => setLine(l.k, 'group', e.target.value === '' ? null : Number(e.target.value))}>
                    <option value="">{tt('stages.lines.eachGroup', 'Each group')}</option>
                    {Array.from({ length: groups }, (_, g) => (
                      <option key={g} value={g + 1}>
                        {tt('bracket.groupN', 'Group {g}').replace('{g}', String.fromCharCode(65 + g))}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className={styles.field}>
                <span className={styles.fieldLabel}>{tt('stages.lines.target', 'Go to')}</span>
                <select className={styles.select} value={l.target} disabled={busy}
                        onChange={e => setLineTarget(l.k, e.target.value)}>
                  {choices.map(r => (
                    <option key={r.key} value={r.key}>{`${draft.indexOf(r) + 1}. ${titleOf(tt, r)}`}</option>
                  ))}
                </select>
              </label>
            </div>
            {target?.format === 'double_elimination' && (
              <div className={styles.field}>
                <span className={styles.fieldLabel}>{tt('stages.lines.side', 'Into')}</span>
                <Chips value={l.side} disabled={busy} label={tt('stages.lines.side', 'Into')}
                       options={[['any', tt('stages.lines.sideAny', 'Wherever the format puts them')],
                         ['winners', tt('stages.lines.sideWinners', 'The upper bracket')],
                         ['losers', tt('stages.lines.sideLosers', 'The lower bracket')]]}
                       onChange={v => setLine(l.k, 'side', v)} />
              </div>
            )}
            {TABLE.has(row.format) && TABLE.has(target?.format) && (
              <ChipField title={tt('stages.lines.carry', 'Keep their points')} disabled={busy} value={Boolean(l.carry_points)}
                         options={[[false, tt('stages.no', 'No')], [true, tt('stages.yes', 'Yes')]]}
                         onChange={v => setLine(l.k, 'carry_points', v)} />
            )}
            <ChipField title={tt('stages.lines.when', 'When they go')} disabled={busy} value={l.fire}
                       options={[['after_preview', tt('stages.lines.fireAfterPreview', 'When I confirm the list')],
                         ['on_close', tt('stages.lines.fireOnClose', 'As soon as the stage ends')],
                         ['manual', tt('stages.lines.fireManual', 'When I press send')]]}
                       onChange={v => setLine(l.k, 'fire', v)} />
            <button type="button" className={styles.quiet} disabled={busy} onClick={() => removeLine(l.k)}>
              <LuX aria-hidden="true" /> {tt('stages.lines.remove', 'Remove this link')}
            </button>
          </div>
        );
      })}
      {targets.length > 0 && (
        <button type="button" className={styles.ghost} disabled={busy} onClick={() => addLine(row.key)}>
          <LuPlus aria-hidden="true" /> {tt('stages.lines.add', 'Add a link')}
        </button>
      )}
    </div>
  );
};

export default function FormatFields({ row, index, uses, edit }) {
  const tt = useT();
  const last = index === edit.draft.length - 1;
  return (
    <>
      <label className={styles.field}>
        <span className={styles.fieldLabel}>{tt('stages.labelPlaceholder', 'Name this stage')}</span>
        <input className={styles.text} value={row.label} disabled={edit.busy}
               placeholder={stageName(tt, '', row.format)}
               onChange={e => edit.setField(index, 'label', e.target.value)} />
      </label>
      {row.format === 'battle_royale'
        ? <fieldset className={styles.lockSet} disabled={edit.busy || Boolean(row.drawn)}>
            <BRSettingsFields value={row.settings || {}} disabled={edit.busy || Boolean(row.drawn)} isLast={last}
                              onChange={next => edit.replaceSettings(index, next)} />
          </fieldset>
        : row.format !== UNDECIDED && <Switches row={row} index={index} uses={uses} edit={edit} />}
      {index > 0 && <Arrival row={row} index={index} edit={edit} />}
      <Links row={row} index={index} edit={edit} />
    </>
  );
}
