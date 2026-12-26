import { PluralLabel } from '../../utils/labels';

/** A suggestion of ds-suggestions (its `options` prop). It may have other fields: the events give back the object given. */
export interface DSSuggestion {
  /** The text of the option. An option without one is skipped. */
  label: string;
  /** A secondary text, under the label. */
  description?: string;
  /** The URL of an image before the texts (an avatar): `http:`, `https:`, `blob:`, `data:image/…` or relative. */
  image?: string;
  /** A `type` of ds-icon before the texts, when there is no `image`. */
  icon?: string;
  /** A disabled option is shown, but cannot be active nor chosen. */
  disabled?: boolean;
  /** A stable key: the active option is kept by it when `options` change, and it makes the id of the element. */
  id?: string | number;
  /** The parts of `label` that match what was typed, as `[start, end]` indexes of its characters (as `slice()`), marked. */
  highlight?: [number, number][];
  [key: string]: unknown;
}

/** The texts of ds-suggestions (its `labels` prop, JSON as an attribute), to translate them. */
export interface DSSuggestionsLabels {
  /** Shown and told while `loading`. */
  loading?: string;
  /** Shown and told when there is no option (`show-empty`). */
  empty?: string;
  /** Told when the number of options changes: `{count}`, one template per plural category of the language. */
  count?: PluralLabel;
}

/** How an option was chosen: a key (Enter, Tab), the pointer (a click, a tap) or the `choose()` method. */
export type DSSuggestionsSource = 'key' | 'pointer' | 'method';

/** The detail of `optionSelected`: the option chosen (the object of `options`) and its position among the options shown. */
export interface DSSuggestionsSelectedDetail {
  option: DSSuggestion;
  index: number;
  source: DSSuggestionsSource;
}

/** The detail of `activeChange`: the active option, its position and the id of its element; `null`, -1 and `null` for none. */
export interface DSSuggestionsActiveChangeDetail {
  option: DSSuggestion | null;
  index: number;
  id: string | null;
}

/** A rectangle of the viewport to place the list next to, as `getBoundingClientRect()` gives it (a caret: no width). */
export interface DSSuggestionsAnchor {
  top: number;
  bottom: number;
  left: number;
  right?: number;
}

/** The options of `place()`. */
export interface DSSuggestionsPlaceOptions {
  /** The distance, in px, between the anchor and the list, and between the list and the edges of the viewport. */
  gap?: number;
  /** The lowest point of the viewport the list may reach, in px from its top: the top of a bar docked at the bottom. */
  bottom?: number | (() => number | null | undefined);
}
