'use client';

// One ready design, playing with its own sample words: the real file, loaded
// only when it comes into view, in one of the page's six places.

import OverlayPreview from '@/components/studio/OverlayPreview';
import { PAGE_PREVIEWS, takeSlot } from '@/lib/previewSlots';
import styles from './shelf.module.css';

const API = process.env.NEXT_PUBLIC_API_URL;

const slotId = (kind, key) => `lib-${kind}-${key}`;

/** Give this preview one of the six places, whatever is holding them. */
export const takePreview = (kind, key) => takeSlot(PAGE_PREVIEWS.group, slotId(kind, key), PAGE_PREVIEWS.most);

export default function FormatPreview({ kind, format, replay = 0 }) {
  return (
    <div className={styles.shot}>
      <OverlayPreview fill url={`${API}/tournament/overlay-library/${kind}/${format.key}/`}
                      title={format.name} replay={replay}
                      slotGroup={PAGE_PREVIEWS.group} maxLive={PAGE_PREVIEWS.most}
                      slotId={slotId(kind, format.key)} />
    </div>
  );
}
