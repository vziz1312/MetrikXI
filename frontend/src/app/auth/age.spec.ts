import { birthDateProblem } from './age';

const TODAY = new Date(2026, 11, 6); // 6 December 2026, local time
const TOO_YOUNG = 'MetrikXI is for people aged 18 and over for now.';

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
