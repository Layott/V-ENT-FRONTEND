'use client';

import { useVerification } from '@/lib/platformModules';
import { mediaUrl, hideBroken } from '@/lib/mediaUrl';
import { useState, useEffect, useCallback, useRef, Suspense } from 'react';
import { useSession } from 'next-auth/react';
import { getJson } from '@/lib/apiCache';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import Sidebar from '@/components/sidebar/Sidebar';
import Header from '@/components/header/Header';
import MobileHeader from '@/components/mobile-header/MobileHeader';
import BottomMenu from '@/components/bottom-menu/BottomMenu';
import OverviewPanel from '@/components/profile-panels/OverviewPanel';
import ActivityPanel from '@/components/profile-panels/ActivityPanel';
import WaitingReviews from '@/components/reviews/WaitingReviews';
import ChallengesPanel from '@/components/profile-panels/ChallengesPanel';
import GalleryPanel from '@/components/profile-panels/GalleryPanel';
import SocialLinksPanel from '@/components/profile-panels/SocialLinksPanel';
import FavoriteGamesPanel from '@/components/profile-panels/FavoriteGamesPanel';
import EmptyStatePanel from '@/components/profile-panels/EmptyStatePanel';
import { jsonHeaders } from '@/lib/authHeader';
import styles from './user-profile.module.css';
import FounderBadge from '@/components/founder-badge/FounderBadge';
import { useT } from '@/i18n/LanguageProvider';
import { useTx } from '@/i18n/LanguageProvider';
import { apiMessage } from '@/lib/apiMessage';
import { formatNumber } from '@/lib/datetime';
import { linkTo } from '@/lib/share';
import NeedsAccount from '@/components/needs-account/NeedsAccount';
import { markScrimDown, isScrimClick } from '@/lib/scrim';
const TABS = [{
  id: 'overview',
  label: 'Overview'
}, {
  id: 'activity',
  label: 'Activity'
}, {
  id: 'gallery',
  label: 'Image Gallery'
}, {
  id: 'social',
  label: 'Social Links'
}, {
  id: 'games',
  label: 'Favorite Games'
}, {
  // CEO: "the results should also show on their profiles as history".
  id: 'challenges',
  label: 'Challenges'
}];

// ── helpers ───────────────────────────────────────────────────────────────


// Normalise a favorite-games value (string or object) into { name, cover } for
// the Favorite Games panel + Overview strip.
const normaliseGame = g => typeof g === 'string' ? {
  name: g
} : g;

// Normalise a gallery record from GET /auth/get-user-gallery/ into the shape
// GalleryPanel expects. The backend returns absolute URLs; we tolerate a few
// possible field names.
const normaliseGalleryImage = (img, idx) => {
  if (!img) return null;
  if (typeof img === 'string') return {
    id: `img_${idx}`,
    url: img,
    category: 'highlights'
  };
  return {
    id: img.id ?? img.image_id ?? `img_${idx}`,
    url: img.url || img.image || img.image_url || img.src,
    // Which of the two kinds this is. The panel groups and labels by it, and a
    // released esports picture is the only kind an organiser may use, so the
    // distinction has to survive the mapper rather than be flattened into a
    // decorative category.
    kind: img.kind || 'personal',
    is_released: !!img.is_released,
    caption: img.caption || ''
  };
};

// ── component ─────────────────────────────────────────────────────────────

const UserProfileContent = ({
  slug: slugFromPath
}) => {
  const tx = useTx();
  const tt = useT();
  const verification = useVerification();
  const {
    data: session,
    status
  } = useSession();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [profileData, setProfileData] = useState(null);
  const [galleryImages, setGalleryImages] = useState([]);
  const [myTeams, setMyTeams] = useState([]);
  const [myTournaments, setMyTournaments] = useState([]);
  const [rankStats, setRankStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('overview');
  const [showMore, setShowMore] = useState(false);

  // Block, mute and report. Read once so the menu is right on first paint:
  // a menu that says Block and flips to Unblock a second later reads as a bug.
  const [safety, setSafety] = useState({
    blocked: false, muted: false, reported: false, reasons: [],
  });
  const [safetyBusy, setSafetyBusy] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('harassment');
  const [reportDetail, setReportDetail] = useState('');

  const [following, setFollowing] = useState(false);
  // How many people follow this account. Shown beside the button, because
  // a follow count nobody can see is a number nobody acts on.
  const [followerCount, setFollowerCount] = useState(0);

  // Seeded from the payload, which carries both since people gained a follower
  // table. Without this the button opens saying Follow to somebody who already
  // does, and pressing it would unfollow them.
  useEffect(() => {
    if (!profileData) return;
    setFollowing(!!profileData.is_following);
    setFollowerCount(profileData.follower_count ?? 0);
  }, [profileData]);
  const [toast, setToast] = useState('');
  const moreMenuRef = useRef(null);
  const apiBase = process.env.NEXT_PUBLIC_API_URL || '';
  const profileId = slugFromPath || searchParams.get('id');
  const sessionUserId = session?.user?.id || null;
  const isOwner = !profileId || profileId === sessionUserId;

  // Block, mute and report, read once so the menu is right on first paint: a
  // menu that says Block and flips to Unblock a second later reads as a bug.
  //
  // This sits BELOW `isOwner` on purpose. It was above, and `isOwner` is a
  // `const` declared here, so naming it in the dependency array read it before
  // its initialiser had run - a temporal dead zone, which React reports as
  // "Cannot access 'eP' before initialization" from a minified bundle and
  // which white-screened every profile page on the site.
  //
  // Nothing caught it: the build compiles it, the linter allows it, and the
  // page it broke is not one the walk happened to open.
  const safetyTarget = profileData?.username || null;

  useEffect(() => {
    const token = session?.user?.sessionToken;
    if (!safetyTarget || isOwner || status !== 'authenticated' || !token) return;
    (async () => {
      try {
        const res = await fetch(
          `${process.env.NEXT_PUBLIC_API_URL}/user/${encodeURIComponent(safetyTarget)}/safety/`,
          { headers: { Authorization: `Bearer ${token}` } });
        const body = await res.json();
        if (body?.status === 'success') setSafety(body.data);
      } catch {
        // The menu still works; it just opens showing the default labels.
      }
    })();
  }, [safetyTarget, isOwner, status, session?.user?.sessionToken]);

  // A named profile - /u/temi, or ?id= - is public, and it is the most
  // linkable page the platform has: somebody searching a gamertag should land
  // on it rather than on a sign-in screen. The route is no longer gated in
  // middleware for that reason.
  //
  // Bare /user-profile still means "mine", and there is no mine without an
  // account, so that one case sends a signed-out visitor to sign in. Guarding
  // the case rather than the route is what lets the other one be indexed.
  useEffect(() => {
    if (profileId) return;
    if (status === 'unauthenticated') {
      router.replace('/login?next=%2Fuser-profile');
    }
  }, [profileId, status, router]);

  // ── Sync tab with URL ──
  useEffect(() => {
    const t = searchParams.get('tab');
    if (t && TABS.some((tab) => tab.id === t)) setTab(t);
  }, [searchParams]);
  const setActiveTab = next => {
    setTab(next);
    const params = new URLSearchParams(searchParams.toString());
    params.set('tab', next);
    // Stay on the address we are actually on. This hardcoded `/user-profile`,
    // so pressing any tab while reading somebody ELSE'S profile threw their
    // username away and landed on your own - which is exactly what the CEO
    // saw. The org manage screen had the same fault for the same reason.
    const base = slugFromPath
      ? `/u/${encodeURIComponent(slugFromPath)}`
      : '/user-profile';
    router.push(`${base}?${params.toString()}`, {
      scroll: false
    });
  };

  // No blanket auth gate any more. A named profile is public - see the guard
  // above, which sends only the "my own profile" case to sign in. This used to
  // push every signed-out visitor to /login, which is what made the most
  // linkable page on the platform unreachable from a search result.

  // ── Fetch profile ──
  useEffect(() => {
    // A named profile loads without a session; the API serves it to anybody
    // and still applies the owner's privacy setting itself. Only wait for the
    // session when there is no name in the URL, because then the profile being
    // asked for is the viewer's own.
    if (status === 'loading') return;
    if (!profileId && !session?.user?.sessionToken) return;
    const fetchProfile = async () => {
      setLoading(true);
      try {
        const targetId = profileId || sessionUserId;
        const url = isOwner ? `${apiBase}/auth/get-user-informations/?user_id=${targetId}` : `${apiBase}/user/${targetId}/profile/`;
        const data = await getJson(url, {
          // Sent when there is one: the API reads it to decide whether a
          // private profile may be shown to this particular viewer.
          token: session?.user?.sessionToken,
          ttl: 3000
        });
        const raw = data.data || data;
        if (raw) {
          raw.profile_picture = mediaUrl(raw.profile_picture || raw.profile_pic);
          raw.banner = mediaUrl(raw.banner || raw.banner_picture);
          if (typeof raw.interests === 'string') {
            try {
              raw.interests = JSON.parse(raw.interests);
            } catch {
              raw.interests = [];
            }
          }
          setProfileData(raw);
          if (isOwner) {
            try {
              localStorage.setItem('userProfile', JSON.stringify(raw));
            } catch {}
            window.dispatchEvent(new Event('vent:profile-updated'));
          }
        }
      } catch (err) {
        // Only ever fall back to the stored copy when the profile being asked
        // for is the reader's own. It used to fall back unconditionally, so a
        // failed request for somebody else's profile drew the reader's name
        // and face under that person's address - wrong in the way nobody
        // notices, because the page looks fine.
        if (isOwner) {
          try {
            const stored = localStorage.getItem('userProfile');
            if (stored) setProfileData(JSON.parse(stored));
          } catch {}
        }
      } finally {
        setLoading(false);
      }
    };
    fetchProfile();
  }, [status, session, profileId, sessionUserId, isOwner, apiBase]);

  // ── Fetch teams, tournaments and ranking ──
  // GET /auth/get-user-informations/ returns none of these, so the profile used
  // to render "No teams" for an organizer who owns one.
  useEffect(() => {
    // Somebody else's teams and tournaments come from THEIR profile payload.
    //
    // This block used to run for every profile and read /team/my-teams/,
    // /tournament/get-organizer-tournaments/ and /ranking/, all of which are
    // scoped to the signed-in account. So opening another player's profile
    // showed the reader their own teams, their own tournaments and their own
    // rank under that player's name. It is the second half of the CEO's report:
    // the tabs went to the wrong page, and the data on them was the wrong
    // person's.
    if (!isOwner) {
      setMyTeams(Array.isArray(profileData?.teams) ? profileData.teams : []);
      setMyTournaments(Array.isArray(profileData?.tournaments) ? profileData.tournaments : []);
      setRankStats(null);
      return undefined;
    }
    if (status !== 'authenticated' || !session?.user?.sessionToken) return undefined;
    let cancelled = false;
    const controller = new AbortController();
    (async () => {
      const get = async path => {
        try {
          const body = await getJson(`${apiBase}${path}`, {
            token: session.user.sessionToken,
            ttl: 3000
          });
          return body?.data ?? null;
        } catch {
          return null;
        }
      };
      const [teams, organizerTournaments, rankings] = await Promise.all([get('/team/my-teams/'), get('/tournament/get-organizer-tournaments/'), get('/ranking/')]);
      if (cancelled) return;
      setMyTeams(Array.isArray(teams) ? teams : teams?.teams || []);
      // A profile lists what this person organised, not what their
      // organisation did.
      setMyTournaments(Array.isArray(organizerTournaments) ? organizerTournaments.filter(t => t?.role !== 'org') : []);
      const me = (rankings?.players || []).find(p => p.is_session_user) || null;
      setRankStats(me);
    })();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [status, session, apiBase, isOwner, profileData]);

  // ── Fetch gallery (real endpoint: GET /auth/get-user-gallery/) ──
  useEffect(() => {
    if (status !== 'authenticated' || !session?.user?.sessionToken) return;
    // The gallery endpoint is Bearer-scoped to the signed-in user. For other
    // users' profiles, fall back to any gallery embedded in the profile payload.
    if (!isOwner) {
      // Their pictures: the personal ones the profile chose to show, plus any
      // esports pictures they have released. Both arrive on the payload.
      const embedded = [
        ...(Array.isArray(profileData?.gallery) ? profileData.gallery : []),
        ...(Array.isArray(profileData?.esports_images) ? profileData.esports_images : []),
      ];
      setGalleryImages(embedded.map(normaliseGalleryImage).filter(Boolean));
      return;
    }
    let cancelled = false;
    const fetchGallery = async () => {
      try {
        const data = await getJson(`${apiBase}/auth/get-user-gallery/`, {
          token: session.user.sessionToken,
          ttl: 3000
        });
        const payload = data.data || data;
        const list = payload.images || payload.gallery || (Array.isArray(payload) ? payload : []);
        if (!cancelled) {
          setGalleryImages(list.map(normaliseGalleryImage).filter(Boolean));
        }
      } catch (err) {
        if (!cancelled) setGalleryImages([]);
      }
    };
    fetchGallery();
    return () => {
      cancelled = true;
    };
  }, [status, session, isOwner, apiBase, profileData]);

  // ── More-menu click-away ──
  useEffect(() => {
    const handler = e => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target)) {
        setShowMore(false);
      }
    };
    if (showMore) document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [showMore]);
  const showToast = useCallback(msg => {
    setToast(msg);
    setTimeout(() => setToast(''), 2500);
  }, []);
  if (loading || status === 'loading') {
    return <div className={styles.pageContainer}>
        <Header />
        <MobileHeader />
        <main className={styles.mainContainer}>
          <Sidebar />
          <div className={styles.rightPaneContainer}>
            {/* Render the tab row + an h1 placeholder in the loading state too -
                the URL `?tab=...` is the source of truth and the audit checks
                the tabs are visible before profile data lands. */}
            <section className={styles.heroCard}>
              <div className={styles.heroBanner} />
              <div className={styles.heroMeta}>
                <div className={styles.heroIdentity}>
                  <div className={styles.avatarWrap}>
                    <div className={styles.avatarFallback}>?</div>
                  </div>
                  <div className={styles.identityInfo}>
                    <div className={styles.identityNameRow}><span>{tt("ui.loading.profile.548f", "Loading profile…")}</span></div>
                  </div>
                </div>
              </div>
              <div className={styles.profileTabs} role="tablist">
                {TABS.map(t => <button key={t.id} type="button" className={`${styles.profileTab} ${tab === t.id ? styles.profileTabActive : ''}`} onClick={() => setActiveTab(t.id)} role="tab" aria-selected={tab === t.id}>
                    {tx(t.label)}
                  </button>)}
              </div>
            </section>
            <div className={styles.loadingState}>{tt("ui.loading.profile.548f", "Loading profile…")}</div>
          </div>
        </main>
        <BottomMenu />
      </div>;
  }
  if (!profileData) {
    return <div className={styles.pageContainer}>
        <Header />
        <MobileHeader />
        <main className={styles.mainContainer}>
          <Sidebar />
          <div className={styles.rightPaneContainer}>
            <div className={styles.errorState}>
              <div style={{
              textAlign: 'center'
            }}>
                <p>{tt("ui.profile.not.available.30b5", "Profile not available.")}</p>
                <Link href="/login" className="btn redBTN" style={{
                display: 'inline-block',
                marginTop: 12,
                padding: '8px 16px',
                borderRadius: 6,
                color: '#fff',
                textDecoration: 'none'
              }}>{tt("ui.login.4e5a", "Log in")}</Link>
              </div>
            </div>
          </div>
        </main>
        <BottomMenu />
      </div>;
  }
  const fullName = profileData.full_name || profileData.fullname || profileData.username || 'Unknown';
  const username = profileData.username || 'username';

  // One handler for all three, because they are the same request with a
  // different noun and three copies would drift.
  const runSafety = async (what, on, extra = {}) => {
    const token = session?.user?.sessionToken;
    if (!token || !safetyTarget) {
      router.push(`/login?next=${encodeURIComponent(window.location.pathname)}`);
      return;
    }
    setSafetyBusy(true);
    setShowMore(false);
    try {
      const res = await fetch(
        `${process.env.NEXT_PUBLIC_API_URL}/user/${encodeURIComponent(safetyTarget)}/${what}/`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ [what]: on, ...extra }),
        });
      const body = await res.json();
      if (body?.status === 'success') {
        setSafety(s => ({
          ...s,
          blocked: what === 'block' ? on : s.blocked,
          muted: what === 'mute' ? on : s.muted,
          reported: what === 'report' ? true : s.reported,
        }));
        showToast(body.message || 'Done.');
        setReportOpen(false);
      } else {
        showToast(apiMessage(tt, body, 'api.failed', 'That did not work.'), 'error');
      }
    } catch {
      showToast(tt('api.NETWORK_UNREACHABLE',
        'Could not reach the server. Check the connection and try again.'), 'error');
    } finally {
      setSafetyBusy(false);
    }
  };
  const bio = profileData.description || profileData.bio || '';
  // "Lagos, Nigeria" when both halves are known, otherwise whichever half is.
  // Both come from the daily location refresh at sign-in.
  const country = [profileData.state, profileData.country || profileData.location].map(part => (part || '').trim()).filter(Boolean).join(', ');
  const verified = Boolean(verification && (profileData.is_verified || profileData.kyc_verified));
  const avatarUrl = profileData.profile_picture;
  const bannerUrl = profileData.banner;
  const interests = Array.isArray(profileData.interests) ? profileData.interests : [];
  const socialLinks = Array.isArray(profileData.social_links) ? profileData.social_links : [];
  const gamingAccounts = Array.isArray(profileData.gamingAccounts) || Array.isArray(profileData.gaming_accounts) ? profileData.gamingAccounts || profileData.gaming_accounts || [] : [];

  // Favorite Games - real data from GET /auth/get-user-informations/.
  const favoriteGames = (Array.isArray(profileData.favorite_games) ? profileData.favorite_games : []).map(normaliseGame);

  // Achievements - real data from the profile payload.
  const achievements = Array.isArray(profileData.achievements) ? profileData.achievements : [];

  // Activity - no dedicated activity endpoint exists yet (BE-GAP). Render the
  // real values if the profile payload carries them, otherwise a graceful
  // empty state. TODO(M2): wire GET tournament/event history once BE ships it.
  const tournaments = Array.isArray(profileData.tournaments) && profileData.tournaments.length ? profileData.tournaments : myTournaments;
  const events = Array.isArray(profileData.events) ? profileData.events : [];

  // Empty state detection: zero meaningful data
  const isEmpty = interests.length === 0 && socialLinks.length === 0 && gamingAccounts.length === 0 && favoriteGames.length === 0 && tournaments.length === 0 && events.length === 0 && myTeams.length === 0 && galleryImages.length === 0;
  // Following somebody, for real.
  //
  // This flipped a local boolean and showed a toast. Nothing was sent
  // anywhere, so the button said "Following" until the page was reloaded and
  // then said "Follow" again, and the person being followed never heard about
  // it. People had no follower table at all until 7 September 2026; now they
  // do, and this is what writes to it.
  const handleFollow = async () => {
    if (!session?.user?.sessionToken) {
      return showToast(tt('follow.signIn', 'Sign in to follow people.'), 'error');
    }
    const wasFollowing = following;
    // Moved first, so the button answers the press immediately. Put back if
    // the request is refused, rather than leaving a lie on screen.
    setFollowing(!wasFollowing);
    try {
      const res = await fetch(
        `${process.env.NEXT_PUBLIC_API_URL}/auth/follow/user/${encodeURIComponent(username)}/`,
        {
          method: wasFollowing ? 'DELETE' : 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.user.sessionToken}`,
          },
          body: wasFollowing ? undefined : JSON.stringify({}),
        });
      const body = await res.json().catch(() => ({ status: 'error' }));
      if (body?.status !== 'success') {
        setFollowing(wasFollowing);
        return showToast(apiMessage(tt, body, 'api.somethingWentWrong',
                                    'That did not go through.'), 'error');
      }
      setFollowing(!!body.data.is_following);
      setFollowerCount(body.data.follower_count ?? 0);
      showToast(body.data.is_following
        ? tt('msg.followingShort', 'Following')
        : tt('msg.unfollowedShort', 'Unfollowed'));
    } catch (err) {
      setFollowing(wasFollowing);
      showToast(apiMessage(tt, err, 'api.somethingWentWrong',
                           'That did not go through.'), 'error');
    }
  };
  // Direct messages exist. This button said "DMs coming soon" and did nothing,
  // so the only way to message somebody was to go to Community, open DMs, and
  // type their handle from memory. It opens the composer with them already
  // chosen.
  //
  // Whether it is shown at all comes from the API, which reads the person's own
  // `allow_direct_messages` setting - so somebody who has switched messages off
  // is not offered a button that would be refused.
  const canMessage = !isOwner && profileData?.can_message === true;
  const handleMessage = () => {
    const handle = profileData?.username;
    if (!handle) return;
    router.push(`/community?tab=dms&to=${encodeURIComponent(handle)}`);
  };
  // window.location.href is /user-profile with nothing on it, so the button was
  // copying a link that showed the reader their own profile - or the login
  // screen. The link now names whose profile it is.
  // By username, never the account number: linkTo.profile is the one builder
  // (CEO, 30 September 2026: slugs everywhere, a shared team link showed /29).
  const handleShare = async () => {
    const link = profileData?.username
      ? `${window.location.origin}${linkTo.profile(profileData)}`
      : window.location.href;
    try {
      await navigator.clipboard.writeText(link);
      showToast(tt("msg.profileLinkCopied", "Profile link copied"));
    } catch {
      // Clipboard access can be refused outright. Say what the link is rather
      // than claiming a copy that did not happen.
      showToast(link);
    }
  };
  return <div className={styles.pageContainer}>
      <Header fullName={profileData.full_name || profileData.fullname || ''} username={username} profilePicture={avatarUrl} />
      <MobileHeader />

      <main className={styles.mainContainer}>
        <Sidebar />

        <div className={styles.rightPaneContainer}>

          {/* HERO CARD */}
          <section className={styles.heroCard}>
            <div className={styles.heroBanner}>
              {bannerUrl ? <img onError={hideBroken} className={styles.heroBannerImg} src={mediaUrl(bannerUrl)} alt={tt("ui.banner.c8af", "Banner")} /> : null}
              {isOwner && <Link href="/edit-user-profile?panel=info" className={styles.changeBannerBtn}
                  aria-label={tt("ui.change.banner.6da4", "Change Banner")}>
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" /><circle cx="12" cy="13" r="4" /></svg>
                  <span>{tt("ui.change.banner.6da4", "Change Banner")}</span>
                </Link>}
            </div>

            <div className={styles.heroMeta}>
              <div className={styles.heroIdentity}>
                <div className={styles.avatarWrap}>
                  {avatarUrl ? <img onError={hideBroken} src={mediaUrl(avatarUrl)} alt={fullName} /> : <div className={styles.avatarFallback}>
                      {fullName.split(' ').slice(0, 2).map(w => w[0] || '').join('').toUpperCase() || '?'}
                    </div>}
                </div>
                <div className={styles.identityInfo}>
                  <div className={styles.identityNameRow}>
                    <h1 className={styles.identityName}>{fullName}</h1>
                    {/* Only when the person is actually wearing it - the server
                        reports founder_badge as false for a founder who
                        switched it off. */}
                    {profileData.founder_badge && <FounderBadge size="lg" />}
                    {verified && <span className={styles.verifiedBadge} title={tt("ui.verified.aed3", "Verified")}>
                        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3"><polyline points="20 6 9 17 4 12" /></svg>
                      </span>}
                    {isEmpty && isOwner && <span className={styles.newBadge}>{tt("ui.new.6403", "New")}</span>}
                  </div>
                  <div className={styles.identityHandle}>@{username}</div>
                  {country && <div className={styles.identityLoc}>
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" /><circle cx="12" cy="10" r="3" /></svg>
                      {country}
                    </div>}
                </div>
              </div>

              <div className={styles.heroActions}>
                <button type="button" className={styles.heroBtn} onClick={handleShare}>
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" /><polyline points="16 6 12 2 8 6" /><line x1="12" y1="2" x2="12" y2="15" /></svg>
                  {tt("ui.share.09ca", "Share")}
                </button>
                {isOwner ? <Link href="/edit-user-profile" className={styles.heroBtn}>
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" /><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" /></svg>
                    {tt("ui.edit.profile.cd28", "Edit Profile")}
                  </Link> : status === 'unauthenticated' ? <NeedsAccount compact action={tt('profile.followAction', 'follow or message')} /> : <>
                    <button type="button" className={`${styles.heroBtn} ${following ? styles.heroBtnFollowing : styles.heroBtnPrimary}`} onClick={handleFollow}>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="8.5" cy="7" r="4" /><line x1="20" y1="8" x2="20" y2="14" /><line x1="23" y1="11" x2="17" y2="11" /></svg>
                      {following ? tt('org.following', 'Following') : tt('org.follow', 'Follow')}
                      {followerCount > 0 && ` · ${formatNumber(followerCount)}`}
                    </button>
                    {/* When there is no Message button, SAY why. Without this a
                        viewer cannot tell "they have messages off" from "the
                        page is broken", and the second is what people assume.
                        It reports the person's OWN stated setting, never
                        anything derived from the viewer: somebody who has been
                        blocked sees exactly what somebody who simply is not
                        allowed sees. */}
                    {!isOwner && !canMessage && profileData?.message_policy === 'nobody' && <span className={styles.heroNote}>
                      {tt('profile.dmNobody', 'Not accepting messages')}
                    </span>}
                    {!isOwner && !canMessage && profileData?.message_policy === 'followers' && <span className={styles.heroNote}>
                      {tt('profile.dmFollowers', 'Only accepts messages from people they follow')}
                    </span>}
                    {canMessage && <button type="button" className={styles.heroBtn} onClick={handleMessage}>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" /></svg>
                      {tt("ui.message.68f4", "Message")}
                    </button>}
                    <div ref={moreMenuRef} style={{
                  position: 'relative'
                }}>
                      {status === 'authenticated' && <button type="button" className={styles.heroIconBtn} onClick={() => setShowMore(s => !s)} aria-label={tt("ui.more.4bab", "More")}>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="5" r="1.5" fill="currentColor" /><circle cx="12" cy="12" r="1.5" fill="currentColor" /><circle cx="12" cy="19" r="1.5" fill="currentColor" /></svg>
                      </button>}
                      {/* Real, as of 2 September 2026. All three used to show
                          a toast and make no request, so somebody who blocked a
                          harasser was told it worked. The label now reflects
                          what is actually true for this viewer, read once from
                          /user/<name>/safety/ so the menu is right on first
                          paint rather than flipping a moment later. */}
                      {showMore && status === 'authenticated' && <div className={styles.moreMenu}>
                          <button type="button" disabled={safetyBusy} onClick={() => runSafety('mute', !safety.muted)}>
                            {safety.muted
                              ? tt('safety.unmute', 'Unmute')
                              : tt('safety.mute', 'Mute')}
                          </button>
                          <button type="button" className={styles.danger} disabled={safetyBusy} onClick={() => runSafety('block', !safety.blocked)}>
                            {safety.blocked
                              ? tt('safety.unblock', 'Unblock')
                              : tt('safety.block', 'Block')}
                          </button>
                          <button type="button" className={styles.danger} disabled={safetyBusy || safety.reported} onClick={() => { setShowMore(false); setReportOpen(true); }}>
                            {safety.reported
                              ? tt('safety.reported', 'Reported')
                              : tt('safety.report', 'Report')}
                          </button>
                        </div>}
                    </div>
                  </>}

                {/* Report asks why. A report with no reason and no location is
                    a report nobody can action, and the queue fills with rows a
                    moderator has to go and investigate from scratch. */}
                {reportOpen && status === 'authenticated' && <div className={styles.reportOverlay} onPointerDown={markScrimDown} data-scrim="" onClick={e => { if (isScrimClick(e)) setReportOpen(false); }}>
                    <div className={styles.reportPanel} role="dialog" aria-modal="true">
                      <p className={styles.reportTitle}>
                        {tt('safety.reportTitle', 'Report @{name}').replace('{name}', username)}
                      </p>
                      <p className={styles.reportHint}>
                        {tt('safety.reportHint', 'A moderator reads every report. They are not told who reported them.')}
                      </p>
                      <label className={styles.reportLabel}>
                        {tt('safety.reportReason', 'What is the problem?')}
                        <select className={styles.reportSelect} value={reportReason} onChange={e => setReportReason(e.target.value)}>
                          {(safety.reasons || []).map(r => <option key={r.key} value={r.key}>{tt(`reportReason.${r.key}`, r.label)}</option>)}
                        </select>
                      </label>
                      <label className={styles.reportLabel}>
                        {tt('safety.reportDetail', 'Anything else that would help')}
                        <textarea className={styles.reportText} rows={4} value={reportDetail} onChange={e => setReportDetail(e.target.value)} placeholder={tt('safety.reportPlaceholder', 'What happened, and where')} />
                      </label>
                      <div className={styles.reportActions}>
                        <button type="button" className={styles.reportSend} disabled={safetyBusy} onClick={() => runSafety('report', true, { reason: reportReason, detail: reportDetail, context: 'profile' })}>
                          {tt('safety.reportSend', 'Send report')}
                        </button>
                        <button type="button" className={styles.reportCancel} onClick={() => setReportOpen(false)}>
                          {tt('ui.cancel.77df', 'Cancel')}
                        </button>
                      </div>
                    </div>
                  </div>}
              </div>
            </div>

            {bio && <p className={styles.heroBio}>{bio}</p>}

            {/* Tabs */}
            <div className={styles.profileTabs} role="tablist">
              {TABS.map(t => <button key={t.id} type="button" className={`${styles.profileTab} ${tab === t.id ? styles.profileTabActive : ''}`} onClick={() => setActiveTab(t.id)} role="tab" aria-selected={tab === t.id}>
                  {tx(t.label)}
                  {t.id === 'activity' && tournaments.length + events.length > 0 && <span className={styles.tabCount}>{tournaments.length + events.length}</span>}
                </button>)}
            </div>
          </section>

          {/* PANELS */}
          <div className={styles.panelArea}>
            {tab === 'activity' && isOwner ? <WaitingReviews /> : null}
            {isEmpty && isOwner ? <EmptyStatePanel achievementsTotal={achievements.length} /> : tab === 'overview' ? <OverviewPanel interests={interests} gamingAccounts={gamingAccounts} socialLinks={socialLinks} walletBalance={profileData.wallet_balance ?? 0} penaltyPoints={profileData.penalty_point ?? profileData.penalty_points ?? 0} rank={rankStats?.rank ?? profileData.rank ?? null} tournamentsPlayed={tournaments.filter(t => !t.role || /player/.test(t.role)).length} wins={rankStats?.wins ?? profileData.wins ?? 0} losses={rankStats?.losses ?? profileData.losses ?? 0} favoriteGames={favoriteGames} achievements={achievements} isOwner={isOwner} onAddGame={() => router.push('/edit-user-profile?panel=games')} onSeeAll={() => setActiveTab('games')} /> : tab === 'activity' ? <ActivityPanel tournaments={tournaments} events={events} /> : tab === 'gallery' ? <GalleryPanel images={galleryImages} isOwner={isOwner} sessionToken={session?.user?.sessionToken || null} onUploaded={added => setGalleryImages(prev => [...added.map(normaliseGalleryImage).filter(Boolean), ...prev])} /> : tab === 'social' ? <SocialLinksPanel socialLinks={socialLinks} /> : tab === 'games' ? <FavoriteGamesPanel games={favoriteGames} /> : tab === 'challenges' ? <ChallengesPanel username={username} /> : null}
          </div>
        </div>
      </main>

      <BottomMenu />

      {toast && <div className={styles.toast}>{toast}</div>}
    </div>;
};
const UserProfile = () => {
  const tt = useT();
  return <Suspense fallback={<div style={{
    minHeight: '100vh',
    backgroundColor: '#131316',
    color: '#A7A6A6',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center'
  }}>
      {tt("ui.loading.33ce", "Loading…")}
    </div>}>
    <UserProfileContent />
  </Suspense>;
};
export default UserProfile;

// Exported so the slug route can render it.
export { UserProfileContent };