import { useComingSoon, useCrowdGamesOpen } from '@/lib/platformModules';
import { useRoutePath } from '@/lib/routePath';
import { useSession } from 'next-auth/react';
import { useViewer } from '@/lib/gating';
import Link from 'next/link';
import Image from 'next/image';
import { BiHomeCircle } from "react-icons/bi";
import { MdOutlineEvent } from "react-icons/md";
import { BsBroadcast } from "react-icons/bs";
import { FaUsers, FaTv, FaUserFriends, FaDice } from 'react-icons/fa';
import { PiRankingBold, PiDeviceMobileBold } from "react-icons/pi";
import { IoWalletOutline } from "react-icons/io5";
import { FiShoppingBag } from "react-icons/fi";
import { RiShoppingCart2Line } from "react-icons/ri";
import { LuGamepad2 } from "react-icons/lu";
import { MdOutlineSettings, MdBusiness, MdShield, MdCode, MdSell, MdOutlineFeedback } from "react-icons/md";
import { MdLogout } from "react-icons/md";
import logoRed from "@/images/logo_mark_red.svg";
import styles from './sidebar.module.css';
import { PiUserCircle } from "react-icons/pi";
import { useT } from '@/i18n/LanguageProvider';
import { logOut } from '@/lib/logout';
const Sidebar = ({
  customClass
}) => {
  // Reads the console's module switches, falling back to the built-in list
  // until they arrive.
  const isComingSoon = useComingSoon();
  const crowdGames = useCrowdGamesOpen();
  const tt = useT();
  const t = useT();
  const pathname = useRoutePath(); // the route, without /fr or /pt in front
  const {
    status
  } = useSession();
  const logoHref = status === 'authenticated' ? '/home' : '/';
  // `data` alone cannot tell "signed out" from "still asking", and drawing the
  // signed-out shell while the answer is in flight makes it flicker. Neither
  // branch renders until `status` settles.
  const signedIn = status === 'authenticated';
  const signedOut = status === 'unauthenticated';
  // Staff is decided once, in useViewer, for this menu and the avatar menu.
  const viewer = useViewer();

  // Function to Check if the Route is Active
  const isActive = href => {
    if (href === '/') {
      return pathname === '/';
    }
    return pathname === href || pathname.startsWith(href);
  };
  const handleLogout = async () => {
    // One way out for the whole app: see src/lib/logout.js. This used to
    // call signOut() alone, which leaves the `session` cookie the
    // middleware also accepts, so pressing Logout did not sign anybody out.
    await logOut();
  };
  return <div className={`${styles.desktopSidebar} quietScroll ${customClass ? customClass : ''}`} data-tour="sidebar">
        <div className={styles.logoContainer}>
            <Link className={styles.logoLink} href={logoHref}>
                <div className={styles.innerLogoContainer}>
                    <Image src={logoRed} alt="V-ENT" className={styles.logo} />
                </div>
                <span className={styles.wordmark}>v-ent</span>
            </Link>
        </div>

        <nav className={styles.sidebarNav}>
            <ul className={styles.sidebarList}>
                {/* Home is a member's dashboard and Profile is a member's own
                    profile. Neither means anything without an account. */}
                {signedIn && <li className={`${styles.sidebarItem} ${isActive('/home') ? styles.activeLink : ''}`}>
                    <Link href={'/home'} className={styles.iconTextLink}>
                        <BiHomeCircle className={styles.sidebarIcon} /> {tt("ui.home.70f8", "Home")}
                        {isComingSoon('/home') && <span className={styles.comingSoon}>{tt('nav.comingSoon', 'Coming Soon')}</span>}
                    </Link>
                </li>}

                {signedIn && <li className={`${styles.sidebarItem} ${isActive('/user-profile') ? styles.activeLink : ''}`}>
                    <Link href={'/user-profile'} className={styles.iconTextLink} data-tour="nav-profile">
                        <PiUserCircle className={styles.sidebarIcon} /> {t('nav.profile')}
                        {isComingSoon('/user-profile') && <span className={styles.comingSoon}>{tt('nav.comingSoon', 'Coming Soon')}</span>}
                    </Link>
                </li>}

                <li className={`${styles.sidebarItem} ${isActive('/tournaments') ? styles.activeLink : ''}`}>
                    <Link href={'/tournaments'} className={styles.iconTextLink} data-tour="nav-tournaments">
                        <LuGamepad2 className={styles.sidebarIcon} /> {t('nav.tournaments')}
                        {isComingSoon('/tournaments') && <span className={styles.comingSoon}>{tt('nav.comingSoon', 'Coming Soon')}</span>}
                    </Link>
                </li>

                <li className={`${styles.sidebarItem} ${isActive('/events') ? styles.activeLink : ''}`}>
                    <Link href={'/events'} className={styles.iconTextLink} data-tour="nav-events">
                        <MdOutlineEvent className={styles.sidebarIcon} /> {t('nav.events')}
                        {isComingSoon('/events') && <span className={styles.comingSoon}>{tt('nav.comingSoon', 'Coming Soon')}</span>}
                    </Link>
                </li>

                {/* The studio and the overlays are built and live. This row
                    read "Unavailable" for as long as they were, beside a
                    console tab that worked; the hub says what they are and
                    lists what you run. */}
                <li className={`${styles.sidebarItem} ${isActive('/production') ? styles.activeLink : ''}`}>
                    <Link href={'/production'} className={styles.iconTextLink} data-tour="nav-production">
                        <BsBroadcast className={styles.sidebarIcon} /> {t('nav.production')}
                    </Link>
                </li>

                <li className={`${styles.sidebarItem} ${isActive('/teams') ? styles.activeLink : ''}`}>
                    <Link href={'/teams'} className={styles.iconTextLink} data-tour="nav-teams">
                        <FaUsers className={styles.sidebarIcon} /> {t('nav.teams')}
                        {isComingSoon('/teams') && <span className={styles.comingSoon}>{tt('nav.comingSoon', 'Coming Soon')}</span>}
                    </Link>
                </li>

                {crowdGames && <li className={`${styles.sidebarItem} ${isActive('/crowd-games') ? styles.activeLink : ''}`}>
                    <Link href={'/crowd-games'} className={styles.iconTextLink}>
                        <PiDeviceMobileBold className={styles.sidebarIcon} /> {tt('nav.crowdGames', 'Crowd games')}
                    </Link>
                </li>}

                <li className={`${styles.sidebarItem} ${isActive('/rankings') ? styles.activeLink : ''}`}>
                    <Link href={'/rankings'} className={styles.iconTextLink}>
                        <PiRankingBold className={styles.sidebarIcon} /> {t('nav.rankings')}
                        {isComingSoon('/rankings') && <span className={styles.comingSoon}>{tt('nav.comingSoon', 'Coming Soon')}</span>}
                    </Link>
                </li>

                {signedIn && <li className={`${styles.sidebarItem} ${isActive('/wallets') ? styles.activeLink : ''}`}>
                    <Link href={'/wallets'} className={styles.iconTextLink} data-tour="nav-wallets">
                        <IoWalletOutline className={styles.sidebarIcon} /> {t('nav.wallets')}
                        {isComingSoon('/wallets') && <span className={styles.comingSoon}>{tt('nav.comingSoon', 'Coming Soon')}</span>}
                    </Link>
                </li>}

                <li className={`${styles.sidebarItem} ${isActive('/wager') ? styles.activeLink : ''}`}>
                    <Link href={'/wager'} className={styles.iconTextLink}>
                        <span className={styles.iconMarketplaceSpan}><FaDice className={styles.sidebarIcon} /> {tt("ui.wager.aee1", "Wager")}</span>
                        <span className={styles.betaPill}>{tt("ui.beta.f03b", "Beta")}</span>
                        {isComingSoon('/wager') && <span className={styles.comingSoon}>{tt('nav.comingSoon', 'Coming Soon')}</span>}
                    </Link>
                </li>

                <li className={`${styles.sidebarItem} ${isActive('/anime') ? styles.activeLink : ''}`}>
                    <Link href={'/anime'} className={styles.iconTextLink}>
                        <FaTv className={styles.sidebarIcon} /> {t('nav.anime')}
                        {isComingSoon('/anime') && <span className={styles.comingSoon}>{tt('nav.comingSoon', 'Coming Soon')}</span>}
                    </Link>
                </li>

                <li className={`${styles.sidebarItem} ${isActive('/community') ? styles.activeLink : ''}`}>
                    <Link href={'/community'} className={styles.iconTextLink} data-tour="nav-community">
                        <FaUserFriends className={styles.sidebarIcon} /> {tt("ui.community.bfd5", "Community")}
                        {isComingSoon('/community') && <span className={styles.comingSoon}>{tt('nav.comingSoon', 'Coming Soon')}</span>}
                    </Link>
                </li>

                <li className={`${styles.sidebarItem} ${isActive('/organizations') ? styles.activeLink : ''}`}>
                    <Link href={'/organizations'} className={styles.iconTextLink}>
                        <MdBusiness className={styles.sidebarIcon} /> {tt("ui.organizations.0760", "Organizations")}
                        {isComingSoon('/organizations') && <span className={styles.comingSoon}>{tt('nav.comingSoon', 'Coming Soon')}</span>}
                    </Link>
                </li>

                <li className={`${styles.sidebarItem} ${isActive('/marketplace') ? styles.activeLink : ''}`}>
                    <Link href={'/marketplace'} className={styles.iconTextLink}>
                        <RiShoppingCart2Line className={styles.sidebarIcon} /> {tt("ui.marketplace.9830", "Marketplace")}
                        {isComingSoon('/marketplace') && <span className={styles.comingSoon}>{tt('nav.comingSoon', 'Coming Soon')}</span>}
                    </Link>
                </li>

                <li className={`${styles.sidebarItem} ${isActive('/shop') ? styles.activeLink : ''}`}>
                    <Link href={'/shop'} className={styles.iconTextLink}>
                        <FiShoppingBag className={styles.sidebarIcon} /> {tt("ui.shop.55de", "Shop")}
                        {isComingSoon('/shop') && <span className={styles.comingSoon}>{tt('nav.comingSoon', 'Coming Soon')}</span>}
                    </Link>
                </li>

                {signedIn && <li className={`${styles.sidebarItem} ${isActive('/settings') ? styles.activeLink : ''}`}>
                    <Link href={'/settings'} className={styles.iconTextLink} data-tour="nav-settings">
                        <MdOutlineSettings className={styles.sidebarIcon} /> {t('nav.settings')}
                        {isComingSoon('/settings') && <span className={styles.comingSoon}>{tt('nav.comingSoon', 'Coming Soon')}</span>}
                    </Link>
                </li>}

                {/* Building on V-ENT was reachable only from the landing
                    footer, which a signed-in person never sees - so anybody
                    already using the platform had no route to it at all, and
                    GET /api/v1/ has been pointing integrators at a page they
                    could not find from inside the product. */}
                <li className={`${styles.sidebarItem} ${isActive('/partners') ? styles.activeLink : ''}`}>
                    <Link href={'/partners'} className={styles.iconTextLink}>
                        <MdCode className={styles.sidebarIcon} /> {tt("nav.partners", "Build on V-ENT")}
                    </Link>
                </li>

                {/* What it costs, and where to say what is wrong.
                    CEO, 7 September 2026, asking for both together. They sit
                    next to each other on purpose: the pricing page asks people
                    to use it hard and report what broke, and a page that asks
                    for that with no route to the form is asking for nothing.
                    Both are open to somebody with no account. */}
                <li className={`${styles.sidebarItem} ${isActive('/pricing') ? styles.activeLink : ''}`}>
                    <Link href={'/pricing'} className={styles.iconTextLink}>
                        <MdSell className={styles.sidebarIcon} /> {tt("nav.pricing", "Pricing")}
                    </Link>
                </li>
                <li className={`${styles.sidebarItem} ${isActive('/feedback') ? styles.activeLink : ''}`}>
                    <Link href={'/feedback'} className={styles.iconTextLink}>
                        <MdOutlineFeedback className={styles.sidebarIcon} /> {tt("nav.feedback", "Send feedback")}
                    </Link>
                </li>

                {/* Only staff see this, and seeing it grants nothing: the
                    console reads the site session and opens only when that
                    session passed the authenticator challenge. */}
                {viewer.staff && <li className={`${styles.sidebarItem} ${isActive('/admin') ? styles.activeLink : ''}`}>
                    <Link href={'/admin'} className={styles.iconTextLink}>
                        <MdShield className={styles.sidebarIcon} /> {tt("nav.adminConsole", "Admin console")}
                        {isComingSoon('/admin') && <span className={styles.comingSoon}>{tt('nav.comingSoon', 'Coming Soon')}</span>}
                    </Link>
                </li>}

                {signedIn && <li className={`${styles.sidebarItem}`}>
                    <button onClick={handleLogout} className={styles.logoutButtonLink}>
                        <MdLogout className={styles.sidebarIcon} /> {tt("ui.logout.e43d", "Logout")}
                    </button>
                </li>}

                {/* Somebody with no account gets the way in where a member has
                    their way out, rather than a Logout for a session that does
                    not exist. A quiet link like its neighbours: the header
                    carries the one red Log in button. */}
                {signedOut && <li className={`${styles.sidebarItem}`}>
                    <Link href={'/login'} className={styles.iconTextLink}>
                        <MdLogout className={styles.sidebarIcon} /> {tt("ui.log.f7c4", "Log in")}
                    </Link>
                </li>}
                {signedOut && <li className={`${styles.sidebarItem}`}>
                    <Link href={'/signup'} className={styles.iconTextLink}>
                        <PiUserCircle className={styles.sidebarIcon} /> {tt("ui.create.account.3c19", "Create an account")}
                    </Link>
                </li>}
            </ul>
        </nav>
    </div>;
};
export default Sidebar;