import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CLUB_MATCHES_CUTOFF, LISTED_SEASON, SIMILAR_MIN_APPEARANCES } from '../../pro/pro-api';

/**
 * Where the methodology lives. The pages keep one short warning each and link
 * here. The numbers come from the same constants the pages use, so a changed
 * cut-off date or season cannot leave this page behind.
 */
@Component({
  selector: 'mx-about-data',
  imports: [RouterLink],
  templateUrl: './about-data.html',
  styleUrl: './about-data.scss',
})
export class AboutData {
  protected readonly cutoff = CLUB_MATCHES_CUTOFF;
  protected readonly season = LISTED_SEASON;
  protected readonly minAppearances = SIMILAR_MIN_APPEARANCES;
  // Face-off's own limit (FEW_APPEARANCES in comparison.ts), which happens to be the same.
  protected readonly fewAppearances = 100;
}
