// Proves that the design check applies only what the document lists: with a small
// invented artboard, the same server, browser and comparison as the real check.
//
//   node --test tools/design-diff.test.mjs      (npm run design:check runs it first)
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { applyApproved, loadApproved, readApproved } from './approved-wording.mjs';
import { compareScreen, fillTemplate, openBrowser, serve } from './browser.mjs';

const fonts = fileURLToPath(new URL('../node_modules/@fontsource', import.meta.url));

/** A page the way an artboard is written, or the way the app would build it. */
const page = (body, font) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>T</title>
${font}
<style>body{margin:0;background:#172260;color:#F5F3EE;font:400 16px Barlow}</style>
</head><body><main>${body}</main></body></html>`;

const DRAWN =
  '<h1>Hello there</h1><p>Old sentence.</p><p>Step 1</p><button>Go</button>' +
  '<div style="width:40px;height:40px;background:#111A4C"></div>';
// What the app builds: one new sentence, one element gone, one added.
const BUILT = DRAWN.replace('Old sentence.', 'New sentence.')
  .replace('<p>Step 1</p>', '')
  .replace('<button>', '<label>Full name</label><button>');

const DOCUMENT = `## Rows

Approved by the owner.

| # | Where |
|---|---|
| T1 | Sentence |
| T2 | "Step 1" |
| T3 | A "Full name" box |

## Ideas, NOT APPROVED

Approved by the owner.

| # | Where |
|---|---|
| P1 | Anything |

## What the design check applies

Approved by the owner.

### core/Test

| Row | Drawn | Used instead |
|---|---|---|
| Rows T1 | Old sentence. | New sentence. |

Markup, row Rows T2:

\`\`\`drawn
<p>Step 1</p>
\`\`\`

\`\`\`built
\`\`\`

Markup, row Rows T3:

\`\`\`drawn
<button>Go</button>
\`\`\`

\`\`\`built
<label>Full name</label><button>Go</button>
\`\`\`
`;

describe('the design check', () => {
  let folder, server, browser;
  const listed = readApproved(DOCUMENT);
  const APPS = {
    listed: BUILT,
    word: BUILT.replace('Hello there', 'Hello here'),
    colour: BUILT.replace('<h1>', '<h1 style="color:#FF7A59">'),
    pixel: BUILT.replace('background:#111A4C', 'background:#0C1237'),
    extra: BUILT.replace('<button>', '<p>One more line.</p><button>'),
  };

  before(async () => {
    folder = mkdtempSync(join(tmpdir(), 'mx-design-test-'));
    mkdirSync(join(folder, 'spec/core'), { recursive: true });
    mkdirSync(join(folder, 'app'));
    const google = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Barlow">';
    writeFileSync(join(folder, 'spec/core/Test.dc.html'), page(DRAWN, google));
    const local = ['400', '700']
      .map((weight) => `<link rel="stylesheet" href="/__fonts/barlow/${weight}.css">`)
      .join('');
    for (const [name, body] of Object.entries(APPS)) {
      writeFileSync(join(folder, 'app', `${name}.html`), page(body, local));
    }
    server = await serve({
      app: join(folder, 'app'),
      spec: join(folder, 'spec'),
      fonts,
      approved: listed,
    });
    browser = await openBrowser();
  });

  after(async () => {
    await browser?.close();
    await server?.close();
    if (folder) rmSync(folder, { recursive: true, force: true });
  });

  const compare = (name, from = server) =>
    compareScreen(browser, {
      size: { width: 600, height: 400 },
      want: { url: `${from.url}/__spec/core/Test.dc.html`, root: 'body', ready: 'main' },
      got: { url: `${server.url}/${name}.html`, root: 'body', ready: 'main' },
    });

  it('passes an app that differs only in the listed ways, and counts them', async () => {
    const result = await compare('listed');
    assert.deepEqual(result.problems, []);
    assert.equal(result.pixels.different, 0);
    assert.equal(result.ok, true);
    assert.equal(server.applied.get('core/Test'), 3);
  });

  for (const [name, what] of [
    ['word', 'a changed word'],
    ['colour', 'a changed colour'],
    ['pixel', 'a changed pixel with the same words'],
    ['extra', 'an added line'],
  ]) {
    it(`fails on ${what} that is not listed`, async () => {
      assert.equal((await compare(name)).ok, false);
    });
  }

  it('fails on those same differences when they are not listed', async () => {
    const bare = await serve({ app: join(folder, 'app'), spec: join(folder, 'spec'), fonts });
    try {
      const result = await compare('listed', bare);
      assert.equal(result.ok, false);
      assert.equal(bare.applied.get('core/Test'), 0);
    } finally {
      await bare.close();
    }
  });
});

describe('comparing one card', () => {
  const card = (inside, style = 'width:300px') =>
    `<section style="${style};padding:20px;background:#111A4C">${inside}</section>`;
  // The artboard draws more around the card than the app has built.
  const drawn =
    '<p>Tiles the app does not have.</p>' +
    card('<h2>Your rows</h2><a href="#">All</a><p>Sat 10:00</p>') +
    card('<p>Another card.</p>');
  const built = '<h2>Your rows</h2><p>sent 14 March</p>';
  const APPS = {
    listed: card(built),
    word: card(built.replace('Your rows', 'My rows')),
    colour: card(built.replace('<h2>', '<h2 style="color:#FF7A59">')),
    extra: card(built + '<p>One more line.</p>'),
    wider: card(built, 'width:320px'),
    outside: '<p>Something else entirely.</p>' + card(built),
  };
  const document = `## Rows

Approved by the owner.

| # | Where |
|---|---|
| C1 | The date |
| C2 | The "All" link |

## What the design check applies

Approved by the owner.

### core/Card

| Row | Drawn | Used instead |
|---|---|---|
| Rows C1 | Sat 10:00 | sent 14 March |

Markup, row Rows C2:

\`\`\`drawn
<a href="#">All</a>
\`\`\`

\`\`\`built
\`\`\`
`;

  let folder, server, browser;

  before(async () => {
    folder = mkdtempSync(join(tmpdir(), 'mx-design-card-'));
    mkdirSync(join(folder, 'spec/core'), { recursive: true });
    mkdirSync(join(folder, 'app'));
    const google = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Barlow">';
    writeFileSync(join(folder, 'spec/core/Card.dc.html'), page(drawn, google));
    const local = ['400', '700']
      .map((weight) => `<link rel="stylesheet" href="/__fonts/barlow/${weight}.css">`)
      .join('');
    for (const [name, body] of Object.entries(APPS)) {
      writeFileSync(join(folder, 'app', `${name}.html`), page(body, local));
    }
    server = await serve({
      app: join(folder, 'app'),
      spec: join(folder, 'spec'),
      fonts,
      approved: readApproved(document),
    });
    browser = await openBrowser();
  });

  after(async () => {
    await browser?.close();
    await server?.close();
    if (folder) rmSync(folder, { recursive: true, force: true });
  });

  const compare = (name, from = server) =>
    compareScreen(browser, {
      size: { width: 600, height: 700 },
      card: true,
      want: { url: `${from.url}/__spec/core/Card.dc.html`, root: 'main section', ready: 'main' },
      got: { url: `${server.url}/${name}.html`, root: 'main section', ready: 'main' },
    });

  it('passes a card that differs only in the listed ways, wherever it sits', async () => {
    for (const name of ['listed', 'outside']) {
      const result = await compare(name);
      assert.deepEqual(result.problems, [], name);
      assert.equal(result.pixels.different, 0, name);
      assert.equal(result.ok, true, name);
    }
  });

  for (const [name, what] of [
    ['word', 'a changed word'],
    ['colour', 'a changed colour'],
    ['extra', 'an added line'],
    ['wider', 'a different width'],
  ]) {
    it(`fails on ${what} in the card that is not listed`, async () => {
      assert.equal((await compare(name)).ok, false);
    });
  }

  it('fails on the card when its differences are not listed', async () => {
    const bare = await serve({ app: join(folder, 'app'), spec: join(folder, 'spec'), fonts });
    try {
      assert.equal((await compare('listed', bare)).ok, false);
    } finally {
      await bare.close();
    }
  });
});

describe('the list in the document', () => {
  it('refuses a row that is not approved, or is not there', () => {
    for (const [row, message] of [
      ['Ideas, P1', /not approved/],
      ['Rows T9', /found in 0 sections/],
    ]) {
      assert.throws(() => readApproved(DOCUMENT.replace('| Rows T1 |', `| ${row} |`)), message);
    }
  });

  it('refuses a line it does not understand, rather than skipping it', () => {
    const broken = DOCUMENT.replace('Markup, row Rows T2:', 'Markup for Rows T2:');
    assert.throws(() => readApproved(broken), /not understood/);
  });

  it('refuses the whole part when it is not marked approved', () => {
    const broken = DOCUMENT.replace(
      '## What the design check applies\n\nApproved by the owner.',
      '## What the design check applies\n\nWaiting.',
    );
    assert.throws(() => readApproved(broken), /not marked approved/);
  });

  it('reads the real document', () => {
    const approved = loadApproved();
    assert.equal(approved['core/Home'].length, 4);
    assert.equal(approved['core/Rules'].length, 12);
    assert.equal(approved['features/ShadowXI'].length, 5);
  });

  it('has every Shadow XI difference the owner approved, once', () => {
    const file = new URL('../../design/APPROVED-DIFFERENCES.md', import.meta.url);
    const section = readFileSync(file, 'utf8')
      .split(/^## Shadow XI\r?$/m)[1]
      .split(/^## /m)[0];
    assert.deepEqual(
      Array.from(section.matchAll(/^\| (D\d+) \|/gm), (row) => row[1]),
      Array.from({ length: 24 }, (_, index) => `D${index + 1}`),
    );
  });

  it('has every difference of Forgot, Reset and Confirm email the owner approved, once', () => {
    const file = new URL('../../design/APPROVED-DIFFERENCES.md', import.meta.url);
    const section = readFileSync(file, 'utf8')
      .replace(/\r\n/g, '\n')
      .split(/^## Forgot password, Reset password and Confirm email$/m)[1]
      .split(/^## /m)[0];
    const rows = (text) => Array.from(text.matchAll(/^\| ([aeM]\d?|[bcd]) \|/gm), (row) => row[1]);
    assert.deepEqual(rows(section), [
      ...['a', 'b', 'c', 'd', 'e'],
      ...Array.from({ length: 9 }, (_, index) => `M${index + 1}`),
    ]);
    assert.doesNotMatch(section, /Not approved yet/);
  });

  it('keeps the confirm-email sentences in the document and in the code the same', () => {
    const root = new URL('../../', import.meta.url);
    const document = readFileSync(new URL('design/APPROVED-DIFFERENCES.md', root), 'utf8').replace(/\r\n/g, '\n');
    const source = (path) => readFileSync(new URL(`frontend/src/app/${path}`, root), 'utf8');
    const rows = Object.fromEntries(
      Array.from(document.matchAll(/^\| ([WB]\d) \|(.*)\|$/gm), (row) => {
        const cells = row[2].split('|').map((cell) => cell.trim());
        return [row[1], { file: cells.find((cell) => cell.startsWith('`')), now: cells.at(-1) }];
      }),
    );
    for (const id of ['W1', 'W2', 'W3', 'W4']) {
      const file = rows[id].file.replaceAll('`', '');
      assert.ok(source(file).includes(rows[id].now), `${id} is not in ${file}`);
    }
    assert.ok(source('talent/confirm-email/confirm-email.ts').includes('Ask for a new link'));
    assert.ok(source('talent/profile-editor/editor-view.html').includes('Ask for a new link'));
    assert.equal(rows.B1.now, 'Ask for a new link (as M6)');
    // No page may still say a link was sent.
    for (const path of ['requests/send/request-page.ts', 'requests/sent/sent-page.ts',
      'talent/report-profile/report-profile.ts', 'talent/confirm-email/confirm-email.ts']) {
      assert.ok(!source(path).includes('Open the link we sent you'), path);
    }
  });

  it('applies every real change to its artboard, HTML checked against its row', () => {
    for (const [artboard, changes] of Object.entries(loadApproved())) {
      const file = new URL(`../../design/canvas-spec/${artboard}.dc.html`, import.meta.url);
      applyApproved(readFileSync(file, 'utf8'), changes, 'markup');
    }
  });
});

describe('HTML that is added or removed', () => {
  const artboard =
    '<div style="gap:12px"><label style="gap:10px"><input type="checkbox">Remember</label>' +
    '<a href="#">Help</a></div><button style="color:red">Go</button>';
  const apply = (words, drawn, built) =>
    applyApproved(artboard, [{ row: 'T1', words, kind: 'markup', drawn, built }], 'markup');
  const [row, rest] = ['<div style="gap:12px">', '<a href="#">Help</a></div>'];
  const whole = `${row}<label style="gap:10px"><input type="checkbox">Remember</label>${rest}`;

  it('passes when the row says it', () => {
    assert.ok(apply('"Remember" removed', whole, row + rest));
  });

  for (const [what, words, built, unsaid] of [
    ['removes words', 'Something else', row + rest, /"Remember"/],
    ['also drops a link', '"Remember" removed', `${row}</div>`, /"Help"/],
    [
      'also moves something',
      '"Remember" removed',
      `<div style="gap:12px;order:2">${rest}`,
      /"order:2"/,
    ],
    [
      'also changes where a link goes',
      '"Remember" removed',
      `${row}<a href="/x">Help</a></div>`,
      /href="\/x"/,
    ],
    ['adds words', '"Remember" removed', `${row}<b>New</b>${rest}`, /"New"/],
    [
      'adds a style of its own',
      '"Remember" removed, "New" added',
      `${row}<b style="color:blue">New</b>${rest}`,
      /"color:blue"/,
    ],
  ]) {
    it(`stops a block that ${what}`, () => {
      assert.throws(() => apply(words, whole, built), unsaid);
    });
  }

  it('wants a bare attribute named too, such as a tick that is taken away', () => {
    const was = '<input type="checkbox" checked>';
    const source = `<div>${was}</div>`;
    const change = (words) => [
      { row: 'T1', words, kind: 'markup', drawn: was, built: '<input type="checkbox">' },
    ];
    assert.throws(() => applyApproved(source, change('Something else'), 'markup'), /"checked"/);
    assert.ok(applyApproved(source, change('checked removed'), 'markup'));
  });

  it('lets an added element copy a style the artboard already draws', () => {
    const built = '<button style="color:red">Go</button><button style="color:red">More</button>';
    assert.ok(apply('"More" added', '<button style="color:red">Go</button>', built));
  });

  it('stops a block that cuts an element in half', () => {
    assert.throws(() => apply('anything', row, ''), /whole elements/);
  });
});

describe('the artboards of Log in and Sign up', () => {
  const spec = fileURLToPath(new URL('../../design/canvas-spec', import.meta.url));

  it('can be drawn, Sign up with both sides', async () => {
    const server = await serve({ app: spec, spec, fonts });
    const browser = await openBrowser();
    const words = async (address) => {
      await browser.open(`${server.url}/__spec/core/${address}`, {
        width: 1280,
        height: 900,
        ready: 'main',
      });
      return (await browser.texts('body')).map((item) => item.text);
    };
    try {
      assert.ok((await words('LogIn.dc.html')).includes('Keep me logged in'));
      const talent = await words('SignUp.dc.html');
      const scout = await words('SignUp.dc.html?side=scout');
      assert.ok(talent.some((text) => text.startsWith('Under 18?')));
      assert.ok(scout.includes('Create my account'));
      assert.ok(!scout.some((text) => text.startsWith('Under 18?')));
    } finally {
      await browser.close();
      await server.close();
    }
  });

  it('stops on an <sc-if> the script has no value for', () => {
    const html =
      '<sc-if value="{{missing}}">x</sc-if><script type="text/x-dc">' +
      'class Component extends DCLogic { renderVals() { return {}; } }</script>';
    assert.throws(() => fillTemplate(html), /gives no "missing"/);
  });
});
