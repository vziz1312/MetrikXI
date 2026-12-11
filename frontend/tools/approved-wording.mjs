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

/** "Talent twins 2": the section whose heading starts so, and the number of one of its rows. */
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
}

/**
 * What the document says to apply, by artboard:
 * { 'core/Home': [{ row, kind: 'text' | 'markup', drawn, built }] }.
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
    checkRow(all, row);
    (approved[artboard] ??= []).push({ row, kind, drawn, built });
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

/**
 * One artboard's source with its changes of one kind made. Each must be found
 * exactly once; a sentence must be a whole element's text, never part of another.
 */
export function applyApproved(html, changes = [], kind) {
  let source = html.replace(/\r\n/g, '\n');
  for (const change of changes.filter((c) => c.kind === kind)) {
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
