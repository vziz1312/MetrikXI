import { shortName, squadModel, suggestionRows } from './shadow-model';
import { SavedPlayer, ShadowXi } from './shadow-types';

// Every person here is invented.
const player = (changes: Partial<SavedPlayer> = {}): SavedPlayer => ({
  public_id: 'a',
  display_name: 'Nour Ayari',
  position: 'CDM',
  strong_foot: 'left',
  age: 19,
  city: 'Bizerte',
  ...changes,
});

const xi = (changes: Partial<ShadowXi> = {}): ShadowXi => ({
  source: 'Self-reported',
  formation: '4-3-3',
  fit_caption: 'What the percentage is.',
  slots: [
    { slot: 'GK', player: null, fit: null },
    { slot: 'LB', player: player(), fit: 70 },
  ],
  shortlist: [player({ public_id: 'b', display_name: 'Aziz Mejri' })],
  stats: { filled: 1, average_age: 19, left_footed: 1 },
  ...changes,
});

describe('a short name', () => {
  it.each([
    ['Nour Ayari', 'Nour A.'],
    ['Malek Ben Salah', 'Malek S.'],
    ['Yassine Testani (fictional)', 'Yassine T.'],
    ['Pelé', 'Pelé'],
    ['  Émile   élan ', 'Émile É.'],
    ['42', '42'],
  ])('writes %s as %s', (full, short) => {
    expect(shortName(full)).toBe(short);
  });
});

describe('the squad as the view writes it', () => {
  it('has the stats, the slots and the shortlist', () => {
    const squad = squadModel(xi());

    expect(squad.filled).toBe(1);
    expect(squad.averageAge).toBe('19.0');
    expect(squad.leftFooted).toBe(1);
    expect(squad.fitCaption).toBe('What the percentage is.');
    expect(squad.slots[0]).toEqual({ slot: 'GK', player: null });
    expect(squad.slots[1].player).toEqual({
      id: 'a',
      initials: 'NA',
      name: 'Nour A.',
      fullName: 'Nour Ayari',
      line: 'DM · left foot · 19 · Bizerte',
    });
    expect(squad.shortlist[0].line).toBe('DM · 19 · Bizerte');
    expect(squad.listFull).toBe(false);
  });

  it('writes a dash, not 0, for the average of an empty pitch', () => {
    const empty = xi({ stats: { filled: 0, average_age: null, left_footed: 0 } });

    expect(squadModel(empty).averageAge).toBe('—');
  });

  it('is full at 50 saved, on the pitch and the shortlist together', () => {
    const many = (count: number) =>
      Array.from({ length: count }, (_, number) => player({ public_id: `${number}` }));

    expect(squadModel(xi({ shortlist: many(48) })).listFull).toBe(false);
    expect(squadModel(xi({ shortlist: many(49) })).listFull).toBe(true);
    expect(squadModel(xi({ shortlist: many(50) })).listFull).toBe(true); // a hidden one came back
  });

  it('writes a suggestion with its percentage, or none', () => {
    const rows = suggestionRows({
      source: 'Self-reported',
      slot: 'GK',
      fit_caption: 'x',
      items: [{ ...player({ position: 'GK', strong_foot: 'both' }), fit: null }],
    });

    expect(rows[0].line).toBe('GK · both feet · 19 · Bizerte');
    expect(rows[0].fit).toBeNull();
  });
});
