'use client';

import { useT } from '@/i18n/LanguageProvider';
import { NumberBox } from '../parts';

export default function CardTable({ config, setConfig, limits }) {
  const tt = useT();
  const box = { limits, config, setConfig };
  return (
    <>
      <NumberBox name="hand" words={tt('crowd.form.hand', 'Cards each')} {...box} />
      <NumberBox name="seconds" words={tt('crowd.form.secondsTurn', 'Seconds a turn')} {...box} />
      <NumberBox name="minutes" words={tt('crowd.form.minutes', 'Longest game, in minutes')} {...box} />
    </>
  );
}
