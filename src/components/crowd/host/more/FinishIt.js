'use client';

import { useT } from '@/i18n/LanguageProvider';
import { Answers, NumberBox, Rows, tidy } from '../parts';
import * as ready from './ready';
import styles from '../host.module.css';

const blank = () => ({ before: '', after: '', options: ['', ''], answer: 0 });
const listOf = (config) => config.questions || [blank()];

export default function FinishIt({ config, setConfig, limits }) {
  const tt = useT();
  return (
    <>
      <NumberBox name="seconds" words={tt('crowd.form.secondsAnswer', 'Seconds to answer')} limits={limits} config={config} setConfig={setConfig} />
      <Rows rows={listOf(config)} onChange={(questions) => setConfig({ ...config, questions })} blank={blank}
        most={limits.questions?.max} ready={() => ready.finishIt(tt)}>
        {(q, set) => (
          <>
            <label className={styles.field}>
              {tt('crowd.form.before', 'The words before the gap')}
              <input className={styles.input} value={q.before} maxLength={limits.line?.max} onChange={(e) => set({ before: e.target.value })} />
            </label>
            <label className={styles.field}>
              {tt('crowd.form.after', 'The words after the gap (optional)')}
              <input className={styles.input} value={q.after} maxLength={limits.line?.max} onChange={(e) => set({ after: e.target.value })} />
            </label>
            <span className={styles.muted}>{tt('crowd.form.endings', 'Endings, and mark the right one')}</span>
            <Answers options={q.options} right={q.answer} most={limits.options?.max} limit={limits.answer?.max}
              onChange={(options) => set({ options })} onRight={(answer) => set({ answer })} />
          </>
        )}
      </Rows>
    </>
  );
}

FinishIt.clean = (config) => ({ seconds: config.seconds, questions: listOf(config).map(tidy) });
