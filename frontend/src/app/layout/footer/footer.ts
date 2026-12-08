import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

/** The strip under the pages that have no artboard. */
@Component({
  selector: 'mx-footer',
  imports: [RouterLink],
  templateUrl: './footer.html',
  styleUrl: './footer.scss',
})
export class Footer {
  /** "About this data" is about the Pro database, so only its pages show it. */
  readonly aboutData = input(false);
}
