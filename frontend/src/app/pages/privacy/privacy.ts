import { Component } from '@angular/core';
import { NOTICE } from './privacy-notice';

/**
 * The privacy notice. The page shows the text of docs/legal/privacy-<version>.md and
 * nothing else: no sentence is written here. Layout as the Rules page.
 */
@Component({
  selector: 'mx-privacy',
  templateUrl: './privacy.html',
  styleUrl: './privacy.scss',
})
export class Privacy {
  protected readonly notice = NOTICE;
  // "Privacy notice" is set as "Privacy" and a coral "notice.", like the other headlines.
  private readonly words = NOTICE.title.split(' ');
  protected readonly titleStart = this.words.slice(0, -1).join(' ');
  protected readonly titleEnd = this.words.at(-1) + '.';
}
