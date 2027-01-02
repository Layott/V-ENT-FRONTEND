'use client';

// Every wallet PIN box on the site. The digits are drawn as dots, but the box is
// not a password box: to a browser a password is something to save and to check
// against leaked ones, and every four digit number has leaked. On Android Chrome
// covered a running game with "Change your password" the moment a PIN was typed.
import styles from './pin-input.module.css';

/** An input like any other. `shown` draws the digits themselves. */
export default function PinInput({ shown = false, className = '', ...rest }) {
  return (
    <input inputMode="numeric" autoComplete="off" autoCorrect="off" spellCheck={false}
      data-1p-ignore="" data-lpignore="true" {...rest} type="text"
      className={shown ? className : `${className} ${styles.hidden}`} />
  );
}
