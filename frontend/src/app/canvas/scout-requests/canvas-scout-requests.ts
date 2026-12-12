// The "Your requests" card of core/ScoutHome with the artboard's own rows, for the
// design build only. Every player here is invented, as in the artboard.
import { Component } from '@angular/core';
import { SentView } from '../../requests/sent/sent-view';
import { SentItem } from '../../requests/request-types';

const row = (
  request_id: string,
  talent_name: string,
  reason: SentItem['reason'],
  status: SentItem['status'],
  day: number,
): SentItem => ({
  request_id,
  talent_name,
  reason,
  status,
  note: '',
  // Noon, so that the day is the same in every time zone.
  created_at: `2027-03-${String(day).padStart(2, '0')}T12:00:00Z`,
  has_contact: false,
});

@Component({
  selector: 'mx-canvas-scout-requests',
  imports: [SentView],
  template: `<mx-sent-view [items]="items" [drawn]="true" />`,
  styles: ':host { display: contents; }',
})
export class CanvasScoutRequests {
  protected readonly items: SentItem[] = [
    row('one', 'Amine Trabelsi', 'trial', 'accepted', 14),
    row('two', 'Ziad H.', 'trial', 'pending', 12),
    row('three', 'Karim D.', 'more_clips', 'accepted', 10),
    row('four', 'Rami S.', 'watch_match', 'declined', 2),
  ];
}
