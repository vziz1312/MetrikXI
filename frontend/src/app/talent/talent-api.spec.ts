import { HttpErrorResponse, HttpHeaders, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { TalentApi } from './talent-api';
import { talentProblem } from './talent-problem';

function setup() {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting()],
  });
  return { api: TestBed.inject(TalentApi), http: TestBed.inject(HttpTestingController) };
}

describe('TalentApi', () => {
  it('sends only the filters that are set, including false and numbers', async () => {
    const { api, http } = setup();
    const answer = firstValueFrom(
      api.list({ position: 'LW', has_clip: false, age_min: 18, city: '', q: undefined, page: 2 }),
    );

    const request = http.expectOne((r) => r.url === '/api/talents');
    expect(request.request.params.toString()).toBe('position=LW&has_clip=false&age_min=18&page=2');
    request.flush({ items: [], has_next: false });
    expect(await answer).toEqual({ items: [], has_next: false });
  });

  it('cannot be led to another address by a strange ID', () => {
    const { api, http } = setup();
    api.profile('me/../x?y#z').subscribe();

    http.expectOne('/api/talents/me%2F..%2Fx%3Fy%23z').flush({});
    http.verify();
  });

  it.each([
    ['mine', 'GET', '/api/talents/me', null],
    ['publish', 'POST', '/api/talents/me/publish', {}],
    ['unpublish', 'POST', '/api/talents/me/unpublish', {}],
  ] as const)('%s calls %s %s and unwraps the profile', async (call, method, url, body) => {
    const { api, http } = setup();
    const answer = firstValueFrom(api[call]());

    const request = http.expectOne(url);
    expect(request.request.method).toBe(method);
    expect(request.request.body).toEqual(body);
    request.flush({ profile: null });
    expect(await answer).toBeNull();
  });

  it('saves a profile with PATCH, and the signal and clips with PUT', async () => {
    const { api, http } = setup();
    const signal = { play_areas: ['city' as const], available_from: null, open_to_trials: true };
    api.save({ city: 'Sfax' }).subscribe();
    api.saveSignal(signal).subscribe();
    const clips = firstValueFrom(api.saveClips(['https://youtu.be/x']));

    const save = http.expectOne('/api/talents/me/profile').request;
    expect([save.method, save.body]).toEqual(['PATCH', { city: 'Sfax' }]);
    const put = http.expectOne('/api/talents/me/signal').request;
    expect([put.method, put.body]).toEqual(['PUT', signal]);
    const links = http.expectOne('/api/talents/me/clips');
    expect(links.request.body).toEqual({ urls: ['https://youtu.be/x'] });
    links.flush({ clips: [{ url: 'https://youtu.be/x', platform: 'youtube' }] });
    expect(await clips).toEqual([{ url: 'https://youtu.be/x', platform: 'youtube' }]);
  });
});

describe('talentProblem', () => {
  const failed = (status: number, error: unknown = null, headers?: HttpHeaders) =>
    talentProblem(new HttpErrorResponse({ status, error, headers }));

  it.each([
    [401, 'signed-out'],
    [403, 'forbidden'],
    [404, 'not-found'],
    [503, 'unavailable'],
    [0, 'unavailable'],
  ])('reads %i as %s', (status, kind) => {
    expect(failed(status)).toEqual({ kind });
  });

  it('reads how long to wait from a 429', () => {
    const wait = new HttpHeaders({ 'Retry-After': '42' });
    expect(failed(429, null, wait)).toEqual({ kind: 'limited', retryAfterSeconds: 42 });
    expect(failed(429)).toEqual({ kind: 'limited', retryAfterSeconds: null });
  });

  it('names the field of each problem, also for one link in a list', () => {
    const detail = [
      { loc: ['body', 'urls', 1], code: 'host', msg: 'Use a link from YouTube.' },
      { loc: ['body', 'profile'], code: 'missing_fields', msg: 'Fill in.', fields: ['city'] },
    ];
    expect(failed(422, { detail })).toEqual({
      kind: 'invalid',
      items: [
        { field: 'urls', code: 'host', message: 'Use a link from YouTube.', index: 1 },
        { field: 'profile', code: 'missing_fields', message: 'Fill in.', fields: ['city'] },
      ],
    });
  });

  it('does not trip over an answer in another shape', () => {
    expect(failed(422, 'oops')).toEqual({ kind: 'invalid', items: [] });
    expect(talentProblem(new Error('x'))).toEqual({ kind: 'unavailable' });
  });
});
