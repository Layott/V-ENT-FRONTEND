import { mediaUrl } from '@/lib/mediaUrl';
import { useState, useEffect, useRef } from 'react';
import Image from '@/components/media-image/MediaImage';
import Link from 'next/link';
import { FiArrowLeft } from "react-icons/fi";
import { MdKeyboardArrowRight, MdOutlineClose } from "react-icons/md";
import { FcSearch } from "react-icons/fc";
import { CiSearch } from "react-icons/ci";
import { FaCaretDown } from "react-icons/fa";
import { IoNotificationsOutline } from "react-icons/io5";
import profileImageSmall from "@/images/signed_in_user_small.webp";
import breadCrumbTitles from './BreadCrumbData';
import { unreadCount } from '@/components/notifications/notificationsApi';
import NotificationDrawer from '@/components/notifications/NotificationDrawer';
import { getJson } from '@/lib/apiCache';
import styles from './header.module.css';
import { useRouter } from 'next/navigation';
import { useRoutePath } from '@/lib/routePath';
import { useT } from '@/i18n/LanguageProvider';
import { useTx } from '@/i18n/LanguageProvider';
import { useSession } from "next-auth/react";
import { logOut } from '@/lib/logout';
import { askToLeave } from '@/lib/unsaved';
import FounderBadge from '@/components/founder-badge/FounderBadge';
import { useViewer } from '@/lib/gating';

const Header = ({
  className = ''
}) => {
  const tx = useTx();
  const tt = useT();
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchBarVisible, setIsSearchBarVisible] = useState(false);
  const [profileImage, setProfileImage] = useState(null);
  const [fullName, setFullName] = useState(null);
  // The founder mark on the viewer's own name, at the CEO's instruction:
  // "everywhere i type or my name appears, the badge must show beside it".
  const [founder, setFounder] = useState(false);
  const [username, setUsername] = useState(null);
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [notifCount, setNotifCount] = useState(0);
  // The bell opens a drawer over the page now rather than navigating away, so
  // glancing at what just happened does not cost you the screen you were on.
  const [notifOpen, setNotifOpen] = useState(false);
  const pathname = useRoutePath();
  const router = useRouter();
  const dropdownRef = useRef(null);
  const viewer = useViewer();
  const {
    data: session,
    status
  } = useSession();
  const {
    title: currentSection,
    showBackArrow,
    fallbackURL
  // By the path without its language: /fr/user-profile found nothing here,
  // so every French and Portuguese page had a blank title (30 September 2026).
  } = breadCrumbTitles[pathname] || {
    title: '',
    showBackArrow: false,
    fallbackURL: '/'
  };
  const handleBackNavigation = (fallbackURL = '/') => {
    if (typeof window !== 'undefined' && window.referrer) {
      window.history.back();
    } else {
      window.location.href = fallbackURL;
    }
  };

  // Instant paint from cache - but ONLY if the cached profile belongs to the
  // current session. localStorage.userProfile can be stale from a prior account
  // (logout via an expired session / non-Sidebar path doesn't clear it), so
  // painting it blindly leaks the previous user's name, avatar, and wallet.
  const sessionIdentity = session?.user?.email; // username-or-email used at login
  useEffect(() => {
    try {
      const storedData = localStorage.getItem('userProfile');
      if (storedData) {
        const parsedData = JSON.parse(storedData);
        const belongsToSession = sessionIdentity && (parsedData?.username === sessionIdentity || parsedData?.email === sessionIdentity);
        if (belongsToSession) {
          setProfileImage(parsedData?.profile_picture || null);
          setFullName(parsedData?.full_name || null);
          setFounder(!!parsedData?.founder_badge);
          setUsername(parsedData?.username || null);
        }
      }
    } catch (error) {
      console.error("Failed to load profile picture from localStorage:", error);
    }
  }, [sessionIdentity]);

  // Authoritative hydrate: fetch the logged-in user's real profile and overwrite
  // both state and the cache. This is the source of truth for the header chip and
  // heals any stale/cross-account localStorage.
  const sessionToken = session?.user?.sessionToken;
  useEffect(() => {
    if (!sessionToken) return;
    let cancelled = false;
    (async () => {
      try {
        // Shared GET: the page body usually wants this same profile, and the
        // effect re-runs when the session resolves. One request serves them all.
        const json = await getJson(`${process.env.NEXT_PUBLIC_API_URL}/auth/get-user-informations/`, {
          token: sessionToken
        });
        if (cancelled || json?.status !== 'success') return;
        const d = json.data || {};
        setProfileImage(d.profile_picture || null);
        setFullName(d.full_name || null);
        setFounder(!!d.founder_badge);
        setUsername(d.username || null);
        try {
          localStorage.setItem('userProfile', JSON.stringify(d));
        } catch {/* ignore */}
        window.dispatchEvent(new Event('vent:profile-updated'));
      } catch (error) {
        console.error("Failed to hydrate header profile:", error);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sessionToken]);

  // Poll the unread notification count for the bell badge. Guarded on the token
  // (no tokenless request), polls every 60s, clears on unmount. Failures are
  // swallowed silently - the bell simply shows no badge.
  useEffect(() => {
    if (!sessionToken) return;
    let cancelled = false;
    const poll = async () => {
      try {
        const data = await unreadCount(sessionToken);
        if (!cancelled) setNotifCount(Number(data?.unread_count || 0));
      } catch {
        /* silent - leave the badge as-is */
      }
    };
    poll();
    const intervalId = setInterval(poll, 60000);
    return () => {
      cancelled = true;
      clearInterval(intervalId);
    };
  }, [sessionToken]);
  useEffect(() => {
    const handleOutsideClick = event => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsDropdownOpen(false);
      }
    };
    if (typeof document !== 'undefined') {
      const handleVisibilityChange = () => {
        if (document.visibilityState === 'hidden') {
          setIsDropdownOpen(false);
        }
      };
      window.addEventListener('mousedown', handleOutsideClick);
      window.addEventListener('visibilitychange', handleVisibilityChange);
      return () => {
        window.removeEventListener('mousedown', handleOutsideClick);
        window.removeEventListener('visibilitychange', handleVisibilityChange);
      };
    }
    ;
  }, [isDropdownOpen]);
  const handleSearch = () => {
    const trimmed = searchQuery.trim();
    // Always navigate to search - empty query lands on /search and shows
    // recent/empty state. This guarantees the Enter key binding is reliable
    // even on pages that nest the Header inside another <form> or rich-text
    // editor that may try to swallow the event.
    askToLeave(() => router.push(`/search?q=${encodeURIComponent(trimmed)}`));
  };
  const handleKeyDown = event => {
    if (event.key === 'Enter') {
      // Stop the parent form (or any keydown listener bubbling up from a
      // RichText editor / wizard step) from intercepting the Enter key.
      event.preventDefault();
      event.stopPropagation();
      handleSearch();
    }
  };
  const handleSearchFormSubmit = event => {
    event.preventDefault();
    handleSearch();
  };
  const toggleSearchBar = () => setIsSearchBarVisible(prev => !prev);
  const toggleDropdown = () => setIsDropdownOpen(prev => !prev);
  const handleLogout = async () => {
    // One way out for the whole app: see src/lib/logout.js. This used to
    // call signOut() alone, which leaves the `session` cookie the
    // middleware also accepts, so pressing Logout did not sign anybody out.
    await logOut();
  };
  return <div className={`${styles.profileHeader} ${className}`}>
      <div className={styles.headerContent}>
        <div className={styles.breadcrumbContainer}>
          <p className={styles.breadcrumbTitle}>
            {showBackArrow && <span className={styles.backArrow} onClick={() => handleBackNavigation(fallbackURL)}>
                
                <FiArrowLeft className={styles.backArrowIcon} />
              </span>}
            <span className={styles.currentSection}>{tx(currentSection)}</span>
          </p>
          
          {pathname === '/user-profile' && <nav className={styles.breadcrumbNav}>
              <Link href={'./'}>{tt("ui.home.70f8", "Home")}</Link>
              <MdKeyboardArrowRight className={styles.arrowRightIcon} />
              <Link href={'./user-profile'} className={styles.currentSectionLink}>
                {tt("ui.my.profile.9ba8", "My Profile")}
              </Link>
            </nav>}
        </div>

        <form className={`${styles.searchBar} ${isSearchBarVisible ? styles.showSearchBar : ''}`} onSubmit={handleSearchFormSubmit} role="search" data-tour="search">
          <CiSearch className={styles.searchIcon} onClick={handleSearch} />
          <input type="search" placeholder={tt("ui.search.tournaments.events.users.47ad", "Search tournaments, events, users...")} className={styles.searchInput} value={searchQuery} onChange={e => setSearchQuery(e.target.value)} onKeyDown={handleKeyDown} aria-label={tt("ui.search.v.ent.6327", "Search V-ENT")} />
          {/* Hidden submit so Enter triggers form submission even when the
              input sits inside a parent <form> that already swallowed the key. */}
          <button type="submit" style={{
          display: 'none'
        }} aria-hidden="true" tabIndex={-1}>{tt("ui.search.bce0", "Search")}</button>
        </form>

        <div className={`${styles.searchIconMobileContainer} ${isSearchBarVisible ? styles.moveRight : ''}`}>
          {isSearchBarVisible ? <MdOutlineClose className={styles.searchIconMobile} onClick={toggleSearchBar} /> : <FcSearch className={styles.searchIconMobile} onClick={toggleSearchBar} />}
        </div>

        {/* Notifications are somebody's own. A bell over a shell with no
            account behind it is the site telling a visitor they have messages
            waiting. */}
        {sessionToken && <button
          type="button"
          className={styles.bellBtn}
          aria-label={tt("ui.notifications.753a", "Notifications")}
          aria-expanded={notifOpen}
          onClick={() => setNotifOpen(o => !o)}
        >
          <IoNotificationsOutline className={styles.bellIcon} />
          {notifCount > 0 && <span className={styles.bellBadge}>{notifCount > 99 ? '99+' : notifCount}</span>}
        </button>}

        {sessionToken && <NotificationDrawer
          open={notifOpen}
          onClose={() => setNotifOpen(false)}
          token={sessionToken}
          unread={notifCount}
          onUnreadChange={setNotifCount}
        />}

        {/* Signed out: offer the way in rather than a placeholder identity.
            Decided on STATUS, like the sidebar: `data` is empty while the
            session is still being asked for, and branching on it showed a
            signed-in person "Log in" on every load (found 30 September). */}
        {status === 'loading' ? null : status !== 'authenticated' ? <Link href="/login" className={`btn redBTN ${styles.headerLoginBtn}`}>
            {tt("ui.log.f7c4", "Log in")}
          </Link> : <div className={styles.userDetails} ref={dropdownRef}>
          <div className={styles.userInfo}>
            {/* Username first: it is what identifies somebody here, and two
                people can share a real name. See UserChip for the same rule. */}
            <p className={styles.userName}>
              {username ? `@${username}` : (fullName || session?.user?.name || tx("Your account"))}
              {founder && <FounderBadge size="sm" />}
            </p>
            {username && fullName && fullName.toLowerCase() !== username.toLowerCase()
              && <p className={styles.userUsername}>{fullName}</p>}
          </div>
          <div className={styles.userAvatar}>
            <Image src={mediaUrl(profileImage || profileImageSmall)} width={100} height={100} alt={tt("ui.signed.user.5f34", "Signed in user")} className={styles.profileImage} onClick={toggleDropdown} />
            <FaCaretDown className={styles.dropdownArrow} onClick={toggleDropdown} />
          </div>
            {isDropdownOpen && <div className={styles.dropdownMenu}>
                {/* The one place that lists everything you own.
                    "as a user I dont see where to do that. There should be like
                    an overall place" - the events you run had no route into
                    them from anywhere except a small button on /events, and the
                    tournaments you run had one only from /tournaments. This menu
                    is on every page, so it is the overall place. */}
                <Link href={'/user-profile'} className={styles.menuLink}>
                  {tt("ui.view.profile.685e", "View Profile")}
                </Link>
                {/* The console, for staff, where they reach for it first.
                    CEO, 10 December 2026, inbox 644: "why doesnt admin access
                    show when i tap on the top right of my profile?" It lived
                    only on the sidebar's last row, under Send feedback. */}
                {viewer.staff && <Link href={'/admin'} className={styles.menuLink}>
                    {tt("nav.adminConsole", "Admin console")}
                  </Link>}
                <Link href={'/tournaments/my-tournaments'} className={styles.menuLink}>
                  {tt("menu.myTournaments", "My tournaments")}
                </Link>
                <Link href={'/events/my-events'} className={styles.menuLink}>
                  {tt("menu.myEvents", "My events")}
                </Link>
                <Link href={'/events/my-tickets'} className={styles.menuLink}>
                  {tt("menu.myTickets", "My tickets")}
                </Link>
                {/* What somebody PAYS FOR, beside what they hold and what they
                    run. The memberships screen was reachable only from a plan
                    page after subscribing, so anybody wanting to check their
                    next payment had to find a plan first. A capability with no
                    way in is not built. */}
                <Link href={'/memberships'} className={styles.menuLink}>
                  {tt("menu.myMemberships", "My memberships")}
                </Link>
                {/* The account menu is the one place that lists what somebody
                    RUNS. A stall was missing from it, which is why buying a
                    pitch led nowhere: the screens existed and nothing linked
                    to them. */}
                <Link href={'/my-stalls'} className={styles.menuLink}>
                  {tt("menu.myStalls", "My stalls")}
                </Link>
                <Link href={'/wallets'} className={styles.menuLink}>
                  {tt("menu.wallet", "Wallet")}
                </Link>
                <Link href={'/settings'} className={styles.menuLink}>
                  {tt("menu.settings", "Settings")}
                </Link>

                <button className={styles.logoutBTN} onClick={handleLogout}>
                  {tt("ui.logout.e43d", "Logout")}
                </button>
              </div>}
        </div>}
      </div>
    </div>;
};
export default Header;