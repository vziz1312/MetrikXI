import { birthDateProblem, isoBirthDate, typedBirthDateProblem } from './age';

/** An instant on that date in UTC. The month counts from 1. */
const utc = (year: number, month: number, day: number, hour = 12, minute = 0) =>
  new Date(Date.UTC(year, month - 1, day, hour, minute));

const TODAY = utc(2026, 12, 6);
const TOO_YOUNG = 'MetrikXI is for people aged 18 and over for now.';
const NOT_A_DATE = 'Enter a valid date of birth.';
const WRITE_AS = 'Write the date as DD/MM/YYYY, for example 14/03/2007.';

describe('birthDateProblem', () => {
  it('accepts an adult', () => {
    expect(birthDateProblem('1990-01-01', TODAY)).toBe('');
  });

  it('accepts someone turning 18 today, not someone turning 18 tomorrow', () => {
    expect(birthDateProblem('2008-12-06', TODAY)).toBe('');
    expect(birthDateProblem('2008-12-07', TODAY)).toBe(TOO_YOUNG);
  });

  it('refuses a younger person', () => {
    expect(birthDateProblem('2012-05-05', TODAY)).toBe(TOO_YOUNG);
  });

  it('asks for a date when there is none', () => {
    expect(birthDateProblem('', TODAY)).toBe('Enter your date of birth.');
  });

  it.each([
    '2000-02-30',
    '2000-13-01',
    '20000-01-01',
    '01-01-2000',
    'soon',
    '1850-01-01',
    '2027-01-01',
  ])('refuses %s as not a real date of birth', (value) => {
    expect(birthDateProblem(value, TODAY)).toBe('Enter a valid date of birth.');
  });
});

describe('a date typed as DD/MM/YYYY', () => {
  it.each([
    ['14/03/2007', '2007-03-14'],
    ['  01/12/1990 ', '1990-12-01'],
  ])('reads %j as %s, the way the API wants it', (typed, iso) => {
    expect(isoBirthDate(typed)).toBe(iso);
    expect(typedBirthDateProblem(typed, TODAY)).toBe('');
  });

  it.each([
    '14-03-2007',
    '14.03.2007',
    '14 03 2007',
    '14032007',
    '14/03-2007',
    '14\\03\\2007',
    '2007-03-14',
    '2007/03/14',
    '4/3/2007',
    '14/3/2007',
    '14/03/07',
    '14/03/20077',
    '14/03/2007/',
    '١٤/٠٣/٢٠٠٧',
    'soon',
  ])('does not read %j, and says how to write it', (typed) => {
    expect(isoBirthDate(typed)).toBe('');
    expect(typedBirthDateProblem(typed, TODAY)).toBe(WRITE_AS);
  });

  it.each([
    ['31/02/2000', 'February has no 31st'],
    ['31/04/2000', 'April has no 31st'],
    ['00/05/2000', 'day 00'],
    ['32/01/2000', 'day 32'],
    ['10/00/2000', 'month 00'],
    ['10/13/2000', 'month 13'],
    ['29/02/2001', '2001 is not a leap year'],
    ['29/02/1900', '1900 was not a leap year'],
    ['31/12/1899', 'before 1900'],
    ['01/01/1900', 'more than 120 years ago'],
    ['07/12/2026', 'tomorrow'],
    ['01/01/2030', 'in the future'],
  ])('refuses %s: %s', (typed) => {
    expect(typedBirthDateProblem(typed, TODAY)).toBe(NOT_A_DATE);
  });

  it.each(['29/02/1996', '29/02/2000', '29/02/2004'])('accepts the leap day %s', (typed) => {
    expect(typedBirthDateProblem(typed, TODAY)).toBe('');
  });

  it('asks for a date when the box is empty', () => {
    expect(typedBirthDateProblem('   ', TODAY)).toBe('Enter your date of birth.');
  });

  it.each([
    ['the day before the 18th birthday', utc(2026, 3, 13), TOO_YOUNG],
    ['on the 18th birthday', utc(2026, 3, 14), ''],
    ['the day after', utc(2026, 3, 15), ''],
  ])('born 14/03/2008, %s', (_when, today, answer) => {
    expect(typedBirthDateProblem('14/03/2008', today)).toBe(answer);
  });

  // Born on a leap day: the 18th birthday is 1 March, as on the server.
  it.each([
    ['27 February', utc(2026, 2, 27), TOO_YOUNG],
    ['28 February', utc(2026, 2, 28), TOO_YOUNG],
    ['1 March', utc(2026, 3, 1), ''],
  ])('born 29/02/2008, on %s 2026', (_when, today, answer) => {
    expect(typedBirthDateProblem('29/02/2008', today)).toBe(answer);
  });

  it.each([
    ['14/03/1906', ''], // 120 today
    ['15/03/1905', ''], // 120 until tomorrow
    ['14/03/1905', NOT_A_DATE], // 121
  ])('takes nobody older than 120: %s on 14 March 2026', (typed, answer) => {
    expect(typedBirthDateProblem(typed, utc(2026, 3, 14))).toBe(answer);
  });

  it('counts the day in UTC, never in the time zone of this computer', () => {
    for (const local of ['getFullYear', 'getMonth', 'getDate'] as const) {
      vi.spyOn(Date.prototype, local).mockImplementation(() => {
        throw new Error('local time used');
      });
    }
    try {
      expect(typedBirthDateProblem('14/03/2008', utc(2026, 3, 13, 23, 59))).toBe(TOO_YOUNG);
      expect(typedBirthDateProblem('14/03/2008', utc(2026, 3, 14, 0, 0))).toBe('');
    } finally {
      vi.restoreAllMocks();
    }
  });
});
