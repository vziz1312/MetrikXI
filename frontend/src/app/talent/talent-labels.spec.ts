import { draftFrom, patchFor } from './profile-editor/editor-draft';
import {
  completeness,
  initials,
  nameLines,
  safeClip,
  secondChoices,
  shortCode,
} from './talent-labels';
import { Clip, OwnProfile } from './talent-types';

// Every person here is invented.
const clip = (url: string): Clip => ({ url, platform: 'youtube' });

const SAVED = {
  position: 'LW',
  secondary_positions: ['RW', 'CF', 'ST'],
  height_cm: 176,
  clips: [],
  display_name: 'Ziad H.',
} as unknown as OwnProfile;

describe('Initials', () => {
  it.each([
    ['Étoile Sahel academy', 'ES'],
    ['Élodie Ågren', 'EA'],
    ['ça va', 'CV'],
    ['E\u0301mile', 'EM'], // typed as a letter and a separate accent
    ['Øystein Łukasz', 'ØŁ'], // letters of their own, not accented ones
    ['محمد علي', 'مع'],
    [null, '?'],
  ])('of "%s" are "%s"', (name, letters) => {
    expect(initials(name)).toBe(letters);
  });
});

describe('Clip links', () => {
  it.each([
    ['https://youtube.com/watch?v=1', 'YouTube'],
    ['https://www.youtube.com/watch?v=1', 'YouTube'],
    ['https://youtu.be/1', 'YouTube'],
    ['https://m.instagram.com/p/1', 'Instagram'],
    ['https://www.tiktok.com/@a/video/1', 'TikTok'],
    ['https://vimeo.com/1', 'Vimeo'],
  ])('links %s', (url, site) => {
    expect(safeClip(clip(url))?.site).toBe(site);
  });

  it.each([
    'http://youtube.com/1',
    'javascript:alert(1)',
    'https://youtube.com.example.com/1',
    'https://evil-youtube.com/1',
    'https://user@youtube.com/1',
    'https://youtube.com:444/1',
    'https://constructor/1',
    'not a link',
  ])('never links %s', (url) => {
    expect(safeClip(clip(url))).toBeNull();
  });
});

describe('Editor rules', () => {
  it('writes CDM and CAM as DM and AM', () => {
    expect(['CDM', 'CAM', 'CB'].map(shortCode)).toEqual(['DM', 'AM', 'CB']);
  });

  it('offers a saved second position that is not in the usual list', () => {
    expect(secondChoices('LW', 'CF')).toEqual(['CF', 'RW', 'CAM', 'ST']);
    expect(secondChoices('GK', null)).toEqual([]);
  });

  it('splits a name for the headline without doubling the full stop', () => {
    expect(nameLines('Amine Trabelsi')).toEqual({ first: 'Amine', last: 'Trabelsi.' });
    expect(nameLines('Ziad H.')).toEqual({ first: 'Ziad', last: 'H.' });
    expect(nameLines('Zico')).toEqual({ first: '', last: 'Zico.' });
  });

  it('counts ten percent for each of the ten things', () => {
    expect(completeness(null)).toBe(0);
    const some = { ...SAVED, pace: 1, dribbling: null, bio: null } as OwnProfile;
    expect(completeness(some)).toBe(30); // name, position, height
  });

  it('sends nothing when nothing changed, so extra second positions are kept', () => {
    expect(patchFor('position', draftFrom(SAVED), SAVED)).toEqual({});
  });

  it('takes a new main position out of the saved others', () => {
    const draft = { ...draftFrom(SAVED), position: 'CF' };
    expect(patchFor('position', draft, SAVED)).toEqual({
      position: 'CF',
      secondary_positions: ['RW', 'ST'],
    });
  });

  it('empties a field with null, and sends -1 for what is not a whole number', () => {
    const empty = { ...draftFrom(SAVED), height_cm: '' };
    expect(patchFor('position', empty, SAVED)).toEqual({ height_cm: null });
    const odd = { ...draftFrom(SAVED), height_cm: '17.5' };
    expect(patchFor('position', odd, SAVED)).toEqual({ height_cm: -1 });
  });
});
