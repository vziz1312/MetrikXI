import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Observable } from 'rxjs';
import { ShadowApi } from './shadow-api';

const XI = '/api/scout/shadow-xi';
const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';

function setUp() {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  return { api: TestBed.inject(ShadowApi), http: TestBed.inject(HttpTestingController) };
}

describe('ShadowApi', () => {
  it('reads the squad and the suggestions for a slot', () => {
    const { api, http } = setUp();

    api.squad().subscribe();
    api.suggestions('LCB').subscribe();

    expect(http.expectOne(XI).request.method).toBe('GET');
    expect(http.expectOne(`${XI}/suggestions?slot=LCB`).request.method).toBe('GET');
    http.verify();
  });

  const changes: [string, (api: ShadowApi) => Observable<unknown>, string, string, unknown][] = [
    ['saves', (api) => api.save(ID), 'PUT', `${XI}/players/${ID}`, {}],
    ['removes', (api) => api.remove(ID), 'DELETE', `${XI}/players/${ID}`, null],
    ['places', (api) => api.place('LB', ID), 'PUT', `${XI}/slots/LB`, { public_id: ID }],
    ['empties a slot', (api) => api.empty('LB'), 'DELETE', `${XI}/slots/LB`, null],
    [
      'sets the formation',
      (api) => api.setFormation('3-5-2'),
      'PUT',
      `${XI}/formation`,
      { formation: '3-5-2' },
    ],
  ];

  for (const [what, call, method, url, body] of changes) {
    it(`${what}, and takes an answer with no body`, () => {
      const { api, http } = setUp();
      let done = false;

      call(api).subscribe({ complete: () => (done = true) });
      const request = http.expectOne(url);
      request.flush(null, { status: 204, statusText: 'No Content' });

      expect(request.request.method).toBe(method);
      expect(request.request.body).toEqual(body);
      expect(done).toBe(true);
    });
  }

  it('keeps an ID from reaching another address', () => {
    const { api, http } = setUp();

    api.remove('../formation').subscribe();

    http.expectOne(`${XI}/players/..%2Fformation`);
  });
});
