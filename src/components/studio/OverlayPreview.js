'use client';

// One overlay, playing, at the size it will be on air.
//
// CEO, 3 September 2026: "the overlays in the studio should always autoplays in
// small boxes... so we can see how they'll look inside the streaming software
// when loaded in", and then: "THE PREVIEW SHOULD BE REPLAYING IN A LOOP AND
// ONCE SOMETHING IS EDITED THE PREVIEW UPDATES WITH IT AND CONTINUES PREVIEWING
// IN A LOOP. IT SHOULD SHOW HOW IT'LL LOAD ON THE LIVE."
//
// One component for both panels. The studio's own graphics and the files people
// upload are the same thing to a browser source, and two copies of this would
// have drifted inside a week: the uploaded ones already went a whole release
// with no preview at all while the built-in ones had one.
//
// Three things it has to get right:
//
//   It fills.     The real overlay URL, no sandbox. `allow-scripts` alone puts
//                 the frame on an opaque origin and its feed request goes out
//                 as Origin: null, so every value sits on its placeholder and
//                 the overlay looks broken when it is fine.
//   It replays.   A browser source loads once and the entry animation plays
//                 once, so the only way to see the load-in again is to load
//                 again. The next play loads behind the one on show and takes
//                 its place when it has loaded, so the box never goes black.
//   It stops.     Each frame is a real page polling a real feed. Eight on
//                 screen is fine; eight more scrolled past is an organiser's
//                 battery and a burst of requests from one address, which is
//                 what got the console rate limited on 3 September.

import { useEffect, useRef, useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import useOnScreen from '@/lib/useOnScreen';
import { useSlot } from '@/lib/previewSlots';
import styles from './overlay-preview.module.css';

// `slotGroup` caps how many previews of that group play at once (`maxLive`).
// A card that has no slot rests and plays when pressed. Without a group there
// is no cap, which is how the studio's own few graphics behave.
export default function OverlayPreview({ url, title, replay = 0, extraQuery = '', slotGroup = '', maxLive = 4, slotId = '', fill = false }) {
  const tt = useT();
  const box = useRef(null);
  // With places to share, a card out of view gives its place back at once, and
  // a sliver does not hold one.
  const onScreen = useOnScreen(box, slotGroup
    ? { rootMargin: '0px', keepAlive: 0, ratio: 0.25 }
    : { rootMargin: '200px' });
  const slot = useSlot(slotGroup, slotId || url || title, onScreen && !!url, maxLive);
  const playing = slotGroup ? slot.live : onScreen;

  // `fill` takes the width it is given, at 16 by 9, and says it is loading
  // until the page has answered once (a replay does not say it again).
  const [width, setWidth] = useState(0);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    const node = box.current;
    if (!fill || !node) return undefined;
    const watch = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    watch.observe(node);
    return () => watch.disconnect();
  }, [fill]);
  useEffect(() => { if (!playing) setLoaded(false); }, [playing, url]);

  // `plays` holds the play on show and, while it loads, the one after it. One
  // load at a time: on a slow line a new play never cuts off the one arriving.
  const [plays, setPlays] = useState([replay]);
  useEffect(() => { if (!playing) setPlays((p) => p.slice(0, 1)); }, [playing, url]);
  useEffect(() => {
    if (playing && loaded && plays.length === 1 && plays[0] !== replay) setPlays([plays[0], replay]);
  }, [playing, loaded, plays, replay]);
  const arrived = (n) => {
    setLoaded(true);
    setPlays((p) => (p[1] === n ? [n] : p));
  };

  const joiner = url && url.includes('?') ? '&' : '?';
  const srcOf = (n) => `${url}${joiner}${extraQuery ? `${extraQuery}&` : ''}vent_replay=${n}`;

  return (
    <div className={fill ? styles.fill : styles.preview} ref={box}>
      {playing && url
        ? (
          <>
            {plays.map((n, i) => (
              <iframe key={`${url}-${n}`} className={i ? `${styles.frame} ${styles.next}` : styles.frame}
                      title={title} src={srcOf(n)} scrolling="no" aria-hidden={i > 0} tabIndex={-1}
                      style={fill ? { transform: `scale(${width / 1920})` } : undefined}
                      onLoad={() => arrived(n)} />
            ))}
            {fill && !loaded && (
              <span className={styles.loading}>{tt('production.previewLoading', 'LOADING')}</span>
            )}
          </>
        )
        : (
          slotGroup && onScreen && url
            ? (
              <button type="button" className={styles.showBtn} onClick={slot.take}>
                <span className={styles.showName}>{title}</span>
                <span>{tt('studio.showPreview', 'Show preview')}</span>
              </button>
            )
            : (
              <span className={styles.resting}>
                {tt('studio.previewResting', 'Scroll to it to play')}
              </span>
            )
        )}
    </div>
  );
}
