import { describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { accessibleNode, focused, mount, mouse, nextFrame, recordEvents, touch } from '../../../test/helpers/browser';
import { wait } from '../../../test/helpers/page';

const LIST = (attributes = '') => `
  <ds-sortable label="Services" ${attributes}>
    <div data-key="netflix">Netflix</div>
    <div data-key="plex">Plex</div>
    <div data-key="arte">Arte</div>
  </ds-sortable>`;

const sortableOf = () => document.querySelector('ds-sortable');
const keys = () =>
  Array.from(sortableOf().children)
    .filter(child => child.hasAttribute('data-key'))
    .map(child => child.getAttribute('data-key'));
const item = (key: string) => document.querySelector<HTMLElement>(`[data-key="${key}"]`);
const status = () => document.querySelector('.ds-sortable__status').textContent.replace(/\u00a0$/, '');
const classesOf = (element: Element) => Array.from(element.classList).filter(name => name.startsWith('--'));
/** A point of an element: at a share of its width and of its height (its middle by default). */
const point = (element: Element, shareX = 0.5, shareY = 0.5) => {
  const box = element.getBoundingClientRect();
  return [box.left + box.width * shareX, box.top + box.height * shareY] as const;
};
/** Presses the mouse on an element and moves it to a point, the button still down. */
const dragTo = async (from: Element, to: readonly [number, number]) => {
  await mouse.move(...point(from));
  await mouse.down();
  await mouse.move(...to);
  await nextFrame();
};
const NESTED = `
  <ds-sortable label="Columns" drag style="width: 400px">
    <div data-key="left" data-label="Left"><span data-sortable-handle>Left</span>
      <ds-sortable label="Blocks of the left column" drag>
        <div data-key="a">A</div>
        <div data-key="b">B</div>
        <div data-key="c">C</div>
      </ds-sortable>
    </div>
    <div data-key="right" data-label="Right"><span data-sortable-handle>Right</span>
      <ds-sortable label="Blocks of the right column" drag>
        <div data-key="d">D</div>
        <div data-key="e">E</div>
      </ds-sortable>
    </div>
  </ds-sortable>`;
const keysOf = (list: Element) =>
  Array.from(list.children)
    .filter(child => child.hasAttribute('data-key'))
    .map(child => child.getAttribute('data-key'));

describe('ds-sortable in a browser', () => {
  it('a named list of items, each one focusable and described by the instructions; the live region read, not shown', async () => {
    await mount(LIST());

    expect(await accessibleNode('ds-sortable')).toMatchObject({ role: 'list', name: 'Services' });
    expect(await accessibleNode('[data-key="plex"]')).toMatchObject({
      role: 'listitem',
      name: 'Plex',
      description: expect.stringMatching(/^To move this item, press Space or Enter/),
      properties: { focusable: true },
    });
    expect(await accessibleNode('.ds-sortable__instructions')).toBeNull();
    expect(await accessibleNode('.ds-sortable__status')).toMatchObject({ properties: { live: 'polite', atomic: true } });
    const box = document.querySelector('.ds-sortable__status').getBoundingClientRect();
    expect([box.width, box.height]).toEqual([1, 1]);
  });

  it('with the keyboard: Tab, Space, the arrows, Space; the focus stays on the item, each step told, orderChange once', async () => {
    await mount(`<button>Before</button>${LIST()}`);
    const changes = recordEvents(sortableOf(), ['orderChange'], event => (event as CustomEvent).detail);
    document.querySelector('button').focus();

    await userEvent.tab();
    expect(focused()).toBe(item('netflix'));
    await userEvent.keyboard(' ');
    expect(status()).toBe('Netflix picked up, position 1 of 3.');
    expect(item('netflix').classList.contains('--grabbed')).toBe(true);

    await userEvent.keyboard('{ArrowDown}');
    expect(keys()).toEqual(['plex', 'netflix', 'arte']);
    expect(status()).toBe('Netflix moved to position 2 of 3.');
    await userEvent.keyboard('{ArrowDown}');
    expect([keys(), focused()]).toEqual([['plex', 'arte', 'netflix'], item('netflix')]);
    // Space does not scroll the page, the arrows neither.
    expect(window.scrollY).toBe(0);

    await userEvent.keyboard(' ');
    expect(status()).toBe('Netflix dropped at position 3 of 3.');
    expect(changes).toEqual([{ keys: ['plex', 'arte', 'netflix'], key: 'netflix', from: 0, to: 2 }]);
    expect(focused()).toBe(item('netflix'));

    // Tab goes on to the next item, in the new order.
    await userEvent.tab({ shift: true });
    expect(focused()).toBe(item('arte'));
  });

  it('Escape puts the item back, and does not reach the document (a dialog around the list stays open)', async () => {
    await mount(LIST());
    const keysOfDocument = recordEvents(document, ['keydown'], event => (event as KeyboardEvent).key);
    item('arte').focus();

    await userEvent.keyboard(' {Home}');
    expect(keys()).toEqual(['arte', 'netflix', 'plex']);
    await userEvent.keyboard('{Escape}');

    expect(keys()).toEqual(['netflix', 'plex', 'arte']);
    expect(status()).toBe('Arte back to position 3 of 3.');
    expect(keysOfDocument).not.toContain('Escape');
    expect(focused()).toBe(item('arte'));
  });

  it('Tab while an item is picked up drops it where it is', async () => {
    await mount(LIST());
    const changes = recordEvents(sortableOf(), ['orderChange'], event => (event as CustomEvent).detail.keys);
    item('netflix').focus();

    await userEvent.keyboard(' {ArrowDown}');
    await userEvent.tab();

    expect(changes).toEqual([['plex', 'netflix', 'arte']]);
    expect(sortableOf().classList.contains('--sorting')).toBe(false);
  });

  it('horizontal, from right to left: the left arrow moves the item forward', async () => {
    await mount(`<div dir="rtl">${LIST('orientation="horizontal"')}</div>`);
    item('netflix').focus();

    await userEvent.keyboard(' {ArrowLeft}');
    expect(keys()).toEqual(['plex', 'netflix', 'arte']);
    await userEvent.keyboard('{ArrowRight}');
    expect(keys()).toEqual(['netflix', 'plex', 'arte']);
    // A row: the second item on the left of the first one.
    expect(item('plex').getBoundingClientRect().right).toBeLessThanOrEqual(item('netflix').getBoundingClientRect().left);
  });

  it('a click of the pointer on an item does not pick it up; element.click() (a game pad) does', async () => {
    await mount(LIST());

    await userEvent.click(item('plex'));
    expect(sortableOf().classList.contains('--sorting')).toBe(false);
    item('plex').focus();
    item('plex').click();
    await expect.poll(() => sortableOf().classList.contains('--sorting')).toBe(true);
    await userEvent.keyboard('{ArrowUp}');
    item('plex').click();
    await expect.poll(() => sortableOf().classList.contains('--sorting')).toBe(false);
    expect(keys()).toEqual(['plex', 'netflix', 'arte']);
  });

  describe('buttons', () => {
    it('move an item with the pointer, one place at a time, named after it and its neighbours', async () => {
      await mount(LIST('buttons'));
      const changes = recordEvents(sortableOf(), ['orderChange'], event => (event as CustomEvent).detail.keys);

      expect(await accessibleNode('[data-key="plex"] .--before')).toMatchObject({ role: 'button', name: 'Move Plex before Netflix' });
      expect(await accessibleNode('[data-key="netflix"] .--before')).toMatchObject({ properties: { disabled: true } });
      // The name of the item stays its own text.
      expect(await accessibleNode('[data-key="plex"]')).toMatchObject({ name: 'Plex' });

      await userEvent.click(item('plex').querySelector('.--before'));
      expect(keys()).toEqual(['plex', 'netflix', 'arte']);
      expect(status()).toBe('Plex moved to position 1 of 3.');
      expect(changes).toEqual([['plex', 'netflix', 'arte']]);
    });

    it('with the keyboard: the focus stays on the button, and goes to the other one at an end', async () => {
      await mount(LIST('buttons'));
      item('netflix').querySelector<HTMLElement>('.--after').focus();

      await userEvent.keyboard('{Enter}');
      expect([keys(), focused()]).toEqual([['plex', 'netflix', 'arte'], item('netflix').querySelector('.--after')]);
      await userEvent.keyboard(' ');
      expect([keys(), focused()]).toEqual([['plex', 'arte', 'netflix'], item('netflix').querySelector('.--before')]);
    });

    it('the buttons at the end of the row of each item, 24 px, with their chevrons', async () => {
      await mount(`<div style="width: 300px">${LIST('buttons')}</div>`);
      const row = item('plex').getBoundingClientRect();
      const after = item('plex').querySelector('.--after').getBoundingClientRect();

      expect([after.width, after.height]).toEqual([32, 32]);
      expect(Math.round(row.right - after.right)).toBe(12 + 1);
      expect(getComputedStyle(item('plex').querySelector('.--after'), '::before').content).toBe('"" / ""');
    });
  });

  it('the chevrons of the buttons: up and down in a column, left and right in a row', async () => {
    await mount(`${LIST('buttons')}${LIST('buttons orientation="horizontal"').replace(/data-key="/g, 'data-key="h-')}`);
    const mask = (selector: string) => getComputedStyle(document.querySelector(selector), '::before').maskImage;

    expect(mask('[data-key="plex"] .--before')).toMatch(/^url\(/);
    expect(mask('[data-key="plex"] .--before')).not.toBe(mask('[data-key="h-plex"] .--before'));
    expect(mask('[data-key="plex"] .--after')).not.toBe(mask('[data-key="h-plex"] .--after'));
    expect(mask('[data-key="plex"] .--before')).not.toBe(mask('[data-key="plex"] .--after'));
  });

  describe('drag with the mouse', () => {
    it('the item follows the pointer, the others move around it; each step told, the focus on it, orderChange once', async () => {
      await mount(`<div style="width: 300px">${LIST('drag')}</div>`);
      const changes = recordEvents(sortableOf(), ['orderChange'], event => (event as CustomEvent).detail);

      await dragTo(item('netflix'), point(item('plex'), 0.5, 0.75));
      expect(keys()).toEqual(['plex', 'netflix', 'arte']);
      expect([classesOf(sortableOf()), classesOf(item('netflix'))]).toEqual([['--vertical', '--drag', '--sorting', '--dragging'], ['--grabbed']]);
      expect(status()).toBe('Netflix moved to position 2 of 3.');
      expect(focused()).toBe(item('netflix'));
      await mouse.move(...point(item('arte'), 0.5, 0.75));
      await nextFrame();
      expect(keys()).toEqual(['plex', 'arte', 'netflix']);
      expect(getComputedStyle(item('arte')).cursor).toBe('grabbing');

      await mouse.up();
      expect(changes).toEqual([{ keys: ['plex', 'arte', 'netflix'], key: 'netflix', from: 0, to: 2 }]);
      expect(status()).toBe('Netflix dropped at position 3 of 3.');
      expect([classesOf(sortableOf()), classesOf(item('netflix'))]).toEqual([['--vertical', '--drag'], []]);
      expect(focused()).toBe(item('netflix'));
      expect(window.getSelection().toString()).toBe('');
    });

    it('a small move is a click, not a drag; a drop where it started emits nothing', async () => {
      await mount(`<div style="width: 300px">${LIST('drag')}</div>`);
      const events = recordEvents(sortableOf(), ['orderChange', 'click']);
      const [x, y] = point(item('plex'));

      await mouse.move(x, y);
      await mouse.down();
      await mouse.move(x + 3, y);
      expect(sortableOf().classList.contains('--sorting')).toBe(false);
      await mouse.up();
      expect(events).toEqual(['click']);
      expect(getComputedStyle(item('plex')).cursor).toBe('grab');

      await dragTo(item('plex'), point(item('plex'), 0.5, 0.9));
      expect(sortableOf().classList.contains('--dragging')).toBe(true);
      await mouse.up();
      expect(events).toEqual(['click']);
      expect(status()).toBe('Plex dropped at position 2 of 3.');
    });

    it('Escape puts the item back, and does not reach the document; the release is not a click', async () => {
      await mount(`<div style="width: 300px">${LIST('drag')}</div>`);
      const events = recordEvents(sortableOf(), ['orderChange', 'click']);
      const documentKeys = recordEvents(document, ['keydown'], event => (event as KeyboardEvent).key);

      await dragTo(item('netflix'), point(item('arte'), 0.5, 0.75));
      expect(keys()).toEqual(['plex', 'arte', 'netflix']);
      await userEvent.keyboard('{Escape}');
      expect(keys()).toEqual(['netflix', 'plex', 'arte']);
      expect(status()).toBe('Netflix back to position 1 of 3.');
      expect(sortableOf().classList.contains('--sorting')).toBe(false);
      await mouse.move(...point(item('arte')));
      await mouse.up();
      expect(keys()).toEqual(['netflix', 'plex', 'arte']);
      expect(events).toEqual([]);
      expect(documentKeys).not.toContain('Escape');
    });

    it('the loss of the capture of the pointer puts the item back', async () => {
      await mount(`<div style="width: 300px">${LIST('drag')}</div>`);
      const changes = recordEvents(sortableOf(), ['orderChange']);
      const pointers = recordEvents(sortableOf(), ['pointerdown'], event => (event as PointerEvent).pointerId);

      await dragTo(item('netflix'), point(item('arte'), 0.5, 0.75));
      expect(sortableOf().hasPointerCapture(pointers[0])).toBe(true);
      sortableOf().releasePointerCapture(pointers[0]);
      await mouse.move(...point(item('arte'), 0.5, 0.8));
      await expect.poll(() => keys()).toEqual(['netflix', 'plex', 'arte']);
      expect(status()).toBe('Netflix back to position 1 of 3.');
      await mouse.up();
      expect(changes).toEqual([]);
    });

    it('the item dragged goes away: the drag stops, with nothing to put back', async () => {
      await mount(`<div style="width: 300px">${LIST('drag')}</div>`);
      const changes = recordEvents(sortableOf(), ['orderChange']);

      await dragTo(item('netflix'), point(item('plex'), 0.5, 0.75));
      item('netflix').remove();
      await expect.poll(() => sortableOf().classList.contains('--dragging')).toBe(false);
      await mouse.move(...point(item('arte')));
      await mouse.up();
      expect([keys(), changes]).toEqual([['plex', 'arte'], []]);
    });

    it('by a handle: the rest of the item, a field, keeps its text selection', async () => {
      await mount(`
        <ds-sortable label="Services" drag style="width: 300px">
          <div data-key="netflix" data-label="Netflix"><span data-sortable-handle>⠿</span> Netflix <input value="A long text"></div>
          <div data-key="plex" data-label="Plex"><span data-sortable-handle>⠿</span> Plex <input value="Another text"></div>
          <div data-key="arte" data-label="Arte"><span data-sortable-handle>⠿</span> Arte <input value="A third text"></div>
        </ds-sortable>`);
      const handle = (key: string) => item(key).querySelector('[data-sortable-handle]');

      // From the start of the text of the field.
      await mouse.move(...point(item('netflix').querySelector('input'), 0.05));
      await mouse.down();
      await mouse.move(...point(item('arte'), 0.5, 0.75));
      await mouse.up();
      expect(keys()).toEqual(['netflix', 'plex', 'arte']);
      expect(item('netflix').querySelector('input').selectionEnd).toBeGreaterThan(item('netflix').querySelector('input').selectionStart);
      // Its text neither.
      await dragTo(item('netflix'), point(item('arte'), 0.5, 0.75));
      await mouse.up();
      expect(keys()).toEqual(['netflix', 'plex', 'arte']);

      expect(handle('netflix').classList.contains('ds-sortable__handle')).toBe(true);
      expect(item('netflix').classList.contains('ds-sortable__handle')).toBe(false);
      await dragTo(handle('netflix'), point(item('arte'), 0.5, 0.75));
      await mouse.up();
      expect(keys()).toEqual(['plex', 'arte', 'netflix']);
    });

    it('without a handle, not from a field, a link or an editable part of the item', async () => {
      await mount(`
        <ds-sortable label="Blocks" drag style="width: 300px">
          <div data-key="a" data-label="A">A <input value="text"></div>
          <div data-key="b" data-label="B"><a href="#b">B</a></div>
          <div data-key="c" data-label="C"><p contenteditable="true">C, editable</p></div>
          <div data-key="d" data-label="D">D</div>
        </ds-sortable>`);
      const changes = recordEvents(sortableOf(), ['orderChange']);

      for (const selector of ['[data-key="a"] input', '[data-key="b"] a', '[data-key="c"] p']) {
        await dragTo(document.querySelector(selector), point(item('d'), 0.5, 0.75));
        expect(sortableOf().classList.contains('--sorting')).toBe(false);
        await mouse.up();
      }
      expect(changes).toEqual([]);
      expect(getComputedStyle(item('a').querySelector('input')).cursor).toBe('auto');
    });

    it('without drag, no drag', async () => {
      await mount(`<div style="width: 300px">${LIST()}</div>`);

      await dragTo(item('netflix'), point(item('arte'), 0.5, 0.75));
      await mouse.up();
      expect(keys()).toEqual(['netflix', 'plex', 'arte']);
      expect(document.querySelector('.ds-sortable__handle')).toBeNull();
    });

    it('nested lists: each one drags its own items only', async () => {
      await mount(NESTED);
      const [outer, left, right] = Array.from(document.querySelectorAll('ds-sortable'));
      const changes = recordEvents<[string, string[]]>(document, ['orderChange'], event => [(event.target as Element).getAttribute('label'), (event as CustomEvent).detail.keys]);

      // A block in a column: its column only.
      await dragTo(item('a'), point(item('c'), 0.5, 0.75));
      expect([outer.classList.contains('--sorting'), left.classList.contains('--dragging')]).toEqual([false, true]);
      await mouse.up();
      expect([keysOf(outer), keysOf(left), keysOf(right)]).toEqual([
        ['left', 'right'],
        ['b', 'c', 'a'],
        ['d', 'e'],
      ]);
      // Out of its column, into the other one: it stays in its own.
      await dragTo(item('d'), point(item('b')));
      await mouse.up();
      expect([keysOf(left), keysOf(right)]).toEqual([
        ['b', 'c', 'a'],
        ['d', 'e'],
      ]);

      // A column, by its handle: its blocks with it.
      await dragTo(item('right').querySelector('[data-sortable-handle]'), point(item('left'), 0.5, 0.2));
      expect([outer.classList.contains('--dragging'), left.classList.contains('--sorting')]).toEqual([true, false]);
      await mouse.up();
      expect([keysOf(outer), keysOf(left), keysOf(right)]).toEqual([
        ['right', 'left'],
        ['b', 'c', 'a'],
        ['d', 'e'],
      ]);
      expect(changes).toEqual([
        ['Blocks of the left column', ['b', 'c', 'a']],
        ['Columns', ['right', 'left']],
      ]);
    });

    it('horizontal, from right to left: forward is to the left', async () => {
      await mount(`<div dir="rtl">${LIST('orientation="horizontal" drag')}</div>`);
      const changes = recordEvents(sortableOf(), ['orderChange'], event => (event as CustomEvent).detail.keys);

      // Past the middle of Plex, on its left.
      await dragTo(item('netflix'), point(item('plex'), 0.25));
      expect(keys()).toEqual(['plex', 'netflix', 'arte']);
      await mouse.move(...point(item('arte'), 0.75));
      await nextFrame();
      expect(keys()).toEqual(['plex', 'netflix', 'arte']);
      await mouse.move(...point(item('arte'), 0.25));
      await nextFrame();
      expect(keys()).toEqual(['plex', 'arte', 'netflix']);
      await mouse.up();
      expect(changes).toEqual([['plex', 'arte', 'netflix']]);
      expect(item('arte').getBoundingClientRect().right).toBeLessThanOrEqual(item('plex').getBoundingClientRect().left);
    });

    for (const behavior of ['auto', 'smooth']) {
      it(`scrolls near the edges of the scrolled part (scroll-behavior: ${behavior})`, async () => {
        const many = Array.from({ length: 30 }, (_, index) => `<div data-key="n${index}">Item ${index}</div>`).join('');
        await mount(`<div style="width: 300px; height: 200px; overflow: auto; scroll-behavior: ${behavior}"><ds-sortable label="Items" drag>${many}</ds-sortable></div>`);
        const scroller = sortableOf().parentElement;
        const box = scroller.getBoundingClientRect();
        const changes = recordEvents(sortableOf(), ['orderChange'], event => (event as CustomEvent).detail.to);

        await dragTo(item('n1'), [box.left + 50, box.bottom - 5]);
        await expect.poll(() => scroller.scrollTop, { timeout: 3000 }).toBeGreaterThan(200);
        await mouse.move(box.left + 50, box.top + 100);
        await mouse.up();
        expect(changes).toHaveLength(1);
        expect(changes[0]).toBeGreaterThan(5);
      });
    }

    it('from an image in an item, and a link item: the drag of the pointer, not the HTML drag', async () => {
      const image = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><rect width="40" height="20"/></svg>')}`;
      await mount(`
        <ds-sortable label="Links" drag style="width: 300px">
          <div data-key="a" data-label="A"><img src="${image}" alt="" width="40" height="20"> A</div>
          <a href="#b" data-key="b" style="display: block">B</a>
          <div data-key="c" data-label="C">C</div>
        </ds-sortable>`);
      const changes = recordEvents(sortableOf(), ['orderChange'], event => (event as CustomEvent).detail.keys);
      const natives = recordEvents(document, ['dragstart', 'pointercancel']);
      await expect.poll(() => item('a').querySelector('img').complete).toBe(true);

      await dragTo(item('a').querySelector('img'), point(item('c'), 0.5, 0.75));
      await mouse.move(...point(item('c'), 0.5, 0.8));
      expect(natives.filter(type => type === 'pointercancel')).toEqual([]);
      await mouse.up();
      expect(keys()).toEqual(['b', 'c', 'a']);

      await dragTo(item('b'), point(item('a'), 0.5, 0.75));
      await mouse.move(...point(item('a'), 0.5, 0.8));
      await mouse.up();
      expect(changes).toEqual([
        ['b', 'c', 'a'],
        ['c', 'a', 'b'],
      ]);
      // The release is not a click: the link is not followed.
      expect(location.hash).not.toBe('#b');
      expect(natives).toEqual(['dragstart', 'dragstart']);
    });

    it('not from a field in the shadow tree of a custom element, nor from an item that is editable itself', async () => {
      if (!customElements.get('x-sortable-field')) {
        customElements.define(
          'x-sortable-field',
          class extends HTMLElement {
            connectedCallback() {
              this.attachShadow({ mode: 'open' }).innerHTML = '<input value="A long text in a shadow tree" style="width: 250px">';
            }
          },
        );
      }
      await mount(`
        <ds-sortable label="Blocks" drag style="width: 300px">
          <div data-key="a" data-label="A"><x-sortable-field></x-sortable-field></div>
          <p data-key="b" contenteditable="true">B, an editable item</p>
          <div data-key="c" data-label="C">C</div>
        </ds-sortable>`);
      const changes = recordEvents(sortableOf(), ['orderChange']);
      const field = document.querySelector('x-sortable-field').shadowRoot.querySelector('input');

      await mouse.move(...point(field, 0.05));
      await mouse.down();
      await mouse.move(...point(item('c'), 0.5, 0.75));
      expect(sortableOf().classList.contains('--sorting')).toBe(false);
      await mouse.up();
      expect(field.selectionEnd).toBeGreaterThan(field.selectionStart);

      expect(item('b').classList.contains('ds-sortable__handle')).toBe(false);
      await mouse.move(...point(item('b'), 0.05));
      await mouse.down();
      await mouse.move(...point(item('c'), 0.5, 0.75));
      expect(sortableOf().classList.contains('--sorting')).toBe(false);
      await mouse.up();
      expect(window.getSelection().toString()).not.toBe('');
      expect([keys(), changes]).toEqual([['a', 'b', 'c'], []]);
    });

    it('a pointercancel puts the item back', async () => {
      await mount(`<div style="width: 300px">${LIST('drag')}</div>`);
      const changes = recordEvents(sortableOf(), ['orderChange']);
      const pointers = recordEvents(sortableOf(), ['pointerdown'], event => (event as PointerEvent).pointerId);

      await dragTo(item('netflix'), point(item('arte'), 0.5, 0.75));
      window.dispatchEvent(new PointerEvent('pointercancel', { pointerId: pointers[0] }));
      expect(keys()).toEqual(['netflix', 'plex', 'arte']);
      expect(status()).toBe('Netflix back to position 1 of 3.');
      await mouse.up();
      expect(changes).toEqual([]);
    });

    it('drag turned off while dragging puts the item back', async () => {
      await mount(`<div style="width: 300px">${LIST('drag')}</div>`);
      const changes = recordEvents(sortableOf(), ['orderChange']);

      await dragTo(item('netflix'), point(item('arte'), 0.5, 0.75));
      (sortableOf() as HTMLElement & { drag: boolean }).drag = false;
      await expect.poll(() => keys()).toEqual(['netflix', 'plex', 'arte']);
      await mouse.move(...point(item('plex')));
      await mouse.up();
      expect([changes, sortableOf().classList.contains('--sorting'), document.querySelector('.ds-sortable__handle')]).toEqual([[], false, null]);
    });

    it('another item removed while dragging: no orderChange for a move the user did not make, and Escape puts it back among the others', async () => {
      await mount(`<div style="width: 300px">${LIST('drag').replace('</ds-sortable>', '<div data-key="youtube">YouTube</div></ds-sortable>')}</div>`);
      const changes = recordEvents(sortableOf(), ['orderChange'], event => (event as CustomEvent).detail);

      // Arte, picked up and dropped where it was, while Netflix goes away.
      await dragTo(item('arte'), point(item('arte'), 0.5, 0.1));
      item('netflix').remove();
      await nextFrame();
      // Still on Arte, which went up with the others.
      await mouse.move(...point(item('arte')));
      await mouse.up();
      expect([keys(), changes]).toEqual([['plex', 'arte', 'youtube'], []]);

      // YouTube, moved first, then Plex goes away, then Escape: after Arte, where it was.
      await dragTo(item('youtube'), point(item('plex'), 0.5, 0.25));
      expect(keys()).toEqual(['youtube', 'plex', 'arte']);
      item('plex').remove();
      await nextFrame();
      await userEvent.keyboard('{Escape}');
      await mouse.up();
      expect([keys(), changes]).toEqual([['arte', 'youtube'], []]);
    });

    it('a click of a game pad on another item while dragging does not pick it up', async () => {
      await mount(`<div style="width: 300px">${LIST('drag')}</div>`);
      const changes = recordEvents(sortableOf(), ['orderChange'], event => (event as CustomEvent).detail.key);

      await dragTo(item('netflix'), point(item('plex'), 0.5, 0.75));
      item('arte').click();
      expect([item('netflix').classList.contains('--grabbed'), item('arte').classList.contains('--grabbed')]).toEqual([true, false]);
      await mouse.up();
      expect(changes).toEqual(['netflix']);
    });

    it('an item picked up with the keyboard is dropped when the pointer drags another one', async () => {
      await mount(`<div style="width: 300px">${LIST('drag')}</div>`);
      const changes = recordEvents(sortableOf(), ['orderChange'], event => (event as CustomEvent).detail.keys);
      item('arte').focus();
      await userEvent.keyboard(' {ArrowUp}');
      expect(keys()).toEqual(['netflix', 'arte', 'plex']);

      await dragTo(item('netflix'), point(item('plex'), 0.5, 0.75));
      expect([item('arte').classList.contains('--grabbed'), item('netflix').classList.contains('--grabbed')]).toEqual([false, true]);
      await mouse.up();
      expect(changes).toEqual([
        ['netflix', 'arte', 'plex'],
        ['arte', 'plex', 'netflix'],
      ]);
      expect(focused()).toBe(item('netflix'));
    });
  });

  describe('drag with a finger', () => {
    const many = Array.from({ length: 30 }, (_, index) => `<div data-key="n${index}">Item ${index}</div>`).join('');

    it('that moves at once scrolls: no drag', async () => {
      await mount(`<div style="width: 300px; height: 200px; overflow: auto"><ds-sortable label="Items" drag>${many}</ds-sortable></div>`);
      const scroller = sortableOf().parentElement;
      const changes = recordEvents(sortableOf(), ['orderChange']);
      const [x, y] = point(item('n3'));

      await touch.start(x, y);
      for (let step = 1; step <= 5; step++) {
        await touch.move(x, y - step * 30);
      }
      await touch.end();
      await expect.poll(() => scroller.scrollTop).toBeGreaterThan(0);
      expect([changes, sortableOf().classList.contains('--sorting')]).toEqual([[], false]);
    });

    it('that stays (a long press), then moves, drags the item without scrolling; orderChange once', async () => {
      await mount(`<div style="width: 300px; height: 300px; overflow: auto"><ds-sortable label="Items" drag>${many}</ds-sortable></div>`);
      const scroller = sortableOf().parentElement;
      const changes = recordEvents(sortableOf(), ['orderChange'], event => (event as CustomEvent).detail);
      const menus = recordEvents(sortableOf(), ['contextmenu']);
      const [x, y] = point(item('n1'));
      const [toX, toY] = point(item('n3'), 0.5, 0.75);

      await touch.start(x, y);
      await wait(300);
      expect(sortableOf().classList.contains('--dragging')).toBe(false);
      await expect.poll(() => sortableOf().classList.contains('--dragging')).toBe(true);
      expect(status()).toBe('Item 1 picked up, position 2 of 30.');
      await touch.move(x, (y + toY) / 2);
      await touch.move(toX, toY);
      await touch.end();
      await expect.poll(() => changes).toEqual([{ keys: expect.any(Array), key: 'n1', from: 1, to: 3 }]);
      expect(keys().slice(0, 4)).toEqual(['n0', 'n2', 'n3', 'n1']);
      expect(scroller.scrollTop).toBe(0);
      expect(menus).toEqual([]);
    });

    it('a long press lifted without moving drops the item where it was: no orderChange', async () => {
      await mount(`<div style="width: 300px">${LIST('drag')}</div>`);
      const events = recordEvents(sortableOf(), ['orderChange', 'contextmenu', 'click']);

      await touch.start(...point(item('plex')));
      await expect.poll(() => sortableOf().classList.contains('--dragging')).toBe(true);
      await touch.end();
      await expect.poll(() => sortableOf().classList.contains('--sorting')).toBe(false);
      expect(status()).toBe('Plex dropped at position 2 of 3.');
      expect(events).toEqual([]);
    });

    it('a second finger does nothing to the drag of the first one', async () => {
      await mount(`<div style="width: 300px">${LIST('drag')}</div>`);
      const changes = recordEvents(sortableOf(), ['orderChange'], event => (event as CustomEvent).detail.keys);
      const [x, y] = point(item('netflix'));

      await touch.start(x, y);
      await expect.poll(() => sortableOf().classList.contains('--dragging')).toBe(true);
      const second = { pointerId: 999, pointerType: 'touch', isPrimary: false, bubbles: true, composed: true };
      item('arte').dispatchEvent(new PointerEvent('pointerdown', { ...second, clientX: point(item('arte'))[0], clientY: point(item('arte'))[1] }));
      window.dispatchEvent(new PointerEvent('pointermove', { ...second, clientX: x, clientY: y - 200 }));
      window.dispatchEvent(new PointerEvent('pointerup', second));
      expect([keys(), item('netflix').classList.contains('--grabbed'), item('arte').classList.contains('--grabbed')]).toEqual([['netflix', 'plex', 'arte'], true, false]);

      await touch.move(...point(item('plex'), 0.5, 0.75));
      await touch.end();
      await expect.poll(() => changes).toEqual([['plex', 'netflix', 'arte']]);
    });
  });

  it('the item picked up stands out, in forced colors too (a dashed outline)', async () => {
    await mount(LIST());
    item('plex').focus();
    await userEvent.keyboard(' ');
    const style = getComputedStyle(item('plex'));

    expect(style.outlineStyle).toBe('dashed');
    expect(style.boxShadow).not.toBe('none');
  });
});
