import {
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { AuthSession } from '../../auth/auth-session';
import { describeProblem } from '../../auth/problems';
import { RequestApi } from '../request-api';
import { KIND_CHOICES } from '../request-labels';
import { requestFailure } from '../request-problem';
import { ContactKind, MOST_CONTACTS } from '../request-types';

/** One box of the form. `key` keeps it itself when another one is removed. */
interface Entry {
  key: number;
  kind: ContactKind;
  value: string;
}

const INPUT_TYPES: Record<ContactKind, string> = {
  email: 'email',
  phone: 'tel',
  link: 'url',
  text: 'text',
};

/** The server's lengths: 120 for "Other", 200 for the rest. */
const longest = (kind: ContactKind) => (kind === 'text' ? 120 : 200);

type Focus = 'heading' | 'shared' | 'stopped' | 'change' | 'open';

/**
 * What a talent does with an accepted request: share up to three contacts, change
 * them or stop. No artboard draws it: see design/APPROVED-DIFFERENCES.md, "Contact
 * requests" P20 to P25.
 *
 * With nothing shared, the form is open only on a request accepted a moment ago.
 * Otherwise it waits behind a "Share contact" button.
 *
 * What is typed lives only while the form is open. The API never says what was
 * shared, only that something is, so "Change" starts from an empty form.
 */
@Component({
  selector: 'mx-share-contact',
  styleUrl: './share-contact.scss',
  templateUrl: './share-contact.html',
})
export class ShareContact {
  private readonly api = inject(RequestApi);
  private readonly session = inject(AuthSession);

  readonly requestId = input.required<string>();
  /** Is something shared with the scout now? */
  readonly hasContact = input.required<boolean>();
  /** The request was accepted a moment ago: the form is open and takes the focus. */
  readonly takeFocus = input(false);

  readonly shared = output<void>();
  readonly stopped = output<void>();
  /** The request is not there any more. Carries the sentence to say. */
  readonly gone = output<string>();

  protected readonly kinds = KIND_CHOICES;
  private nextKey = 1;
  protected readonly entries = signal<Entry[]>([this.emptyEntry()]);
  protected readonly errors = signal<Record<number, string>>({}); // by entry key
  protected readonly general = signal('');
  protected readonly busy = signal(false);
  private readonly changing = signal(false); // "Change" was pressed
  /** Folded into "Share contact", unless the request was accepted just now. */
  private readonly folded = linkedSignal(() => !this.takeFocus());
  protected readonly justStopped = signal(false);

  protected readonly view = computed<'form' | 'shared' | 'folded'>(() => {
    if (this.changing()) return 'form';
    if (this.hasContact()) return 'shared';
    return this.folded() ? 'folded' : 'form';
  });
  protected readonly isChanging = this.changing.asReadonly();
  protected readonly full = computed(() => this.entries().length >= MOST_CONTACTS);

  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  private readonly sharedLine = viewChild<ElementRef<HTMLElement>>('sharedLine');
  private readonly stoppedLine = viewChild<ElementRef<HTMLElement>>('stoppedLine');
  private readonly changeButton = viewChild<ElementRef<HTMLElement>>('changeButton');
  private readonly openButton = viewChild<ElementRef<HTMLElement>>('openButton');
  private readonly focusNext = signal<Focus | null>(null);
  private arrived = false;

  constructor() {
    afterRenderEffect(() => {
      const heading = this.heading();
      if (this.takeFocus() && heading && !this.arrived) {
        this.arrived = true;
        heading.nativeElement.focus();
      }
    });
    // After a button that is gone once pressed: put the reader where it led.
    afterRenderEffect(() => {
      const wanted = this.focusNext();
      if (!wanted) return;
      const target = {
        heading: this.heading,
        shared: this.sharedLine,
        stopped: this.stoppedLine,
        change: this.changeButton,
        open: this.openButton,
      }[wanted]();
      if (!target) return;
      target.nativeElement.focus();
      this.focusNext.set(null);
    });
  }

  protected inputType(kind: ContactKind): string {
    return INPUT_TYPES[kind];
  }

  protected longest(kind: ContactKind): number {
    return longest(kind);
  }

  protected label(kind: ContactKind): string {
    return KIND_CHOICES.find((choice) => choice.value === kind)!.label;
  }

  protected setKind(key: number, kind: ContactKind): void {
    this.patch(key, { kind });
    this.clearError(key);
  }

  protected setValue(key: number, value: string): void {
    this.patch(key, { value });
  }

  protected add(): void {
    if (!this.full()) this.entries.update((all) => [...all, this.emptyEntry()]);
  }

  protected remove(key: number): void {
    this.entries.update((all) => all.filter((entry) => entry.key !== key));
    this.clearError(key);
    this.focusNext.set('heading');
  }

  /** Fills one box, in this browser only. Nothing is sent and nothing is kept. */
  protected async useAccountEmail(key: number): Promise<void> {
    this.general.set('');
    const email = await this.session.accountEmail();
    if (email === null) {
      this.general.set(describeProblem(null).general);
      return;
    }
    // Only a box that is still there and still asks for an email.
    if (this.entries().some((entry) => entry.key === key && entry.kind === 'email')) {
      this.patch(key, { value: email });
    }
  }

  /** "Share contact" on the folded step. */
  protected open(): void {
    this.folded.set(false);
    this.justStopped.set(false);
    this.focusNext.set('heading');
  }

  protected change(): void {
    this.clear();
    this.changing.set(true);
    this.focusNext.set('heading');
  }

  /** "Skip for now", or "Cancel" while changing. Either way the words are dropped. */
  protected close(): void {
    if (this.busy()) return;
    this.clear();
    if (this.changing()) {
      this.changing.set(false);
      this.focusNext.set('change');
    } else {
      this.folded.set(true);
      this.focusNext.set('open');
    }
  }

  protected send(event: Event): void {
    event.preventDefault();
    if (this.busy()) return;
    const sent = this.entries();
    this.busy.set(true);
    this.errors.set({});
    this.general.set('');
    const items = sent.map(({ kind, value }) => ({ kind, value }));
    this.api.share(this.requestId(), items).subscribe({
      next: () => {
        this.busy.set(false);
        this.clear();
        this.changing.set(false);
        this.folded.set(false);
        this.shared.emit();
        this.focusNext.set('shared');
      },
      // 401 is not handled here: the interceptor sends an ended session to Log in.
      error: (error: unknown) => {
        this.busy.set(false);
        const failure = requestFailure(error, 'share');
        if (failure.reload) {
          this.gone.emit(failure.general);
          return;
        }
        const errors: Record<number, string> = {};
        for (const [place, message] of Object.entries(failure.items)) {
          const entry = sent[Number(place)];
          if (entry) errors[entry.key] = message;
        }
        this.errors.set(errors);
        this.general.set(failure.general || (Object.values(failure.fields)[0] ?? ''));
      },
    });
  }

  protected stop(): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.general.set('');
    this.api.stopSharing(this.requestId()).subscribe({
      next: () => {
        this.busy.set(false);
        this.folded.set(true);
        this.justStopped.set(true);
        this.stopped.emit();
        this.focusNext.set('stopped');
      },
      error: (error: unknown) => {
        this.busy.set(false);
        const failure = requestFailure(error, 'stop');
        if (failure.reload) this.gone.emit(failure.general);
        else this.general.set(failure.general);
      },
    });
  }

  private emptyEntry(): Entry {
    return { key: this.nextKey++, kind: 'email', value: '' };
  }

  private clear(): void {
    this.entries.set([this.emptyEntry()]);
    this.errors.set({});
    this.general.set('');
  }

  private patch(key: number, change: Partial<Entry>): void {
    this.entries.update((all) =>
      all.map((entry) => (entry.key === key ? { ...entry, ...change } : entry)),
    );
  }

  private clearError(key: number): void {
    this.errors.update((all) => {
      const rest = { ...all };
      delete rest[key];
      return rest;
    });
  }
}
