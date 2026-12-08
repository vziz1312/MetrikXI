import { NgTemplateOutlet } from '@angular/common';
import { Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Card, DiscoverModel } from './discover-model';
import { FilterName, LONGEST_CITY, LONGEST_SEARCH } from './filters';

/**
 * core/Discover. It only draws and says what was chosen; the page decides what
 * that means. When there are no cards to show, what is put inside it is shown
 * in their place, so the filters stay.
 */
@Component({
  selector: 'mx-discover-view',
  imports: [NgTemplateOutlet, RouterLink],
  styleUrl: './discover-view.scss',
  templateUrl: './discover-view.html',
})
export class DiscoverView {
  readonly model = input.required<DiscoverModel>();
  readonly cards = input<Card[] | null>(null);
  readonly pager = input<{ page: number; next: boolean } | null>(null);
  /** Design build only: the age boxes at their drawn size, which spills out of the column. */
  readonly drawn = input(false);

  /** One filter, and its new value. An empty value takes it off. */
  readonly choose = output<[FilterName, string]>();
  readonly turn = output<number>();

  protected readonly longestSearch = LONGEST_SEARCH;
  protected readonly longestCity = LONGEST_CITY;

  protected set(name: FilterName, event: Event): void {
    this.choose.emit([name, (event.target as HTMLInputElement | HTMLSelectElement).value]);
  }

  protected search(event: Event, box: HTMLInputElement): void {
    event.preventDefault();
    this.choose.emit(['q', box.value]);
  }

  /** Pressing the chosen chip again takes it off. */
  protected toggle(name: FilterName, value: string, on: boolean): void {
    this.choose.emit([name, on ? '' : value]);
  }
}
