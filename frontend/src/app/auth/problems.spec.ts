import { HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { describeProblem } from './problems';

const failure = (status: number, error: unknown = null, headers: Record<string, string> = {}) =>
  new HttpErrorResponse({ status, error, headers: new HttpHeaders(headers) });

describe('describeProblem', () => {
  it('passes on the API’s own words for a wrong password', () => {
    const p = describeProblem(failure(401, { detail: 'Wrong email or password.' }));
    expect(p.general).toBe('Wrong email or password.');
  });

  it('sorts validation messages by the field they belong to', () => {
    const p = describeProblem(
      failure(422, {
        detail: [
          { loc: ['body', 'password'], msg: 'Use at least 10 characters.', type: 'value_error' },
          { loc: ['body', 'date_of_birth'], msg: 'Enter a valid date of birth.' },
          { loc: ['body', 'password'], msg: 'A second message for the same field is dropped.' },
        ],
      }),
    );
    expect(p.fields).toEqual({
      password: 'Use at least 10 characters.',
      date_of_birth: 'Enter a valid date of birth.',
    });
    expect(p.general).toBe('');
  });

  it('has a plain message for a 422 it cannot read', () => {
    expect(describeProblem(failure(422, { detail: 'odd' })).general).toBe(
      'Check the form and try again.',
    );
  });

  it('says how long to wait after a 429', () => {
    expect(describeProblem(failure(429, {}, { 'Retry-After': '3600' })).general).toBe(
      'Too many attempts. Try again in about 60 minutes.',
    );
    expect(describeProblem(failure(429, {}, { 'Retry-After': '20' })).general).toBe(
      'Too many attempts. Try again in about a minute.',
    );
    expect(describeProblem(failure(429)).general).toBe('Too many attempts. Try again later.');
  });

  it('marks a 400 as a spent link', () => {
    const p = describeProblem(
      failure(400, { detail: 'This link has expired or has already been used.' }),
    );
    expect(p.linkFailed).toBe(true);
    expect(p.general).toContain('expired');
  });

  it('has a message for an unreachable server and a busy one', () => {
    expect(describeProblem(failure(0)).general).toContain('Cannot reach the server');
    expect(describeProblem(failure(503)).general).toContain('busy');
  });

  it('never says more than a fixed message for anything else', () => {
    expect(describeProblem(failure(500, { detail: 'stack trace here' })).general).toBe(
      'Something went wrong. Reload the page and try again.',
    );
    expect(describeProblem(new Error('boom')).general).toContain('Something went wrong');
  });
});
