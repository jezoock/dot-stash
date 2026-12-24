import { describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { accessibleNode, focused, mount, mouse, nextFrame, recordEvents, setForcedColors, setReducedMotion, touch } from '../../../test/helpers/browser';
import { wait } from '../../../test/helpers/page';

type Node = { key: string; label: string; icon?: string; badges?: { label: string; type?: string }[]; children?: Node[]; expandable?: boolean; disabled?: boolean };
type Tree = HTMLElement & { items: Node[]; expanded: string[]; selected: string[]; startRename: (key: string) => Promise<void>; reveal: (key: string) => Promise<void> };

const ITEMS = (): Node[] => [
  {
    key: 'eng',
    label: 'Engineering',
    icon: 'search',
    badges: [{ label: '12', type: 'info' }],
    children: [
      { key: 'web', label: 'Web team', children: [{ key: 'ada', label: 'Ada' }] },
      { key: 'eve', label: 'Évelyne' },
    ],
  },
  { key: 'ops', label: 'Operations', children: [{ key: 'max', label: 'Max' }] },
  { key: 'sales', label: 'Sales', children: [] },
  { key: 'hr', label: 'Human resources', disabled: true, children: [] },
];

const EVENTS = ['selectedChange', 'itemActivate', 'expandChange', 'itemRename', 'itemMove', 'itemContextMenu'];

/** The tree, between two buttons, its items given as a property. */
const setup = async (attributes = '', items: Node[] = ITEMS(), wrapper = 'width: 320px') => {
  await mount(`<div style="${wrapper}"><button>Before</button><ds-tree label="Organisation" ${attributes}></ds-tree><button>After</button></div>`);
  const tree = document.querySelector('ds-tree') as unknown as Tree;
  tree.items = items;
  await nextFrame();
  await nextFrame();
  const events = recordEvents<[string, unknown]>(tree, EVENTS, event => [event.type, (event as CustomEvent).detail]);
  return { tree, events };
};

const item = (key: string) => document.querySelector<HTMLElement>(`.ds-tree__item[data-key="${key}"]`);
const row = (key: string) => item(key)?.querySelector<HTMLElement>('.ds-tree__row');
const keys = () => Array.from(document.querySelectorAll('.ds-tree__item')).map(each => each.getAttribute('data-key'));
const current = () => focused().getAttribute('data-key');
const status = () => document.querySelector('.ds-tree__status').textContent.replace(/\u00a0$/, '');
const input = () => document.querySelector<HTMLInputElement>('.ds-tree__input');
const boxOf = (element: Element) => element.getBoundingClientRect();
/** A point of a row: in its middle, or at a share of its height. */
const point = (key: string, share = 0.5) => {
  const box = boxOf(row(key));
  return [box.left + box.width / 2, box.top + box.height * share] as const;
};
/** Presses the mouse on a row and moves it to a point, the button still down. */
const dragTo = async (from: string, to: readonly [number, number]) => {
  await mouse.move(...point(from));
  await mouse.down();
  await mouse.move(...to);
  await nextFrame();
};

describe('ds-tree in a browser', () => {
  it('a named tree of named treeitems, with their level, position and states; groups; a polite live region', async () => {
    await setup('movable');
    (document.querySelector('ds-tree') as unknown as Tree).expanded = ['eng'];
    await nextFrame();

    expect(await accessibleNode('.ds-tree__list')).toMatchObject({ role: 'tree', name: 'Organisation', description: expect.stringMatching(/^To move an item/) });
    expect(await accessibleNode('[data-key="eng"]')).toMatchObject({ role: 'treeitem', name: 'Engineering 12', properties: { level: 1, expanded: true, selected: false } });
    expect(await accessibleNode('[data-key="eve"]')).toMatchObject({ role: 'treeitem', name: 'Évelyne', properties: { level: 2 } });
    expect((await accessibleNode('[data-key="eve"]')).properties.expanded).toBeUndefined();
    expect(await accessibleNode('.ds-tree__group')).toMatchObject({ role: 'group' });
    expect(await accessibleNode('[data-key="hr"]')).toMatchObject({ properties: { disabled: true } });
    expect(await accessibleNode('.ds-tree__instructions')).toBeNull();
    expect(await accessibleNode('.ds-tree__status')).toMatchObject({ properties: { live: 'polite', atomic: true } });
    expect([boxOf(document.querySelector('.ds-tree__status')).width, boxOf(document.querySelector('.ds-tree__status')).height]).toEqual([1, 1]);
  });

  it('one Tab stop; the arrows walk it, and Tab comes back to the last node', async () => {
    await setup();
    document.querySelector('button').focus();

    await userEvent.tab();
    expect(current()).toBe('eng');
    await userEvent.keyboard('{ArrowRight}');
    await expect.poll(() => item('web')).not.toBeNull();
    await userEvent.keyboard('{ArrowRight}{ArrowDown}');
    expect(current()).toBe('eve');
    await userEvent.tab();
    expect(focused().textContent).toBe('After');
    await userEvent.tab({ shift: true });
    expect(current()).toBe('eve');
    await userEvent.tab({ shift: true });
    expect(focused().textContent).toBe('Before');
    expect(window.scrollY).toBe(0);
  });

  it('the focus outline is around the row of the node, not around its branch', async () => {
    const { tree } = await setup();
    tree.expanded = ['eng'];
    await nextFrame();
    document.querySelector('button').focus();
    await userEvent.tab();

    expect(getComputedStyle(row('eng')).outlineStyle).toBe('solid');
    expect(getComputedStyle(item('eng')).outlineColor).toBe('rgba(0, 0, 0, 0)');
    await setForcedColors(true);
    expect(getComputedStyle(row('eng')).outlineStyle).toBe('solid');
    // In forced colors, a transparent outline would show: the color of the background.
    expect(getComputedStyle(item('eng')).outlineColor).toBe(getComputedStyle(document.body).backgroundColor);
  });

  it('typed characters, accents aside; Space, Enter, * with the keyboard', async () => {
    const { tree, events } = await setup();
    item('eng').focus();

    await userEvent.keyboard('*');
    await expect.poll(() => keys()).toEqual(['eng', 'web', 'eve', 'ops', 'max', 'sales', 'hr']);
    await userEvent.keyboard('eve');
    expect(current()).toBe('eve');
    await wait(550);
    await userEvent.keyboard('E');
    expect(current()).toBe('eng');
    events.length = 0;
    await wait(550);
    await userEvent.keyboard('{End}{ArrowUp}{Enter} ');
    expect(tree.selected).toEqual(['sales']);
    expect(events.map(([type]) => type)).toEqual(['itemActivate', 'expandChange', 'selectedChange']);
  });

  it('multiple: clicks with Shift and Control, Shift and the arrows, without selecting text', async () => {
    const { tree } = await setup('multiple');

    await userEvent.click(row('eng'));
    await userEvent.keyboard('{Shift>}');
    await userEvent.click(row('sales'));
    await userEvent.keyboard('{/Shift}');
    expect(tree.selected).toEqual(['eng', 'ops', 'sales']);
    expect(window.getSelection().toString()).toBe('');
    await userEvent.keyboard('{Control>}');
    await userEvent.click(row('ops'));
    await userEvent.keyboard('{/Control}');
    expect(tree.selected).toEqual(['eng', 'sales']);
    await userEvent.click(row('ops'));
    await userEvent.keyboard('{Shift>}{ArrowDown}{/Shift}');
    expect(tree.selected).toEqual(['ops', 'sales']);
    expect(await accessibleNode('.ds-tree__list')).toMatchObject({ properties: { multiselectable: true } });
  });

  it('a click on the chevron opens a branch without selecting it; a double click on a row activates it', async () => {
    const { tree, events } = await setup();

    await userEvent.click(row('ops').querySelector('.ds-tree__toggle'));
    expect([tree.expanded, tree.selected]).toEqual([['ops'], []]);
    events.length = 0;
    await userEvent.dblClick(row('ops').querySelector('.ds-tree__label'));
    expect(events.map(([type]) => type)).toEqual(['selectedChange', 'itemActivate', 'expandChange']);
    expect(tree.expanded).toEqual([]);
  });

  it('the rows are indented by level, the labels of a level aligned, with or without a chevron', async () => {
    const { tree } = await setup();
    tree.expanded = ['eng', 'web'];
    await nextFrame();
    const start = (key: string) => boxOf(row(key).querySelector('.ds-tree__toggle')).left - boxOf(row(key)).left;

    expect(start('web') - start('eng')).toBeCloseTo(24, 0);
    expect(start('ada') - start('web')).toBeCloseTo(24, 0);
    expect(boxOf(row('web').querySelector('.ds-tree__label')).left).toBeCloseTo(boxOf(row('eve').querySelector('.ds-tree__label')).left, 0);
  });

  it('from right to left: the indent on the right, the chevrons mirrored, Left opens and Right closes', async () => {
    document.documentElement.setAttribute('dir', 'rtl');
    const { tree } = await setup();
    const chevron = () => getComputedStyle(row('eng').querySelector('.ds-tree__toggle'), '::before').transform;

    expect(chevron()).toBe('matrix(-1, 0, 0, 1, 0, 0)');
    item('eng').focus();
    await userEvent.keyboard('{ArrowLeft}');
    await expect.poll(() => tree.expanded).toEqual(['eng']);
    await expect.poll(() => item('web')).not.toBeNull();
    expect(boxOf(row('web')).right - boxOf(row('web').querySelector('.ds-tree__toggle')).right).toBeGreaterThan(
      boxOf(row('eng')).right - boxOf(row('eng').querySelector('.ds-tree__toggle')).right,
    );
    await userEvent.keyboard('{ArrowLeft}');
    expect(current()).toBe('web');
    await userEvent.keyboard('{ArrowRight}{ArrowRight}');
    await expect.poll(() => tree.expanded).toEqual([]);
  });

  it('the arrows keep the focused row in view in a scrolled part', async () => {
    const many = Array.from({ length: 40 }, (_, index) => ({ key: `n${index}`, label: `Node ${index}` }));
    await setup('', many, 'height: 200px; overflow: auto');
    const scroller = document.querySelector('ds-tree').parentElement;
    item('n0').focus();

    await userEvent.keyboard('{End}');
    expect(boxOf(row('n39')).bottom).toBeLessThanOrEqual(boxOf(scroller).bottom + 1);
    await userEvent.keyboard('{Home}');
    expect(boxOf(row('n0')).top).toBeGreaterThanOrEqual(boxOf(scroller).top - 1);
  });

  it('new items given by the page: the focus stays on its node, moved in the page or into another branch', async () => {
    const { tree, events } = await setup();
    tree.expanded = ['eng', 'ops'];
    await nextFrame();
    item('eng').focus();
    await userEvent.keyboard('{ArrowDown}{ArrowDown}');
    expect(current()).toBe('eve');

    // Reversed, then Évelyne moved to Operations.
    tree.items = ITEMS().reverse();
    await expect.poll(() => keys()[0]).toBe('hr');
    expect(current()).toBe('eve');
    const items = ITEMS();
    items[1].children.push(items[0].children.pop());
    tree.items = items;
    await expect.poll(() => item('eve').getAttribute('aria-level') + item('eve').getAttribute('aria-posinset')).toBe('22');
    await expect.poll(() => current()).toBe('eve');
    // Removed: the previous sibling.
    items[1].children.pop();
    tree.items = [...items];
    await expect.poll(() => focused().getAttribute('data-key')).toBe('max');
    expect(events).toEqual([]);
  });

  it('the focus is not lost when the node moved is the one focused among its siblings', async () => {
    const { tree } = await setup();
    for (const key of ['eng', 'ops', 'sales', 'hr']) {
      item(key).focus();
      tree.items = [...tree.items].reverse();
      await nextFrame();
      await nextFrame();
      expect(current()).toBe(key);
    }
  });

  describe('rename', () => {
    it('F2 selects the label in a named field; Enter commits; the focus comes back', async () => {
      const { events } = await setup('renamable');
      item('ops').focus();

      await userEvent.keyboard('{F2}');
      await expect.poll(() => focused()).toBe(input());
      expect([input().value, input().selectionStart, input().selectionEnd]).toEqual(['Operations', 0, 10]);
      // The field fits in the row: the tree does not move.
      expect([boxOf(input()).height, boxOf(row('ops')).height]).toEqual([28, 32]);
      expect(await accessibleNode('.ds-tree__input')).toMatchObject({ role: 'textbox', name: 'Rename Operations' });
      await userEvent.keyboard('Run {Home}*{End}ning{Enter}');
      expect(events).toEqual([['itemRename', { key: 'ops', label: '*Run ning', previousLabel: 'Operations' }]]);
      expect([input(), current()]).toEqual([null, 'ops']);
    });

    it('Escape cancels; a click elsewhere commits and keeps the focus where it went; Shift+Tab goes back to the node', async () => {
      const { events, tree } = await setup('renamable');
      item('ops').focus();

      await userEvent.keyboard('{F2}');
      await expect.poll(() => focused()).toBe(input());
      await userEvent.keyboard('X{Escape}');
      expect([events, current()]).toEqual([[], 'ops']);

      await userEvent.keyboard('{F2}');
      await expect.poll(() => focused()).toBe(input());
      await userEvent.keyboard('Delivery');
      await userEvent.click(row('sales'));
      expect(events[0]).toEqual(['itemRename', { key: 'ops', label: 'Delivery', previousLabel: 'Operations' }]);
      expect([current(), tree.selected]).toEqual(['sales', ['sales']]);

      events.length = 0;
      await userEvent.keyboard('{F2}');
      await expect.poll(() => focused()).toBe(input());
      await userEvent.keyboard('Shop');
      await userEvent.tab({ shift: true });
      expect([events.map(([type]) => type), current(), input()]).toEqual([['itemRename'], 'sales', null]);
    });

    it('items given again while renaming: the field keeps its text and the focus, nothing is committed', async () => {
      const { events, tree } = await setup('renamable');
      item('ops').focus();
      await userEvent.keyboard('{F2}');
      await expect.poll(() => focused()).toBe(input());
      await userEvent.keyboard('Delivery');

      tree.items = ITEMS().reverse();
      await expect.poll(() => keys()[0]).toBe('hr');
      expect([input().value, focused(), events]).toEqual(['Delivery', input(), []]);
    });

    it('the node renamed moves to another branch: its field follows, with its text and the focus', async () => {
      const { events, tree } = await setup('renamable');
      tree.expanded = ['ops', 'sales'];
      await nextFrame();
      item('max').focus();
      await userEvent.keyboard('{F2}');
      await expect.poll(() => focused()).toBe(input());
      await userEvent.keyboard('Maxine');

      const items = ITEMS();
      items[2].children.push(items[1].children.pop());
      tree.items = items;
      await expect.poll(() => item('max').getAttribute('aria-level') === '2' && item('sales').contains(input())).toBe(true);
      expect([input().value, focused(), events]).toEqual(['Maxine', input(), []]);
      await userEvent.keyboard('{Enter}');
      expect(events).toEqual([['itemRename', { key: 'max', label: 'Maxine', previousLabel: 'Max' }]]);
      expect(current()).toBe('max');
    });

    it('startRename and reveal, the methods, show the node first', async () => {
      const { tree, events } = await setup();

      await tree.startRename('ada');
      await expect.poll(() => focused()).toBe(input());
      expect([tree.expanded, input().value]).toEqual([['web', 'eng'], 'Ada']);
      await userEvent.keyboard('{Escape}');
      await tree.reveal('max');
      expect([item('max') !== null, current(), events]).toEqual([true, 'ada', []]);
    });
  });

  describe('context menu', () => {
    it('a right click and Shift+F10 ask for it once, at the node', async () => {
      const { tree, events } = await setup();
      const natives: boolean[] = [];
      tree.addEventListener('itemContextMenu', event => event.preventDefault());
      document.addEventListener('contextmenu', event => natives.push(event.defaultPrevented));

      await userEvent.click(row('ops'), { button: 'right' });
      expect(events).toEqual([['itemContextMenu', { key: 'ops', x: expect.any(Number), y: expect.any(Number) }]]);
      expect(natives).toEqual([true]);
      events.length = 0;
      await userEvent.keyboard('{Shift>}{F10}{/Shift}');
      const label = boxOf(row('ops').querySelector('.ds-tree__label'));
      expect(events).toEqual([['itemContextMenu', { key: 'ops', x: label.left, y: label.bottom }]]);
    });
  });

  describe('drag with the mouse', () => {
    it('out of the tree, selects no text of the page', async () => {
      await setup('movable');
      const text = document.body.appendChild(Object.assign(document.createElement('p'), { textContent: 'A paragraph of the page, after the tree.' }));
      const box = boxOf(text);

      await dragTo('sales', [box.left + 120, box.top + box.height / 2]);
      expect(window.getSelection().toString()).toBe('');
      await mouse.up();
    });

    it('a small move is a click, not a drag', async () => {
      const { tree, events } = await setup('movable');
      const [x, y] = point('ops');

      await mouse.move(x, y);
      await mouse.down();
      await mouse.move(x + 3, y);
      await mouse.up();
      expect(tree.selected).toEqual(['ops']);
      expect(events.map(([type]) => type)).toEqual(['selectedChange']);
    });

    it('into a branch: outlined, then moved; the release is not a click', async () => {
      const { tree, events } = await setup('movable');

      await dragTo('sales', point('ops'));
      expect(row('ops').classList.contains('--drop-inside')).toBe(true);
      expect(item('sales').classList.contains('--dragging')).toBe(true);
      expect(status()).toBe('Sales picked up.');
      await mouse.up();
      await nextFrame();

      expect(events).toEqual([
        ['itemMove', { keys: ['sales'], parent: 'ops', index: 1 }],
        ['expandChange', { key: 'ops', expanded: true, keys: ['ops'] }],
      ]);
      expect([tree.selected, row('ops').classList.contains('--drop-inside')]).toEqual([[], false]);
      expect(status()).toBe('Sales moved into Operations, position 2.');
    });

    it('before and after a node, with a drop line at its level; under the tree: the end of the top level', async () => {
      const { tree, events } = await setup('movable');
      tree.expanded = ['eng'];
      await nextFrame();
      const line = () => document.querySelector<HTMLElement>('.ds-tree__drop');

      await dragTo('sales', point('eve', 0.2));
      expect(line().classList.contains('--before')).toBe(true);
      expect(line().closest('.ds-tree__item')).toBe(item('eve'));
      expect(boxOf(line()).top).toBeCloseTo(boxOf(row('eve')).top - 1, 0);
      // Indented as the node, one level in.
      expect(boxOf(line()).left - boxOf(row('eve')).left).toBeCloseTo(24, 0);
      // Under an expanded branch: before its first child.
      await mouse.move(...point('eng', 0.9));
      await nextFrame();
      expect(line().closest('.ds-tree__item')).toBe(item('web'));
      await mouse.move(...point('ops', 0.1));
      await nextFrame();
      expect(line().closest('.ds-tree__item')).toBe(item('ops'));

      const list = boxOf(document.querySelector('.ds-tree__list'));
      await mouse.move(list.left + 50, list.bottom - 4);
      await nextFrame();
      expect(line().classList.contains('--end')).toBe(true);
      await mouse.move(...point('eve', 0.8));
      await nextFrame();
      expect(line().classList.contains('--after')).toBe(true);
      await mouse.up();
      expect(events[0]).toEqual(['itemMove', { keys: ['sales'], parent: 'eng', index: 2 }]);
      expect(line()).toBeNull();
    });

    it.each([
      ['itself', 'eng', 'eng'],
      ['a descendant', 'eng', 'web'],
      ['a disabled node (over its child)', 'sales', 'kid'],
    ])('never into %s: no indicator, no event', async (_, from, to) => {
      const items = ITEMS();
      items[3].children = [{ key: 'kid', label: 'Intern' }];
      const { tree, events } = await setup('movable', items);
      tree.expanded = ['eng', 'hr'];
      await nextFrame();

      await dragTo(from, point(to, 0.9));
      expect(document.querySelector('.ds-tree__drop, .--drop-inside')).toBeNull();
      await mouse.up();
      expect(events.filter(([type]) => type === 'itemMove')).toEqual([]);
      expect(status()).toMatch(/^Move of .* cancelled\.$/);
    });

    it('a disabled branch is not entered: before or after it only', async () => {
      const { events } = await setup('movable');

      await dragTo('sales', point('hr', 0.6));
      expect(document.querySelector('.--drop-inside')).toBeNull();
      await mouse.up();
      expect(events[0]).toEqual(['itemMove', { keys: ['sales'], parent: null, index: 3 }]);
    });

    it('a disabled node is not dragged; out of the tree, the drop is cancelled', async () => {
      const { events } = await setup('movable');

      await dragTo('hr', point('ops'));
      expect(document.querySelector('.--drop-inside')).toBeNull();
      await mouse.up();

      await dragTo('sales', [700, 400]);
      // Over the text of the page: none of it is selected.
      expect(window.getSelection().toString()).toBe('');
      await mouse.up();
      expect(events.filter(([type]) => type === 'itemMove')).toEqual([]);
      expect(status()).toBe('Move of Sales cancelled.');
    });

    it('Escape cancels, and does not reach the document', async () => {
      const { events } = await setup('movable');
      const documentKeys = recordEvents(document, ['keydown'], event => (event as KeyboardEvent).key);

      await dragTo('sales', point('ops'));
      await userEvent.keyboard('{Escape}');
      await expect.poll(() => document.querySelector('.--drop-inside')).toBeNull();
      await mouse.up();
      await nextFrame();
      expect(events).toEqual([]);
      expect(documentKeys).not.toContain('Escape');
      expect(status()).toBe('Move of Sales cancelled.');
      // The next click is a click.
      await userEvent.click(row('ops'));
      expect(events.map(([type]) => type)).toEqual(['selectedChange']);
    });

    it('a collapsed branch the pointer stays on expands', async () => {
      const { tree, events } = await setup('movable');

      await dragTo('sales', point('eng'));
      expect(tree.expanded).toEqual([]);
      await expect.poll(() => tree.expanded, { timeout: 2000 }).toEqual(['eng']);
      expect(events).toEqual([['expandChange', { key: 'eng', expanded: true, keys: ['eng'] }]]);
      await mouse.up();
    });

    it('scrolls near the edges of the scrolled part', async () => {
      const many = Array.from({ length: 40 }, (_, index) => ({ key: `n${index}`, label: `Node ${index}` }));
      const { events } = await setup('movable', many, 'height: 200px; overflow: auto');
      const scroller = document.querySelector('ds-tree').parentElement;
      const box = boxOf(scroller);

      await dragTo('n1', [box.left + 50, box.bottom - 5]);
      await expect.poll(() => scroller.scrollTop, { timeout: 3000 }).toBeGreaterThan(200);
      await mouse.move(box.left + 50, box.top + 5);
      await expect.poll(() => scroller.scrollTop, { timeout: 3000 }).toBe(0);
      await mouse.move(...point('n0', 0.2));
      await mouse.up();
      expect(events.filter(([type]) => type === 'itemMove')).toHaveLength(1);
    });

    it('scrolls the page too near the bottom of the viewport', async () => {
      const many = Array.from({ length: 60 }, (_, index) => ({ key: `n${index}`, label: `Node ${index}` }));
      const { events } = await setup('movable', many, 'height: 300px; overflow: auto');
      document.body.append(Object.assign(document.createElement('div'), { style: 'height: 2000px' }));
      const [x] = point('n1');

      await dragTo('n1', [x, window.innerHeight - 5]);
      await expect.poll(() => window.scrollY, { timeout: 3000 }).toBeGreaterThan(100);
      await userEvent.keyboard('{Escape}');
      await mouse.up();
      expect(events.filter(([type]) => type === 'itemMove')).toEqual([]);
      window.scrollTo(0, 0);
    });

    it('the loss of the capture of the pointer cancels the drag', async () => {
      const { events } = await setup('movable');
      const pointers = recordEvents(document.querySelector('ds-tree'), ['pointerdown'], event => (event as PointerEvent).pointerId);

      await dragTo('sales', point('ops'));
      document.querySelector('ds-tree').releasePointerCapture(pointers[0]);
      await mouse.move(...point('ops', 0.4));
      await expect.poll(() => status()).toBe('Move of Sales cancelled.');
      await expect.poll(() => document.querySelector('.--drop-inside, .--dragging')).toBeNull();
      await mouse.up();
      expect(events.filter(([type]) => type === 'itemMove')).toEqual([]);
    });

    it('several selected nodes move together', async () => {
      const { tree, events } = await setup('movable multiple');
      tree.selected = ['ops', 'sales'];
      await nextFrame();

      await dragTo('sales', point('eng'));
      expect(status()).toBe('2 items picked up.');
      await mouse.up();
      expect(events[0]).toEqual(['itemMove', { keys: ['ops', 'sales'], parent: 'eng', index: 2 }]);
    });

    it('the dragged node goes away: the drag is cancelled', async () => {
      const { tree, events } = await setup('movable');

      await dragTo('sales', point('ops'));
      tree.items = ITEMS().filter(node => node.key !== 'sales');
      await expect.poll(() => status()).toBe('Move of Sales cancelled.');
      await expect.poll(() => document.querySelector('.--drop-inside, .--dragging')).toBeNull();
      await mouse.up();
      expect(events).toEqual([]);
    });

    it('without movable, no drag', async () => {
      const { events } = await setup();

      await dragTo('sales', point('ops'));
      await mouse.up();
      expect(events.filter(([type]) => type === 'itemMove')).toEqual([]);
      expect(document.querySelector('.ds-tree__instructions')).toBeNull();
    });
  });

  describe('a finger', () => {
    const many = () => Array.from({ length: 40 }, (_, index) => ({ key: `n${index}`, label: `Node ${index}`, ...(index === 5 ? { children: [] as Node[] } : {}) }));

    it('that moves at once scrolls: no drag', async () => {
      const { events } = await setup('movable', many(), 'height: 300px; overflow: auto');
      const scroller = document.querySelector('ds-tree').parentElement;
      const [x, y] = point('n6');

      await touch.start(x, y);
      for (let step = 1; step <= 5; step++) {
        await touch.move(x, y - step * 30);
      }
      await touch.end();
      await expect.poll(() => scroller.scrollTop).toBeGreaterThan(0);
      expect(events.filter(([type]) => type === 'itemMove')).toEqual([]);
      expect(document.querySelector('.--dragging')).toBeNull();
    });

    it('that stays, then moves, drags the node without scrolling', async () => {
      const { events } = await setup('movable', many(), 'height: 300px; overflow: auto');
      const scroller = document.querySelector('ds-tree').parentElement;
      const [x, y] = point('n2');
      // Away from the edges, which would scroll the drag.
      const [toX, toY] = point('n5');

      await touch.start(x, y);
      await wait(600);
      await expect.poll(() => item('n2').classList.contains('--dragging')).toBe(true);
      await touch.move(x, (y + toY) / 2);
      await touch.move(toX, toY);
      await touch.end();
      await expect.poll(() => events.find(([type]) => type === 'itemMove')).toEqual(['itemMove', { keys: ['n2'], parent: 'n5', index: 0 }]);
      expect(scroller.scrollTop).toBe(0);
    });

    it('that stays and is lifted asks for the menu', async () => {
      const { events } = await setup('movable', many(), 'height: 300px; overflow: auto');

      await touch.start(...point('n3'));
      await wait(600);
      await touch.end();
      await expect.poll(() => events.map(([type]) => type)).toEqual(['itemContextMenu']);
      expect((events[0][1] as { key: string }).key).toBe('n3');
    });
  });

  it('2,000 shown nodes: rendered, walked and searched without delay', async () => {
    const many = Array.from({ length: 100 }, (_, group) => ({
      key: `g${group}`,
      label: `Group ${group}`,
      children: Array.from({ length: 20 }, (_, index) => ({ key: `g${group}-${index}`, label: `Node ${group}.${index}`, icon: 'search', badges: [{ label: '1' }] })),
    }));
    const { tree } = await setup('multiple', many);
    let start = performance.now();
    tree.expanded = many.map(node => node.key);
    await expect.poll(() => keys().length, { timeout: 10000 }).toBe(2100);
    expect(performance.now() - start).toBeLessThan(8000);

    item('g0').focus();
    await nextFrame();
    start = performance.now();
    for (let step = 0; step < 10; step++) {
      await userEvent.keyboard('{ArrowDown}');
    }
    await userEvent.keyboard('{End}');
    await nextFrame();
    expect(current()).toBe('g99-19');
    expect(performance.now() - start).toBeLessThan(3000);
    start = performance.now();
    await userEvent.keyboard('{Control>}a{/Control}');
    await nextFrame();
    expect(tree.selected).toHaveLength(2100);
    expect(performance.now() - start).toBeLessThan(3000);
  });

  it('forced colors: the selected row in the colors of a selection; less motion: no transition', async () => {
    const { tree } = await setup('movable');
    tree.selected = ['ops'];
    await setForcedColors(true);
    await nextFrame();

    expect(getComputedStyle(row('ops')).backgroundColor).not.toBe(getComputedStyle(row('sales')).backgroundColor);
    await setReducedMotion(true);
    expect(parseFloat(getComputedStyle(row('ops')).transitionDuration)).toBeLessThan(0.001);
  });
});
