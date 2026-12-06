import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  NavigationEnd,
  NavigationSkipped,
  Router,
  RouterLink,
  RouterLinkActive,
} from '@angular/router';
import { filter } from 'rxjs';
import { AuthSession } from '../../auth/auth-session';

interface NavLink {
  label: string;
  path: string;
  exact: boolean;
}

const ROLE_LABELS: Record<string, string> = { player: 'Player', scout: 'Scout', admin: 'Admin' };

@Component({
  selector: 'mx-nav',
  imports: [RouterLink, RouterLinkActive],
  templateUrl: './nav.html',
  styleUrl: './nav.scss',
  host: {
    '(keydown.escape)': 'closeAndRefocus()',
    '(document:click)': 'closeAccountOnOutsideClick($event)',
  },
})
export class Nav {
  protected readonly session = inject(AuthSession);
  private readonly router = inject(Router);

  // Only matters on small screens, where the links hide behind a Menu button.
  protected readonly open = signal(false);
  protected readonly accountOpen = signal(false);
  private readonly toggle = viewChild.required<ElementRef<HTMLButtonElement>>('toggle');
  private readonly accountButton = viewChild<ElementRef<HTMLButtonElement>>('accountButton');
  private readonly account = viewChild<ElementRef<HTMLElement>>('account');

  protected readonly role = computed(() => this.session.user()?.role ?? '');
  protected readonly roleLabel = computed(() => ROLE_LABELS[this.role()] ?? '');

  // Open talent comes first, then Pro database. The Open talent group depends on
  // who is looking: Join as player for visitors, My profile for players, nothing
  // for scouts. While /auth/me has not answered, the slot is held but empty.
  protected readonly groups = computed(() => {
    const role = this.role();
    const talent: NavLink[] = [{ label: 'Talents', path: '/open-talent', exact: true }];
    // Not before we know who this is: the template holds the slot until then.
    if (this.session.ready() && role !== 'scout') {
      const label = role === 'player' ? 'My profile' : 'Join as player';
      talent.push({ label, path: '/open-talent/profile', exact: false });
    }
    return [
      { id: 'talent', label: 'Open talent', links: talent },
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
    ];
  });

  constructor() {
    // Ask who is signed in as soon as the page opens, so the account area is
    // ready by the time anyone reaches for it.
    void this.session.ensureLoaded();

    // Close the menus after any link, including a link to the current page.
    this.router.events
      .pipe(
        filter((e) => e instanceof NavigationEnd || e instanceof NavigationSkipped),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        this.open.set(false);
        this.accountOpen.set(false);
      });
  }

  protected toggleMenu(): void {
    this.open.update((open) => !open);
  }

  protected toggleAccount(): void {
    this.accountOpen.update((open) => !open);
  }

  protected closeAndRefocus(): void {
    // The innermost menu first: Escape closes the account menu, then the Menu.
    if (this.accountOpen()) {
      this.accountOpen.set(false);
      this.accountButton()?.nativeElement.focus();
    } else if (this.open()) {
      this.open.set(false);
      this.toggle().nativeElement.focus();
    }
  }

  protected closeAccountOnOutsideClick(event: Event): void {
    const inside = this.account()?.nativeElement.contains(event.target as Node);
    if (this.accountOpen() && !inside) this.accountOpen.set(false);
  }

  /** Tabbing out of the account menu closes it. */
  protected closeAccountOnFocusLeave(event: FocusEvent): void {
    const next = event.relatedTarget as Node | null;
    if (next && !this.account()?.nativeElement.contains(next)) this.accountOpen.set(false);
  }

  protected async logOut(): Promise<void> {
    this.accountOpen.set(false);
    try {
      await this.session.logOut();
    } catch {
      // The session is forgotten here whatever the server said. If the request did
      // not arrive, the cookie lives until it expires; there is nothing more to do.
    }
    await this.router.navigateByUrl('/', { replaceUrl: true });
    // The button that was pressed is gone: put keyboard and screen reader users somewhere sensible.
    document.getElementById('main')?.focus({ preventScroll: true });
  }
}
