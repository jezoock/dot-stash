import { h } from '@stencil/core';
import { describe, expect, it, vi } from 'vitest';
import './tree';
import '../badge/badge';
import '../icon/icon';
import { keydown, renderPage, trackFocus, wait } from '../../../test/helpers';
import { buildTreeModel, foldText, getMovableKeys, getNearestKey, resolveMove } from './tree.model';
import { DSTreeNode } from './tree.types';

type Tree = HTMLElement & {
  items: DSTreeNode[] | string;
  expanded: string[] | string;
  selected: string[] | string;
  multiple: boolean;
  renamable: boolean;
  movable: boolean;
  labels: string | object;
  expandAll: () => Promise<void>;
  collapseAll: () => Promise<void>;
  reveal: (key: string) => Promise<void>;
  setFocus: (key?: string) => Promise<void>;
  startRename: (key: string) => Promise<void>;
};

// An organisation: two departments, a team in one of them, and a role without anyone yet.
const ITEMS = (): DSTreeNode[] => [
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
  { key: 'ops', label: 'Operations', children: [] },
  { key: 'sales', label: 'Sales', expandable: true },
  { key: 'hr', label: 'Human resources', disabled: true },
];

const EVENTS = ['selectedChange', 'itemActivate', 'expandChange', 'itemRename', 'itemMove', 'itemContextMenu'];

describe('ds-tree', () => {
  const render = async (props: Record<string, unknown> = {}) => {
    const page = await renderPage(() => <ds-tree label="Organisation" items={ITEMS()} {...props}></ds-tree>);
    const tree = page.body.querySelector('ds-tree') as unknown as Tree;
    const focused = trackFocus();
    const events: [string, unknown][] = [];
    EVENTS.forEach(type => tree.addEventListener(type, (event: CustomEvent) => events.push([type, event.detail])));

    const list = () => tree.querySelector<HTMLElement>('.ds-tree__list');
    const items = () => Array.from(tree.querySelectorAll<HTMLElement>('.ds-tree__item'));
    const keys = () => items().map(item => item.getAttribute('data-key'));
    const item = (key: string) => tree.querySelector<HTMLElement>(`[data-key="${key}"]`);
    const row = (key: string) => item(key).querySelector<HTMLElement>('.ds-tree__row');
    const status = () => tree.querySelector('.ds-tree__status').textContent.replace(/\u00a0$/, '');
    const input = () => tree.querySelector<HTMLInputElement>('.ds-tree__input');
    const current = () => focused().getAttribute('data-key');
    const attributes = (name: string) => items().map(each => each.getAttribute(name));
    /** A key on the focused element, then the render. */
    const press = async (key: string, init: KeyboardEventInit = {}) => {
      const event = keydown(focused(), key, init);
      await page.waitForChanges();
      return event;
    };
    const focus = async (key: string) => {
      item(key).focus();
      await page.waitForChanges();
    };
    const click = async (element: Element, init: MouseEventInit = {}, type = 'click') => {
      element.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, detail: 1, ...init }));
      await page.waitForChanges();
    };
    const set = async (values: Partial<Tree>) => {
      Object.assign(tree, values);
      await page.waitForChanges();
    };
    return { page, tree, focused, events, list, items, keys, item, row, status, input, current, attributes, press, focus, click, set };
  };

  describe('rendering', () => {
    it('a named tree of treeitems with their level, set and position; aria-expanded on the branches only; one Tab stop', async () => {
      const { list, keys, attributes, item } = await render({ expanded: ['eng'] });

      expect(list()).toEqualAttributes({ 'class': 'ds-tree__list', 'role': 'tree', 'aria-label': 'Organisation' });
      expect(keys()).toEqual(['eng', 'web', 'eve', 'ops', 'sales', 'hr']);
      expect(attributes('role')).toEqual(Array(6).fill('treeitem'));
      expect(attributes('aria-level')).toEqual(['1', '2', '2', '1', '1', '1']);
      expect(attributes('aria-setsize')).toEqual(['4', '2', '2', '4', '4', '4']);
      expect(attributes('aria-posinset')).toEqual(['1', '1', '2', '2', '3', '4']);
      expect(attributes('aria-expanded')).toEqual(['true', 'false', null, 'false', 'false', null]);
      expect(attributes('aria-selected')).toEqual(Array(6).fill('false'));
      expect(attributes('aria-disabled')).toEqual([null, null, null, null, null, 'true']);
      expect(attributes('tabindex')).toEqual(['0', '-1', '-1', '-1', '-1', '-1']);
      expect(item('eng').querySelector('ul')).toEqualAttributes({ class: 'ds-tree__group', role: 'group' });
      expect(item('eng')).toHaveClasses(['--branch', '--expanded']);
    });

    it('collapsed branches are not rendered; an empty branch and an expandable one are branches without a group', async () => {
      const { keys, item, set } = await render();

      expect(keys()).toEqual(['eng', 'ops', 'sales', 'hr']);
      await set({ expanded: ['ops', 'sales', 'eve'] });
      expect([item('ops').getAttribute('aria-expanded'), item('sales').getAttribute('aria-expanded')]).toEqual(['true', 'true']);
      expect(item('ops').querySelector('ul')).toBeNull();
      expect(keys()).toEqual(['eng', 'ops', 'sales', 'hr']);
    });

    it('each node named by its label and badges, with a decorative icon', async () => {
      const { item } = await render();
      const node = item('eng');
      const [label, badges] = node.getAttribute('aria-labelledby').split(' ');

      expect(node.querySelector(`#${label}`).textContent).toBe('Engineering');
      expect(node.querySelector(`#${badges}`).textContent).toContain('12');
      expect(node.querySelector('ds-badge').getAttribute('type')).toBe('info');
      expect(node.querySelector('ds-icon')).toHaveClasses(['ds-icon', 'ds-tree__icon', '--search']);
      expect(node.querySelector('ds-icon').getAttribute('aria-hidden')).toBe('true');
      expect(item('ops').getAttribute('aria-labelledby').split(' ')).toHaveLength(1);
    });

    it('items, expanded and selected as JSON strings, selected also as one key; mods and the classes of the state', async () => {
      const { page, keys, attributes, tree, set } = await render({
        items: JSON.stringify(ITEMS()),
        expanded: '["eng"]',
        selected: 'eve',
        mods: 'compact,dense',
        movable: true,
        renamable: true,
        multiple: true,
      });

      expect(keys()).toEqual(['eng', 'web', 'eve', 'ops', 'sales', 'hr']);
      expect(tree).toHaveClasses(['ds-tree', '--compact', '--dense', '--movable', '--renamable', '--multiple']);
      expect(tree.querySelector('[role="tree"]').getAttribute('aria-multiselectable')).toBe('true');
      expect(attributes('aria-selected')).toEqual(['false', 'false', 'true', 'false', 'false', 'false']);
      // The selected node is the Tab stop.
      expect(attributes('tabindex')).toEqual(['-1', '-1', '0', '-1', '-1', '-1']);
      await set({ selected: '["ops"]' });
      expect(attributes('aria-selected')).toEqual(['false', 'false', 'false', 'true', 'false', 'false']);
      expect(page.body.querySelectorAll('.ds-tree__instructions')).toHaveLength(1);
    });

    it('invalid JSON is logged; nodes without a key or with the key of another one are left out', async () => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const { keys, set, list } = await render({ items: '[{', expanded: '[', labels: '{' });

      expect(keys()).toEqual([]);
      expect(list().getAttribute('tabindex')).toBe('-1');
      await set({ items: [{ key: 'a', label: 'A' }, { key: 'a', label: 'Again' }, { label: 'No key' } as DSTreeNode] });
      expect(keys()).toEqual(['a']);
      expect(list().hasAttribute('tabindex')).toBe(false);
      expect(error).toHaveBeenCalled();
      expect(warn).toHaveBeenCalledTimes(2);
    });
  });

  describe('keyboard', () => {
    it('Up, Down, Home and End walk the shown nodes and move the Tab stop, without selecting', async () => {
      const { focus, press, current, attributes, events } = await render({ expanded: ['eng'] });

      await focus('eng');
      const down = await press('ArrowDown');
      expect([current(), down.defaultPrevented]).toEqual(['web', true]);
      expect(attributes('tabindex')).toEqual(['-1', '0', '-1', '-1', '-1', '-1']);
      await press('End');
      expect(current()).toBe('hr');
      await press('ArrowDown');
      expect(current()).toBe('hr');
      await press('Home');
      await press('ArrowUp');
      expect(current()).toBe('eng');
      expect(events).toEqual([]);
    });

    it('Right opens a branch then goes to its first child; Left closes it, then goes to the parent', async () => {
      const { focus, press, current, events, tree } = await render();

      await focus('eng');
      await press('ArrowRight');
      expect(events).toEqual([['expandChange', { key: 'eng', expanded: true, keys: ['eng'] }]]);
      expect(tree.expanded).toEqual(['eng']);
      await press('ArrowRight');
      expect(current()).toBe('web');
      await press('ArrowRight');
      await press('ArrowRight');
      expect(current()).toBe('ada');
      await press('ArrowRight');
      expect(current()).toBe('ada');
      await press('ArrowLeft');
      expect(current()).toBe('web');
      await press('ArrowLeft');
      expect(events[events.length - 1]).toEqual(['expandChange', { key: 'web', expanded: false, keys: ['eng'] }]);
      await press('ArrowLeft');
      await press('ArrowLeft');
      expect([current(), tree.expanded]).toEqual(['eng', []]);
    });

    it('from right to left, Left opens and Right closes', async () => {
      const { focus, press, tree, page } = await render();
      const original = window.getComputedStyle;
      vi.stubGlobal('getComputedStyle', (element: Element) => (element === (tree as unknown) ? { direction: 'rtl' } : original(element)));

      await focus('eng');
      await press('ArrowRight');
      expect(tree.expanded).toEqual([]);
      await press('ArrowLeft');
      expect(tree.expanded).toEqual(['eng']);
      await press('ArrowRight');
      expect(tree.expanded).toEqual([]);
      await page.waitForChanges();
    });

    it('* expands the sibling branches, each with its event', async () => {
      const { focus, press, tree, events } = await render();

      await focus('hr');
      await press('*');
      expect(tree.expanded).toEqual(['eng', 'ops', 'sales']);
      expect(events.map(([, detail]) => (detail as { key: string }).key)).toEqual(['eng', 'ops', 'sales']);
    });

    it('the typed characters go to the next node whose label starts with them, without case nor accents', async () => {
      const { focus, press, current } = await render({ expanded: ['eng'] });

      await focus('eng');
      await press('e');
      expect(current()).toBe('eve');
      await press('e');
      expect(current()).toBe('eng');
      await wait(550);
      await press('h');
      await press('u');
      await press('m');
      await press('a');
      await press('n');
      await press(' ');
      await press('r');
      expect(current()).toBe('hr');
      await wait(550);
      await press('E');
      await press('v');
      expect(current()).toBe('eve');
      await wait(550);
      // With Control or Command, the keys are the page's.
      const shortcut = await press('o', { ctrlKey: true });
      expect([current(), shortcut.defaultPrevented]).toEqual(['eve', false]);
    });

    it('Space selects one node; Enter activates it, and opens or closes a branch unless cancelled', async () => {
      const { focus, press, events, tree, item } = await render();

      await focus('ops');
      await press(' ');
      expect([tree.selected, item('ops').getAttribute('aria-selected')]).toEqual([['ops'], 'true']);
      await press(' ');
      expect(events).toEqual([['selectedChange', { keys: ['ops'] }]]);
      events.length = 0;

      await press('Enter');
      expect(events.map(([type]) => type)).toEqual(['itemActivate', 'expandChange']);
      expect(tree.expanded).toEqual(['ops']);
      tree.addEventListener('itemActivate', event => event.preventDefault());
      await press('Enter');
      expect(tree.expanded).toEqual(['ops']);
    });

    it('a disabled node takes the focus, but is neither selected, activated nor renamed', async () => {
      const { focus, press, events, current, input } = await render({ renamable: true, movable: true });

      await focus('sales');
      await press('ArrowDown');
      expect(current()).toBe('hr');
      await press(' ');
      await press('Enter');
      await press('F2');
      expect(events).toEqual([]);
      expect(input()).toBeNull();
    });

    it('multiple: Space toggles, Shift extends from the anchor, Control+A takes all, in the order of the tree', async () => {
      const { focus, press, tree, events } = await render({ expanded: ['eng'], multiple: true });

      await focus('eve');
      await press(' ');
      await press('ArrowUp', { shiftKey: true });
      await press('ArrowUp', { shiftKey: true });
      expect(tree.selected).toEqual(['eng', 'web', 'eve']);
      await press('ArrowDown', { shiftKey: true });
      expect(tree.selected).toEqual(['web', 'eve']);
      await press('End', { shiftKey: true });
      expect(tree.selected).toEqual(['eve', 'ops', 'sales']);
      await press('Home');
      await press(' ', { ctrlKey: true });
      expect(tree.selected).toEqual(['eng', 'eve', 'ops', 'sales']);
      await press(' ');
      expect(tree.selected).toEqual(['eve', 'ops', 'sales']);
      await press(' ', { shiftKey: true });
      expect(tree.selected).toEqual(['eng']);
      await press('a', { metaKey: true });
      expect(tree.selected).toEqual(['eng', 'web', 'eve', 'ops', 'sales']);
      expect(events.every(([type]) => type === 'selectedChange')).toBe(true);
    });
  });

  describe('pointer', () => {
    it('a click selects and focuses; the chevron expands without selecting; a double click activates', async () => {
      const { click, row, item, events, tree, current } = await render();

      await click(row('ops'));
      expect([tree.selected, current()]).toEqual([['ops'], 'ops']);
      await click(row('eng').querySelector('.ds-tree__toggle'));
      expect([tree.selected, tree.expanded]).toEqual([['ops'], ['eng']]);
      events.length = 0;
      await click(row('eng').querySelector('.ds-tree__label'), {}, 'dblclick');
      expect(events.map(([type]) => type)).toEqual(['itemActivate', 'expandChange']);
      // A click without a pointer on the node itself (a game pad).
      await click(item('sales'), { detail: 0 });
      expect(tree.selected).toEqual(['sales']);
      await click(row('hr'));
      expect([tree.selected, current()]).toEqual([['sales'], 'hr']);
    });

    it('multiple: Control or Command toggles, Shift selects a range, Control+Shift adds it', async () => {
      const { click, row, tree } = await render({ expanded: ['eng'], multiple: true });

      await click(row('web'));
      await click(row('ops'), { shiftKey: true });
      expect(tree.selected).toEqual(['web', 'eve', 'ops']);
      await click(row('eve'), { ctrlKey: true });
      expect(tree.selected).toEqual(['web', 'ops']);
      await click(row('sales'), { metaKey: true });
      expect(tree.selected).toEqual(['web', 'ops', 'sales']);
      await click(row('eng'), { shiftKey: true, ctrlKey: true });
      expect(tree.selected).toEqual(['eng', 'web', 'eve', 'ops', 'sales']);
      await click(row('web'));
      expect(tree.selected).toEqual(['web']);
    });

    it('turning multiple off keeps one selected node', async () => {
      const { set, tree } = await render({ multiple: true, selected: ['ops', 'sales'] });

      await set({ multiple: false });
      expect(tree.selected).toEqual(['ops']);
    });
  });

  describe('context menu', () => {
    it('a right click asks for the menu of the node, at the pointer; the menu of the browser stays unless the page cancels', async () => {
      const { row, events, tree, page } = await render();
      const ask = async () => {
        const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 12, clientY: 34 });
        row('ops').dispatchEvent(event);
        await page.waitForChanges();
        return event.defaultPrevented;
      };

      expect(await ask()).toBe(false);
      expect(events).toEqual([['itemContextMenu', { key: 'ops', x: 12, y: 34 }]]);
      tree.addEventListener('itemContextMenu', event => event.preventDefault());
      expect(await ask()).toBe(true);
    });

    it('Shift+F10 and the ContextMenu key ask once: the contextmenu event of the browser that follows is not another request', async () => {
      const { focus, press, events, tree, item, page } = await render();

      await focus('ops');
      const first = await press('F10', { shiftKey: true });
      item('ops').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
      expect([events.map(([type]) => type), first.defaultPrevented]).toEqual([['itemContextMenu'], false]);

      tree.addEventListener('itemContextMenu', event => event.preventDefault());
      const second = await press('ContextMenu');
      const native = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
      item('ops').dispatchEvent(native);
      await page.waitForChanges();
      expect([events.length, second.defaultPrevented, native.defaultPrevented]).toEqual([2, true, true]);
    });
  });

  describe('when items change', () => {
    it('expansion, selection and focus are followed by key, without events', async () => {
      const { set, focus, current, tree, keys, events, item } = await render({ expanded: ['eng'], selected: ['eve'] });

      await focus('eve');
      const items = ITEMS();
      items.reverse();
      items[3].label = 'Research';
      await set({ items });
      expect(keys()).toEqual(['hr', 'sales', 'ops', 'eng', 'web', 'eve']);
      expect(current()).toBe('eve');
      expect([tree.expanded, tree.selected, item('eve').getAttribute('aria-selected')]).toEqual([['eng'], ['eve'], 'true']);
      expect(events).toEqual([]);
    });

    it.each([
      ['the next sibling', 'web', 'eve'],
      ['else the previous one', 'eve', 'web'],
      ['else the parent', 'ada', 'web'],
    ])('the focused node goes away: the focus goes to %s', async (_, removed, expected) => {
      const { set, focus, current, attributes, keys } = await render({ expanded: ['eng', 'web'] });
      const without = (nodes: DSTreeNode[]): DSTreeNode[] =>
        nodes.filter(node => node.key !== removed).map(node => (node.children ? { ...node, children: without(node.children) } : node));

      await focus(removed);
      await set({ items: without(ITEMS()) });
      expect(current()).toBe(expected);
      expect(attributes('tabindex')[keys().indexOf(expected)]).toBe('0');
    });

    it('all the nodes go away: the focus stays on the tree; they come back: on the first one', async () => {
      const { set, focus, focused, list, current } = await render();

      await focus('ops');
      await set({ items: [] });
      expect(focused()).toBe(list());
      await set({ items: ITEMS() });
      expect(current()).toBe('eng');
    });

    it('without the focus in the tree, it is not taken', async () => {
      const { set, focused, attributes } = await render();

      await set({ items: ITEMS().slice(1) });
      expect(focused()).toBe(document.body);
      expect(attributes('tabindex')).toEqual(['0', '-1', '-1']);
    });

    it('a branch collapsed around the focused node by the page gives it the focus', async () => {
      const { set, focus, current } = await render({ expanded: ['eng', 'web'] });

      await focus('ada');
      await set({ expanded: [] });
      expect(current()).toBe('eng');
    });

    it('lazy loading: the children of an expandable branch come after expandChange', async () => {
      const { tree, focus, press, keys, current } = await render();
      tree.addEventListener('expandChange', () => {
        const items = ITEMS();
        items[2] = { key: 'sales', label: 'Sales', children: [{ key: 'bob', label: 'Bob' }] };
        tree.items = items;
      });

      await focus('sales');
      await press('ArrowRight');
      expect(keys()).toContain('bob');
      await press('ArrowRight');
      expect(current()).toBe('bob');
    });
  });

  describe('methods', () => {
    it('expandAll expands the loaded branches, collapseAll closes them and keeps the focus in view; no events', async () => {
      const { tree, events, keys, focus, current, page } = await render();

      await tree.expandAll();
      await page.waitForChanges();
      expect(tree.expanded).toEqual(['eng', 'web', 'ops']);
      expect(keys()).toContain('ada');
      await focus('ada');
      await tree.collapseAll();
      await page.waitForChanges();
      expect([tree.expanded, current()]).toEqual([[], 'eng']);
      expect(events).toEqual([]);
    });

    it('reveal shows a node without the focus; setFocus shows it and focuses it, the Tab stop without a key', async () => {
      const { tree, keys, focused, current, events } = await render();

      await tree.reveal('ada');
      expect([tree.expanded, keys().includes('ada'), focused()]).toEqual([['web', 'eng'], true, document.body]);
      await tree.collapseAll();
      await tree.setFocus('ada');
      expect(current()).toBe('ada');
      await tree.setFocus('nobody');
      await tree.reveal('nobody');
      expect(current()).toBe('ada');
      focused().blur();
      await tree.setFocus();
      expect(current()).toBe('ada');
      expect(events).toEqual([]);
    });
  });

  describe('rename', () => {
    const start = async () => {
      const context = await render({ renamable: true });
      await context.focus('ops');
      await context.press('F2');
      return context;
    };
    const type = (input: HTMLInputElement, value: string) => {
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };

    it('F2 puts a named field with the label, focused, in the node; only with renamable', async () => {
      const { input, focused, item, tree } = await start();

      expect(input().value).toBe('Operations');
      expect(input().getAttribute('aria-label')).toBe('Rename Operations');
      expect(focused()).toBe(input());
      expect(item('ops')).toHaveClass('--renaming');
      expect(tree).toHaveClass('--renaming');

      const other = await render();
      await other.focus('ops');
      await other.press('F2');
      expect(other.input()).toBeNull();
    });

    it('Enter commits and gives the focus back to the node; the tree keeps its items', async () => {
      const { input, press, events, current, item, tree } = await start();

      type(input(), '  Production  ');
      const enter = await press('Enter');
      expect(events).toEqual([['itemRename', { key: 'ops', label: 'Production', previousLabel: 'Operations' }]]);
      expect([enter.defaultPrevented, input(), current()]).toEqual([true, null, 'ops']);
      expect(item('ops').querySelector('.ds-tree__label').textContent).toBe('Operations');
      expect((tree.items as DSTreeNode[])[1].label).toBe('Operations');
    });

    it('Escape cancels, goes no further, and gives the focus back', async () => {
      const { input, press, events, current, page } = await start();
      const outer = vi.fn();
      page.body.addEventListener('keydown', outer);

      type(input(), 'Production');
      await press('Escape');
      expect([events, input(), current()]).toEqual([[], null, 'ops']);
      expect(outer).not.toHaveBeenCalled();
    });

    it('an empty or unchanged label commits nothing', async () => {
      const { input, press, events } = await start();

      type(input(), '   ');
      await press('Enter');
      await press('F2');
      type(input(), 'Operations ');
      await press('Enter');
      expect(events).toEqual([]);
    });

    it('losing the focus commits, without taking it back', async () => {
      const { input, events, focus, current, page } = await start();

      type(input(), 'Production');
      await focus('eng');
      await page.waitForChanges();
      expect(events).toEqual([['itemRename', { key: 'ops', label: 'Production', previousLabel: 'Operations' }]]);
      expect([input(), current()]).toEqual([null, 'eng']);
    });

    it('the keys of the field are not those of the tree; an input method composing keeps Enter and Escape', async () => {
      const { input, press, events, tree, current, page } = await start();

      for (const key of ['ArrowDown', 'Home', ' ', '*', 'a']) {
        const event = await press(key);
        expect(event.defaultPrevented).toBe(false);
      }
      expect([tree.selected, tree.expanded, document.activeElement]).toEqual([[], [], input()]);

      await press('Enter', { isComposing: true } as KeyboardEventInit);
      input().dispatchEvent(new Event('compositionstart', { bubbles: true }));
      await press('Enter');
      await press('Escape');
      expect(input()).not.toBeNull();
      input().dispatchEvent(new Event('compositionend', { bubbles: true }));
      await press('Escape');
      expect([events, current(), input()]).toEqual([[], 'ops', null]);
      await page.waitForChanges();
    });

    it('clicks in the field do not select, activate nor open a menu of the tree', async () => {
      const { input, click, events } = await start();

      await click(input());
      await click(input(), {}, 'dblclick');
      await click(input(), {}, 'contextmenu');
      expect(events).toEqual([]);
      expect(input()).not.toBeNull();
    });

    it('startRename shows the node, even without renamable; the field keeps what is typed when items change', async () => {
      const { tree, input, focused, set, events, page } = await render();

      await tree.startRename('ada');
      await page.waitForChanges();
      expect([input().value, focused()]).toEqual(['Ada', input()]);
      type(input(), 'Ada L.');
      await set({ items: ITEMS().reverse() });
      expect([input().value, focused()]).toEqual(['Ada L.', input()]);
      expect(events).toEqual([]);
    });

    it('the node renamed goes away: the rename ends without an event, the focus stays in the tree', async () => {
      const { set, events, input, current } = await start();

      type(input(), 'Production');
      await set({ items: ITEMS().filter(node => node.key !== 'ops') });
      expect([input(), events, current()]).toEqual([null, [], 'sales']);
    });
  });

  describe('moves with the keyboard', () => {
    it('Control+X marks, Control+V moves into the focused branch, at its end; the tree keeps its items', async () => {
      const { focus, press, events, item, status, tree, keys } = await render({ movable: true, expanded: ['eng'] });

      await focus('eve');
      await press('x', { ctrlKey: true });
      expect([status(), item('eve').classList.contains('--marked')]).toEqual(['Évelyne picked up.', true]);
      await focus('ops');
      await press('v', { ctrlKey: true });
      expect(events).toEqual([
        ['itemMove', { keys: ['eve'], parent: 'ops', index: 0 }],
        ['expandChange', { key: 'ops', expanded: true, keys: ['eng', 'ops'] }],
      ]);
      expect(status()).toBe('Évelyne moved into Operations, position 1.');
      expect(item('eve').classList.contains('--marked')).toBe(false);
      expect(keys()).toEqual(['eng', 'web', 'eve', 'ops', 'sales', 'hr']);
      expect(tree.querySelector('[role="tree"]').getAttribute('aria-describedby')).toBe(tree.querySelector('.ds-tree__instructions').id);
    });

    it('after the focused leaf; the index is the one once the moved nodes are taken out', async () => {
      const { focus, press, events, status } = await render({ movable: true, expanded: ['eng', 'web'] });

      await focus('web');
      await press('x', { metaKey: true });
      await focus('eve');
      await press('v', { metaKey: true });
      // Engineering: web, eve → eve, web: the second place.
      expect(events).toEqual([['itemMove', { keys: ['web'], parent: 'eng', index: 1 }]]);
      events.length = 0;
      await focus('ada');
      await press('x', { ctrlKey: true });
      await focus('hr');
      await press('v', { ctrlKey: true });
      expect(events).toEqual([['itemMove', { keys: ['ada'], parent: null, index: 4 }]]);
      expect(status()).toBe('Ada moved to the top level, position 5.');
    });

    it('a move that changes nothing is told, without an event', async () => {
      const { focus, press, events, status } = await render({ movable: true, expanded: ['eng'] });

      await focus('eve');
      await press('x', { ctrlKey: true });
      await focus('web');
      await press('ArrowLeft');
      await focus('eng');
      await press('v', { ctrlKey: true });
      expect(events).toEqual([]);
      expect(status()).toBe('Évelyne moved into Engineering, position 2.');
    });

    it.each([
      ['itself', 'web', 'web'],
      ['its descendant', 'eng', 'web'],
      ['a disabled node', 'ops', 'hr'],
    ])('nothing goes into %s: told, and the mark stays', async (_, from, to) => {
      const hr: DSTreeNode = { key: 'hr', label: 'HR', disabled: true, children: [] };
      const { focus, press, events, status, item } = await render({ movable: true, expanded: ['eng'], items: [...ITEMS().slice(0, 3), hr] });

      await focus(from);
      await press('x', { ctrlKey: true });
      await focus(to);
      await press('v', { ctrlKey: true });
      expect(events).toEqual([]);
      expect(status()).toMatch(/cannot be moved there\.$/);
      expect(item(from).classList.contains('--marked')).toBe(true);
    });

    it('Escape cancels the mark and goes no further', async () => {
      const { focus, press, status, item, page } = await render({ movable: true });
      const outer = vi.fn();
      page.body.addEventListener('keydown', outer);

      await focus('ops');
      await press('x', { ctrlKey: true });
      outer.mockClear();
      await press('Escape');
      expect([status(), item('ops').classList.contains('--marked')]).toEqual(['Move of Operations cancelled.', false]);
      expect(outer).not.toHaveBeenCalled();
      // Without a mark, Escape and Control+V are the page's.
      expect((await press('Escape')).defaultPrevented).toBe(false);
      expect((await press('v', { ctrlKey: true })).defaultPrevented).toBe(false);
    });

    it('several selected nodes move together, without those inside another one; texts from labels', async () => {
      const { focus, press, events, status } = await render({
        movable: true,
        multiple: true,
        expanded: ['eng', 'web'],
        selected: ['eve', 'web', 'ada', 'hr'],
        labels: '{"grabbed": "{label} saisis.", "several": {"other": "{count} éléments"}}',
      });

      await focus('web');
      await press('x', { ctrlKey: true });
      expect(status()).toBe('2 éléments saisis.');
      await focus('ops');
      await press('v', { ctrlKey: true });
      expect(events[0]).toEqual(['itemMove', { keys: ['web', 'eve'], parent: 'ops', index: 0 }]);
    });

    it('a disabled node is not marked; without movable, the keys are the page’s', async () => {
      const { focus, press, status, set } = await render({ movable: true });

      await focus('hr');
      await press('x', { ctrlKey: true });
      expect(status()).toBe('Human resources cannot be moved there.');
      await set({ movable: false });
      await focus('ops');
      expect((await press('x', { ctrlKey: true })).defaultPrevented).toBe(false);
    });
  });
});

describe('ds-tree model', () => {
  const model = buildTreeModel(ITEMS());

  it('the nodes that can move: not disabled, not inside another one, in the order of the tree', () => {
    expect(getMovableKeys(model, ['ops', 'ada', 'eng', 'hr', 'nobody'])).toEqual(['eng', 'ops']);
  });

  it('a move: into a branch only, never into itself, a descendant or a disabled node', () => {
    const entry = (key: string) => model.entries.get(key);

    expect(resolveMove(model, ['eng'], entry('eng'), 0)).toBeNull();
    expect(resolveMove(model, ['eng'], entry('web'), 0)).toBeNull();
    expect(resolveMove(model, ['ops'], entry('eve'), 0)).toBeNull();
    expect(resolveMove(model, ['ops'], entry('hr'), 0)).toBeNull();
    expect(resolveMove(model, [], null, 0)).toBeNull();
    expect(resolveMove(model, ['ops'], null, 1)).toMatchObject({ index: 1, changes: false });
    expect(resolveMove(model, ['ops'], null, 2)).toMatchObject({ index: 1, changes: false });
    expect(resolveMove(model, ['ops'], null, 0)).toMatchObject({ index: 0, changes: true });
    expect(resolveMove(model, ['ops'], null, 4)).toMatchObject({ index: 3, changes: true });
  });

  it('the node that takes the place of a removed one, up the tree', () => {
    const only = (available: string[]) => (key: string) => available.includes(key);

    expect(getNearestKey(model, 'ada', only(['ops', 'eng']))).toBe('eng');
    expect(getNearestKey(model, 'ada', only(['sales', 'ops']))).toBe('ops');
    expect(getNearestKey(model, 'sales', only(['eng', 'ops']))).toBe('ops');
    expect(getNearestKey(model, 'sales', only([]))).toBeNull();
    expect(foldText('Évelyne ÀÇ')).toBe('evelyne ac');
  });
});
