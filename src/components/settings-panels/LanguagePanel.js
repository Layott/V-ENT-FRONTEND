'use client';

import { useCurrency } from '@/lib/money';
import RateSource from '@/components/rate-source/RateSource';
import InfoTip from '@/components/info-tip/InfoTip';
import { useState, useEffect, useMemo } from 'react';
import shared from './settingsShared.module.css';
import { useLanguage } from '@/i18n/LanguageProvider';
import { useWalkthrough } from '@/components/walkthrough/WalkthroughProvider';
import { useT } from '@/i18n/LanguageProvider';
import { useTx } from '@/i18n/LanguageProvider';
import { timezoneGroups, detectedTimezone } from '@/lib/timezones';

// Three languages, and every one of them actually translates the interface.
// Yoruba, Igbo, Hausa and Nigerian Pidgin were in this list with nothing behind
// them: choosing one changed a stored string and not a single word on screen,
// which is worse than not offering them. They come back when there are
// translations to serve.

// Every zone, grouped and labelled with its offset. This was eleven
// hand-typed entries, so a reader in Abidjan, Kinshasa, Casablanca, Dhaka or
// Sao Paulo could not say where they were - on a platform whose whole point is
// that everybody sees their own clock. See src/lib/timezones.js.
// The VALUES here are what `DATE_ORDER` in src/lib/datetime.js looks itself
// up by. They used to be 'DMY', 'MDY', 'YMD' and 'long' while that table is
// keyed on 'DD/MM/YYYY', 'MM/DD/YYYY' and 'YYYY-MM-DD', so every lookup missed
// and the setting saved a value that changed nothing on any screen. The exact
// class this panel was reported for in the first place: a control that stores
// an answer and does nothing with it.
//
// '' is the real default and means "the reader's own language decides", which
// is what every date did before this setting existed.
const DATE_FORMATS = [{
  v: '',
  label: '23 Apr 2026 (follow my language)'
}, {
  v: 'DD/MM/YYYY',
  label: 'DD/MM/YYYY (e.g. 23/04/2026)'
}, {
  v: 'MM/DD/YYYY',
  label: 'MM/DD/YYYY (e.g. 04/23/2026)'
}, {
  v: 'YYYY-MM-DD',
  label: 'YYYY-MM-DD (e.g. 2026-04-23)'
}];
const LanguagePanel = ({
  language,
  timezone,
  dateFormat,
  onSave
}) => {
  const tx = useTx();
  const tt = useT();
  // The provider owns the language: setting it re-renders the app straight
  // away and writes the choice to the account, so there is no save button to
  // press and no reload to wait for.
  const {
    language: current,
    setLanguage,
    languages,
    t
  } = useLanguage();
  const {
    start: startWalkthrough
  } = useWalkthrough();
  const [lang, setLang] = useState(current || language || 'en');
  // The browser's guess, not Lagos, when nothing is saved. Defaulting a
  // Ghanaian visitor to Nigeria is the same fault as the shortlist.
  const [tz, setTz] = useState(timezone || detectedTimezone() || 'UTC');
  const [df, setDf] = useState(dateFormat || '');
  useEffect(() => {
    setLang(current || language || 'en');
    setTz(timezone || detectedTimezone() || 'UTC');
    setDf(dateFormat || '');
  }, [current, language, timezone, dateFormat]);

  // Rebuilt only when the saved zone changes: offsets are computed per zone
  // and there are four hundred of them, so doing it every render is real work
  // for no reason.
  const tzGroups = useMemo(
    () => timezoneGroups({ pinned: [tz, detectedTimezone()].filter(Boolean) }),
    [tz],
  );
  const {
    rates,
    preferred,
    choose
  } = useCurrency();
  const persist = async next => {
    await onSave?.(next);
  };
  return <div className={shared.formStack}>
      <div className={shared.card}>
        <h3 className={shared.cardTitle}>{t('settings.language')}</h3>
        <p className={shared.cardSub}>{t('settings.languageBlurb')}</p>

        <div className={shared.formGroup}>
          <label className={shared.formLabel} htmlFor="lang">{t('settings.displayLanguage')}</label>
          <select id="lang" className={shared.formSelect} value={lang} onChange={e => {
          const v = e.target.value;
          setLang(v);
          setLanguage(v); // the interface changes on this line
          persist({
            language: v
          }); // and the panel's own save keeps its contract
        }}>
            {languages.map(l => <option key={l.code} value={l.code}>
                {l.native === l.label ? l.label : `${tx(l.label)} - ${l.native}`}
              </option>)}
          </select>
        </div>
      </div>

      {/* Which money prices are read in. A preference only: everything is
          still settled in naira, and the page says so rather than implying a
          converted figure is what gets charged.

          The only currency picker, and it saves to the ACCOUNT. There were two:
          this one kept its answer in the browser, where the account's own
          default (naira) overwrote it on the next page, so nobody signed in
          ever saw a converted price; the other offered three currencies and
          always opened on VENT COINS whatever was saved (30 December 2026). */}
      {rates && rates.length > 0 && <div className={shared.card}>
          <h3 className={shared.cardTitle}>{t('settings.currency')}</h3>
          <p className={shared.cardSub}>{tt('settings.currencyOnlyBlurb', 'You pay in VENT COINS or naira. This also shows what a price is worth in another currency.')}</p>
          <div className={shared.formGroup}>
            <label className={shared.formLabel} htmlFor="currency">{t('settings.showPricesIn')}</label>
            <select id="currency" className={shared.formSelect} value={preferred && preferred !== 'NGN' ? preferred : ''} onChange={e => {
            const v = e.target.value;
            choose(v || null);
            persist({ currency: v || 'NGN' });
          }}>
              <option value="">{t('settings.currencyAsListed')}</option>
              {rates.filter(c => c.code !== 'NGN').map(c => <option key={c.code} value={c.code}>{c.code} - {c.name}</option>)}
            </select>
          </div>
          <RateSource className={shared.cardSub} />
        </div>}

      <div className={shared.card}>
        <h3 className={shared.cardTitle}>{t('settings.walkthroughTitle')}</h3>
        <p className={shared.cardSub}>{t('settings.walkthroughBlurb')}</p>
        <div className={shared.formFooter}>
          <button type="button" className={`${shared.btn} ${shared.ghostBTN}`} onClick={() => startWalkthrough()}>
            {t('settings.walkthroughReplay')}
          </button>
        </div>
      </div>

      <div className={shared.card}>
        <h3 className={shared.cardTitle}>{tt('settings.timeTitle', 'Time and dates')}</h3>
        <p className={shared.cardSub}>{tt('settings.timeBlurb', 'How times and dates are shown to you across V-ENT.')}</p>
        <div className={shared.formGroup}>
          <label className={shared.formLabel} htmlFor="tz"><span className="fieldLabelRow">{tt("ui.timezone.d1f7", "Timezone")} <InfoTip id="timezone" /></span></label>
          <select id="tz" className={shared.formSelect} value={tz} onChange={e => {
          const v = e.target.value;
          setTz(v);
          persist({
            timezone: v
          });
        }}>
            {tzGroups.map(g => <optgroup key={g.region} label={g.region === 'Yours' ? tt('settings.tzYours', 'Yours') : g.region}>
                {g.zones.map(z => <option key={`${g.region}_${z.id}`} value={z.id}>{z.label}</option>)}
              </optgroup>)}
          </select>
        </div>

        <div className={shared.formGroup}>
          <label className={shared.formLabel} htmlFor="df"><span className="fieldLabelRow">{tt("ui.date.format.94ee", "Date format")} <InfoTip id="dateFormat" /></span></label>
          <select id="df" className={shared.formSelect} value={df} onChange={e => {
          const v = e.target.value;
          setDf(v);
          persist({
            date_format: v
          });
        }}>
            {DATE_FORMATS.map(f => <option key={f.v} value={f.v}>{tx(f.label)}</option>)}
          </select>
        </div>
      </div>
    </div>;
};
export default LanguagePanel;