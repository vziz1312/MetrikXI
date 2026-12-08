import { Component, input } from '@angular/core';

export interface ClipTile {
  /** null only in the design build, where a tile goes nowhere. */
  url: string | null;
  label: string;
}

export interface ProfileViewModel {
  eyebrow: string;
  initials: string;
  /** The headline: `first` may be empty; `last` is the coral line. */
  name: { first: string; last: string };
  position: string | null;
  facts: string[];
  /** "Open to trials", "Draft: only you can see this". Quiet is periwinkle. */
  badges: { label: string; quiet?: boolean }[];
  clips: ClipTile[];
  /** null is Unknown, never 0. */
  skills: { label: string; value: number | null }[];
  skillsNote: string;
  /** Not drawn. What the player wrote; shown as plain text, never as HTML. */
  about?: { rows: { label: string; value: string }[]; text: string | null } | null;
}

/**
 * core/TalentProfile: the top of the page, the clips and the skills. Buttons go
 * in with the `actions` attribute, and anything below with `below`.
 */
@Component({
  selector: 'mx-profile-view',
  styleUrl: './profile-view.scss',
  templateUrl: './profile-view.html',
})
export class ProfileView {
  readonly view = input.required<ProfileViewModel>();
}
