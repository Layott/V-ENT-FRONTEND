'use client';

import { useT } from '@/i18n/LanguageProvider';
import { NumberBox } from '../parts';
import { Chips, Field } from '../ui';
import styles from '../host.module.css';

// The boards the server plays: six, eight... cards must fit a phone.
const BOARDS = [4, 6, 8];
const wordsOf = (config) => (config.words ?? (config.faces || []).join('\n'));
const lines = (text) => String(text).split('\n').map((l) => l.trim()).filter(Boolean);

export default function Pairs({ config, setConfig, limits }) {
  const tt = useT();
  const pairs = Number(config.pairs || limits.pairs?.default || 6);
  return (
    <>
      <Field name={tt('crowd.form.pairs', 'Pairs to find')}>
        <Chips label={tt('crowd.form.pairs', 'Pairs to find')} value={pairs}
          options={BOARDS.map((n) => [n, String(n)])} onChange={(n) => setConfig({ ...config, pairs: n })} />
      </Field>
      <NumberBox name="seconds" words={tt('crowd.form.secondsPairs', 'Seconds to find them')} limits={limits} config={config} setConfig={setConfig} />
      <label className={styles.field}>
        <span className={styles.strong}>{tt('crowd.form.faces', 'Your own words, one on each line (optional)')}</span>
        <span className={styles.muted}>{tt('crowd.form.facesHow', 'Write {n} words, or leave this empty for ready pictures.').replace('{n}', pairs)}</span>
        <textarea className={styles.textarea} rows={5} value={wordsOf(config)} onChange={(e) => setConfig({ ...config, words: e.target.value })} />
      </label>
    </>
  );
}

Pairs.clean = (config) => {
  const faces = lines(wordsOf(config));
  return { pairs: config.pairs, seconds: config.seconds, ...(faces.length ? { faces } : {}) };
};
