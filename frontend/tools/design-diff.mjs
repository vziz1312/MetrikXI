// Compares the app with the artboards in design/canvas-spec and fails on any
// difference: pixels, and the words, box, font and colour of every piece of text.
//
//   npm run design:check           build the design build, then compare
//   node tools/design-diff.mjs --no-build
//
// Screenshots are left in dist/design-diff/ (artboard, app, and the difference).
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { APPROVED_WORDING, reword } from './approved-wording.mjs';
import { compareTexts, openBrowser, serve } from './browser.mjs';

const frontend = fileURLToPath(new URL('..', import.meta.url));
const spec = join(frontend, '../design/canvas-spec');
const out = join(frontend, 'dist/design-diff');

// One line per screen. `region: 'header'` compares the header alone, for the
// headers of pages that are not built yet. `board` is the artboard's name in
// canvas.json, where that is not its file name.
const SCREENS = [
  { name: 'home', artboard: 'core/Home', ready: 'mx-home .side' },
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
const server = await serve({
  app: join(frontend, 'dist/design/browser'),
  spec,
  fonts: join(frontend, 'node_modules/@fontsource'),
  reword,
});
const browser = await openBrowser();
let failed = 0;

try {
  for (const screen of SCREENS) {
    const board = boards[`${screen.board ?? screen.artboard.split('/')[1]}.dc.html`];
    const header = screen.region === 'header';
    const size = { width: board.w, height: board.h };

    const draw = async (url, selector, ready) => {
      await browser.open(url, { ...size, ready });
      const box = await browser.measure(selector);
      const area = header ? box : { x: 0, y: 0, width: board.w, height: board.h };
      return {
        box,
        texts: await browser.texts(selector),
        png: await browser.screenshot(area),
      };
    };

    const query = new URLSearchParams(screen.state ?? {});
    const want = await draw(
      `${server.url}/__spec/${screen.artboard}.dc.html?${query}`,
      header ? 'nav' : 'body',
      'main',
    );
    const got = await draw(
      server.url + (screen.route ?? `/__design/${screen.name}`),
      header ? 'mx-nav nav' : 'body',
      screen.ready ?? '.chip',
    );

    const problems = compareTexts(want.texts, got.texts);
    const sizes = header ? ['x', 'y', 'width', 'height'] : ['pageWidth', 'pageHeight'];
    for (const key of sizes) {
      if (want.box[key] !== got.box[key]) {
        problems.unshift(`${key}: artboard ${want.box[key]}, app ${got.box[key]}`);
      }
    }
    const pixels = await browser.pixels(want.png, got.png);

    writeFileSync(join(out, `${screen.name}.artboard.png`), want.png);
    writeFileSync(join(out, `${screen.name}.app.png`), got.png);
    writeFileSync(join(out, `${screen.name}.diff.png`), pixels.image);

    const ok = pixels.different === 0 && pixels.sameSize && problems.length === 0;
    if (!ok) failed++;
    const percent = ((100 * pixels.different) / pixels.total).toFixed(4);
    console.log(
      `${ok ? 'SAME     ' : 'DIFFERENT'} ${screen.name} (${screen.artboard}): ` +
        `${pixels.different} of ${pixels.total} pixels (${percent}%), ` +
        `${want.texts.length} pieces of text, ${problems.length} box/font/colour differences`,
    );
    const reworded = APPROVED_WORDING[screen.artboard]?.length;
    if (reworded) console.log(`    with ${reworded} approved sentences in place of the drawn ones`);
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
