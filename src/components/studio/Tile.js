'use client';

// One overlay in the grid, ours or uploaded: the picture, the name, and the
// same three presses in the same places.

import { useT } from '@/i18n/LanguageProvider';
import styles from './production.module.css';

export default function Tile({
  preview, name, mine, warnings, main, onCopy, copied, link, settings, error, onWarnings,
}) {
  const tt = useT();
  return (
    <div className={styles.tile}>
      <div className={styles.shot}>{preview}</div>
      <p className={styles.name}>
        {name}
        {mine && <span className={styles.tag}>{tt('production.yours', 'Yours')}</span>}
      </p>
      {warnings > 0 && (
        <button type="button" className={styles.warnChip} onClick={onWarnings}>
          {warnings === 1
            ? tt('production.toCheckOne', '1 thing to check')
            : tt('production.toCheck', '{n} things to check').replace('{n}', String(warnings))}
        </button>
      )}
      <button type="button" className={main.on ? styles.mainOn : styles.main}
              aria-pressed={main.on} onClick={main.onPress}>
        {main.label}
      </button>
      {error && <p className={styles.error} role="alert">{error}</p>}
      <div className={styles.actions}>
        <button type="button" className={styles.btn} onClick={onCopy}>
          {copied ? tt('studio.copied', 'Copied') : tt('production.copyLink', 'Copy link')}
        </button>
        {link && (
          <button type="button" className={link.open ? styles.chipOn : styles.btn}
                  aria-expanded={link.open} onClick={link.onToggle}>
            {tt('pinLink.open', 'Link for...')}
          </button>
        )}
        <button type="button" className={settings.open ? styles.chipOn : styles.btn}
                aria-expanded={settings.open} onClick={settings.onToggle}>
          {tt('production.settings', 'Settings')}
        </button>
      </div>
    </div>
  );
}
