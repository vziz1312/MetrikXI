// The only differences the design check accepts. All of them are read from
// design/APPROVED-DIFFERENCES.md, "What the design check applies": none is
// written here. The check changes its own copy of an artboard with them, then
// compares as strictly as ever, so anything not listed still fails. The artboard
// files are never edited.
import { readFileSync } from 'node:fs';

const SECTION = 'What the design check applies';
const FILE = new URL('../../design/APPROVED-DIFFERENCES.md', import.meta.url);

/** The document cut at its ## and ### headings, each knowing whether it is approved. */
function sections(lines) {
  const found = [];
  let parent;
  for (const line of lines) {
    const heading = line.match(/^(##|###) (.+)$/);
    if (heading) {
      const top = heading[1] === '##';
      const section = { title: heading[2], parent: top ? undefined : parent, lines: [] };
      if (top) parent = section;
      found.push(section);
    } else {
      found.at(-1)?.lines.push(line);
    }
  }
  const says = (section) => section?.lines.some((line) => /^Approved by the owner/i.test(line));
  const refused = (section) => /not approved|proposed/i.test(section?.title ?? '');
  for (const section of found) {
    section.approved =
      (says(section) || says(section.parent)) && !refused(section) && !refused(section.parent);
  }
  return found;
}

/** The cells of a table row, or nothing for a heading row, its rule and prose. */
function cells(line) {
  if (!line.startsWith('|') || /^\|[-| ]+\|$/.test(line) || /^\| *(#|Row) *\|/.test(line)) return;
  return line
    .slice(1, line.lastIndexOf('|'))
    .split('|')
    .map((cell) => cell.trim());
}

/**
 * "Talent twins 2": the section whose heading starts so, and the number of one of
 * its rows. Returns that row's line.
 */
function checkRow(all, ref) {
  const at = ref.lastIndexOf(' ');
  const [title, row] = [ref.slice(0, at), ref.slice(at + 1)];
  const rows = all.filter(
    (section) =>
      section.title.startsWith(title) && section.lines.some((line) => cells(line)?.[0] === row),
  );
  if (rows.length !== 1) {
    throw new Error(`Row "${ref}": found in ${rows.length} sections of the document, not 1.`);
  }
  if (!rows[0].approved) throw new Error(`Row "${ref}" is not approved.`);
  return rows[0].lines.find((line) => cells(line)?.[0] === row);
}

/**
 * What the document says to apply, by artboard:
 * { 'core/Home': [{ row, words, kind: 'text' | 'markup', drawn, built }] }.
 * `words` is the line of the approved row.
 * A line in that part that is not understood is an error, never skipped.
 */
export function readApproved(markdown) {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const all = sections(lines);
  const start = lines.indexOf(`## ${SECTION}`);
  if (start < 0) throw new Error(`No "## ${SECTION}" in the document.`);
  if (!all.find((section) => section.title === SECTION).approved) {
    throw new Error(`"${SECTION}" is not marked approved.`);
  }

  const approved = {};
  let artboard;
  let markup; // the "Markup, row X:" block being read
  const add = (row, kind, drawn, built) => {
    if (!artboard) throw new Error(`Row "${row}" is under no artboard.`);
    (approved[artboard] ??= []).push({ row, words: checkRow(all, row), kind, drawn, built });
  };

  for (let i = start + 1; i < lines.length && !lines[i].startsWith('## '); i++) {
    const line = lines[i];
    const fence = line.match(/^```(drawn|built)$/);
    if (line.startsWith('### ')) {
      artboard = line.slice(4).trim();
    } else if (fence) {
      const end = lines.indexOf('```', i + 1);
      if (!markup || markup[fence[1]] !== undefined || end < 0) {
        throw new Error(`Stray or unfinished \`\`\`${fence[1]} block at line ${i + 1}.`);
      }
      markup[fence[1]] = lines.slice(i + 1, end).join('\n');
      i = end;
      if (markup.drawn !== undefined && markup.built !== undefined) {
        if (!markup.drawn) throw new Error(`Row "${markup.row}": an empty drawn block.`);
        add(markup.row, 'markup', markup.drawn, markup.built);
        markup = undefined;
      }
    } else if (artboard && line.startsWith('Markup, row ')) {
      if (markup) throw new Error(`Row "${markup.row}": a drawn or built block is missing.`);
      markup = { row: line.slice('Markup, row '.length).replace(/:$/, '') };
    } else if (artboard && line.startsWith('|')) {
      const row = cells(line);
      if (!row) continue;
      if (row.length !== 3 || !row[1] || !row[2]) {
        throw new Error(`Line ${i + 1}: a row needs "Row", "Drawn" and "Used instead".`);
      }
      add(row[0], 'text', row[1], row[2]);
    } else if (artboard && line.trim()) {
      throw new Error(`Line ${i + 1} is not understood: ${line}`);
    }
  }
  if (markup) throw new Error(`Row "${markup.row}": a drawn or built block is missing.`);
  return approved;
}

export const loadApproved = () => readApproved(readFileSync(FILE, 'utf8'));

// Elements that never have a closing tag.
const VOID = new Set(['br', 'hr', 'img', 'input', 'link', 'meta']);

/** A piece of HTML as a tree of elements and pieces of text. Only whole elements. */
function tree(html, row) {
  const root = { children: [] };
  const open = [root];
  const broken = () => new Error(`Row "${row}": a block must hold whole elements.`);
  for (const [token] of html.matchAll(/<[^>]*>|[^<]+/g)) {
    if (token.startsWith('</')) {
      if (open.length < 2 || open.pop().tag !== token.slice(2, -1).trim()) throw broken();
    } else if (token.startsWith('<')) {
      const [, tag, rest] = token.match(/^<([a-zA-Z][\w-]*)([\s\S]*?)\/?>$/) ?? [];
      if (!tag) throw broken();
      const attrs = {};
      for (const [, name, value = ''] of rest.matchAll(/([^\s="]+)(?:="([^"]*)")?/g)) {
        attrs[name] = value;
      }
      const node = { tag, attrs, children: [] };
      open.at(-1).children.push(node);
      if (!VOID.has(tag) && !token.endsWith('/>')) open.push(node);
    } else if (token.trim()) {
      open.at(-1).children.push({ text: token.replace(/\s+/g, ' ').trim() });
    }
  }
  if (open.length !== 1) throw broken();
  return root.children;
}

const wordsIn = (node) => (node.tag ? node.children.flatMap(wordsIn) : [node.text]);

const declarations = (node) =>
  (node.attrs.style ?? '')
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean);

/** Which drawn node is which built node: the longest run of likely pairs. */
function pairs(drawn, built) {
  const score = (a, b) => {
    if (!a.tag || !b.tag) return a.text !== undefined && a.text === b.text ? 2 : 0;
    if (a.tag !== b.tag) return 0;
    return wordsIn(a).join() === wordsIn(b).join() ? 2 : 1;
  };
  const best = Array.from({ length: drawn.length + 1 }, () => Array(built.length + 1).fill(0));
  for (let i = drawn.length - 1; i >= 0; i--) {
    for (let j = built.length - 1; j >= 0; j--) {
      const own = score(drawn[i], built[j]);
      best[i][j] = Math.max(best[i + 1][j], best[i][j + 1], own && own + best[i + 1][j + 1]);
    }
  }
  const found = new Map();
  for (let i = 0, j = 0; i < drawn.length && j < built.length;) {
    const own = score(drawn[i], built[j]);
    if (own && best[i][j] === own + best[i + 1][j + 1]) found.set(drawn[i++], built[j++]);
    else if (best[i][j] === best[i + 1][j]) i++;
    else j++;
  }
  return found;
}

/**
 * Whether a block of HTML does only what its row says. Written in the row must be:
 * the words of anything removed or added, every changed attribute and style
 * declaration, and the style of an added element, unless the artboard already
 * draws that element with that style. An element without words is named, as <input>.
 */
export function checkMarkup(change, artboard) {
  const drawnStyles = new Set(
    Array.from(artboard.matchAll(/<([\w-]+)[^>]*?\sstyle="([^"]*)"/g), ([, tag, style]) =>
      [tag, style].join(' '),
    ),
  );
  const unsaid = new Set();
  const say = (text) => {
    if (!change.words.includes(text)) unsaid.add(text);
  };

  const gone = (node) => {
    const words = wordsIn(node);
    (words.length ? words : [`<${node.tag}>`]).forEach(say);
  };
  const added = (node) => {
    if (!node.tag) return say(node.text);
    const style = node.attrs.style;
    if (style && !drawnStyles.has([node.tag, style].join(' '))) say(style);
    if (!wordsIn(node).length) say(`<${node.tag}>`);
    node.children.forEach(added);
  };

  const compare = (drawn, built) => {
    const found = pairs(drawn, built);
    const kept = new Set(found.values());
    drawn.filter((node) => !found.has(node)).forEach(gone);
    built.filter((node) => !kept.has(node)).forEach(added);
    for (const [before, after] of found) {
      if (!before.tag) continue;
      for (const name of new Set([...Object.keys(before.attrs), ...Object.keys(after.attrs)])) {
        if (name !== 'style' && before.attrs[name] !== after.attrs[name]) {
          const value = after.attrs[name] ?? before.attrs[name];
          say(value ? `${name}="${value}"` : name);
        }
      }
      const [was, is] = [declarations(before), declarations(after)];
      const property = (declaration) => declaration.split(':')[0];
      is.filter((d) => !was.includes(d)).forEach(say);
      was.filter((d) => !is.some((other) => property(other) === property(d))).forEach(say);
      compare(before.children, after.children);
    }
  };
  compare(tree(change.drawn, change.row), tree(change.built, change.row));

  if (unsaid.size) {
    const list = [...unsaid].map((text) => `"${text}"`).join(', ');
    throw new Error(`Row "${change.row}" does not say what its HTML changes: ${list}.`);
  }
}

/**
 * One artboard's source with its changes of one kind made. Each must be found
 * exactly once; a sentence must be a whole element's text, never part of another.
 * HTML must also pass checkMarkup.
 */
export function applyApproved(html, changes = [], kind) {
  let source = html.replace(/\r\n/g, '\n');
  const artboard = source;
  for (const change of changes.filter((c) => c.kind === kind)) {
    if (kind === 'markup') checkMarkup(change, artboard);
    const wrap = kind === 'text' ? (words) => `>${words}<` : (code) => code;
    const parts = source.split(wrap(change.drawn));
    if (parts.length !== 2) {
      throw new Error(
        `Row "${change.row}": expected one "${change.drawn}", found ${parts.length - 1}.`,
      );
    }
    source = parts.join(wrap(change.built));
  }
  return source;
}
