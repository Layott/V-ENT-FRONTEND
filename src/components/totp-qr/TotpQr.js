'use client';

import { useEffect, useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import styles from './totp-qr.module.css';

/**
 * The QR for an authenticator setup, drawn in this browser from the
 * provisioning URI the server returned. The secret never leaves the page: no
 * third-party QR service, no image URL carrying it, nothing logged.
 *
 * Used by the sign-in enrolment step and by Settings > Security, so both look
 * and behave the same. `uri` is the otpauth:// URI; the typed key stays with
 * the caller as the fallback.
 */
export default function TotpQr({ uri }) {
  const tt = useT();
  const [dataUrl, setDataUrl] = useState('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!uri) return undefined;
    let cancelled = false;
    setFailed(false);
    (async () => {
      try {
        const QR = (await import('qrcode')).default;
        // Black on white is the only pair that scans reliably off a screen,
        // so this one place ignores the dark theme on purpose.
        const url = await QR.toDataURL(uri, {
          width: 400,
          margin: 2,
          errorCorrectionLevel: 'M',
          color: { dark: '#000000', light: '#ffffff' },
        });
        if (!cancelled) setDataUrl(url);
      } catch {
        if (!cancelled) { setDataUrl(''); setFailed(true); }
      }
    })();
    return () => { cancelled = true; };
  }, [uri]);

  if (!uri) return null;

  return (
    <div className={styles.wrap}>
      <div className={styles.box}>
        {dataUrl
          /* eslint-disable-next-line @next/next/no-img-element */
          ? <img src={dataUrl} width={200} height={200} className={styles.img}
                 alt={tt('settings.twoFactorQrAlt', 'QR code for setting up your authenticator app')} />
          : <span className={styles.placeholder}>
              {failed
                ? tt('settings.twoFactorTypeKey', 'Type the key below into your app.')
                : tt('totpQr.drawing', 'Drawing the code...')}
            </span>}
      </div>
      <p className={styles.hint}>
        {tt('totpQr.scanHint', 'Scan this with your authenticator app, or type the key below.')}
      </p>
      <a className={styles.openApp} href={uri}>
        {tt('totpQr.openInApp', 'Open in authenticator app')}
      </a>
    </div>
  );
}
