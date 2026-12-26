# ds-suggestions

A list of suggestions that a text field or a text editor drives while the focus stays in it: the completion of names, tags or links, a "/" menu. It is not a form control: for a select, see [`ds-combo`](../combo/readme.md).

```html
<ds-suggestions id="people" label="People"></ds-suggestions>
```

```js
const list = document.querySelector('#people');
list.options = [{ id: 'lea', label: 'Léa Martin', description: 'Design', highlight: [[0, 2]] }];
list.open = true;
field.addEventListener('keydown', event => list.handleKey?.(event) && event.stopPropagation());
list.addEventListener('optionSelected', ({ detail }) => insert(detail.option));
```

The page keeps three things: the field (the focus, what was typed), the data (`options`), and when the list is shown (`open`). The list keeps the active option and does the rest.

## Data

`options` is an array set in JavaScript, or its JSON string in HTML. Give a new array to change it: an array changed in place is not seen.

| Field         | Description                                                                                                                                                                                                                              |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `label`       | The text of the option (required).                                                                                                                                                                                                       |
| `description` | A secondary text, under the label.                                                                                                                                                                                                       |
| `image`       | The URL of an avatar: `http:`, `https:`, `blob:`, `data:image/…`, or relative to the page, on any scheme of it (`file:`, `capacitor:`, `tauri:`, `app:`). Another URL is ignored, an absolute one of those schemes too.                  |
| `icon`        | A `type` of [`ds-icon`](../icon/readme.md), shown when there is no `image` (letters, digits and hyphens).                                                                                                                                |
| `disabled`    | Shown, but never active nor chosen.                                                                                                                                                                                                      |
| `id`          | A stable key, a string or a number. The active option is kept by it when `options` change. It makes the id of the element when it is up to 100 letters, digits, `_`, `.`, `:` and `-`, and not taken.                                    |
| `highlight`   | The parts of `label` to mark: `[start, end]` pairs, as for `slice()`. They are clamped to the label, sorted and merged, and never split a surrogate pair (a letter and its combining accent, or the parts of an emoji sequence, can be). |

An option may have other fields. The events give back the object itself.

The properties can be set before or after the element is in the page. With the custom elements (`dot-stash/components/ds-suggestions.js`), call `defineCustomElement()` first, as with every component.

The data is not trusted. Every text is shown as text, never as HTML. Bad data never throws: `options` that are not an array give no option, and are reported with `console.error`. An option without a text label is skipped, and a bad range is ignored, each with one `console.warn` per change of `options`.

## Open and closed

`open` (reflected, `false` by default) shows the list. A closed list is not displayed, takes no key, tells nothing, and listens to nothing outside of itself. The page sets `open`; choosing an option and Escape do not change it.

Use `open`, not `hidden` nor a style, to close the list: a list hidden another way keeps following its anchor, and only `hidden` on the element stops its keys.

An open list with no option shows nothing: no box, and no key is taken. With `loading`, it shows `labels.loading` and is marked busy (`aria-busy`); the options given stay, and can be chosen. With `show-empty`, it shows `labels.empty` when there is no option. There is no error state: give no option and put the message in `labels.empty`.

## Active option

`active` is the position of the active option among the options shown (the skipped ones aside), -1 for none. `activeId` is the id of its element.

- When `options` change while the list is open, the active option is kept by its `id` (without one, by its object). Else the first enabled option becomes active; with `auto-activate="false"`, none does until a key or the pointer. Set it before `options`.
- To make the first one active again (the best match of what was typed), call `first()` after setting `options`. It skips the disabled ones, and `activeChange` is emitted once.
- A position given to `active` that is disabled or missing is none, not the next one: Enter is then left to the field. Set `active` after `options`.
- A closed list has no active option. It opens on the first enabled one.
- The list scrolls to the active option when it changes, and keeps it in view when the list gets shorter. A list the user scrolled away from it stays where it is when options are appended.
- `activeChange` gives `{ option, index, id }` at each change, and `null`, -1 and `null` when there is none any more (closed, no option, removed from the page). Set or remove `aria-activedescendant` with it. It is not sent again while the id, the position and the label stay the same: its `option` may then be an older object. Act on the one of `optionSelected`.

## Keys

`handleKey(event)` takes a `keydown` of the field. It returns `true`, with `preventDefault()` called, when it took the key; stop the key there. It is synchronous: it is a read-only property that holds a function, `undefined` until the component is loaded (`list.handleKey?.(event)`).

| Key                  | Action                                                                                    |
| -------------------- | ----------------------------------------------------------------------------------------- |
| Down Arrow, Up Arrow | The next or the previous enabled option; stops at the ends, as `ds-combo`                 |
| Page Down, Page Up   | 10 options down or up (`DS_SUGGESTIONS_PAGE_SIZE`), stopping at the ends                  |
| Enter                | Chooses the active option; a key held down chooses once                                   |
| Tab                  | As Enter, with `tab-chooses` only; else it is left to the page                            |
| Escape               | Emits `suggestionsDismiss`; the key goes no further (a modal around the field stays open) |

It takes nothing while an input method composes (`isComposing`, `keyCode` 229), with Shift, Control, Alt or Meta held, while the list is closed, or while an open list shows nothing (no option and no text, or waiting for the anchor of `place()`): not even Escape. It takes no Enter nor Tab without an active option. Home, End and the characters stay with the field, as the ARIA pattern of editable comboboxes says.

`next()`, `previous()`, `first()`, `last()` and `choose(index)` do the same from other keys or controls.

## Pointer and focus

The pointer that moves over an option makes it active; a list that scrolls under a still pointer does not. A click or a tap chooses. A swipe scrolls the list and chooses nothing. A press anywhere in the list leaves the focus, and the caret, in the field. A click on an option that changed since the press, or that is not rendered yet, chooses nothing.

The list takes the pointer in an overlay that lets it through (`pointer-events: none`): its stylesheet sets `pointer-events: auto`.

## Events

| Event                | Detail                                                              |
| -------------------- | ------------------------------------------------------------------- |
| `optionSelected`     | `{ option, index, source }`, `source`: `key`, `pointer` or `method` |
| `activeChange`       | `{ option, index, id }`                                             |
| `suggestionsDismiss` | none                                                                |

Listen on the element itself: the `activeChange` of a list removed from the page does not reach its former ancestors, and `ds-combo` has an `optionSelected` too, which bubbles the same.

## Placement

Without `place()`, the list does not position itself: it flows where it is, or the page positions it (`position: absolute`, its own `max-height`), and it scrolls inside its height.

`place(anchor, options)` positions it with `position: fixed`, next to a rectangle of the viewport such as `range.getBoundingClientRect()` (`top`, `bottom`, `left`, and `right`, `left` by default):

- below the anchor, or above it when it does not fit below and there is more room above (`--below`, `--above`);
- within the visual viewport, which the keyboard of a phone makes smaller, and above `options.bottom` (the top of a docked bar, in px of the viewport, or a function that gives it);
- `options.gap` away from the anchor and from the edges (`--ds-suggestions-gap` by default);
- at most as high as the room left and `--ds-suggestions-max-height`;
- `--ds-suggestions-width` wide (this property does not apply to a list that is not placed);
- at the left edge of the anchor, or at its right edge from right to left (the direction of the element: set `dir` on it), and within the viewport.

Give a function for the anchor to follow it: it is called again, once per frame at most, while the list is open and any part of the page scrolls, the window resizes or the visual viewport changes, and when the options change. When it returns nothing, the list stays where it is; a list not placed yet since it opened is not shown (`--unplaced`, and no key is taken) until the function gives a rectangle, asked again at the next of these changes or `place()`. A function that throws is reported once. A rectangle is kept as given. `place(null)` gives the list back to the page.

```js
list.place(() => caretRect(), { bottom: () => toolbar.getBoundingClientRect().top });
```

`position: fixed` is relative to the viewport only without a transformed or contained ancestor (`transform`, `filter`, `perspective`, `contain`, `will-change`): in one, the list is misplaced. Append it to an element without them, such as the body or an overlay of the top layer (`popover`). The scroll of a part of the page inside a shadow tree is not seen: call `place()` again.

## A field with suggestions

```html
<label for="person">Person</label>
<input id="person" role="combobox" aria-expanded="false" aria-autocomplete="list" autocomplete="off" />
<ds-suggestions id="people" label="People" show-empty></ds-suggestions>
```

```js
const input = document.querySelector('#person');
const list = document.querySelector('#people');

await customElements.whenDefined('ds-suggestions');
await list.componentOnReady?.();
input.setAttribute('aria-controls', list.listId);

const setOpen = open => {
  list.open = open;
  input.setAttribute('aria-expanded', String(open));
};

input.addEventListener('input', async () => {
  const query = input.value.trim();
  if (!query) {
    setOpen(false);
    return;
  }
  list.loading = true;
  setOpen(true);
  const people = await search(query);
  if (query !== input.value.trim()) {
    return;
  }
  list.options = people.map(person => {
    const start = person.name.toLowerCase().indexOf(query.toLowerCase());
    return { id: person.id, label: person.name, description: person.team, image: person.avatar, highlight: start < 0 ? [] : [[start, start + query.length]] };
  });
  list.loading = false;
});

input.addEventListener('keydown', event => {
  if (list.handleKey(event)) {
    event.stopPropagation();
  }
});
input.addEventListener('blur', () => setOpen(false));

list.addEventListener('activeChange', ({ detail }) => {
  if (detail.id) {
    input.setAttribute('aria-activedescendant', detail.id);
  } else {
    input.removeAttribute('aria-activedescendant');
  }
});
list.addEventListener('optionSelected', ({ detail }) => {
  input.value = detail.option.label;
  setOpen(false);
});
list.addEventListener('suggestionsDismiss', () => setOpen(false));
```

## Styling

- **Classes**: `<ds-suggestions>` has `ds-suggestions`, its modifiers, `--open`, `--loading`, `--empty` (no option), `--blank` (no option and no text: no box), and after `place()`, `--placed` and `--above` or `--below`, or `--unplaced` while there is no rectangle yet.
- **Elements**: `__list` (a `ul`, the listbox, which scrolls), `__option` (an `li`, `--active`, `--disabled`), `__image` or `__icon`, `__text`, `__label`, `__mark` (a `mark` around the matching text), `__description`, `__message` (loading, `--loading`, or no result) and `__status` (the live region).
- **Attributes** (reflected): `open`, `loading`, `show-empty`, `tab-chooses`, `mods`.
- **Structure** (`suggestions.scss`): a column, at most `--ds-suggestions-max-height` high, the list scrolling inside; each label and description on one line, cut with an ellipsis; `position: fixed` only once placed, `--ds-suggestions-width` wide once placed only (in the flow of the page or positioned by it, as wide as its place).
- **Look** (default theme, `components/_suggestions.scss`): the box (border, radius, shadow, none without anything to show), the options (the active one with a background and the focus indicator inside it, `ds-focus-ring()`, as the focus stays in the field), round images, the descriptions, the marks in bold. No animation. In forced colors, the active option takes the colors of a selection and a disabled one the gray of the system.

Override the custom properties below after the theme stylesheet (see [Styling a component](../../../README.md#styling-a-component)):

```css
ds-suggestions {
  --ds-suggestions-width: 24rem;
  --ds-suggestions-mark-background: #fef08a;
}
```

## Accessibility

The list is the popup of the WAI-ARIA [editable combobox with list autocomplete](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/examples/combobox-autocomplete-list/): the focus stays in the field, which points to the active option.

- **The page gives** the field its name, `aria-controls` (`listId`), `aria-activedescendant` (from `activeChange`), and, for a combobox, `role="combobox"` and `aria-expanded`. An editor keeps its own role (`textbox`).
- **Roles**: a `ul` with `role="listbox"`, named by `label` ("Suggestions" by default: say what is suggested), `aria-busy` while loading, `tabindex="-1"`; `li` elements with `role="option"`, never focusable, a unique id, `aria-selected="true"` on the active one, `aria-disabled` on the disabled ones. The images and icons are decorative.
- **Announcements**: a polite live region tells the number of options ("3 suggestions"), the loading text or the text of no result, once it has not changed for 500 ms (`DS_SUGGESTIONS_ANNOUNCE_DELAY`). Nothing is told while the list is closed or shows nothing. Do not add another live region around it.
- **Translate** `label` and `labels`: `{"loading": "Chargement…", "empty": "Aucune suggestion", "count": {"one": "{count} suggestion", "other": "{count} suggestions"}}`. The plural forms follow the closest `lang`.

**New**: `ds-suggestions` is new in 0.7.0.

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

| Property       | Attribute       | Description                                                                                                                                                                                           | Type                                | Default                          |
| -------------- | --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- | -------------------------------- |
| `active`       | `active`        | The position of the active option among the options shown, -1 for none. A disabled or missing position is none.                                                                                       | `number`                            | `-1`                             |
| `activeId`     | `active-id`     | The id of the element of the active option, for `aria-activedescendant`; `null` for none, or while the list is not shown (read-only).                                                                 | `string`                            | `undefined`                      |
| `autoActivate` | `auto-activate` | Without an active option to keep, the first one becomes active. `false`: none, until a key or the pointer.                                                                                            | `boolean`                           | `true`                           |
| `handleKey`    | --              | Gives the list a `keydown` event of the field (read-only, once the component is loaded): `if (list.handleKey(event)) { … }`. It returns `true`, with `preventDefault()` called, when it took the key. | `(event: KeyboardEvent) => boolean` | `undefined`                      |
| `label`        | `label`         | The name of the list (`aria-label`).                                                                                                                                                                  | `string`                            | `'Suggestions'`                  |
| `labels`       | `labels`        | The texts of the list (JSON as an attribute), to translate them: loading, no result, the number of options (see the readme).                                                                          | `DSSuggestionsLabels \| string`     | `{}`                             |
| `listId`       | `list-id`       | The id of the listbox, for the `aria-controls` of the field: unique, and stable for the life of the element (read-only).                                                                              | `string`                            | `` `ds-suggestions-${uuid()}` `` |
| `loading`      | `loading`       | More options are coming: shows `labels.loading`, and marks the list busy. The options given stay.                                                                                                     | `boolean`                           | `false`                          |
| `mods`         | `mods`          | Comma-separated list (or array) of modifiers, rendered as `--<modifier>` classes on the component.                                                                                                    | `string \| string[]`                | `[]`                             |
| `open`         | `open`          | The list is shown. While it is not, it takes no key, tells nothing and listens to nothing outside of itself.                                                                                          | `boolean`                           | `false`                          |
| `options`      | `options`       | The options: an array of `DSSuggestion` (`{ label, description, image, icon, disabled, id, highlight }`), or its JSON string. Give a new array to change them.                                        | `DSSuggestion[] \| string`          | `[]`                             |
| `showEmpty`    | `show-empty`    | Without options (and not `loading`), shows `labels.empty` instead of nothing.                                                                                                                         | `boolean`                           | `false`                          |
| `tabChooses`   | `tab-chooses`   | Tab chooses the active option too, as Enter. Without it, Tab is left to the field.                                                                                                                    | `boolean`                           | `false`                          |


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
scrolls or the viewport changes; until it gives a rectangle, a list not placed yet is not shown. `null` gives the list
back to the page.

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
| `--ds-suggestions-width`             | Width of a list positioned by `place()`; it does not apply to one the page positions.    |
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
