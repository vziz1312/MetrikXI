import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthSession } from '../../auth/auth-session';

/**
 * features/Offside: every address that leads nowhere, and a profile the API
 * will not show (missing, private or unpublished all look the same).
 */
@Component({
  selector: 'mx-not-found',
  imports: [RouterLink],
  templateUrl: './not-found.html',
  styleUrl: './not-found.scss',
})
export class NotFound {
  private readonly session = inject(AuthSession);

  /** "Search talents". Only the design build sets this. */
  readonly search = input<boolean>();

  /** On the real site, only scouts and admins have somewhere to search. */
  protected readonly showSearch = computed(
    () => this.search() ?? ['scout', 'admin'].includes(this.session.user()?.role ?? ''),
  );
}
