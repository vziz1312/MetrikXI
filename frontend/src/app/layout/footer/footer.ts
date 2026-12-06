import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

/** The strip under every page. For now it holds the one link every page needs. */
@Component({
  selector: 'mx-footer',
  imports: [RouterLink],
  templateUrl: './footer.html',
  styleUrl: './footer.scss',
})
export class Footer {}
