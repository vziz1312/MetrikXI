// The artboards' own words, for the design build only (see angular.json).
// Every person and number here is invented, as in the artboards.
import { Component, Type } from '@angular/core';
import { Routes } from '@angular/router';
import { CanvasContactRequest } from '../canvas/contact-request/canvas-contact-request';
import { CanvasDiscover } from '../canvas/discover/canvas-discover';
import { CanvasOffside } from '../canvas/offside/canvas-offside';
import { CanvasQuiz } from '../canvas/quiz/canvas-quiz';
import { CanvasSignal } from '../canvas/signal/canvas-signal';
import { CanvasTalentEdit } from '../canvas/talent-edit/canvas-talent-edit';
import { CanvasScoutRequests } from '../canvas/scout-requests/canvas-scout-requests';
import { CanvasShadowXi } from '../canvas/shadow-xi/canvas-shadow-xi';
import { CanvasTalentInbox } from '../canvas/talent-inbox/canvas-talent-inbox';
import { CanvasTalentProfile } from '../canvas/talent-profile/canvas-talent-profile';
import { CanvasTwins } from '../canvas/twins/canvas-twins';
import { HeaderLink, HeaderView } from '../layout/nav/header-view';
import { PageLayout } from '../layout/page-layout';
import { Home } from '../pages/home/home';
import { HowItWorks } from '../pages/how-it-works/how-it-works';
import { Login } from '../pages/login/login';
import { Register } from '../pages/register/register';
import { Rules } from '../pages/rules/rules';

const NOTE = 'Concept, fictional data';
const links = (current: string, ...labels: string[]): HeaderLink[] =>
  labels.map((label) => ({ label, current: label === current }));

const VISITOR: HeaderView = {
  links: links('', 'How it works', 'Talents', 'Rules'),
  note: NOTE,
  account: 'guest',
};

// The features artboards' own header. The real site has the one header everywhere.
const FEATURE: PageLayout = {
  canvas: true,
  header: {
    links: links('Talents', 'Talents', 'Challenges', 'Briefs', 'Map'),
    note: NOTE,
    account: { initials: 'AT', label: 'Amine', tone: 'player' },
  },
};

/** A page with nothing in it, for comparing a header on its own. */
@Component({ selector: 'mx-design-blank', template: '' })
class Blank {}

function header(path: string, view: HeaderView) {
  const layout: PageLayout = { canvas: true, header: { ...view, note: NOTE, bell: true } };
  return { path, component: Blank, data: { layout } };
}

/** The real page, with `drawn` on so that what the site hides is compared too. */
function publicPage(path: string, component: Type<unknown>, current: string) {
  const layout: PageLayout = {
    canvas: true,
    header: { ...VISITOR, links: links(current, 'How it works', 'Talents', 'Rules') },
    footer: true,
    footerLinks: ['How it works', 'Privacy and rules', 'Contact', 'Instagram'].map((label) => ({
      label,
    })),
  };
  return { path, component, data: { layout, drawn: true } };
}

export const designRoutes: Routes = [
  publicPage('__design/home', Home, ''),
  publicPage('__design/how-it-works', HowItWorks, 'How it works'),
  publicPage('__design/rules', Rules, 'Rules'),
  {
    path: '__design/login',
    component: Login,
    data: {
      layout: { canvas: true, header: VISITOR } satisfies PageLayout,
      drawn: { email: 'amine@mail.com', password: '············' },
    },
  },
  {
    path: '__design/signup',
    component: Register,
    data: {
      layout: { canvas: true, header: VISITOR } satisfies PageLayout,
      drawn: { email: 'amine@mail.com', password: '············', date_of_birth: '14/03/2007' },
    },
  },
  {
    path: '__design/offside',
    component: CanvasOffside,
    data: { layout: FEATURE },
  },
  { path: '__design/signal', component: CanvasSignal, data: { layout: FEATURE } },
  { path: '__design/quiz', component: CanvasQuiz, data: { layout: FEATURE } },
  { path: '__design/twins', component: CanvasTwins, data: { layout: FEATURE } },
  { path: '__design/shadow-xi', component: CanvasShadowXi, data: { layout: FEATURE } },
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
  {
    path: '__design/discover',
    component: CanvasDiscover,
    data: {
      layout: {
        canvas: true,
        header: {
          links: links('Discover', 'Discover', 'Dashboard', 'Shadow XI', 'Briefs', 'Messages'),
          note: NOTE,
          bell: true,
          account: { initials: 'SC', label: 'Sami · Scout', tone: 'scout' },
        },
      } satisfies PageLayout,
    },
  },
  {
    path: '__design/contact-request',
    component: CanvasContactRequest,
    data: {
      layout: {
        canvas: true,
        header: {
          links: links('Discover', 'Discover', 'Dashboard', 'Shadow XI', 'Briefs', 'Messages'),
          note: NOTE,
          bell: true,
          account: { initials: 'SC', label: 'Sami · Scout', tone: 'scout' },
        },
      } satisfies PageLayout,
    },
  },
  {
    path: '__design/talent-inbox',
    component: CanvasTalentInbox,
    data: {
      layout: {
        canvas: true,
        header: {
          links: links('Requests', 'Dashboard', 'My profile', 'Requests', 'Challenges', 'Messages'),
          note: NOTE,
          bell: true,
          account: { initials: 'AT', label: 'Amine', tone: 'player' },
        },
      } satisfies PageLayout,
    },
  },
  {
    path: '__design/scout-requests',
    component: CanvasScoutRequests,
    data: {
      layout: {
        canvas: true,
        header: {
          links: links('Requests', 'Discover', 'Requests', 'Dashboard', 'Shadow XI', 'Briefs'),
          account: { initials: 'SC', label: 'Sami · Scout', tone: 'scout' },
        },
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
