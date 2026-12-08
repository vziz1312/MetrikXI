// The artboards' own words, for the design build only (see angular.json).
// Every person and number here is invented, as in the artboards.
import { Component } from '@angular/core';
import { Routes } from '@angular/router';
import { CanvasHome } from '../canvas/home/canvas-home';
import { CanvasOffside } from '../canvas/offside/canvas-offside';
import { CanvasTalentEdit } from '../canvas/talent-edit/canvas-talent-edit';
import { CanvasTalentProfile } from '../canvas/talent-profile/canvas-talent-profile';
import { HeaderLink, HeaderView } from '../layout/nav/header-view';
import { PageLayout } from '../layout/page-layout';

const NOTE = 'Concept, fictional data';
const links = (current: string, ...labels: string[]): HeaderLink[] =>
  labels.map((label) => ({ label, current: label === current }));

const VISITOR: HeaderView = {
  links: links('', 'How it works', 'Talents', 'Rules'),
  note: NOTE,
  account: 'guest',
};

/** A page with nothing in it, for comparing a header on its own. */
@Component({ selector: 'mx-design-blank', template: '' })
class Blank {}

function header(path: string, view: HeaderView) {
  const layout: PageLayout = { canvas: true, header: { ...view, note: NOTE, bell: true } };
  return { path, component: Blank, data: { layout } };
}

export const designRoutes: Routes = [
  {
    path: '__design/home',
    component: CanvasHome,
    data: {
      layout: {
        canvas: true,
        header: VISITOR,
        footer: true,
        footerLinks: ['How it works', 'Privacy and rules', 'Contact', 'Instagram'].map((label) => ({
          label,
        })),
      } satisfies PageLayout,
    },
  },
  {
    path: '__design/offside',
    component: CanvasOffside,
    data: {
      layout: {
        canvas: true,
        // This artboard's own header. The real site has the one header everywhere.
        header: {
          links: links('Talents', 'Talents', 'Challenges', 'Briefs', 'Map'),
          note: NOTE,
          account: { initials: 'AT', label: 'Amine', tone: 'player' },
        },
      } satisfies PageLayout,
    },
  },
  {
    path: '__design/talent-edit',
    component: CanvasTalentEdit,
    data: {
      layout: {
        canvas: true,
        header: {
          links: links(
            'My profile',
            'Dashboard',
            'My profile',
            'Requests',
            'Challenges',
            'Messages',
          ),
          note: NOTE,
          bell: true,
          account: { initials: 'AT', label: 'Amine', tone: 'player' },
        },
      } satisfies PageLayout,
    },
  },
  {
    path: '__design/talent-profile',
    component: CanvasTalentProfile,
    data: {
      layout: {
        canvas: true,
        header: { ...VISITOR, links: links('Talents', 'How it works', 'Talents', 'Rules') },
      } satisfies PageLayout,
    },
  },
  header('__design/header-player', {
    links: links('My profile', 'Dashboard', 'My profile', 'Requests', 'Challenges', 'Messages'),
    account: { initials: 'AT', label: 'Amine', tone: 'player' },
  }),
  header('__design/header-scout', {
    links: links('Dashboard', 'Discover', 'Dashboard', 'Shadow XI', 'Briefs', 'Messages'),
    account: { initials: 'SC', label: 'Sami · Scout', tone: 'scout' },
  }),
  header('__design/header-admin', {
    links: links('Moderation', 'Moderation', 'Scouts', 'Reports'),
    account: { initials: 'AD', label: 'Admin', tone: 'admin' },
  }),
];
