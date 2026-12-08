import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FooterLink } from '../page-layout';

/**
 * The footer drawn on Home, How it works and Rules. Give it only the links whose
 * pages exist (design/APPROVED-DIFFERENCES.md): no Contact page yet, and no
 * Instagram link until the owner gives the real address.
 */
@Component({
  selector: 'mx-canvas-footer',
  imports: [RouterLink],
  styleUrl: './canvas-footer.scss',
  host: { class: 'mx-canvas' },
  template: `
    <footer class="foot">
      <div class="foot__brand">Metrik<span class="foot__xi">XI</span></div>
      <div class="foot__links">
        @for (link of links(); track link.label) {
          @if (link.path) {
            <a [routerLink]="link.path">{{ link.label }}</a>
          } @else {
            <a href="#">{{ link.label }}</a>
          }
        }
      </div>
      <div class="foot__line">Scout talent. Or get scouted.</div>
    </footer>
  `,
})
export class CanvasFooter {
  readonly links = input<FooterLink[]>([]);
}
