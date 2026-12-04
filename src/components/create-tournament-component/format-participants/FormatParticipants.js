import { useState } from 'react';
import { IoMdArrowForward, IoMdArrowBack } from "react-icons/io";
import TournamentFormat from "./tournament-format/TournamentFormat";
import LeagueSetup, { isLeagueFormat } from "./league-setup/LeagueSetup";
import Participants from "./participants/Participants";
import TournamentOptions from "./tournament-options/TournamentOptions";
import TournamentRules from "./tournament-rules/TournamentRules";
import { validateFormatParticipants } from "../tournamentWizardValidation";
import ValidationSummary from "../validation-summary/ValidationSummary";
import createTournamentStyles from '@/styles/create-tournament/create-tournament.module.css';
import { useT } from '@/i18n/LanguageProvider';
import { useTx } from '@/i18n/LanguageProvider';
import GameSettingsList from '@/components/game-settings/GameSettingsList';
import HelperList from '@/components/game-settings/HelperList';
import gs from '@/components/game-settings/game-settings.module.css';

// formData/updateLocalStorage come straight from the parent
// CreateTournamentComponent's centralized state - this step deliberately
// does NOT keep its own copy loaded from localStorage. Doing so used to
// create a mount-order race: this component's own effect (loading
// localStorage into a stale-until-effect local state) ran after its
// children's effects, so leaf components (e.g. TournamentRules) would push
// blank values up before the "real" data ever finished loading, clobbering
// whatever was already saved.
const FormatParticipants = ({
  setSelectedTab,
  formData = {},
  updateLocalStorage,
  handleSubmit,
  isSavingDraft,
  // The rules document lives in the parent, like the logo and banner: a File
  // cannot be written to the draft, so a step that held it would lose it the
  // moment somebody went back a page.
  rulesFile,
  updateFileData,
  // The helper or game setting the server refused on the last save (B5).
  helperRefusal = null
}) => {
  const tx = useTx();
  const tt = useT();
  const [errors, setErrors] = useState({});
  const handleProceed = () => {
    const {
      isValid,
      errors: fieldErrors
    } = validateFormatParticipants(formData);
    setErrors(fieldErrors);
    if (!isValid) return;
    setSelectedTab(prevTab => prevTab + 1);
  };
  const handleBack = () => {
    setSelectedTab(prevTab => prevTab - 1);
  };
  const handleSaveDraft = () => {
    if (handleSubmit) handleSubmit(true);
  };
  return <div>
      <div>
        <h2>{tt("ui.format.participants.9427", "Format & Participants")}</h2>
      </div>

      <ValidationSummary errors={errors} />

      <TournamentFormat formData={formData} updateFormData={updateLocalStorage} />

      <Participants formData={formData} updateFormData={updateLocalStorage} />

      {/* Only for a format decided by a table. A knockout has no points and no
          tiebreak order, and asking about them there is how a form becomes a
          wall of settings that mean nothing for what somebody picked. */}
      {isLeagueFormat(formData.bracket_type)
        && <LeagueSetup formData={formData} updateFormData={updateLocalStorage} />}

      <TournamentOptions formData={formData} updateFormData={updateLocalStorage} />

      <TournamentRules formData={formData} updateFormData={updateLocalStorage}
        rulesFile={rulesFile} updateFileData={updateFileData} />

      {/* The organiser's game settings (B5, inbox 608-4): half length,
          team rating, anything the game has, each shown to players or kept
          to the staff. A stage, round or match can change a value later
          from the console. */}
      <div className={createTournamentStyles.createSubSectionContainer}>
        <div className={createTournamentStyles.innerCreateSubSectionContainer}>
          <h3 className={createTournamentStyles.tournamentTypeH3}>{tt('gameSettings.title', 'Game settings')}</h3>
          <p className={gs.intro}>
            {tt('gameSettings.intro', 'How each match is set up in the game. Players see the ones marked for them on the tournament page and in their match room; staff see all of them.')}
          </p>
          <GameSettingsList value={formData.game_settings || []}
            onChange={rows => updateLocalStorage('game_settings', rows)} idPrefix="wizard-gs" />
        </div>
      </div>

      {/* Who helps run it (B5): moderators and helpers named now, checked
          by the server before the tournament is written. */}
      <div className={createTournamentStyles.createSubSectionContainer}>
        <div className={createTournamentStyles.innerCreateSubSectionContainer}>
          <h3 className={createTournamentStyles.tournamentTypeH3}>{tt('helpers.title', 'Staff and moderators')}</h3>
          <p className={gs.intro}>
            {tt('helpers.intro', 'Name who helps run it and what each runs. Somebody not on V-ENT yet gets an email invitation to join and take it up.')}
          </p>
          <HelperList kind="tournament" value={formData.staff || []} refused={helperRefusal}
            existing={formData.existing_staff || []}
            onChange={rows => updateLocalStorage('staff', rows)} />
        </div>
      </div>

      <div className={createTournamentStyles.buttonContainer}>
        <button className={`${createTournamentStyles.btn} ${createTournamentStyles.saveDraftBTN}`} onClick={handleSaveDraft} disabled={isSavingDraft}>
          {isSavingDraft ? tx("Saving...") : tx("Save Draft")}
        </button>

        <div className={createTournamentStyles.backAndProceedContainer}>
          <button className={`${createTournamentStyles.btn} ${createTournamentStyles.backBTN}`} onClick={handleBack}>
            <IoMdArrowBack className={createTournamentStyles.backArrowIcon} />
            {tt("ui.back.b52b", "Back")}
          </button>

          <button className={`${createTournamentStyles.btn} ${createTournamentStyles.proceedBTN}`} onClick={handleProceed}>
            {tt("ui.proceed.02ed", "Proceed")}
            <IoMdArrowForward className={createTournamentStyles.forwardArrowIcon} />
          </button>
        </div>
      </div>
    </div>;
};
export default FormatParticipants;