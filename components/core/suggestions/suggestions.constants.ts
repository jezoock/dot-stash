import { DSSuggestionsLabels } from './suggestions.types';

/** The texts of ds-suggestions (`labels`), in English by default. */
export const DSSuggestionsDefaultLabels: Required<DSSuggestionsLabels> = {
  loading: 'Loading…',
  empty: 'No suggestions',
  count: { one: '{count} suggestion', other: '{count} suggestions' },
};

/** The default name of the list (`label`). */
export const DS_SUGGESTIONS_LABEL = 'Suggestions';

/** The number of options Page Up and Page Down move the active option of `ds-suggestions` by. */
export const DS_SUGGESTIONS_PAGE_SIZE = 10;

/** The time, in ms, without a change before the number of options is told. */
export const DS_SUGGESTIONS_ANNOUNCE_DELAY = 500;

/** The distance, in px, between the anchor and the list, without a `gap` option nor `--ds-suggestions-gap`. */
export const DS_SUGGESTIONS_GAP = 4;
