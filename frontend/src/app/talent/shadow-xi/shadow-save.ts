import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  booleanAttribute,
  computed,
  inject,
  input,
} from '@angular/core';
import { LIST_FULL } from './shadow-problem';
import { ShadowSaves } from './shadow-saves';

/**
 * "Save to Shadow XI" / "Saved" for one player (D17, D19, D20), on a profile and
 * on each talent twin. Only pages for someone who can save put it there.
 */
@Component({
  selector: 'mx-shadow-save',
  styleUrl: './shadow-save.scss',
  template: `
    @if (state(); as s) {
      <div class="save" [class.save--row]="filled()">
        @if (s.asking) {
          <p class="words" role="status">Remove {{ name() }} from your Shadow XI?</p>
          <div class="answers">
            <button
              type="button"
              class="button button--filled remove"
              [attr.aria-label]="'Remove: ' + name()"
              (click)="confirm()"
            >
              Remove
            </button>
            <button type="button" class="button keep" (click)="keep()">Cancel</button>
          </div>
        } @else {
          <!-- Off while saving, but not "disabled": the keyboard stays on it. -->
          <button
            type="button"
            class="button toggle"
            [class.button--filled]="filled() && !s.saved"
            [class.button--saved]="s.saved"
            [class.busy]="s.busy"
            [disabled]="s.blocked"
            [attr.aria-disabled]="s.busy || null"
            [attr.aria-busy]="s.busy || null"
            [attr.aria-label]="(s.saved ? 'Saved' : words()) + ': ' + name()"
            (click)="press()"
          >
            {{ s.saved ? 'Saved' : words() }}
          </button>
        }
        <!-- A list of twins says this once, above itself. -->
        @if (s.blocked && explains() && s.problem !== full) {
          <p class="words">{{ full }}</p>
        }
        @if (s.problem) {
          <p class="error" role="alert">{{ s.problem }}</p>
        }
        <span class="visually-hidden" role="status">{{ s.busy ? 'Saving…' : '' }}</span>
      </div>
    }
  `,
})
export class ShadowSave {
  readonly playerId = input.required<string>();
  /** The full name, for screen readers and the question. */
  readonly name = input.required<string>();
  readonly words = input('Save to Shadow XI');
  /** Coral until saved, as the twins' button is drawn; the profile's is outlined. */
  readonly filled = input(false, { transform: booleanAttribute });
  readonly explains = input(true);

  private readonly saves = inject(ShadowSaves);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);

  protected readonly full = LIST_FULL;
  protected readonly state = computed(() => this.saves.state(this.playerId()));

  protected press(): void {
    this.saves.press(this.playerId());
    // The question starts on the safe answer.
    this.focusAfter('.keep');
  }

  protected confirm(): void {
    this.saves.confirm(this.playerId());
    this.focusAfter('.toggle');
  }

  protected keep(): void {
    this.saves.keep();
    this.focusAfter('.toggle');
  }

  /** The pressed button may have been replaced: go on from the one in its place. */
  private focusAfter(selector: string): void {
    afterNextRender(() => this.host.querySelector<HTMLElement>(selector)?.focus(), {
      injector: this.injector,
    });
  }
}
