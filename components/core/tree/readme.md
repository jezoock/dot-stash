# ds-tree

A tree view: nodes in branches that expand and collapse, walked with the keyboard, selected, renamed and moved by the user. For any hierarchy: a table of contents, categories, an organisation chart. The nodes are data the page gives (`items`); the tree shows them and never changes them.

```html
<ds-tree label="Table of contents" renamable movable></ds-tree>
```

```js
const tree = document.querySelector('ds-tree');
tree.items = [
  { key: 'guide', label: 'Guide', children: [{ key: 'start', label: 'Getting started', badges: [{ label: 'new', type: 'success' }] }] },
  { key: 'reference', label: 'Reference', expandable: true },
];
tree.addEventListener('itemRename', event => (tree.items = rename(tree.items, event.detail.key, event.detail.label)));
tree.addEventListener('itemMove', event => (tree.items = move(tree.items, event.detail)));
```

`rename()` and `move()` are the page's: each returns a new array.

## The nodes

`items` is an array of nodes, or its JSON string:

| Field        | Type                 | What it is                                                                                                  |
| ------------ | -------------------- | ----------------------------------------------------------------------------------------------------------- |
| `key`        | `string`             | The identifier of the node, unique in the tree (a node without one, or with the key of another, is left out, with a warning) |
| `label`      | `string`             | Its text, which names it                                                                                    |
| `icon`       | `string`             | A `type` of [`ds-icon`](../icon/readme.md), before the label (decorative)                                   |
| `badges`     | `{ label, type? }[]` | [`ds-badge`](../badge/readme.md) after the label, part of the name of the node                              |
| `children`   | node[]               | Its children, which make it a branch (`[]`: an empty branch, which can be expanded and receive nodes)       |
| `expandable` | `boolean`            | A branch whose `children` the page loads later                                                              |
| `disabled`   | `boolean`            | It takes the focus, but cannot be selected, activated, renamed or moved, and nothing moves into it          |

Collapsed branches are not rendered. The types of `ds-icon` are those of its readme; a page adds one with a rule of its own (`ds-icon.--book::before { @include ds-icon(<name>, block); }` in its theme).

## The data is the page's

The tree is controlled for its data: a rename or a move only emits an event, and the tree shows the new `items` the page gives it. Give a new array: a change inside the one given is not seen. What is expanded (`expanded`) and selected (`selected`) is kept by the tree: it sets these props at each action of the user, and the page can set them. `expanded` takes an array of keys or its JSON string; `selected` also a single key.

When `items` changes, the focus, the expanded branches and the selection are followed by key. When the focused node goes away, the focus goes to its next sibling, else its previous one, else its parent (and so on up the tree): it is not lost when it was in the tree. Keys that no node has are kept (a node loaded later gets its state); the next selection the user makes drops them from `selected`.

### Loading children

A node with `expandable: true` and no `children` is a branch: `expandChange` tells that the user opened it, and the page gives the `items` with its `children`.

```js
tree.addEventListener('expandChange', async ({ detail: { key, expanded } }) => {
  if (expanded && !isLoaded(key)) {
    tree.items = withChildren(tree.items, key, await load(key));
  }
});
```

### Moving nodes

`itemMove` gives `{ keys, parent, index }`: the nodes moved, in the order of the tree; the key of the branch they go into (`null`: the top level); and the position of the first one among its children, from 0, **once the moved nodes are taken out**. So the page removes the nodes of `keys` from wherever they are, then inserts them at `index` in the children of `parent`. For an `expandable` branch whose children are not loaded, `index` is 0. A move that would change nothing emits nothing. The tree expands the destination (an `expandChange` follows).

```js
function move(items, { keys, parent, index }) {
  const moved = [];
  const take = nodes =>
    nodes.flatMap(node => {
      const copy = node.children ? { ...node, children: take(node.children) } : node;
      return keys.includes(node.key) ? (moved.push(copy), []) : [copy];
    });
  const rest = take(items);
  moved.sort((a, b) => keys.indexOf(a.key) - keys.indexOf(b.key));
  const insert = nodes => [...nodes.slice(0, index), ...moved, ...nodes.slice(index)];
  const place = nodes =>
    nodes.map(node => (node.key === parent ? { ...node, children: insert(node.children ?? []) } : node.children ? { ...node, children: place(node.children) } : node));
  return parent === null ? insert(rest) : place(rest);
}
```

## Events

| Event             | Detail                          | When                                                                                                 |
| ----------------- | ------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `selectedChange`  | `{ keys }`                      | the user selected other nodes (in the order of the tree)                                             |
| `itemActivate`    | `{ key }`                       | Enter or a double click. Cancelable: unless it is cancelled, a branch then expands or collapses      |
| `expandChange`    | `{ key, expanded, keys }`       | the user expanded or collapsed a branch (one event per branch); `keys`: all the expanded ones       |
| `itemRename`      | `{ key, label, previousLabel }` | the user committed another label                                                                     |
| `itemMove`        | `{ keys, parent, index }`       | the user moved nodes                                                                                 |
| `itemContextMenu` | `{ key, x, y }`                 | the menu of a node is asked for (right click, Shift+F10, ContextMenu key, long press). Cancelable    |

The events tell the actions of the user: the methods and the props the page sets emit none.

The tree renders no menu. A page that has one cancels `itemContextMenu` (the menu of the browser then does not open) and opens it at `x`, `y` (the viewport): the pointer, or the bottom of the label of the node for the keyboard.

```js
tree.addEventListener('itemContextMenu', event => {
  event.preventDefault();
  menu.openAt(event.detail.x, event.detail.y, event.detail.key);
});
```

## Keyboard

| Key                         | Action                                                                                                      |
| --------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Up Arrow, Down Arrow        | the previous, the next node shown                                                                           |
| Right Arrow                 | a closed branch: opens it; an open one: its first child (from right to left: Left Arrow)                    |
| Left Arrow                  | an open branch: closes it; else: its parent (from right to left: Right Arrow)                               |
| Home, End                   | the first, the last node shown                                                                              |
| `*`                         | expands all the sibling branches                                                                            |
| typed characters            | the next node whose label starts with them, without case nor accents (a pause of 500 ms starts again)       |
| Enter                       | activates the node                                                                                          |
| Space                       | selects the node (`multiple`: toggles it)                                                                   |
| Shift + arrows, Home, End   | `multiple`: selects from the anchor (the last node selected alone) to the node reached                      |
| Shift + Space               | `multiple`: selects from the anchor to the node (with Control: added to the selection)                      |
| Control + Space             | `multiple`: toggles the node                                                                                |
| Control + A                 | `multiple`: selects all the nodes shown                                                                     |
| F2                          | `renamable`: renames the node                                                                               |
| Control + X, Control + V    | `movable`: marks the node (or the selection it is part of), moves it into the focused branch, or after the focused leaf |
| Escape                      | cancels the mark, or the drag; the key then goes no further                                                 |
| Shift + F10, ContextMenu    | asks for the menu of the node                                                                               |

Command (macOS) works as Control.

With the pointer: a click selects (`multiple`: Control or Command toggles, Shift selects a range), a click on the chevron expands or collapses without selecting, a double click activates.

## Renaming

F2 (`renamable`), or `startRename(key)`, puts a text field in the node, named "Rename …", its text selected. Enter commits, Escape cancels, leaving the field commits. A label that is empty or unchanged (once trimmed) commits nothing. The keys of the field stay in it; while an input method composes text, Enter and Escape are its own. The focus comes back to the node after Enter and Escape.

## Dragging

With `movable`, a node is dragged with a mouse or a pen after 5 px, with a finger after a long press of 500 ms (before that, the finger scrolls). The selected nodes go together. A line shows the place before or after a node, an outline the branch the drop goes into; under the last node, the end of the top level. A collapsed branch hovered for 700 ms expands, the scrolled part around the tree scrolls near its top and bottom (the page too, near the top and bottom of the viewport), Escape, a `pointercancel` or the loss of the capture of the pointer cancels. Nothing can be dropped into itself, its descendants or a disabled node. A long press released without moving asks for the menu of the node. The drag uses pointer events, not the HTML drag and drop, which the web views of some desktop shells take for themselves.

## Methods

| Method             | What it does                                                                                                   |
| ------------------ | -------------------------------------------------------------------------------------------------------------- |
| `expandAll()`      | expands every branch whose `children` are in `items` (not the `expandable` ones without them)                  |
| `collapseAll()`    | collapses every branch; the focus goes to the top level node around it                                         |
| `reveal(key)`      | expands the branches around a node and scrolls to it, without moving the focus                                 |
| `setFocus(key?)`   | shows and focuses a node; without a key, the node in the Tab order                                             |
| `startRename(key)` | renames a node, as F2 does, with or without `renamable` (not a disabled node)                                  |

## Styling

- **Classes**: `ds-tree` on `<ds-tree>`; `--multiple`, `--renamable`, `--movable`, `--renaming` (a field is open), `--dragging` (nodes are dragged); `mods` → `--<mod>`. On the nodes (`ds-tree__item`): `--branch`, `--expanded`, `--selected`, `--disabled`, `--marked` (Control+X), `--dragging`, `--renaming`.
- **Elements**: `__list` (the tree), `__group` (the children of a branch), `__item`, `__row` (of a node: `--drop-inside` while a drag goes into it), `__toggle` (the chevron), `__icon`, `__label`, `__input` (the rename field), `__badges`, `__drop` (the drop line: `--before`, `--after`, `--end`), `__instructions` (hidden) and `__status` (the live region, visually hidden).
- **Attributes** (reflected): `multiple`, `renamable`, `movable`, `mods`.
- **Structure** (`tree.scss`): each node a row, its chevron column indented by `--ds-tree-indent` per level; the label cut with an ellipsis; the text of the rows cannot be selected; with `movable`, room under the last node to drop at the end.
- **Look** (default theme, `components/_tree.scss`): a light background under the pointer, the selected nodes in the light primary color, the chevron of a branch turned when it is expanded (mirrored from right to left), the focus outline around the row (not the whole branch), a primary line or outline where a drag goes, the marked nodes with a dashed outline. In forced colors, the selected nodes take the colors of a selection. Less motion: no transition.

Override them after the theme stylesheet (see [Styling a component](../../../README.md#styling-a-component)):

```css
ds-tree {
  --ds-tree-indent: 1rem;
  --ds-tree-row-height: 1.5rem;
}

.dark ds-tree {
  --ds-tree-hover-background: var(--ds-color-gray-darker);
  --ds-tree-selected-background: var(--ds-color-primary-darker);
  --ds-tree-selected-color: var(--ds-color-gray-white);
}
```

## Accessibility

- **Roles** (the WAI-ARIA [tree view](https://www.w3.org/WAI/ARIA/apg/patterns/treeview/) pattern): a `tree` named by `label` (give one), `treeitem` nodes, the children of a branch in a `group`. Each node has `aria-level`, `aria-setsize`, `aria-posinset` and `aria-selected`; a branch `aria-expanded`; a disabled node `aria-disabled` (it stays in the keyboard walk). `multiple`: `aria-multiselectable`. Each node is named by its label and its badges (`aria-labelledby`); its icon is hidden.
- **Focus**: one Tab stop (roving `tabindex`), the last node focused, else the first selected one, else the first one. The focus stays in the tree when `items` changes and when a branch closes around it.
- **Selection** does not follow the focus: Space, Enter (activation) and the pointer are explicit.
- **Live region**: a polite one, outside of the tree, tells the steps of a move: picked up, moved (into which branch, at which position), cancelled, refused. With `movable`, the tree is described by the instructions of the keyboard.
- **Moving without a drag**: Control+X and Control+V (WCAG 2.1.1, 2.5.7 for the keyboard). For a pointer without dragging, the page offers the moves in its menu of the node.
- **Not by color alone**: the focus is an outline, a drop a line or an outline, a marked node a dashed outline.

## Texts

`labels` (JSON as an attribute) translates the texts of the tree. In the templates, `{label}` is the label of the node (or `several`), `{parent}` the label of the destination, `{index}` the position in it (from 1), `{count}` the number of nodes. The labels of the nodes and the name of the tree (`label`) are the page's.

| Key            | Default                                                                                                                            |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `instructions` | `To move an item, press Control or Command and X, go to its destination, then press Control or Command and V; press Escape to cancel.` |
| `grabbed`      | `{label} picked up.`                                                                                                               |
| `moved`        | `{label} moved into {parent}, position {index}.`                                                                                   |
| `movedToTop`   | `{label} moved to the top level, position {index}.`                                                                                |
| `cancelled`    | `Move of {label} cancelled.`                                                                                                       |
| `refused`      | `{label} cannot be moved there.`                                                                                                   |
| `several`      | `{count} items` (or one template per plural category: `{"one": …, "few": …, "other": …}`)                                          |
| `rename`       | `Rename {label}`                                                                                                                   |

## Limits

- No virtualisation: every node shown is in the page (2,000 shown nodes stay fluid in Chromium; collapsed branches cost nothing).
- A node cannot be moved to the level above by dragging sideways: drop it before or after a node of that level, or under the tree for the end of the top level.
- Firefox, Safari and the screen readers are not verified yet (see [Browser support](../../../README.md#browser-support)).

**New**: `ds-tree` is new in 0.5.0. **Changed** in 0.6.0: a drag scrolls the page too near the top and bottom of the viewport (at once under `scroll-behavior: smooth`), no HTML drag of an image or a link starts during a press, and the loss of the capture of the pointer cancels it (the drag is the one of `ds-sortable`, `components/utils/drag.ts`).

<!-- Auto Generated Below -->


## Overview

A tree of nodes the user walks, expands and selects: a table of contents, categories, an organisation chart. The nodes
are data (`items`), which the tree shows and never changes: a rename or a move the user asks for is only an event
(`itemRename`, `itemMove`), and the page gives the tree its new `items`. What is expanded and selected is kept by the
tree (`expanded`, `selected`), and followed by key, with the focus, when `items` changes.

It follows the WAI-ARIA tree view pattern: `tree`, `treeitem` and `group` roles, one Tab stop, the arrow keys (Left and
Right reversed from right to left), Home, End, `*`, the typed characters, Enter (activate), Space (select), and Shift or
Control to select several nodes (`multiple`). With `renamable`, F2 edits the label of a node in place. With `movable`,
nodes are dragged with a pointer (a long press with a finger), or marked with Control+X and moved with Control+V. The
page shows its own context menu, if any, from `itemContextMenu`.

## Properties

| Property    | Attribute   | Description                                                                                                                                          | Type                     | Default     |
| ----------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ | ----------- |
| `expanded`  | `expanded`  | The keys of the expanded branches (an array, or its JSON string). Set by the user's actions and by the methods.                                      | `string \| string[]`     | `[]`        |
| `items`     | `items`     | The nodes of the tree (`DSTreeNode[]`, or its JSON string). A change is followed by key: give a new array, do not change the one given.              | `DSTreeNode[] \| string` | `[]`        |
| `label`     | `label`     | The name of the tree (`aria-label`): what the nodes are ("Table of contents").                                                                       | `string`                 | `undefined` |
| `labels`    | `labels`    | The texts of the tree (JSON as an attribute), to translate them: the instructions, the announcements, the name of the rename field (see the readme). | `DSTreeLabels \| string` | `{}`        |
| `mods`      | `mods`      | Comma-separated list (or array) of modifiers, rendered as `--<modifier>` classes on the component.                                                   | `string \| string[]`     | `[]`        |
| `movable`   | `movable`   | The nodes can be moved, with a pointer or the keyboard (`itemMove`).                                                                                 | `boolean`                | `false`     |
| `multiple`  | `multiple`  | Several nodes can be selected: Control or Command and Shift with a click or the keys.                                                                | `boolean`                | `false`     |
| `renamable` | `renamable` | F2 renames the node that has the focus (`itemRename`).                                                                                               | `boolean`                | `false`     |
| `selected`  | `selected`  | The keys of the selected nodes (an array or its JSON string, or one key). Set by the user's actions.                                                 | `string \| string[]`     | `[]`        |


## Events

| Event             | Description                                                                                                                                         | Type                                       |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| `expandChange`    | The user expanded or collapsed a branch: the moment to load the children of an `expandable` node.                                                   | `CustomEvent<DSTreeExpandChangeDetail>`    |
| `itemActivate`    | The user activated a node (Enter, a double click). A branch then expands or collapses, unless the event is cancelled.                               | `CustomEvent<DSTreeItemActivateDetail>`    |
| `itemContextMenu` | The user asked for the menu of a node (right click, Shift+F10, the ContextMenu key). Cancel it to show a menu of the page instead of the browser's. | `CustomEvent<DSTreeItemContextMenuDetail>` |
| `itemMove`        | The user moved nodes (`movable`): the page moves them in `items`.                                                                                   | `CustomEvent<DSTreeItemMoveDetail>`        |
| `itemRename`      | The user gave a node another label (`renamable`): the page puts it in `items`.                                                                      | `CustomEvent<DSTreeItemRenameDetail>`      |
| `selectedChange`  | The user selected other nodes.                                                                                                                      | `CustomEvent<DSTreeSelectedChangeDetail>`  |


## Methods

### `collapseAll() => Promise<void>`

Collapses every branch; the focus goes to the top level node around it. Emits no event.

#### Returns

Type: `Promise<void>`



### `expandAll() => Promise<void>`

Expands every branch whose children are in `items` (not the `expandable` ones without them). Emits no event.

#### Returns

Type: `Promise<void>`



### `reveal(key: string) => Promise<void>`

Shows a node: expands the branches around it (without an event) and scrolls to it, without moving the focus.

#### Parameters

| Name  | Type     | Description |
| ----- | -------- | ----------- |
| `key` | `string` |             |

#### Returns

Type: `Promise<void>`



### `setFocus(key?: string) => Promise<void>`

Moves the focus to a node, shown first (by default, to the node in the Tab order).

#### Parameters

| Name  | Type     | Description |
| ----- | -------- | ----------- |
| `key` | `string` |             |

#### Returns

Type: `Promise<void>`



### `startRename(key: string) => Promise<void>`

Edits the label of a node in place, as F2 does (even without `renamable`: the page asks for it). Not a disabled node.

#### Parameters

| Name  | Type     | Description |
| ----- | -------- | ----------- |
| `key` | `string` |             |

#### Returns

Type: `Promise<void>`




## CSS Custom Properties

| Name                            | Description                                                                |
| ------------------------------- | -------------------------------------------------------------------------- |
| `--ds-tree-disabled-color`      | Text color of a disabled node.                                             |
| `--ds-tree-drop-background`     | Background of the branch a drag goes into.                                 |
| `--ds-tree-drop-color`          | Color of the drop line, and of the outline of the branch a drag goes into. |
| `--ds-tree-focus-color`         | Color of the outline of the focused row.                                   |
| `--ds-tree-gap`                 | Space between the parts of a row.                                          |
| `--ds-tree-hover-background`    | Background of the row under the pointer.                                   |
| `--ds-tree-icon-color`          | Color of the icons of the nodes.                                           |
| `--ds-tree-indent`              | Indent of each level, and width of the column of the chevrons.             |
| `--ds-tree-radius`              | Corner radius of a row.                                                    |
| `--ds-tree-row-height`          | Minimum height of a row.                                                   |
| `--ds-tree-row-padding`         | Padding at the start and the end of a row.                                 |
| `--ds-tree-selected-background` | Background of the row of a selected node.                                  |
| `--ds-tree-selected-color`      | Text color of the row of a selected node.                                  |
| `--ds-tree-toggle-color`        | Color of the chevrons.                                                     |


## Dependencies

### Depends on

- [ds-icon](../icon)
- [ds-badge](../badge)

### Graph
```mermaid
graph TD;
  ds-tree --> ds-icon
  ds-tree --> ds-badge
  style ds-tree fill:#f9f,stroke:#333,stroke-width:4px
```

----------------------------------------------

*Built with [StencilJS](https://stenciljs.com/)*
