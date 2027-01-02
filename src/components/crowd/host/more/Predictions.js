'use client';

import { useEffect, useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import { crowd, showPath } from '@/lib/crowd/api';
import { Answers, NumberBox } from '../parts';
import { Problem } from '../ui';
import * as ready from './ready';
import styles from '../host.module.css';

const ask = (config) => config.options || ['', ''];

export default function Predictions({ config, setConfig, limits, slug, token }) {
  const tt = useT();
  const [matches, setMatches] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    crowd(showPath(slug, 'matches/'), { token })
      .then((got) => { if (live) setMatches(got.matches || []); })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [slug, token]);
  const label = (m) => `${m.options.join(' · ')} (${m.tournament})`;

  return (
    <>
      <NumberBox name="seconds" words={tt('crowd.form.secondsPick', 'Seconds to pick')} limits={limits} config={config} setConfig={setConfig} />
      {(matches?.length > 0 || config.match) && (
        <label className={styles.field}>
          <span className={styles.strong}>{tt('crowd.form.match', 'About a match (optional)')}</span>
          <span className={styles.muted}>{tt('crowd.form.matchHow', 'The two sides become the two choices.')}</span>
          <select className={styles.select} value={config.match ?? ''}
            onChange={(e) => {
              const found = (matches || []).find((m) => String(m.id) === e.target.value);
              setConfig({
                ...config, match: found ? found.id : '',
                text: config.text || (found ? tt('crowd.form.matchAsk', 'Who wins this match?') : ''),
              });
            }}>
            <option value="">{tt('crowd.form.noMatch', 'No, I will type the choices')}</option>
            {/* The match chosen before may have been played since. */}
            {config.match && !matches?.some((m) => m.id === config.match) && (
              <option value={config.match}>
                {matches ? tt('crowd.form.matchOver', 'The match you chose can no longer be predicted') : tt('crowd.form.matchKept', 'The match you chose')}
              </option>
            )}
            {(matches || []).map((m) => <option key={m.id} value={m.id}>{label(m)}</option>)}
          </select>
        </label>
      )}
      <Problem text={failed ? tt('crowd.form.matchFailed', 'Your matches could not be loaded. You can still type the choices.') : ''} />
      {!config.match && !config.text && !ask(config).some((o) => o.trim()) && (
        <button type="button" className={styles.btn} onClick={() => setConfig({ ...config, ...ready.predictions(tt) })}>
          {tt('crowd.form.ready', 'Load a ready set, then change what you like')}
        </button>
      )}
      <label className={styles.field}>
        <span className={styles.strong}>{tt('crowd.form.predict', 'What will happen?')}</span>
        <input className={styles.input} value={config.text || ''} maxLength={limits.text?.max} required
          onChange={(e) => setConfig({ ...config, text: e.target.value })} />
      </label>
      {!config.match && (
        <Answers options={ask(config)} most={limits.options?.max} limit={limits.answer?.max}
          onChange={(options) => setConfig({ ...config, options })} />
      )}
    </>
  );
}

Predictions.clean = (config) => ({
  text: config.text || '', seconds: config.seconds,
  ...(config.match ? { match: config.match } : { options: ask(config).map((o) => o.trim()).filter(Boolean) }),
});
