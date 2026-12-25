'use client';

// The picture of a piece or of an added picture: a studio picture, a kit logo,
// or a new upload, and how it fills its box.

import { useRef, useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import { refusalText } from './refusal';
import { Chip, Group } from './controls';
import chips from '@/components/studio/on-air-picker.module.css';

export default function PicturePick({ value = '', fit = '', onChange, onFit, assets, upload, label }) {
  const tt = useT();
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState('');

  const send = async (file) => {
    if (input.current) input.current.value = '';
    if (!file) return;
    setBusy(true); setFailed('');
    const { asset, failed: refused } = await upload(file);
    setBusy(false);
    if (asset) onChange(String(asset.id));
    else setFailed(refusalText(tt, refused, 'media.addFailed', 'That file was not added.'));
  };

  return (
    <Group label={label}>
      <select className={chips.select} aria-label={label} value={value}
              onChange={(e) => onChange(e.target.value)}>
        <option value="">{tt('look.designsOwn', 'As designed')}</option>
        <option value="kit:logo">{tt('look.kitLogo', 'The logo from the kit')}</option>
        <option value="kit:logo_secondary">{tt('look.kitSecondLogo', 'The second logo from the kit')}</option>
        {(assets || []).filter((a) => a.kind === 'image').map((a) => <option key={a.id} value={String(a.id)}>{a.name}</option>)}
      </select>
      <input ref={input} type="file" hidden accept="image/png,image/jpeg,image/webp,image/gif"
             onChange={(e) => send(e.target.files?.[0])} />
      <div className={chips.chips}>
        <Chip disabled={busy} onClick={() => input.current?.click()}>
          {busy ? tt('look.uploading', 'Uploading...') : tt('look.uploadPicture', 'Upload a picture')}
        </Chip>
        {onFit && <Chip on={fit === 'contain'} onClick={() => onFit(fit === 'contain' ? '' : 'contain')}>{tt('design.fitContain', 'Show all of it')}</Chip>}
        {onFit && <Chip on={fit === 'cover'} onClick={() => onFit(fit === 'cover' ? '' : 'cover')}>{tt('design.fitCover', 'Fill the box (crop the edges)')}</Chip>}
      </div>
      {failed && <p className={chips.problem} role="alert">{failed}</p>}
    </Group>
  );
}
