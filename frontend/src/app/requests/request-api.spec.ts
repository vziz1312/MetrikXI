import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { RequestApi } from './request-api';

function setup() {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  return { api: TestBed.inject(RequestApi), http: TestBed.inject(HttpTestingController) };
}

const ID = '11111111-1111-1111-1111-111111111111';
const MINE = `/api/talents/me/requests/${ID}`;
const contacts = [{ kind: 'phone' as const, value: '+216 00 000 000' }];

describe('RequestApi', () => {
  it.each([
    ['send', 'POST', `/api/talents/${ID}/requests`, { reason: 'trial', note: 'Hello' }],
    ['accept', 'POST', `${MINE}/accept`, {}],
    ['decline', 'POST', `${MINE}/decline`, {}],
    ['share', 'PUT', `${MINE}/contact`, { items: contacts }],
    ['stopSharing', 'DELETE', `${MINE}/contact`, null],
    ['report', 'POST', `${MINE}/report`, { note: 'Asked for money' }],
  ] as const)('%s calls %s %s', (call, method, url, body) => {
    const { api, http } = setup();
    const calls = {
      send: () => api.send(ID, 'trial', 'Hello'),
      accept: () => api.accept(ID),
      decline: () => api.decline(ID),
      share: () => api.share(ID, contacts),
      stopSharing: () => api.stopSharing(ID),
      report: () => api.report(ID, 'Asked for money'),
    };
    calls[call]().subscribe();

    const request = http.expectOne(url).request;
    expect(request.method).toBe(method);
    expect(request.body).toEqual(body);
  });

  it('reads the inbox, the sent list and one sent request', async () => {
    const { api, http } = setup();
    const inbox = firstValueFrom(api.inbox());
    const sent = firstValueFrom(api.sent());
    api.sentOne(ID).subscribe();

    const empty = { items: [], counts: { pending: 0, accepted: 0, declined: 0 } };
    http.expectOne('/api/talents/me/requests').flush(empty);
    http.expectOne('/api/scout/requests').flush({ items: [] });
    http.expectOne(`/api/scout/requests/${ID}`);
    http.verify();
    expect(await inbox).toEqual(empty);
    expect(await sent).toEqual([]);
  });

  it('cannot be led to another address by a strange ID', () => {
    const { api, http } = setup();
    api.accept('a/../b?c').subscribe();

    http.expectOne('/api/talents/me/requests/a%2F..%2Fb%3Fc/accept');
    http.verify();
  });
});
