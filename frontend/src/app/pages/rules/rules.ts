import { booleanAttribute, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { REPORT_ADDRESS } from '../../site-config';

const SUBJECT = 'Report a problem';
const BODY = [
  'Hello MetrikXI,',
  '',
  'What is wrong:',
  'Where I saw it (a profile address, a name or a page):',
  'Is the person under 18? (yes, no, not sure):',
].join('\n');

/** The link that opens a ready-made email. Empty until an address is set. */
export function problemLink(address: string): string | null {
  if (!address.trim()) return null;
  return (
    `mailto:${address.trim()}` +
    `?subject=${encodeURIComponent(SUBJECT)}&body=${encodeURIComponent(BODY)}`
  );
}

/**
 * core/Rules. Most sentences are not the drawn ones, so that they are true today:
 * see design/APPROVED-DIFFERENCES.md. "Report a problem" opens an email. The "Your
 * data" card is not drawn: the design build leaves it out (`drawn`).
 */
@Component({
  selector: 'mx-rules',
  imports: [RouterLink],
  templateUrl: './rules.html',
  styleUrl: './rules.scss',
})
export class Rules {
  /** Only the design build sets it, to compare the page with its artboard. */
  readonly drawn = input(false, { transform: booleanAttribute });

  protected readonly link = problemLink(REPORT_ADDRESS);

  protected readonly rules = [
    {
      title: 'What scouts see',
      line: 'Your name, age, city, country, positions, foot, height, club, skills, clips, signal and what you write about yourself. Not your quiz answer, which only you see.',
    },
    {
      title: 'What stays private',
      line: 'Your email and date of birth. A scout sees contact details only if you share them after accepting their request.',
    },
    {
      title: 'Scouts are checked by hand',
      line: 'MetrikXI checks each scout before they can search. A check is not a guarantee: be careful with anyone who contacts you.',
    },
    {
      title: 'Under 18',
      line: 'You must be 18 or over to use MetrikXI. You give your date of birth when you sign up, and we do not check it against an ID. If we find out that an account belongs to someone under 18, we remove it. Backup copies made earlier may still hold its data. If you think someone here is under 18, use “Report a problem” below.',
    },
    {
      title: 'Never pay to play',
      line: 'No scout may ask you for money. If one does, do not pay, and report it.',
    },
    {
      title: 'Red card rules',
      line: 'Fake profiles, harassment or money requests are not allowed and can get an account closed.',
    },
  ];
}
