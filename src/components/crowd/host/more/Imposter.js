'use client';

import { useT } from '@/i18n/LanguageProvider';
import { NumberBox, Rows } from '../parts';
import { Chips, Field } from '../ui';
import * as ready from './ready';
import styles from '../host.module.css';

const blank = () => ({ topic: '', word: '' });
const listOf = (config) => config.rounds || [blank()];

export default function Imposter({ config, setConfig, limits }) {
  const tt = useT();
  const how = tt('crowd.form.clues', 'How clues are given');
  return (
    <>
      <Field name={how}>
        <Chips label={how} value={config.typed !== false} onChange={(typed) => setConfig({ ...config, typed })}
          options={[[true, tt('crowd.form.typed', 'Typed on the phone')], [false, tt('crowd.form.aloud', 'Said out loud')]]} />
      </Field>
      <NumberBox name="seconds" words={tt('crowd.form.secondsClue', 'Seconds for a clue')} limits={limits} config={config} setConfig={setConfig} />
      <NumberBox name="vote_seconds" words={tt('crowd.form.secondsVote', 'Seconds to vote')} limits={limits} config={config} setConfig={setConfig} />
      <Rows rows={listOf(config)} onChange={(rounds) => setConfig({ ...config, rounds })} blank={blank} most={limits.rounds?.max}
        ready={() => ready.imposter(tt)} title={(n) => tt('crowd.form.round', 'Round {n}').replace('{n}', n)}>
        {(round, set) => (
          <>
            <label className={styles.field}>
              {tt('crowd.form.topic', 'Topic, shown to everybody')}
              <input className={styles.input} value={round.topic} maxLength={limits.topic?.max} required onChange={(e) => set({ topic: e.target.value })} />
            </label>
            <label className={styles.field}>
              {tt('crowd.form.word', 'Word, hidden from the imposter')}
              <input className={styles.input} value={round.word} maxLength={limits.word?.max} required onChange={(e) => set({ word: e.target.value })} />
            </label>
          </>
        )}
      </Rows>
    </>
  );
}

Imposter.clean = (config) => ({ ...config, rounds: listOf(config) });
