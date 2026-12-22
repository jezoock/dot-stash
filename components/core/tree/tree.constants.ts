import { DSTreeLabels } from './tree.types';

/** The texts of ds-tree (`labels`), in English by default. */
export const DSTreeDefaultLabels: Required<DSTreeLabels> = {
  instructions: 'To move an item, press Control or Command and X, go to its destination, then press Control or Command and V; press Escape to cancel.',
  grabbed: '{label} picked up.',
  moved: '{label} moved into {parent}, position {index}.',
  movedToTop: '{label} moved to the top level, position {index}.',
  cancelled: 'Move of {label} cancelled.',
  refused: '{label} cannot be moved there.',
  several: '{count} items',
  rename: 'Rename {label}',
};

/** Where a dragged node goes: before or after the node under the pointer, or inside it (a branch). */
export const DS_TREE_DROP_POSITIONS = ['before', 'after', 'inside'] as const;

/** The pause, in ms, after which the typed characters start a new search. */
export const DS_TREE_TYPE_AHEAD_DELAY = 500;

/** The distance, in px, a mouse or a pen moves before a drag starts. */
export const DS_TREE_DRAG_THRESHOLD = 5;

/** The time, in ms, a finger stays on a node before a drag starts: until then, it scrolls the page. */
export const DS_TREE_LONG_PRESS_DELAY = 500;

/** The distance, in px, a finger may move during the long press; further, it scrolls. */
export const DS_TREE_LONG_PRESS_SLOP = 8;

/** The time, in ms, a dragged node stays over a collapsed branch before it expands. */
export const DS_TREE_DRAG_EXPAND_DELAY = 700;

/** The distance, in px, from the top and the bottom of the scrolled part at which a drag scrolls it. */
export const DS_TREE_SCROLL_EDGE = 32;

/** The largest distance, in px, a drag scrolls at each frame. */
export const DS_TREE_SCROLL_STEP = 16;
