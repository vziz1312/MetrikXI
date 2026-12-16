import noticeText from '../../../../../docs/legal/privacy-2026-12-16.md';

/**
 * The version a person accepts at sign-up. It names the file in docs/legal and is
 * the word the consent is stored with. A changed text is a new file and a new name:
 * never edit a version that was live.
 */
export const PRIVACY_VERSION = '2026-12-16';

/** One block of a section: a paragraph, or the items of a list. */
export type NoticeBlock = { paragraph: string } | { items: string[] };

export interface NoticeSection {
  title: string;
  blocks: NoticeBlock[];
}

export interface Notice {
  title: string;
  version: string;
  lead: string;
  sections: NoticeSection[];
}

/**
 * Reads the notice's markdown. Only what the file uses is understood: `# title`, a
 * `Version:` line, `## section`, paragraphs separated by a blank line, and `- ` lists.
 * Anything else is an error, so the page can never quietly drop a line of the file.
 */
export function parseNotice(markdown: string): Notice {
  const notice: Notice = { title: '', version: '', lead: '', sections: [] };
  for (const chunk of markdown.replace(/\r\n/g, '\n').split(/\n{2,}/)) {
    const text = chunk.trim();
    if (!text) continue;
    if (text.startsWith('# ')) {
      notice.title = text.slice(2);
    } else if (text.startsWith('## ')) {
      notice.sections.push({ title: text.slice(3), blocks: [] });
    } else if (text.startsWith('Version: ')) {
      notice.version = text.slice('Version: '.length);
    } else if (text.startsWith('#')) {
      throw new Error(`The notice has a heading this page does not understand: ${text}`);
    } else if (!notice.sections.length) {
      if (notice.lead) throw new Error('The notice has more than one lead paragraph.');
      notice.lead = text;
    } else if (text.startsWith('- ')) {
      const lines = text.split('\n');
      if (!lines.every((line) => line.startsWith('- '))) {
        throw new Error(`A list in the notice has a line that is not an item: ${text}`);
      }
      notice.sections.at(-1)!.blocks.push({ items: lines.map((line) => line.slice(2)) });
    } else {
      notice.sections.at(-1)!.blocks.push({ paragraph: text });
    }
  }
  if (!notice.title || !notice.version || !notice.lead || !notice.sections.length) {
    throw new Error('The notice is missing its title, version, lead or sections.');
  }
  return notice;
}

/** The text of the notice, as the file holds it. */
export const NOTICE_MARKDOWN = noticeText;

/** Every paragraph and list item of a notice, in order, lead first. */
export function sentencesOf(notice: Notice): string[] {
  return [
    notice.lead,
    ...notice.sections.flatMap((section) =>
      section.blocks.flatMap((block) => ('items' in block ? block.items : [block.paragraph])),
    ),
  ];
}

export const NOTICE: Notice = parseNotice(NOTICE_MARKDOWN);
