'use client';

// Entry fee, who pays the prizes, the coins put aside, winners and the draw.
// Shown only when paid games or prize draws are switched on.
import { useEffect, useState } from 'react';
import { sponsorUrl } from '@/lib/crowd/address';
import { crowd, showPath } from '@/lib/crowd/api';
import { formatNumber } from '@/lib/datetime';
import useLiveData from '@/lib/useLiveData';
import PayShortfall, { peekResume, takeResume } from '@/components/pay/PayShortfall';
import { kindName } from '@/components/crowd/words';
import { useT } from '@/i18n/LanguageProvider';
import { AskFirst, Chips, CopyLine, Field, Problem, useAction } from './ui';
import styles from './host.module.css';
import PinInput from '@/components/pin-input/PinInput';

const coins = (tt, n) => tt('crowd.money.vc', '{n} VC').replace('{n}', formatNumber(Number(n || 0)));

const formOf = (money) => ({
  fee_vc: String(money.fee_vc || 0), fee_bearer: money.fee_bearer || 'organiser',
  funded_by: money.funded_by || 'host', sponsor_name: money.sponsor_name || '', sponsor_url: money.sponsor_url || '',
});

export default function MoneyTab({ slug, token, data, apply, paid, active }) {
  const tt = useT();
  const money = data.money || {};
  const over = data.status === 'ended' || data.status === 'cancelled';
  const { busy, code, said, run } = useAction();
  // Only what the host touched is held here, so a sponsor's name that arrived
  // meanwhile is never sent back over.
  const [edits, setEdits] = useState({});
  const base = formOf(money);
  const form = { ...base, ...edits };
  const [pin, setPin] = useState('');
  const [walletKey, setWalletKey] = useState(0);
  // Back from the card page: the site's own check (PaystackReturn) confirms the
  // payment and says how it went, then the wallet is read again here.
  const [returning, setReturning] = useState(() => {
    const kept = peekResume();
    return kept?.door === 'crowd-hold' && kept.slug === slug;
  });
  useEffect(() => {
    if (!returning) return undefined;
    const done = () => { takeResume(); setReturning(false); };
    window.addEventListener('vent:wallet-changed', done);
    const late = setTimeout(done, 10000);
    return () => { window.removeEventListener('vent:wallet-changed', done); clearTimeout(late); };
  }, [returning]);
  const draws = useLiveData(({ signal }) => crowd(showPath(slug, 'draws/'), { signal }),
    [slug], { interval: 10000, enabled: active && data.status !== 'draft' });
  const reload = async () => apply(await crowd(showPath(slug, 'manage/'), { token }));
  const set = (change) => setEdits({ ...edits, ...change });

  const save = (e) => {
    e.preventDefault();
    // Only what this form changed: the rest may be locked.
    const body = Object.fromEntries(Object.entries(edits).filter(([k, v]) => v !== base[k]));
    if ('fee_vc' in body) body.fee_vc = Number(body.fee_vc) || 0;
    run(async () => {
      apply(await crowd(showPath(slug, 'manage/'), { method: 'PATCH', token, body }));
      setEdits({});
    }, 'save');
  };
  const hold = async (e) => {
    e.preventDefault();
    const ok = await run(async () => {
      await crowd(showPath(slug, 'prizes/hold/'), { token, body: { pin } });
      await reload();
    }, 'hold');
    // A short wallet: ask the card panel to look again.
    if (!ok) setWalletKey((k) => k + 1);
    else setPin('');
  };

  const totals = [
    [tt('crowd.money.prizes', 'Coin prizes'), money.prizes_total_vc],
    [tt('crowd.money.held', 'Put aside'), money.held_vc],
    [tt('crowd.money.takings', 'Entry fees in'), money.takings_vc],
    [tt('crowd.money.fee', 'V-ENT fee'), money.fee_taken_vc],
    [tt('crowd.money.paidOut', 'Paid to winners'), money.paid_out_vc],
    [tt('crowd.money.refunded', 'Refunded'), money.refunded_vc],
  ];
  const prized = data.games.filter((g) => g.prizes?.length);

  return (
    <>
      {!over && (
        <form className={styles.panel} onSubmit={save}>
          <h2 className={styles.h2}>{tt('crowd.money.title', 'Entry and prizes')}</h2>
          {paid && (
            <>
              <label className={styles.field}>
                <span className={styles.strong}>{tt('crowd.money.entry', 'Entry fee in VC')}</span>
                <span className={styles.muted}>{tt('crowd.money.entryWhat', '0 is free. Players need an account and must be 18 or over to pay.')}</span>
                <input className={styles.input} type="number" min="0" step="1" value={form.fee_vc} onChange={(e) => set({ fee_vc: e.target.value })} />
              </label>
              {Number(form.fee_vc) > 0 && (
                <Field name={tt('crowd.money.bearer', 'Who pays the V-ENT fee')}>
                  <Chips value={form.fee_bearer} label={tt('crowd.money.bearer', 'Who pays the V-ENT fee')} onChange={(v) => set({ fee_bearer: v })}
                    options={[['organiser', tt('crowd.money.bearerMe', 'You, out of the entry fee')], ['player', tt('crowd.money.bearerPlayer', 'The player, on top')]]} />
                  {form.fee_bearer === 'player' && (
                    <span className={styles.muted}>{tt('crowd.money.bearerWhole', 'The player pays the whole coins of it. What is left under one coin comes out of your entry fee.')}</span>
                  )}
                </Field>
              )}
              <Field name={tt('crowd.money.funded', 'Who pays the prizes')}>
                <Chips value={form.funded_by} label={tt('crowd.money.funded', 'Who pays the prizes')} onChange={(v) => set({ funded_by: v })}
                  options={[['host', tt('crowd.money.byYou', 'You')], ['sponsor', tt('crowd.money.bySponsor', 'A sponsor')], ['entries', tt('crowd.money.byEntries', 'Entry fees')]]} />
              </Field>
            </>
          )}
          <label className={styles.field}>
            <span className={styles.strong}>{tt('crowd.money.sponsorName', 'Sponsor name')}</span>
            <input className={styles.input} value={form.sponsor_name} maxLength={60} onChange={(e) => set({ sponsor_name: e.target.value })} />
          </label>
          <label className={styles.field}>
            <span className={styles.strong}>{tt('crowd.money.sponsorUrl', 'Sponsor link')}</span>
            <input className={styles.input} value={form.sponsor_url} maxLength={300} inputMode="url" onChange={(e) => set({ sponsor_url: e.target.value })} />
          </label>
          <p className={styles.muted}>{tt('crowd.money.prizeWhere', 'Set each prize on its game, under Games.')}</p>
          <button type="submit" className={styles.goldBtn} disabled={busy}>
            {busy ? tt('crowd.host.saving', 'Saving...') : tt('crowd.money.save', 'Save')}
          </button>
          <Problem text={said('save')} />
        </form>
      )}

      {money.funded_by === 'sponsor' && !over && <SponsorLink slug={slug} money={money} />}

      {!over && money.needs_hold && money.funded_by !== 'sponsor' && (
        <form className={styles.panel} onSubmit={hold}>
          <h2 className={styles.h2}>{tt('crowd.money.holdTitle', 'Put the prize coins aside')}</h2>
          <p className={styles.muted}>
            {tt('crowd.money.holdWhat', '{n} leaves your wallet now and is held, so winners are always paid. What is not won comes back.')
              .replace('{n}', coins(tt, money.prizes_total_vc))}
          </p>
          <label className={styles.field}>
            <span className={styles.strong}>{tt('crowd.money.pin', 'Wallet PIN')}</span>
            <PinInput className={styles.input} maxLength={6} value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} />
          </label>
          {!returning && (
            <PayShortfall key={walletKey} needVc={Number(money.prizes_total_vc || 0)} purpose="game" token={token}
              resume={{ door: 'crowd-hold', slug }} onPaid={() => takeResume()} />
          )}
          {code === 'INSUFFICIENT_BALANCE' && <p className={styles.muted}>{tt('crowd.money.short', 'Your wallet is short. Pay the difference by card above, then press again.')}</p>}
          <button type="submit" className={styles.goldBtn} disabled={busy || pin.length < 4}>
            {busy ? tt('crowd.run.working', 'Working...') : tt('crowd.money.hold', 'Put {n} aside').replace('{n}', coins(tt, money.prizes_total_vc))}
          </button>
          <Problem text={said('hold')} />
        </form>
      )}

      {data.status === 'draft' && Number(money.held_vc) > 0 && (
        <div className={styles.row}>
          <AskFirst label={tt('crowd.money.takeBack', 'Take the prize coins back')} busy={busy}
            question={tt('crowd.money.takeBackAsk', 'Give {n} back to whoever put it aside? The show cannot go live until it is held again.')
              .replace('{n}', coins(tt, money.held_vc))}
            yes={tt('crowd.money.takeBackYes', 'Yes, give it back')}
            onYes={() => run(async () => {
              await crowd(showPath(slug, 'prizes/hold/'), { method: 'DELETE', token });
              await reload();
            }, 'back')} />
          <Problem text={said('back')} />
        </div>
      )}

      <section className={styles.panel}>
        <h2 className={styles.h2}>{tt('crowd.money.sums', 'The money so far')}</h2>
        <dl className={styles.sums}>
          {totals.map(([name, value]) => (
            <div key={name}><dt>{name}</dt><dd>{coins(tt, value)}</dd></div>
          ))}
        </dl>
      </section>

      <section className={styles.panel}>
        <h2 className={styles.h2}>{tt('crowd.money.winners', 'Prizes and winners')}</h2>
        {prized.length === 0 && <p className={styles.empty}>{tt('crowd.money.noPrizes', 'No game has a prize yet.')}</p>}
        {prized.map((g) => (
          <div key={g.id} className={styles.inner}>
            <span className={styles.strong}>{g.title || kindName(tt, g.kind)}</span>
            {g.fingerprint && (
              <>
                <span className={styles.muted}>{tt('crowd.money.locked', 'Entry list locked. This fingerprint is published before the draw.')}</span>
                <code className={styles.address}>{g.fingerprint}</code>
              </>
            )}
            {g.prizes.map((p) => (
              <div key={p.id} className={styles.row}>
                <span>
                  {tt('crowd.money.place', 'Place {n}').replace('{n}', p.place)}
                  {p.what ? ` · ${p.what}` : ''}
                  {Number(p.coins) > 0 ? ` · ${coins(tt, p.coins)}` : ''}
                  {Number(p.share) > 0 ? ` · ${tt('crowd.money.percent', '{n}% of entry fees').replace('{n}', p.share)}` : ''}
                </span>
                {p.winners?.length > 0 && <span className={styles.goldTag}>
                    {p.winners.map((w) => w.name).join(', ')}
                    {/* What a share of the fees came to, each, once it is paid. */}
                    {Number(p.share) > 0 && p.each != null ? ` · ${coins(tt, p.each)}` : ''}
                  </span>}
                {p.winners?.length > 0 && p.what && !p.handed && (
                  <button type="button" className={styles.btn} disabled={busy}
                    onClick={() => run(async () => {
                      await crowd(showPath(slug, `prizes/${p.id}/`), { token, body: { do: 'handed' } });
                      await reload();
                    }, `prize${p.id}`)}>
                    {tt('crowd.money.handed', 'I have given this')}
                  </button>
                )}
                {p.handed && <span className={styles.tag}>{tt('crowd.money.given', 'Given')}</span>}
                <Problem text={said(`prize${p.id}`)} />
              </div>
            ))}
          </div>
        ))}
        {(draws.data || []).filter((d) => d.value).map((d, i) => (
          <div key={i} className={styles.inner}>
            <span className={styles.strong}>{tt('crowd.money.draw', 'Draw result: {names}').replace('{names}', (d.winners || []).map((w) => w.name || w).join(', '))}</span>
            <span className={styles.muted}>{d.how}</span>
            <code className={styles.address}>{d.fingerprint}</code>
            <code className={styles.address}>{d.value}</code>
          </div>
        ))}
      </section>

      {!over && (
        <div className={styles.row}>
          <AskFirst label={tt('crowd.money.cancel', 'Cancel the show')} busy={busy}
            question={tt('crowd.money.cancelAsk', 'Cancel the show? Every entry fee and prize held goes back.')}
            yes={tt('crowd.money.cancelYes', 'Yes, cancel it')}
            onYes={() => run(async () => apply(await crowd(showPath(slug, 'status/'), { token, body: { to: 'cancelled' } })), 'cancel')} />
          <Problem text={said('cancel')} />
        </div>
      )}
    </>
  );
}

function SponsorLink({ slug, money }) {
  const tt = useT();
  return (
    <section className={styles.panel}>
      <h2 className={styles.h2}>{tt('crowd.money.sponsorTitle', 'Your sponsor pays here')}</h2>
      {money.sponsor_paid_by
        ? <p className={styles.muted}>{tt('crowd.money.sponsorPaid', 'Paid by {name}.').replace('{name}', money.sponsor_paid_by)}</p>
        : <p className={styles.muted}>{tt('crowd.money.sponsorWhat', 'Send them this link. The prize coins are held when they pay.')}</p>}
      <CopyLine name={tt('crowd.money.sponsorPage', 'Sponsor page')} value={sponsorUrl(slug)} />
    </section>
  );
}
