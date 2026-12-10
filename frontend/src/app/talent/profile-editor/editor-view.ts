import { Component, computed, input, model, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatchdayCard } from '../../shared/matchday-card/matchday-card';
import { COUNTRIES } from '../countries';
import { STATUS_LABELS } from '../signal/signal-model';
import {
  FEET,
  PITCH,
  POSITION_NAMES,
  SKILLS,
  onPitch,
  secondChoices,
  shortCode,
} from '../talent-labels';
import { OwnProfile, StrongFoot } from '../talent-types';
import { Draft, FIELD_NAMES, FIELD_STEP, StepKey } from './editor-draft';

export interface StepLink {
  key: string;
  label: string;
  done: boolean;
}

/** What stopped the last publish: one entry per gate the API named. */
export interface Gates {
  email?: string;
  age?: string;
  missing?: { message: string; fields: string[] };
}

// Signal is not here: it is its own page, features/Signal.
const HEADINGS: Record<
  Exclude<StepKey, 'signal'>,
  { first: string; coral: string; intro: string }
> = {
  basics: { first: 'Who are', coral: 'you?', intro: 'The name scouts see, and where you are.' },
  position: {
    first: 'Where do you',
    coral: 'play?',
    intro: 'Tap your main position on the pitch. You can add a second one.',
  },
  skills: {
    first: 'Rate your',
    coral: 'game.',
    intro: 'Your own view, from 1 to 99. Leave a skill empty if you are not sure.',
  },
  highlights: {
    first: 'Show your',
    coral: 'best.',
    intro: 'Add up to three links from YouTube, Instagram, TikTok or Vimeo.',
  },
  review: {
    first: 'Ready to',
    coral: 'go live?',
    intro: 'Check your details, then publish. You can unpublish at any time.',
  },
};

const live = (publicLink: boolean) => ({
  first: 'You are',
  coral: 'live.',
  intro: publicLink
    ? 'Your profile is public. Changes you save show at once.'
    : 'Only signed-in scouts and MetrikXI admins can see your profile. Changes you save show at once.',
});

const NEXT: Record<StepKey, string> = {
  basics: 'Next: position',
  position: 'Next: skills',
  skills: 'Next: highlights',
  highlights: 'Next: signal',
  signal: '',
  review: '',
};

/**
 * core/TalentEdit. Only the Position step is drawn; the others use its card,
 * boxes, chips and buttons. It shows and asks; ProfileEditor does the work.
 */
@Component({
  selector: 'mx-editor-view',
  imports: [MatchdayCard, RouterLink],
  styleUrl: './editor-view.scss',
  templateUrl: './editor-view.html',
})
export class EditorView {
  readonly step = input.required<StepKey>();
  readonly steps = input.required<StepLink[]>();
  readonly percent = input.required<number>();
  readonly draft = model.required<Draft>();
  readonly profile = input<OwnProfile | null>(null);
  /** The API's message for each field. Clip boxes are clip0, clip1 and clip2. */
  readonly errors = input<Record<string, string>>({});
  /** A problem that belongs to no single field. */
  readonly problem = input('');
  readonly gates = input<Gates>({});
  readonly busy = input(false);
  readonly justPublished = input(false);
  readonly emailSent = input('');
  /** The way to Pick your side. Not drawn, so the design build leaves it out. */
  readonly quizLink = input(true);

  readonly leave = output<StepKey | 'back' | 'next' | 'quiz'>();
  readonly publish = output<void>();
  readonly unpublish = output<void>();
  readonly publicLink = output<boolean>();
  readonly resend = output<void>();

  protected readonly countries = COUNTRIES;
  protected readonly pitch = PITCH;
  protected readonly feet = FEET;
  protected readonly skills = SKILLS;
  protected readonly names = POSITION_NAMES;
  protected readonly shortCode = shortCode;
  protected readonly fieldNames = FIELD_NAMES;
  protected readonly fieldStep = FIELD_STEP;

  protected readonly published = computed(() => this.profile()?.status === 'published');
  protected readonly heading = computed(() =>
    this.step() === 'review' && this.published()
      ? live(this.profile()!.public_link)
      : HEADINGS[this.step() as Exclude<StepKey, 'signal'>],
  );
  protected readonly number = computed(
    () => this.steps().findIndex((step) => step.key === this.step()) + 1,
  );
  protected readonly next = computed(() => NEXT[this.step()]);
  protected readonly seconds = computed(() =>
    secondChoices(this.draft().position, this.draft().second),
  );
  /** A saved main position the pitch does not draw, such as a wing-back. */
  protected readonly offPitch = computed(() => {
    const position = this.draft().position;
    return position && !onPitch(position) ? POSITION_NAMES[position] : '';
  });
  protected readonly alsoSaved = computed(() =>
    (this.profile()?.secondary_positions.slice(1) ?? []).map(shortCode).join(', '),
  );

  protected readonly summary = computed(() => {
    const p = this.profile();
    const country = COUNTRIES.find(([code]) => code === p?.country)?.[1];
    const rated = SKILLS.filter((skill) => p?.[skill] != null).length;
    const rows: [step: StepKey, label: string, value: string | null | undefined][] = [
      ['basics', 'Name', p?.display_name],
      ['basics', 'Place', [p?.city, country].filter(Boolean).join(', ')],
      ['basics', 'About you', p?.bio],
      ['position', 'Position', p?.position && POSITION_NAMES[p.position]],
      ['position', 'Strong foot', p?.strong_foot && FEET.find(([v]) => v === p.strong_foot)?.[1]],
      ['position', 'Height', p?.height_cm ? `${p.height_cm} cm` : ''],
      ['position', 'Current club', p?.current_club],
      ['skills', 'Skills', rated ? `${rated} of ${SKILLS.length} rated` : ''],
      ['highlights', 'Clips', p?.clips.length ? `${p.clips.length} of 3` : ''],
      ['signal', 'Signal', p?.signal.status && STATUS_LABELS[p.signal.status]],
    ];
    return rows.map(([step, label, value]) => ({ step, label, value: value || 'Not filled in' }));
  });

  protected set<K extends keyof Draft>(field: K, value: Draft[K]): void {
    this.draft.update((draft) => ({ ...draft, [field]: value }));
  }

  protected typed(field: keyof Draft, event: Event): void {
    const box = event.target as HTMLInputElement;
    // A number box holding something that is not a number reports an empty value.
    this.set(field, box.validity?.badInput ? 'not a number' : box.value);
  }

  protected typedClip(slot: number, event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.set(
      'clips',
      this.draft().clips.map((url, i) => (i === slot ? value : url)),
    );
  }

  protected pickPosition(code: string): void {
    this.draft.update((draft) => ({
      ...draft,
      position: code,
      second: draft.second === code ? null : draft.second,
    }));
  }

  protected pickFoot(foot: StrongFoot): void {
    this.set('strong_foot', foot);
  }

  protected toggleLink(event: Event): void {
    const box = event.target as HTMLInputElement;
    const wanted = box.checked;
    box.checked = !wanted; // it shows what is saved: the answer moves it
    this.publicLink.emit(wanted);
  }

  protected stepAddress(key: string): string {
    return key === 'signal'
      ? '/open-talent/profile/signal'
      : `/open-talent/profile/edit?step=${key}`;
  }

  protected openQuiz(event: Event): void {
    event.preventDefault();
    this.leave.emit('quiz');
  }

  protected goTo(event: Event, key: string): void {
    event.preventDefault();
    this.leave.emit(key as StepKey);
  }
}
