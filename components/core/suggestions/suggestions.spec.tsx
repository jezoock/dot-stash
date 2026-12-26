import { describe, expect, it, vi } from 'vitest';
import { h } from '@stencil/core';
import './suggestions';
import { DS_SUGGESTIONS_ANNOUNCE_DELAY } from './suggestions.constants';
import { buildSuggestions, getLabelParts, getRanges } from './suggestions.model';
import { computePlacement, PlacementInput } from './suggestions.placement';
import { DSSuggestion, DSSuggestionsActiveChangeDetail, DSSuggestionsSelectedDetail } from './suggestions.types';
import { renderPage, type SpecPage, wait, waitForChanges } from '../../../test/helpers';

const PEOPLE = (): DSSuggestion[] => [
  { id: 'lea', label: 'Léa Martin', description: 'Design', highlight: [[0, 2]] },
  { id: 'leo', label: 'Léo Petit', image: '/leo.png' },
  { id: 'max', label: 'Max', disabled: true },
  { id: 'zoe', label: 'Zoé', icon: 'search' },
];

type Element = HTMLElement & {
  options: unknown;
  open: boolean;
  loading: boolean;
  showEmpty: boolean;
  tabChooses: boolean;
  autoActivate: boolean;
  active: number;
  activeId: string | null;
  listId: string;
  labels: unknown;
  handleKey: (event: KeyboardEvent) => boolean;
  place: (anchor: unknown, options?: unknown) => Promise<void>;
  next: () => Promise<void>;
  previous: () => Promise<void>;
  first: () => Promise<void>;
  last: () => Promise<void>;
  choose: (index?: number) => Promise<boolean>;
};

const listen = (element: HTMLElement) => {
  const events: [string, unknown][] = [];
  ['optionSelected', 'activeChange', 'suggestionsDismiss'].forEach(type => element.addEventListener(type, event => events.push([type, (event as CustomEvent).detail])));
  return events;
};

const render = async (props: Record<string, unknown> = {}) => {
  const page: SpecPage = await renderPage(() => <ds-suggestions></ds-suggestions>);
  const list = page.root as unknown as Element;
  const events = listen(list);
  // `autoActivate` first: it applies to the options given after it.
  Object.assign(list, { autoActivate: true, options: PEOPLE(), open: true, ...props });
  await waitForChanges();
  return { page, list, events };
};

const listbox = (list: HTMLElement) => list.querySelector<HTMLElement>('[role="listbox"]');
const items = (list: HTMLElement) => Array.from(list.querySelectorAll<HTMLElement>('[role="option"]'));
const labels = (list: HTMLElement) => items(list).map(item => item.querySelector('.ds-suggestions__label').textContent);
const status = (list: HTMLElement) => list.querySelector('.ds-suggestions__status').textContent;
const message = (list: HTMLElement) => list.querySelector('.ds-suggestions__message')?.textContent;
const selected = (list: HTMLElement) => items(list).map(item => item.getAttribute('aria-selected'));
/** A keydown event, as the page gets it from its field, with what `handleKey()` did with it. */
const press = (list: Element, key: string, init: Record<string, unknown> = {}) => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  for (const [name, value] of Object.entries(init)) Object.defineProperty(event, name, { value });
  const stop = vi.spyOn(event, 'stopPropagation');
  const taken = list.handleKey(event);
  return { taken, prevented: event.defaultPrevented, stopped: stop.mock.calls.length > 0 };
};
const details = <T,>(events: [string, unknown][], type: string) => events.filter(([name]) => name === type).map(([, detail]) => detail as T);
const chosen = (events: [string, unknown][]) => details<DSSuggestionsSelectedDetail>(events, 'optionSelected').map(({ option, index, source }) => [option.id, index, source]);
const changes = (events: [string, unknown][]) => details<DSSuggestionsActiveChangeDetail>(events, 'activeChange').map(({ option, index }) => [option?.id ?? null, index]);

describe('ds-suggestions', () => {
  describe('rendering', () => {
    it('a named listbox with an id of its own, options with unique ids, their state and their marks', async () => {
      const { list } = await render();

      expect(listbox(list).getAttribute('aria-label')).toBe('Suggestions');
      expect(listbox(list).getAttribute('tabindex')).toBe('-1');
      expect(listbox(list).id).toMatch(/^ds-suggestions-/);
      expect(list.listId).toBe(listbox(list).id);
      expect(items(list).map(item => item.id)).toEqual(['lea', 'leo', 'max', 'zoe'].map(id => `${list.listId}-option-id-${id}`));
      expect(labels(list)).toEqual(['Léa Martin', 'Léo Petit', 'Max', 'Zoé']);
      expect(items(list)[0].querySelector('mark').textContent).toBe('Lé');
      expect(items(list)[0].querySelector('.ds-suggestions__description').textContent).toBe('Design');
      expect(items(list)[1].querySelector('img').getAttribute('src')).toBe('/leo.png');
      expect(items(list)[1].querySelector('img').getAttribute('alt')).toBe('');
      expect(items(list)[3].querySelector('ds-icon').getAttribute('type')).toBe('search');
      expect(items(list).map(item => item.getAttribute('aria-disabled'))).toEqual([null, null, 'true', null]);
      expect(selected(list)).toEqual(['true', 'false', 'false', 'false']);
      expect(items(list)[0]).toHaveClass('--active');
      expect(items(list).some(item => item.hasAttribute('tabindex'))).toBe(false);
      expect(list).toHaveClasses(['ds-suggestions', '--open']);
    });

    it('two lists have ids of their own, and do not share their state', async () => {
      const page = await renderPage('<ds-suggestions open></ds-suggestions><ds-suggestions open></ds-suggestions>');
      const [first, second] = Array.from(page.body.querySelectorAll('ds-suggestions')) as unknown as Element[];
      first.options = PEOPLE();
      second.options = PEOPLE();
      await waitForChanges();
      first.handleKey(new KeyboardEvent('keydown', { key: 'ArrowDown' }));

      expect(first.listId).not.toBe(second.listId);
      expect([first.active, second.active]).toEqual([1, 0]);
    });

    it('has no option and no active one while it is not open', async () => {
      const { list, events } = await render({ open: false });

      expect(items(list)).toEqual([]);
      expect(list.activeId).toBeNull();
      expect(list.getAttribute('open')).toBeNull();
      expect(events).toEqual([]);
    });

    it('takes its options and labels as JSON in HTML', async () => {
      const page = await renderPage(`<ds-suggestions open label="Tags" show-empty options='[{"label": "css"}]' labels='{"empty": "Rien"}'></ds-suggestions>`);

      expect(labels(page.root)).toEqual(['css']);
      expect(listbox(page.root).getAttribute('aria-label')).toBe('Tags');
      (page.root as unknown as Element).options = '[]';
      await waitForChanges();
      expect(message(page.root)).toBe('Rien');
    });

    it('takes its properties before it is in the page', async () => {
      const page = await renderPage('<div></div>');
      const list = document.createElement('ds-suggestions') as unknown as Element;
      list.options = PEOPLE();
      list.active = 3;
      list.open = true;
      page.body.append(list);
      await waitForChanges();

      expect(labels(list)).toHaveLength(4);
      expect(list.active).toBe(3);
      expect(list.activeId).toBe(`${list.listId}-option-id-zoe`);
    });

    it('shows HTML in data as text', async () => {
      const text = '<img src=x onerror="alert(1)">';
      const { list } = await render({ options: [{ label: text, description: text, highlight: [[0, 4]], icon: '"><b>', image: 'javascript:alert(1)' }] });

      expect(labels(list)).toEqual([text]);
      expect(items(list)[0].querySelector('.ds-suggestions__description').textContent).toBe(text);
      expect(items(list)[0].querySelectorAll('img, ds-icon, b')).toHaveLength(0);
    });

    it('renders its texts of loading and of no result, with a class for each state', async () => {
      const { list } = await render({ options: [] });

      expect(list).toHaveClasses(['ds-suggestions', '--empty', '--blank', '--open']);
      expect(message(list)).toBeUndefined();
      list.showEmpty = true;
      await waitForChanges();
      expect(message(list)).toBe('No suggestions');
      expect(list).not.toHaveClass('--blank');
      list.loading = true;
      await waitForChanges();
      expect(message(list)).toBe('Loading…');
      expect(listbox(list).getAttribute('aria-busy')).toBe('true');
      list.options = PEOPLE();
      await waitForChanges();
      expect(labels(list)).toHaveLength(4);
      expect(message(list)).toBe('Loading…');
      list.loading = false;
      await waitForChanges();
      expect(message(list)).toBeUndefined();
      expect(listbox(list).getAttribute('aria-busy')).toBeNull();
    });
  });

  describe('data', () => {
    it.each([42, {}, 'not json', '{"label": "x"}'])('options %j: an error, and no option', async options => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const { list } = await render({ options });

      expect(items(list)).toEqual([]);
      expect(error).toHaveBeenCalledWith(expect.stringMatching(/^\[ds-suggestions\] options/));
    });

    it.each([undefined, null, '', []])('options %j: no option, and no error', async options => {
      const error = vi.spyOn(console, 'error');
      const { list } = await render({ options });

      expect(items(list)).toEqual([]);
      expect(error).not.toHaveBeenCalled();
    });

    it('skips the options without a text label, and warns once', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      // eslint-disable-next-line no-sparse-arrays
      const built = buildSuggestions([null, 'x', {}, { label: '' }, { label: '  ' }, { label: 7 }, , { label: 'ok' }]);

      expect(built.map(item => item.option.label)).toEqual(['ok']);
      expect(warn.mock.calls).toEqual([['[ds-suggestions] 7 option(s) without a text label skipped']]);
    });

    it('takes an id for the element when it is safe and new, else the position', () => {
      const built = buildSuggestions([{ label: 'a', id: 'u:1' }, { label: 'b', id: 7 }, { label: 'c', id: 'u:1' }, { label: 'd', id: 'a b"<' }, { label: 'e' }]);

      expect(built.map(item => item.suffix)).toEqual(['id-u:1', 'id-7', '2', '3', '4']);
      expect(built.map(item => item.key)).toEqual(['u:1', '7', 'u:1', 'a b"<', null]);
    });

    it('clamps, sorts and merges the ranges of highlight, and keeps characters whole', () => {
      expect(
        getRanges(
          [
            [6, 99],
            [-5, 2],
            [1, 3],
            [3, 4],
            [5, 5],
            [9, 7],
          ],
          'abcdefgh',
        ).ranges,
      ).toEqual([
        [0, 4],
        [6, 8],
      ]);
      expect(getRanges([[1.9, 2.5]], 'abc')).toEqual({ ranges: [[1, 2]], isValid: true });
      expect(getRanges([[1, Infinity]], 'abc').ranges).toEqual([[1, 3]]);
      // An emoji is two indexes: a range in the middle takes both.
      expect(getRanges([[2, 3]], 'a😀b').ranges).toEqual([[1, 3]]);
      expect(getRanges(undefined, 'abc')).toEqual({ ranges: [], isValid: true });
      for (const highlight of ['0-1', [0, 1], [[0]], [['0', 1]], [[NaN, 1]], [null]]) {
        expect(getRanges(highlight, 'abc')).toEqual({ ranges: [], isValid: false });
      }
      expect(
        getLabelParts('abcde', [
          [1, 2],
          [4, 5],
        ]),
      ).toEqual([
        { text: 'a', isMarked: false },
        { text: 'b', isMarked: true },
        { text: 'cd', isMarked: false },
        { text: 'e', isMarked: true },
      ]);
    });

    it('warns once of bad ranges', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      buildSuggestions([
        { label: 'a', highlight: 'x' },
        { label: 'b', highlight: [[0]] },
      ]);

      expect(warn.mock.calls).toEqual([['[ds-suggestions] 2 option(s) with a bad highlight: it takes [start, end] pairs of numbers']]);
    });
  });

  describe('active option', () => {
    it('is the first enabled one, kept by id when the options change, else the first one', async () => {
      const { list, events } = await render();
      list.active = 3;
      await waitForChanges();

      list.options = [
        { id: 'ann', label: 'Ann' },
        { id: 'zoe', label: 'Zoé' },
      ];
      await waitForChanges();
      expect([list.active, list.activeId]).toEqual([1, `${list.listId}-option-id-zoe`]);
      expect(selected(list)).toEqual(['false', 'true']);

      list.options = [
        { id: 'x', label: 'X', disabled: true },
        { id: 'ann', label: 'Ann' },
      ];
      await waitForChanges();
      expect(list.active).toBe(1);
      expect(changes(events)).toEqual([
        ['lea', 0],
        ['zoe', 3],
        ['zoe', 1],
        ['ann', 1],
      ]);
    });

    it('is kept by its object without an id', async () => {
      const [a, b] = [{ label: 'a' }, { label: 'b' }];
      const { list } = await render({ options: [a, b] });
      list.active = 1;
      list.options = [{ label: 'c' }, a, b];
      await waitForChanges();

      expect(list.active).toBe(2);
    });

    it('emits no event for the same options given again', async () => {
      const { list, events } = await render();
      list.options = PEOPLE();
      await waitForChanges();

      expect(changes(events)).toEqual([['lea', 0]]);
    });

    it('is none without auto-activate, until a key; and none for a disabled or missing position', async () => {
      const { list, events } = await render({ autoActivate: false });
      expect([list.active, list.activeId, events]).toEqual([-1, null, []]);

      press(list, 'ArrowUp');
      expect(list.active).toBe(3);
      list.active = 2;
      expect(list.active).toBe(-1);
      expect(selected(list)).toEqual(['false', 'false', 'false', 'false']);
      list.active = 99;
      expect(list.active).toBe(-1);
      press(list, 'ArrowDown');
      expect(list.active).toBe(0);
    });

    it('emits activeChange with the option, its position and the id of its element; none once closed', async () => {
      const { list, events } = await render();
      const id = list.activeId;
      list.open = false;

      expect(details(events, 'activeChange')).toEqual([
        { option: expect.objectContaining({ id: 'lea' }), index: 0, id },
        { option: null, index: -1, id: null },
      ]);
      expect([list.active, list.activeId]).toEqual([-1, null]);
      list.open = true;
      await waitForChanges();
      expect([list.active, list.activeId]).toEqual([0, id]);
      expect(selected(list)).toEqual(['true', 'false', 'false', 'false']);
    });

    it('is none while closed, and the first enabled one at the opening, whatever the options set meanwhile', async () => {
      const { list } = await render({ open: false });
      const ZED = { id: 'zed', label: 'Zed' };
      list.options = [ZED, { id: 'yan', label: 'Yan' }, ...PEOPLE()];
      list.open = true;
      await waitForChanges();
      expect(list.active).toBe(0);

      list.active = 3;
      list.open = false;
      list.options = PEOPLE();
      list.options = [ZED, ...PEOPLE()];
      expect([list.active, list.activeId]).toEqual([-1, null]);
      list.open = true;
      await waitForChanges();
      expect(list.active).toBe(0);
    });

    it('first() after options makes the first enabled one active, with one activeChange, also when the first is disabled', async () => {
      const { list, events } = await render();
      list.active = 3;
      events.length = 0;
      list.options = [
        { id: 'x', label: 'X', disabled: true },
        { id: 'ann', label: 'Ann' },
        { id: 'zoe', label: 'Zoé' },
      ];
      await list.first();
      await waitForChanges();

      expect(changes(events)).toEqual([['ann', 1]]);
      expect(press(list, 'Enter').taken).toBe(true);
    });

    it('gives each element the id and the state of its option when the options move, and a new image to a new one', async () => {
      const { list } = await render();
      const [lea, , max] = PEOPLE();
      const image = items(list)[1].querySelector('img');
      list.options = [max, { id: 'ann', label: 'Ann', image: '/ann.png' }, lea];
      await waitForChanges();

      expect(items(list).map(item => item.id)).toEqual(['max', 'ann', 'lea'].map(id => `${list.listId}-option-id-${id}`));
      expect(items(list).map(item => item.getAttribute('aria-disabled'))).toEqual(['true', null, null]);
      expect(selected(list)).toEqual(['false', 'false', 'true']);
      expect(items(list).map(item => item.classList.contains('--active'))).toEqual([false, false, true]);
      expect(items(list)[1].querySelector('img')).not.toBe(image);
      expect(items(list)[1].querySelector('img').getAttribute('src')).toBe('/ann.png');
    });

    it('next, previous, first, last and choose', async () => {
      const { list, events } = await render();
      await list.next();
      await list.next();
      expect(list.active).toBe(3);
      await list.next();
      expect(list.active).toBe(3);
      await list.previous();
      expect(list.active).toBe(1);
      await list.first();
      expect(list.active).toBe(0);
      await list.last();
      expect(list.active).toBe(3);
      expect(await list.choose()).toBe(true);
      expect(await list.choose(1)).toBe(true);
      expect(await list.choose(2)).toBe(false);
      list.open = false;
      expect(await list.choose(0)).toBe(false);
      expect(chosen(events)).toEqual([
        ['zoe', 3, 'method'],
        ['leo', 1, 'method'],
      ]);
    });
  });

  describe('handleKey', () => {
    it('moves with the arrows over the enabled options, stopping at the ends', async () => {
      const { list } = await render();
      const at = (key: string) => ({ ...press(list, key), active: list.active });

      expect(at('ArrowUp')).toEqual({ taken: true, prevented: true, stopped: false, active: 0 });
      expect(at('ArrowDown').active).toBe(1);
      // Max is disabled.
      expect(at('ArrowDown').active).toBe(3);
      expect(at('ArrowDown')).toMatchObject({ taken: true, active: 3 });
      expect(at('ArrowUp').active).toBe(1);
      expect(selected(list)).toEqual(['false', 'true', 'false', 'false']);
    });

    it('moves by 10 with Page Down and Page Up', async () => {
      const { list } = await render({ options: Array.from({ length: 25 }, (_, index) => ({ label: `Option ${index}` })) });

      press(list, 'PageDown');
      expect(list.active).toBe(10);
      press(list, 'PageDown');
      press(list, 'PageDown');
      expect(list.active).toBe(24);
      press(list, 'PageUp');
      expect(list.active).toBe(14);
    });

    it('chooses with Enter, once for a key held down; emits the object of the options', async () => {
      const options = PEOPLE();
      const { list, events } = await render({ options });

      expect(press(list, 'Enter')).toEqual({ taken: true, prevented: true, stopped: false });
      expect(press(list, 'Enter', { repeat: true }).taken).toBe(true);
      expect(chosen(events)).toEqual([['lea', 0, 'key']]);
      expect(details<DSSuggestionsSelectedDetail>(events, 'optionSelected')[0].option).toBe(options[0]);
      expect(list.open).toBe(true);
    });

    it('chooses with Tab only with tab-chooses', async () => {
      const { list, events } = await render();

      expect(press(list, 'Tab')).toEqual({ taken: false, prevented: false, stopped: false });
      list.tabChooses = true;
      expect(press(list, 'Tab')).toEqual({ taken: true, prevented: true, stopped: false });
      expect(chosen(events)).toEqual([['lea', 0, 'key']]);
    });

    it('takes Escape, which goes no further and emits suggestionsDismiss', async () => {
      const { list, events } = await render();

      expect(press(list, 'Escape')).toEqual({ taken: true, prevented: true, stopped: true });
      expect(events.map(([type]) => type)).toEqual(['activeChange', 'suggestionsDismiss']);
      expect(list.open).toBe(true);
    });

    const KEYS = ['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Enter', 'Tab', 'Escape'];
    const NOTHING = { taken: false, prevented: false, stopped: false };

    it.each([
      ['composing', { isComposing: true }],
      ['the key code of an input method', { keyCode: 229 }],
      ['Shift', { shiftKey: true }],
      ['Control', { ctrlKey: true }],
      ['Alt', { altKey: true }],
      ['Meta', { metaKey: true }],
    ])('takes no key with %s', async (_, init) => {
      const { list, events } = await render({ tabChooses: true });

      expect(KEYS.map(key => press(list, key, init))).toEqual(KEYS.map(() => NOTHING));
      expect(list.active).toBe(0);
      expect(events.map(([type]) => type)).toEqual(['activeChange']);
    });

    it('takes no key while closed, hidden, out of the page or with nothing to show', async () => {
      const { list } = await render({ tabChooses: true });
      const none = () => expect(KEYS.map(key => press(list, key))).toEqual(KEYS.map(() => NOTHING));

      list.open = false;
      none();
      list.open = true;
      list.hidden = true;
      none();
      list.hidden = false;
      list.options = [];
      none();
      list.options = PEOPLE();
      list.remove();
      none();
    });

    it('takes only Escape with no option but a text to show, and leaves Home, End and the characters', async () => {
      const { list } = await render({ options: [], loading: true, tabChooses: true });

      expect(KEYS.filter(key => press(list, key).taken)).toEqual(['Escape']);
      list.loading = false;
      list.options = PEOPLE();
      expect(['Home', 'End', 'ArrowLeft', 'a', ' '].filter(key => press(list, key).taken)).toEqual([]);
    });

    it('takes no Enter nor Tab without an active option', async () => {
      const { list, events } = await render({ autoActivate: false, tabChooses: true });

      expect([press(list, 'Enter'), press(list, 'Tab')]).toEqual([NOTHING, NOTHING]);
      expect(events).toEqual([]);
    });

    it('acts on the new options before they are rendered', async () => {
      const { list, events } = await render();
      list.options = [
        { id: 'a', label: 'A' },
        { id: 'b', label: 'B' },
      ];
      press(list, 'ArrowDown');
      press(list, 'Enter');
      await waitForChanges();

      expect(chosen(events)).toEqual([['b', 1, 'key']]);
      expect(selected(list)).toEqual(['false', 'true']);
      expect(changes(events)).toEqual([
        ['lea', 0],
        ['b', 1],
      ]);
    });
  });

  describe('pointer', () => {
    const move = (target: EventTarget, x: number, pointerType = 'mouse') => {
      const event = new Event('pointermove', { bubbles: true });
      Object.assign(event, { clientX: x, clientY: 0, pointerType });
      target.dispatchEvent(event);
    };
    const click = (target: EventTarget) => target.dispatchEvent(new Event('click', { bubbles: true }));

    it('makes the option it moves over active, not a disabled one, nor under a still pointer or a finger', async () => {
      const { list } = await render();

      move(items(list)[1].querySelector('.ds-suggestions__label'), 1);
      expect(list.active).toBe(1);
      move(items(list)[2], 2);
      expect(list.active).toBe(1);
      move(items(list)[3], 2);
      expect(list.active).toBe(1);
      move(items(list)[3], 3, 'touch');
      expect(list.active).toBe(1);
    });

    it('chooses the option clicked, not a disabled one', async () => {
      const { list, events } = await render();

      click(items(list)[1]);
      click(items(list)[2]);
      click(listbox(list));
      expect(chosen(events)).toEqual([['leo', 1, 'pointer']]);
    });

    it('ignores the pointer while new options are not rendered, and a click on an option that changed since the press', async () => {
      const { list, events } = await render();
      const [first, second] = items(list);
      list.options = [{ id: 'new', label: 'New' }, ...PEOPLE()];
      move(first, 5);
      click(second);
      expect([list.active, chosen(events)]).toEqual([1, []]);
      await waitForChanges();

      const press = (target: EventTarget) => target.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      const release = (target: EventTarget) => target.dispatchEvent(Object.assign(new Event('click', { bubbles: true }), { detail: 1 }));
      press(items(list)[1]);
      list.options = PEOPLE();
      await waitForChanges();
      release(items(list)[1]);
      expect(chosen(events)).toEqual([]);

      // The same options, read again: the one pressed is still under the pointer.
      press(items(list)[1]);
      list.options = PEOPLE();
      await waitForChanges();
      release(items(list)[1]);
      expect(chosen(events)).toEqual([['leo', 1, 'pointer']]);
    });

    it('a mouse down does not take the focus', async () => {
      const { list } = await render();
      const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
      items(list)[0].dispatchEvent(event);

      expect(event.defaultPrevented).toBe(true);
    });
  });

  describe('announcements', () => {
    const settle = () => wait(DS_SUGGESTIONS_ANNOUNCE_DELAY + 50);

    it('tells the number of options once it stops changing, in the plural forms', async () => {
      const { list } = await render();

      expect(list.querySelector('.ds-suggestions__status').getAttribute('aria-live')).toBe('polite');
      expect(status(list)).toBe('');
      list.options = PEOPLE().slice(0, 1);
      await waitForChanges();
      await settle();
      expect(status(list)).toBe('1 suggestion');
      list.options = PEOPLE();
      await waitForChanges();
      expect(status(list)).toBe('1 suggestion');
      await settle();
      expect(status(list)).toBe('4 suggestions');
    });

    it('tells the loading and no result, from the labels', async () => {
      const { list } = await render({ options: [], loading: true, showEmpty: true, labels: { loading: 'Chargement', empty: 'Rien' } });

      await settle();
      expect(status(list)).toBe('Chargement');
      list.loading = false;
      await waitForChanges();
      await settle();
      expect(status(list)).toBe('Rien');
    });

    it('tells nothing while closed or with nothing to show', async () => {
      const { list } = await render();

      list.open = false;
      await settle();
      expect(status(list)).toBe('');
      list.open = true;
      await waitForChanges();
      await settle();
      expect(status(list)).toBe('4 suggestions');
      list.open = false;
      expect(status(list)).toBe('');
      list.open = true;
      list.options = [];
      await waitForChanges();
      await settle();
      expect(status(list)).toBe('');
    });
  });

  describe('placement', () => {
    const input: PlacementInput = {
      anchor: { top: 100, bottom: 120, left: 200, right: 210 },
      viewport: { top: 0, left: 0, right: 800, bottom: 600 },
      width: 300,
      height: 200,
      gap: 4,
    };
    const place = (changes: Partial<PlacementInput>) => computePlacement({ ...input, ...changes });

    it('goes below the anchor, at its start', () => {
      expect(place({})).toEqual({ side: 'below', top: 124, left: 200, maxHeight: 472, maxWidth: 792 });
    });

    it('goes above when it does not fit below and there is more room above', () => {
      expect(place({ anchor: { top: 500, bottom: 520, left: 200, right: 210 } })).toMatchObject({ side: 'above', top: 296, maxHeight: 492 });
      // Not enough room either side: the larger one, and a height to scroll in.
      expect(place({ height: 900, anchor: { top: 350, bottom: 370, left: 0, right: 0 } })).toMatchObject({ side: 'above', top: 4, maxHeight: 342 });
      expect(place({ height: 900, anchor: { top: 200, bottom: 220, left: 0, right: 0 } })).toMatchObject({ side: 'below', top: 224, maxHeight: 372 });
    });

    it('stays within the visual viewport', () => {
      const viewport = { top: 50, left: 20, right: 380, bottom: 350 };

      expect(place({ viewport })).toMatchObject({ side: 'below', top: 124, left: 76, maxHeight: 222 });
      expect(place({ viewport, anchor: { top: 300, bottom: 320, left: 0, right: 0 } })).toMatchObject({ side: 'above', top: 96, left: 24 });
      expect(place({ viewport, width: 900 })).toMatchObject({ left: 24, maxWidth: 352 });
    });

    it('stays above the bottom limit', () => {
      expect(place({ bottom: 250 })).toMatchObject({ side: 'below', maxHeight: 122 });
      expect(place({ anchor: { top: 300, bottom: 320, left: 0, right: 0 }, bottom: 400 })).toMatchObject({ side: 'above', top: 96 });
      expect(place({ bottom: 2000 })).toMatchObject({ maxHeight: 472 });
      expect(place({ bottom: null })).toMatchObject({ maxHeight: 472 });
    });

    it('aligns to the right edge of the anchor from right to left, clamped', () => {
      expect(place({ rtl: true, anchor: { top: 100, bottom: 120, left: 500, right: 510 } }).left).toBe(210);
      expect(place({ rtl: true }).left).toBe(4);
      expect(place({ anchor: { top: 100, bottom: 120, left: 700, right: 700 } }).left).toBe(496);
    });

    it('keeps an anchor out of the viewport at the edge', () => {
      expect(place({ anchor: { top: -100, bottom: -80, left: 0, right: 0 } }).top).toBe(4);
      expect(place({ anchor: { top: 900, bottom: 920, left: 0, right: 0 } }).top).toBe(396);
      expect(place({ bottom: 0 }).maxHeight).toBe(0);
    });

    /** The simulated DOM has no visual viewport: one with its events. */
    const viewport = () => {
      const listeners = new Map<string, Set<() => void>>();
      const fake = {
        offsetTop: 0,
        offsetLeft: 0,
        width: 800,
        height: 600,
        addEventListener: (type: string, listener: () => void) => listeners.set(type, (listeners.get(type) ?? new Set()).add(listener)),
        removeEventListener: (type: string, listener: () => void) => listeners.get(type)?.delete(listener),
        dispatchEvent: ({ type }: { type: string }) => listeners.get(type)?.forEach(listener => (listener as (event: unknown) => void)({ type })),
      };
      vi.stubGlobal('visualViewport', fake);
      return fake;
    };
    const anchorAt = (top: number) => ({ top, bottom: top + 20, left: 100 });
    const size = (list: HTMLElement) => Object.defineProperties(list, { offsetWidth: { value: 300, configurable: true }, offsetHeight: { value: 200, configurable: true } });

    it('place() sets the position and the side, and null gives the list back', async () => {
      viewport();
      const { list } = await render();
      size(list);

      await list.place(anchorAt(100), { gap: 10 });
      expect([list.style.top, list.style.left, list.style.maxHeight]).toEqual(['130px', '100px', 'min(460px, var(--ds-suggestions-max-height, 20rem))']);
      expect(list).toHaveClasses(['ds-suggestions', '--open', '--placed', '--below']);
      await list.place(anchorAt(500), { gap: 10, bottom: () => 580 });
      expect([list.style.top, list.classList.contains('--above')]).toEqual(['290px', true]);
      await list.place(null);
      expect([list.style.top, list.style.maxHeight, list.classList.contains('--placed')]).toEqual(['', '', false]);
    });

    it('does not move without place()', async () => {
      const add = vi.spyOn(window, 'addEventListener');
      const { list } = await render();

      expect(list.getAttribute('style')).toBeFalsy();
      expect(add.mock.calls.map(([type]) => type)).not.toContain('scroll');
    });

    it('follows a function on scroll, resize and the visual viewport, once per frame, while open and in the page', async () => {
      const visual = viewport();
      const { page, list } = await render({ open: false });
      size(list);
      let top = 100;
      const anchor = vi.fn(() => anchorAt(top));
      const add = vi.spyOn(window, 'addEventListener');
      const remove = vi.spyOn(window, 'removeEventListener');

      await list.place(anchor, { gap: 0 });
      expect([anchor.mock.calls.length, add.mock.calls.length]).toEqual([0, 0]);
      list.open = true;
      await waitForChanges();
      expect(list.style.top).toBe('120px');
      expect(add.mock.calls.map(([type]) => type)).toEqual(['scroll', 'resize']);

      for (const [target, type] of [
        [window, 'scroll'],
        [window, 'resize'],
        [visual, 'resize'],
        [visual, 'scroll'],
      ] as [{ dispatchEvent: (event: globalThis.Event) => unknown }, string][]) {
        anchor.mockClear();
        top += 10;
        target.dispatchEvent(new Event(type));
        target.dispatchEvent(new Event(type));
        await waitForChanges();
        expect([type, anchor.mock.calls.length, list.style.top]).toEqual([type, 1, `${top + 20}px`]);
      }

      list.open = false;
      expect(remove.mock.calls.map(([type]) => type)).toEqual(['scroll', 'resize']);
      anchor.mockClear();
      visual.dispatchEvent(new Event('resize'));
      await waitForChanges();
      expect(anchor).not.toHaveBeenCalled();

      list.open = true;
      await waitForChanges();
      list.remove();
      await waitForChanges();
      anchor.mockClear();
      visual.dispatchEvent(new Event('resize'));
      await waitForChanges();
      expect(anchor).not.toHaveBeenCalled();
      page.body.append(list);
      await waitForChanges();
      expect(anchor).toHaveBeenCalled();
    });

    it('stays where it is when the anchor gives nothing, a bad rectangle or an error', async () => {
      viewport();
      const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const { list } = await render();
      size(list);
      await list.place(anchorAt(100), { gap: 0 });

      for (const anchor of [() => null, () => ({ top: NaN, bottom: 0, left: 0 })]) {
        await list.place(anchor, { gap: 0 });
        expect(list.style.top).toBe('120px');
      }
      await list.place(() => {
        throw new Error('gone');
      });
      expect(list.style.top).toBe('120px');
      expect(error).toHaveBeenCalledWith('[ds-suggestions] a function given to place() failed', expect.any(Error));
    });

    it('does not show a list not placed yet until the anchor gives a rectangle: no active option, no key', async () => {
      viewport();
      const { list, events } = await render({ open: false });
      size(list);
      let rect: ReturnType<typeof anchorAt> | null = null;
      await list.place(() => rect, { gap: 0 });
      list.open = true;
      await waitForChanges();
      expect(list.classList.contains('--unplaced')).toBe(true);
      expect([list.activeId, changes(events)]).toEqual([null, []]);
      expect([press(list, 'Enter').taken, press(list, 'Escape').taken]).toEqual([false, false]);

      rect = anchorAt(100);
      window.dispatchEvent(new Event('resize'));
      await waitForChanges();
      expect([list.classList.contains('--unplaced'), list.style.top, changes(events)]).toEqual([false, '120px', [['lea', 0]]]);

      // Each opening is placed anew, and null gives the list back to the page.
      list.open = false;
      rect = null;
      list.open = true;
      await waitForChanges();
      expect([list.classList.contains('--unplaced'), list.style.top]).toEqual([true, '']);
      await list.place(null);
      expect([list.classList.contains('--unplaced'), list.activeId]).toEqual([false, `${list.listId}-option-id-lea`]);
    });

    it('reports a function that throws once, not at each call', async () => {
      viewport();
      const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const { list } = await render();
      const fail = () => {
        throw new Error('gone');
      };
      await list.place(fail);
      window.dispatchEvent(new Event('resize'));
      await waitForChanges();
      await list.place(fail);

      expect(error).toHaveBeenCalledTimes(1);
    });
  });
});
