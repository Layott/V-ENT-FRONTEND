'use client';

// The games of a show, in the order they are played. Only one that has not
// started can be changed.
import { useState } from 'react';
import { crowd, showPath } from '@/lib/crowd/api';
import { prizeName } from '@/lib/crowd/prizes';
import { formatNumber } from '@/lib/datetime';
import { KIND_WORDS, kindName } from '@/components/crowd/words';
import { useT } from '@/i18n/LanguageProvider';
import GameForm from './GameForm';
import { groupsFixed } from './RunTab';
import { AskFirst, Problem, useAction } from './ui';
import styles from './host.module.css';

export default function GamesTab({ slug, token, data, apply, catalogue, paid, draws, openTab }) {
  const tt = useT();
  const { busy, problem, about, said, run } = useAction();
  // Every form opened stays until saved or cancelled, so opening another one
  // loses nothing typed.
  const [editing, setEditing] = useState([]);
  const [drafts, setDrafts] = useState([]);
  const [adding, setAdding] = useState('');
  const over = data.status === 'ended' || data.status === 'cancelled';
  const send = (path, options, where) => run(
    async () => apply(await crowd(showPath(slug, path), { token, ...options })), where);
  const kindOf = (kind) => catalogue?.kinds.find((k) => k.kind === kind);
  const refusal = (where) => {
    const words = said(where);
    return words && about
      ? `${tt('crowd.form.question', 'Question {n}').replace('{n}', about)}: ${words}` : words;
  };
  const move = (game, position) => send(`games/${game.id}/`, { method: 'PATCH', body: { position } }, `row${game.id}`);
  const remove = (game) => send(`games/${game.id}/`, { method: 'DELETE' }, `row${game.id}`);
  const needsGroups = (kind, game) => {
    if (!kindOf(kind)?.teams || data.teams.length === 2) return null;
    if (!groupsFixed(data)) {
      return (
        <div className={styles.inner}>
          <p className={styles.strong}>{tt('crowd.run.twoGroups', 'Tug of war and the shoot-out need exactly two groups.')}</p>
          <button type="button" className={styles.btn} onClick={() => openTab('settings')}>
            {tt('crowd.run.toSettings', 'Go to Settings')}
          </button>
        </div>
      );
    }
    return (
      <div className={styles.inner}>
        <p className={styles.strong}>{tt('crowd.games.groupsFixed', 'The groups are fixed now people are in, and this game needs exactly two.')}</p>
        {game && (
          <div className={styles.row}>
            <AskFirst label={tt('crowd.games.remove', 'Remove this game')} busy={busy} className={styles.btn}
              question={tt('crowd.games.deleteAsk', 'Delete this game and what is in it?')}
              yes={tt('crowd.games.deleteYes', 'Yes, delete it')} onYes={() => remove(game)} />
            {game.id !== data.games[data.games.length - 1].id && (
              <button type="button" className={styles.btn} disabled={busy} onClick={() => move(game, data.games.length - 1)}>
                {tt('crowd.games.toLast', 'Move it to last')}
              </button>
            )}
          </div>
        )}
      </div>
    );
  };
  const form = (kind, game, done) => (catalogue ? (
    <>
      <GameForm kind={kind} game={game} busy={busy} limits={kindOf(kind)?.limits || {}} slug={slug} token={token}
        prizes={kindOf(kind)?.no_prize ? false : kindOf(kind)?.chance ? draws : paid} shares={data.money?.funded_by === 'entries'}
        onCancel={done}
        onSave={async (body) => {
          const ok = game
            ? await send(`games/${game.id}/`, { method: 'PATCH', body }, `form${game.id}`)
            : await send('games/', { body: { kind, ...body } }, `add${kind}`);
          if (ok) done();
        }} />
      <Problem text={refusal(game ? `form${game.id}` : `add${kind}`)} />
    </>
  ) : <p className={styles.muted}>{tt('crowd.host.loading', 'Loading the show...')}</p>);
  const close = (id) => setEditing((was) => was.filter((x) => x !== id));

  return (
    <>
      <section className={styles.panel}>
        <h2 className={styles.h2}>{tt('crowd.games.title', 'Games in this show')}</h2>
        {data.games.length === 0 && <p className={styles.empty}>{tt('crowd.games.none', 'No games yet. Add the first one below.')}</p>}
        {data.games.map((game, i) => {
          const waiting = game.phase === 'waiting' && !over;
          return (
            <div key={game.id} className={styles.inner}>
              <div className={styles.row}>
                <span className={styles.strong}>{i + 1}. {game.title || kindName(tt, game.kind)}</span>
                {game.title && game.title !== kindName(tt, game.kind) && <span className={styles.tag}>{kindName(tt, game.kind)}</span>}
                {game.prizes?.length > 0 && (
                  <span className={styles.goldTag}>{game.prizes.map((p) => prizeName(tt, formatNumber, p)).join(', ')}</span>
                )}
                {game.phase === 'done' && <span className={styles.tag}>{tt('crowd.games.finished', 'Finished')}</span>}
                {game.phase === 'held' && <span className={styles.tag}>{tt('crowd.games.held', 'Waiting for the result')}</span>}
              </div>
              {waiting && !editing.includes(game.id) && (
                <div className={styles.row}>
                  <button type="button" className={styles.btn} onClick={() => setEditing([...editing, game.id])}>{tt('crowd.games.edit', 'Edit')}</button>
                  <button type="button" className={styles.quiet} disabled={busy || i === 0}
                    onClick={() => move(game, i - 1)}>
                    {tt('crowd.games.earlier', 'Play earlier')}
                  </button>
                  <button type="button" className={styles.quiet} disabled={busy || i === data.games.length - 1}
                    onClick={() => move(game, i + 1)}>
                    {tt('crowd.games.later', 'Play later')}
                  </button>
                  <AskFirst label={tt('crowd.games.delete', 'Delete')} busy={busy}
                    question={tt('crowd.games.deleteAsk', 'Delete this game and what is in it?')}
                    yes={tt('crowd.games.deleteYes', 'Yes, delete it')}
                    onYes={() => remove(game)} />
                </div>
              )}
              <Problem text={said(`row${game.id}`)} />
              {waiting && needsGroups(game.kind, game)}
              {waiting && editing.includes(game.id) && form(game.kind, game, () => close(game.id))}
            </div>
          );
        })}
      </section>

      {!over && (
        <section className={styles.panel}>
          <h2 className={styles.h2}>{tt('crowd.games.add', 'Add a game')}</h2>
          <div className={styles.chips}>
            {Object.keys(KIND_WORDS).map((kind) => (
              <button key={kind} type="button" className={styles.chip} aria-pressed={adding === kind}
                onClick={() => {
                  setAdding(adding === kind ? '' : kind);
                  if (!drafts.includes(kind)) setDrafts([...drafts, kind]);
                }}>
                {kindName(tt, kind)}
              </button>
            ))}
          </div>
          {drafts.map((kind) => (
            <div key={kind} className={adding === kind ? styles.column : styles.gone}>
              <p className={styles.muted}>{tt(...KIND_WORDS[kind].how)}</p>
              {needsGroups(kind)}
              {form(kind, null, () => { setAdding(''); setDrafts((was) => was.filter((x) => x !== kind)); })}
            </div>
          ))}
        </section>
      )}
    </>
  );
}
