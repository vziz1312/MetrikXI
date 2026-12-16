// A layout check in a real browser (run `npm run build` first), because the unit tests
// have no layout: /talents does not scroll sideways; on /privacy the cards of a row are as tall as the tallest, with the text
// at the top; on /rules each card keeps its own height; and neither page scrolls sideways.
//
//   npm run layout:check
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openBrowser, serve } from './browser.mjs';

const frontend = fileURLToPath(new URL('..', import.meta.url));
const app = join(frontend, 'dist/frontend/browser');
if (!existsSync(join(app, 'index.html'))) throw new Error('Run `npm run build` first.');

const visitor = (_request, response) => {
  response.writeHead(401, { 'content-type': 'application/json' });
  response.end('{"detail":"Not signed in."}');
};

/** Each card's box and where its first line of content starts, grouped by row. */
const MEASURE = `(() => {
  const cards = [...document.querySelectorAll('main section.card')].filter(
    (card) => card.querySelector('.number'));
  const rows = [];
  for (const card of cards) {
    const box = card.getBoundingClientRect();
    const first = card.querySelector('.number').getBoundingClientRect();
    const own = { top: Math.round(box.top), height: box.height, gap: first.top - box.top };
    const row = rows.find((r) => Math.abs(r.top - own.top) < 2);
    if (row) row.cards.push(own);
    else rows.push({ top: own.top, cards: [own] });
  }
  return { rows, sideways: document.documentElement.scrollWidth > innerWidth };
})()`;

const problems = [];
const check = (ok, message) => {
  console.log(`${ok ? 'ok     ' : 'FAILED '} ${message}`);
  if (!ok) problems.push(message);
};

const server = await serve({ app, spec: join(frontend, '../design/canvas-spec'), api: visitor });
const browser = await openBrowser();
try {
  const look = async (path, width, ready) => {
    await browser.open(server.url + path, { width, height: 900, ready });
    return browser.evaluate(MEASURE);
  };

  // Desktop: 1280 is drawn as the artboard; 1440 and 1920 are scaled to 75% (difference 13).
  for (const width of [1280, 1440, 1920]) {
    const wide = await look('/privacy', width, 'mx-privacy .card');
    check(wide.rows.length === 3 && wide.rows.every((r) => r.cards.length === 3),
      `privacy at ${width}: three rows of three cards`);
    for (const [index, row] of wide.rows.entries()) {
      const heights = row.cards.map((card) => card.height);
      check(Math.max(...heights) - Math.min(...heights) < 1,
        `privacy at ${width}: row ${index + 1} cards have the same height (${heights.map(Math.round)})`);
    }
    check(wide.rows.flatMap((r) => r.cards).every((c) => Math.abs(c.gap - wide.rows[0].cards[0].gap) < 1),
      `privacy at ${width}: the number starts at the same distance from the top of every card`);
    check(!wide.sideways, `privacy at ${width}: no sideways scroll`);

    const rules = await look('/rules', width, 'mx-rules .card');
    check(rules.rows.some((r) => Math.max(...r.cards.map((c) => c.height)) - Math.min(...r.cards.map((c) => c.height)) > 20),
      `rules at ${width}: cards of a row still have their own heights`);
    check(!rules.sideways, `rules at ${width}: no sideways scroll`);
  }

  // The Talents explainer is one card of text: no sideways scroll at any width.
  for (const width of [1920, 1440, 1280, 375, 320]) {
    const talents = await look('/talents', width, 'mx-talents .card');
    check(!talents.sideways, `/talents at ${width}: no sideways scroll`);
    // A short page is exactly as tall as the window: zoom must not leave it short or make it scroll.
    if (width >= 1280) {
      const page = await browser.evaluate('document.documentElement.getBoundingClientRect().height');
      check(Math.abs(page - 900) < 1, `/talents at ${width}: the page fills the window, no more (${Math.round(page)} of 900)`);
    }
  }


  for (const width of [375, 320]) {
    for (const [path, ready] of [['/privacy', 'mx-privacy .card'], ['/rules', 'mx-rules .card']]) {
      const narrow = await look(path, width, ready);
      check(narrow.rows.every((r) => r.cards.length === 1), `${path} at ${width}: one column`);
      check(!narrow.sideways, `${path} at ${width}: no sideways scroll`);
    }
  }
} finally {
  await browser.close();
  await server.close();
}
if (problems.length) {
  console.error(`\n${problems.length} problem(s).`);
  process.exit(1);
}
console.log('\nLayout check passed.');
