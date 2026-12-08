import { Component, ElementRef, computed, inject, input, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, NavigationSkipped, Router, RouterLink } from '@angular/router';
import { filter, map } from 'rxjs';
import { AuthSession } from '../../auth/auth-session';
import { safeReturnUrl } from '../../auth/return-url';
import { isProfilePath } from '../../talent/public-address';
import { Chip, HeaderLink, HeaderView, headerFor } from './header-view';

const ROLE_LABELS: Record<string, string> = { player: 'Player', scout: 'Scout', admin: 'Admin' };

/** The header, as drawn in the artboards. It is on every page. */
@Component({
  selector: 'mx-nav',
  imports: [RouterLink],
  templateUrl: './nav.html',
  styleUrl: './nav.scss',
  host: {
    class: 'mx-canvas',
    '(keydown.escape)': 'closeAndRefocus()',
    '(document:click)': 'closeAccountOnOutsideClick($event)',
  },
})
export class Nav {
  protected readonly session = inject(AuthSession);
  private readonly router = inject(Router);

  /** The design build passes an artboard's own header here. */
  readonly fixed = input<HeaderView>();

  protected readonly accountOpen = signal(false);
  private readonly accountButton = viewChild<ElementRef<HTMLButtonElement>>('accountButton');
  private readonly account = viewChild<ElementRef<HTMLElement>>('account');

  protected readonly view = computed(
    () => this.fixed() ?? headerFor(this.session.ready(), this.session.user()),
  );
  protected readonly chip = computed<Chip | null>(() => {
    const account = this.view().account;
    return account === 'guest' ? null : account;
  });
  protected readonly role = computed(() => this.session.user()?.role ?? '');
  protected readonly roleLabel = computed(() => ROLE_LABELS[this.role()] ?? '');

  /** The address without ?query or #part, which never change what is highlighted. */
  private readonly path = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects.split(/[?#]/)[0]),
    ),
    { initialValue: this.router.url.split(/[?#]/)[0] },
  );

  /** "page" for the link's own page, "true" for another page it stands for. */
  protected currentOn(link: HeaderLink): 'page' | 'true' | null {
    if (link.path === this.path()) return 'page';
    return link.also?.includes(this.path()) || link.within?.(this.path()) ? 'true' : null;
  }

  /**
   * "Log in" on a profile comes back to it: a scout may have been sent the address
   * of a profile whose public link is off. Only ever a path of this site.
   */
  protected readonly loginQuery = computed(() =>
    isProfilePath(this.path()) ? { returnUrl: safeReturnUrl(this.path()) } : null,
  );

  constructor() {
    // Ask who is signed in as soon as the page opens, so the account area is
    // ready by the time anyone reaches for it.
    void this.session.ensureLoaded();

    // Close the account menu after any link, including a link to the current page.
    this.router.events
      .pipe(
        filter((e) => e instanceof NavigationEnd || e instanceof NavigationSkipped),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.accountOpen.set(false));
  }

  protected toggleAccount(): void {
    this.accountOpen.update((open) => !open);
  }

  protected closeAndRefocus(): void {
    if (!this.accountOpen()) return;
    this.accountOpen.set(false);
    this.accountButton()?.nativeElement.focus();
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
