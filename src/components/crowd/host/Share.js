'use client';

// How players get in, and the address the streaming software loads.
import { useEffect, useState } from 'react';
import { playUrl, screenUrl, SHORT_PLAY } from '@/lib/crowd/address';
import { qrPath } from '@/lib/crowd/qr';
import { useT } from '@/i18n/LanguageProvider';
import { CopyLine } from './ui';
import styles from './host.module.css';

export default function Share({ slug, code, tiktok }) {
  const tt = useT();
  const [qr, setQr] = useState(null);

  useEffect(() => {
    let here = true;
    qrPath(playUrl(slug)).then((got) => { if (here) setQr(got); }).catch(() => {});
    return () => { here = false; };
  }, [slug]);

  return (
    <section className={styles.panel} aria-labelledby="crowd-share">
      <h2 id="crowd-share" className={styles.h2}>{tt('crowd.host.share', 'How players get in')}</h2>
      <div className={styles.shareRow}>
        {qr && (
          <svg className={styles.qr} viewBox={`-2 -2 ${qr.size + 4} ${qr.size + 4}`} role="img"
            aria-label={tt('crowd.host.qrLabel', 'QR code that opens the show')}>
            <path d={qr.d} />
          </svg>
        )}
        <div>
          <p className={styles.muted}>{tt('crowd.host.codeSays', 'Or they type this code at {address}').replace('{address}', SHORT_PLAY)}</p>
          <p className={styles.code}>{code}</p>
        </div>
      </div>
      {tiktok && <p className={styles.muted}>{tt('crowd.host.tiktok', 'On TikTok the stream graphic hides the QR code and link. Players search V-ENT and type the code.')}</p>}
      <CopyLine name={tt('crowd.host.phoneLink', 'Player link')} value={playUrl(slug)} />
      <CopyLine name={tt('crowd.host.obsLink', 'Stream graphic for OBS')} value={screenUrl(slug)} />
      <p className={styles.muted}>{tt('crowd.host.obsHow', 'In OBS add a Browser source, paste this address and set it to 1920 by 1080.')}</p>
    </section>
  );
}
