'use client';

// The way from an event's or a tournament's own page to its crowd games.
// Nothing is shown until an admin has switched them on.
import Link from 'next/link';
import { useCrowdGamesOpen } from '@/lib/platformModules';
import { useT } from '@/i18n/LanguageProvider';
import styles from './crowd-games-link.module.css';

export default function CrowdGamesLink({ event, tournament }) {
  const tt = useT();
  if (!useCrowdGamesOpen()) return null;
  const query = event ? `event=${encodeURIComponent(event)}` : `tournament=${encodeURIComponent(tournament)}`;
  return (
    <div className={styles.row}>
      <div>
        <h3 className={styles.title}>{tt('crowd.link.title', 'Play with the crowd on stream')}</h3>
        <p className={styles.line}>
          {tt('crowd.link.line', 'People watching scan a code and play on their phones: quizzes, tug of war, penalty shootouts and more, drawn live on your stream.')}
        </p>
      </div>
      <Link href={`/crowd-games?${query}`} className={styles.go}>{tt('crowd.link.go', 'Open crowd games')}</Link>
    </div>
  );
}
