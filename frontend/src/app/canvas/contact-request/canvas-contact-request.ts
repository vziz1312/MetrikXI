// core/ContactRequest with the artboard's own words, for the design build only.
// Every person here is invented, as in the artboard.
import { Component } from '@angular/core';
import { RequestView } from '../../requests/send/request-view';

@Component({
  selector: 'mx-canvas-contact-request',
  imports: [RequestView],
  template: `
    <mx-request-view
      reason="trial"
      [player]="{ initials: 'ZH', name: 'Ziad H.', meta: 'LW · left foot · 17 · Tunis' }"
    />
  `,
  styles: ':host { display: contents; }',
})
export class CanvasContactRequest {}
