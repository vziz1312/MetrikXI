import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

/**
 * The public page behind a visitor's "Talents" link. No artboard draws it, so every
 * difference is in design/APPROVED-DIFFERENCES.md ("Talents explainer"). It is text
 * only: it never calls the profiles API and shows no profile, real or invented.
 * Anyone signed in is sent away by `talentsGuard` before it opens.
 */
@Component({
  selector: 'mx-talents',
  imports: [RouterLink],
  templateUrl: './talents.html',
  styleUrl: './talents.scss',
})
export class Talents {}
