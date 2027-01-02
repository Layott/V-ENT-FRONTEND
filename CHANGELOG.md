# Changelog

Releases follow vMAJOR.MINOR.PATCH and count the website and the server as one product.

## v1.14.0 - 2027-01-02

### Added
- Eight more crowd games, behind the same admin switches: predictions, this or that, finish it, find it, match the pairs, bingo, imposter and empty hands. Each has its own form for the host, its own screen on the phone and its own live drawing on the stream.
- A prediction can be held until its result is in, while the show plays other games. The host picks who takes the chairs in imposter and empty hands, and can take down a clue.

### Fixed
- Crowd games: a question's box in the host's form is one line high again.

## v1.13.0 - 2027-01-02

### Added
- Crowd games, switched off until an admin turns them on in Settings. The host sets up a show, picks its games, colours and prizes, and runs it from one button. Players join on their phones at /play with a code, QR or link, and the stream shows everything live, drawn as people play. Seven games: live trivia, last one standing, tug of war, sprint, penalty shoot-out, higher or lower and a picker wheel.
- A player can shrink the game to a bar and watch the livestream above it. Entry fees, sponsors and prizes can be paid in coins or by card, and a show can be reviewed by the people who played.

### Fixed
- Typing a wallet PIN on Android no longer brings up Chrome's "Save password" and "Change your password" boxes, on any page that asks for the PIN.

## v1.12.0 - 2026-12-30

### Added
- Exchange rates (admin): the CBN's dollar, its day and when it was read, a margin to add to it, and "Follow the CBN rate" for a currency set by hand.
- Ticket prices and Settings name the Central Bank of Nigeria and the day of the rate beside prices shown in another currency. An open page takes a new rate by itself.

### Fixed
- The currency picked in Settings is kept on the account. It was forgotten on the next page for anybody signed in, so they never saw a converted price. The second currency picker, which always opened on VENT COINS, is gone.

## v1.11.0 - 2026-12-30

### Added
- The partner API guide says how a partner sends its own ids and team names, and how it takes out a player it added (English; French and Portuguese with the next translation pass).

## v1.10.0 - 2026-12-25

### Added
- Start match: whoever records results starts a match in Match Control, in the match itself, on a station's page or on the floor, where a game house's people can too. No score is needed, several matches play at once, and a wrong press can be undone until there is a score.

### Fixed
- The Start button on a station's page no longer writes a 0-0 score.

## v1.9.0 - 2026-12-25

### Changed
- The withdraw page offers a bank transfer only: V-ENT does not pay out in cryptocurrency for now, as the terms say.

### Added
- Game houses: an organisation says it is one, an organiser says a tournament is played there, and the house's people set which station each match is on from "Played here" on their organisation.
- One list of a tournament's open matches and their stations, `/tournaments/<name>/floor`, for the organiser, helpers who enter results, and the game house.
- What an organisation is (team, organiser, game house and the rest) is chosen when it is made and changed on its profile.
- A game house is asked before a tournament is played there, and accepts or declines on "Played here".
- A game house lists its branches and stations on V-ENT, or connects its own system to keep the list and set stations.
- Once a house accepts, the organiser picks its stations with one press. A station marked out of order takes no new match.

## v1.8.0 - 2026-12-25

### Changed
- Nobody is asked to be verified: the site shows no identity banner, badge, filter, form or console queue while the server has verification switched off, and reads that from the server instead of a constant of its own.
- The terms, the privacy policy, the guides and the tips say what a withdrawal really asks for: the wallet PIN and a person checking it.

### Fixed
- Console: a message no longer shows the buttons behind it through its own words, and the buttons on Organisations look like buttons.

## v1.7.0 - 2026-12-25

### Added
- A join link for a tournament, `/tournaments/<name>/join/<code>`: which tournament it is, when it opens or why it cannot be used, and the way in.
- Players the organiser typed can pick their name through a link; the organiser answers on the Actions tab, a helper who places entrants on Invitations.
- Invite codes: opening and closing times, how many people each takes, copy the link, change and remove.
- An organiser can allow a venue to set which station each match is played on, and take it back.

### Fixed
- A protected or private tournament can be entered from the website: the code is asked for first and sent with the registration.
- "Register anyway" on a free tournament registers at once instead of asking for a payment of 0 and a wallet PIN.

## v1.6.0 - 2026-12-25

### Added
- Event tickets can be priced in pounds and other currencies: create, edit, event page, checkout, tickets and console.
- A helper finds the way into the console, the door list and the scanner from the event page.
- Reviews on events, tournaments, stalls, products, marketplace listings, series, memberships and Premium, by people who used the thing, with the rating on cards and at checkout.
- "Waiting for your review" on My tickets, My tournaments and your own profile.
- Tournaments your organisation runs are in "My tournaments", with the console open to whoever holds its tournaments area.
- Football half-time scores in the match room, Match Control and the bracket.
- "Venues that may show this" on the edit page of a private tournament or an unlisted event.

### Changed
- Pages that sell or take an entry say in one sentence what you get, what it costs in naira and what happens if it is called off, with one main button that stays in reach on a phone.
- One sign-in screen for signing in and creating an account: Google first, email behind one button, the way you used last marked.
- A design's page says where its video windows are, to size a camera or a game to in OBS.

### Fixed
- Setting a new password lists all four rules; the number was missing, so a password could tick every line and be refused.
- The organiser's list says "Declined" for an entry they declined, and its count leaves out who is no longer in.
- The disqualify list no longer offers people who have already left.
- The admin dashboard's Export Report makes a file and Refresh asks the server; both used to say so and do nothing.
- Cancelling a tournament as an admin asks for the reason, which the players read.
- The admin tournaments list shows when each one starts, sorts newest by when it was made, and offers no Cancel on a draft.
- Get tickets is not offered once ticket sales have closed.
- Cancelling an event says what came back and what still waits: tickets, stall orders and stall pitches, each in its own words.
- A stall at an event that was called off says so and sells nothing.
- An event whose tickets all need a code shows the way to enter it.
- The password reset page opened with no reset under way goes to Forgot password.

## v1.5.0 - 2026-12-25

### Added
- Overlay library at `/overlays`: 94 ready overlays, sorted by game and by moment of the show, readable without an account. "Use it" adds one to a tournament or event.
- Overlay editor: press a piece of any overlay to change its colour, font, size, place or picture, colour single words, and add pictures, words and shapes that can follow live data.
- Production kit: upload fonts, colours and logos once and use them on one overlay, on ticked ones or on all of them.
- Several overlay files can be uploaded at once. A file can be replaced with its link kept, and the previous file put back.
- Stage planner: set up a tournament of several stages and see how many go through before anything is saved.
- Helpers see the tournaments they were given a role on, drafts included, in "My tournaments".

### Changed
- The picker that connects an overlay to live data finds the places by itself and lets you press any place in the design to connect it.
- The Production tab is one list with its links, what is on air and what a broadcast adds.
- The tournament form asks only what the chosen format needs.
- Brackets, tables and match rooms were gone through for every format, and options that do nothing for a format are no longer shown.
- The prompt for turning a design into an overlay asks for what the picker needs.

### Fixed
- Panels that follow the page while scrolling now do.
- Leaving an editor with unsaved work asks first, from the header search and logout too.
- The overlay editor never offers a guess for a place the design already fills itself.
- Tournament pictures show on the search, home and listing pages.
- On older phone browsers the scores in a bracket line up, and the steps of the create form are a full touch size.
- The participants list opens the place where waiting entries are accepted or declined.
