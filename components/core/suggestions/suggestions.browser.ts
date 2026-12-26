import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { accessibleNode, focused, mount, mouse, nextFrame, setForcedColors, setTouchScreen, touch } from '../../../test/helpers/browser';
import { wait } from '../../../test/helpers/page';

type Option = { id?: string; label: string; description?: string; image?: string; disabled?: boolean; highlight?: [number, number][] };
type Rect = { top: number; bottom: number; left: number; right?: number };
type List = HTMLElement & {
  componentOnReady: () => Promise<unknown>;
  options: Option[];
  open: boolean;
  loading: boolean;
  showEmpty: boolean;
  active: number;
  activeId: string | null;
  listId: string;
  handleKey: (event: KeyboardEvent) => boolean;
  place: (anchor: Rect | (() => Rect | null) | null, options?: { gap?: number; bottom?: number | (() => number) }) => Promise<void>;
};

const PEOPLE = (): Option[] => [
  { id: 'lea', label: 'Léa Martin', description: 'Design', highlight: [[0, 2]] },
  { id: 'leo', label: 'Léo Petit', description: 'Support' },
  { id: 'max', label: 'Max', disabled: true },
  { id: 'zoe', label: 'Zoé' },
];
const many = (count: number): Option[] => Array.from({ length: count }, (_, index) => ({ id: `n${index}`, label: `Name ${index}`, description: `Team ${index}` }));

const settle = async () => {
  await nextFrame();
  await nextFrame();
};

/** The page of an application: it forwards the keys of its field, points it to the active option, and inserts the choice. */
const connect = (field: HTMLElement, list: List) => {
  const chosen: string[] = [];
  field.setAttribute('aria-controls', list.listId);
  field.addEventListener('keydown', event => {
    if (list.handleKey(event)) {
      event.stopPropagation();
    }
  });
  list.addEventListener('activeChange', (event: CustomEvent) => {
    if (event.detail.id) {
      field.setAttribute('aria-activedescendant', event.detail.id);
    } else {
      field.removeAttribute('aria-activedescendant');
    }
  });
  list.addEventListener('optionSelected', (event: CustomEvent) => chosen.push(`${event.detail.option.id} ${event.detail.source}`));
  list.addEventListener('suggestionsDismiss', () => (list.open = false));
  return chosen;
};

const FIELDS = {
  input: '<input role="combobox" aria-expanded="true" aria-label="Person">',
  contenteditable: '<div contenteditable="true" role="textbox" aria-label="Text">Hello @</div>',
};

/** A field, then the list, as the page of the tests; the field has the focus. */
const setup = async (options: Option[] = PEOPLE(), field = FIELDS.input, wrapper = '') => {
  await mount(`<div style="width: 360px; ${wrapper}">${field}<ds-suggestions></ds-suggestions></div>`);
  const list = document.querySelector('ds-suggestions') as unknown as List;
  const input = document.querySelector<HTMLElement>('input, [contenteditable]');
  const chosen = connect(input, list);
  list.options = options;
  list.open = true;
  input.focus();
  await settle();
  return { list, input, chosen };
};

const option = (index: number) => document.querySelectorAll<HTMLElement>('.ds-suggestions__option')[index];
const listbox = () => document.querySelector<HTMLElement>('.ds-suggestions__list');
const status = () => document.querySelector('.ds-suggestions__status').textContent;
const boxOf = (element: Element) => element.getBoundingClientRect();
const center = (element: Element) => {
  const box = boxOf(element);
  return [box.left + box.width / 2, box.top + box.height / 2] as const;
};
/** Whether an element is inside the part of the list that is shown. */
const isInList = (element: Element) => boxOf(element).top >= boxOf(listbox()).top - 1 && boxOf(element).bottom <= boxOf(listbox()).bottom + 1;
/** A finger that taps an element. */
const tap = async (element: Element) => {
  await touch.start(...center(element));
  await touch.end();
  await wait(50);
};

describe('ds-suggestions in a browser', () => {
  afterEach(() => setTouchScreen(false));

  // The first test of the file: the component is not loaded yet when its properties are set.
  it('takes its properties and place() from a page that creates it before the component is loaded', async () => {
    const list = document.createElement('ds-suggestions') as unknown as List;
    list.options = PEOPLE();
    list.active = 3;
    list.open = true;
    expect(list.handleKey).toBeUndefined();
    document.body.append(list);
    const placed = list.place({ top: 100, bottom: 120, left: 100 });
    await customElements.whenDefined('ds-suggestions');
    await list.componentOnReady();
    await placed;
    await settle();

    expect([list.active, list.activeId]).toEqual([3, option(3).id]);
    expect([option(3).getAttribute('aria-selected'), boxOf(list).top]).toEqual(['true', 124]);
    expect(list.handleKey(new KeyboardEvent('keydown', { key: 'ArrowUp' }))).toBe(true);
    expect(list.active).toBe(1);
  });

  it('a named listbox of options with their states, a polite live region, and no Tab stop', async () => {
    const { input } = await setup();

    expect(await accessibleNode('.ds-suggestions__list')).toMatchObject({ role: 'listbox', name: 'Suggestions' });
    expect(await accessibleNode('.ds-suggestions__option.--active')).toMatchObject({ role: 'option', name: 'Léa Martin Design', properties: { selected: true } });
    expect(await accessibleNode('.ds-suggestions__option.--disabled')).toMatchObject({ role: 'option', properties: { disabled: true } });
    expect(await accessibleNode('.ds-suggestions__status')).toMatchObject({ properties: { live: 'polite', atomic: true } });
    expect([boxOf(document.querySelector('.ds-suggestions__status')).width, boxOf(document.querySelector('.ds-suggestions__status')).height]).toEqual([1, 1]);
    await userEvent.tab();
    expect(focused()).not.toBe(input);
    expect(document.querySelector('ds-suggestions').contains(focused())).toBe(false);
  });

  it('the keys of the field move and choose; aria-activedescendant follows; Home and End stay in the field', async () => {
    const { list, input, chosen } = await setup();
    await userEvent.keyboard('abc');

    expect(input.getAttribute('aria-activedescendant')).toBe(option(0).id);
    await userEvent.keyboard('{ArrowDown}{ArrowDown}');
    expect(input.getAttribute('aria-activedescendant')).toBe(option(3).id);
    expect(document.getElementById(input.getAttribute('aria-activedescendant')).textContent).toBe('Zoé');
    await userEvent.keyboard('{ArrowDown}{ArrowUp}{Enter}');
    expect(chosen).toEqual(['leo key']);
    await userEvent.keyboard('{Home}x{End}y');
    expect((input as HTMLInputElement).value).toBe('xabcy');
    await userEvent.keyboard('{Escape}');
    expect(list.open).toBe(false);
    await settle();
    expect([getComputedStyle(list).display, input.hasAttribute('aria-activedescendant'), focused()]).toEqual(['none', false, input]);
  });

  describe.each(Object.entries(FIELDS))('with the focus in %s', (_, field) => {
    it('a click chooses, and the focus and the caret stay', async () => {
      const { input, chosen } = await setup(PEOPLE(), field);
      const selection = () => [window.getSelection().anchorNode, window.getSelection().anchorOffset];
      if (input.isContentEditable) {
        window.getSelection().collapse(input.firstChild, 3);
      }
      const caret = selection();

      await userEvent.click(option(1));
      expect([chosen, focused(), selection()]).toEqual([['leo pointer'], input, caret]);
      // A disabled option, and the box around the options.
      await userEvent.click(option(2), { force: true });
      await userEvent.click(document.querySelector('ds-suggestions'), { position: { x: 3, y: 2 } });
      expect([chosen, focused()]).toEqual([['leo pointer'], input]);
    });

    it('a tap on a touch screen chooses, and the focus stays', async () => {
      await setTouchScreen(true);
      const { input, chosen } = await setup(PEOPLE(), field);
      expect(matchMedia('(pointer: coarse)').matches).toBe(true);
      let blurs = 0;
      input.addEventListener('blur', () => blurs++);

      await tap(option(1).querySelector('.ds-suggestions__label'));
      await expect.poll(() => chosen).toEqual(['leo pointer']);
      expect([focused(), blurs]).toEqual([input, 0]);
      // The same tap elsewhere takes the focus: the list is what keeps it.
      document.body.insertAdjacentHTML('beforeend', '<button style="height: 48px; width: 120px">Other</button>');
      await tap(document.querySelector('button'));
      await expect.poll(() => blurs).toBe(1);
    });
  });

  it('a swipe scrolls the list and chooses nothing', async () => {
    await setTouchScreen(true);
    const { input, chosen } = await setup(many(50));
    const [x, y] = center(option(3));

    await touch.start(x, y);
    for (let step = 1; step <= 5; step++) {
      await touch.move(x, y - step * 30);
    }
    await touch.end();
    await expect.poll(() => listbox().scrollTop).toBeGreaterThan(50);
    await wait(100);
    expect([chosen, focused(), window.scrollY]).toEqual([[], input, 0]);
  });

  it('the pointer that moves makes the option active; a list that scrolls under it does not', async () => {
    const { list } = await setup(many(50));

    await mouse.move(...center(option(3)));
    await expect.poll(() => list.active).toBe(3);
    await userEvent.keyboard('{PageDown}{PageDown}');
    await wait(100);
    expect(list.active).toBe(23);
    const under = document.elementFromPoint(boxOf(listbox()).left + 20, boxOf(listbox()).top + 100).closest('.ds-suggestions__option') as HTMLElement;
    await mouse.move(...center(under));
    await expect.poll(() => option(list.active)).toBe(under);
  });

  it('keeps the active option in view, scrolling the list and not the page', async () => {
    const { list } = await setup(many(50), FIELDS.input, 'margin-bottom: 2000px');

    expect(listbox().scrollHeight).toBeGreaterThan(listbox().clientHeight);
    expect(boxOf(list).height).toBeLessThanOrEqual(320);
    for (let press = 0; press < 3; press++) {
      await userEvent.keyboard('{PageDown}');
      expect(isInList(option(list.active))).toBe(true);
    }
    await userEvent.keyboard('{PageUp}{PageUp}{ArrowUp}');
    expect(isInList(option(list.active))).toBe(true);
    list.active = 49;
    expect(isInList(option(49))).toBe(true);
    list.active = 0;
    expect([listbox().scrollTop, window.scrollY]).toEqual([0, 0]);
  });

  it('tells the number of suggestions in a live region, once it stops changing', async () => {
    const { list } = await setup();

    await expect.poll(status, { timeout: 3000 }).toBe('4 suggestions');
    list.options = PEOPLE().slice(0, 1);
    list.options = PEOPLE().slice(0, 2);
    await settle();
    expect(status()).toBe('4 suggestions');
    await expect.poll(status, { timeout: 3000 }).toBe('2 suggestions');
    list.open = false;
    expect(status()).toBe('');
  });

  it('shows HTML in the data as text', async () => {
    const text = '<img src=x onerror="window.dsInjected = true">';
    await setup([{ id: 'x', label: text, description: '<b>bold</b>', image: 'javascript:alert(1)', highlight: [[0, 4]] }]);

    expect(option(0).querySelector('.ds-suggestions__label').textContent).toBe(text);
    expect(option(0).querySelector('.ds-suggestions__description').textContent).toBe('<b>bold</b>');
    expect(option(0).querySelectorAll('img, b')).toHaveLength(0);
    expect((window as unknown as { dsInjected?: boolean }).dsInjected).toBeUndefined();
  });

  it('works when the page creates it, moves it, removes it while open and puts it back', async () => {
    document.body.innerHTML = '<input aria-label="Tag"><div id="here"></div><div id="there"></div>';
    const list = document.createElement('ds-suggestions') as unknown as List;
    list.options = PEOPLE();
    list.open = true;
    document.querySelector('#here').append(list);
    await customElements.whenDefined('ds-suggestions');
    await list.componentOnReady();
    await settle();
    const changes: (string | null)[] = [];
    list.addEventListener('activeChange', (event: CustomEvent) => changes.push(event.detail.id));
    const id = list.activeId;
    expect(list.querySelector('.--active').id).toBe(id);

    document.querySelector('#there').append(list);
    await settle();
    expect([list.activeId, list.handleKey(new KeyboardEvent('keydown', { key: 'ArrowDown' }))]).toEqual([id, true]);
    list.remove();
    await settle();
    expect([list.activeId, changes.at(-1), list.handleKey(new KeyboardEvent('keydown', { key: 'ArrowDown' }))]).toEqual([null, null, false]);
    document.querySelector('#here').append(list);
    await settle();
    expect([list.activeId, changes.at(-1)]).toEqual([list.querySelector('.--active').id, list.activeId]);
  });

  it('renders 1,000 options and moves through them, changing two elements at a time', async () => {
    const start = performance.now();
    const { list } = await setup(many(1000));
    expect(document.querySelectorAll('.ds-suggestions__option')).toHaveLength(1000);
    expect(performance.now() - start).toBeLessThan(5000);

    const changed = new Set<Node>();
    const observer = new MutationObserver(records => records.forEach(record => changed.add(record.target)));
    observer.observe(listbox(), { subtree: true, attributes: true, childList: true, characterData: true });
    await userEvent.keyboard('{ArrowDown}');
    await settle();
    expect([...changed]).toEqual([option(0), option(1)]);
    observer.disconnect();

    const moves = performance.now();
    for (let press = 0; press < 100; press++) {
      list.handleKey(new KeyboardEvent('keydown', { key: 'PageDown' }));
    }
    expect([list.active, performance.now() - moves < 1000]).toEqual([999, true]);
    expect(isInList(option(999))).toBe(true);

    for (let count = 0; count < 20; count++) {
      list.options = many(20 + count);
      await nextFrame();
    }
    await settle();
    expect(document.querySelectorAll('.ds-suggestions__option')).toHaveLength(39);
  });

  it('renders options with new ids in linear time', { timeout: 30000 }, async () => {
    const { list } = await setup(many(16000));
    const renamed = many(16000).map(item => ({ ...item, id: `new-${item.id}` }));

    const start = performance.now();
    list.options = renamed;
    while (!option(15999).id.endsWith('new-n15999')) {
      await nextFrame();
    }
    // A diff by id takes more than 5 s here, one by position about 0.1 s.
    expect(performance.now() - start).toBeLessThan(2000);
  });

  it('keeps the scroll of the user when options are appended, and the active option in view when the list gets shorter', async () => {
    const { list } = await setup(many(50));

    listbox().scrollTop = 500;
    list.options = many(80);
    await settle();
    expect([list.active, listbox().scrollTop]).toEqual([0, 500]);
    // Other options: the first one is active, and shown.
    const others = many(80).map(item => ({ ...item, id: `other-${item.id}` }));
    list.options = others;
    await settle();
    expect(listbox().scrollTop).toBe(0);

    let bottom = 800;
    await list.place({ top: 100, bottom: 120, left: 100 }, { bottom: () => bottom });
    list.active = 4;
    // Rendered before the list gets shorter: place() alone keeps it in view then.
    await settle();
    expect(isInList(option(4))).toBe(true);
    bottom = 250;
    window.dispatchEvent(new Event('resize'));
    await settle();
    expect([boxOf(list).bottom <= 250, isInList(option(4))]).toEqual([true, true]);
    // Kept by id, further down: still shown.
    list.options = [...many(30), ...others];
    await settle();
    expect([list.active, isInList(option(34))]).toEqual([34, true]);
  });

  it('is not shown before place() has a rectangle, and takes the pointer in an overlay that lets it through', async () => {
    const { list, chosen } = await setup(PEOPLE(), FIELDS.input, 'pointer-events: none');
    let rect: Rect | null = null;
    await list.place(() => rect);
    expect([getComputedStyle(list).visibility, getComputedStyle(option(0)).visibility, list.activeId]).toEqual(['hidden', 'hidden', null]);

    rect = { top: 100, bottom: 120, left: 100 };
    window.dispatchEvent(new Event('resize'));
    await settle();
    expect([getComputedStyle(list).visibility, boxOf(list).top]).toEqual(['visible', 124]);
    await userEvent.click(option(1));
    expect(chosen).toEqual(['leo pointer']);
  });

  it('flows where the page puts it without place(), and the page can position it', async () => {
    const { list, input } = await setup();

    expect([getComputedStyle(list).position, list.getAttribute('style') ?? '']).toEqual(['static', '']);
    expect(boxOf(list).top).toBeGreaterThanOrEqual(boxOf(input).bottom);
    expect(boxOf(list).width).toBe(360);
    Object.assign(list.style, { position: 'absolute', top: '200px', left: '40px', maxHeight: '100px' });
    await userEvent.keyboard('{ArrowDown}');
    expect([boxOf(list).top, boxOf(list).left, boxOf(list).height]).toEqual([200, 40, 100]);
    expect(isInList(option(1))).toBe(true);
  });

  describe('place()', () => {
    const caret = (top: number, left = 100) => ({ top, bottom: top + 20, left, right: left });

    it('goes below the anchor, or above when there is more room, and never higher than the theme says', async () => {
      const { list } = await setup(many(50));

      await list.place(caret(100));
      expect(getComputedStyle(list).position).toBe('fixed');
      expect([boxOf(list).top, boxOf(list).left, boxOf(list).width, boxOf(list).height]).toEqual([124, 100, 320, 320]);
      expect(list.classList.contains('--below')).toBe(true);
      await list.place(caret(700));
      expect([boxOf(list).bottom, boxOf(list).height, list.classList.contains('--above')]).toEqual([696, 320, true]);
      // Less room than the maximum height: the list scrolls in what there is.
      await page.viewport(1280, 300);
      await list.place(caret(100));
      expect([boxOf(list).top, boxOf(list).bottom]).toEqual([124, 296]);
      // Few options: the height they take, above the caret.
      list.options = PEOPLE();
      await list.place(caret(260));
      await settle();
      expect(boxOf(list).bottom).toBe(256);
      expect(boxOf(list).height).toBeLessThan(250);
      // Fewer: it stays against the caret.
      list.options = PEOPLE().slice(0, 1);
      await settle();
      expect(boxOf(list).bottom).toBe(256);
      await list.place(null);
      expect([getComputedStyle(list).position, list.getAttribute('style') ?? '']).toEqual(['static', '']);
    });

    it('stays above a docked bar, within the sides of the viewport, and aligns to the right from right to left', async () => {
      const { list } = await setup(many(50));

      await list.place(caret(100, 1200), { bottom: 400, gap: 8 });
      expect([boxOf(list).top, boxOf(list).bottom, boxOf(list).right]).toEqual([128, 392, 1272]);
      list.dir = 'rtl';
      await list.place(caret(100, 600));
      expect(boxOf(list).right).toBe(600);
      await list.place(caret(100, 10));
      expect(boxOf(list).left).toBe(4);
      await page.viewport(300, 500);
      await settle();
      expect([boxOf(list).left, boxOf(list).right]).toEqual([4, 296]);
    });

    it('follows the anchor when a part of the page scrolls, on resize and on changes of the visual viewport', async () => {
      await mount('<div style="height: 300px; overflow: auto" id="scroller"><div style="height: 100px"></div><span id="anchor">@</span><div style="height: 900px"></div></div>');
      const list = document.createElement('ds-suggestions') as unknown as List;
      // As a plugin of an editor: in an overlay of the top layer.
      const overlay = document.createElement('div');
      overlay.popover = 'manual';
      overlay.style.cssText = 'position: fixed; inset: 0; width: auto; height: auto; margin: 0; padding: 0; border: 0; background: none';
      document.body.append(overlay);
      overlay.showPopover();
      overlay.append(list);
      list.options = many(30);
      list.open = true;
      await list.componentOnReady();
      const anchor = document.querySelector<HTMLElement>('#anchor');
      let calls = 0;
      await list.place(() => {
        calls++;
        return anchor.getBoundingClientRect();
      });
      await settle();
      const gapBelow = () => Math.round(boxOf(list).top - boxOf(anchor).bottom);

      expect(gapBelow()).toBe(4);
      listbox().scrollTop = 100;
      await settle();
      calls = 0;
      document.querySelector('#scroller').scrollTop = 50;
      await settle();
      expect([gapBelow(), calls, listbox().scrollTop]).toEqual([4, 1, 100]);
      anchor.style.display = 'inline-block';
      anchor.style.marginLeft = '200px';
      window.dispatchEvent(new Event('resize'));
      await settle();
      expect(boxOf(list).left).toBe(boxOf(anchor).left);
      anchor.style.marginLeft = '300px';
      window.visualViewport.dispatchEvent(new Event('resize'));
      await settle();
      expect(boxOf(list).left).toBe(boxOf(anchor).left);
      anchor.style.marginLeft = '100px';
      window.visualViewport.dispatchEvent(new Event('scroll'));
      await settle();
      expect(boxOf(list).left).toBe(boxOf(anchor).left);
      list.open = false;
      await settle();
      calls = 0;
      window.visualViewport.dispatchEvent(new Event('resize'));
      await settle();
      expect(calls).toBe(0);
    });
  });

  it('keeps the active option told apart in forced colors', async () => {
    await setup();
    await setForcedColors(true);

    expect(getComputedStyle(option(0)).backgroundColor).not.toBe(getComputedStyle(option(1)).backgroundColor);
    expect(getComputedStyle(option(0)).outlineStyle).toBe('solid');
  });

  it('has no box with nothing to show', async () => {
    const { list } = await setup([]);

    expect([boxOf(list).height, getComputedStyle(list).boxShadow]).toEqual([0, 'none']);
    list.showEmpty = true;
    await settle();
    expect(boxOf(list).height).toBeGreaterThan(20);
    expect(list.textContent).toContain('No suggestions');
  });
});
