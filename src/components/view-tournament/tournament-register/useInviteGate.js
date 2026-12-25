'use client';

// The invite code of one registration (742): carried from the join link, kept
// on this device through a card payment or a saved registration, and asked for
// when a closed tournament is opened without one. The link is checked before
// the first step, so nothing is paid towards an entry that would be refused.

import { useCallback, useEffect, useRef, useState } from 'react';
import { ventFetch } from '@/components/tournament-lib/tournamentApi';
import { cleanInviteCode, inviteMessage, inviteStateProblem, recallInvite, rememberInvite } from '@/lib/invites';
import { useT } from '@/i18n/LanguageProvider';

const CLOSED = ['protected', 'private'];

export default function useInviteGate({ tournament, isOpen, token, given }) {
  const tt = useT();
  const slug = tournament?.slug || '';
  const closed = CLOSED.includes(tournament?.tournament_visibility);
  const [code, setCode] = useState('');
  const [passed, setPassed] = useState(false);
  const [checking, setChecking] = useState(false);
  const [problem, setProblem] = useState('');
  // The words change identity on most renders; the check must not.
  const ttRef = useRef(tt);
  ttRef.current = tt;

  const check = useCallback(async (candidate) => {
    const t = ttRef.current;
    const clean = cleanInviteCode(candidate);
    if (!clean) {
      setProblem(t('api.INVITE_NOT_FOUND', 'That code is not one of this tournament\'s. Check it with whoever sent it.'));
      return;
    }
    setChecking(true);
    setProblem('');
    try {
      const link = await ventFetch(`/tournament/${encodeURIComponent(slug)}/join/${encodeURIComponent(clean)}/`, { token });
      const shut = inviteStateProblem(t, link);
      if (shut) {
        setProblem(shut);
        rememberInvite(slug, '');
      } else {
        setCode(clean);
        rememberInvite(slug, clean);
        setPassed(true);
      }
    } catch (err) {
      setProblem(inviteMessage(t, err, 'invite.checkFailed', 'That code could not be checked. Try again.'));
      if (err?.code === 'INVITE_NOT_FOUND') rememberInvite(slug, '');
    } finally {
      setChecking(false);
    }
  }, [slug, token]);

  useEffect(() => {
    if (!isOpen || !slug) return;
    const kept = cleanInviteCode(given) || recallInvite(slug);
    // Kept for the payment step even if the check says no: a card payment
    // coming back goes straight there and the server decides.
    setCode(kept);
    if (!closed) {
      // The public door is open anyway: the code goes along to be counted.
      if (cleanInviteCode(given)) rememberInvite(slug, kept);
      return;
    }
    if (token && kept) check(kept);
  }, [isOpen, slug, closed, token, given, check]);

  const forget = useCallback(() => {
    rememberInvite(slug, '');
    setCode('');
    setPassed(false);
  }, [slug]);

  return { code, passed: !closed || passed, checking, problem, check, forget };
}
