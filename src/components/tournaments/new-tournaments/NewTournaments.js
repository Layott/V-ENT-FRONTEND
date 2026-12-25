'use client';

import { imagePlaceholder, mediaIn } from '@/lib/mediaUrl';
import Image from '@/components/media-image/MediaImage';
import Link from 'next/link';
import { AiOutlineTeam } from "react-icons/ai";
import { LuGamepad2 } from "react-icons/lu";
import { FiCalendar } from "react-icons/fi";
import { GrTrophy } from "react-icons/gr";
import { PiMoneyWavy } from "react-icons/pi";
import { RiCopperCoinFill } from "react-icons/ri";
import menuContentStyles from '@/styles/menu/menu-content.module.css';
import styles from './new-tournaments.module.css';
import { useT } from '@/i18n/LanguageProvider';
import { appLocale } from '@/lib/appLocale';
import { accessLabel } from '@/lib/labels';
import { slotsText, slotUnit } from '@/lib/slots';
const NewTournaments = ({
  data = []
}) => {
  const tt = useT();
  // Format date for display
  const formatDate = dateString => {
    const date = new Date(dateString);
    return date.toLocaleDateString(appLocale(), {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  };

  // Function to get the correct image URL
  const getImageUrl = (imagePath) =>
    imagePath ? mediaIn(imagePath, '/media/tournament_banners') : imagePlaceholder('Tournament');
  return <div className={styles.newTournamentsContainer}>
        <h3>{tt("ui.new.tournaments.7930", "New Tournaments")}</h3>
        
        <div className={styles.cardsContainer}>
            
            {data.length > 0 ? data.map((tournament, index) => <div key={index} className={styles.cardContainer}>
                    <div className={styles.imageContainer}>
                        <Image src={getImageUrl(tournament.tournament_banner)} alt={tournament.tournament_title} width={300} height={200} />
                    </div>
            
                    <div className={menuContentStyles.descriptionContainer}>
                        <div className={menuContentStyles.descriptionNameOrLocation}>
                            <p>
                              <span className={menuContentStyles.descriptionNameSpan}>
                                {tournament.tournament_title}
                              </span> 
                              {tournament.tournament_location && <>
                                  - <span className={menuContentStyles.descriptionLocationSpan}>
                                      {tournament.tournament_location}
                                    </span>
                                </>}
                            </p>
                        </div>
            
                        <div className={menuContentStyles.detailsContainer}>
                            <div className={menuContentStyles.eventOrParticipantTypeContainer}>
                                <p className={menuContentStyles.participantTypeParagraph}>
                                    <span className={menuContentStyles.participantIconSpan}>
                                      <AiOutlineTeam className={menuContentStyles.teamsIcon} />
                                    </span>
                                    <span className={menuContentStyles.participantTypeSpan}>
                                      {accessLabel(tt, tournament.tournament_access)}
                                    </span>
                                </p>
                                <span className={menuContentStyles.playerSpan}>
                                  {slotsText(tt, tournament.current_participants, tournament.max_participants, slotUnit(tournament.tournament_access))}
                                </span>
                            </div>
                
                            <div className={menuContentStyles.nameDateContainer}>
                                <p className={menuContentStyles.nameParagraphHalf}>
                                    <span className={menuContentStyles.padIconSpan}>
                                      <LuGamepad2 className={menuContentStyles.padIcon} />
                                    </span>
                                    <span className={menuContentStyles.nameSpan}>
                                      {tt("ui.free.fire.aa70", "Free Fire")}
                                    </span>
                                </p>
                                <p className={menuContentStyles.dateParagraphHalf}>
                                    <span className={menuContentStyles.calendarIconSpan}>
                                      <FiCalendar className={menuContentStyles.calendarIcon} />
                                    </span>
                                    <span className={menuContentStyles.dateSpan}>
                                      {formatDate(tournament.start_date_and_time)}
                                    </span>
                                </p>
                            </div>
                                
                            <div className={menuContentStyles.prizeFeeContainer}>
                                <p className={menuContentStyles.prizeParagraphHalf}>
                                    <span className={menuContentStyles.prizeIconSpan}>
                                      <GrTrophy className={menuContentStyles.prizeIcon} />
                                    </span>
                                    <span className={menuContentStyles.prizeSpan}>
                                      {tt("ui.prize.07d5", "Prize: $")}{tournament.prize_distributions && tournament.prize_distributions.length > 0 ? tournament.prize_distributions[0].prize : "0.00"}
                                    </span>
                                </p>
                                <p className={menuContentStyles.feeParagraphHalf}>
                                    <span className={menuContentStyles.feeIconSpan}>
                                      <PiMoneyWavy className={menuContentStyles.feeIcon} />
                                    </span>
                                    <span className={menuContentStyles.feeSpan}>
                                      {tt("ui.fee.f813", "Fee:")} <span><RiCopperCoinFill className={menuContentStyles.coinIcon} /></span> 
                                      {tournament.entry_fee_price || "0.00"}
                                    </span>
                                </p>
                            </div>
                        </div>
            
                        <div className={styles.buttonContainer}>
                            <Link href={`/tournaments/${tournament.slug || tournament.tournament_id}`} className={styles.viewDetailsBTN}>
                              {tt("ui.view.details.907b", "View Details")}
                            </Link>
                            <Link href={`/tournaments/${tournament.slug || tournament.tournament_id}/register`} className={styles.registerBTN}>
                              {tt("ui.register.d672", "Register")}
                            </Link>
                        </div>
                    </div>
                </div>) : <div>
                {tt("ui.no.new.tournaments.available.22d6", "No new tournaments available")}
              </div>}
        </div>
    </div>;
};
export default NewTournaments;