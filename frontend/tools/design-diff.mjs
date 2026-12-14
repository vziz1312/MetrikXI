// Compares the app with the artboards in design/canvas-spec and fails on any
// difference: pixels, and the words, box, font and colour of every piece of text.
// The only exceptions are the ones listed in design/APPROVED-DIFFERENCES.md,
// "What the design check applies".
//
//   npm run design:check           build the design build, then compare
//   node tools/design-diff.mjs --no-build
//
// Screenshots are left in dist/design-diff/ (artboard, app, and the difference).
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadApproved } from './approved-wording.mjs';
import { compareScreen, openBrowser, serve } from './browser.mjs';

const frontend = fileURLToPath(new URL('..', import.meta.url));
const spec = join(frontend, '../design/canvas-spec');
const out = join(frontend, 'dist/design-diff');

// One line per screen. `region: 'header'` compares the header alone, for the
// headers of pages that are not built yet. `card` compares one element of the
// artboard with one of the app, wherever each sits. `board` is the artboard's name in
// canvas.json, where that is not its file name.
const SCREENS = [
  { name: 'home', artboard: 'core/Home', ready: 'mx-home .side' },
  { name: 'login', artboard: 'core/LogIn', ready: 'mx-login .card' },
  // core/SignUp with each side picked (its script block).
  ...['talent', 'scout'].map((side) => ({
    name: `signup-${side}`,
    artboard: 'core/SignUp',
    ready: 'mx-register .card',
    state: { side },
    route: `/__design/signup?role=${side}`,
  })),
  { name: 'how-it-works', artboard: 'core/HowItWorks', ready: 'mx-how-it-works details' },
  { name: 'rules', artboard: 'core/Rules', ready: 'mx-rules .report' },
  { name: 'offside', artboard: 'features/Offside', ready: 'mx-canvas-offside mx-matchday-card' },
  { name: 'talent-edit', artboard: 'core/TalentEdit', ready: 'mx-editor-view .card' },
  { name: 'signal', artboard: 'features/Signal', ready: 'mx-signal-view .card' },
  // The artboard's other two states (its script block).
  ...['abroad', 'not'].map((pick) => ({
    name: `signal-${pick}`,
    artboard: 'features/Signal',
    ready: 'mx-signal-view .card',
    state: { pick },
    route: `/__design/signal?pick=${pick}`,
  })),
  {
    name: 'twins',
    artboard: 'features/Main-TalentTwins',
    board: 'Main',
    ready: 'mx-twins-view .twin',
  },
  { name: 'shadow-xi', artboard: 'features/ShadowXI', ready: 'mx-shadow-view .pitch' },
  { name: 'quiz', artboard: 'features/Quiz', ready: 'mx-quiz-view .grid' },
  // The artboard's other three picked cards (its script block).
  ...[0, 2, 3].map((pick) => ({
    name: `quiz-pick-${pick}`,
    artboard: 'features/Quiz',
    ready: 'mx-quiz-view .grid',
    state: { pick },
    route: `/__design/quiz?pick=${pick}`,
  })),
  { name: 'talent-profile', artboard: 'core/TalentProfile', ready: 'mx-profile-view .skills' },
  { name: 'discover', artboard: 'core/Discover', ready: 'mx-discover-view .grid' },
  { name: 'contact-request', artboard: 'core/ContactRequest', ready: 'mx-request-view .form' },
  { name: 'talent-inbox', artboard: 'core/TalentInbox', ready: 'mx-request-card .card' },
  {
    name: 'scout-requests-card',
    artboard: 'core/ScoutHome',
    card: { want: 'main section', got: 'mx-sent-view .card' },
    route: '/__design/scout-requests',
    ready: 'mx-sent-view li',
  },
  { name: 'header-player', artboard: 'core/TalentEdit', region: 'header' },
  { name: 'header-scout', artboard: 'core/ScoutHome', region: 'header' },
  { name: 'header-admin', artboard: 'core/Admin', region: 'header' },
];

if (!process.argv.includes('--no-build')) {
  const ng = join(frontend, 'node_modules/@angular/cli/bin/ng.js');
  const build = spawnSync(process.execPath, [ng, 'build', '--configuration', 'design'], {
    cwd: frontend,
    stdio: 'inherit',
  });
  if (build.status !== 0) process.exit(build.status ?? 1);
}

const boards = JSON.parse(readFileSync(join(spec, 'canvas.json'), 'utf8')).boards;
mkdirSync(out, { recursive: true });
const approved = loadApproved();
// A mistyped artboard name would be a change that is silently never made.
for (const artboard of Object.keys(approved)) {
  if (!SCREENS.some((screen) => screen.artboard === artboard)) {
    throw new Error(`APPROVED-DIFFERENCES.md lists "${artboard}", which no screen compares.`);
  }
}
const server = await serve({
  app: join(frontend, 'dist/design/browser'),
  spec,
  fonts: join(frontend, 'node_modules/@fontsource'),
  approved,
});
const browser = await openBrowser();
let failed = 0;

try {
  for (const screen of SCREENS) {
    const board = boards[`${screen.board ?? screen.artboard.split('/')[1]}.dc.html`];
    const header = screen.region === 'header';
    const query = new URLSearchParams(screen.state ?? {});
    const { ok, problems, pixels, artboard, app } = await compareScreen(browser, {
      size: { width: board.w, height: board.h },
      header,
      card: Boolean(screen.card),
      want: {
        url: `${server.url}/__spec/${screen.artboard}.dc.html?${query}`,
        root: screen.card?.want ?? (header ? 'nav' : 'body'),
        ready: 'main',
      },
      got: {
        url: server.url + (screen.route ?? `/__design/${screen.name}`),
        root: screen.card?.got ?? (header ? 'mx-nav nav' : 'body'),
        ready: screen.ready ?? '.chip',
      },
    });

    writeFileSync(join(out, `${screen.name}.artboard.png`), artboard.png);
    writeFileSync(join(out, `${screen.name}.app.png`), app.png);
    writeFileSync(join(out, `${screen.name}.diff.png`), pixels.image);

    if (!ok) failed++;
    const percent = ((100 * pixels.different) / pixels.total).toFixed(4);
    console.log(
      `${ok ? 'SAME     ' : 'DIFFERENT'} ${screen.name} (${screen.artboard}): ` +
        `${pixels.different} of ${pixels.total} pixels (${percent}%), ` +
        `${artboard.texts.length} pieces of text, ${problems.length} box/font/colour differences`,
    );
    // A header is compared with the artboard's own: the changes below it are not seen.
    const count = header ? 0 : server.applied.get(screen.artboard);
    console.log(`    approved differences applied: ${count}`);
    problems.slice(0, 25).forEach((problem) => console.log(`    ${problem}`));
    if (problems.length > 25) console.log(`    ... and ${problems.length - 25} more`);
  }
} finally {
  await browser.close();
  await server.close();
}

if (failed) {
  console.error(`\nDesign check failed: ${failed} of ${SCREENS.length} screens differ. See ${out}`);
  process.exit(1);
}
console.log(`\nDesign check passed: ${SCREENS.length} screens, no differences.`);
