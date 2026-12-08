// core/Discover with the artboard's own words, for the design build only. Every
// person and number here is invented, as in the artboard. The scores, the extra
// filters and sorts and "Save as radar" are not on the real site.
import { Component } from '@angular/core';
import { Card, Choice, DiscoverModel } from '../../talent/discover/discover-model';
import { DiscoverView } from '../../talent/discover/discover-view';

const chips = (on: string[], ...labels: string[]): Choice[] =>
  labels.map((label) => ({ value: label, label, on: on.includes(label) }));

const card = (
  initials: string,
  name: string,
  line: string,
  fit: string,
  ...tags: string[]
): Card => ({
  link: null,
  initials,
  name,
  line,
  clip: true,
  clipLabel: `${name} clip`,
  tags,
  fit,
});

@Component({
  selector: 'mx-canvas-discover',
  imports: [DiscoverView],
  // The artboard's frame is at least this tall (less the header and main's padding).
  styles: ':host { display: flex; flex-direction: column; gap: 28px; min-height: 1271px; }',
  template: '<mx-discover-view [model]="model" [cards]="cards" [drawn]="true" />',
})
export class CanvasDiscover {
  protected readonly model: DiscoverModel = {
    eyebrow: 'Discover',
    searchLabel: 'Search',
    q: 'Fast left winger',
    positions: chips(['LW', 'RW'], 'LW', 'RW', 'ST', 'CM', 'CB', 'LB', 'GK'),
    feet: chips(['Left'], 'Left', 'Right', 'Both'),
    ageMin: '16',
    ageMax: '19',
    ageError: '',
    placeLabel: 'City or region',
    city: 'Sfax + 80 km',
    countries: null,
    region: null,
    mustHave: chips(['Video'], 'Video', 'Coach endorsed', 'Form logged'),
    signals: chips(['Open to trials'], 'Open to trials', 'Abroad'),
    radar: true,
    title: '37 talents fit',
    sorts: chips(['Best fit'], 'Best fit', 'Newest', 'Most viewed'),
  };

  protected readonly cards: Card[] = [
    {
      ...card('AT', 'Amine Trabelsi', 'LW · left · 19 · Sfax', '96%', 'Trials', 'Coach'),
      top: true,
    },
    card('KD', 'Karim D.', 'LW · left · 19 · Gabès', '91%', 'Trials'),
    card('ZH', 'Ziad H.', 'LW · left · 17 · Tunis', '88%', 'Coach'),
    card('RS', 'Rami S.', 'RW · both · 16 · Kairouan', '85%', 'Trials'),
    card('NA', 'Nour A.', 'LWB · left · 18 · Bizerte', '81%', 'Coach'),
    card('WS', 'Wael S.', 'RW · left · 18 · Mahdia', '78%', 'Trials'),
  ];
}
