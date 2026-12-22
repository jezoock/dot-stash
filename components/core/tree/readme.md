# ds-tree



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
