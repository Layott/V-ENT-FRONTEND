'use client';

import { onNumberTyped } from '@/lib/numberBox';
import InfoTip from '@/components/info-tip/InfoTip';
import { useState } from 'react';
import { ACCESS_HINTS, ACCESS_NAMES, TEAM_SIZES } from '@/lib/tournamentChoices';
import { FaAsterisk } from "react-icons/fa6";
import { FiInfo } from "react-icons/fi";
import createTournamentStyles from '@/styles/create-tournament/create-tournament.module.css';
import styles from './participants.module.css';
import { useT } from '@/i18n/LanguageProvider';
import { useFormatShape, countRule as ruleFrom } from '@/lib/formatCatalogue';
import { plannedCount, plannedSeats } from '../tournament-format/TournamentFormat';
const Participants = ({
  formData = {},
  updateFormData
}) => {
  const tt = useT();
  const [selectedOption, setSelectedOption] = useState(formData?.tournament_access || null);
  const stored = String(formData?.team_size ?? '');
  const [custom, setCustom] = useState(
    Boolean(formData?.team_size_custom) || (stored !== '' && !TEAM_SIZES.some(([v]) => v === stored)));
  const teamSizeOption = custom ? 'custom' : stored;
  const [minIndividuals, setMinIndividuals] = useState(formData?.min_number_of_participants || '');
  const [maxIndividuals, setMaxIndividuals] = useState(formData?.max_number_of_participants || '');
  const [error, setError] = useState('');

  // What this format actually needs, read from the catalogue that enforces it
  // rather than from a copy kept here.
  //
  // The copy was wrong for four of the eight formats. It tested
  // `format === 'swiss'` while the value normalises to `swiss_system`, so the
  // Swiss rule never fired once; double elimination was given a minimum of 2
  // against the catalogue's 4; round robin's ceiling of 20 was not here at
  // all, so 40 teams could be typed into a form that would build 780 fixtures;
  // and gsl, aggregate_2v2 and ladder had no rule of any kind.
  const { entry } = useFormatShape(
    formData?.bracket_type, plannedCount(formData), plannedSeats(formData));
  const rule = ruleFrom(entry);
  const fill = (key, fallback, values) => {
    let out = tt(key, fallback);
    Object.entries(values).forEach(([name, value]) => {
      out = out.split(`{${name}}`).join(String(value));
    });
    return out;
  };
  const countRule = {
    min: rule.min,
    max: rule.max,
    note: !rule.known
      ? tt('ui.count.any', 'Two or more.')
      : rule.evenOnly
        ? fill('ui.count.evenFrom',
            '{min} or more. If an odd number enters, the top seeds go straight to round two.',
            { min: rule.min })
        : rule.max === rule.min
          ? fill('ui.count.exactly', 'Exactly {n}.', { n: rule.min })
        : rule.max
          ? fill('ui.count.between', 'Between {min} and {max}.',
              { min: rule.min, max: rule.max })
          : fill('ui.count.from', '{min} or more.', { min: rule.min }),
  };

  const validateCount = (value, fieldName) => {
    const n = parseInt(value, 10);
    if (Number.isNaN(n)) {
      setError('');
      return false;
    }
    if (n < countRule.min) {
      setError(tt('msg.atLeastN', 'Enter at least {n}.').replace('{n}', countRule.min));
      return false;
    }
    // A ceiling the catalogue holds and the form never did. Round robin past
    // twenty is 190 fixtures, which the server refuses after somebody has
    // filled in the whole wizard.
    if (countRule.max && n > countRule.max) {
      setError(fill('msg.atMostN', 'Enter at most {n}.', { n: countRule.max }));
      return false;
    }
    setError('');
    return true;
  };

  // Kept for the call sites that have not been renamed. It no longer wipes what
  // somebody typed: clearing the field on a wrong number meant retyping the
  // whole thing to fix one digit, and it is why an odd count looked like the
  // form was broken rather than like a rule.
  const validateEvenNumber = (value, fieldName) => validateCount(value, fieldName);
  const handleOptionClick = option => {
    setSelectedOption(option);
    updateFormData('tournament_access', option);
  };
  const handleTeamSizeChange = event => {
    const value = event.target.value;
    setCustom(value === 'custom');
    updateFormData('team_size_custom', value === 'custom');
    updateFormData('team_size', value === 'custom' ? '' : value);
  };
  const handleCustomTeamSizeChange = event => {
    // Kept exactly as typed. Something that is not a number is refused by the
    // server on this field; it is never turned into a team of one.
    updateFormData('team_size', event.target.value);
  };
  const handleMinIndividualsChange = onNumberTyped(value => {
    setMinIndividuals(value);
    updateFormData('min_number_of_participants', value);
  });
  const handleMaxIndividualsChange = onNumberTyped(value => {
    setMaxIndividuals(value);
    updateFormData('max_number_of_participants', value);
  });
  return <div className={createTournamentStyles.createSubSectionContainer}>
      <div className={createTournamentStyles.innerCreateSubSectionContainer}>
        <h3 className={createTournamentStyles.tournamentTypeH3}>{tt("ui.participants.cd56", "Participants")}</h3>

        <p>{tt("ui.who.can.register.tournament.70f4", "Who can register for this tournament?")} <span className={createTournamentStyles.asteriskSpan}><FaAsterisk className={createTournamentStyles.asteriskIcon} /></span></p>

        <div className={createTournamentStyles.threeBoxesInRowContainer}>
          {ACCESS_NAMES.map(([option, key, english]) => <button type="button" key={option} aria-pressed={selectedOption === option} className={`${createTournamentStyles.oneThirdBoxContainer} ${selectedOption === option ? createTournamentStyles.activeBox : ''}`} onClick={() => handleOptionClick(option)}>
              <span className={`${createTournamentStyles.option} ${selectedOption === option ? createTournamentStyles.selected : ''}`} />
              <span className={createTournamentStyles.boxTextContainer}>
                <span className={createTournamentStyles.cardTitle}>{tt(key, english)}</span>
                <span className={createTournamentStyles.cardText}>{tt(...ACCESS_HINTS[option])}</span>
              </span>
            </button>)}
        </div>

        {['team', 'team_and_individual'].includes(selectedOption) && <div className={styles.howManyTeamsContainer}>
            {selectedOption === 'team' && <div className={styles.tournamentTitleContainer}>
              <label htmlFor="numberOfTeams" className={createTournamentStyles.labelWithAsterisk}>
                <span className="fieldLabelRow">{tt("ui.how.many.teams.required.d02a", "How many teams are required?")} <InfoTip id="numberOfTeams" /></span>
              </label>
              <input id="numberOfTeams" type="text" className={createTournamentStyles.inputText}
                     placeholder={tt("ui.enter.number.teams.3cb8", "Enter number of teams")}
                     /* Controlled, so re-opening a draft shows the number
                        already chosen. Uncontrolled, the box came up empty
                        however many teams the draft was saved with, and an
                        empty box submits the default. */
                     value={formData.number_of_teams ?? formData.max_number_of_participants ?? ''}
                     onChange={e => {
            const value = e.target.value;
            // The team count has its own key: the player places box on the
            // other entry types must not inherit it.
            if (value === '' || /^[0-9]+$/.test(value)) updateFormData('number_of_teams', value);
          }} onBlur={e => {
            validateEvenNumber(e.target.value, 'number_of_teams');
          }} />
              {error && <p className={styles.errorText}>{error}</p>} 

              <p className={styles.infoParagraph}>
                <span className={styles.infoSpan}>
                  <FiInfo />
                </span>
                {countRule.note}
              </p>
              <p className={styles.infoParagraph}>
                <span className={styles.infoSpan}>
                  <FiInfo />
                </span>
                {tt('tChoice.emptyNoLimit', 'Leave empty for no limit')}
              </p>
            </div>}

            <div className={`${createTournamentStyles.inputGroup} ${styles.inputGroup}`}>
              <label htmlFor="teamSizeOption" className={createTournamentStyles.labelWithAsterisk}>
                <span className="fieldLabelRow">{tt("ui.how.many.players.team.fb4e", "How many players in a team are required?")}
                <span className={createTournamentStyles.asteriskSpan}>
                  <FaAsterisk className={createTournamentStyles.asteriskIcon} />
                </span> <InfoTip id="teamSize" /></span>
              </label>
              <select id="teamSizeOption" value={teamSizeOption} onChange={handleTeamSizeChange} className={createTournamentStyles.inputWithDropdown}>
                <option value="">{tt("ui.select.number.players.7801", "Select Number of Players")}</option>
                {TEAM_SIZES.map(([value, key, english]) => <option key={value} value={value}>{tt(key, english)}</option>)}
                <option value="custom">{tt("ui.custom.081a", "Custom")}</option>
              </select>

              {teamSizeOption === 'custom' && <input id="customTeamSize" type="number" className={`${createTournamentStyles.inputText} ${styles.inputCustomNumber}`} placeholder={tt("ui.enter.number.players.1ad8", "Enter number of players")} value={stored} onChange={handleCustomTeamSizeChange} />}
            </div>
          </div>}

        {['individual', 'team_and_individual'].includes(selectedOption) && <div className={styles.minAndMaxNumberContainer}>
            <div className={createTournamentStyles.twoInputContainer}>
              <div className={createTournamentStyles.inputGroup}>
                <label htmlFor="minNumber" className={createTournamentStyles.labelWithAsterisk}>
                  <span className="fieldLabelRow">{tt('tChoice.fewestToStart', 'Fewest needed to start')} <InfoTip id="minParticipants" /></span>
                </label>
                <input id="minNumber" type="number" placeholder={tt("ui.enter.minimum.number.06ca", "Enter minimum number")} className={createTournamentStyles.inputNumber} value={minIndividuals} onChange={handleMinIndividualsChange} />
              </div>

              <div className={createTournamentStyles.inputGroup}>
                <label htmlFor="maxNumber" className={createTournamentStyles.labelWithAsterisk}>
                  <span className="fieldLabelRow">{tt('tChoice.places', 'Places')} <InfoTip id="maxParticipants" /></span>
                </label>
                <input id="maxNumber" type="number" placeholder={tt("ui.enter.maximum.number.961a", "Enter maximum number")} className={createTournamentStyles.inputNumber} value={maxIndividuals} onChange={handleMaxIndividualsChange} />
                <p className={styles.infoParagraph}>
                  <span className={styles.infoSpan}>
                    <FiInfo />
                  </span>
                  {tt('tChoice.emptyNoLimit', 'Leave empty for no limit')}
                </p>
                {selectedOption === 'team_and_individual' && <p className={styles.infoParagraph}>
                  <span className={styles.infoSpan}>
                    <FiInfo />
                  </span>
                  {tt('tChoice.placesBoth', 'A team takes one place and a single player takes one place.')}
                </p>}
              </div>
            </div>
            <p className={styles.infoParagraph} style={{
          marginTop: '0.5rem'
        }}>
              <span className={styles.infoSpan}>
                <FiInfo />
              </span>
              {countRule.note}
            </p>
          </div>}
      </div>
    </div>;
};
export default Participants;