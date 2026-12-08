import { Component, booleanAttribute, input } from '@angular/core';

/**
 * core/Rules. Most sentences are not the drawn ones, so that they are true today,
 * and "Report a problem" is hidden: see design/APPROVED-DIFFERENCES.md.
 */
@Component({
  selector: 'mx-rules',
  templateUrl: './rules.html',
  styleUrl: './rules.scss',
})
export class Rules {
  /** Set by the design build only: draw the hidden section, to compare with the artboard. */
  readonly drawn = input(false, { transform: booleanAttribute });

  protected readonly rules = [
    {
      title: 'What scouts see',
      line: 'Your name, age, city, country, positions, foot, height, club, skills, clips, signal and what you write about yourself.',
    },
    {
      title: 'What nobody sees',
      line: 'Your email and date of birth. We do not ask for your phone number or address.',
    },
    {
      title: 'Scouts are not checked yet',
      line: 'Anyone aged 18 or over can open a scout account. Be careful with anyone who contacts you.',
    },
    { title: 'Under 18', line: 'MetrikXI is for people aged 18 and over, for now.' },
    {
      title: 'Never pay to play',
      line: 'No scout may ask you for money. If one does, do not pay.',
    },
    {
      title: 'Red card rules',
      line: 'Fake profiles, harassment or money requests are not allowed and can get an account closed.',
    },
  ];
}
