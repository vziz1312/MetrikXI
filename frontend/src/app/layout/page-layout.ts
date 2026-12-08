import { HeaderView } from './nav/header-view';

export interface FooterLink {
  label: string;
  /** Left out only in the design build, where links go nowhere. */
  path?: string;
}

/**
 * What a route says about its frame, as `data: { layout }`.
 * A route that says nothing is a page without an artboard: older styles, older footer.
 */
export interface PageLayout {
  /** Built from an artboard. */
  canvas: boolean;
  /** Ask search engines not to list this page. */
  noindex?: boolean;
  /** The artboard footer: drawn on Home, How it works and Rules only. */
  footer?: boolean;
  /** Only the design build sets these two, to show an artboard's own words. */
  header?: HeaderView;
  footerLinks?: FooterLink[];
}
