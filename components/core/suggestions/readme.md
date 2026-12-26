# ds-suggestions



<!-- Auto Generated Below -->


## Overview

A list of suggestions for a text field or a text editor, which keeps the focus while the user chooses in the list:
completion of names, tags or links, a "/" menu. The options are data (`options`), shown as text. The page forwards the
keys of its field to `handleKey()`, and points the field to the active option (`aria-activedescendant`) with the id of
`activeChange`. A press on the list does not take the focus. The list is shown while `open`; the page decides when:
choosing an option (`optionSelected`) and Escape (`suggestionsDismiss`) do not close it. It flows where it is, or the
page positions it, or `place()` puts it next to a rectangle (a caret) and follows it.

It is the list of the WAI-ARIA editable combobox pattern: a `listbox` of `option` elements, never focused, the active
one `aria-selected`, and the number of options told by a polite live region.

## Properties

| Property       | Attribute       | Description                                                                                                                                                                                           | Type                                | Default                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| -------------- | --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `active`       | `active`        | The position of the active option among the options shown, -1 for none. A disabled or missing position is none.                                                                                       | `number`                            | `-1`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `activeId`     | `active-id`     | The id of the element of the active option, for `aria-activedescendant`; `null` for none, or while the list is not shown (read-only).                                                                 | `string`                            | `undefined`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `autoActivate` | `auto-activate` | Without an active option to keep, the first one becomes active. `false`: none, until a key or the pointer.                                                                                            | `boolean`                           | `true`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `handleKey`    | --              | Gives the list a `keydown` event of the field (read-only, once the component is loaded): `if (list.handleKey(event)) { … }`. It returns `true`, with `preventDefault()` called, when it took the key. | `(event: KeyboardEvent) => boolean` | `(event: KeyboardEvent): boolean => {     // The keys of an input method (229), and those with a modifier, are not for the list.     if (!this.isShown \|\| event.isComposing \|\| event.keyCode === 229 \|\| event.ctrlKey \|\| event.altKey \|\| event.metaKey \|\| event.shiftKey) {       return false;     }     let isTaken = false;      switch (event.key) {       case 'ArrowDown':         isTaken = this.move(1);         break;       case 'ArrowUp':         isTaken = this.move(-1);         break;       case 'PageDown':         isTaken = this.move(DS_SUGGESTIONS_PAGE_SIZE);         break;       case 'PageUp':         isTaken = this.move(-DS_SUGGESTIONS_PAGE_SIZE);         break;       case 'Enter':       case 'Tab':         if ((event.key === 'Enter' \|\| this.tabChooses) && this.toEnabledIndex(this.activeIndex) > -1) {           isTaken = true;           if (!event.repeat) {             this.chooseOption(this.activeIndex, 'key');           }         }         break;       case 'Escape':       case 'Esc':         isTaken = true;         // Closes the list only: a modal or a sidebar around the field stays open.         event.stopPropagation();         this.suggestionsDismiss.emit();         break;     }     if (isTaken) {       event.preventDefault();     }     return isTaken;   }` |
| `label`        | `label`         | The name of the list (`aria-label`).                                                                                                                                                                  | `string`                            | `'Suggestions'`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `labels`       | `labels`        | The texts of the list (JSON as an attribute), to translate them: loading, no result, the number of options (see the readme).                                                                          | `DSSuggestionsLabels \| string`     | `{}`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `listId`       | `list-id`       | The id of the listbox, for the `aria-controls` of the field: unique, and stable for the life of the element (read-only).                                                                              | `string`                            | `` `ds-suggestions-${uuid()}` ``                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `loading`      | `loading`       | More options are coming: shows `labels.loading`, and marks the list busy. The options given stay.                                                                                                     | `boolean`                           | `false`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `mods`         | `mods`          | Comma-separated list (or array) of modifiers, rendered as `--<modifier>` classes on the component.                                                                                                    | `string \| string[]`                | `[]`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `open`         | `open`          | The list is shown. While it is not, it takes no key, tells nothing and listens to nothing outside of itself.                                                                                          | `boolean`                           | `false`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `options`      | `options`       | The options: an array of `DSSuggestion` (`{ label, description, image, icon, disabled, id, highlight }`), or its JSON string. Give a new array to change them.                                        | `DSSuggestion[] \| string`          | `[]`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `showEmpty`    | `show-empty`    | Without options (and not `loading`), shows `labels.empty` instead of nothing.                                                                                                                         | `boolean`                           | `false`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `tabChooses`   | `tab-chooses`   | Tab chooses the active option too, as Enter. Without it, Tab is left to the field.                                                                                                                    | `boolean`                           | `false`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |


## Events

| Event                | Description                                                                                      | Type                                           |
| -------------------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------------- |
| `activeChange`       | The active option changed, or there is none any more: the moment to set `aria-activedescendant`. | `CustomEvent<DSSuggestionsActiveChangeDetail>` |
| `optionSelected`     | The user chose an option.                                                                        | `CustomEvent<DSSuggestionsSelectedDetail>`     |
| `suggestionsDismiss` | The user pressed Escape: the page closes the list.                                               | `CustomEvent<void>`                            |


## Methods

### `choose(index?: number) => Promise<boolean>`

Chooses the option at a position, else the active one, as the user does. Returns `false` when there is none to choose.

#### Parameters

| Name    | Type     | Description |
| ------- | -------- | ----------- |
| `index` | `number` |             |

#### Returns

Type: `Promise<boolean>`



### `first() => Promise<void>`

Makes the first option active.

#### Returns

Type: `Promise<void>`



### `last() => Promise<void>`

Makes the last option active.

#### Returns

Type: `Promise<void>`



### `next() => Promise<void>`

Makes the next option active (not a disabled one); stops at the last one.

#### Returns

Type: `Promise<void>`



### `place(anchor: DSSuggestionsAnchor | (() => DSSuggestionsAnchor | null | undefined) | null, options?: DSSuggestionsPlaceOptions) => Promise<void>`

Puts the list next to a rectangle of the viewport (`position: fixed`): below it, or above it when there is more room,
within the visual viewport and above `options.bottom`. A function is called again while the list is open and the page
scrolls or the viewport changes. `null` gives the list back to the page.

#### Parameters

| Name      | Type                                                 | Description |
| --------- | ---------------------------------------------------- | ----------- |
| `anchor`  | `DSSuggestionsAnchor \| (() => DSSuggestionsAnchor)` |             |
| `options` | `DSSuggestionsPlaceOptions`                          |             |

#### Returns

Type: `Promise<void>`



### `previous() => Promise<void>`

Makes the previous option active; stops at the first one.

#### Returns

Type: `Promise<void>`




## CSS Custom Properties

| Name                                 | Description                                                                              |
| ------------------------------------ | ---------------------------------------------------------------------------------------- |
| `--ds-suggestions-active-background` | Background of the active option.                                                         |
| `--ds-suggestions-active-color`      | Text color of the active option.                                                         |
| `--ds-suggestions-background`        | Background of the list.                                                                  |
| `--ds-suggestions-border-color`      | Border color of the list.                                                                |
| `--ds-suggestions-color`             | Text color of the list.                                                                  |
| `--ds-suggestions-description-color` | Text color of the descriptions and of the texts of loading and of no result.             |
| `--ds-suggestions-gap`               | Distance between the anchor of `place()` and the list, and to the edges of the viewport. |
| `--ds-suggestions-image-size`        | Width and height of the image of an option.                                              |
| `--ds-suggestions-mark-background`   | Background of the marked parts of a label.                                               |
| `--ds-suggestions-mark-color`        | Text color of the marked parts of a label.                                               |
| `--ds-suggestions-max-height`        | Maximum height of the list, above which it scrolls (`place()` may give it less).         |
| `--ds-suggestions-radius`            | Corner radius of the list.                                                               |
| `--ds-suggestions-shadow`            | Shadow of the list.                                                                      |
| `--ds-suggestions-width`             | Width of the list. In the flow of the page or positioned by it, `auto` fills the space.  |
| `--ds-suggestions-z-index`           | Stack level of a list positioned by `place()`.                                           |


## Dependencies

### Depends on

- [ds-icon](../icon)

### Graph
```mermaid
graph TD;
  ds-suggestions --> ds-icon
  style ds-suggestions fill:#f9f,stroke:#333,stroke-width:4px
```

----------------------------------------------

*Built with [StencilJS](https://stenciljs.com/)*
