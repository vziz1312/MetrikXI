import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

/**
 * features/Offside: every address that leads nowhere, and a profile the API
 * will not show (missing, private or unpublished all look the same).
 */
@Component({
  selector: 'mx-not-found',
  imports: [RouterLink],
  templateUrl: './not-found.html',
  styleUrl: './not-found.scss',
})
export class NotFound {
  /** "Search talents". Hidden on the real site until searching works (step 11). */
  readonly search = input<boolean>();
}
