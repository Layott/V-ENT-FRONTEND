'use client';

import { uploadHint } from '@/lib/uploadSpecs';
import { useState, useRef, useEffect, Suspense } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import AuthHeader from '@/components/auth-header/AuthHeader';
import generalStyles from '@/styles/auth/auth.module.css';
import styles from './onboarding.module.css';
import { takeNext } from '@/lib/safeNext';
import useGames from '@/hooks/useGames';
import { useT } from '@/i18n/LanguageProvider';
import { useTx } from '@/i18n/LanguageProvider';
import { COUNTRIES } from '@/constants/countries';
import { pinProblem, savePin } from '@/lib/walletPin';
import { apiMessage } from '@/lib/apiMessage';
const STEPS = [{
  id: 'profile',
  label: 'Profile'
}, {
  id: 'games',
  label: 'Games'
}, {
  id: 'region',
  label: 'Region'
}, {
  id: 'wallet',
  label: 'Wallet'
}, {
  id: 'done',
  label: 'Done'
}];
// The one country list, alphabetical, then Other (inbox 443).
const REGIONS = [...COUNTRIES, 'Other'];
const OnboardingContent = () => {
  const tx = useTx();
  const tt = useT();
  const {
    games: GAME_ROWS,
    gameTitles: GAME_CHOICES
  } = useGames();
  const router = useRouter();
  const {
    data: session
  } = useSession();
  const [step, setStep] = useState(0);
  const [handle, setHandle] = useState(session?.user?.username || session?.user?.name || '');
  const [avatarPreview, setAvatarPreview] = useState(null);
  const [avatarFile, setAvatarFile] = useState(null);
  const [pin, setPin] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [pinSaved, setPinSaved] = useState(false);
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);
  const [games, setGames] = useState([]);
  const [region, setRegion] = useState('');
  const [city, setCity] = useState('');
  const avatarInputRef = useRef(null);
  // The account's own name, once the session has answered. useState above runs
  // on the first render, before useSession has the user, so the box started
  // empty and finishing kept nothing (walk of 4 December 2026). Never over what
  // the person has already typed.
  const sessionName = session?.user?.username || '';
  useEffect(() => {
    if (sessionName) setHandle(h => h || sessionName);
  }, [sessionName]);
  const isLast = step === STEPS.length - 1;
  const goNext = () => setStep(s => Math.min(STEPS.length - 1, s + 1));
  const goBack = () => setStep(s => Math.max(0, s - 1));
  const token = session?.user?.sessionToken;
  const call = async (path, body, isForm = false) => {
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}${path}`, {
      method: 'POST',
      headers: isForm ? {
        Authorization: `Bearer ${token}`
      } : {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: isForm ? body : JSON.stringify(body)
    });
    let data = null;
    try {
      data = await res.json();
    } catch {}
    if (data?.status !== 'success') throw data || {};
    return data;
  };

  // The wallet step's Continue. A PIN typed here is set on the wallet there and
  // then, so a mistake is shown on the step it belongs to. Both boxes empty
  // means "later", which is what the hint has always promised.
  //
  // Until 4 December 2026 the four boxes were plain divs with aria-hidden: they
  // looked like an input and took no keypress (the CEO typed a PIN into them
  // and nothing showed, inbox 624).
  const continueFromWallet = async () => {
    setProblem('');
    if (!pin && !pinConfirm) {
      goNext();
      return;
    }
    // One rule and one door for the PIN, shared with settings and /wallets/pin
    // (src/lib/walletPin.js, inbox 636).
    const wrong = pinProblem(tt, {
      changing: false,
      newPin: pin,
      confirmPin: pinConfirm
    });
    if (wrong) {
      setProblem(wrong);
      return;
    }
    setSaving(true);
    try {
      const saved = await savePin(token, {
        newPin: pin
      });
      if (saved?.status !== 'success') throw saved;
      setPinSaved(true);
      setPin('');
      setPinConfirm('');
      goNext();
    } catch (data) {
      setProblem(apiMessage(tt, data, "api.couldNotUpdateYourWallet", "Could not update your wallet PIN."));
    } finally {
      setSaving(false);
    }
  };

  // Everything else is saved when the person finishes, through the same doors
  // the profile editor uses. Until 4 December 2026 this wrote only to
  // localStorage ("onboarding must work in mock mode with no backend"), so the
  // handle, the games, the region and the photo never reached the account.
  const saveToAccount = async () => {
    const current = (session?.user?.username || '').replace(/^@/, '');
    const wanted = (handle || '').trim().replace(/^@/, '');
    const fd = new FormData();
    let any = false;
    if (wanted && wanted !== current) {
      fd.append('username', wanted);
      any = true;
    }
    if (region && region !== 'Other') {
      fd.append('country', region);
      any = true;
    }
    if (city.trim()) {
      fd.append('state', city.trim());
      any = true;
    }
    if (any) await call('/auth/edit-profile-info/', fd, true);
    if (avatarFile) {
      const af = new FormData();
      af.append('profile_picture', avatarFile);
      await call('/auth/upload-avatar/', af, true);
    }
    const picked = games.map(title => GAME_ROWS.find(g => (g.game_title || g.name) === title)).filter(Boolean).map(g => ({
      game_id: g.game_id ?? g.id,
      gamertag: '',
      is_main: false
    })).filter(g => g.game_id != null);
    if (picked.length > 0) {
      picked[0].is_main = true;
      await call('/auth/update-favorite-games/', {
        games: picked
      });
    }
  };
  const finish = async () => {
    setProblem('');
    if (token) {
      setSaving(true);
      try {
        await saveToAccount();
      } catch (data) {
        setSaving(false);
        setProblem(apiMessage(tt, data, "api.couldNotSaveProfile", "Could not save your profile. Try again, or change it later from your profile."));
        return;
      }
      setSaving(false);
    }
    try {
      localStorage.setItem('onboarding', JSON.stringify({
        handle,
        games,
        region,
        city,
        completed: true
      }));
      localStorage.removeItem('needsOnboarding');
    } catch {}
    // Back to what they signed up for, when they came from an invitation.
    router.push(takeNext() || '/home');
  };
  const handleAvatar = file => {
    if (!file) return;
    const reader = new FileReader();
    setAvatarFile(file);
    reader.onload = e => setAvatarPreview(e.target.result);
    reader.readAsDataURL(file);
  };
  const toggleGame = name => {
    setGames(prev => {
      if (prev.includes(name)) return prev.filter(g => g !== name);
      if (prev.length >= 15) return prev;
      return [...prev, name];
    });
  };
  const initials = (handle || 'V').split(' ').slice(0, 2).map(w => w[0] || '').join('').toUpperCase();
  return <div className={generalStyles.pageContainer}>
      <header className={generalStyles.pageHeader}>
        <AuthHeader />
      </header>

      <main className={generalStyles.mainContainer}>
        <div className={`${generalStyles.formContainer} ${styles.wizard}`}>
          {/* Progress stepper */}
          <div className={styles.stepper} role="tablist" aria-label={tt("ui.onboarding.steps.3bd1", "Onboarding steps")}>
            {STEPS.map((s, i) => <div key={s.id} className={styles.stepItem}>
                <div className={`${styles.stepDot} ${i === step ? styles.stepDotActive : ''} ${i < step ? styles.stepDotDone : ''}`}>
                  {i < step ? <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><polyline points="20 6 9 17 4 12" /></svg> : i + 1}
                </div>
                <span className={`${styles.stepLabel} ${i === step ? styles.stepLabelActive : ''}`}>{tx(s.label)}</span>
              </div>)}
          </div>

          {/* STEP 1 - Profile */}
          {step === 0 && <section className={styles.stepBody}>
              <h1 className={styles.stepTitle}>{tt("ui.welcome.v.ent.b1eb", "Welcome to V-ENT")}</h1>
              <p className={styles.stepSub}>{tt("ui.let's.set.up.profile.9684", "Let's set up your profile. You can skip anything and change it later.")}</p>

              <div className={styles.avatarRow}>
                <div className={styles.avatarCircle}>
                  {avatarPreview ? <img src={avatarPreview} alt={tt("ui.avatar.preview.9d0a", "Avatar preview")} /> : <span>{initials}</span>}
                </div>
                <div>
                  <button type="button" className={`btn quietBTN ${styles.smallBtn}`} onClick={() => avatarInputRef.current?.click()}>
                    {tt("ui.upload.photo.69ab", "Upload photo")}
                  </button>
                  <p className={styles.hint}>{uploadHint(tt, 'avatar')}</p>
                  <input ref={avatarInputRef} type="file" accept="image/*" className={styles.hiddenInput} onChange={e => handleAvatar(e.target.files?.[0])} />
                </div>
              </div>

              <div className={styles.field}>
                <label className={styles.label} htmlFor="handle">{tt("ui.handle.56b7", "Your handle")}</label>
                <input id="handle" className={styles.input} type="text" value={handle} onChange={e => setHandle(e.target.value)} aria-describedby="handle-help" />
                <span id="handle-help" className={styles.hint}>{tt('onboarding.handleHelp', 'The name people see, for example ada_plays.')}</span>
              </div>
            </section>}

          {/* STEP 2 - Favorite games */}
          {step === 1 && <section className={styles.stepBody}>
              <h1 className={styles.stepTitle}>{tt("ui.pick.favorite.games.6b24", "Pick your favorite games")}</h1>
              <p className={styles.stepSub}>{tt("ui.we'll.use.these.surface.512c", "We'll use these to surface the right tournaments. Choose as many as you like.")}</p>

              <div className={styles.gameGrid}>
                {GAME_CHOICES.map(g => {
              const on = games.includes(g);
              return <button type="button" key={g} className={`${styles.gameChip} ${on ? styles.gameChipOn : ''}`} onClick={() => toggleGame(g)} aria-pressed={on}>
                      {on && <svg className={styles.gameCheck} width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><polyline points="20 6 9 17 4 12" /></svg>}
                      {g}
                    </button>;
            })}
              </div>
              <p className={styles.hint}>{games.length} {tt("ui.selected.835f", "selected")}</p>
            </section>}

          {/* STEP 3 - Region */}
          {step === 2 && <section className={styles.stepBody}>
              <h1 className={styles.stepTitle}>{tt("ui.where.playing.from.799f", "Where are you playing from?")}</h1>
              <p className={styles.stepSub}>{tt("ui.helps.us.match.local.3013", "Helps us match you with local events and payment options.")}</p>

              <div className={styles.field}>
                <label className={styles.label} htmlFor="region">{tt("ui.country.region.e9ff", "Country / Region")}</label>
                <select id="region" className={styles.select} value={region} onChange={e => setRegion(e.target.value)}>
                  <option value="">{tt("ui.select.region.08c8", "Select your region")}</option>
                  {REGIONS.map(r => <option key={r} value={r}>{r}</option>)}
                </select>
              </div>

              <div className={styles.field}>
                <label className={styles.label} htmlFor="city">{tt("ui.state.city.optional.d14f", "State / City (optional)")}</label>
                <input id="city" className={styles.input} type="text" placeholder={tt("ui.e.g.lagos.81a0", "e.g. Lagos")} value={city} onChange={e => setCity(e.target.value)} />
              </div>
            </section>}

          {/* STEP 4 - Wallet + PIN intro */}
          {step === 3 && <section className={styles.stepBody}>
              <h1 className={styles.stepTitle}>{tt("ui.vent.coins.wallet.b6d6", "Your VENT COINS wallet")}</h1>
              <p className={styles.stepSub}>
                {tt("ui.vent.coins.vc.app.974a", "VENT COINS (VC) are the in-app currency for entry fees, prizes, and payouts.")}
                <strong> {tt("ui.ngn.vc.f0cb", "₦1,000 = 1 VC.")}</strong>
              </p>

              <div className={styles.walletCard}>
                <div className={styles.walletHead}>{tt("ui.starting.balance.7d54", "Starting balance")}</div>
                <div className={styles.walletAmount}>
                  <span className={styles.coinDot} />
                  {tt("onboarding.startingZero", "0 VC")}
                </div>
                <p className={styles.walletNote}>{tt("ui.top.up.any.time.4e2d", "Top up any time from your wallet to register for paid tournaments.")}</p>
              </div>

              <div className={styles.pinBlock}>
                <div className={styles.pinRow}>
                  <div className={styles.field}>
                    <label className={styles.label} htmlFor="onboardingPin">{tt("ui.wallet.pin.2cdf", "Wallet PIN")}</label>
                    <input id="onboardingPin" className={`${styles.input} ${styles.pinInput}`} type="password" inputMode="numeric" autoComplete="new-password" maxLength={4} placeholder="••••" value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))} />
                  </div>
                  <div className={styles.field}>
                    <label className={styles.label} htmlFor="onboardingPinConfirm">{tt("ui.confirm.pin.96b3", "Confirm PIN")}</label>
                    <input id="onboardingPinConfirm" className={`${styles.input} ${styles.pinInput}`} type="password" inputMode="numeric" autoComplete="new-password" maxLength={4} placeholder="••••" value={pinConfirm} onChange={e => setPinConfirm(e.target.value.replace(/\D/g, '').slice(0, 4))} />
                  </div>
                </div>
                <p className={styles.hint}>{tt("onboarding.pinHint", "Four digits you type to approve a payment. Leave both empty to set it later in your wallet.")}</p>
              </div>
            </section>}

          {/* STEP 5 - Done */}
          {step === 4 && <section className={styles.stepBody}>
              <div className={styles.doneIcon}>
                <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="20 6 9 17 4 12" /></svg>
              </div>
              <h1 className={styles.stepTitle}>{tt("ui.you're.all.set.0efc", "You're all set")}</h1>
              <p className={styles.stepSub}>{tt("ui.here's.what.we've.got.4d01", "Here's what we've got. You can change any of it from your profile and wallet.")}</p>

              <ul className={styles.recap}>
                <li><span>{tt("ui.handle.c039", "Handle")}</span><strong>{handle ? `@${handle.replace(/^@/, '')}` : tx("Not set")}</strong></li>
                <li><span>{tt("ui.favorite.games.84cc", "Favorite games")}</span><strong>{games.length > 0 ? games.join(', ') : tx("None yet")}</strong></li>
                <li><span>{tt("ui.region.0f21", "Region")}</span><strong>{region || tx("Not set")}{city ? ` · ${city}` : ''}</strong></li>
                <li><span>{tt("ui.wallet.pin.2cdf", "Wallet PIN")}</span><strong>{pinSaved ? tt("onboarding.pinSet", "Set") : tt("ui.set.up.later.6a3a", "Set up later")}</strong></li>
              </ul>
            </section>}

          {problem && <p className={styles.problem} role="alert">{problem}</p>}

          {/* Controls */}
          <div className={styles.controls}>
            <div className={styles.controlsLeft}>
              {step > 0 && <button type="button" className={styles.ghostBtn} onClick={goBack}>{tt("ui.back.b52b", "Back")}</button>}
            </div>
            <div className={styles.controlsRight}>
              {!isLast && <button type="button" className={styles.ghostBtn} onClick={step === STEPS.length - 2 ? finish : goNext}>
                  {tt("ui.skip.3da4", "Skip")}
                </button>}
              {isLast ? <button type="button" className={`btn ${styles.primaryBtn}`} onClick={finish} disabled={saving}>
                  {tt("ui.go.dashboard.e5fa", "Go to dashboard")}
                </button> : <button type="button" className={`btn ${styles.primaryBtn}`} onClick={step === 3 ? continueFromWallet : goNext} disabled={saving}>
                  {tt("ui.continue.2e02", "Continue")}
                </button>}
            </div>
          </div>
        </div>
      </main>
    </div>;
};
const Onboarding = () => {
  const tt = useT();
  return <Suspense fallback={<div style={{
    minHeight: '100vh',
    backgroundColor: '#131316',
    color: '#A7A6A6',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center'
  }}>
      {tt("ui.loading.33ce", "Loading…")}
    </div>}>
    <OnboardingContent />
  </Suspense>;
};
export default Onboarding;