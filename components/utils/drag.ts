/**
 * The drag of the parts of a component with pointer events (not the HTML drag and drop, which the web views of desktop
 * shells may take for themselves): a mouse or a pen drags after a few pixels, a finger after a long press (before it, it
 * scrolls). It scrolls the scrolled part around the component, and the page, near their edges. Escape, a `pointercancel`
 * or the loss of the capture of the pointer cancels it. Used by ds-tree and ds-sortable.
 */

/** What a drag does: the component answers each step. `T` is what a press is on (a key, an element). */
export interface PointerDragHandlers<T> {
  /** A drag of the part starts: `false` when it cannot be dragged. */
  start: (target: T) => boolean;
  /** The pointer is over a point of the viewport. */
  over: (x: number, y: number) => void;
  /** The pointer is released: drops where it was last. */
  drop: () => void;
  cancel: () => void;
  /** A finger was released after a long press, without moving (without it: a drop where the drag started). */
  longPress?: (target: T, x: number, y: number) => void;
}

/** The distances and delays of a drag. */
export interface PointerDragOptions {
  /** The distance, in px, a mouse or a pen moves before a drag starts. */
  threshold: number;
  /** The time, in ms, a finger stays on a part before a drag starts: until then, it scrolls the page. */
  longPressDelay: number;
  /** The distance, in px, a finger may move during the long press; further, it scrolls. */
  longPressSlop: number;
  /** The distance, in px, from the edges of the scrolled part (and of the viewport) at which a drag scrolls it. */
  scrollEdge: number;
  /** The largest distance, in px, a drag scrolls at each frame. */
  scrollStep: number;
  /** The directions a drag scrolls in: `y` (vertically, by default), `x` (horizontally), or both. */
  axes?: readonly ('x' | 'y')[];
}

interface Press<T> {
  target: T;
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

const isDocument = (element: Element) => element === document.scrollingElement || element === document.documentElement;

/** The first ancestor of an element (or the element) that scrolls in a direction, the document otherwise. */
const getScrollContainer = (element: Element, axis: 'x' | 'y'): Element => {
  let current: Element | null = element;
  while (current && current !== document.body && current !== document.documentElement) {
    const overflows = axis === 'y' ? current.scrollHeight > current.clientHeight : current.scrollWidth > current.clientWidth;
    if (overflows && /auto|scroll/.test(getComputedStyle(current)[axis === 'y' ? 'overflowY' : 'overflowX'])) {
      return current;
    }
    // Out of a shadow tree: its host.
    current = current.parentElement ?? ((current.getRootNode?.() as ShadowRoot | undefined)?.host || null);
  }
  return document.scrollingElement ?? document.documentElement;
};

export class PointerDrag<T> {
  private press: Press<T> | null = null;
  private frame: number | undefined;

  constructor(
    private host: HTMLElement,
    private handlers: PointerDragHandlers<T>,
    private options: PointerDragOptions,
  ) {}

  /** Whether a pointer is down on a part, dragging or not yet. */
  get isPressed(): boolean {
    return !!this.press;
  }

  get isTouchPress(): boolean {
    return !!this.press?.isTouch;
  }

  get isDragging(): boolean {
    return !!this.press?.isDragging;
  }

  /** A pointer goes down on a part. */
  down(event: PointerEvent, target: T) {
    if (this.press || event.button > 0 || event.isPrimary === false) {
      return;
    }
    const press: Press<T> = {
      target,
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
    window.addEventListener('dragstart', this.preventNativeDrag, true);
    if (press.isTouch) {
      press.timer = setTimeout(() => this.begin(), this.options.longPressDelay);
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
    if (!this.handlers.start(press.target)) {
      this.end();
      return;
    }
    press.isDragging = true;
    try {
      // The events of the pointer come to the page even out of the window, or over a frame.
      this.host.setPointerCapture?.(press.pointerId);
      this.host.addEventListener('lostpointercapture', this.lose);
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
        if (distance > this.options.longPressSlop) {
          this.end();
        }
        return;
      }
      if (distance < this.options.threshold) {
        return;
      }
      this.begin();
      if (!this.press) {
        return;
      }
    }
    press.hasMoved = press.hasMoved || distance >= this.options.threshold;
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
    if (press.isTouch && !press.hasMoved && this.handlers.longPress) {
      this.handlers.cancel();
      this.handlers.longPress(press.target, press.x, press.y);
    } else {
      this.handlers.over(event.clientX, event.clientY);
      this.handlers.drop();
    }
  };

  /** A drag out of the component selects no text of the page. */
  private preventSelection = (event: Event) => event.preventDefault();

  /** No HTML drag of an image or a link pressed (the browser would cancel the pointer, with a `pointercancel`). */
  private preventNativeDrag = (event: Event) => event.preventDefault();

  private abort = (event: PointerEvent) => {
    if (event.pointerId === this.press?.pointerId) {
      this.cancel();
    }
  };

  /** The capture of the pointer taken from the component (by the page, or the browser): the drag is cancelled. */
  private lose = (event: PointerEvent) => {
    if (event.target === this.host && event.pointerId === this.press?.pointerId) {
      this.cancel();
    }
  };

  private keyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') {
      return;
    }
    if (this.isDragging) {
      // The key cancels the drag only: not a dialog around the component.
      event.preventDefault();
      event.stopPropagation();
      this.swallowClick();
    }
    this.cancel();
  };

  /** The release of a drag is not a click (it would select a node, press a button). */
  private swallowClick() {
    const swallow = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
    };
    const stop = () => {
      window.removeEventListener('click', swallow, true);
      window.removeEventListener('pointerup', release, true);
      window.removeEventListener('pointercancel', release, true);
      window.removeEventListener('pointerdown', stop, true);
    };
    // The click comes right after the release of the pointer.
    const release = () => setTimeout(stop);

    window.addEventListener('click', swallow, true);
    window.addEventListener('pointerdown', stop, true);
    // Cancelled with Escape, the pointer is still down: until it is released (or the browser takes it).
    if (this.press) {
      window.addEventListener('pointerup', release, true);
      window.addEventListener('pointercancel', release, true);
    } else {
      release();
    }
  }

  /** How far a drag at the last point scrolls a scrolled part at each frame in a direction: nothing away from its edges. */
  private scrollStep(container: Element, axis: 'x' | 'y'): number {
    const { scrollEdge, scrollStep } = this.options;
    const size = axis === 'y' ? window.innerHeight : window.innerWidth;
    const box = isDocument(container) ? { top: 0, bottom: size, left: 0, right: size } : container.getBoundingClientRect();
    const point = axis === 'y' ? this.press.y : this.press.x;
    const start = Math.max(axis === 'y' ? box.top : box.left, 0);
    const end = Math.min(axis === 'y' ? box.bottom : box.right, size);
    const depth = point < start + scrollEdge ? point - start - scrollEdge : point > end - scrollEdge ? point - end + scrollEdge : 0;

    return Math.sign(depth) * Math.ceil(Math.min(Math.abs(depth) / scrollEdge, 1) * scrollStep);
  }

  /** The scrolled parts in each direction: the one around the component, then the page (the viewport). */
  private getScrollTargets(): [Element, 'x' | 'y'][] {
    const page = document.scrollingElement ?? document.documentElement;
    return (this.options.axes ?? ['y']).flatMap(axis => {
      const container = getScrollContainer(this.host, axis);
      return (container === page ? [page] : [container, page]).map(element => [element, axis] as [Element, 'x' | 'y']);
    });
  }

  private scroll() {
    if (this.frame !== undefined || !this.isDragging) {
      return;
    }
    const targets = this.getScrollTargets();
    const step = () => {
      this.frame = undefined;
      if (!this.isDragging) {
        return;
      }
      let hasScrolled = false;
      for (const [container, axis] of targets) {
        const distance = this.scrollStep(container, axis);
        const property = axis === 'y' ? 'scrollTop' : 'scrollLeft';
        const before = container[property];
        if (distance) {
          // At once, even under `scroll-behavior: smooth` (the next frame scrolls again).
          container.scrollBy({ [axis === 'y' ? 'top' : 'left']: distance, behavior: 'instant' });
        }
        hasScrolled = hasScrolled || container[property] !== before;
      }
      // At an end of the scrolled parts, the loop stops until the pointer moves again.
      if (hasScrolled) {
        this.handlers.over(this.press.x, this.press.y);
        this.frame = requestAnimationFrame(step);
      }
    };
    if (targets.some(([container, axis]) => this.scrollStep(container, axis))) {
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
    this.host.removeEventListener('lostpointercapture', this.lose);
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
    window.removeEventListener('dragstart', this.preventNativeDrag, true);
  }
}
