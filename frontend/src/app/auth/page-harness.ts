// Helpers for the tests of the account pages. Only specs import this file.
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { appConfig } from '../app.config';
import { Account } from './auth-session';

export const settle = () => new Promise<void>((done) => setTimeout(done));

// A lazy page takes a few turns of the event loop to arrive.
const settleMore = async () => {
  for (let turn = 0; turn < 4; turn++) await settle();
};

export const ANA: Account = { display_name: 'Ana Invented', role: 'player', email_verified: false, scout_verified: false };

/** The real app (routes, guards, interceptor) with a fake API behind it. */
export async function openPage(url: string, me: Account | null = null) {
  TestBed.configureTestingModule({
    providers: [...appConfig.providers, provideHttpClientTesting()],
  });
  const harness = await RouterTestingHarness.create();
  const http = TestBed.inject(HttpTestingController);
  const router = TestBed.inject(Router);

  const answerMe = async () => {
    await settle();
    for (const request of http.match('/api/auth/me')) {
      if (me) request.flush(me);
      else request.flush({ detail: 'Not signed in.' }, { status: 401, statusText: 'Unauthorized' });
    }
  };

  const opening = harness.navigateByUrl(url); // a guard may be asking /auth/me
  await answerMe();
  await opening;
  await answerMe();
  await settle();
  harness.detectChanges();

  // The page on screen now: it changes when the app navigates.
  const current = () => harness.routeNativeElement as HTMLElement;
  const refresh = async () => {
    await settleMore();
    harness.detectChanges();
  };

  return {
    harness,
    http,
    router,
    get page() {
      return current();
    },
    refresh,
    answerMe,
    q: <T extends HTMLElement>(selector: string) => current().querySelector<T>(selector),
    /** Types into a field the way a person does. */
    fill: async (selector: string, value: string) => {
      const input = current().querySelector<HTMLInputElement>(selector)!;
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await refresh();
    },
    /** Presses the submit button. Returns the event, to check it was not left to the browser. */
    submit: async () => {
      const form = current().querySelector('form')!;
      const event = new Event('submit', { cancelable: true, bubbles: true });
      form.dispatchEvent(event);
      await refresh();
      return event;
    },
    /** Answers the next request to this address. */
    reply: async (
      url: string,
      body: object | string | null,
      status = 200,
      headers: Record<string, string> = {},
    ) => {
      await settle();
      const request = http.expectOne(url);
      request.flush(body, { status, statusText: status === 200 ? 'OK' : 'Error', headers });
      await refresh();
      return request.request;
    },
    /** Waits for the app to reach this address: a lazy page takes a moment to load. */
    until: async (url: string) => {
      for (let turn = 0; turn < 100 && router.url !== url; turn++) {
        await new Promise((done) => setTimeout(done, 20));
      }
      await refresh();
    },
    expectNoRequest: async (url: string) => {
      await settle();
      http.expectNone(url);
    },
  };
}
