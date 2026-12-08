import { changed, searchFrom } from './filters';

describe('Discover filters from the address', () => {
  it('sends nothing when the address has nothing', () => {
    expect(searchFrom({})).toEqual({ filters: {}, ageError: '' });
  });

  it('sends every filter the page offers, as the API names them', () => {
    expect(
      searchFrom({
        q: ' Ziad ',
        position: 'CDM',
        foot: 'both',
        age_min: '18',
        age_max: '60',
        city: 'Sfax',
        country: 'TN',
        area: 'region',
        has_clip: 'true',
        page: '3',
      }).filters,
    ).toEqual({
      q: 'Ziad',
      position: 'CDM',
      foot: 'both',
      age_min: 18,
      age_max: 60,
      city: 'Sfax',
      country: 'TN',
      area: 'region',
      has_clip: true,
      page: 3,
    });
  });

  it('never sends what the API would refuse', () => {
    const query = {
      position: 'Striker',
      foot: 'Left',
      country: 'ZZ',
      area: 'region',
      has_clip: 'false',
      page: '101',
      q: '\u0000',
    };
    expect(searchFrom(query).filters).toEqual({});
    expect(searchFrom({ page: '1.5' }).filters).toEqual({});
    expect(searchFrom({ q: 'a'.repeat(90) }).filters.q).toHaveLength(60);
    expect(searchFrom({ city: 'a'.repeat(90) }).filters.city).toHaveLength(80);
  });

  it.each(['17', '61', '16', '018', '18.5', 'abc'])('says why age %s is not used', (age) => {
    expect(searchFrom({ age_min: age, age_max: '30' })).toEqual({
      filters: { age_max: 30 },
      ageError: 'Ages go from 18 to 60.',
    });
  });

  it('uses neither age when they are the wrong way round', () => {
    expect(searchFrom({ age_min: '30', age_max: '20' })).toEqual({
      filters: {},
      ageError: 'The youngest age is above the oldest.',
    });
  });

  it('starts again at page 1 after a change, and drops what was emptied', () => {
    expect(changed({ foot: 'left', page: '4' }, { position: 'LW' })).toEqual({
      foot: 'left',
      position: 'LW',
    });
    expect(changed({ foot: 'left' }, { foot: '' })).toEqual({});
    expect(changed({ country: 'TN', area: 'region' }, { country: '' })).toEqual({});
  });
});
