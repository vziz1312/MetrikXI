// The browser half of the design check: a small file server, the installed Chrome
// driven over its DevTools protocol, and the two comparisons. No packages.
import { spawn } from 'node:child_process';
import { createReadStream, existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { applyApproved } from './approved-wording.mjs';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
};

// The weights the artboards draw with. The app imports exactly these.
export const FONTS = [
  ['barlow', 400],
  ['barlow', 500],
  ['barlow', 700],
  ['big-shoulders-display', 900],
];

/** A file inside `root`, or nothing: an address cannot climb out of the folder. */
function within(root, path) {
  const file = resolve(root, '.' + normalize('/' + path));
  return file.startsWith(resolve(root) + sep) && existsSync(file) && statSync(file).isFile()
    ? file
    : undefined;
}

/**
 * Some artboards draw their states with a script (see canvas-spec/README.md),
 * which needs a runtime we do not have. This runs that script for one `state`
 * and writes its values into the page: <sc-if> parts, <sc-for> lists and
 * {{ names }}. An artboard without them comes back as it was. The script is our
 * own file.
 */
export function fillTemplate(html, state = {}) {
  if (!html.includes('{{')) return html;
  const script = html.match(/<script type="text\/x-dc"[^>]*>([\s\S]*?)<\/script>/)?.[1];
  if (!script) throw new Error('An artboard has {{ values }} but no script.');
  class DCLogic {
    state = state;
  }
  const Component = new Function('DCLogic', `${script}\nreturn Component;`)(DCLogic);
  const values = new Component().renderVals();

  const fill = (text, scope) =>
    text.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_whole, name) => {
      const value = name.split('.').reduce((found, key) => found?.[key], scope);
      if (value === undefined) throw new Error(`The artboard's script gives no "${name}".`);
      return typeof value === 'function' ? '' : String(value);
    });

  const body = html.replace(/<script type="text\/x-dc"[\s\S]*?<\/script>/, '');
  // Kept or left out whole. The hint-placeholder-val beside it is for the canvas only.
  const chosen = body.replace(
    /<sc-if value="\{\{(\w+)\}\}"[^>]*>([\s\S]*?)<\/sc-if>/g,
    (_whole, name, inner) => {
      if (!(name in values)) throw new Error(`The artboard's script gives no "${name}".`);
      return values[name] ? inner : '';
    },
  );
  const listed = chosen.replace(
    /<sc-for list="\{\{(\w+)\}\}" as="(\w+)"[^>]*>([\s\S]*?)<\/sc-for>/g,
    (_whole, list, as, inner) =>
      values[list].map((item) => fill(inner, { ...values, [as]: item })).join(''),
  );
  return fill(listed, values);
}

/**
 * Serves the built app, and the artboards beside it, from one origin. The
 * artboards ask Google for their fonts; here they get the app's own files, so
 * that both sides are drawn with the same ones.
 *
 * `approved` is the list from readApproved. `applied` on the result counts, per
 * artboard, the changes made the last time it was drawn. `api` answers the calls
 * to /api in place of the refusal (the screenshots invent their answers).
 */
export async function serve({ app, spec, fonts, approved = {}, api }) {
  const applied = new Map();
  const server = createServer((request, response) => {
    const address = new URL(request.url, 'http://local');
    const path = decodeURIComponent(address.pathname);
    const send = (status, type, body) => {
      response.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
      response.end(body);
    };
    // Nobody is signed in: the design pages bring their own header.
    if (path.startsWith('/api/')) {
      return api ? api(request, response) : send(401, 'application/json', '{"detail":"no API"}');
    }

    if (path.startsWith('/__spec/')) {
      const file = within(spec, path.slice('/__spec/'.length));
      if (!file) return send(404, 'text/plain', 'no such artboard');
      const links = FONTS.map(
        ([family, weight]) => `<link rel="stylesheet" href="/__fonts/${family}/${weight}.css">`,
      ).join('');
      const artboard = path.slice('/__spec/'.length).replace('.dc.html', '');
      try {
        // A state that is a number, such as the picked card, is one in the script too.
        const state = [...address.searchParams].map(([name, value]) => [
          name,
          /^\d+$/.test(value) ? Number(value) : value,
        ]);
        const changes = approved[artboard];
        // Elements change in the source, before the script fills it; sentences
        // after, as some of them come from the script.
        const source = applyApproved(readFileSync(file, 'utf8'), changes, 'markup')
          .replace('<script src="./support.js"></script>', '')
          .replace(/<link rel="stylesheet" href="https:\/\/fonts\.googleapis[^>]*>/, links);
        const drawn = fillTemplate(source, Object.fromEntries(state));
        const page = applyApproved(drawn, changes, 'text');
        applied.set(artboard, changes?.length ?? 0);
        return send(200, TYPES['.html'], page);
      } catch (error) {
        console.error(error.message);
        return send(500, 'text/plain', error.message);
      }
    }

    const file = path.startsWith('/__fonts/')
      ? within(fonts, path.slice('/__fonts/'.length))
      : (within(app, path) ?? join(app, 'index.html')); // any other address is a page of the app
    if (!file || !existsSync(file)) return send(404, 'text/plain', 'not found');
    response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
    createReadStream(file).pipe(response);
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    applied,
    close: () => new Promise((done) => server.close(done)),
  };
}

function chromePath() {
  const found = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].find((path) => path && existsSync(path));
  if (!found) throw new Error('No Chrome or Edge found. Set CHROME_PATH to one.');
  return found;
}

export async function openBrowser() {
  const profile = mkdtempSync(join(tmpdir(), 'mx-design-'));
  const chrome = spawn(chromePath(), [
    '--headless=new',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    '--hide-scrollbars',
    '--disable-lcd-text',
    '--font-render-hinting=none',
    '--force-color-profile=srgb',
    '--no-first-run',
    '--no-default-browser-check',
    'about:blank',
  ]);
  const endpoint = await new Promise((done, fail) => {
    const timer = setTimeout(() => fail(new Error('Chrome did not start.')), 30000);
    chrome.stderr.on('data', (data) => {
      const match = String(data).match(/DevTools listening on (ws:\/\/\S+)/);
      if (match) {
        clearTimeout(timer);
        done(match[1]);
      }
    });
  });

  const socket = new WebSocket(endpoint);
  await new Promise((done) => (socket.onopen = done));
  let last = 0;
  const waiting = new Map();
  let onLoad = () => {};
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) waiting.get(message.id)(message);
    else if (message.method === 'Page.loadEventFired') onLoad();
  };
  const send = (method, params = {}, sessionId) =>
    new Promise((done, fail) => {
      const id = ++last;
      waiting.set(id, (message) => {
        waiting.delete(id);
        if (message.error) fail(new Error(`${method}: ${message.error.message}`));
        else done(message.result);
      });
      socket.send(JSON.stringify({ id, method, params, sessionId }));
    });

  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const call = (method, params) => send(method, params, sessionId);
  await call('Page.enable');

  const evaluate = async (expression) => {
    const reply = await call('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (reply.exceptionDetails) {
      throw new Error(reply.exceptionDetails.exception?.description ?? 'script failed');
    }
    return reply.result.value;
  };

  return {
    evaluate,
    async close() {
      await send('Browser.close').catch(() => {});
      await new Promise((done) => chrome.once('exit', done));
      rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    },

    /** Waits until `selector` is on the page, and two frames more for it to be drawn. */
    waitFor(selector) {
      return evaluate(`new Promise((done, fail) => {
        const started = Date.now();
        (function look() {
          if (document.querySelector(${JSON.stringify(selector)})) {
            return requestAnimationFrame(() => requestAnimationFrame(() => done(true)));
          }
          if (Date.now() - started > 15000) return fail(new Error('never appeared: ${selector}'));
          setTimeout(look, 30);
        })();
      })`);
    },

    /** Opens a page at this size and waits for `ready` (a selector) and for the fonts. */
    async open(url, { width, height, ready = 'body' }) {
      await call('Emulation.setDeviceMetricsOverride', {
        width,
        height,
        deviceScaleFactor: 1,
        mobile: false,
      });
      const loaded = new Promise((done) => (onLoad = done));
      await call('Page.navigate', { url });
      await loaded;
      await evaluate(`new Promise((done, fail) => {
        const started = Date.now();
        (function look() {
          if (document.querySelector(${JSON.stringify(ready)})) return done(true);
          if (Date.now() - started > 15000) return fail(new Error('never appeared: ${ready}'));
          setTimeout(look, 30);
        })();
      })`);
      // Two frames: the first lays the text out and asks for any font still missing.
      await evaluate(`new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(
        () => document.fonts.ready.then(() => done(true)))))`);
      const broken = await evaluate(
        `[...document.fonts].filter((f) => f.status === 'error').map((f) => f.family + ' ' + f.weight)`,
      );
      if (broken.length) throw new Error(`Fonts failed to load at ${url}: ${broken.join(', ')}`);
    },

    /** Where `selector` is, and how big the whole document is. */
    measure(selector) {
      return evaluate(`(() => {
        const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
        return { x: r.x, y: r.y, width: r.width, height: r.height,
          pageWidth: document.documentElement.scrollWidth,
          pageHeight: document.documentElement.scrollHeight };
      })()`);
    },

    /** Every piece of visible text under `selector`: its words, box, font and colour. */
    texts(selector, { relative = false } = {}) {
      return evaluate(`(() => {
        const root = document.querySelector(${JSON.stringify(selector)});
        const origin = ${relative} ? root.getBoundingClientRect() : { x: 0, y: 0 };
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        const found = [];
        const round = (n) => Math.round(n * 100) / 100;
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const text = node.textContent.replace(/\\s+/g, ' ').trim();
          const parent = node.parentElement;
          if (!text || parent.closest('script, style, title')) continue;
          const range = document.createRange();
          range.selectNodeContents(node);
          const box = range.getBoundingClientRect();
          // Not drawn, or parked off screen (the skip link) until focused.
          if (!box.width || !box.height || box.right <= 0) continue;
          const s = getComputedStyle(parent);
          found.push({
            text,
            x: round(box.x - origin.x), y: round(box.y - origin.y),
            width: round(box.width), height: round(box.height),
            family: s.fontFamily, weight: s.fontWeight, size: s.fontSize,
            lineHeight: s.lineHeight, letterSpacing: s.letterSpacing,
            transform: s.textTransform, numeric: s.fontVariantNumeric,
            decoration: s.textDecorationLine, colour: s.color,
          });
        }
        return found;
      })()`);
    },

    async screenshot({ x, y, width, height }) {
      const { data } = await call('Page.captureScreenshot', {
        format: 'png',
        captureBeyondViewport: true,
        clip: { x, y, width, height, scale: 1 },
      });
      return Buffer.from(data, 'base64');
    },

    /** Counts pixels that are not exactly equal, and draws them in magenta. */
    async pixels(a, b) {
      const result = await evaluate(`(async () => {
        const load = async (text) => createImageBitmap(
          await (await fetch('data:image/png;base64,' + text)).blob());
        const [a, b] = [await load('${a.toString('base64')}'), await load('${b.toString('base64')}')];
        const width = Math.max(a.width, b.width), height = Math.max(a.height, b.height);
        const read = (image) => {
          const context = new OffscreenCanvas(width, height).getContext('2d');
          context.drawImage(image, 0, 0);
          return context.getImageData(0, 0, width, height);
        };
        const one = read(a), two = read(b);
        let different = 0;
        for (let i = 0; i < one.data.length; i += 4) {
          const same = [0, 1, 2, 3].every((k) => one.data[i + k] === two.data[i + k]);
          if (!same) {
            different++;
            one.data.set([255, 0, 255, 255], i);
          }
        }
        const canvas = new OffscreenCanvas(width, height);
        canvas.getContext('2d').putImageData(one, 0, 0);
        const bytes = new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer());
        let binary = '';
        for (const byte of bytes) binary += String.fromCharCode(byte);
        return { different, total: width * height,
          sameSize: a.width === b.width && a.height === b.height, image: btoa(binary) };
      })()`);
      return { ...result, image: Buffer.from(result.image, 'base64') };
    },
  };
}

/** Lines describing how two lists from `texts` differ. Empty when they do not. */
export function compareTexts(expected, actual) {
  const problems = [];
  if (expected.length !== actual.length) {
    problems.push(`${expected.length} pieces of text expected, ${actual.length} found`);
    const words = (list) => list.map((item) => item.text);
    for (const text of words(expected).filter((t) => !words(actual).includes(t))) {
      problems.push(`missing: "${text}"`);
    }
    for (const text of words(actual).filter((t) => !words(expected).includes(t))) {
      problems.push(`extra: "${text}"`);
    }
    return problems;
  }
  expected.forEach((want, index) => {
    const got = actual[index];
    for (const key of Object.keys(want)) {
      if (want[key] !== got[key]) {
        problems.push(`"${want.text}" ${key}: artboard ${want[key]}, app ${got[key]}`);
      }
    }
  });
  return problems;
}

/**
 * Draws the artboard and the app at the same size and compares them. `header`
 * compares the header alone. `card` compares the two `root` elements alone,
 * wherever each sits: their size, their pixels and their text, measured from
 * their own corner.
 */
export async function compareScreen(browser, { want, got, size, header = false, card = false }) {
  const draw = async ({ url, root, ready }) => {
    await browser.open(url, { ...size, ready });
    const box = await browser.measure(root);
    const area = header || card ? box : { x: 0, y: 0, ...size };
    const texts = await browser.texts(root, { relative: card });
    return { box, texts, png: await browser.screenshot(area) };
  };
  const artboard = await draw(want);
  const app = await draw(got);

  const problems = compareTexts(artboard.texts, app.texts);
  let sizes = header ? ['x', 'y', 'width', 'height'] : ['pageWidth', 'pageHeight'];
  if (card) sizes = ['width', 'height'];
  for (const key of sizes) {
    if (artboard.box[key] !== app.box[key]) {
      problems.unshift(`${key}: artboard ${artboard.box[key]}, app ${app.box[key]}`);
    }
  }
  const pixels = await browser.pixels(artboard.png, app.png);
  const ok = pixels.different === 0 && pixels.sameSize && problems.length === 0;
  return { ok, problems, pixels, artboard, app };
}
