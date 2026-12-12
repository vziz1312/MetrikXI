import {
  Component,
  ElementRef,
  afterRenderEffect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { RequestApi } from '../request-api';
import { requestFailure } from '../request-problem';

type Step = 'link' | 'form' | 'confirm' | 'sent';

/**
 * "Report" on a request in the talent's inbox: the box, then a question, because a
 * report blocks the scout for good. No artboard draws past the link: see
 * design/APPROVED-DIFFERENCES.md, "Contact requests" P17 to P19. It sends the report
 * itself, as "Report profile" does, and tells the card and the page what happened.
 */
@Component({
  selector: 'mx-report-request',
  styleUrl: './report-request.scss',
  templateUrl: './report-request.html',
})
export class ReportRequest {
  private readonly api = inject(RequestApi);

  readonly requestId = input.required<string>();

  /** The box or the question is open: the card hides its other buttons. */
  readonly openChange = output<boolean>();
  readonly reported = output<void>();
  /** The request is not there any more. Carries the sentence to say. */
  readonly gone = output<string>();

  protected readonly step = signal<Step>('link');
  protected readonly note = signal('');
  protected readonly error = signal('');
  protected readonly general = signal('');
  protected readonly busy = signal(false);

  private readonly link = viewChild<ElementRef<HTMLButtonElement>>('link');
  private readonly formTitle = viewChild<ElementRef<HTMLElement>>('formTitle');
  private readonly box = viewChild<ElementRef<HTMLTextAreaElement>>('box');
  private readonly question = viewChild<ElementRef<HTMLElement>>('question');
  private readonly sendButton = viewChild<ElementRef<HTMLButtonElement>>('sendButton');
  private readonly sent = viewChild<ElementRef<HTMLElement>>('sent');
  /** Where to take focus back to, after "Cancel" or a refused box. */
  private back: 'link' | 'send' | 'box' | null = null;

  constructor() {
    afterRenderEffect(() => this.question()?.nativeElement.focus());
    afterRenderEffect(() => this.sent()?.nativeElement.focus());
    afterRenderEffect(() => {
      const title = this.formTitle();
      if (!title) return;
      const target =
        this.back === 'send' ? this.sendButton() : this.back === 'box' ? this.box() : title;
      this.back = null;
      target?.nativeElement.focus();
    });
    afterRenderEffect(() => {
      const link = this.link();
      if (link && this.back === 'link') {
        this.back = null;
        link.nativeElement.focus();
      }
    });
  }

  protected open(): void {
    this.step.set('form');
    this.openChange.emit(true);
  }

  protected close(): void {
    if (this.busy()) return;
    this.note.set('');
    this.error.set('');
    this.general.set('');
    this.back = 'link';
    this.step.set('link');
    this.openChange.emit(false);
  }

  /** "Send report": asks first. */
  protected ask(event: Event): void {
    event.preventDefault();
    this.general.set('');
    if (!this.note().trim()) {
      this.error.set('Say what is wrong.');
      this.box()?.nativeElement.focus();
      return;
    }
    this.error.set('');
    this.step.set('confirm');
  }

  /** "Cancel" on the question: the box again, with what was written. */
  protected notYet(): void {
    if (this.busy()) return;
    this.general.set('');
    this.back = 'send';
    this.step.set('form');
  }

  protected send(): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.general.set('');
    this.api.report(this.requestId(), this.note()).subscribe({
      next: () => {
        this.busy.set(false);
        this.step.set('sent');
        this.openChange.emit(false);
        this.reported.emit();
      },
      // 401 is not handled here: the interceptor sends an ended session to Log in.
      error: (error: unknown) => {
        this.busy.set(false);
        const failure = requestFailure(error, 'report');
        if (failure.reload) {
          this.gone.emit(failure.general);
        } else if (failure.fields['note']) {
          this.error.set(failure.fields['note']);
          this.back = 'box';
          this.step.set('form');
        } else {
          this.general.set(failure.general);
        }
      },
    });
  }
}
