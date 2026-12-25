'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import Header from '@/components/header/Header';
import MobileHeader from '@/components/mobile-header/MobileHeader';
import Sidebar from '@/components/sidebar/Sidebar';
import BottomMenu from '@/components/bottom-menu/BottomMenu';
import CreateTournamentComponent from '@/components/create-tournament-component/CreateTournamentComponent';
import { ventFetch, API, tokenFrom, toTournament } from '@/components/tournament-lib/tournamentApi';
import { clearDraft, readDraft, writeDraft } from '@/lib/wizardDraft';
import styles from './create-tournament.module.css';
import { draftToForm } from '@/lib/tournamentChoices';
import { isoToLocalInput } from '@/lib/datetime';
import { useT } from '@/i18n/LanguageProvider';
function CreateTournamentPageInner() {
  const tt = useT();
  const searchParams = useSearchParams();
  const draftId = searchParams.get('draft_id');
  const router = useRouter();
  const {
    data: session,
    status
  } = useSession();
  // The form reads the draft this browser holds, which the server cannot see.
  // Drawn on the server it is an empty form that is thrown away a moment later
  // with whatever was typed into it, so it waits for the browser.
  const [ready, setReady] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  useEffect(() => {
    if (!draftId) {
      // Anything stamped for a draft is refused by readDraft anyway, but
      // clearing it here means a browser that has been carrying somebody's
      // half-finished draft since before the stamp existed stops carrying it.
      const held = readDraft(localStorage, null);
      if (!Object.keys(held).length) clearDraft(localStorage);
      setReady(true);
      return undefined;
    }
    if (status === 'loading') return undefined;
    let cancelled = false;
    (async () => {
      try {
        clearDraft(localStorage);
        const token = tokenFrom(session);
        const data = await ventFetch(API.TOURNAMENT.VIEW(draftId), {
          token
        });
        const tournament = toTournament(data);
        // Who already helps run it (B5): shown on the wizard's staff step
        // so it never says "nobody yet" about a draft with helpers. Read
        // only there; a change to them is the console's (Actions tab).
        let existingStaff = [];
        try {
          const staffData = await ventFetch(`/tournament/${encodeURIComponent(draftId)}/staff/`, { token });
          existingStaff = [
            ...(staffData?.staff || []).map(p => ({ who: p.username, permissions: p.permissions || [] })),
            ...(staffData?.invites || []).map(i => ({ who: i.email, permissions: i.permissions || [], invited: true })),
          ];
        } catch {
          existingStaff = [];
        }
        if (tournament && !cancelled) {
          // Stamped with the draft it belongs to, so the "start a new
          // tournament" route cannot open pre-filled with it and POST a
          // second row - which is how one tournament became two.
          writeDraft(localStorage, { ...draftToForm(tournament, { toLocal: isoToLocalInput }), existing_staff: existingStaff }, draftId);
        }
      } catch (err) {
        // Renamed since the link was saved: reopen the draft at its new name.
        if (err?.code === 'SLUG_CHANGED' && err?.data?.slug && !cancelled) {
          router.replace(`/tournaments/create-tournament?draft_id=${encodeURIComponent(err.data.slug)}`);
          return;
        }
        // Do NOT fall through to the wizard. It reads its opening values from
        // localStorage, and that still holds the LAST tournament edited - so a
        // failed load here does not open an empty form, it opens somebody
        // else's tournament under this one's id, and Save writes it over the
        // real record. Stop and offer a retry instead.
        if (!cancelled) setLoadFailed(true);
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [draftId, session, status, router]);
  return <div className={styles.pageContainer}>
      <Header />
      <MobileHeader />
      <main className={styles.mainContainer}>
        <Sidebar />
        <h1 className={styles.srOnlyTitle}>
          {tt("createTournament.title", "Create a tournament")}
        </h1>
        {loadFailed ? <div className={styles.loadingState}>
            <div className={styles.loadingCard}>
              <span>{tt("createTournament.loadFailed", "This tournament could not be opened, so the form was left closed rather than risk saving over it.")}</span>
              <button type="button" className="btn grnBTN" onClick={() => window.location.reload()}>
                {tt("ui.tryAgain", "Try again")}
              </button>
            </div>
          </div> : ready ? <CreateTournamentComponent draftId={draftId} orgRef={draftId ? null : searchParams.get('org')} /> : <div className={styles.loadingState}>
            <div className={styles.loadingCard}>
              <div className={styles.spinner} />
              <span>{draftId ? tt("ui.loading.draft.b83b", "Loading your draft…") : tt("createTournament.opening", "Opening the form")}</span>
            </div>
          </div>}
      </main>
      <BottomMenu />
    </div>;
}
const CreateTournament = () => <Suspense fallback={<div className={styles.pageContainer} />}>
    <CreateTournamentPageInner />
  </Suspense>;
export default CreateTournament;