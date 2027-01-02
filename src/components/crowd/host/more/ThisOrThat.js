'use client';

import { useT } from '@/i18n/LanguageProvider';
import { NumberBox, Rows } from '../parts';
import { usePictures } from './usePicture';
import * as ready from './ready';
import styles from '../host.module.css';

const blank = () => ({ text: '', options: [{ text: '', picture: '' }, { text: '', picture: '' }] });
const listOf = (config) => config.questions || [blank()];

export default function ThisOrThat({ config, setConfig, limits, game, slug, token }) {
  const tt = useT();
  const { picker, problem } = usePictures({ slug, token, game });
  const questions = listOf(config);
  const change = (rows) => setConfig((was) => ({ ...was, questions: rows }));
  // A picture arrives later: put it on the choice as it stands then.
  const keepPicture = (at, n) => (picture) => setConfig((was) => ({
    ...was,
    questions: listOf(was).map((q, i) => (i !== at ? q
      : { ...q, options: q.options.map((o, j) => (j === n ? { ...o, picture } : o)) })),
  }));

  return (
    <>
      <NumberBox name="seconds" words={tt('crowd.form.secondsPick', 'Seconds to pick')} limits={limits} config={config} setConfig={setConfig} />
      {!game && <p className={styles.muted}>{tt('crowd.form.picturesLater', 'Add the game first, then edit it to add pictures.')}</p>}
      <Rows rows={questions} onChange={change} blank={blank} most={limits.questions?.max} ready={() => ready.thisOrThat(tt)}>
        {(q, set, at) => (
          <>
            <input className={styles.input} value={q.text} maxLength={limits.text?.max} required
              aria-label={tt('crowd.form.question', 'Question {n}').replace('{n}', at + 1)}
              onChange={(e) => set({ text: e.target.value })} />
            {q.options.map((o, n) => {
              const name = tt('crowd.form.choice', 'Choice {n}').replace('{n}', n + 1);
              return (
                <div key={n} className={styles.field}>
                  <input className={styles.input} value={o.text} maxLength={limits.answer?.max} aria-label={name} placeholder={name}
                    onChange={(e) => set({ options: q.options.map((x, j) => (j === n ? { ...x, text: e.target.value } : x)) })} />
                  {picker(o.picture, keepPicture(at, n), tt('crowd.form.choicePicture', 'Picture for choice {n}').replace('{n}', n + 1))}
                </div>
              );
            })}
            <div className={styles.row}>
              {q.options.length < limits.options?.max && (
                <button type="button" className={styles.quiet} onClick={() => set({ options: [...q.options, { text: '', picture: '' }] })}>
                  {tt('crowd.form.addChoice', 'Add a choice')}
                </button>
              )}
              {q.options.length > 2 && (
                <button type="button" className={styles.quiet} onClick={() => set({ options: q.options.slice(0, -1) })}>
                  {tt('crowd.form.lessChoices', 'Remove the last choice')}
                </button>
              )}
            </div>
          </>
        )}
      </Rows>
      {problem}
    </>
  );
}

ThisOrThat.clean = (config) => ({ seconds: config.seconds, questions: listOf(config) });
