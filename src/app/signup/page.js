"use client";

import { apiMessage } from '@/lib/apiMessage';
import AuthProviders from '@/components/auth-providers/AuthProviders';
import { useEffect, useRef, useState } from "react";
import { useBotChallenge } from '@/lib/botChallenge';
import BotTrap from '@/components/bot-trap/BotTrap';
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MdOutlineRemoveRedEye } from "react-icons/md";
import { FaRegEyeSlash } from "react-icons/fa";
import PasswordStrength from "./passwordStrength";
import { VENT } from "@/app/api/auth/[...nextauth]/route";
import MessageSnackbar from "../../components/Snackbar/MessageSnackbar";
import CircularProgress from "@mui/material/CircularProgress";
import AuthHeader from "@/components/auth-header/AuthHeader";
import generalStyles from "@/styles/auth/auth.module.css";
import styles from "./signup.module.css";
import { useT } from '@/i18n/LanguageProvider';
import { useTx } from '@/i18n/LanguageProvider';
import { rememberSignup } from '@/lib/signupRecord';
import { rememberNext } from '@/lib/safeNext';
import { useViewer } from '@/lib/gating';
const Signup = () => {
  const tx = useTx();
  const tt = useT();
  // Arrived from an invitation (or any page that sent them to sign up):
  // keep where to come back to through the email check and the first
  // sign in, which are separate pages (inbox 455).
  useEffect(() => {
    rememberNext(new URLSearchParams(window.location.search).get("next"));
  }, []);
  const [formData, setFormData] = useState({
    email: "",
    username: "",
    password: "",
    confirmPassword: ""
  });
  const [open, setOpen] = useState(false);
  const [snackbarMessage, setSnackbarMessage] = useState("");
  const [snackbarType, setSnackbarType] = useState("success");
  const [showPassword, setShowPassword] = useState(true);
  const [password, setPassword] = useState("");
  const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  // 3 to 20: the server's rule (views_helpers.USERNAME_MAX). This said 30, so a
  // 25-character name read "free" and was refused on submit.
  const usernameRegex = /^[a-zA-Z0-9_]{3,20}$/;
  const [loading, setLoading] = useState(false);
  const { take: takeChallenge } = useBotChallenge();
  const trapRef = useRef(null);
  const [emailError, setEmailError] = useState("");
  const [isEmailLoading, setIsEmailLoading] = useState(false);
  const [usernameError, setUsernameError] = useState("");
  const [confirmError, setConfirmError] = useState("");
  const emailTimer = useRef(null);
  const emailCheck = useRef(null);
  const [usernameEditable, setUsernameEditable] = useState(true);
  const [usernameFree, setUsernameFree] = useState(false);
  const usernameSeq = useRef(0);
  const usernameTimer = useRef(null);
  useEffect(() => () => clearTimeout(usernameTimer.current), []);
  const router = useRouter();
  const viewer = useViewer();
  const togglePasswordVisibility = () => {
    setShowPassword(prevState => !prevState);
  };
  const clearError = setErrorFunction => {
    setTimeout(() => {
      setErrorFunction("");
    }, 1500);
  };
  const handleCloseSnackbar = () => {
    setOpen(false);
  };
  const checkEmail = async value => {
    const controller = new AbortController();
    emailCheck.current = controller;
    try {
      const response = await fetch(VENT.USER_VERIFICATION, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        signal: controller.signal,
          body: JSON.stringify({
          email: value
        })
      });
      const data = await response.json();
      if (data.status === 'success' && data.username) {
        setFormData(prev => ({
          ...prev,
          username: data.username
        }));
        setUsernameEditable(false);
        setUsernameError("");
      } else {
        // No existing username for email, allow manual entry
        setFormData(prev => ({
          ...prev,
          username: ""
        }));
        setUsernameEditable(true);
        setUsernameError("");
      }
    } catch (err) {
      if (err?.name === "AbortError") return;
      setEmailError(tt('msg.verifyFailed', "Verification failed. Try again."));
      clearError(setEmailError);
      setUsernameEditable(true);
    } finally {
      // Only the newest check may say it has finished.
      if (emailCheck.current === controller) setIsEmailLoading(false);
    }
  };

  // What is wrong with a field, said under it when it is left, and kept until
  // it is right (it used to vanish after a second and a half).
  const handleBlur = e => {
    const { name, value } = e.target;
    if (name === "email" && value && !emailRegex.test(value)) {
      setEmailError(tt("msg.emailBad", "Enter a valid email address"));
    }
    if (name === "confirmPassword" && value && value !== password) {
      setConfirmError(tt("ui.passwords.do.not.match.f7c3", "Passwords do not match."));
    }
  };

  const handleInputChange = async e => {
    const {
      name,
      value
    } = e.target;
    setFormData({
      ...formData,
      [name]: value
    });
    if (name === "confirmPassword") setConfirmError("");
    if (name === "email") {
      // Nothing is said while somebody is still typing: a half-typed address
      // is not wrong yet, and the check used to fire on every keystroke
      // (apple-design review, inbox 547). It waits for a 150ms pause, the
      // newest one wins, and leaving the field says it if it is still wrong.
      setEmailError("");
      clearTimeout(emailTimer.current);
      emailCheck.current?.abort();
      if (!emailRegex.test(value)) {
        setIsEmailLoading(false);
      } else {
        setIsEmailLoading(true);
        emailTimer.current = setTimeout(() => checkEmail(value), 150);
      }
    }
    if (name === "username" && usernameEditable) {
      const uname = value.trim();
      clearTimeout(usernameTimer.current);
      // Every keystroke takes a number; only the newest one may write the
      // answer. Without it a slow reply about "ad" landed after the reply about
      // "adebayo" and overwrote it.
      const seq = ++usernameSeq.current;
      setUsernameFree(false);
      // Inline rule: 3-30 chars, letters/numbers/underscore only.
      if (uname && !usernameRegex.test(uname)) {
        setUsernameError(tt('msg.usernameRule', "3 to 20 characters: letters, numbers and underscores only"));
        return;
      }
      setUsernameError("");
      if (!uname) return;
      usernameTimer.current = setTimeout(async () => {
        try {
          // The availability door, not USER_VERIFICATION: that one looks a
          // name up by EMAIL, so a username alone was a 400 and every name,
          // free or not, read as taken (inbox 455 walk, 13 Oct). The email
          // goes along so a waitlist member is never refused their own
          // reserved name.
          const res = await fetch(VENT.USERNAME_AVAILABILITY, {
            method: "POST",
            headers: {
              "Content-Type": "application/json"
            },
            body: JSON.stringify({
              username: uname,
              email: formData.email
            })
          });
          const data = await res.json();
          if (seq !== usernameSeq.current) return;
          if (data.available === true) {
            setUsernameError("");
            setUsernameFree(true);
          } else if (data.available === false) {
            // Held until the name changes, not cleared after a moment: a
            // message that vanished let a taken name through the submit gate.
            setUsernameError(apiMessage(tt, {
              code: data.reason,
              message: data.message,
              data: data.data
            }, 'msg.usernameTaken', "Username is already taken"));
          }
        } catch (err) {
          // Best effort: the server checks the name again on submit.
        }
      }, 350);
    }
  };
  const handlePasswordChange = e => {
    const {
      value
    } = e.target;
    setPassword(value);
    setFormData({
      ...formData,
      password: value
    });
  };
  const handleFormSubmit = async e => {
    e.preventDefault();

    // Inline validation gate - runs before any network call.
    const validationMessage = (() => {
      if (!emailRegex.test(formData.email)) return tt('msg.emailBad', "Enter a valid email address");
      if (!usernameRegex.test((formData.username || "").trim())) return tt('msg.usernameLength', "A username is 3 to 20 characters: letters, numbers and underscores");
      if (!isPasswordValid(formData.password)) return tt('msg.passwordRule', "A password needs 8 or more characters, with an upper case letter, a lower case letter and a number");
      if (formData.password !== formData.confirmPassword) return tt('ui.passwords.do.not.match.f7c3', "Passwords do not match.");
      if (usernameError) return tt('msg.chooseDifferentUsername', "Please choose a different username");
      return null;
    })();
    if (validationMessage) {
      setSnackbarMessage(validationMessage);
      setSnackbarType("error");
      setOpen(true);
      return;
    }
    setLoading(true);

    // Create payload to match expected format
    // Three fields. Country and state are resolved server-side from the request
    // IP, and the display name defaults to the username until onboarding.
    const payload = {
      email: formData.email,
      username: formData.username,
      password: formData.password
    };
    try {
      const response = await fetch(VENT.SIGNUP, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ ...payload, challenge: await takeChallenge(), website: trapRef.current?.value || '' })
      });
      const responseText = await response.text();
      let data;
      try {
        data = JSON.parse(responseText);
      } catch (e) {
        data = {
          error: "Invalid server response"
        };
      }
      if (response.ok) {
        rememberSignup(payload);
        // Flag first-run so the first login routes through /onboarding.
        localStorage.setItem("needsOnboarding", "true");
        router.push("/verify-email");
        setSnackbarMessage(apiMessage(tt, data, "api.accountCreatedSuccessfully", "Account created successfully!"));
        setSnackbarType("success");
        setOpen(true);
      } else {
        // Through apiMessage, so the reason is translated. `data.message` is a
        // sentence written in Python and cannot be; going straight to it is how
        // a French reader got told in English why their signup failed. It
        // matters most here, because the refusal somebody actually meets is
        // "that name was reserved before launch on the waitlist", which is only
        // useful if they can read it.
        setSnackbarMessage(apiMessage(
          tt, data, "api.signupFailed", "Failed to create account"));
        setSnackbarType("error");
        setOpen(true);
      }
    } catch (error) {
      setSnackbarMessage(tt("msg.anErrorOccurredPleaseTry", "An error occurred. Please try again."));
      setSnackbarType("error");
      setOpen(true);
    } finally {
      setLoading(false);
    }
  };
  const isPasswordValid = password => {
    return password.length >= 8 && /[a-z]/.test(password) && /[A-Z]/.test(password) && /[0-9]/.test(password);
  };
  // The form is a public page and is served whole; only a session that has
  // answered "signed in" swaps it for the note (a blank pane while loading hid
  // the page from crawlers and from every visitor for a moment).
  if (viewer.signedIn) {
    return <div className={generalStyles.pageContainer}>
            <header className={generalStyles.pageHeader}>
                <AuthHeader />
            </header>

            <main className={generalStyles.mainContainer}>
                <div className={generalStyles.formContainer}>
                    {/* The sentence sat on its button with no space between (CEO,
                        inbox 629). A heading, what to do, the way on and the way out,
                        with the space between them set here once. */}
                    <section className={`${generalStyles.formHeader} ${styles.signedInCard}`}>
                        <h1 className={styles.signedInNote}>{tt("signup.alreadySignedIn", "You are already signed in.")}</h1>
                        <p className={styles.signedInHint}>
                            {viewer.username
                              ? tt('signup.signedInAs', 'Signed in as @{name}. To make a different account, sign out first.').replace('{name}', () => viewer.username)
                              : tt('signup.signedInHint', 'To make a different account, sign out first.')}
                        </p>
                        <Link href={'/home'} className={`btn redBTN ${generalStyles.formBTN}`}>{tt("signup.goHome", "Go to your home page")}</Link>
                        <Link href={'/logout'} className={styles.signedInOut}>{tt('signup.signOutFirst', 'Sign out first')}</Link>
                    </section>
                </div>
            </main>
        </div>;
  }

  return <div className={generalStyles.pageContainer}>
            <header className={generalStyles.pageHeader}>
                <AuthHeader />
            </header>

            <main className={generalStyles.mainContainer}>
                <div className={generalStyles.formContainer}>
                    <section className={generalStyles.formHeader}>
                        <h1 className={generalStyles.formHeading}>{tt("ui.create.account.3f4f", "Create an account")}</h1>
                        <p className={styles.subtitle}>{tt("ui.please.complete.account.details.979b", "Please complete your account details")}</p>
                    </section>
            {/* method="post" is not there to be used - onSubmit handles the
                request. It is there because a form defaults to GET, and a
                submit that lands before React has hydrated puts whatever was
                typed into the URL. On these pages that means a password in the
                address bar, in history, and in any referrer. */}

                    <form method="post" className={generalStyles.generalForm} onSubmit={handleFormSubmit}>
                      <BotTrap inputRef={trapRef} />

                        <div className={generalStyles.inputGroup}>
                            <label>{tt("ui.email.address.852c", "Email Address:")}</label>
                            <input type="email" name="email" placeholder={tt("ui.enter.email.address.c099", "Enter your email address")} value={formData.email} onChange={handleInputChange} onBlur={handleBlur} required />
                                {isEmailLoading ? <CircularProgress size={20} sx={{
              color: 'red'
            }} /> : emailError && <p className={styles.errorMessage} role="alert">{emailError}</p>}
                        </div>


                        <div className={generalStyles.inputGroup}>
                            <label>{tt("ui.username.17df", "Username:")}</label>
                            <input type="text" name="username" placeholder={tt("ui.enter.username.9303", "Enter a username")} value={formData.username} onChange={handleInputChange} disabled={!usernameEditable} required />
                            {usernameError ? <p className={styles.errorMessage} role="alert">{usernameError}</p> : usernameFree && usernameEditable ? <p className={styles.toolTip}>{tt('msg.usernameFree', "This username is free")}</p> : <p className={styles.toolTip}>{tt("ui.will.display.name.across.027d", "This will be your display name across V-ent, so choose a cool one! (Max. 20 characters)")}</p>}
                        </div>

                        <div className={generalStyles.inputGroup}>
                            <label>{tt("ui.password.be81", "Password:")}</label>
                            <div className={generalStyles.passwordContainer}>
                                <input type={showPassword ? "password" : "text"} name="password" placeholder={tt("ui.enter.password.1378", "Enter your password")} value={password} onChange={handlePasswordChange} required />
                                <span onClick={togglePasswordVisibility} className={generalStyles.togglePassword}>
                                    {showPassword ? <FaRegEyeSlash /> : <MdOutlineRemoveRedEye />}
                                </span>
                            </div>
                            {password && <PasswordStrength password={password} />}
                        </div>

                        <div className={generalStyles.inputGroup}> 
                            <label>{tt("ui.confirm.password.7fdb", "Confirm Password:")}</label>
                            <div className={generalStyles.passwordContainer}>
                                <input type={showPassword ? "password" : "text"} name="confirmPassword" placeholder={tt("ui.re.enter.password.e764", "Re-enter your password")} value={formData.confirmPassword} onChange={handleInputChange} onBlur={handleBlur} required disabled={!isPasswordValid(password)} />
                                <span onClick={togglePasswordVisibility} className={generalStyles.togglePassword}>
                                    {showPassword ? <FaRegEyeSlash /> : <MdOutlineRemoveRedEye />}
                                </span>
                            </div>
                            {confirmError && <p className={styles.errorMessage} role="alert">{confirmError}</p>}
                        </div>

                        <button type="submit" className={`btn redBTN ${generalStyles.formBTN}`}>
                            {loading ? <CircularProgress size={24} sx={{
              color: 'white'
            }} /> : tx("Create account")}
                        </button>
                        <p className={styles.termsAndPrivacy}>{tt("ui.by.creating.account.agree.034e", "By creating an account, you agree to our")} 
                            {/* Both are pages now. They used to be PDFs, which could not be
                                translated, could not be read by a crawler, and in the case of
                                the terms still carried "[Insert Jurisdiction]" in the section
                                naming which country's law applies. */}
                            <a href="/terms" target="_blank" rel="noopener noreferrer">
                              {tt("ui.terms.use.9773", "Terms of Use")}
                            </a>
                            &nbsp;&amp;&nbsp;
                            <a href="/privacy-policy" target="_blank" rel="noopener noreferrer">
                              {tt("ui.privacy.policy.9db1", "Privacy Policy")}
                            </a>
                        </p>
                    </form>

                    {/* The same providers as the login page, from the same
                        component. Somebody who can sign in with an outside
                        community can now sign up with it too; before this the
                        partner button existed only on /login, so the account it
                        would have created had no way to be created here. */}
                    <div className={generalStyles.alternativeAuthContainer}>
                        <p>{tt("ui.sign.up.b337", "Or sign up with")}</p>
                        <AuthProviders mode="signup" callbackUrl={typeof window !== 'undefined' ? `${window.location.origin}/onboarding` : undefined} onError={msg => {
              setSnackbarMessage(msg);
              setSnackbarType('error');
              setOpen(true);
            }} />
                    </div>

                    <div className={generalStyles.formHelperContainer}>
                        <p>{tt("ui.already.have.account.8559", "Already have an account?")} </p>
                        <Link href={'/login'}>{tt("ui.login.4e5a", "Log in")}</Link>
                    </div>

                </div>
            </main>

            <MessageSnackbar open={open} handleClose={handleCloseSnackbar} message={snackbarMessage} type={snackbarType} />
        </div>;
};
export default Signup;