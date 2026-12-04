import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'mx-not-found',
  imports: [RouterLink],
  styleUrl: './not-found.scss',
  template: `
    <section class="mx-page">
      <p class="code" aria-hidden="true">404</p>
      <h1>Offside</h1>
      <p>Page not found. Check the address, or head back to the start.</p>
      <a class="mx-button mx-button--primary" routerLink="/">Back to Home</a>
    </section>
  `,
})
export class NotFound {}
