import { Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  NavigationEnd,
  NavigationSkipped,
  Router,
  RouterLink,
  RouterLinkActive,
} from '@angular/router';
import { filter } from 'rxjs';

@Component({
  selector: 'mx-nav',
  imports: [RouterLink, RouterLinkActive],
  templateUrl: './nav.html',
  styleUrl: './nav.scss',
  host: { '(keydown.escape)': 'closeAndRefocus()' },
})
export class Nav {
  // Only matters on small screens, where the links hide behind a Menu button.
  protected readonly open = signal(false);
  private readonly toggle = viewChild.required<ElementRef<HTMLButtonElement>>('toggle');

  protected readonly groups = [
    {
      id: 'pro',
      label: 'Pro database',
      links: [
        { label: 'Scout', path: '/pro/players', exact: false },
        { label: 'Face-off', path: '/pro/compare', exact: false },
        { label: 'Shadow XI', path: '/pro/shortlists', exact: false },
        { label: 'Reports', path: '/pro/reports', exact: false },
      ],
    },
    {
      id: 'talent',
      label: 'Open talent',
      links: [
        // exact: otherwise "Talents" also lights up on /open-talent/profile.
        { label: 'Talents', path: '/open-talent', exact: true },
        { label: 'Join as player', path: '/open-talent/profile', exact: false },
      ],
    },
  ];

  constructor() {
    // Close the menu after any link, including a link to the current page.
    inject(Router)
      .events.pipe(
        filter((e) => e instanceof NavigationEnd || e instanceof NavigationSkipped),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.open.set(false));
  }

  protected toggleMenu(): void {
    this.open.update((open) => !open);
  }

  protected closeAndRefocus(): void {
    if (this.open()) {
      this.open.set(false);
      this.toggle().nativeElement.focus();
    }
  }
}
