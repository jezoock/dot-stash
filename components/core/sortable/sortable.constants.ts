import { DSSortableLabels } from './sortable.types';

/** The texts of ds-sortable (`labels`), in English by default. */
export const DSSortableDefaultLabels: Required<DSSortableLabels> = {
  instructions: 'To move this item, press Space or Enter, then the arrow keys; press Space or Enter again to drop it, or Escape to cancel.',
  grabbed: '{label} picked up, position {index} of {count}.',
  moved: '{label} moved to position {index} of {count}.',
  dropped: '{label} dropped at position {index} of {count}.',
  cancelled: '{label} back to position {index} of {count}.',
  moveBefore: 'Move {label} before {other}',
  moveAfter: 'Move {label} after {other}',
};

/** The orientations of ds-sortable. */
export const DS_SORTABLE_ORIENTATIONS = ['vertical', 'horizontal'] as const;

/** The distance, in px, a mouse or a pen moves before a drag starts (`drag`): less is a click. */
export const DS_SORTABLE_DRAG_THRESHOLD = 5;

/** The time, in ms, a finger stays on an item before a drag starts (`drag`): until then, it scrolls the page. */
export const DS_SORTABLE_LONG_PRESS_DELAY = 450;

/** The distance, in px, a finger may move during the long press; further, it scrolls. */
export const DS_SORTABLE_LONG_PRESS_SLOP = 8;

/** The distance, in px, from the edges of the scrolled part and of the viewport at which a drag scrolls them. */
export const DS_SORTABLE_SCROLL_EDGE = 32;

/** The largest distance, in px, a drag scrolls at each frame. */
export const DS_SORTABLE_SCROLL_STEP = 16;

/** The handles of the items (`handle`), by default: the elements with `data-sortable-handle`. */
export const DS_SORTABLE_HANDLE = '[data-sortable-handle]';

/**
 * The elements in an item that a press does not drag, when the item has no handle: they keep their clicks, their text
 * selection and their editing.
 */
export const DS_SORTABLE_INTERACTIVE = [
  'a[href]',
  'area[href]',
  'button',
  'input',
  'select',
  'textarea',
  'label',
  'summary',
  'iframe',
  'object',
  'embed',
  'audio[controls]',
  'video[controls]',
  '[contenteditable]:not([contenteditable="false"])',
  '[role="button"]',
  '[role="link"]',
  '[role="checkbox"]',
  '[role="radio"]',
  '[role="switch"]',
  '[role="slider"]',
  '[role="spinbutton"]',
  '[role="textbox"]',
  '[role="combobox"]',
  '[role="menuitem"]',
  '[role="menuitemcheckbox"]',
  '[role="menuitemradio"]',
  '[role="option"]',
  '[role="tab"]',
  '[role="treeitem"]',
  '[role="searchbox"]',
  '[role="scrollbar"]',
  '[role="separator"][tabindex]',
].join(',');
