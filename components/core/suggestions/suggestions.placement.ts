/** Where a list goes next to an anchor: the geometry of `place()`, without the DOM. */

/** A rectangle, in px from the top left corner of the layout viewport. */
export interface Box {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export interface PlacementInput {
  anchor: Box;
  /** The part of the page shown (the visual viewport). */
  viewport: Box;
  /** The size of the list with no limit but the one of the theme. */
  width: number;
  height: number;
  gap: number;
  /** The lowest point the list may reach (a docked bar). */
  bottom?: number | null;
  rtl?: boolean;
}

export interface Placement {
  top: number;
  left: number;
  /** The room on the side taken: the height the list may take. */
  maxHeight: number;
  maxWidth: number;
  side: 'above' | 'below';
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));

/**
 * Below the anchor, or above it when the list does not fit below and there is more room above; aligned to the start edge
 * of the anchor (the right one with `rtl`); within the viewport and above `bottom`, `gap` away from their edges.
 */
export const computePlacement = ({ anchor, viewport, width, height, gap, bottom, rtl }: PlacementInput): Placement => {
  const top = viewport.top + gap;
  const lowest = (typeof bottom === 'number' && Number.isFinite(bottom) ? Math.min(viewport.bottom, bottom) : viewport.bottom) - gap;
  const below = lowest - (anchor.bottom + gap);
  const above = anchor.top - gap - top;
  const side = height > below && above > below ? 'above' : 'below';
  const maxHeight = Math.max(0, Math.min(side === 'below' ? below : above, lowest - top));
  const taken = Math.min(height, maxHeight);
  const maxWidth = Math.max(0, viewport.right - viewport.left - 2 * gap);
  const shown = Math.min(width, maxWidth);
  const left = clamp(rtl ? anchor.right - shown : anchor.left, viewport.left + gap, viewport.right - gap - shown);
  // An anchor out of the viewport (scrolled away) leaves the list at its edge.
  const position = clamp(side === 'below' ? anchor.bottom + gap : anchor.top - gap - taken, top, lowest - taken);

  return { top: position, left, maxHeight, maxWidth, side };
};
