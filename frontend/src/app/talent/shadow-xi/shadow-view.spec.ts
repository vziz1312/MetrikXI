import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { PITCHES, Slot } from './pitch';
import { ShadowCard, ShadowPlayer, ShadowView, ShadowViewModel } from './shadow-view';

// Every person here is invented.
const ana: ShadowPlayer = {
  id: 'a',
  initials: 'AI',
  name: 'Ana I.',
  fullName: 'Ana Invented',
  line: 'LB · left foot · 19 · Sfax',
};

const model = (changes: Partial<ShadowViewModel> = {}): ShadowViewModel => ({
  formation: '4-3-3',
  filled: 1,
  averageAge: '19.0',
  leftFooted: 1,
  slots: PITCHES['4-3-3'].map(([slot]) => ({ slot, player: slot === 'LCB' ? ana : null })),
  selected: 'LB',
  suggestions: [{ ...ana, id: 'b', fit: 70 }],
  shortlist: [{ ...ana, id: 'c' }],
  fitCaption: 'What the percentage is.',
  suggesting: false,
  card: null,
  listFull: false,
  moved: 0,
  busy: null,
  problem: null,
  suggestProblem: '',
  ...changes,
});

function draw(view: ShadowViewModel) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(ShadowView);
  fixture.componentRef.setInput('view', view);
  fixture.detectChanges();
  const page = fixture.nativeElement as HTMLElement;
  const all = <T extends Element = HTMLElement>(selector: string) =>
    Array.from(page.querySelectorAll<T & HTMLElement>(selector));
  const text = (element: Element) => element.textContent!.replace(/\s+/g, ' ').trim();
  return { fixture, page, all, text, spot: (slot: Slot) => all(`[data-slot="${slot}"]`)[0] };
}

const card = (changes: Partial<ShadowCard> = {}): ShadowCard => ({
  player: ana,
  slot: 'LCB',
  fit: 74,
  moving: false,
  confirming: false,
  saved: true,
  ...changes,
});

describe('The Shadow XI view', () => {
  it('draws the eleven slots where the formation puts them', () => {
    const { all, spot, text } = draw(model());

    expect(all('.spot')).toHaveLength(11);
    expect(spot('LB').style.left).toBe('14%');
    expect(spot('LB').style.top).toBe('68%');
    expect(text(spot('LB'))).toBe('+LB · empty');
    expect(spot('LB').getAttribute('aria-label')).toBe('Empty LB slot');
    expect(text(spot('LCB'))).toBe('AIAna I.');
    expect(spot('LCB').getAttribute('aria-label')).toBe('Ana Invented, left CB');
    expect(text(spot('LCB'))).not.toContain('left'); // what is seen stays as it was (D11)
  });

  it('tells the two centre-backs apart for screen readers only', () => {
    const { page, spot, text } = draw(model({ selected: 'RCB' }));

    expect(spot('RCB').getAttribute('aria-label')).toBe('Empty right CB slot');
    expect(text(spot('RCB'))).toBe('+CB · empty');
    expect(page.querySelector('.add')!.getAttribute('aria-label')).toBe(
      'Place Ana Invented at right CB',
    );
    expect(text(page.querySelector('h2')!)).toBe('Suggested for CB');
  });

  it('marks the selected slot and heads the suggestions with it', () => {
    const { page, spot, text } = draw(model({ selected: 'LCB' }));

    expect(spot('LCB').getAttribute('aria-pressed')).toBe('true');
    expect(spot('LCB').querySelector('.circle--selected')).not.toBeNull();
    expect(page.querySelectorAll('.circle--selected')).toHaveLength(1);
    expect(text(page.querySelector('h2')!)).toBe('Suggested for CB');
  });

  it('shows the caption only with a percentage', () => {
    const withFit = draw(model());
    expect(withFit.text(withFit.page)).toContain('What the percentage is.');
    expect(withFit.text(withFit.page)).toContain('70%');

    const without = draw(model({ suggestions: [{ ...ana, fit: null }] }));
    expect(without.text(without.page)).not.toContain('What the percentage is.');
    expect(without.text(without.page)).not.toContain('%');
  });

  it('offers no "+" when no slot is selected', () => {
    const { page, all, text } = draw(model({ selected: null }));

    expect(all('.add')).toHaveLength(0);
    expect(text(page)).not.toContain('Suggested for');
    expect(text(page)).toContain('Your shortlist');
  });

  it('asks for a formation, a slot and a place', () => {
    const { fixture, all, spot } = draw(model());
    const asked: unknown[] = [];
    const view = fixture.componentInstance;
    view.formation.subscribe((value) => asked.push(value));
    view.slot.subscribe((value) => asked.push(value));
    view.place.subscribe((value) => asked.push(value));

    const chips = all<HTMLButtonElement>('.formation');
    expect(chips.map((chip) => chip.getAttribute('aria-pressed'))).toEqual([
      'true',
      'false',
      'false',
    ]);
    chips[1].click();
    spot('ST').click();
    const adds = all<HTMLButtonElement>('.add');
    expect(adds[0].getAttribute('aria-label')).toBe('Place Ana Invented at LB');
    adds.forEach((add) => add.click());

    expect(asked).toEqual(['4-4-2', 'ST', 'b', 'c']);
  });

  const actions = (page: HTMLElement) =>
    Array.from(page.querySelectorAll('.chosen .button'), (button) => button.textContent!.trim());

  it('says what a placed player is rated for the slot, and offers the four actions', () => {
    const { page, text } = draw(model({ card: card() }));
    const chosen = page.querySelector('.chosen')!;

    expect(text(chosen)).toContain('Ana Invented');
    expect(text(chosen)).toContain('LB · left foot · 19 · Sfax');
    expect(text(chosen)).toContain('74% for CB');
    expect(text(chosen)).toContain('What the percentage is.');
    expect(actions(page)).toEqual(['View profile', 'Move', 'To shortlist', 'Remove']);
    expect(chosen.querySelector('a')!.getAttribute('href')).toBe('/open-talent/a');
  });

  it('says Unknown for an unrated skill, and nothing for a goalkeeper', () => {
    const unrated = draw(model({ card: card({ fit: null }) }));
    const block = unrated.text(unrated.page.querySelector('.chosen')!);
    expect(block).toContain('Unknown for CB');
    expect(block).not.toContain('%');

    const keeper = draw(model({ card: card({ slot: 'GK', fit: null }) }));
    const keeperBlock = keeper.text(keeper.page.querySelector('.chosen')!);
    expect(keeperBlock).not.toContain('Unknown');
    expect(keeperBlock).not.toContain(' for ');
  });

  it('offers a shortlist row only its profile and removal', () => {
    const { page, text } = draw(model({ card: card({ slot: null, fit: null }) }));

    expect(actions(page)).toEqual(['View profile', 'Remove']);
    expect(text(page.querySelector('.chosen')!)).not.toContain('Unknown');
  });

  it('offers a suggestion only its profile', () => {
    const { page } = draw(model({ card: card({ slot: null, fit: null, saved: false }) }));

    expect(actions(page)).toEqual(['View profile']);
  });

  it('does not say there is no one while the suggestions are on their way', () => {
    const { page, text } = draw(model({ suggestions: [], suggesting: true }));

    expect(text(page)).toContain('Suggested for LB');
    expect(text(page)).not.toContain('No one to suggest');
  });

  it('asks before removing, by name', () => {
    const { page, text, fixture } = draw(model({ card: card({ confirming: true }) }));
    const sent: string[] = [];
    fixture.componentInstance.removeSaved.subscribe(() => sent.push('remove'));
    fixture.componentInstance.keepSaved.subscribe(() => sent.push('keep'));

    expect(text(page.querySelector('.chosen')!)).toContain(
      'Remove Ana Invented from your Shadow XI?',
    );
    page.querySelectorAll<HTMLButtonElement>('.chosen button').forEach((button) => button.click());
    expect(sent).toEqual(['remove', 'keep']);
  });

  it('asks for a place while moving, with a way out', () => {
    const { page, text } = draw(model({ card: card({ moving: true }) }));

    expect(text(page)).toContain('Choose a position on the pitch.');
    expect(actions(page)).toEqual(['Cancel']);
  });

  it('asks for what each button of the block and each row is for', () => {
    const { fixture, page } = draw(model({ card: card() }));
    const asked: string[] = [];
    const view = fixture.componentInstance;
    view.startMove.subscribe(() => asked.push('move'));
    view.toShortlist.subscribe(() => asked.push('shortlist'));
    view.removeSaved.subscribe(() => asked.push('remove'));
    view.pick.subscribe((id) => asked.push(`pick ${id}`));
    view.stopMove.subscribe(() => asked.push('cancel'));

    page.querySelectorAll<HTMLButtonElement>('.chosen button').forEach((button) => button.click());
    page.querySelectorAll<HTMLButtonElement>('.row__open').forEach((row) => row.click());
    fixture.componentRef.setInput('view', model({ card: card({ moving: true }) }));
    fixture.detectChanges();
    page.querySelector<HTMLButtonElement>('.chosen button')!.click();

    expect(asked).toEqual(['move', 'shortlist', 'remove', 'pick b', 'pick c', 'cancel']);
  });

  it('says so for an empty squad and links to Discover', () => {
    const { page, text } = draw(
      model({ filled: 0, shortlist: [], suggestions: [], selected: 'GK', averageAge: '—' }),
    );

    expect(text(page)).toContain(
      'No one saved yet. Save a talent from a profile, or add one from the suggestions.',
    );
    expect(text(page)).toContain('No one to suggest for this position yet.');
    expect(page.querySelector('a[href="/open-talent"]')!.textContent).toContain('Discover talents');
  });

  it('has no shortlist heading when only the shortlist is empty', () => {
    const { page, text } = draw(model({ shortlist: [] }));

    expect(text(page)).not.toContain('Your shortlist');
    expect(text(page)).not.toContain('No one saved yet.');
  });

  it('asks for a position when the pitch is full', () => {
    const { page, text } = draw(model({ filled: 11, selected: null }));

    expect(text(page)).toContain('Choose a position on the pitch to see suggestions.');
  });

  it('saves no one new when the list is full, and still moves the saved', () => {
    const { page, text } = draw(model({ listFull: true }));
    const [suggested, saved] = Array.from(page.querySelectorAll<HTMLButtonElement>('.add'));

    expect(text(page)).toContain('Your Shadow XI is full. Remove a player to save another.');
    expect(suggested.disabled).toBe(true);
    expect(saved.disabled).toBe(false);
  });

  it('counts who a new formation sent to the shortlist', () => {
    const two = draw(model({ moved: 2 }));
    expect(two.text(two.page)).toContain('2 players moved to your shortlist.');

    const one = draw(model({ moved: 1 }));
    expect(one.text(one.page)).toContain('1 player moved to your shortlist.');

    const none = draw(model());
    expect(none.text(none.page)).not.toContain('moved to your shortlist');
  });
});

/** A pointer's click carries a count; the keyboard's carries none. */
const click = (element: Element, detail = 0) =>
  element.dispatchEvent(new MouseEvent('click', { bubbles: true, detail }));
const focused = () => document.activeElement as HTMLElement;

describe('The Shadow XI view: keyboard and phones', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('names every row and action in full', () => {
    const { all } = draw(model({ card: card() }));
    const names = all('.row__open, .chosen .button').map((one) => one.getAttribute('aria-label'));

    expect(names).toEqual([
      'View profile: Ana Invented',
      'Move: Ana Invented',
      'To shortlist: Ana Invented',
      'Remove: Ana Invented',
      'Ana Invented, LB · left foot · 19 · Sfax',
      'Ana Invented, LB · left foot · 19 · Sfax',
    ]);
  });

  it('takes the keyboard to the block of a pressed player, and a mouse nowhere', async () => {
    const { fixture, spot } = draw(model({ card: card() }));
    spot('LCB').focus();

    click(spot('LCB'), 1);
    await fixture.whenStable();
    expect(focused()).toBe(spot('LCB'));

    click(spot('LCB'));
    await fixture.whenStable();
    expect(focused().classList).toContain('chosen');
  });

  it('takes a phone to the panel at any tap on the pitch', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(max-width: 600px)' }));
    const { fixture, spot } = draw(model());

    click(spot('LB'), 1);
    await fixture.whenStable();

    expect(focused().classList).toContain('panel');
  });

  it.each([
    ['[data-move]', { moving: true }, '[data-cancel]'],
    ['[data-remove]', { confirming: true }, '[data-keep]'],
  ])('moves the keyboard on from %s', async (pressed, changes, next) => {
    const { fixture, page } = draw(model({ card: card() }));
    const redraw = () => fixture.componentRef.setInput('view', model({ card: card(changes) }));
    fixture.componentInstance.startMove.subscribe(redraw);
    fixture.componentInstance.removeSaved.subscribe(redraw);

    click(page.querySelector(pressed)!);
    await fixture.whenStable();

    expect(focused()).toBe(page.querySelector(next));
  });

  it('keeps the keyboard in the panel when saving takes the row away', async () => {
    const { fixture, page } = draw(model({ busy: 'add:b' }));
    await fixture.whenStable();
    page.querySelector<HTMLButtonElement>('[aria-busy="true"]')!.focus();

    fixture.componentRef.setInput('view', model({ suggestions: [] }));
    await fixture.whenStable();

    expect(focused()).toBe(page.querySelector('.panel'));
  });

  it('shows what is saving on its control, and says so', () => {
    const { page, all, text } = draw(model({ busy: 'add:b' }));

    expect(all('[aria-busy="true"]')).toHaveLength(1);
    expect(text(page.querySelector('.visually-hidden[role="status"]')!)).toBe('Saving…');
  });

  it.each([
    [{ at: 'suggestions', id: 'b' }, '.row + .error'],
    [{ at: 'suggestions', id: 'gone' }, 'h2 ~ .error'],
    [{ at: 'card', id: null }, '.chosen .error'],
    [{ at: 'formation', id: null }, '.top + .error'],
  ] as const)('puts the sentence of %o by it', (where, selector) => {
    const { page, all, text } = draw(model({ card: card(), problem: { ...where, text: 'No.' } }));

    expect(all('[role="alert"]')).toHaveLength(1);
    expect(text(page.querySelector(selector)!)).toBe('No.');
  });
});
