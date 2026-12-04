'use client';

// One tab strip across everything that manages an event.
//
// CEO, 2 September: "once i click edit event i should be able to fluidly
// switch between sub tabs and even easily switch back to the first initial
// page, instead of it like taking me to a completel different place."
//
// The two screens were two places. `/events/<slug>/edit` said "Edit event" and
// showed a form; pressing any card on it landed on `/events/<slug>/manage`,
// which said "Run this event" and showed a row of chips. Nothing on the second
// screen led back to the first except the browser, and nothing on it looked
// like the screen you had just left.
//
// So both render this. Details is simply the first tab, and it happens to live
// at a different address; every other tab is a query parameter on the console.
// From an organiser's side there is one screen with twelve tabs, which is what
// there always should have been.

import Link from 'next/link';
import { useT } from '@/i18n/LanguageProvider';
import styles from './event-console-tabs.module.css';

// id, translation key, English. `null` id means Details, which is its own
// route rather than a tab on the console.
export const CONSOLE_TABS = [
  [null, 'console.tabDetails', 'Edit details'],
  ['tickets', 'console.tabTickets', 'Tickets'],
  ['money', 'console.tabMoney', 'Money'],
  ['numbers', 'console.tabNumbers', 'Sales and attendance'],
  ['messages', 'console.tabMessages', 'Messages'],
  ['polls', 'console.tabPolls', 'Polls'],
  // Party games at the event (inbox 434).
  ['games', 'console.tabGames', 'Games'],
  ['holds', 'console.tabHolds', 'Holds'],
  ['programme', 'console.tabProgramme', 'Programme'],
  // The minute by minute for the day: what happens, who owns it, how
  // long it runs. Beside Programme rather than inside it, because the
  // two answer different questions for different people.
  ['run-of-show', 'console.tabRunOfShow', 'Run of show'],
  ['queue', 'console.tabQueue', 'Waiting list'],
  ['influencers', 'console.tabInfluencers', 'Influencers'],
  ['promos', 'console.tabPromos', 'Promo codes'],
  // Was 'overlays', "Stream overlays". The studio now lives here too, so the
  // tab is production; the console still answers to ?tab=overlays.
  ['vendors', 'console.tabVendors', 'Pitches and stalls'],
  // The event's own shop: merch, food and drinks sold by the event itself.
  ['shop', 'console.tabShop', 'Shop'],
  ['production', 'console.tabProduction', 'Production'],
  // The event's own website, and the code that sells its tickets on
  // somebody else's (inbox 360).
  ['website', 'console.tabWebsite', 'Website and embeds'],
  ['team', 'console.tabTeam', 'Team'],
];

/**
 * @param eventRef  the event's slug
 * @param active    the current tab id, or 'details' on the edit page
 * @param onSelect  optional. When given, console tabs call it instead of
 *                  navigating, so the console switches in place rather than
 *                  reloading itself.
 */
// Tabs a kind of event does not have (inbox 588). Pitches and stalls are
// places at a venue, so an online event has no such tab.
const NOT_FOR = { virtual: new Set(['vendors']) };

export default function EventConsoleTabs({ eventRef, active, onSelect, eventType }) {
  const tt = useT();
  if (!eventRef) return null;
  const skip = NOT_FOR[eventType] || new Set();

  return (
    <div className={styles.strip} role="tablist" data-edge-fade="" suppressHydrationWarning>
      {CONSOLE_TABS.filter(([id]) => !skip.has(id)).map(([id, key, fallback]) => {
        const isDetails = id === null;
        const on = isDetails ? active === 'details' : active === id;
        const className = `${styles.tab} ${on ? styles.tabOn : ''}`;
        const label = tt(key, fallback);

        // Details always navigates, because it is a different route. Console
        // tabs switch in place when the console itself is rendering us.
        if (isDetails || !onSelect) {
          const href = isDetails
            ? `/events/${eventRef}/edit`
            : `/events/${eventRef}/manage?tab=${id}`;
          return (
            <Link key={key} href={href} className={className}
                  role="tab" aria-selected={on}>
              {label}
            </Link>
          );
        }

        return (
          <button key={key} type="button" className={className}
                  role="tab" aria-selected={on} onClick={() => onSelect(id)}>
            {label}
          </button>
        );
      })}
    </div>
  );
}
