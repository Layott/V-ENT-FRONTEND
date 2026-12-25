import { FaCheckCircle, FaRegCircle } from 'react-icons/fa';
import { useT } from '@/i18n/LanguageProvider';
import styles from './SignIn.module.css';

// The rules a new password meets, once: the list on screen and the check before
// it is sent both read this.
const RULES = [
  ['ui.at.least.characters.1fe4', 'At least 8 characters', p => p.length >= 8],
  ['ui.one.lowercase.character.adcd', 'One lowercase character', p => /[a-z]/.test(p)],
  ['ui.one.uppercase.character.3450', 'One uppercase character', p => /[A-Z]/.test(p)],
  ['msg.pwNumber', 'One number', p => /[0-9]/.test(p)],
];

export const passwordPasses = password => RULES.every(([, , passes]) => passes(password));

export default function PasswordStrength({ password }) {
  const tt = useT();
  return (
    <ul className={styles.rules}>
      {RULES.map(([key, text, passes]) => {
        const met = passes(password);
        return (
          <li key={key} className={met ? styles.met : undefined}>
            {met ? <FaCheckCircle aria-hidden="true" /> : <FaRegCircle aria-hidden="true" />}
            {tt(key, text)}
          </li>
        );
      })}
    </ul>
  );
}
