'use client';

// One game's settings. The limits come from the server's catalogue, which is
// also what enforces them.
import { useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import { Chips, Field } from './ui';
import styles from './host.module.css';

const asksQuestions = (kind) => kind === 'trivia' || kind === 'last_standing';
const blank = () => ({ text: '', options: ['', ''], answer: 0 });

/** Blocks separated by an empty line: the question, then an answer a line, the
 *  right one starting with *. A block that cannot be read is kept, with why. */
export function pasted(tt, text, limits, room) {
  const good = [];
  const bad = [];
  String(text).split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean).forEach((block, i) => {
    const [question, ...rest] = block.split('\n').map((l) => l.trim()).filter(Boolean);
    const right = rest.filter((l) => l.startsWith('*')).length;
    const options = rest.map((l) => l.replace(/^\*\s*/, ''));
    let why = '';
    if (right > 1) why = tt('crowd.form.pasteTwoRight', 'More than one right answer. Leave an empty line between questions.');
    else if (options.length > limits.options.max) why = tt('crowd.form.pasteMany', 'More than {n} answers.').replace('{n}', limits.options.max);
    else if (options.length < limits.options.min) why = tt('crowd.form.pasteFew', 'Fewer than {n} answers.').replace('{n}', limits.options.min);
    else if (!right) why = tt('crowd.form.pasteNoRight', 'No right answer marked with *.');
    else if (question.length > limits.text.max || options.some((o) => o.length > limits.answer.max)) {
      why = tt('crowd.form.pasteLong', 'A line is too long.');
    } else if (good.length >= room) why = tt('crowd.form.pasteFull', 'The list is full at {n} questions.').replace('{n}', limits.questions.max);
    if (why) bad.push({ n: i + 1, block, first: question, why });
    else good.push({ text: question, options, answer: rest.findIndex((l) => l.startsWith('*')) });
  });
  return { good, bad };
}

/** Empty answer boxes are left out, and the right one keeps pointing at itself. */
const tidy = (q) => {
  const kept = q.options.map((o, i) => [o.trim(), i]).filter(([o]) => o);
  return { text: q.text, options: kept.map(([o]) => o), answer: kept.findIndex(([, i]) => i === q.answer) };
};

export default function GameForm({ kind, game, busy, limits, prizes, shares, onSave, onCancel }) {
  const tt = useT();
  const was = game?.config || {};
  const [title, setTitle] = useState(game?.title || '');
  const [config, setConfig] = useState(was);
  const [questions, setQuestions] = useState(was.questions || [blank()]);
  const [entries, setEntries] = useState((was.entries || []).join('\n'));
  const [paste, setPaste] = useState('');
  const [report, setReport] = useState(null);
  const [rows, setRows] = useState((game?.prizes || []).map((p) => ({ what: p.what, amount: String((shares ? p.share : p.coins) || '') })));
  const source = config.source || 'list';

  const number = (key, words) => {
    const { min, max, default: usual } = limits[key] || {};
    return (
    <label className={styles.field}>
      <span className={styles.strong}>{words}</span>
      <span className={styles.muted}>{tt('crowd.form.range', '{low} to {high}').replace('{low}', min).replace('{high}', max)}</span>
      <input className={styles.input} type="number" min={min} max={max} placeholder={String(usual ?? '')}
        value={config[key] ?? ''} onChange={(e) => setConfig({ ...config, [key]: e.target.value })} />
    </label>
    );
  };

  const save = (e) => {
    e.preventDefault();
    const body = { title: title.trim(), config: { ...config } };
    if (asksQuestions(kind)) body.config.questions = questions.map(tidy);
    if (kind === 'wheel') {
      body.config.source = source;
      body.config.entries = entries.split('\n').map((l) => l.trim()).filter(Boolean);
    }
    if (prizes) {
      body.prizes = rows.filter((p) => p.what.trim() || Number(p.amount) > 0)
        .map((p) => ({ what: p.what.trim(), [shares ? 'share' : 'coins']: Number(p.amount) || 0 }));
    }
    onSave(body);
  };

  const setQ = (at, change) => setQuestions(questions.map((q, i) => (i === at ? { ...q, ...change } : q)));
  const mostPrizes = kind === 'tug_of_war' || kind === 'penalty' ? 1 : 10;

  return (
    <form className={styles.form} onSubmit={save}>
      <label className={styles.field}>
        <span className={styles.strong}>{tt('crowd.form.title', 'Title on the screen (optional)')}</span>
        <input className={styles.input} value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />
      </label>

      {asksQuestions(kind) && (
        <>
          {number('seconds', tt('crowd.form.secondsAnswer', 'Seconds to answer'))}
          {questions.map((q, at) => (
            <fieldset key={at} className={styles.question}>
              <legend className={styles.strong}>{tt('crowd.form.question', 'Question {n}').replace('{n}', at + 1)}</legend>
              <input className={styles.input} value={q.text} maxLength={limits.text?.max} required
                aria-label={tt('crowd.form.question', 'Question {n}').replace('{n}', at + 1)}
                onChange={(e) => setQ(at, { text: e.target.value })} />
              {q.options.map((o, i) => (
                <div key={i} className={styles.answerRow}>
                  <input className={styles.input} value={o} maxLength={limits.answer?.max}
                    aria-label={tt('crowd.form.answer', 'Answer {n}').replace('{n}', i + 1)}
                    placeholder={tt('crowd.form.answer', 'Answer {n}').replace('{n}', i + 1)}
                    onChange={(e) => setQ(at, { options: q.options.map((x, j) => (j === i ? e.target.value : x)) })} />
                  <button type="button" className={styles.chip} aria-pressed={q.answer === i} onClick={() => setQ(at, { answer: i })}>
                    {tt('crowd.form.right', 'Right')}
                  </button>
                </div>
              ))}
              <div className={styles.row}>
                {q.options.length < limits.options?.max && (
                  <button type="button" className={styles.quiet} onClick={() => setQ(at, { options: [...q.options, ''] })}>
                    {tt('crowd.form.addAnswer', 'Add an answer')}
                  </button>
                )}
                {questions.length > 1 && (
                  <button type="button" className={styles.quiet} onClick={() => setQuestions(questions.filter((_, i) => i !== at))}>
                    {tt('crowd.form.removeQuestion', 'Remove this question')}
                  </button>
                )}
              </div>
            </fieldset>
          ))}
          {questions.length < limits.questions?.max && (
            <button type="button" className={styles.btn} onClick={() => setQuestions([...questions, blank()])}>
              {tt('crowd.form.addQuestion', 'Add a question')}
            </button>
          )}
          <Field name={tt('crowd.form.paste', 'Paste many at once')}
            what={tt('crowd.form.pasteHow', 'The question on one line, then one answer on each line, with * before the right one. Leave an empty line between questions.')}>
            <textarea className={styles.textarea} rows={5} value={paste} onChange={(e) => setPaste(e.target.value)}
              aria-label={tt('crowd.form.paste', 'Paste many at once')} />
            <button type="button" className={styles.btn} disabled={!paste.trim()}
              onClick={() => {
                const kept = questions.filter((q) => q.text.trim());
                const { good, bad } = pasted(tt, paste, limits, limits.questions.max - kept.length);
                if (good.length) setQuestions([...kept, ...good]);
                // What could not be read stays in the box to be put right.
                setPaste(bad.map((b) => b.block).join('\n\n'));
                setReport({ read: good.length, bad });
              }}>
              {tt('crowd.form.pasteAdd', 'Add them to the list')}
            </button>
            {report && (
              <div role="status">
                <p className={styles.strong}>{tt('crowd.form.pasteRead', 'Questions added: {n}').replace('{n}', report.read)}</p>
                {report.bad.map((b) => (
                  <p key={b.n} className={styles.problem}>
                    {tt('crowd.form.pasteBad', 'Not added, block {n} ({first}): {why}')
                      .replace('{n}', b.n).replace('{first}', b.first.slice(0, 40)).replace('{why}', b.why)}
                  </p>
                ))}
              </div>
            )}
          </Field>
        </>
      )}

      {kind === 'tug_of_war' && number('seconds', tt('crowd.form.secondsPull', 'Seconds to pull'))}
      {kind === 'penalty' && (
        <>
          {number('kicks', tt('crowd.form.kicks', 'Kicks, an even number'))}
          {number('seconds', tt('crowd.form.secondsChoose', 'Seconds to choose'))}
        </>
      )}
      {kind === 'higher_lower' && (
        <>
          {number('cards', tt('crowd.form.cards', 'Cards to call'))}
          {number('seconds', tt('crowd.form.secondsChoose', 'Seconds to choose'))}
        </>
      )}
      {kind === 'sprint' && (
        <>
          {number('goal', tt('crowd.form.goal', 'Steps to the line'))}
          {number('seconds', tt('crowd.form.secondsRun', 'Seconds to run'))}
        </>
      )}
      {kind === 'wheel' && (
        <>
          <Field name={tt('crowd.form.source', 'The wheel picks from')}>
            <Chips value={source} label={tt('crowd.form.source', 'The wheel picks from')}
              onChange={(v) => setConfig({ ...config, source: v })}
              options={[['list', tt('crowd.form.fromList', 'A list you type')],
                ['players', tt('crowd.form.fromPlayers', 'The players')],
                ['teams', tt('crowd.form.fromTeams', 'The groups')]]} />
          </Field>
          {source === 'list' && (
            <label className={styles.field}>
              <span className={styles.strong}>{tt('crowd.form.entries', 'Names, one on each line')}</span>
              <textarea className={styles.textarea} rows={5} value={entries} onChange={(e) => setEntries(e.target.value)} />
            </label>
          )}
          {number('picks', tt('crowd.form.picks', 'How many to pick'))}
        </>
      )}

      {prizes && (
        <Field name={tt('crowd.form.prizes', 'Prizes, first place first')}
          what={mostPrizes === 1
            ? tt('crowd.form.prizeSide', 'The winning side shares it equally.')
            : tt('crowd.form.prizeHow', 'A thing, coins, or both. Nobody with no points wins.')}>
          {rows.map((p, i) => (
            <div key={i} className={styles.answerRow}>
              <input className={styles.input} value={p.what} maxLength={120}
                aria-label={tt('crowd.form.prizeWhat', 'What place {n} wins').replace('{n}', i + 1)}
                placeholder={tt('crowd.form.prizeWhat', 'What place {n} wins').replace('{n}', i + 1)}
                onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, what: e.target.value } : x)))} />
              <input className={styles.short} type="number" min="0" step="0.01" max={shares ? 100 : undefined} value={p.amount}
                aria-label={shares ? tt('crowd.form.share', 'Percent') : tt('crowd.form.coins', 'Coins')}
                placeholder={shares ? tt('crowd.form.share', 'Percent') : tt('crowd.form.coins', 'Coins')}
                onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))} />
              <button type="button" className={styles.quiet} onClick={() => setRows(rows.filter((_, j) => j !== i))}>
                {tt('crowd.form.remove', 'Remove')}
              </button>
            </div>
          ))}
          {rows.length < mostPrizes && (
            <button type="button" className={styles.btn} onClick={() => setRows([...rows, { what: '', amount: '' }])}>
              {tt('crowd.form.addPrize', 'Add a prize')}
            </button>
          )}
        </Field>
      )}

      <div className={styles.row}>
        <button type="submit" className={styles.goldBtn} disabled={busy}>
          {busy ? tt('crowd.host.saving', 'Saving...') : game ? tt('crowd.form.save', 'Save the game') : tt('crowd.form.add', 'Add the game')}
        </button>
        <button type="button" className={styles.quiet} onClick={onCancel}>{tt('crowd.form.cancel', 'Cancel')}</button>
      </div>
    </form>
  );
}
