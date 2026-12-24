import { Component, Element, Event, EventEmitter, forceUpdate, h, Host, Listen, Method, Prop, State, Watch } from '@stencil/core';
import { formatLabel, formatPluralLabel } from '../../utils/labels';
import { fromJSON, toClassList } from '../../utils/props';
import uuid from '../../utils/uuid';
import { PointerDrag } from '../../utils/drag';
import {
  DS_TREE_DRAG_EXPAND_DELAY,
  DS_TREE_DRAG_THRESHOLD,
  DS_TREE_LONG_PRESS_DELAY,
  DS_TREE_LONG_PRESS_SLOP,
  DS_TREE_SCROLL_EDGE,
  DS_TREE_SCROLL_STEP,
  DS_TREE_TYPE_AHEAD_DELAY,
  DSTreeDefaultLabels,
} from './tree.constants';
import { buildTreeModel, DSTreeEntry, DSTreeModel, DSTreeMove, foldText, getMovableKeys, getNearestKey, getShownEntries, isShown, resolveMove } from './tree.model';
import {
  DSTreeDropPosition,
  DSTreeExpandChangeDetail,
  DSTreeItemActivateDetail,
  DSTreeItemContextMenuDetail,
  DSTreeItemMoveDetail,
  DSTreeItemRenameDetail,
  DSTreeLabels,
  DSTreeNode,
  DSTreeSelectedChangeDetail,
} from './tree.types';

/** Where a dragged node would go: the move, and the row that shows it (`null`: after the whole tree). */
interface DropTarget {
  move: DSTreeMove;
  key: string | null;
  position: DSTreeDropPosition;
}

/** What a render reads of each node, found once. */
interface RenderState {
  tabKey: string | null;
  selected: Set<string>;
  marked: Set<string>;
  dragged: Set<string>;
}

/** A list of keys given as a prop: an array, its JSON string, or one key. */
const toKeys = (value: string[] | string | undefined | null, name: string): string[] => {
  if (Array.isArray(value)) {
    return value.map(String);
  }
  const text = String(value ?? '').trim();
  if (!text.startsWith('[')) {
    return text ? [text] : [];
  }
  try {
    return (JSON.parse(text) as unknown[]).map(String);
  } catch {
    console.error(`[ds-tree] ${name} is not valid JSON`);
    return [];
  }
};

/**
 * A tree of nodes the user walks, expands and selects: a table of contents, categories, an organisation chart. The nodes
 * are data (`items`), which the tree shows and never changes: a rename or a move the user asks for is only an event
 * (`itemRename`, `itemMove`), and the page gives the tree its new `items`. What is expanded and selected is kept by the
 * tree (`expanded`, `selected`), and followed by key, with the focus, when `items` changes.
 *
 * It follows the WAI-ARIA tree view pattern: `tree`, `treeitem` and `group` roles, one Tab stop, the arrow keys (Left and
 * Right reversed from right to left), Home, End, `*`, the typed characters, Enter (activate), Space (select), and Shift or
 * Control to select several nodes (`multiple`). With `renamable`, F2 edits the label of a node in place. With `movable`,
 * nodes are dragged with a pointer (a long press with a finger), or marked with Control+X and moved with Control+V. The
 * page shows its own context menu, if any, from `itemContextMenu`.
 */
@Component({
  tag: 'ds-tree',
  styleUrl: 'tree.scss',
})
export class DSTree {
  @Element() host: HTMLElement;

  /** The nodes of the tree (`DSTreeNode[]`, or its JSON string). A change is followed by key: give a new array, do not change the one given. */
  @Prop() items: DSTreeNode[] | string = [];
  /** The keys of the expanded branches (an array, or its JSON string). Set by the user's actions and by the methods. */
  @Prop({ mutable: true }) expanded: string[] | string = [];
  /** The keys of the selected nodes (an array or its JSON string, or one key). Set by the user's actions. */
  @Prop({ mutable: true }) selected: string[] | string = [];
  /** Several nodes can be selected: Control or Command and Shift with a click or the keys. */
  @Prop({ reflect: true }) multiple = false;
  /** The name of the tree (`aria-label`): what the nodes are ("Table of contents"). */
  @Prop() label: string;
  /** The texts of the tree (JSON as an attribute), to translate them: the instructions, the announcements, the name of the rename field (see the readme). */
  @Prop() labels: DSTreeLabels | string = {};
  /** F2 renames the node that has the focus (`itemRename`). */
  @Prop({ reflect: true }) renamable = false;
  /** The nodes can be moved, with a pointer or the keyboard (`itemMove`). */
  @Prop({ reflect: true }) movable = false;
  /** Comma-separated list (or array) of modifiers, rendered as `--<modifier>` classes on the component. */
  @Prop({ reflect: true }) mods: string | string[] = [];

  /** The user selected other nodes. */
  @Event() selectedChange: EventEmitter<DSTreeSelectedChangeDetail>;
  /** The user activated a node (Enter, a double click). A branch then expands or collapses, unless the event is cancelled. */
  @Event({ cancelable: true }) itemActivate: EventEmitter<DSTreeItemActivateDetail>;
  /** The user expanded or collapsed a branch: the moment to load the children of an `expandable` node. */
  @Event() expandChange: EventEmitter<DSTreeExpandChangeDetail>;
  /** The user gave a node another label (`renamable`): the page puts it in `items`. */
  @Event() itemRename: EventEmitter<DSTreeItemRenameDetail>;
  /** The user moved nodes (`movable`): the page moves them in `items`. */
  @Event() itemMove: EventEmitter<DSTreeItemMoveDetail>;
  /** The user asked for the menu of a node (right click, Shift+F10, the ContextMenu key). Cancel it to show a menu of the page instead of the browser's. */
  @Event({ cancelable: true }) itemContextMenu: EventEmitter<DSTreeItemContextMenuDetail>;

  /** The node in the Tab order: the last one that had the focus. */
  @State() focusedKey: string | null = null;
  @State() renamingKey: string | null = null;
  /** The nodes marked with Control+X. */
  @State() markedKeys: string[] = [];
  /** The nodes dragged by the pointer. */
  @State() dragKeys: string[] = [];
  @State() dropTarget: DropTarget | null = null;

  private rootId = `ds-tree-${uuid()}`;
  private model: DSTreeModel = buildTreeModel([]);
  private expandedKeys = new Set<string>();
  private selectedKeys: string[] = [];
  /** The nodes shown, in their order, until the items or the expanded branches change. */
  private shownCache: DSTreeEntry[] | null = null;
  /** A number per key, for the ids of the elements (a key may hold spaces). */
  private ids = new Map<string, number>();
  /** The node a range of selection starts from. */
  private anchorKey: string | null = null;
  private status: HTMLElement | undefined;
  private input: HTMLInputElement | undefined;
  /** What is typed in the rename field, and whether an input method is composing it. */
  private draft = '';
  private isComposing = false;
  private typed = '';
  private typedTimer: ReturnType<typeof setTimeout> | undefined;
  /** The label of the dragged nodes in the texts. */
  private dragLabel = '';
  private hoverKey: string | null = null;
  private hoverTimer: ReturnType<typeof setTimeout> | undefined;
  /** After a request of the menu from the keyboard: whether the page cancelled it, so that the `contextmenu` that follows is not another request. */
  private keyboardMenu: boolean | null = null;
  private hadFocus = false;
  private isRendering = false;
  private needsInputFocus = false;
  private afterRender: (() => void)[] = [];
  private drag: PointerDrag<string> | undefined;

  //#region DATA

  @Watch('items')
  itemsChangeHandler() {
    const previous = this.model;
    this.parseItems();
    const has = (key: string) => this.model.entries.has(key);

    if (this.focusedKey !== null && !has(this.focusedKey)) {
      this.focusedKey = getNearestKey(previous, this.focusedKey, key => has(key) && isShown(this.model.entries.get(key), this.expandedKeys));
    }
    if (this.renamingKey !== null && !has(this.renamingKey)) {
      this.renamingKey = null;
    }
    if (this.markedKeys.some(key => !has(key))) {
      this.markedKeys = this.markedKeys.filter(has);
    }
    if (this.dragKeys.some(key => !has(key))) {
      this.drag?.cancel();
    }
    // The nodes it names may be gone: the next move of the pointer finds it again.
    this.dropTarget = null;
  }

  @Watch('expanded')
  expandedChangeHandler() {
    this.expandedKeys = new Set(toKeys(this.expanded, 'expanded'));
    this.shownCache = null;
  }

  @Watch('selected')
  selectedChangeHandler() {
    this.selectedKeys = toKeys(this.selected, 'selected');
  }

  @Watch('multiple')
  multipleChangeHandler() {
    if (!this.multiple && this.selectedKeys.length > 1) {
      this.selected = this.selectedKeys.slice(0, 1);
    }
  }

  @Watch('movable')
  movableChangeHandler() {
    if (!this.movable) {
      this.drag?.cancel();
      this.markedKeys = [];
    }
  }

  private parseItems() {
    let items: DSTreeNode[] = [];
    try {
      const text = typeof this.items === 'string' && this.items.trim() === '';
      items = text ? [] : ((fromJSON(this.items ?? []) as DSTreeNode[]) ?? []);
    } catch {
      console.error('[ds-tree] items is not valid JSON');
    }
    this.model = buildTreeModel(items);
    this.shownCache = null;
  }

  private getShown(): DSTreeEntry[] {
    this.shownCache ??= getShownEntries(this.model, this.expandedKeys);
    return this.shownCache;
  }

  /** The node in the Tab order: the last one focused, else the first selected one that is shown, else the first one. */
  private getTabKey(): string | null {
    const { entries, roots } = this.model;
    const canHaveFocus = (entry: DSTreeEntry | undefined) => !!entry && isShown(entry, this.expandedKeys);

    if (this.focusedKey !== null && canHaveFocus(entries.get(this.focusedKey))) {
      return this.focusedKey;
    }
    const selected = this.selectedKeys
      .map(key => entries.get(key))
      .filter(canHaveFocus)
      .sort((a, b) => a.order - b.order);
    return (selected[0] ?? roots[0])?.key ?? null;
  }

  /** The texts: `labels` over the English defaults. */
  private getLabels(): Required<DSTreeLabels> {
    let labels: DSTreeLabels = {};
    try {
      labels = (fromJSON(this.labels ?? {}) as DSTreeLabels) ?? {};
    } catch {
      console.error('[ds-tree] labels is not valid JSON');
    }
    return { ...DSTreeDefaultLabels, ...labels };
  }

  //#endregion

  //#region LIFECYCLE

  connectedCallback() {
    this.drag ??= new PointerDrag<string>(
      this.host,
      {
        start: key => this.startDrag(key),
        over: (x, y) => this.dragOver(x, y),
        drop: () => this.drop(),
        cancel: () => this.cancelDrag(),
        longPress: (key, x, y) => this.itemContextMenu.emit({ key, x, y }),
      },
      {
        threshold: DS_TREE_DRAG_THRESHOLD,
        longPressDelay: DS_TREE_LONG_PRESS_DELAY,
        longPressSlop: DS_TREE_LONG_PRESS_SLOP,
        scrollEdge: DS_TREE_SCROLL_EDGE,
        scrollStep: DS_TREE_SCROLL_STEP,
      },
    );
  }

  componentWillLoad() {
    this.parseItems();
    this.expandedChangeHandler();
    this.selectedKeys = toKeys(this.selected, 'selected');
  }

  disconnectedCallback() {
    this.drag?.cancel();
    clearTimeout(this.typedTimer);
    clearTimeout(this.hoverTimer);
  }

  componentWillRender() {
    this.isRendering = true;
    const active = this.getActiveElement();
    this.hadFocus = !!active && this.host.contains(active);

    // A branch collapsed around the focused node: the focus goes to it.
    let entry = this.focusedKey === null ? undefined : this.model.entries.get(this.focusedKey);
    while (entry && !isShown(entry, this.expandedKeys)) {
      entry = entry.parent;
      this.focusedKey = entry.key;
    }
    const renamed = this.renamingKey === null ? undefined : this.model.entries.get(this.renamingKey);
    if (renamed && !isShown(renamed, this.expandedKeys)) {
      this.renamingKey = null;
    }
  }

  componentDidRender() {
    this.isRendering = false;

    if (this.needsInputFocus && this.input) {
      this.needsInputFocus = false;
      this.input.focus();
      this.input.select?.();
    } else if (this.hadFocus) {
      // The focused element left the page, or moved in it: the focus stays in the tree.
      const active = this.getActiveElement();
      const list = this.host.querySelector<HTMLElement>('.ds-tree__list');
      const tabKey = this.getTabKey();
      if (!active || !this.host.contains(active) || (active === list && tabKey !== null)) {
        if (this.renamingKey !== null && this.input) {
          this.input.focus();
        } else if (tabKey !== null) {
          this.focusItem(tabKey, false);
        } else {
          list?.focus({ preventScroll: true });
        }
      }
    }
    this.afterRender.splice(0).forEach(resolve => resolve());
  }

  /** Once the tree is rendered again. */
  private rendered(): Promise<void> {
    return new Promise(resolve => {
      this.afterRender.push(resolve);
      forceUpdate(this.host);
    });
  }

  //#endregion

  //#region METHODS

  /** Expands every branch whose children are in `items` (not the `expandable` ones without them). Emits no event. */
  @Method()
  async expandAll() {
    const branches = Array.from(this.model.entries.values())
      .filter(entry => Array.isArray(entry.node.children))
      .map(entry => entry.key);
    this.expanded = Array.from(new Set([...this.expandedKeys, ...branches]));
  }

  /** Collapses every branch; the focus goes to the top level node around it. Emits no event. */
  @Method()
  async collapseAll() {
    let entry = this.focusedKey === null ? undefined : this.model.entries.get(this.focusedKey);
    if (entry?.parent) {
      while (entry.parent) {
        entry = entry.parent;
      }
      this.moveFocusTo(entry.key);
    }
    this.expanded = [];
  }

  /** Shows a node: expands the branches around it (without an event) and scrolls to it, without moving the focus. */
  @Method()
  async reveal(key: string) {
    if (!this.model.entries.has(key)) {
      return;
    }
    this.expandAncestors(key);
    await this.rendered();
    this.scrollToItem(key);
  }

  /** Moves the focus to a node, shown first (by default, to the node in the Tab order). */
  @Method()
  async setFocus(key?: string) {
    const target = key ?? this.getTabKey();
    if (target === null || !this.model.entries.has(target)) {
      return;
    }
    this.expandAncestors(target);
    this.focusedKey = target;
    await this.rendered();
    this.focusItem(target);
  }

  /** Edits the label of a node in place, as F2 does (even without `renamable`: the page asks for it). Not a disabled node. */
  @Method()
  async startRename(key: string) {
    if (this.rename(key)) {
      await this.rendered();
    }
  }

  //#endregion

  //#region FOCUS, SELECTION, EXPANSION

  private idOf(key: string): string {
    let id = this.ids.get(key);
    if (id === undefined) {
      id = this.ids.size + 1;
      this.ids.set(key, id);
    }
    return `${this.rootId}-${id}`;
  }

  private getActiveElement(): Element | null {
    const root = this.host.getRootNode?.() as Document | undefined;
    return (root && root !== document && root.activeElement) || document.activeElement;
  }

  private itemOf(key: string): HTMLElement | null {
    return this.host.querySelector<HTMLElement>(`#${this.idOf(key)}`);
  }

  private scrollToItem(key: string) {
    this.itemOf(key)?.querySelector('.ds-tree__row')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }

  /** Focuses a node that is shown. Its row, not its whole branch, is scrolled into view. */
  private focusItem(key: string, scroll = true) {
    this.focusedKey = key;
    this.itemOf(key)?.focus({ preventScroll: true });
    if (scroll) {
      this.scrollToItem(key);
    }
  }

  /** The node in the Tab order, and the focus with it when the tree has it. */
  private moveFocusTo(key: string) {
    const active = this.getActiveElement();
    if (active && this.host.contains(active)) {
      this.focusItem(key);
    } else {
      this.focusedKey = key;
    }
  }

  /** The nodes of the keys, but the disabled and the missing ones, in the order of the tree. */
  private select(keys: string[]) {
    const next = Array.from(new Set(keys))
      .map(key => this.model.entries.get(key))
      .filter(entry => entry && !entry.node.disabled)
      .sort((a, b) => a.order - b.order)
      .map(entry => entry.key);

    const selected = new Set(this.selectedKeys);
    if (next.length !== this.selectedKeys.length || next.some(key => !selected.has(key))) {
      this.selected = next;
      this.selectedChange.emit({ keys: next });
    }
  }

  private selectOne(key: string) {
    if (!this.model.entries.get(key)?.node.disabled) {
      this.anchorKey = key;
      this.select([key]);
    }
  }

  private toggleSelection(key: string) {
    if (!this.model.entries.get(key)?.node.disabled) {
      this.anchorKey = key;
      this.select(this.selectedKeys.includes(key) ? this.selectedKeys.filter(other => other !== key) : [...this.selectedKeys, key]);
    }
  }

  /** The shown nodes from the anchor to a node, instead of the selection (or added to it). */
  private selectRange(to: string, add = false) {
    const shown = this.getShown();
    const end = shown.findIndex(entry => entry.key === to);
    let start = shown.findIndex(entry => entry.key === this.anchorKey);
    if (start < 0) {
      start = end;
      this.anchorKey = to;
    }
    const range = shown.slice(Math.min(start, end), Math.max(start, end) + 1).map(entry => entry.key);
    this.select(add ? [...this.selectedKeys, ...range] : range);
  }

  /** Expands the branches around a node, without an event: the page or a method asked for it. */
  private expandAncestors(key: string) {
    const missing: string[] = [];
    for (let entry = this.model.entries.get(key)?.parent; entry; entry = entry.parent) {
      if (!this.expandedKeys.has(entry.key)) {
        missing.push(entry.key);
      }
    }
    if (missing.length) {
      this.expanded = [...this.expandedKeys, ...missing];
    }
  }

  /** The user expands or collapses branches: one `expandChange` for each one that changes. */
  private setExpanded(keys: string[], expanded: boolean) {
    const changed = keys.filter(key => this.model.entries.get(key)?.isBranch && this.expandedKeys.has(key) !== expanded);
    const changing = new Set(changed);
    if (!changed.length) {
      return;
    }
    if (!expanded) {
      // The focus is in a branch that closes: it goes to the branch.
      for (let entry = this.model.entries.get(this.focusedKey)?.parent; entry; entry = entry.parent) {
        if (changing.has(entry.key)) {
          this.moveFocusTo(entry.key);
          break;
        }
      }
    }
    this.expanded = expanded ? [...this.expandedKeys, ...changed] : Array.from(this.expandedKeys).filter(key => !changing.has(key));
    const all = Array.from(this.expandedKeys);
    changed.forEach(key => this.expandChange.emit({ key, expanded, keys: all }));
  }

  private activate(entry: DSTreeEntry) {
    if (!entry.node.disabled && !this.itemActivate.emit({ key: entry.key }).defaultPrevented && entry.isBranch) {
      this.setExpanded([entry.key], !this.expandedKeys.has(entry.key));
    }
  }

  /** Focuses the next node whose label starts with the characters typed in a row (the same one again: the next one). */
  private search(character: string) {
    clearTimeout(this.typedTimer);
    this.typed += foldText(character);
    this.typedTimer = setTimeout(() => (this.typed = ''), DS_TREE_TYPE_AHEAD_DELAY);

    const shown = this.getShown();
    const characters = Array.from(this.typed);
    const isRepeated = characters.every(each => each === characters[0]);
    const text = isRepeated ? characters[0] : this.typed;
    const current = shown.findIndex(entry => entry.key === this.focusedKey);
    const start = current + (isRepeated ? 1 : 0);

    for (let step = 0; step < shown.length; step++) {
      const entry = shown[(start + step) % shown.length];
      if (foldText(entry.label).startsWith(text)) {
        this.focusItem(entry.key);
        return;
      }
    }
  }

  //#endregion

  //#region RENAME

  private rename(key: string): boolean {
    const entry = this.model.entries.get(key);
    if (!entry || entry.node.disabled) {
      return false;
    }
    if (this.renamingKey !== key) {
      this.finishRename(true, false);
      this.draft = entry.label;
      this.input = undefined;
      this.isComposing = false;
      this.renamingKey = key;
    }
    this.expandAncestors(key);
    this.focusedKey = key;
    this.needsInputFocus = true;
    return true;
  }

  /** Ends the rename: with `commit`, `itemRename` for a label that is not empty and not the former one. */
  private finishRename(commit: boolean, returnFocus: boolean) {
    const key = this.renamingKey;
    if (key === null) {
      return;
    }
    const entry = this.model.entries.get(key);
    const label = (this.input?.value ?? this.draft).trim();
    this.renamingKey = null;
    this.input = undefined;
    this.needsInputFocus = false;
    if (returnFocus) {
      this.focusItem(key, false);
    }
    if (commit && entry && label && label !== entry.label) {
      this.itemRename.emit({ key, label, previousLabel: entry.label });
    }
  }

  private inputKeyDownHandler = (event: KeyboardEvent) => {
    // The keys of an input method composing the text are its own: Enter ends the composition, not the rename.
    if (event.isComposing || event.keyCode === 229 || this.isComposing) {
      return;
    }
    if (event.key === 'Enter' || event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.finishRename(event.key === 'Enter', true);
    }
  };

  /** A new field (the node moved to another branch) gets what was typed. The one that goes away is not forgotten: it may go after the new one comes. */
  private inputRef = (element: HTMLInputElement | undefined) => {
    if (element && element !== this.input) {
      element.value = this.draft;
      this.input = element;
    }
  };

  //#endregion

  //#region MOVES

  /** The nodes a move of a node takes: the selection when the node is part of it, else the node. */
  private getKeysToMove(key: string): string[] {
    const keys = this.multiple && this.selectedKeys.includes(key) ? this.selectedKeys : [key];
    return this.model.entries.get(key)?.node.disabled ? [] : getMovableKeys(this.model, keys);
  }

  /** The label of the nodes in the texts: that of the node, or how many they are. */
  private labelOf(keys: string[]): string {
    if (keys.length === 1) {
      return this.model.entries.get(keys[0])?.label ?? '';
    }
    return formatPluralLabel(this.getLabels().several, keys.length, this.host.closest('[lang]')?.getAttribute('lang') || undefined);
  }

  /** Tells assistive technologies a text (polite): the same text twice is told twice. */
  private announce(template: string, keys: string[], values: Record<string, string | number> = {}) {
    if (!this.status) {
      return;
    }
    const text = formatLabel(template, { label: this.labelOf(keys), count: keys.length, ...values });
    this.status.textContent = this.status.textContent === text ? `${text}\u00a0` : text;
  }

  private commitMove({ keys, parent, index, changes }: DSTreeMove) {
    const labels = this.getLabels();
    this.announce(parent ? labels.moved : labels.movedToTop, keys, { parent: parent?.label ?? '', index: index + 1 });
    if (!changes) {
      return;
    }
    this.itemMove.emit({ keys, parent: parent?.key ?? null, index });
    // The destination opens, and shows what it got.
    if (parent) {
      this.setExpanded([parent.key], true);
    }
  }

  private mark(key: string) {
    const keys = this.getKeysToMove(key);
    if (!keys.length) {
      this.announce(this.getLabels().refused, [key]);
      return;
    }
    this.markedKeys = keys;
    this.announce(this.getLabels().grabbed, keys);
  }

  /** Moves the marked nodes into a branch, or after a leaf. */
  private paste(target: DSTreeEntry) {
    const keys = getMovableKeys(this.model, this.markedKeys);
    const move = target.isBranch ? resolveMove(this.model, keys, target, target.children.length) : resolveMove(this.model, keys, target.parent, target.index + 1);
    if (!move) {
      this.announce(this.getLabels().refused, keys);
      return;
    }
    this.markedKeys = [];
    this.commitMove(move);
  }

  private startDrag(key: string): boolean {
    const keys = this.movable && this.renamingKey === null ? this.getKeysToMove(key) : [];
    if (!keys.length) {
      return false;
    }
    this.markedKeys = [];
    this.dragLabel = this.labelOf(keys);
    this.dragKeys = keys;
    this.dropTarget = null;
    this.announce(this.getLabels().grabbed, keys);
    return true;
  }

  /** The place under a point of the viewport where the dragged nodes can go, `null` when they cannot go there. */
  private getDropTarget(x: number, y: number): DropTarget | null {
    const root = (this.host.getRootNode?.() ?? document) as Document;
    const element = (root.elementFromPoint ? root : document).elementFromPoint(x, y);
    if (!element || !this.host.contains(element)) {
      return null;
    }
    const target = (key: string | null, position: DSTreeDropPosition, parent: DSTreeEntry | null, at: number): DropTarget | null => {
      const move = resolveMove(this.model, this.dragKeys, parent, at);
      return move && { move, key, position };
    };
    const row = element.closest('.ds-tree__row');
    if (!row) {
      // Under the last row: the end of the top level.
      const rows = this.host.querySelectorAll('.ds-tree__row');
      const last = rows[rows.length - 1];
      return last && y >= last.getBoundingClientRect().bottom ? target(null, 'after', null, this.model.roots.length) : null;
    }
    const entry = this.model.entries.get(row.parentElement.getAttribute('data-key'));
    if (!entry || this.dragKeys.includes(entry.key)) {
      return null;
    }
    const box = row.getBoundingClientRect();
    const ratio = (y - box.top) / box.height;
    const canEnter = entry.isBranch && !entry.node.disabled;
    const position: DSTreeDropPosition = canEnter ? (ratio < 0.25 ? 'before' : ratio > 0.75 ? 'after' : 'inside') : ratio < 0.5 ? 'before' : 'after';

    if (position === 'inside') {
      return target(entry.key, position, entry, entry.children.length);
    }
    // Under an expanded branch: before its first child.
    if (position === 'after' && this.expandedKeys.has(entry.key) && entry.children.length) {
      return target(entry.children[0].key, 'before', entry, 0);
    }
    return target(entry.key, position, entry.parent, entry.index + (position === 'after' ? 1 : 0));
  }

  private dragOver(x: number, y: number) {
    const next = this.getDropTarget(x, y);
    if (next?.key !== this.dropTarget?.key || next?.position !== this.dropTarget?.position) {
      this.dropTarget = next;
    } else if (next) {
      this.dropTarget.move = next.move;
    }

    // A collapsed branch the pointer stays on expands.
    const hovered = next?.position === 'inside' && !this.expandedKeys.has(next.key) ? next.key : null;
    if (hovered !== this.hoverKey) {
      clearTimeout(this.hoverTimer);
      this.hoverKey = hovered;
      if (hovered !== null) {
        this.hoverTimer = setTimeout(() => this.setExpanded([hovered], true), DS_TREE_DRAG_EXPAND_DELAY);
      }
    }
  }

  private endDrag() {
    clearTimeout(this.hoverTimer);
    this.hoverKey = null;
    this.dragKeys = [];
    this.dropTarget = null;
  }

  private drop() {
    const target = this.dropTarget;
    const keys = this.dragKeys;
    this.endDrag();
    if (target) {
      this.commitMove(target.move);
    } else {
      this.announce(this.getLabels().cancelled, keys, { label: this.dragLabel });
    }
  }

  private cancelDrag() {
    const keys = this.dragKeys;
    this.endDrag();
    // The nodes may be gone from the tree: their label is the one they had.
    this.announce(this.getLabels().cancelled, keys, { label: this.dragLabel });
  }

  //#endregion

  //#region EVENTS

  /** The node an event happens on: on its item or in its row, not in the rename field. */
  private eventNode(event: globalThis.Event): { entry: DSTreeEntry; element: Element } | null {
    const element = event.target as Element;
    const item = element.closest?.('.ds-tree__item');
    if (!item || !this.host.contains(item) || element.classList.contains('ds-tree__input') || (element !== item && !element.closest('.ds-tree__row'))) {
      return null;
    }
    const entry = this.model.entries.get(item.getAttribute('data-key'));
    return entry ? { entry, element } : null;
  }

  @Listen('keydown')
  keyDownHandler(event: KeyboardEvent) {
    const item = event.target as HTMLElement;
    // Not the keys of the rename field.
    if (!item.classList?.contains('ds-tree__item')) {
      return;
    }
    const entry = this.model.entries.get(item.getAttribute('data-key'));
    if (!entry || (event.altKey && !event.getModifierState?.('AltGraph'))) {
      return;
    }
    const { key, shiftKey } = event;
    const command = (event.ctrlKey || event.metaKey) && !event.altKey;
    this.keyboardMenu = null;

    if (key === 'ContextMenu' || (key === 'F10' && shiftKey)) {
      const row = item.querySelector('.ds-tree__label') ?? item;
      const box = row.getBoundingClientRect();
      const x = getComputedStyle(this.host).direction === 'rtl' ? box.right : box.left;
      this.keyboardMenu = this.itemContextMenu.emit({ key: entry.key, x, y: box.bottom }).defaultPrevented;
      if (this.keyboardMenu) {
        event.preventDefault();
      }
      return;
    }

    if (command) {
      const letter = key.toLowerCase();
      if (this.movable && !shiftKey && letter === 'x') {
        event.preventDefault();
        this.mark(entry.key);
        return;
      }
      if (this.movable && !shiftKey && letter === 'v') {
        if (this.markedKeys.length) {
          event.preventDefault();
          this.paste(entry);
        }
        return;
      }
      if (this.multiple && letter === 'a') {
        event.preventDefault();
        this.select(this.getShown().map(each => each.key));
        return;
      }
      if (![' ', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(key)) {
        return;
      }
    }

    const shown = this.getShown();
    const index = shown.indexOf(entry);
    const isRtl = (key === 'ArrowLeft' || key === 'ArrowRight') && getComputedStyle(this.host).direction === 'rtl';
    const openKey = isRtl ? 'ArrowLeft' : 'ArrowRight';
    const closeKey = isRtl ? 'ArrowRight' : 'ArrowLeft';
    const isExpanded = entry.isBranch && this.expandedKeys.has(entry.key);
    let to: DSTreeEntry | undefined;

    if (key === 'ArrowUp' || key === 'ArrowDown' || key === 'Home' || key === 'End') {
      event.preventDefault();
      to = key === 'ArrowUp' ? shown[index - 1] : key === 'ArrowDown' ? shown[index + 1] : key === 'Home' ? shown[0] : shown[shown.length - 1];
      if (to) {
        if (this.multiple && shiftKey) {
          this.anchorKey ??= entry.key;
          this.selectRange(to.key);
        }
        this.focusItem(to.key);
      }
    } else if (key === openKey) {
      event.preventDefault();
      if (entry.isBranch && !isExpanded) {
        this.setExpanded([entry.key], true);
      } else if (isExpanded && entry.children.length) {
        this.focusItem(entry.children[0].key);
      }
    } else if (key === closeKey) {
      event.preventDefault();
      if (isExpanded) {
        this.setExpanded([entry.key], false);
      } else if (entry.parent) {
        this.focusItem(entry.parent.key);
      }
    } else if (key === 'Enter') {
      event.preventDefault();
      if (!event.repeat) {
        this.activate(entry);
      }
    } else if (key === ' ' && (command || shiftKey || !this.typed)) {
      event.preventDefault();
      if (!this.multiple) {
        this.selectOne(entry.key);
      } else if (shiftKey) {
        this.selectRange(entry.key, command);
      } else {
        this.toggleSelection(entry.key);
      }
    } else if (key === 'F2' && this.renamable) {
      event.preventDefault();
      this.rename(entry.key);
    } else if (key === 'Escape' && this.markedKeys.length) {
      // The cancel is the layer the key closes: not a dialog around the tree.
      event.preventDefault();
      event.stopPropagation();
      this.announce(this.getLabels().cancelled, this.markedKeys);
      this.markedKeys = [];
    } else if (key === '*') {
      event.preventDefault();
      this.setExpanded(
        (entry.parent ? entry.parent.children : this.model.roots).map(each => each.key),
        true,
      );
    } else if (key.length === 1 && !command) {
      event.preventDefault();
      this.search(key);
    }
  }

  @Listen('click')
  clickHandler(event: MouseEvent) {
    const node = this.eventNode(event);
    if (!node) {
      return;
    }
    const { entry, element } = node;
    const { key } = entry;

    if (entry.isBranch && element.classList.contains('ds-tree__toggle')) {
      this.setExpanded([key], !this.expandedKeys.has(key));
      return;
    }
    this.focusItem(key, false);
    if (this.multiple && event.shiftKey) {
      this.selectRange(key, event.ctrlKey || event.metaKey);
    } else if (this.multiple && (event.ctrlKey || event.metaKey)) {
      this.toggleSelection(key);
    } else {
      this.selectOne(key);
    }
  }

  @Listen('dblclick')
  doubleClickHandler(event: MouseEvent) {
    const node = this.eventNode(event);
    if (node && !node.element.classList.contains('ds-tree__toggle')) {
      this.activate(node.entry);
    }
  }

  @Listen('pointerdown')
  pointerDownHandler(event: PointerEvent) {
    this.keyboardMenu = null;
    const node = this.movable && this.renamingKey === null ? this.eventNode(event) : null;
    if (node && !node.element.classList.contains('ds-tree__toggle')) {
      this.drag?.down(event, node.entry.key);
    }
  }

  /** Once a finger drags, it no longer scrolls. */
  @Listen('touchmove', { passive: false })
  touchMoveHandler(event: TouchEvent) {
    if (this.drag?.isDragging && event.cancelable) {
      event.preventDefault();
    }
  }

  @Listen('contextmenu')
  contextMenuHandler(event: MouseEvent) {
    if (this.keyboardMenu !== null) {
      if (this.keyboardMenu) {
        event.preventDefault();
      }
      return;
    }
    const node = this.eventNode(event);
    if (!node) {
      return;
    }
    // The long press of a finger drags: it asks for the menu when it is released without moving.
    if (this.drag?.isTouchPress) {
      event.preventDefault();
      return;
    }
    this.drag?.cancel();
    if (this.itemContextMenu.emit({ key: node.entry.key, x: event.clientX, y: event.clientY }).defaultPrevented) {
      event.preventDefault();
    }
  }

  @Listen('focusin')
  focusInHandler(event: FocusEvent) {
    const item = event.target as HTMLElement;
    if (item.classList?.contains('ds-tree__item') && this.host.contains(item)) {
      this.focusedKey = item.getAttribute('data-key');
    }
  }

  /** The rename field loses the focus: the label is committed. */
  @Listen('focusout')
  focusOutHandler(event: FocusEvent) {
    const element = event.target as HTMLElement;
    // Not when a render moves it, nor when the window loses the focus (the field keeps it).
    if (!this.isRendering && element === this.input && this.getActiveElement() !== element) {
      this.finishRename(true, false);
    }
  }

  //#endregion

  private renderItems(entries: DSTreeEntry[], state: RenderState) {
    return entries.map(entry => {
      const { key, node, isBranch, level } = entry;
      const id = this.idOf(key);
      const isExpanded = isBranch && this.expandedKeys.has(key);
      const isSelected = state.selected.has(key);
      const isRenaming = this.renamingKey === key;
      const badges = Array.isArray(node.badges) ? node.badges : [];
      const drop = this.dropTarget?.key === key ? this.dropTarget.position : undefined;
      // The indent, one column of the chevrons per level.
      const indent = level > 1 ? `calc(${level - 1} * var(--ds-tree-indent, 1.5rem))` : '0px';

      return (
        <li
          key={key}
          id={id}
          class={{
            'ds-tree__item': true,
            '--branch': isBranch,
            '--expanded': isExpanded,
            '--selected': isSelected,
            '--disabled': !!node.disabled,
            '--marked': state.marked.has(key),
            '--dragging': state.dragged.has(key),
            '--renaming': isRenaming,
          }}
          role="treeitem"
          data-key={key}
          tabindex={key === state.tabKey ? '0' : '-1'}
          aria-labelledby={badges.length ? `${id}-label ${id}-badges` : `${id}-label`}
          aria-level={String(level)}
          aria-setsize={String((entry.parent ? entry.parent.children : this.model.roots).length)}
          aria-posinset={String(entry.index + 1)}
          aria-expanded={isBranch ? String(isExpanded) : undefined}
          aria-selected={String(isSelected)}
          aria-disabled={node.disabled ? 'true' : undefined}
        >
          <div class={{ 'ds-tree__row': true, '--drop-inside': drop === 'inside' }}>
            <span key="toggle" class="ds-tree__toggle" style={{ 'margin-inline-start': indent }} aria-hidden="true"></span>
            {node.icon && <ds-icon key="icon" class="ds-tree__icon" type={node.icon}></ds-icon>}
            {isRenaming ? (
              <input
                key="input"
                id={`${id}-label`}
                class="ds-tree__input"
                type="text"
                autocomplete="off"
                spellcheck={false}
                aria-label={formatLabel(this.getLabels().rename, { label: entry.label })}
                ref={this.inputRef}
                onInput={event => (this.draft = (event.target as HTMLInputElement).value)}
                onKeyDown={this.inputKeyDownHandler}
                onCompositionstart={() => (this.isComposing = true)}
                onCompositionend={() => (this.isComposing = false)}
              />
            ) : (
              <span key="label" id={`${id}-label`} class="ds-tree__label">
                {entry.label}
              </span>
            )}
            {badges.length > 0 && (
              <span key="badges" id={`${id}-badges`} class="ds-tree__badges">
                {badges.map((badge, index) => (
                  <ds-badge key={`${index}-${badge.type}-${badge.label}`} type={badge.type}>
                    {badge.label}
                  </ds-badge>
                ))}
              </span>
            )}
            {(drop === 'before' || drop === 'after') && <span key="drop" class={`ds-tree__drop --${drop}`} style={{ 'inset-inline-start': indent }} aria-hidden="true"></span>}
          </div>
          {isExpanded && entry.children.length > 0 && (
            <ul class="ds-tree__group" role="group">
              {this.renderItems(entry.children, state)}
            </ul>
          )}
        </li>
      );
    });
  }

  render() {
    const hasItems = this.model.roots.length > 0;
    const instructionsId = `${this.rootId}-instructions`;

    return (
      <Host
        class={{
          ...toClassList('ds-tree', this.mods),
          '--multiple': !!this.multiple,
          '--renamable': !!this.renamable,
          '--movable': !!this.movable,
          '--renaming': this.renamingKey !== null,
          '--dragging': this.dragKeys.length > 0,
        }}
      >
        <ul
          key="list"
          class="ds-tree__list"
          role="tree"
          aria-label={this.label?.trim() || undefined}
          aria-multiselectable={this.multiple ? 'true' : undefined}
          aria-describedby={this.movable ? instructionsId : undefined}
          // An empty tree can keep the focus its nodes had.
          tabindex={hasItems ? undefined : '-1'}
        >
          {this.renderItems(this.model.roots, {
            tabKey: this.getTabKey(),
            selected: new Set(this.selectedKeys),
            marked: new Set(this.markedKeys),
            dragged: new Set(this.dragKeys),
          })}
          {this.dropTarget?.key === null && <li key="end" class="ds-tree__drop --end" role="none" aria-hidden="true"></li>}
        </ul>
        {this.movable && (
          <div key="instructions" id={instructionsId} class="ds-tree__instructions" hidden>
            {this.getLabels().instructions}
          </div>
        )}
        {/* The live region, outside of the tree: a tree only owns its nodes. */}
        <div key="status" class="ds-tree__status" aria-live="polite" aria-atomic="true" ref={element => (this.status = element)}></div>
      </Host>
    );
  }
}
