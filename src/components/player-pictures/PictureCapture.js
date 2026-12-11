'use client';

// Take a picture of a player: the camera, with the head guide drawn over it,
// then the framed result with Retake or Use (inbox 660).
//
// The frame on screen is 4:5 and the video fills it (object-fit: cover), so
// what the guide shows is exactly the region frameToBlob cuts out. The oval is
// drawn from src/lib/headFraming.js, the same numbers the crop uses. With a
// `blob` given (a gallery picture, already framed) it opens on the review step.

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useT } from '@/i18n/LanguageProvider';
import { faceGuide, frameToBlob, FRAME_ASPECT } from '@/lib/headFraming';
import styles from './picture-capture.module.css';

export function GuideOval() {
  const g = faceGuide();
  return (
    <span className={styles.oval} aria-hidden="true" style={{
      left: `${g.left * 100}%`, top: `${g.top * 100}%`,
      width: `${g.width * 100}%`, height: `${g.height * 100}%`,
    }} />
  );
}

export default function PictureCapture({ blob = null, onUse, onClose, busy = false }) {
  const tt = useT();
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [facing, setFacing] = useState('environment');
  const [state, setState] = useState(blob ? 'review' : 'starting');
  const [shot, setShot] = useState(blob);
  const [shotUrl, setShotUrl] = useState(null);

  const stop = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }, []);

  const start = useCallback(async (wanted) => {
    stop();
    setState('starting');
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setState('unsupported');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: wanted }, width: { ideal: 1920 }, height: { ideal: 1440 } },
      });
      streamRef.current = stream;
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play().catch(() => {});
      }
      setState('live');
    } catch (err) {
      const name = err?.name || '';
      if (name === 'NotAllowedError' || name === 'SecurityError') setState('denied');
      else if (name === 'NotFoundError' || name === 'OverconstrainedError') setState('nocamera');
      else setState('error');
    }
  }, [stop]);

  useEffect(() => {
    if (!blob) start('environment');
    return stop;
  }, [blob, start, stop]);

  useEffect(() => {
    if (!shot) { setShotUrl(null); return undefined; }
    const url = URL.createObjectURL(shot);
    setShotUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [shot]);

  const flip = () => {
    const next = facing === 'environment' ? 'user' : 'environment';
    setFacing(next);
    start(next);
  };

  const snap = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    try {
      const framed = await frameToBlob(video, video.videoWidth, video.videoHeight);
      stop();
      setShot(framed);
      setState('review');
    } catch {
      setState('error');
    }
  };

  const retake = () => {
    setShot(null);
    if (blob) { onClose?.(); return; }
    start(facing);
  };

  const problem = {
    denied: tt('pictures.denied', 'The camera is blocked. Allow the camera for this site in the browser settings, then try again. You can still upload a picture from the gallery.'),
    nocamera: tt('pictures.noCamera', 'No camera was found on this device. You can still upload a picture from the gallery.'),
    unsupported: tt('pictures.unsupported', 'This browser cannot open the camera here. You can still upload a picture from the gallery.'),
    error: tt('pictures.cameraError', 'The camera did not start. Try again, or upload a picture from the gallery.'),
  }[state];

  return createPortal(
    <div className={styles.screen} role="dialog" aria-modal="true"
         aria-label={tt('pictures.cameraTitle', 'Take a picture')}>
      <div className={styles.stage}>
        <div className={styles.frame} style={{ aspectRatio: `${FRAME_ASPECT}` }}>
          {state !== 'review' && (
            <video ref={videoRef} className={styles.video} playsInline muted autoPlay />
          )}
          {state === 'review' && shotUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img className={styles.video} src={shotUrl}
                 alt={tt('pictures.framedAlt', 'The picture as it will be saved')} />
          )}
          {(state === 'live' || state === 'review') && <GuideOval />}
          {state === 'starting' && (
            <p className={styles.centerNote}>{tt('pictures.starting', 'Opening the camera...')}</p>
          )}
          {problem && <p className={styles.centerNote}>{problem}</p>}
        </div>
        {state === 'live' && (
          <p className={styles.hint}>{tt('pictures.guideHint', 'Put the face in the oval')}</p>
        )}
        {state === 'review' && (
          <p className={styles.hint}>{tt('pictures.reviewHint', 'This is how the picture will be framed')}</p>
        )}
      </div>

      <div className={styles.bar}>
        <button type="button" className={styles.secondary} onClick={() => { stop(); onClose?.(); }}
                disabled={busy}>
          {tt('pictures.close', 'Close')}
        </button>
        {state === 'live' && (
          <>
            <button type="button" className={styles.shutter} onClick={snap}
                    aria-label={tt('pictures.snap', 'Take the picture')} />
            <button type="button" className={styles.secondary} onClick={flip}>
              {facing === 'environment' ? tt('pictures.front', 'Front camera') : tt('pictures.rear', 'Rear camera')}
            </button>
          </>
        )}
        {state === 'review' && (
          <>
            <button type="button" className={styles.secondary} onClick={retake} disabled={busy}>
              {tt('pictures.retake', 'Retake')}
            </button>
            <button type="button" className={styles.primary} onClick={() => onUse?.(shot)} disabled={busy}>
              {busy ? tt('pictures.saving', 'Saving...') : tt('pictures.use', 'Use this picture')}
            </button>
          </>
        )}
        {problem && (
          <button type="button" className={styles.primary} onClick={() => start(facing)}>
            {tt('pictures.tryAgain', 'Try again')}
          </button>
        )}
      </div>
    </div>,
    document.body
  );
}
