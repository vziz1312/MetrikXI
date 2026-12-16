import sourcesText from '../../../../../docs/legal/sources/2026-12-16.md';
import { BANNED } from './banned-phrases';
import {
  NOTICE,
  NOTICE_MARKDOWN,
  PRIVACY_VERSION,
  parseNotice,
  sentencesOf,
} from './privacy-notice';

describe('The privacy notice file', () => {
  it('has the version the app records', () => {
    expect(PRIVACY_VERSION).toBe('2026-12-16');
    expect(NOTICE.version).toBe(PRIVACY_VERSION);
    expect(sourcesText).toContain(`# Sources of the privacy notice, version ${PRIVACY_VERSION}`);
  });

  it('keeps a version name the consent table accepts (1 to 40 characters)', () => {
    expect(PRIVACY_VERSION).toMatch(/^[0-9a-z][0-9a-z-]{0,39}$/);
  });

  it('has the nine sections, in order', () => {
    expect(NOTICE.title).toBe('Privacy notice');
    expect(NOTICE.sections.map((section) => section.title)).toEqual([
      'Who it is for',
      'What MetrikXI keeps',
      'Who sees what',
      'Shadow XI',
      'Reports',
      'Cookies and other sites',
      'Email',
      'Deleting your account',
      'Backups',
    ]);
  });

  it.each(BANNED)('says nothing about %s', (_what, pattern) => {
    expect(NOTICE_MARKDOWN).not.toMatch(pattern);
  });

  it('carries no source tags and no unfinished words', () => {
    expect(NOTICE_MARKDOWN).not.toMatch(/\[[CLRO][:\]]|TODO|FIXME|\?\?/);
  });

  it('has no link and no address', () => {
    expect(NOTICE_MARKDOWN).not.toMatch(/https?:|mailto:|@|\]\(/);
  });

  it('says the 18-or-over rule and that no ID is checked', () => {
    expect(NOTICE_MARKDOWN).toContain('You must be 18 or over to use MetrikXI.');
    expect(NOTICE_MARKDOWN).toContain('does not check it against an ID');
  });

  it('says that the profile is self-reported', () => {
    expect(NOTICE_MARKDOWN).toContain('All of it is self-reported.');
  });

  it('says the app never shows another user a date of birth, a hash or a token', () => {
    expect(NOTICE_MARKDOWN).toContain(
      'The MetrikXI app never shows another user a date of birth, a password hash or a session token.',
    );
  });

  it('says that email is off', () => {
    expect(NOTICE_MARKDOWN).toContain('Email is not switched on yet.');
  });
});

describe('The sources of the notice', () => {
  const rows = sourcesText
    .split('\n')
    .filter((line) => /^\| \d+ \|/.test(line))
    .map((line) => {
      const cells = line.slice(1, line.lastIndexOf('|')).split(' | ').map((cell) => cell.trim());
      return { number: cells[0], tag: cells[1], source: cells[2], text: cells.slice(3).join(' | ') };
    });

  it('has one numbered line for each paragraph and list item of the notice, in order', () => {
    expect(rows.map((row) => row.text)).toEqual(sentencesOf(NOTICE));
    expect(rows.map((row) => row.number)).toEqual(rows.map((_row, index) => String(index + 1)));
  });

  it('tags each line C, R or O and names where it comes from; none needs the lawyer', () => {
    for (const row of rows) {
      expect(['C', 'R', 'O'], row.text).toContain(row.tag);
      expect(row.source.length, row.text).toBeGreaterThan(3);
    }
  });

  it('leaves out no line: all 60 are there', () => {
    expect(rows).toHaveLength(60);
  });
});

describe('parseNotice', () => {
  const small = '# T\n\nVersion: v1\n\nLead.\n\n## A\n\nOne.\n\n- x\n- y\n';

  it('reads a title, a version, a lead, paragraphs and lists', () => {
    expect(parseNotice(small)).toEqual({
      title: 'T',
      version: 'v1',
      lead: 'Lead.',
      sections: [{ title: 'A', blocks: [{ paragraph: 'One.' }, { items: ['x', 'y'] }] }],
    });
  });

  it('refuses a heading level or a list shape it does not know, so a line is never dropped', () => {
    expect(() => parseNotice(small + '\n### B\n')).toThrow(/heading/);
    expect(() => parseNotice(small + '\n- a\nnot an item\n')).toThrow(/not an item/);
  });

  it('refuses a notice without a version', () => {
    expect(() => parseNotice(small.replace('Version: v1\n\n', ''))).toThrow(/missing/);
  });
});
