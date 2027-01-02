'use client';

import { useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import { NumberBox } from '../parts';
import { Chips, Field } from '../ui';
import * as ready from './ready';
import styles from '../host.module.css';

const textOf = (config) => (typeof config.words === 'string' ? config.words : (config.words || []).join('\n'));

export default function Bingo({ config, setConfig, limits }) {
  const tt = useT();
  const [own, setOwn] = useState(Boolean(config.words?.length));
  const what = tt('crowd.form.bingoWhat', 'What is called');
  return (
    <>
      <Field name={what}>
        <Chips label={what} value={own} onChange={(v) => { setOwn(v); if (!v) setConfig({ ...config, words: [] }); }}
          options={[[false, tt('crowd.form.numbers', 'Numbers 1 to 75')], [true, tt('crowd.form.ownWords', 'My own words')]]} />
      </Field>
      {own && (
        <>
          {!textOf(config).trim() && (
            <button type="button" className={styles.btn} onClick={() => setConfig({ ...config, words: ready.bingoWords(tt).join('\n') })}>
              {tt('crowd.form.ready', 'Load a ready set, then change what you like')}
            </button>
          )}
          <label className={styles.field}>
            <span className={styles.strong}>{tt('crowd.form.words', 'Words, one on each line')}</span>
            <span className={styles.muted}>{tt('crowd.form.range', '{low} to {high}').replace('{low}', limits.words?.min).replace('{high}', limits.words?.max)}</span>
            <textarea className={styles.textarea} rows={8} value={textOf(config)} onChange={(e) => setConfig({ ...config, words: e.target.value })} />
          </label>
        </>
      )}
      <Field name={tt('crowd.form.pattern', 'How it is won')}>
        <Chips label={tt('crowd.form.pattern', 'How it is won')} value={config.pattern || 'line'}
          onChange={(pattern) => setConfig({ ...config, pattern })}
          options={[['line', tt('crowd.bingo.line', 'Fill one line')], ['two_lines', tt('crowd.bingo.two', 'Fill two lines')],
            ['full', tt('crowd.bingo.full', 'Fill the whole card')]]} />
      </Field>
      <Field name={tt('crowd.form.marking', 'Who marks the cards')}>
        <Chips label={tt('crowd.form.marking', 'Who marks the cards')} value={config.marking || 'auto'}
          onChange={(marking) => setConfig({ ...config, marking })}
          options={[['auto', tt('crowd.form.markAuto', 'Marked for the player')], ['hand', tt('crowd.form.markHand', 'The player taps them')]]} />
      </Field>
      <NumberBox name="every" words={tt('crowd.form.every', 'Seconds between balls')} limits={limits} config={config} setConfig={setConfig} />
      <NumberBox name="winners" words={tt('crowd.form.winners', 'How many winners')} limits={limits} config={config} setConfig={setConfig} />
    </>
  );
}

// A saved game says which of the two it was; the words in the box decide now.
Bingo.clean = (config) => {
  const words = textOf(config).split('\n').map((l) => l.trim()).filter(Boolean);
  return { ...config, words, numbers: !words.length };
};
