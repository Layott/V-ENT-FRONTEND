// Things that are switched on or off for the whole product.
//
// One name per decision, read everywhere that decision matters, so turning
// something back on is one edit rather than a hunt through every page that
// happened to mention it.

/** The routes that still render a ComingSoon page.
 *
 *  This existed as hardcoded badges inside the mobile menu and nowhere else, so
 *  the two navs disagreed and both had drifted from the truth: Community and
 *  Organizations were badged "Coming Soon" while being built and working, Anime
 *  carried no badge while still being a placeholder, and the desktop sidebar
 *  warned about nothing at all. Somebody tapped Organizations, saw "Coming
 *  Soon", and landed on a working page.
 *
 *  Derive the badge from this instead of writing it per item. When a module
 *  ships, it leaves this list once.
 */
export const COMING_SOON_ROUTES = new Set([
  // '/anime' left this list on 10 September 2026, for the same reason and on
  // the same terms as the marketplace: it is BUILT and it is closed, and one
  // answer decides that - `feature_flags.anime_enabled`, which the API
  // publishes as the AND of the console's module switch and the server's
  // `ANIME_ENABLED`. Keeping it here as well would have been a third switch.
  // '/marketplace' left this list on 9 September 2026: Vermillion City is
  // BUILT. It is still closed, and that is now decided by ONE answer rather
  // than by this list as well - `feature_flags.marketplace_enabled`, which the
  // API publishes as the AND of the console's module switch and the server's
  // `MARKETPLACE_ENABLED`. Leaving it here too would have been a third switch,
  // and a third switch is how the nav ends up saying Coming Soon over a page
  // that works, which is the exact drift this file was written to stop.
  '/shop',
  '/wager',
]);

export const isComingSoon = (href) => COMING_SOON_ROUTES.has(href);

export default { COMING_SOON_ROUTES, isComingSoon };
