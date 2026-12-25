// Reviews are on every page that sells or shows something, and a star is drawn
// in one place (inbox 721, owner rule R90).
//
//   node scripts/check-reviews.mjs
//   node scripts/check-reviews.mjs --self-test
//
// Two faults it stops. A new page (or a rewrite of one) that loses its reviews
// section. And a screen drawing its own star or printing its own average, which
// is how the marketplace and the anime pages came to show two different things.

import fs from 'node:fs';
import path from 'node:path';

// The page, what it has to draw, and what that proves. A seller has no reviews
// address of their own (the server keeps no `seller` kind), so their page
// carries the score over everything they sell.
const section = (kind) => new RegExp(`<ReviewsSection\\b[^>]*\\bkind="${kind}"`);
const PAGES = [
  ['src/app/events/view-event/page.js', section('event'), 'the event section'],
  ['src/app/events/view-event/page.js', /<RatingLine rating=\{event\.rating\}/, 'the score on the checkout'],
  ['src/app/tournaments/view-tournament/page.js', section('tournament'), 'the tournament section'],
  ['src/app/tournaments/register-tournament/page.js', /<RatingLine rating=\{tournament\?\.rating\}/, 'the score on registration'],
  ['src/app/events/vendor-shop/vendor/page.js', section('stall'), 'the stall section'],
  ['src/app/events/vendor-shop/vendor/page.js', /<ReviewsSection key=\{activeProduct\.id\} kind="product"/, 'the product section'],
  ['src/app/marketplace/listing/[slug]/ListingClient.js', section('listing'), 'the listing section'],
  ['src/app/marketplace/seller/[username]/page.js', /count: seller\.reviews/, "the seller's score"],
  ['src/app/anime/manga/[slug]/SeriesClient.js', section('series'), 'the series section'],
  ['src/app/premium/PremiumClient.js', section('plan'), 'the Premium section'],
  ['src/app/plans/[slug]/PlanPageClient.js', section('membership'), 'the membership section'],
  ['src/app/events/my-tickets/page.js', /<WaitingReviews\b/, 'what is waiting for a review'],
  ['src/app/user-profile/page.js', /isOwner \? <WaitingReviews\b/, 'what is waiting, on your own profile'],
  ['src/app/tournaments/my-tournaments/page.js', /<WaitingReviews\b/, 'what is waiting for a review'],
  ...['events', 'tournaments', 'marketplace/listing', 'anime/manga', 'plans']
    .map((p) => [`src/app/${p}/[slug]/page.js`, /\bwithReviews\(/, 'reviews in the structured data']),
  ['src/app/premium/page.js', /\bwithReviews\(/, 'reviews in the structured data'],
];

// Drawn and never imported is a crash the moment the tag renders.
const COMPONENTS = ['ReviewsSection', 'RatingLine', 'Stars', 'WaitingReviews'];

const FAULTS = [
  ['a star character', /[\u2605\u2606\u2B50]/],
  ['a star icon of its own', /\b(?:Fa|FaReg|Io|IoIos|Md|Bs|Ai|AiFill|AiOutline|Hi|Ti|Lu|Fi)Star(?:Fill|HalfAlt|Half|Outline)?\b/],
  ['an average printed by hand', /\brating\??\.average\b[^\n]{0,20}(?:\.toFixed|\}\s*<)|\brating\??\.toFixed/],
  ['a rating printed by hand', /(?<![=\w])\{\s*(?:\w+\??\.)*(?:seller|seller_record|series|vendor|listing|product|event|tournament)\??\.rating\s*\}/],
  ['a typed rating number', /\bratingValue\s*:\s*['"]?\d/],
];

// Comments may talk about stars; screens may not draw them.
const strip = (src) => src
  .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ''))
  .replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

const faultsIn = (src) => {
  const out = [];
  const code = strip(src);
  code.split('\n').forEach((line, i) => {
    for (const [name, pattern] of FAULTS) {
      if (pattern.test(line)) out.push({ line: i + 1, name, text: line.trim().slice(0, 100) });
    }
  });
  for (const name of COMPONENTS) {
    const used = code.search(new RegExp(`<${name}[\\s/>]`));
    if (used !== -1 && !new RegExp(`import ${name} from ['"][^'"]*${name}['"]`).test(code)) {
      out.push({ line: code.slice(0, used).split('\n').length, name: 'drawn and never imported', text: name });
    }
  }
  return out;
};

const missingIn = (read) => PAGES.filter(([file, needle]) => {
  const src = read(file);
  return src === null || !needle.test(strip(src));
});

function selfTest() {
  const draw = "import Stars from '@/components/reviews/Stars';\n";
  const bad = [
    '<FaStar aria-hidden="true" /> {r.rating}',
    "import { FaStar } from 'react-icons/fa';",
    "<span>\u2605 4.8</span>",
    '<span>{vendor.rating.toFixed(1)}</span>',
    '<span>{listing.seller_record.rating}</span>',
    '<span>{series.rating}</span>',
    'ratingValue: 4.8,',
    '<RatingLine rating={v.rating} />',
    '<ReviewsSection kind="event" refId={id} />',
  ];
  const good = [
    "import RatingLine from '@/components/reviews/RatingLine';\n<RatingLine rating={series.rating} />",
    `${draw}<Stars value={summary.average} />`,
    '// A star beside the name said nothing',
    'ratingValue: summary.average,',
    "sort === 'rating'",
    '<span className={styles.rating}>{card.rating}</span>',
    'if (series.rating?.count > 0) return null;',
  ];
  // Each of these is a page that LOST something while still looking close.
  const lost = [
    ['src/app/events/vendor-shop/vendor/page.js', '<Tabs kind="product" />', 'the product section'],
    ['src/app/marketplace/seller/[username]/page.js', '<RatingLine rating={l.rating} />', "the seller's score"],
    ['src/app/events/view-event/page.js', '<ReviewsSection kind="event" />', 'the score on the checkout'],
    ['src/app/tournaments/register-tournament/page.js', '<RatingLine />', 'the score on registration'],
    ['src/app/events/[slug]/page.js', '<JsonLd data={eventLd(e)} />', 'reviews in the structured data'],
    ['src/app/user-profile/page.js', '<WaitingReviews />', 'what is waiting, on your own profile'],
  ];
  let failed = 0;
  bad.forEach((s) => { if (!faultsIn(s).length) { failed += 1; console.log('  MISSED  ', s); } });
  good.forEach((s) => { if (faultsIn(s).length) { failed += 1; console.log('  FLAGGED ', s); } });
  lost.forEach(([file, src, what]) => {
    const got = missingIn((f) => (f === file ? src : '')).some(([f, , w]) => f === file && w === what);
    if (!got) { failed += 1; console.log('  MISSED  ', file, what); }
  });
  if (missingIn(() => '').length !== PAGES.length) { failed += 1; console.log('  an empty page passed'); }
  if (missingIn(() => '/* <ReviewsSection kind="event" <WaitingReviews withReviews( */').length !== PAGES.length) {
    failed += 1; console.log('  something named only in a comment passed');
  }
  console.log(failed ? `self-test: ${failed} FAILED`
    : `self-test: ${bad.length + good.length + lost.length + 2} cases pass`);
  process.exit(failed ? 1 : 0);
}

if (process.argv.includes('--self-test')) selfTest();

const read = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null);
const files = [];
const walk = (dir) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name).replace(/\\/g, '/');
    // The one home of the drawing, and the dictionaries and word lists.
    if (/^src\/(components\/reviews|i18n|lib\/partyGames)$/.test(full)) continue;
    if (entry.isDirectory()) walk(full);
    else if (/\.jsx?$/.test(entry.name)) files.push(full);
  }
};
walk('src');

let problems = 0;
for (const [file, , what] of missingIn(read)) {
  problems += 1;
  console.log(`  ${file}: has lost ${what}`);
}
for (const file of files) {
  for (const f of faultsIn(read(file))) {
    problems += 1;
    console.log(`  ${file}:${f.line}: ${f.name}: ${f.text}`);
  }
}
console.log(problems
  ? `check-reviews: ${problems} problem(s)`
  : `check-reviews: ${PAGES.length} places hold their reviews, ${files.length} files draw no star of their own`);
process.exit(problems ? 1 : 0);
