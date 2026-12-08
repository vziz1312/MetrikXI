// core/TalentProfile with the artboard's own words, for the design build only.
// Every person and number here is invented, as in the artboard. The buttons, the
// form guide and the coach's word are not on the real site: those do not exist yet.
import { Component } from '@angular/core';
import { ProfileView, ProfileViewModel } from '../../talent/profile-view/profile-view';

@Component({
  selector: 'mx-canvas-talent-profile',
  imports: [ProfileView],
  styleUrl: './canvas-talent-profile.scss',
  templateUrl: './canvas-talent-profile.html',
})
export class CanvasTalentProfile {
  protected readonly view: ProfileViewModel = {
    eyebrow: 'Talent · coach endorsed',
    initials: 'AT',
    name: { first: 'Amine', last: 'Trabelsi.' },
    position: 'Left winger',
    facts: ['Left foot', '19', '176 cm', 'Sfax', 'AS Sfax U21'],
    badges: [{ label: 'Open to trials' }],
    clips: ['Main highlight clip', 'Clip 2', 'Clip 3', 'Clip 4'].map((label) => ({
      url: null,
      label,
    })),
    skills: [
      { label: 'PACE', value: 86 },
      { label: 'DRIBBLING', value: 88 },
      { label: 'PASSING', value: 74 },
      { label: 'FINISHING', value: 71 },
      { label: 'PHYSICAL', value: 63 },
    ],
    skillsNote: 'Self-rated · 2 of 5 confirmed by coach',
  };

  protected readonly results = ['W', 'W', 'D', 'L', 'W'];
}
