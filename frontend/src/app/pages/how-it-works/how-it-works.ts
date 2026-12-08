import { Component } from '@angular/core';

/**
 * core/HowItWorks. Most sentences about features are not the drawn ones, so that
 * they are true today: see design/APPROVED-DIFFERENCES.md.
 */
@Component({
  selector: 'mx-how-it-works',
  templateUrl: './how-it-works.html',
  styleUrl: './how-it-works.scss',
})
export class HowItWorks {
  protected readonly sides = [
    {
      who: 'For talents',
      steps: [
        {
          title: 'Pick your side',
          line: 'Sign up as a talent. For people aged 18 and over, for now.',
        },
        { title: 'Build your profile', line: 'Position, foot, skills, and links to your clips.' },
        { title: 'Go live', line: 'Confirm your email, then publish your profile.' },
        {
          title: 'Answer scouts',
          line: 'Coming later: accept or decline, and chat inside MetrikXI.',
        },
      ],
    },
    {
      who: 'For scouts',
      steps: [
        { title: 'Sign up', line: 'Create a scout account. Scout checks are not built yet.' },
        { title: 'Search', line: 'Coming soon: filter by position, age, foot, city and signal.' },
        { title: 'Shortlist', line: 'Coming later: save talents to your Shadow XI.' },
        {
          title: 'Reach out',
          line: 'Coming later: send a request with a clear reason, like a trial invite.',
        },
      ],
    },
  ];

  protected readonly questions = [
    {
      ask: 'Is it free?',
      answer: 'Yes, for every talent. No fees to build or publish your profile.',
    },
    {
      ask: 'Who can see my profile?',
      answer:
        'Nobody until you publish. Then scouts, MetrikXI admins and anyone with your link. You can turn the link off.',
    },
    {
      ask: 'I’m under 18. Can I join?',
      answer: 'Not yet. MetrikXI is for people aged 18 and over, for now.',
    },
    {
      ask: 'How are scouts checked?',
      answer: 'They are not checked yet. Anyone aged 18 or over can open a scout account.',
    },
  ];
}
