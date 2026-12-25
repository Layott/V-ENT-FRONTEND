'use client';

// The prompt somebody copies to turn their design, or their own HTML file,
// into an overlay (inbox 716).
//
// CEO, 23 December 2026: "can also imnprove the default prompt on the site they
// ill use to convert their designs to html".
//
// Most people arrive with a design and not a file, so the two are asked for
// first. Both prompts come from the server, built from the same list of names
// the overlay runtime fills: none of it is written out here.

import { useEffect, useRef, useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import styles from './prompt-box.module.css';

const STARTS = [
  { id: 'design', key: 'overlayPrompt.haveDesign', fallback: 'I have a design (picture, PSD, Figma)' },
  { id: 'html', key: 'overlayPrompt.haveHtml', fallback: 'I already have an HTML file' },
];

export default function PromptBox({ prompts, busy }) {
  const tt = useT();
  const [start, setStart] = useState('design');
  // '' nothing pressed yet, 'copied', or 'refused' by the clipboard.
  const [result, setResult] = useState('');
  const box = useRef(null);
  const timer = useRef(null);
  const text = prompts?.[start] || '';

  useEffect(() => () => clearTimeout(timer.current), []);

  const choose = (id) => {
    clearTimeout(timer.current);
    setResult('');
    setStart(id);
  };

  const copy = async () => {
    clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(text);
      setResult('copied');
      timer.current = setTimeout(() => setResult(''), 2000);
    } catch {
      // Selected, so copying by hand is one keystroke away.
      box.current?.select();
      setResult('refused');
    }
  };

  const paste = start === 'design'
    ? tt('overlayPrompt.stepPasteDesign', 'Paste it into Claude or ChatGPT with your design attached.')
    : tt('overlayPrompt.stepPasteHtml', 'Paste it into Claude or ChatGPT with your HTML file attached.');

  return (
    <div className={styles.box}>
      <div className={styles.chips} role="group"
        aria-label={tt('overlayPrompt.what', 'What do you have?')}>
        {STARTS.map((s) => (
          <button
            key={s.id}
            type="button"
            className={styles.chip}
            aria-pressed={start === s.id}
            onClick={() => choose(s.id)}
          >
            {tt(s.key, s.fallback)}
          </button>
        ))}
      </div>

      <ol className={styles.steps}>
        <li>{tt('overlayPrompt.stepCopy', 'Copy the prompt below.')}</li>
        <li>{paste}</li>
        <li>{tt('overlayPrompt.stepSave', 'Save the answer as a .html file.')}</li>
        <li>{tt('overlayPrompt.stepUpload', 'Upload it here.')}</li>
      </ol>

      {text ? (
        <>
          <textarea
            ref={box}
            className={styles.prompt}
            aria-label={tt('overlayPrompt.label', 'The prompt')}
            readOnly
            rows={14}
            value={text}
          />
          <button type="button" className={styles.copy} onClick={copy}>
            {result === 'copied'
              ? tt('overlay.copied', 'Copied')
              : tt('overlay.copyPrompt', 'Copy the prompt')}
          </button>
          {result === 'refused' && (
            <p className={styles.problem} role="alert">
              {tt('overlay.copyFailed', 'Could not copy. Select it and copy by hand.')}
            </p>
          )}
        </>
      ) : busy ? (
        <p className={styles.waiting} role="status">
          {tt('overlayPrompt.loading', 'Loading the prompt...')}
        </p>
      ) : (
        <p className={styles.problem} role="alert">
          {tt('overlayPrompt.missing', 'The prompt did not load. Refresh the page to try again.')}
        </p>
      )}
    </div>
  );
}
