'use client';

// The fields an element or an added piece can be connected to, grouped in the
// order the server sent, each with what it reads right now.

import { useT } from '@/i18n/LanguageProvider';
import { FIELD_KIND, groupSlug } from './bindingModel';

export default function useFieldGroups(fields, values, ownWords) {
  const tt = useT();
  const ownLabel = tt('design.ownWords', 'Write my own words');

  // What a field reads right now, as a person would say it.
  const live = (key, kind) => {
    const value = values[key];
    if (value === undefined || value === null) return '';
    if (value === '') return tt('design.liveEmpty', 'nothing yet');
    // A yes or no field is read aloud as one, never as `true`.
    if (value === 'true') return tt('design.yes', 'yes');
    if (value === 'false') return tt('design.no', 'no');
    if (kind === 'list') return (String(value) === '1' ? tt('design.liveRowOne', '1 row') : tt('design.liveRows', '{count} rows').replace('{count}', value));
    if (kind === 'picture') return tt('design.livePicture', 'has a picture');
    return String(value);
  };

  const groups = (elementKind) => {
    const out = [];
    fields.filter(f => f.kind === FIELD_KIND[elementKind]).forEach(f => {
      const name = f.group ? tt(`design.group.${groupSlug(f.group)}`, f.group) : '';
      let group = out.find(g => g.name === name);
      if (!group) { group = { name, items: [] }; out.push(group); }
      group.items.push({ key: f.key, label: f.label, live: live(f.key, f.kind) });
    });
    // A text can also say what no field holds: a caster's name, a job.
    if (elementKind === 'text' && ownWords) {
      out.unshift({ name: '', items: [{ key: ownWords.key, label: ownLabel, live: '' }] });
    }
    return out;
  };

  const labelOf = (key) => (key === ownWords?.key ? ownLabel : fields.find(f => f.key === key)?.label || key);

  return { groups, live, labelOf, ownLabel };
}
