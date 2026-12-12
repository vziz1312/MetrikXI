// core/TalentInbox with the artboard's own words, for the design build only.
// Every scout here is invented, as in the artboard.
import { Component } from '@angular/core';
import { InboxView } from '../../requests/inbox/inbox-view';
import { InboxItem } from '../../requests/request-types';

const drawn = {
  status: 'pending',
  created_at: '',
  decided_at: null,
  has_contact: false,
} as const;

@Component({
  selector: 'mx-canvas-talent-inbox',
  imports: [InboxView],
  template: `
    <mx-inbox-view
      filter="pending"
      [drawnReport]="true"
      [counts]="{ pending: 2, accepted: 3, declined: 1 }"
      [items]="items"
    />
  `,
  styles: ':host { display: contents; }',
})
export class CanvasTalentInbox {
  protected readonly items: InboxItem[] = [
    {
      ...drawn,
      request_id: 'one',
      scout_name: 'Étoile Sahel academy',
      reason: 'trial',
      note: 'We liked your weak foot challenge. Can you join a trial session on Saturday 14 Dec at 10:00 in Sousse?',
    },
    {
      ...drawn,
      request_id: 'two',
      scout_name: 'Club Africain scouting',
      reason: 'more_clips',
      note: 'Strong 1v1 clip. Could you add a full half of a recent match so we see your work without the ball?',
    },
  ];
}
