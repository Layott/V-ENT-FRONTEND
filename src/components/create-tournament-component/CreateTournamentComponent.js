import { useState, useCallback, useEffect, useRef } from 'react';
import { clearDraft, readDraft, writeDraft } from '@/lib/wizardDraft';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { useT, useTx } from '@/i18n/LanguageProvider';
import BackLink from '@/components/back-link/BackLink';
import { apiMessage } from '@/lib/apiMessage';
import { ventFetch, API, tokenFrom } from '@/components/tournament-lib/tournamentApi';
import { validateAll } from './tournamentWizardValidation';
import ProgressMenu from './progress-menu/ProgressMenu';
import BasicInfo from './basic-info/BasicInfo';
import FormatParticipants from './format-participants/FormatParticipants';
import { isLeagueFormat } from './format-participants/league-setup/LeagueSetup';
import PrizeDistribution from './prize-distribution/PrizeDistribution';
import SponsorsLinks from './sponsors-links/SponsorsLinks';
import Review from './review/Review';
import styles from './create-tournament-component.module.css';
import { scrollBehavior } from '@/lib/scrollMotion';
import { repeatBodyFromWizard } from '@/lib/blueprintSchedule';
import { localInputToISO, viewerZone } from '@/lib/datetime';
import { readStored, wizardPayload } from '@/lib/tournamentChoices';

// Refusals that name the helper or game setting they are about (B5).
const HELPER_CODES = ['USER_NOT_FOUND', 'ALREADY_ORGANISER', 'UNKNOWN_PERMISSION', 'PERMISSIONS_REQUIRED',
  'SETTING_NAMED_TWICE', 'SETTING_NEEDS_A_NAME'];

// The step that holds each field, so a refusal opens it (K150).
const FIELD_STEP = {
  tournament_title: 1, game: 1, tournament_type: 1, start_date_and_time: 1, end_date_and_time: 1,
  reg_start_date_and_time: 1, reg_end_date_and_time: 1, tournament_visibility: 1, entry_type: 1,
  entry_fee_price: 1, linked_event: 1, organization: 1,
  tournament_access: 2, team_size: 2, min_number_of_participants: 2, max_number_of_participants: 2,
  bracket_type: 2, tournament_rules: 2, game_settings: 2, staff: 2,
  winner_prize: 3, prize_data: 3, prize_pool_total: 3, prize_type: 3,
  sponsor_logos: 4,
};
// Refusals that carry a code and no field.
const CODE_STEP = {
  GAME_REQUIRED: 1, GAME_NOT_FOUND: 1, ORG_NOT_FOUND: 1, ORG_NOT_YOURS: 1,
  PLAY_TYPE_REQUIRED: 1, PUBLISH_CHOICES_REQUIRED: 1, DATES_REQUIRED: 1,
  // The server's name for "who can enter".
  ENTRY_TYPE_REQUIRED: 2,
  PRIZE_NOT_A_NUMBER: 3, PRIZE_TOO_LARGE: 3,
};

// Reads the persisted wizard draft synchronously. Used both as the lazy
// initializer for formData (so the very first render - and therefore every
// child's own useState-from-props seed - already has any draft data the
// page shell hydrated before mounting this component) and as a safe helper
// anywhere else we need the latest snapshot.
const readSavedFormData = (draftId = null) => {
  if (typeof window === 'undefined') return {};
  // Only the work that belongs to THIS wizard. The two routes into the form
  // share one storage key, and before the stamp existed "start a new
  // tournament" opened pre-filled with the last draft somebody had edited -
  // which then saved as a POST and made a second row.
  return readStored(readDraft(window.localStorage, draftId));
};

// `draftId` is the tournament this wizard is EDITING, when it was opened from
// a saved draft. Without it every save created another row: the CEO pressed
// Save Draft twice and got two identical tournaments in the list.
const CreateTournamentComponent = ({ draftId = null, orgRef = null }) => {
  const router = useRouter();
  const { data: session, status: sessionStatus } = useSession();
  // Status-banner sentences are English in the source and looked up by
  // their text, the same way the wizard's validation messages are.
  const tx = useTx();
  const tt = useT();

  const [selectedTab, setSelectedTab] = useState(1);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [statusMessage, setStatusMessage] = useState(null); // { type: 'error' | 'success', text }
  // The helper or game setting the server refused (B5), shown on its row.
  const [helperRefusal, setHelperRefusal] = useState(null);
  const bannerRef = useRef(null);

  // React calls a lazy initialiser with NO arguments, so passing the function
  // by name would have asked for draftId `null` on every route - which is the
  // "start a new tournament" case, and exactly the leak this is closing.
  const [formData, setFormData] = useState(() => readSavedFormData(draftId));

  // updateFormData is a useCallback with no dependencies, deliberately, so it
  // cannot close over a fresh draftId. A ref keeps the current one reachable
  // without making every keystroke rebuild the callback.
  const draftIdRef = useRef(draftId);
  useEffect(() => { draftIdRef.current = draftId; }, [draftId]);
  const [logoFile, setLogoFile] = useState(null);
  // The rules as a document, held here beside the images for the same
  // reason: a File cannot go into the draft, so the parent has to hold it
  // or a step change loses it.
  const [rulesFile, setRulesFile] = useState(null);
  const [bannerFile, setBannerFile] = useState(null);

  // Centralized function to update both state and localStorage. This is the
  // single source of truth every step writes through, so formData is always
  // current for whichever step is mounted (no per-step drift/races).
  const updateFormData = useCallback((key, value) => {
    setFormData((prevData) => {
      const updatedData = { ...prevData, [key]: value };
      try {
        // A File cannot be stored and an object URL is meaningless in the next
        // session, so neither goes into the draft. Only what can be restored.
        const forStorage = {
          ...updatedData,
          sponsors: Array.isArray(updatedData.sponsors)
            ? updatedData.sponsors.map(({ logoFile, logoPreview, logo, ...rest }) => (
              typeof logo === 'string' && !logo.startsWith('blob:') ? { ...rest, logo } : rest))
            : updatedData.sponsors,
        };
        writeDraft(window.localStorage, forStorage, draftIdRef.current);
      } catch {
        // Storage can fail (private mode, quota) - keep going in-memory.
      }
      return updatedData;
    });
  }, []);

  // Opened from an organisation's console ("Create a tournament", inbox 643):
  // the organisation is already chosen in "Running this as". Once, on a fresh
  // start only; a saved draft keeps whatever it was saved with.
  const orgApplied = useRef(false);
  useEffect(() => {
    if (orgApplied.current || !orgRef || draftId) return;
    orgApplied.current = true;
    if (formData.organization !== orgRef) updateFormData('organization', orgRef);
  }, [orgRef, draftId, formData.organization, updateFormData]);

  const updateFileData = (key, file) => {
    if (key === 'tournament_logo') {
      setLogoFile(file);
    } else if (key === 'tournament_banner') {
      setBannerFile(file);
    } else if (key === 'rules_document') {
      setRulesFile(file);
    }
  };

  const handleSubmit = async (isDraft = false) => {
    setStatusMessage(null);

    // A draft needs a name and nothing else. Publishing must pass every step.
    if (isDraft && !String(formData.tournament_title || '').trim()) {
      setSelectedTab(1);
      setStatusMessage({ type: 'error', text: tt('wizard.draftNeedsName', 'Give the tournament a name to save it as a draft.') });
      return;
    }
    if (!isDraft) {
      const { isValid, firstInvalidStep, stepErrors } = validateAll(formData);
      if (!isValid) {
        setSelectedTab(firstInvalidStep);
        const stepLabel = stepErrors[firstInvalidStep]?.label || `Step ${firstInvalidStep}`;
        setStatusMessage({ type: 'error', text: `Please fix "${stepLabel}" before publishing.` });
        return;
      }
    }

    // A session that is still resolving has no token yet, and treating that as
    // "not logged in" is how somebody who IS logged in gets told they are not.
    // The publish waits for the answer instead of racing it.
    if (sessionStatus === 'loading') {
      setStatusMessage({ type: 'error', text: tx('One moment - still checking you are signed in. Press again.') });
      return;
    }

    const token = tokenFrom(session);
    if (!token) {
      setStatusMessage({ type: 'error', text: tx('You must be logged in to create a tournament.') });
      return;
    }

    if (isDraft) setIsSavingDraft(true);
    else setIsPublishing(true);

    try {
      // What is sent is worked out in one tested place (lib/tournamentChoices).
      const { fields, logos } = wizardPayload(formData, {
        toISO: localInputToISO,
        league: isLeagueFormat(formData.bracket_type),
      });
      const formDataToSend = new FormData();
      fields.forEach(([name, value]) => formDataToSend.append(name, value));
      setHelperRefusal(null);

      formDataToSend.append('is_draft', isDraft ? '1' : '0');

      if (logoFile) formDataToSend.append('tournament_logo', logoFile);
      if (rulesFile) formDataToSend.append('rules_document', rulesFile);
      if (bannerFile) formDataToSend.append('tournament_banner', bannerFile);
      // Only the logos chosen; `sponsor_logo_index` says whose each one is.
      logos.forEach((file) => formDataToSend.append('sponsor_logos', file));

      // Update the draft we opened, or create one if this is a new tournament.
      //
      // This was always a POST to CREATE, so pressing Save Draft twice made two
      // tournaments, and the second copy carried none of the images from the
      // first - which is why the logo and banner appeared to "not save".
      const data = draftId
        ? await ventFetch(API.TOURNAMENT.EDIT(draftId), {
            method: 'PUT',
            token,
            isFormData: true,
            body: formDataToSend,
          })
        : await ventFetch(API.TOURNAMENT.CREATE, {
            method: 'POST',
            token,
            isFormData: true,
            body: formDataToSend,
          });

      const tournamentId = data?.tournament_id || data?.tournament?.id || data?.id || null;
      // The readable address, so the organiser lands on the link they will copy.
      const tournamentSlug = data?.slug || data?.data?.slug || data?.tournament?.slug || null;

      // The repeat chosen on the schedule step becomes a blueprint of the
      // tournament just made, through the same door the console uses. Read
      // before the form is cleared. A refusal is shown, never swallowed: the
      // tournament exists, so the organiser lands on its console, where
      // Repeats can be set again.
      const repeatBody = isDraft ? null : repeatBodyFromWizard(formData, tournamentSlug, viewerZone());
      let repeatFailed = false;
      if (repeatBody) {
        try {
          await ventFetch('/tournament/blueprints/', { method: 'POST', token, body: repeatBody });
        } catch {
          repeatFailed = true;
        }
      }

      setStatusMessage({
        type: 'success',
        text: isDraft ? 'Tournament saved as draft.' : 'Tournament published successfully.',
      });

      // Move first. The form on screen is left as it is, so nobody watches
      // every section turn "Incomplete" under "published" (N8); only the
      // stored copy is dropped.
      if (isDraft) {
        router.push('/tournaments/drafts');
      } else if (repeatFailed && tournamentSlug) {
        router.push(`/tournaments/${tournamentSlug}/manage?repeat=failed`);
      } else if (tournamentId) {
        // Land on the readable address, which is what the organiser will copy.
        router.push(`/tournaments/${tournamentSlug || tournamentId}`);
      } else {
        router.push('/tournaments/drafts');
      }
      clearDraft(typeof window === 'undefined' ? null : window.localStorage);
      // The buttons stay busy until the next page is up, so nothing is made twice.
      return;
    } catch (error) {
      // A helper or a game setting the server refused names itself; take
      // the organiser to the step that holds it, with the row marked.
      if (error?.data?.who && HELPER_CODES.includes(error?.code)) {
        setHelperRefusal({
          who: error.data.who,
          // Name the person: "User not found" leaves the organiser guessing
          // which of several rows it means (walk, 4 December 2026).
          message: error.code === 'USER_NOT_FOUND'
            ? tt('helpers.noAccount', 'No account is called {who}. Check the spelling, or use their email to invite them.')
              .replace('{who}', () => error.data.who)
            : apiMessage(tt, error, 'helpers.refused', 'That helper could not be added.'),
        });
        setSelectedTab(2);
      } else {
        // Open the step that holds what was refused.
        const step = CODE_STEP[error?.code] || FIELD_STEP[error?.data?.field];
        if (step) setSelectedTab(step);
      }
      setStatusMessage({
        type: 'error',
        // The server's sentence when it wrote one for a person; never the
        // browser's ("Failed to fetch") or an exception's.
        text: apiMessage(tt, error, 'api.somethingWentWrong', 'Something went wrong. Try again in a moment.'),
      });
    }
    if (isDraft) setIsSavingDraft(false);
    else setIsPublishing(false);
  };

  const renderTabContent = () => {
    switch (selectedTab) {
      case 1:
        return (
          <BasicInfo
            logoFile={logoFile}
            bannerFile={bannerFile}
            formData={formData}
            setSelectedTab={setSelectedTab}
            updateFormData={updateFormData}
            updateFileData={updateFileData}
            handleSubmit={handleSubmit}
            isSavingDraft={isSavingDraft}
          />
        );
      case 2:
        return (
          <FormatParticipants
            formData={formData}
            setSelectedTab={setSelectedTab}
            updateLocalStorage={updateFormData}
            handleSubmit={handleSubmit}
            isSavingDraft={isSavingDraft}
            rulesFile={rulesFile}
            updateFileData={updateFileData}
            helperRefusal={helperRefusal}
          />
        );
      case 3:
        return (
          <PrizeDistribution
            formData={formData}
            setSelectedTab={setSelectedTab}
            updateLocalStorage={updateFormData}
            handleSubmit={handleSubmit}
            isSavingDraft={isSavingDraft}
          />
        );
      case 4:
        return (
          <SponsorsLinks
            formData={formData}
            updateLocalStorage={updateFormData}
            setSelectedTab={setSelectedTab}
            handleSubmit={handleSubmit}
            isSavingDraft={isSavingDraft}
          />
        );
      case 5:
        return (
          <Review
            formData={formData}
            handleSubmit={handleSubmit}
            setSelectedTab={setSelectedTab}
            isSavingDraft={isSavingDraft}
            isPublishing={isPublishing}
          />
        );
      default:
        return (
          <BasicInfo
            logoFile={logoFile}
            bannerFile={bannerFile}
            formData={formData}
            setSelectedTab={setSelectedTab}
            updateFormData={updateFormData}
            updateFileData={updateFileData}
            handleSubmit={handleSubmit}
            isSavingDraft={isSavingDraft}
          />
        );
    }
  };

  // Scrolled to, not just rendered. See the note on the banner below.
  useEffect(() => {
    if (statusMessage && bannerRef.current) {
      bannerRef.current.scrollIntoView({ behavior: scrollBehavior(), block: 'center' });
    }
  }, [statusMessage]);

  return (
    <div className={styles.createTournamentContainer}>
      {/* Brought into view when it appears. It renders at the top of a page
          several screens long and Publish is at the bottom, so a refusal was
          being announced somewhere nobody was looking - which reads exactly
          like the button doing nothing. */}
      {statusMessage && (
        <div
          ref={bannerRef}
          className={`${styles.statusBanner} ${statusMessage.type === 'success' ? styles.statusSuccess : styles.statusError}`}
          role="status"
        >
          {statusMessage.text}
        </div>
      )}
      {/* A way out, as the event wizard has (Apple review S20). */}
      <BackLink href="/tournaments">{tt('back.toTournaments', 'Back to tournaments')}</BackLink>
      <ProgressMenu selectedTab={selectedTab} setSelectedTab={setSelectedTab} />
      <div>{renderTabContent()}</div>
    </div>
  );
};

export default CreateTournamentComponent;
