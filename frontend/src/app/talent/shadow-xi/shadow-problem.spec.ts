import { HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { problemSentence } from './shadow-problem';

const failed = (status: number, detail: unknown = 'x', retryAfter?: number) =>
  new HttpErrorResponse({
    status,
    error: { detail },
    headers: new HttpHeaders(retryAfter ? { 'Retry-After': `${retryAfter}` } : {}),
  });
const item = (code: string, msg = 'x') => [{ loc: ['slot'], code, msg }];

describe('what the Shadow XI says when something fails', () => {
  it.each([
    [30, 'Too many attempts. Try again in about 1 minute.'],
    [90, 'Too many attempts. Try again in about 2 minutes.'],
    [3600, 'Too many attempts. Try again in about 1 hour.'],
    [7000, 'Too many attempts. Try again in about 2 hours.'],
    [undefined, 'Too many attempts. Try again later.'],
  ])('writes a 429 with Retry-After %s', (seconds, sentence) => {
    expect(problemSentence(failed(429, 'x', seconds))).toBe(sentence);
  });

  it.each([
    ['a 404', failed(404), 'This profile is no longer available.'],
    [
      'a full list',
      failed(409, item('shadow_xi_full')),
      'Your Shadow XI is full. Remove a player to save another.',
    ],
    ['an unknown slot', failed(422, item('unknown_slot', 'Choose one.')), 'Choose one.'],
    ['another 422', failed(422, item('extra_forbidden')), 'Something went wrong. Try again.'],
    ['another 409', failed(409, item('other')), 'Something went wrong. Try again.'],
    ['a 500', failed(500), 'Something went wrong. Try again.'],
    ['no network', failed(0), 'Something went wrong. Try again.'],
  ])('writes %s', (_what, error, sentence) => {
    expect(problemSentence(error)).toBe(sentence);
  });
});
