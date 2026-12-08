import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Meta } from '@angular/platform-browser';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { distinctUntilChanged, filter, map, skip } from 'rxjs';
import { CanvasFooter } from './layout/canvas-footer/canvas-footer';
import { Footer } from './layout/footer/footer';
import { Nav } from './layout/nav/nav';
import { PageLayout } from './layout/page-layout';

@Component({
  selector: 'mx-root',
  imports: [CanvasFooter, Footer, Nav, RouterOutlet],
  styleUrl: './app.scss',
  templateUrl: './app.html',
})
export class App {
  private readonly main = viewChild.required<ElementRef<HTMLElement>>('main');

  /** What the current route says about its frame. null until the first page opens. */
  protected readonly layout = signal<PageLayout | null>(null);
  protected readonly canvas = computed(() => this.layout()?.canvas === true);
  /** One of the older Pro database pages, which nothing else on the site links to. */
  protected readonly proPage = signal(false);

  constructor() {
    const router = inject(Router);
    const meta = inject(Meta);
    router.events
      .pipe(
        filter((e) => e instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe((e) => {
        let route = router.routerState.snapshot.root;
        while (route.firstChild) route = route.firstChild;
        const layout: PageLayout = route.data['layout'] ?? { canvas: false };
        this.layout.set(layout);
        this.proPage.set(/^\/(pro|about-data)(?=[/?#]|$)/.test(e.urlAfterRedirects));

        // Search engines must not list people (the API says so too, in a header),
        // nor the "not found" and "session ended" screens.
        const hidden =
          layout.noindex ||
          route.queryParamMap.has('expired') ||
          /^\/open-talent(?=[/?#]|$)/.test(e.urlAfterRedirects);
        if (hidden) {
          meta.updateTag({ name: 'robots', content: 'noindex' });
        } else {
          meta.removeTag('name="robots"');
        }
      });

    // After changing page, move keyboard and screen reader users to the new
    // content. Only the path counts: a search that rewrites ?name=... must not
    // pull focus out of the search box. skip(1): not on the first load.
    router.events
      .pipe(
        filter((e) => e instanceof NavigationEnd),
        map((e) => e.urlAfterRedirects.split(/[?#]/)[0]),
        distinctUntilChanged(),
        skip(1),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.main().nativeElement.focus({ preventScroll: true }));
  }

  // A plain "#main" link would reload the home page, because of <base href="/">.
  protected skipToContent(event: Event): void {
    event.preventDefault();
    this.main().nativeElement.focus();
  }
}
