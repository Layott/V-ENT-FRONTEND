'use client';

import { useLanguage, useTx } from '@/i18n/LanguageProvider';
import { formatKey } from '@/lib/formatLabel';
import { useVerification } from '@/lib/platformModules';
import { useFormatShape } from '@/lib/formatCatalogue';
import { uses } from '@/lib/tournamentChoices';
import { DEFAULT_OPTIONS, sayOptions } from '../../format-participants/tournament-options/TournamentOptions';
import { formatRows } from '../reviewFields';
import styles from '../review-basic-info/review-basic-info.module.css';

// Format and participants, as entered. Previously a fixed "Single Elimination,
// 48 players, Counter-Strike" no matter what the organiser had chosen.

const ReviewFormatParticipants = ({ formData = {} }) => {
  const { t } = useLanguage();
  const tx = useTx();
  const rules = String(formData.tournament_rules || '').trim();
  const { entry } = useFormatShape(formData.bracket_type, 0);
  const verification = useVerification();
  const said = sayOptions(t, tx, { ...DEFAULT_OPTIONS, ...(formData.options || {}) }, formData.bracket_type, entry, undefined, verification);
  const helpers = (Array.isArray(formData.staff) ? formData.staff : []).map(r => (r.who || '').trim()).filter(Boolean);
  const game = (Array.isArray(formData.game_settings) ? formData.game_settings : [])
    .filter(r => (r.label || '').trim()).map(r => `${r.label.trim()}: ${(r.value || '').trim()}`);
  const rows = [
    ...formatRows(t, formData),
    [t('ui.check.4843', 'Check-in'), said.checkIn],
    said.seeding && [t('ui.seeding.2ac9', 'Seeding'), said.seeding],
    Array.isArray(entry?.uses) && uses(entry, 'legs') && [t('review.row.legs', 'Each pair meets'), said.legs],
    formatKey(formData.bracket_type) !== 'battle_royale' && [t('review.row.matches', 'Matches'), said.matches],
    [t('review.row.who', 'Entry rules'), said.who],
    game.length > 0 && [t('review.row.gameSettings', 'Game settings'), game.join(', ')],
    helpers.length > 0 && [t('review.row.helpers', 'Helping to run it'), helpers.join(', ')],
  ].filter(Boolean);

  return (
    <>
      {rows.map(([label, value]) => (
        <div key={label} className={styles.infoContainer}>
          <div className={styles.leftSideContainer}>
            <h3>{label}</h3>
          </div>
          <div className={styles.rightSideContainer}>
            <p>{value}</p>
          </div>
        </div>
      ))}

      <div className={`${styles.infoContainer} ${styles.descriptionInfoContainer}`}>
        <div className={`${styles.leftSideContainer} ${styles.leftSideDescriptionContainer}`}>
          <h3>{t('review.row.rules', 'Rules')}</h3>
        </div>
        <div className={styles.rightSideContainer}>
          {rules
            ? <div dangerouslySetInnerHTML={{ __html: rules }} />
            : <p>{t('review.noRules', 'No rules written yet')}</p>}
        </div>
      </div>
    </>
  );
};

export default ReviewFormatParticipants;
