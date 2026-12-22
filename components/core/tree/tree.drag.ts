import { DS_TREE_DRAG_THRESHOLD, DS_TREE_LONG_PRESS_DELAY, DS_TREE_LONG_PRESS_SLOP, DS_TREE_SCROLL_EDGE, DS_TREE_SCROLL_STEP } from './tree.constants';

/**
 * The drag of the nodes of ds-tree with pointer events (not the HTML drag and drop, which the web views of desktop shells
 * may take for themselves): a mouse or a pen drags after a few pixels, a finger after a long press (before it, it scrolls).
 * It scrolls the scrolled part around the tree near its top and bottom. Escape cancels it.
 */

export interface DSTreeDragHandlers {
  /** A drag of the node starts: `false` when it cannot be dragged. */
  start: (key: string) => boolean;
  /** The pointer is over a point of the viewport. */
  over: (x: number, y: number) => void;
  /** The pointer is released: drops where it was last. */
  drop: () => void;
  cancel: () => void;
  /** A finger was released after a long press, without moving. */
  longPress: (key: string, x: number, y: number) => void;
}

interface Press {
  key: string;
  pointerId: number;
  isTouch: boolean;
  startX: number;
  startY: number;
  x: number;
  y: number;
  isDragging: boolean;
  hasMoved: boolean;
  timer?: ReturnType<typeof setTimeout>;
}

/** The first ancestor of an element (or the element) that scrolls vertically, the document otherwise. */
const getScrollContainer = (element: Element): Element => {
  let current: Element | null = element;
  while (current && current !== document.body && current !== document.documentElement) {
    if (current.scrollHeight > current.clientHeight && /auto|scroll/.test(getComputedStyle(current).overflowY)) {
      return current;
    }
    // Out of a shadow tree: its host.
    current = current.parentElement ?? ((current.getRootNode?.() as ShadowRoot | undefined)?.host || null);
  }
  return document.scrollingElement ?? document.documentElement;
};

export class DSTreeDrag {
  private press: Press | null = null;
  private frame: number | undefined;

  constructor(
    private host: HTMLElement,
    private handlers: DSTreeDragHandlers,
  ) {}

  /** Whether a pointer is down on a node, dragging or not yet. */
  get isPressed(): boolean {
    return !!this.press;
  }

  get isTouchPress(): boolean {
    return !!this.press?.isTouch;
  }

  get isDragging(): boolean {
    return !!this.press?.isDragging;
  }

  /** A pointer goes down on the row of a node. */
  down(event: PointerEvent, key: string) {
    if (this.press || event.button > 0 || event.isPrimary === false) {
      return;
    }
    const press: Press = {
      key,
      pointerId: event.pointerId,
      isTouch: event.pointerType === 'touch',
      startX: event.clientX,
      startY: event.clientY,
      x: event.clientX,
      y: event.clientY,
      isDragging: false,
      hasMoved: false,
    };
    this.press = press;
    window.addEventListener('pointermove', this.move, true);
    window.addEventListener('pointerup', this.up, true);
    window.addEventListener('pointercancel', this.abort, true);
    window.addEventListener('keydown', this.keyDown, true);
    window.addEventListener('selectstart', this.preventSelection, true);
    if (press.isTouch) {
      press.timer = setTimeout(() => this.begin(), DS_TREE_LONG_PRESS_DELAY);
    }
  }

  /** Stops the drag under way, or the press. */
  cancel() {
    const isDragging = this.isDragging;
    this.end();
    if (isDragging) {
      this.handlers.cancel();
    }
  }

  private begin() {
    const press = this.press;
    if (!press || press.isDragging) {
      return;
    }
    if (!this.handlers.start(press.key)) {
      this.end();
      return;
    }
    press.isDragging = true;
    try {
      // The events of the pointer come to the page even out of the window, or over a frame.
      this.host.setPointerCapture?.(press.pointerId);
    } catch {
      // The pointer is gone (a synthetic event).
    }
  }

  private move = (event: PointerEvent) => {
    const press = this.press;
    if (!press || event.pointerId !== press.pointerId) {
      return;
    }
    // Released without the page knowing (a native menu, another window).
    if (!press.isTouch && event.buttons === 0) {
      this.cancel();
      return;
    }
    press.x = event.clientX;
    press.y = event.clientY;
    const distance = Math.hypot(press.x - press.startX, press.y - press.startY);

    if (!press.isDragging) {
      if (press.isTouch) {
        if (distance > DS_TREE_LONG_PRESS_SLOP) {
          this.end();
        }
        return;
      }
      if (distance < DS_TREE_DRAG_THRESHOLD) {
        return;
      }
      this.begin();
      if (!this.press) {
        return;
      }
    }
    press.hasMoved = press.hasMoved || distance >= DS_TREE_DRAG_THRESHOLD;
    event.preventDefault();
    this.handlers.over(press.x, press.y);
    this.scroll();
  };

  private up = (event: PointerEvent) => {
    const press = this.press;
    if (!press || event.pointerId !== press.pointerId) {
      return;
    }
    this.end();
    if (!press.isDragging) {
      return;
    }
    this.swallowClick();
    if (press.isTouch && !press.hasMoved) {
      this.handlers.cancel();
      this.handlers.longPress(press.key, press.x, press.y);
    } else {
      this.handlers.over(event.clientX, event.clientY);
      this.handlers.drop();
    }
  };

  /** A drag out of the tree selects no text of the page. */
  private preventSelection = (event: Event) => event.preventDefault();

  private abort = (event: PointerEvent) => {
    if (event.pointerId === this.press?.pointerId) {
      this.cancel();
    }
  };

  private keyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') {
      return;
    }
    if (this.isDragging) {
      // The key cancels the drag only: not a dialog around the tree.
      event.preventDefault();
      event.stopPropagation();
      this.swallowClick();
    }
    this.cancel();
  };

  /** The release of a drag is not a click (it would select the node). */
  private swallowClick() {
    const swallow = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
    };
    const stop = () => {
      window.removeEventListener('click', swallow, true);
      window.removeEventListener('pointerup', release, true);
      window.removeEventListener('pointerdown', stop, true);
    };
    // The click comes right after the release of the pointer.
    const release = () => setTimeout(stop);

    window.addEventListener('click', swallow, true);
    window.addEventListener('pointerdown', stop, true);
    // Cancelled with Escape, the pointer is still down.
    if (this.press) {
      window.addEventListener('pointerup', release, true);
    } else {
      release();
    }
  }

  /** How far a drag at the last point scrolls at each frame: nothing away from the edges. */
  private scrollStep(container: Element): number {
    const isDocument = container === document.scrollingElement || container === document.documentElement;
    const box = isDocument ? { top: 0, bottom: window.innerHeight } : container.getBoundingClientRect();
    const { y } = this.press;
    const top = Math.max(box.top, 0);
    const bottom = Math.min(box.bottom, window.innerHeight);
    const depth = y < top + DS_TREE_SCROLL_EDGE ? y - top - DS_TREE_SCROLL_EDGE : y > bottom - DS_TREE_SCROLL_EDGE ? y - bottom + DS_TREE_SCROLL_EDGE : 0;

    return Math.sign(depth) * Math.ceil(Math.min(Math.abs(depth) / DS_TREE_SCROLL_EDGE, 1) * DS_TREE_SCROLL_STEP);
  }

  private scroll() {
    if (this.frame !== undefined || !this.isDragging) {
      return;
    }
    const container = getScrollContainer(this.host);
    const step = () => {
      this.frame = undefined;
      if (!this.isDragging) {
        return;
      }
      const distance = this.scrollStep(container);
      const before = container.scrollTop;
      if (distance) {
        container.scrollTop += distance;
      }
      // At an end of the scrolled part, the loop stops until the pointer moves again.
      if (container.scrollTop !== before) {
        this.handlers.over(this.press.x, this.press.y);
        this.frame = requestAnimationFrame(step);
      }
    };
    if (this.scrollStep(container)) {
      this.frame = requestAnimationFrame(step);
    }
  }

  private end() {
    const press = this.press;
    if (!press) {
      return;
    }
    clearTimeout(press.timer);
    if (this.frame !== undefined) {
      cancelAnimationFrame(this.frame);
      this.frame = undefined;
    }
    try {
      this.host.releasePointerCapture?.(press.pointerId);
    } catch {
      // Not captured.
    }
    this.press = null;
    window.removeEventListener('pointermove', this.move, true);
    window.removeEventListener('pointerup', this.up, true);
    window.removeEventListener('pointercancel', this.abort, true);
    window.removeEventListener('keydown', this.keyDown, true);
    window.removeEventListener('selectstart', this.preventSelection, true);
  }
}
