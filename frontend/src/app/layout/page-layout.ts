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
  /** The footer's links: only pages that exist. */
  footerLinks?: FooterLink[];
  /** Only the design build sets this, to show an artboard's own header. */
  header?: HeaderView;
}

/** Home, How it works, Rules and Privacy notice. Contact and Instagram join when they exist. */
export const PUBLIC_PAGE: PageLayout = {
  canvas: true,
  footer: true,
  footerLinks: [
    { label: 'How it works', path: '/how-it-works' },
    { label: 'Rules', path: '/rules' },
    { label: 'Privacy notice', path: '/privacy' },
  ],
};
