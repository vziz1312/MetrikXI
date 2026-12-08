import { Component } from '@angular/core';

/**
 * core/Home, ported 1:1. Not on the real site yet: it describes features that do
 * not work, so only the design build opens it. The words and the sample player
 * are the artboard's own.
 */
@Component({
  selector: 'mx-canvas-home',
  templateUrl: './canvas-home.html',
  styleUrl: './canvas-home.scss',
})
export class CanvasHome {
  protected readonly steps = [
    {
      title: 'Build your profile',
      line: 'Position, foot, skills and highlight links in ten minutes.',
    },
    { title: 'Go live', line: 'Scouts filter by what they need and your profile shows up.' },
    { title: 'Get the call', line: 'Accept a request, chat safely, book your trial.' },
  ];

  protected readonly features = [
    { tag: 'Share', title: 'Trial card', line: 'A story image with a QR code to your profile.' },
    {
      tag: 'Weekly',
      title: 'Matchday challenge',
      line: 'One drill, one clip, a fair shot for everyone.',
    },
    { tag: 'Trust', title: 'Coach’s word', line: 'Your coach vouches for you in one minute.' },
    { tag: 'Status', title: 'Your signal', line: 'Tell scouts if you are open to trials.' },
  ];
}
