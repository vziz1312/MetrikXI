// Proves the desktop scale (approved difference 13) stays what the owner approved:
// one variable, zoom only from 1440px wide, and the window heights divided by that variable.
// It reads the style files, because the unit tests have no layout.
//
//   node --test tools/desktop-scale.test.mjs      (npm run layout:check runs it first)
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const src = fileURLToPath(new URL('../src', import.meta.url));
const read = (path) => readFileSync(join(src, path), 'utf8');

/** Every .scss file under src, as { path, text } with comments taken out. */
function styles(dir = src) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return styles(path);
    if (!entry.name.endsWith('.scss')) return [];
    return [{ path, text: readFileSync(path, 'utf8').replace(/\/\/.*$/gm, '') }];
  });
}

/** The text inside each `@media (min-width: 1440px) { ... }` block of a file. */
function desktopBlocks(text) {
  const blocks = [];
  const start = /@media\s*\(min-width:\s*1440px\)\s*\{/g;
  for (let match; (match = start.exec(text)); ) {
    let depth = 1;
    let end = start.lastIndex;
    while (depth > 0 && end < text.length) {
      if (text[end] === '{') depth++;
      if (text[end] === '}') depth--;
      end++;
    }
    blocks.push({ from: match.index, to: end, body: text.slice(start.lastIndex, end - 1) });
  }
  return blocks;
}

describe('desktop scale', () => {
  it('has one variable, --mx-zoom, defined once as 0.75', () => {
    const definitions = styles().flatMap(({ text }) => text.match(/--mx-zoom\s*:/g) ?? []);
    assert.equal(definitions.length, 1);
    assert.match(read('styles/_tokens.scss'), /--mx-zoom:\s*0\.75;/);
  });

  it('sets zoom only inside @media (min-width: 1440px), and only from the variable', () => {
    let rules = 0;
    for (const { path, text } of styles()) {
      const blocks = desktopBlocks(text);
      for (const match of text.matchAll(/(^|[\s;{])zoom\s*:\s*([^;]+);/g)) {
        rules++;
        const at = match.index;
        assert.ok(
          blocks.some((block) => at >= block.from && at < block.to),
          `${path}: zoom outside the 1440px query`,
        );
        assert.equal(match[2].trim(), 'var(--mx-zoom)', `${path}: zoom is not the variable`);
      }
    }
    assert.equal(rules, 1, 'exactly one zoom rule');
  });

  it('puts the zoom rule on html', () => {
    const [block] = desktopBlocks(read('styles/_base.scss').replace(/\/\/.*$/gm, ''));
    assert.match(block.body, /html\s*\{[^}]*zoom:\s*var\(--mx-zoom\)/);
  });

  it('divides 100vh and 100dvh by the same variable inside the query', () => {
    for (const [path, unit] of [
      ['styles/_base.scss', '100vh'],
      ['app/app.scss', '100dvh'],
    ]) {
      const text = read(path).replace(/\/\/.*$/gm, '');
      const [block] = desktopBlocks(text);
      assert.ok(block, `${path}: no 1440px query`);
      assert.match(block.body, new RegExp(`min-height:\\s*calc\\(${unit}\\s*/\\s*var\\(--mx-zoom\\)\\)`));
      // The plain rule outside the query is left as it was, so below 1440px nothing changes.
      const outside = text.slice(0, block.from) + text.slice(block.to);
      assert.match(outside, new RegExp(`min-height:\\s*${unit};`));
    }
  });

  it('does not divide any other height by the variable', () => {
    for (const { path, text } of styles()) {
      const uses = (text.match(/\/\s*var\(--mx-zoom\)/g) ?? []).length;
      const allowed = /_base\.scss$|app\.scss$/.test(path) ? 1 : 0;
      assert.equal(uses, allowed, `${path}: unexpected use of --mx-zoom`);
    }
  });
});
