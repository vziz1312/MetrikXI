import { Component, input } from '@angular/core';

/**
 * The frame every account page shares: a navy panel with the headline (and the
 * plain line under it) and a coral shirt, and the page's own content beside it (below it on a phone).
 */
@Component({
  selector: 'mx-account-shell',
  styleUrl: './account-shell.scss',
  template: `
    <div class="shell">
      <aside class="art">
        <div class="head">
          <h1>
            {{ headA() }}
            <span class="art__accent">{{ headB() }}</span>
          </h1>
          <p class="art__line">{{ line() }}</p>
        </div>
        <svg class="shirt" aria-hidden="true" viewBox="0 0 400 420" focusable="false">
          <path
            d="M115 20 L160 20 Q200 52 240 20 L285 20 L390 95 L345 175 L305 152 L305 405 L95 405 L95 152 L55 175 L10 95 Z"
          />
          <text x="200" y="130" text-anchor="middle" class="shirt__top">{{ shirtTop() }}</text>
          <text x="200" y="330" text-anchor="middle" class="shirt__mark">XI</text>
        </svg>
      </aside>
      <section class="panel">
        <ng-content />
      </section>
    </div>
  `,
})
export class AccountShell {
  readonly headA = input.required<string>();
  readonly headB = input.required<string>();
  /** The plain sentence under the themed headline: what this page is for. */
  readonly line = input.required<string>();
  readonly shirtTop = input('WELCOME');
}
