import { HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { NO_PROFILE, NO_REASON, NO_REQUEST, requestFailure, waitSentence } from './request-problem';

const failed = (status: number, detail: unknown = null, headers?: HttpHeaders) =>
  new HttpErrorResponse({ status, error: { detail }, headers });

const item = (code: string, msg: string, ...loc: (string | number)[]) => ({ loc, code, msg });
const nothing = { gate: null, general: '', fields: {}, items: {}, reload: false, open: false };

describe('requestFailure', () => {
  it.each([
    ['email_not_verified', 'confirm-email'],
    ['scout_not_verified', 'verify'],
  ])('shows the card for 403 %s', (code, gate) => {
    const error = failed(403, [item(code, 'x', 'account')]);
    expect(requestFailure(error, 'send')).toEqual({ ...nothing, gate });
    expect(requestFailure(error, 'sent')).toEqual({ ...nothing, gate });
  });

  it('says something general for a 403 without a reason', () => {
    const answer = requestFailure(failed(403, 'Origin not allowed.'), 'send');
    expect(answer.general).toBe('Something went wrong. Try again.');
  });

  it('tells a missing profile from a missing request', () => {
    expect(requestFailure(failed(404), 'send')).toEqual({ ...nothing, general: NO_PROFILE });
    for (const action of ['answer', 'share', 'stop', 'report', 'sent'] as const) {
      expect(requestFailure(failed(404), action)).toEqual({
        ...nothing,
        general: NO_REQUEST,
        reload: true,
      });
    }
  });

  it.each([
    ['request_open', false, true],
    ['request_not_possible', false, false],
    ['not_pending', true, false],
    ['not_accepted', false, false],
  ])('shows the API’s sentence for 409 %s', (code, reload, open) => {
    const error = failed(409, [item(code, 'The API says.', 'request')]);
    expect(requestFailure(error, 'answer')).toEqual({
      ...nothing,
      general: 'The API says.',
      reload,
      open,
    });
  });

  it('puts a message with contact details under the box', () => {
    const msg = 'Do not put contact details in your message.';
    const error = failed(422, [item('contact_details', msg, 'body', 'note')]);
    expect(requestFailure(error, 'send')).toEqual({ ...nothing, fields: { note: msg } });
  });

  it('asks for a reason in our own words', () => {
    const error = failed(422, [item('invalid_value', 'Input should be…', 'body', 'reason')]);
    expect(requestFailure(error, 'send')).toEqual({ ...nothing, fields: { reason: NO_REASON } });
  });

  it('places each contact’s problem by its position', () => {
    const error = failed(422, [
      item('invalid_email', 'Enter a valid email address.', 'body', 'items', 0, 'value'),
      item('invalid_link', 'Enter a full link.', 'body', 'items', 2, 'value'),
    ]);
    expect(requestFailure(error, 'share').items).toEqual({
      0: 'Enter a valid email address.',
      2: 'Enter a full link.',
    });
  });

  it('never shows a sentence written for programmers', () => {
    const error = failed(422, [item('invalid_value', 'String should…', 'body', 'note')]);
    expect(requestFailure(error, 'send')).toEqual({
      ...nothing,
      general: 'Something went wrong. Try again.',
    });
  });

  it('says how long to wait after a 429', () => {
    const headers = new HttpHeaders({ 'Retry-After': '7200' });
    expect(requestFailure(failed(429, null, headers), 'send').general).toBe(
      'Too many attempts. Try again in about 2 hours.',
    );
  });

  it('leaves an ended session to the interceptor', () => {
    expect(requestFailure(failed(401), 'answer')).toEqual(nothing);
  });

  it('keeps the general sentences for a server that is down', () => {
    expect(requestFailure(failed(0), 'send').general).toBe(
      "Can't connect. Check your connection and try again.",
    );
    expect(requestFailure(failed(503), 'send').general).toBe("We're busy. Try again in a moment.");
  });
});

describe('waitSentence', () => {
  it.each([
    [1, '1 minute'],
    [90, '2 minutes'],
    [3540, '59 minutes'],
    [3600, '1 hour'],
    [86399, '24 hours'],
  ])('words %i seconds', (seconds, wait) => {
    expect(waitSentence(seconds)).toBe(`Too many attempts. Try again in about ${wait}.`);
  });

  it('does not guess when the API gives no time', () => {
    expect(waitSentence(null)).toBe('Too many attempts. Try again later.');
  });
});
