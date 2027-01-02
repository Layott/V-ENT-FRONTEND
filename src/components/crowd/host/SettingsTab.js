'use client';

// Every setting `vent_crowd.shows._apply` accepts. Only what was changed is
// sent, so a refresh underneath never overwrites and never resends the rest.
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { crowd, showPath } from '@/lib/crowd/api';
import { useT } from '@/i18n/LanguageProvider';
import Preview from './Preview';
import { AskFirst, Chips, Field, Problem, useAction } from './ui';
import styles from './host.module.css';

// V-ENT's own, as in vent_crowd/colours.py: where a picker starts.
const OURS = { main: '#ed1c24', second: '#d4af37', back: '#18181b' };

const LABELS = {
  anyone: ['crowd.access.anyone', 'Anyone with the link'],
  ticket: ['crowd.access.ticket', 'Ticket holders'],
  account: ['crowd.access.account', 'V-ENT accounts'],
  pick: ['crowd.grouping.pick', 'Players pick'],
  random: ['crowd.grouping.random', 'Shared out at random'],
  host: ['crowd.grouping.host', 'You place them'],
  none: ['crowd.pictures.none', 'No pictures'],
  profile: ['crowd.pictures.profile', 'V-ENT profile picture'],
  upload: ['crowd.pictures.upload', 'Players upload one'],
  '': ['crowd.platform.unsaid', 'Not said'],
  youtube: ['crowd.platform.youtube', 'YouTube'],
  twitch: ['crowd.platform.twitch', 'Twitch'],
  kick: ['crowd.platform.kick', 'Kick'],
  tiktok: ['crowd.platform.tiktok', 'TikTok'],
  other: ['crowd.platform.other', 'Somewhere else'],
};

const formOf = (d) => ({
  name: d.name, access: d.access, grouping: d.grouping, pictures: d.pictures, platform: d.platform,
  hide_names: d.hide_names, show_last: d.show_last, review_pictures: d.review_pictures,
  delay_ms: d.delay_ms, stream_url: d.stream_url, colours: d.colours || {},
  asks: d.asks || [], teams: d.teams.map((t) => t.name),
});

export default function SettingsTab({ slug, token, data, apply, catalogue, active }) {
  const tt = useT();
  const router = useRouter();
  const { busy, said, run } = useAction();
  // Only what the host touched is held here; the rest follows the server.
  const [edits, setEdits] = useState({});
  const [saved, setSaved] = useState(false);
  useEffect(() => { if (!active) setSaved(false); }, [active]);
  const over = data.status === 'ended' || data.status === 'cancelled';
  const base = formOf(data);
  const form = { ...base, ...edits };
  const set = (change) => { setSaved(false); setEdits({ ...edits, ...change }); };
  const changed = Object.fromEntries(Object.entries(edits)
    .filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(base[k])));

  const choices = (key) => (catalogue?.[key === 'platform' ? 'platforms' : key] || [])
    .filter((c) => c.value !== 'ticket' || data.belongs_to?.kind === 'event')
    .map((c) => [c.value, LABELS[c.value] ? tt(...LABELS[c.value]) : c.label]);
  const choose = (field, key, name, what) => (
    <Field name={name} what={what}>
      <Chips value={form[field]} options={choices(key)} label={name} onChange={(v) => set({ [field]: v })} />
    </Field>
  );
  const yesNo = (field, name, what) => (
    <Field name={name} what={what}>
      <Chips value={form[field]} label={name} onChange={(v) => set({ [field]: v })}
        options={[[true, tt('crowd.host.yes', 'Yes')], [false, tt('crowd.host.no', 'No')]]} />
    </Field>
  );
  const setAsk = (at, change) => set({ asks: form.asks.map((a, i) => (i === at ? { ...a, ...change } : a)) });

  const save = (e) => {
    e.preventDefault();
    run(async () => {
      const next = await crowd(showPath(slug, 'manage/'), { method: 'PATCH', token, body: changed });
      apply(next);
      setEdits({});
      setSaved(true);
    }, 'save');
  };

  return (
    <form className={styles.wrap} onSubmit={save}>
      <fieldset className={styles.plain} disabled={over}>
        {over && <p className={styles.empty}>{tt('crowd.settings.over', 'This show is over, so its settings are fixed.')}</p>}
        <section className={styles.panel}>
          <h2 className={styles.h2}>{tt('crowd.settings.show', 'The show')}</h2>
          <label className={styles.field}>
            <span className={styles.strong}>{tt('crowd.page.showName', 'Name of the show')}</span>
            <input className={styles.input} value={form.name} maxLength={120} required onChange={(e) => set({ name: e.target.value })} />
          </label>
          {choose('access', 'access', tt('crowd.settings.access', 'Who can play'), tt('crowd.settings.accessWhat', 'Who is let in when they join.'))}
        </section>

        <section className={styles.panel}>
          <h2 className={styles.h2}>{tt('crowd.settings.stream', 'Your stream')}</h2>
          {choose('platform', 'platform', tt('crowd.settings.platform', 'Where you stream'), tt('crowd.settings.platformWhat', 'The stream graphic follows that platform’s rules.'))}
          <label className={styles.field}>
            <span className={styles.strong}>{tt('crowd.settings.link', 'Stream link')}</span>
            <span className={styles.muted}>{tt('crowd.settings.linkWhat', 'YouTube, Twitch or Kick. Phones can play it above the game.')}</span>
            <input className={styles.input} value={form.stream_url} maxLength={300} inputMode="url" onChange={(e) => set({ stream_url: e.target.value })} />
          </label>
          <label className={styles.field}>
            <span className={styles.strong}>{tt('crowd.settings.delay', 'Stream delay in seconds')}</span>
            <span className={styles.muted}>{tt('crowd.settings.delayWhat', 'Added to every answer window so viewers have time. 0 to 60.')}</span>
            <input className={styles.input} type="number" min="0" max="60" value={form.delay_ms / 1000}
              onChange={(e) => set({ delay_ms: Math.round((Number(e.target.value) || 0) * 1000) })} />
          </label>
        </section>

        <section className={styles.panel}>
          <h2 className={styles.h2}>{tt('crowd.settings.colours', 'Colours')}</h2>
          <p className={styles.muted}>{tt('crowd.settings.coloursWhat', 'Used on the stream graphic and on phones.')}</p>
          {active && <Preview data={data} colours={form.colours} />}
          <div className={styles.row}>
            {[['main', tt('crowd.settings.main', 'Main and first side')],
              ['second', tt('crowd.settings.second', 'Second side')],
              ['back', tt('crowd.settings.back', 'Background')]].map(([part, name]) => (
                <label key={part} className={styles.inline}>
                  <input type="color" className={styles.colour} value={form.colours[part] || OURS[part]}
                    onChange={(e) => set({ colours: { ...form.colours, [part]: e.target.value } })} />
                  <span>{name}</span>
                </label>
            ))}
          </div>
          <button type="button" className={styles.btn} onClick={() => set({ colours: {} })}>
            {tt('crowd.settings.ours', 'Use V-ENT colours')}
          </button>
        </section>

        <section className={styles.panel}>
          <h2 className={styles.h2}>{tt('crowd.settings.players', 'Players')}</h2>
          <Field name={tt('crowd.settings.groups', 'Groups')}
            what={tt('crowd.settings.groupsWhat', 'Two to six names, or none. Tug of war and the shoot-out need exactly two.')}>
            {form.teams.map((team, i) => (
              <div key={i} className={styles.answerRow}>
                <input className={styles.input} value={team} maxLength={30}
                  aria-label={tt('crowd.settings.groupName', 'Group {n}').replace('{n}', i + 1)}
                  onChange={(e) => set({ teams: form.teams.map((t, j) => (j === i ? e.target.value : t)) })} />
                <button type="button" className={styles.quiet} onClick={() => set({ teams: form.teams.filter((_, j) => j !== i) })}>
                  {tt('crowd.form.remove', 'Remove')}
                </button>
              </div>
            ))}
            {form.teams.length < 6 && (
              <button type="button" className={styles.btn}
                onClick={() => set({ teams: [...form.teams, ...(form.teams.length ? [''] : ['', ''])] })}>
                {tt('crowd.settings.addGroup', 'Add a group')}
              </button>
            )}
          </Field>
          {form.teams.length > 0 && choose('grouping', 'grouping', tt('crowd.settings.grouping', 'How players get a group'), tt('crowd.settings.groupingWhat', 'A side that gets too big is closed until it evens out.'))}
          {yesNo('hide_names', tt('crowd.settings.hide', 'Hide names'), tt('crowd.settings.hideWhat', 'Screens say Player 12. You still see the name here.'))}
          {choose('pictures', 'pictures', tt('crowd.settings.pictures', 'Pictures'), tt('crowd.settings.picturesWhat', 'Faces on the stream graphic.'))}
          {form.pictures === 'upload' && yesNo('review_pictures', tt('crowd.settings.review', 'Approve each picture'), tt('crowd.settings.reviewWhat', 'It shows only after you say yes.'))}
          {yesNo('show_last', tt('crowd.settings.last', 'Show who is last'), tt('crowd.settings.lastWhat', 'Names whoever is pulling or running least.'))}
        </section>

        <section className={styles.panel}>
          <h2 className={styles.h2}>{tt('crowd.settings.asks', 'What you ask players')}</h2>
          <p className={styles.muted}>{tt('crowd.settings.asksWhat', 'Up to 8. Ask when they join, or only if they win.')}</p>
          {form.asks.map((a, at) => (
            <div key={at} className={styles.inner}>
              <input className={styles.input} value={a.label} maxLength={80}
                aria-label={tt('crowd.settings.askLabel', 'What to ask')} placeholder={tt('crowd.settings.askLabel', 'What to ask')}
                onChange={(e) => setAsk(at, { label: e.target.value })} />
              <label className={styles.inline}>
                <span>{tt('crowd.settings.askKind', 'Answer type')}</span>
                <select className={styles.select} value={a.kind} onChange={(e) => setAsk(at, { kind: e.target.value })}>
                  <option value="text">{tt('crowd.ask.text', 'Text')}</option>
                  <option value="phone">{tt('crowd.ask.phone', 'Phone number')}</option>
                  <option value="number">{tt('crowd.ask.number', 'A number')}</option>
                  <option value="choice">{tt('crowd.ask.choice', 'One of a list')}</option>
                  <option value="checkbox">{tt('crowd.ask.checkbox', 'A yes or no')}</option>
                </select>
              </label>
              {a.kind === 'choice' && (
                <input className={styles.input} value={(a.options || []).join(',')}
                  aria-label={tt('crowd.settings.options', 'Options, separated by commas')}
                  placeholder={tt('crowd.settings.options', 'Options, separated by commas')}
                  onChange={(e) => setAsk(at, { options: e.target.value.split(',') })} />
              )}
              <Chips value={a.when || 'join'} label={tt('crowd.settings.askWhen', 'When to ask')} onChange={(v) => setAsk(at, { when: v })}
                options={[['join', tt('crowd.settings.onJoin', 'When they join')], ['win', tt('crowd.settings.onWin', 'Only if they win')]]} />
              <div className={styles.row}>
                <button type="button" className={styles.chip} aria-pressed={Boolean(a.required)} onClick={() => setAsk(at, { required: !a.required })}>
                  {tt('crowd.settings.required', 'Must be filled in')}
                </button>
                <button type="button" className={styles.quiet} onClick={() => set({ asks: form.asks.filter((_, i) => i !== at) })}>
                  {tt('crowd.form.remove', 'Remove')}
                </button>
              </div>
            </div>
          ))}
          {form.asks.length < 8 && (
            <button type="button" className={styles.btn} onClick={() => set({ asks: [...form.asks, { label: '', kind: 'text', when: 'join', required: true }] })}>
              {tt('crowd.settings.addAsk', 'Add a question for players')}
            </button>
          )}
        </section>
      </fieldset>

      <Problem text={said('save')} />
      {!over && (
        <div className={styles.saveBar}>
          <button type="submit" className={styles.goldBtn} disabled={busy || !Object.keys(changed).length}>
            {busy ? tt('crowd.host.saving', 'Saving...') : tt('crowd.settings.save', 'Save settings')}
          </button>
          {saved && <span className={styles.muted} role="status">{tt('crowd.settings.saved', 'Saved.')}</span>}
        </div>
      )}
      {data.status === 'draft' && (
        <div className={styles.row}>
          <AskFirst label={tt('crowd.settings.delete', 'Delete this show')} busy={busy}
            question={tt('crowd.settings.deleteAsk', 'Delete this show and its games?')}
            yes={tt('crowd.settings.deleteYes', 'Yes, delete it')}
            onYes={() => run(async () => {
              await crowd(showPath(slug, 'manage/'), { method: 'DELETE', token });
              router.push('/crowd-games');
            }, 'delete')} />
          <Problem text={said('delete')} />
        </div>
      )}
    </form>
  );
}
