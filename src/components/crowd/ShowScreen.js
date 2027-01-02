'use client';

// What the stream shows for one show: the /play/<slug>/screen page and the
// studio's crowd game graphic are both this.
//
// It goes out on air, so it never shows a spinner or an error: with nothing
// heard yet it is empty, and a lost connection keeps the last picture.
import { useEffect, useState } from 'react';
import { qrPath } from '@/lib/crowd/qr';
import { playUrl, SHORT_PLAY } from '@/lib/crowd/address';
import { StageCanvas } from './stage';
import useCrowdLive from './useCrowdLive';

export default function ShowScreen({ slug, className }) {
  const { state, now } = useCrowdLive(slug, { every: 500, rest: 1500, screen: true });
  const [qr, setQr] = useState(null);
  useEffect(() => {
    let here = true;
    qrPath(playUrl(slug)).then((got) => { if (here) setQr(got); }).catch(() => {});
    return () => { here = false; };
  }, [slug]);
  // The stage draws the code in its first scene, so it waits for it.
  if (!state || !qr) return null;
  return <StageCanvas state={state} now={now} qr={qr} address={SHORT_PLAY} className={className} />;
}
