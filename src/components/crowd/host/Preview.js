'use client';

// What the stream shows right now, in the host's page.
import { useCallback, useEffect, useState } from 'react';
import useCrowdLive from '@/components/crowd/useCrowdLive';
import { StageCanvas } from '@/components/crowd/stage';
import { playUrl, SHORT_PLAY } from '@/lib/crowd/address';
import { qrPath } from '@/lib/crowd/qr';
import styles from './host.module.css';

export default function Preview({ data, colours }) {
  // A show being set up has no public state: the host's answer carries one.
  const draft = data.status === 'draft';
  const live = useCrowdLive(data.slug, { enabled: !draft });
  const clock = useCallback(() => Date.now(), []);
  const state = (!draft && live.state) || data.live;
  const [qr, setQr] = useState(null);

  useEffect(() => {
    let here = true;
    qrPath(playUrl(data.slug)).then((got) => { if (here) setQr(got); }).catch(() => {});
    return () => { here = false; };
  }, [data.slug]);

  return (
    <div className={styles.stage}>
      {state && qr && (
        <StageCanvas state={colours ? { ...state, colours } : state} now={draft ? clock : live.now}
          qr={qr} address={SHORT_PLAY} className={styles.canvas} />
      )}
    </div>
  );
}
