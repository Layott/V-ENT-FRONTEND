'use client';

// The one way in, behind /login and /signup (R92, inbox 722).
//
// First the ways: Google, email, then any community that is switched on. An
// email address is then asked about once, and the answer decides whether the
// next thing is a password or a new account, so nobody has to know in advance
// whether they have one.

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { getSession, signIn } from 'next-auth/react';
import { FaRegEyeSlash } from 'react-icons/fa';
import { MdArrowBack, MdMailOutline, MdOutlineRemoveRedEye } from 'react-icons/md';
import { VENT } from '@/app/api/auth/[...nextauth]/route';
import AuthHeader from '@/components/auth-header/AuthHeader';
import AuthProviders, { LastUsed } from '@/components/auth-providers/AuthProviders';
import BotTrap from '@/components/bot-trap/BotTrap';
import MessageSnackbar from '@/components/Snackbar/MessageSnackbar';
import { useT } from '@/i18n/LanguageProvider';
import { apiMessage } from '@/lib/apiMessage';
import { useBotChallenge } from '@/lib/botChallenge';
import { useViewer } from '@/lib/gating';
import { lastWay, rememberWay } from '@/lib/lastWay';
import { rememberNext, safeNext, takeNext } from '@/lib/safeNext';
import { signInReason } from '@/lib/signInReason';
import { rememberSignup } from '@/lib/signupRecord';
import CodeStep from './CodeStep';
import PasswordStrength, { passwordPasses } from './PasswordStrength';
import art from '@/images/challenger-cup-knockout.webp';
import styles from './SignIn.module.css';

const EMAIL = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
// 3 to 20: the server's rule (views_helpers.USERNAME_MAX).
const USERNAME = /^[a-zA-Z0-9_]{3,20}$/;

const post = async (url, body) => {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { ok: res.ok, body: await res.json().catch(() => ({})) };
};

export default function SignInScreen({ creating = false }) {
  const tt = useT();
  const router = useRouter();
  const viewer = useViewer();
  const { take: takeChallenge, prime } = useBotChallenge({ eager: creating });
  const trapRef = useRef(null);

  // ways, email, password, google, create or code.
  const [step, setStep] = useState('ways');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [shown, setShown] = useState(false);
  const [username, setUsername] = useState('');
  const [held, setHeld] = useState(false);
  const [nameSays, setNameSays] = useState({ free: false, problem: '' });
  const [challenge, setChallenge] = useState(null);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [reason, setReason] = useState(null);
  const [expired, setExpired] = useState(false);
  const [failed, setFailed] = useState('');
  const [last, setLast] = useState('');
  const [next, setNext] = useState(null);
  const nameSeq = useRef(0);
  const nameTimer = useRef(null);

  // Read after mount: the address and this device's memory are only known in
  // the browser.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const wanted = safeNext(params.get('next'));
    setNext(wanted);
    setReason(signInReason(tt, wanted));
    setExpired(params.get('expired') === '1');
    setLast(lastWay());
    // Kept through the email check and the first sign in, which are separate
    // pages (inbox 455).
    if (creating) rememberNext(wanted);

    const code = params.get('error');
    if (!code) return;
    // Some refusals have an answer, and a generic sentence hides it.
    const known = {
      'sso-no-email': tt('msg.ssoNoEmail', 'That community did not share your email address, so we cannot tell which V-ENT account is yours. Sign in with your email and password, then connect it under Settings, Linked accounts.'),
      'sso-unavailable': tt('msg.ssoUnavailable', 'That sign-in is switched off at the moment.'),
      'sso-cancelled': tt('msg.ssoCancelled', 'That sign-in was cancelled.'),
    };
    // Stays on the page: a toast was gone before somebody back from Google read it.
    setFailed(known[code] || params.get('message') || tt('msg.signInDidNotComplete', 'Sign-in did not complete. Please try again.'));
    params.delete('error');
    params.delete('message');
    const rest = params.toString();
    window.history.replaceState({}, '', window.location.pathname + (rest ? `?${rest}` : ''));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => clearTimeout(nameTimer.current), []);

  const unreachable = () => setProblem(tt('api.NETWORK_UNREACHABLE', 'Could not reach the server. Check the connection and try again.'));

  // Where somebody lands once they are in, whichever way they came.
  const land = async () => {
    rememberWay('email');
    const wanted = next || takeNext();
    const first = window.localStorage.getItem('needsOnboarding') === 'true';
    const session = await getSession();
    window.location.href = wanted || (first ? '/onboarding' : session?.user?.isStaff ? '/admin' : '/home');
  };

  // Spends a session token from the server for a NextAuth session.
  const finish = async token => {
    const result = token && await signIn('external-token', { redirect: false, token, callbackUrl: `${window.location.origin}/home` });
    if (!token || result?.error) {
      setProblem(tt('msg.loginFailedPleaseCheckYour', 'Login failed. Please check your credentials.'));
      return;
    }
    await land();
  };

  const run = work => async e => {
    e.preventDefault();
    if (busy) return;
    setProblem('');
    setBusy(true);
    try { await work(); } catch { unreachable(); } finally { setBusy(false); }
  };

  const goTo = to => { setProblem(''); setPassword(''); setShown(false); setStep(to); };

  const askEmail = run(async () => {
    const typed = email.trim();
    if (!typed) return setProblem(tt('msg.loginIdNeeded', 'Email or username is required'));
    if (typed.includes('@') && !EMAIL.test(typed)) return setProblem(tt('msg.emailBad', 'Enter a valid email address'));
    const { ok, body } = await post(VENT.SIGN_IN_START, { email: typed });
    if (!ok) return setProblem(apiMessage(tt, body, 'msg.verifyFailed', 'Verification failed. Try again.'));
    const { next: then, username: name } = body.data;
    if (then === 'create') {
      prime();
      setHeld(Boolean(name));
      setUsername(name || '');
      setNameSays({ free: false, problem: '' });
    }
    goTo(then);
  });

  const askPassword = run(async () => {
    if (!password) return setProblem(tt('msg.passwordNeeded', 'Password is required'));
    // To the server directly: the answer can be "now the code", and a NextAuth
    // provider has nowhere to put a half-finished sign-in.
    const { ok, body } = await post(`${process.env.NEXT_PUBLIC_API_URL}/auth/login/`, { username_or_email: email.trim(), password });
    if (!ok) return setProblem(apiMessage(tt, body, 'msg.loginFailedPleaseCheckYour', 'Login failed. Please check your credentials.'));
    if (body?.data?.requires_2fa) {
      setChallenge(body.data);
      goTo('code');
      return;
    }
    await finish(body.session_token);
  });

  const typeName = value => {
    setUsername(value);
    setProblem('');
    const name = value.trim();
    // Every keystroke takes a number and only the newest may write the answer.
    const seq = ++nameSeq.current;
    clearTimeout(nameTimer.current);
    const wrong = name && !USERNAME.test(name);
    setNameSays({ free: false, problem: wrong ? tt('msg.usernameRule', '3 to 20 characters: letters, numbers and underscores only') : '' });
    if (!name || wrong) return;
    nameTimer.current = setTimeout(async () => {
      try {
        const { body } = await post(VENT.USERNAME_AVAILABILITY, { username: name, email: email.trim() });
        if (seq !== nameSeq.current) return;
        if (body.available === true) setNameSays({ free: true, problem: '' });
        else if (body.available === false) {
          setNameSays({ free: false, problem: apiMessage(tt, { code: body.reason, message: body.message, data: body.data }, 'msg.usernameTaken', 'Username is already taken') });
        }
      } catch { /* the server checks the name again when it is sent */ }
    }, 350);
  };

  const create = run(async () => {
    const name = username.trim();
    if (!USERNAME.test(name)) return setProblem(tt('msg.usernameLength', 'A username is 3 to 20 characters: letters, numbers and underscores'));
    if (nameSays.problem) return setProblem(tt('msg.chooseDifferentUsername', 'Please choose a different username'));
    if (!passwordPasses(password)) return setProblem(tt('msg.passwordRule', 'A password needs 8 or more characters, with an upper case letter, a lower case letter and a number'));
    // Country and state come from the request, the display name from onboarding.
    const payload = { email: email.trim(), username: name, password };
    const { ok, body } = await post(VENT.SIGNUP, { ...payload, challenge: await takeChallenge(), website: trapRef.current?.value || '' });
    if (!ok) return setProblem(apiMessage(tt, body, 'api.signupFailed', 'Failed to create account'));
    rememberSignup(payload);
    rememberWay('email');
    window.localStorage.setItem('needsOnboarding', 'true');
    router.push('/verify-email');
  });

  const wrongBox = problem && <p id="sign-in-problem" className={styles.problem} role="alert">{problem}</p>;
  const described = problem ? 'sign-in-problem' : undefined;
  const providers = only => (
    <AuthProviders
      only={only}
      last={last}
      disabled={busy}
      callbackUrl={typeof window === 'undefined' ? undefined : window.location.origin + (next || (creating ? '/onboarding' : '/home'))}
      onBusy={setBusy}
      onError={text => setNotice({ type: 'error', text })}
    >
      {!only && (
        <button type="button" className={styles.way} onClick={() => goTo('email')} disabled={busy}>
          <MdMailOutline aria-hidden="true" className={styles.wayMark} />
          <span className={styles.wayName}>{tt('signIn.withEmail', 'Continue with email')}</span>
          {last === 'email' && <LastUsed />}
        </button>
      )}
    </AuthProviders>
  );

  const passwordBox = autoComplete => (
    <div className={styles.field}>
      <label htmlFor="si-password">{tt('signIn.password', 'Password')}</label>
      <div className={styles.passwordRow}>
        <input id="si-password" name="password" type={shown ? 'text' : 'password'} autoComplete={autoComplete} autoFocus={step === 'password'}
          value={password} onChange={e => { setPassword(e.target.value); setProblem(''); }} aria-describedby={described} />
        <button type="button" className={styles.eye} aria-pressed={shown} onClick={() => setShown(s => !s)}
          aria-label={shown ? tt('ui.hide.password.e401', 'Hide password') : tt('ui.show.password.044b', 'Show password')}>
          {shown ? <MdOutlineRemoveRedEye aria-hidden="true" /> : <FaRegEyeSlash aria-hidden="true" />}
        </button>
      </div>
    </div>
  );

  // Whose sign-in this is, with the way to change it. The hidden field is what
  // a password manager files the password under.
  const who = (
    <div className={styles.who}>
      <input type="text" name="username" autoComplete="username" value={email} readOnly hidden />
      <span className={styles.whoName}>{email.trim()}</span>
      <button type="button" className={styles.change} onClick={() => goTo('email')}>{tt('signIn.change', 'Change')}</button>
    </div>
  );

  const go = label => (
    <button type="submit" className={`btn redBTN ${styles.go}`} disabled={busy}>
      {busy ? tt('signIn.wait', 'One moment') : label}
    </button>
  );

  const heading = {
    ways: creating ? tt('ui.create.account.3f4f', 'Create an account') : tt('signIn.title', 'Sign in or create an account'),
    email: tt('signIn.emailTitle', 'What is your email?'),
    password: tt('ui.welcome.back.1c90', 'Welcome Back'),
    google: tt('signIn.googleTitle', 'This account signs in with Google'),
    create: tt('signIn.createTitle', 'Create your account'),
    code: '',
  }[step];

  // Only a session that has answered "signed in" swaps the form for the note: a
  // blank pane while loading hid this page from crawlers and from everybody.
  const signedIn = viewer.signedIn && !busy;

  return (
    <div className={styles.page}>
      <figure className={styles.art}>
        <Image src={art} alt={tt('signIn.artAlt', 'The knockout bracket of Challenger Cup Division 2 on V-ENT. RhymezBobo_2 beat HARDY 5 to 4 in the final.')} sizes="620px" className={styles.artPicture} />
        <figcaption>{tt('signIn.artCaption', 'Challenger Cup Division 2, December 2026. Run on V-ENT.')}</figcaption>
      </figure>

      <div className={styles.side}>
        <AuthHeader />
        <main className={styles.panel}>
          {signedIn ? (
            <>
              <h1 className={styles.title}>{tt('signup.alreadySignedIn', 'You are already signed in.')}</h1>
              <p className={styles.say}>
                {viewer.username
                  ? tt('signup.signedInAs', 'Signed in as @{name}. To make a different account, sign out first.').replace('{name}', () => viewer.username)
                  : tt('signup.signedInHint', 'To make a different account, sign out first.')}
              </p>
              <Link href="/home" className={`btn redBTN ${styles.go}`}>{tt('signup.goHome', 'Go to your home page')}</Link>
              <Link href="/logout" className={styles.quiet}>{tt('signup.signOutFirst', 'Sign out first')}</Link>
            </>
          ) : (
            <>
              {step !== 'ways' && (
                <button type="button" className={styles.back} onClick={() => { setChallenge(null); goTo(step === 'email' ? 'ways' : 'email'); }}>
                  <MdArrowBack aria-hidden="true" /> {tt('signIn.back', 'Back')}
                </button>
              )}
              {heading && <h1 className={styles.title}>{heading}</h1>}

              {step === 'ways' && (
                <>
                  <p className={styles.say} role={expired ? 'status' : undefined}>
                    {expired
                      ? tt('ui.session.expired.please.sign.4b19', 'Your session expired. Please sign in again.')
                      : reason || tt('signIn.say', 'New or returning, the same buttons get you in.')}
                  </p>
                  {failed && <p className={styles.problem} role="alert">{failed}</p>}
                  {providers()}
                  <p className={styles.terms}>
                    {tt('signIn.terms', 'By continuing you agree to our')}{' '}
                    <Link href="/terms">{tt('ui.terms.use.9773', 'Terms of Use')}</Link>{' '}
                    {tt('signIn.and', 'and')}{' '}
                    <Link href="/privacy-policy">{tt('ui.privacy.policy.9db1', 'Privacy Policy')}</Link>
                  </p>
                </>
              )}

              {/* method="post" is there because a form defaults to GET, and a
                  submit that lands before React is ready would put what was
                  typed, a password included, in the address. */}
              {step === 'email' && (
                <form method="post" noValidate className={styles.form} onSubmit={askEmail}>
                  <div className={styles.field}>
                    <label htmlFor="si-email">{tt('signIn.emailLabel', 'Email, or your username')}</label>
                    <input id="si-email" name="username_or_email" type="text" inputMode="email" autoComplete="username" autoCapitalize="none" spellCheck={false}
                      autoFocus value={email} onChange={e => { setEmail(e.target.value); setProblem(''); }} aria-describedby={described} />
                  </div>
                  {wrongBox}
                  {go(tt('signIn.continue', 'Continue'))}
                </form>
              )}

              {step === 'password' && (
                <form method="post" noValidate className={styles.form} onSubmit={askPassword}>
                  {who}
                  {passwordBox('current-password')}
                  {wrongBox}
                  {go(tt('ui.login.7b3c', 'Log in'))}
                  <Link href="/forgot-password" className={styles.quiet}>{tt('ui.forgot.password.4c29', 'Forgot password?')}</Link>
                </form>
              )}

              {step === 'google' && (
                <div className={styles.form}>
                  {who}
                  {providers('google')}
                  <Link href="/forgot-password" className={styles.quiet}>{tt('signIn.setPassword', 'Set a password instead')}</Link>
                </div>
              )}

              {step === 'create' && (
                <form method="post" noValidate className={styles.form} onSubmit={create}>
                  <BotTrap inputRef={trapRef} />
                  {who}
                  <div className={styles.field}>
                    <label htmlFor="si-name">{tt('signIn.username', 'Username')}</label>
                    <input id="si-name" name="handle" type="text" autoComplete="off" autoCapitalize="none" spellCheck={false} autoFocus={!held}
                      value={username} readOnly={held} onChange={e => typeName(e.target.value)} aria-describedby="si-name-says" />
                    <p id="si-name-says" className={nameSays.problem ? styles.problem : styles.hint} role={nameSays.problem ? 'alert' : undefined}>
                      {held ? tt('signIn.held', 'This is the username kept for you.')
                        : nameSays.problem || (nameSays.free ? tt('msg.usernameFree', 'This username is free') : tt('signIn.nameHint', 'The name people see across V-ENT. Up to 20 characters.'))}
                    </p>
                  </div>
                  {passwordBox('new-password')}
                  {password && <PasswordStrength password={password} />}
                  {wrongBox}
                  {go(tt('signIn.create', 'Create account'))}
                </form>
              )}

              {step === 'code' && challenge && (
                <CodeStep challenge={challenge} onDone={finish} problem={problem} setProblem={setProblem} busy={busy} setBusy={setBusy} />
              )}
            </>
          )}
        </main>
      </div>
      <MessageSnackbar open={Boolean(notice)} handleClose={() => setNotice(null)} message={notice?.text || ''} type={notice?.type || 'error'} />
    </div>
  );
}
