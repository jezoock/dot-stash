import { Component, Element, Event, EventEmitter, h, Host, Method, Prop, Watch } from '@stencil/core';
import { formatPluralLabel } from '../../utils/labels';
import { fromJSON, toClassList } from '../../utils/props';
import uuid from '../../utils/uuid';
import { DS_SUGGESTIONS_ANNOUNCE_DELAY, DS_SUGGESTIONS_GAP, DS_SUGGESTIONS_LABEL, DS_SUGGESTIONS_PAGE_SIZE, DSSuggestionsDefaultLabels } from './suggestions.constants';
import { buildSuggestions, isSameOption, SuggestionItem } from './suggestions.model';
import { Box, computePlacement } from './suggestions.placement';
import {
  DSSuggestion,
  DSSuggestionsActiveChangeDetail,
  DSSuggestionsAnchor,
  DSSuggestionsLabels,
  DSSuggestionsPlaceOptions,
  DSSuggestionsSelectedDetail,
  DSSuggestionsSource,
} from './suggestions.types';

type Anchor = DSSuggestionsAnchor | (() => DSSuggestionsAnchor | null | undefined);

/** The rectangle of an anchor, `null` without finite numbers. */
const toBox = (anchor: DSSuggestionsAnchor | null | undefined): Box | null => {
  if (!anchor) {
    return null;
  }
  const { top, bottom, left, right = left } = anchor;
  return [top, bottom, left, right].every(Number.isFinite) ? { top, bottom, left, right } : null;
};

/** The part of the page that is shown: the visual viewport, which the keyboard of a phone and a zoom make smaller. */
const getViewport = (): Box => {
  const viewport = (window as Window & { visualViewport?: { offsetTop: number; offsetLeft: number; width: number; height: number } }).visualViewport;
  if (viewport) {
    const { offsetTop: top, offsetLeft: left, width, height } = viewport;
    return { top, left, right: left + width, bottom: top + height };
  }
  const { clientWidth, clientHeight } = document.documentElement;
  return { top: 0, left: 0, right: clientWidth, bottom: clientHeight };
};

/**
 * A list of suggestions for a text field or a text editor, which keeps the focus while the user chooses in the list:
 * completion of names, tags or links, a "/" menu. The options are data (`options`), shown as text. The page forwards the
 * keys of its field to `handleKey()`, and points the field to the active option (`aria-activedescendant`) with the id of
 * `activeChange`. A press on the list does not take the focus. The list is shown while `open`; the page decides when:
 * choosing an option (`optionSelected`) and Escape (`suggestionsDismiss`) do not close it. It flows where it is, or the
 * page positions it, or `place()` puts it next to a rectangle (a caret) and follows it.
 *
 * It is the list of the WAI-ARIA editable combobox pattern: a `listbox` of `option` elements, never focused, the active
 * one `aria-selected`, and the number of options told by a polite live region.
 */
@Component({
  tag: 'ds-suggestions',
  styleUrl: 'suggestions.scss',
})
export class DSSuggestions {
  @Element() host: HTMLElement;

  /**
   * The options: an array of `DSSuggestion` (`{ label, description, image, icon, disabled, id, highlight }`), or its JSON
   * string. Give a new array to change them.
   */
  @Prop() options: string | DSSuggestion[] = [];
  /** The list is shown. While it is not, it takes no key, tells nothing and listens to nothing outside of itself. */
  @Prop({ reflect: true }) open = false;
  /** The name of the list (`aria-label`). */
  @Prop() label: string = DS_SUGGESTIONS_LABEL;
  /** The texts of the list (JSON as an attribute), to translate them: loading, no result, the number of options (see the readme). */
  @Prop() labels: DSSuggestionsLabels | string = {};
  /** More options are coming: shows `labels.loading`, and marks the list busy. The options given stay. */
  @Prop({ reflect: true }) loading = false;
  /** Without options (and not `loading`), shows `labels.empty` instead of nothing. */
  @Prop({ reflect: true }) showEmpty = false;
  /** Tab chooses the active option too, as Enter. Without it, Tab is left to the field. */
  @Prop({ reflect: true }) tabChooses = false;
  /** Without an active option to keep, the first one becomes active. `false`: none, until a key or the pointer. */
  @Prop() autoActivate = true;
  /** Comma-separated list (or array) of modifiers, rendered as `--<modifier>` classes on the component. */
  @Prop({ reflect: true }) mods: string | string[] = [];

  /** The position of the active option among the options shown, -1 for none. A disabled or missing position is none. */
  @Prop()
  get active(): number {
    return this.activeIndex;
  }
  set active(index: number) {
    if (this.isLoaded) {
      this.setActive(this.toEnabledIndex(index), true);
    } else {
      this.initialActive = index;
    }
  }

  /** The id of the element of the active option, for `aria-activedescendant`; `null` for none, or while the list is not shown (read-only). */
  @Prop() get activeId(): string | null {
    const item = this.isShown ? this.items[this.activeIndex] : undefined;
    return item ? this.optionId(item) : null;
  }

  /** The id of the listbox, for the `aria-controls` of the field: unique, and stable for the life of the element (read-only). */
  @Prop() get listId(): string {
    return this.rootId;
  }

  /**
   * Gives the list a `keydown` event of the field (read-only, once the component is loaded):
   * `if (list.handleKey(event)) { … }`. It returns `true`, with `preventDefault()` called, when it took the key.
   */
  @Prop() get handleKey(): (event: KeyboardEvent) => boolean {
    // Bound, so that it can be called on its own; the same function each time.
    this.boundTakeKey ??= this.takeKey.bind(this);
    return this.boundTakeKey;
  }

  /** The user chose an option. */
  @Event() optionSelected: EventEmitter<DSSuggestionsSelectedDetail>;
  /** The active option changed, or there is none any more: the moment to set `aria-activedescendant`. */
  @Event() activeChange: EventEmitter<DSSuggestionsActiveChangeDetail>;
  /** The user pressed Escape: the page closes the list. */
  @Event() suggestionsDismiss: EventEmitter<void>;

  private rootId = `ds-suggestions-${uuid()}`;
  private items: SuggestionItem[] = [];
  private activeIndex = -1;
  /** `active` set before the component loaded. */
  private initialActive: number | undefined;
  private isLoaded = false;
  /** The options or `open` changed, and are not rendered yet: the elements are not those of the items. */
  private isStale = true;
  private needsScroll = true;
  private list: HTMLElement | undefined;
  private status: HTMLElement | undefined;
  private activeElement: Element | null = null;
  /** The last `activeChange`, to emit each change once. */
  private notified = '';
  private placement: { anchor: Anchor; options: DSSuggestionsPlaceOptions } | null = null;
  private isFollowing = false;
  private frame: number | null = null;
  private announceTimer: ReturnType<typeof setTimeout> | undefined;
  private pendingText = '';
  private toldText = '';
  private pointer = '';
  private boundTakeKey: ((event: KeyboardEvent) => boolean) | undefined;
  /** The items of the elements, as last rendered. */
  private rendered: SuggestionItem[] = [];
  /** The option of the element of the active one, the first one, and whether the active one was in view before a render. */
  private shownItem: SuggestionItem | undefined;
  private firstItem: SuggestionItem | undefined;
  private wasInView = false;
  /** The option under the pointer when it was pressed. */
  private pressed: SuggestionItem | undefined;
  /** `place()` has not got a rectangle yet: the list is not shown. */
  private isUnplaced = false;
  /** The functions given to `place()` that threw, each reported once. */
  private failedFunctions = new WeakSet<object>();

  //#region METHODS

  /**
   * Puts the list next to a rectangle of the viewport (`position: fixed`): below it, or above it when there is more room,
   * within the visual viewport and above `options.bottom`. A function is called again while the list is open and the page
   * scrolls or the viewport changes; until it gives a rectangle, a list not placed yet is not shown. `null` gives the list
   * back to the page.
   */
  @Method()
  async place(anchor: DSSuggestionsAnchor | (() => DSSuggestionsAnchor | null | undefined) | null, options: DSSuggestionsPlaceOptions = {}) {
    this.placement = anchor ? { anchor, options } : null;
    if (!this.placement) {
      this.clearPlacement();
    }
    this.syncFollowing();
    if (this.isLoaded && !this.isStale) {
      this.updatePosition();
    }
  }

  /** Makes the next option active (not a disabled one); stops at the last one. */
  @Method()
  async next() {
    this.move(1);
  }

  /** Makes the previous option active; stops at the first one. */
  @Method()
  async previous() {
    this.move(-1);
  }

  /** Makes the first option active. */
  @Method()
  async first() {
    this.setActive(this.getEnabledIndexes()[0] ?? -1, true);
  }

  /** Makes the last option active. */
  @Method()
  async last() {
    const indexes = this.getEnabledIndexes();
    this.setActive(indexes[indexes.length - 1] ?? -1, true);
  }

  /** Chooses the option at a position, else the active one, as the user does. Returns `false` when there is none to choose. */
  @Method()
  async choose(index: number = this.activeIndex): Promise<boolean> {
    return this.isShown && this.chooseOption(index, 'method');
  }

  //#endregion

  //#region LIFECYCLE

  @Watch('options')
  optionsWatcher() {
    this.loadOptions();
    this.isStale = true;
  }

  @Watch('open')
  openWatcher() {
    this.isStale = true;
    this.needsScroll = true;
    if (this.open) {
      if (this.activeIndex < 0 && this.autoActivate) {
        this.activeIndex = this.getEnabledIndexes()[0] ?? -1;
      }
      this.syncFollowing();
    } else {
      // Closed: at once, without waiting for the render.
      this.activeIndex = -1;
      this.applyActive();
      // The next opening is placed anew.
      this.clearPlacement();
      this.stop();
    }
  }

  componentWillLoad() {
    this.loadOptions();
    if (this.initialActive !== undefined) {
      this.activeIndex = this.toEnabledIndex(this.initialActive);
    }
    this.isLoaded = true;
  }

  connectedCallback() {
    // The element was moved, or put back.
    if (this.isLoaded) {
      this.syncFollowing();
      this.updatePosition();
      this.notifyActive();
      this.scheduleAnnouncement();
    }
  }

  disconnectedCallback() {
    this.stop();
  }

  componentWillRender() {
    this.wasInView = this.isActiveInView();
  }

  componentDidRender() {
    this.isStale = false;
    this.rendered = this.items;
    const previous = this.shownItem;
    const isNewList = !isSameOption(this.firstItem, this.items[0]);
    this.firstItem = this.items[0];
    this.applyActive();
    this.updatePosition();

    // Scrolled for what changed only: the user may have scrolled away from the active option (more options appended).
    const item = this.items[this.activeIndex];
    if (this.needsScroll || (item ? !isSameOption(previous, item) : isNewList) || (this.wasInView && !this.isActiveInView())) {
      this.needsScroll = false;
      this.scrollToActive();
    }
    this.notifyActive();
    this.scheduleAnnouncement();
  }

  /** Nothing left while the list is closed or out of the page: no listener, no timer, nothing to tell. */
  private stop() {
    this.syncFollowing();
    this.notifyActive();
    this.scheduleAnnouncement();
  }

  //#endregion

  //#region OPTIONS

  /** Open, in the page, and with something to show: options, a loading text or the text of no result. */
  private get hasContent(): boolean {
    return !!this.open && this.host.isConnected && !this.host.hidden && (this.items.length > 0 || this.loading || this.showEmpty);
  }

  /** With something to show, and not waiting for the first rectangle of `place()`. */
  private get isShown(): boolean {
    return this.hasContent && !this.isUnplaced;
  }

  /**
   * Reads `options`. An open list keeps the active one by its `id` (else by its object), else makes the first one active;
   * a closed one has none.
   */
  private loadOptions() {
    const previous = this.items[this.activeIndex];
    this.items = buildSuggestions(this.options);

    if (!this.open) {
      this.activeIndex = -1;
      return;
    }
    let index = -1;
    if (previous) {
      index = this.items.findIndex(item => !item.disabled && (previous.key === null ? item.option === previous.option : item.key === previous.key));
    }
    this.activeIndex = index < 0 && this.autoActivate ? (this.getEnabledIndexes()[0] ?? -1) : index;
  }

  /** The positions of the options the keys move to. */
  private getEnabledIndexes(): number[] {
    const indexes: number[] = [];
    this.items.forEach((item, index) => !item.disabled && indexes.push(index));
    return indexes;
  }

  private toEnabledIndex(index: number): number {
    const item = this.items[index];
    return item && !item.disabled ? index : -1;
  }

  private optionId(item: SuggestionItem): string {
    return `${this.rootId}-option-${item.suffix}`;
  }

  /** The texts: `labels` over the English defaults. */
  private getLabels(): Required<DSSuggestionsLabels> {
    let labels: DSSuggestionsLabels = {};
    try {
      labels = (fromJSON(this.labels || {}) as DSSuggestionsLabels) ?? {};
    } catch {
      console.error('[ds-suggestions] labels is not valid JSON');
    }
    return { ...DSSuggestionsDefaultLabels, ...labels };
  }

  //#endregion

  //#region ACTIVE OPTION

  /**
   * Changes the active option. It is not a state: only the elements of the two options change, not the whole list. Before
   * the render of new options, `componentDidRender()` does it.
   */
  private setActive(index: number, scroll: boolean) {
    this.activeIndex = index;
    if (this.isStale) {
      this.needsScroll ||= scroll;
      return;
    }
    this.applyActive();
    if (scroll) {
      this.scrollToActive();
    }
    this.notifyActive();
  }

  /** `--active` and `aria-selected` on the element of the active option, and no other. */
  private applyActive() {
    const element = this.open ? (this.list?.children[this.activeIndex] ?? null) : null;

    if (this.activeElement && this.activeElement !== element) {
      this.activeElement.classList.remove('--active');
      this.activeElement.setAttribute('aria-selected', 'false');
    }
    if (element) {
      element.classList.add('--active');
      element.setAttribute('aria-selected', 'true');
    }
    this.activeElement = element;
    this.shownItem = element ? this.items[this.activeIndex] : undefined;
  }

  /** Whether the whole active option is in the part of the list that is shown. */
  private isActiveInView(): boolean {
    const list = this.list;
    const option = this.activeElement as HTMLElement | null;

    // A px of slack: the sizes are rounded.
    return !!list && !!option && option.offsetTop >= list.scrollTop - 1 && option.offsetTop + option.offsetHeight <= list.scrollTop + list.clientHeight + 1;
  }

  private notifyActive() {
    const item = this.isShown ? this.items[this.activeIndex] : undefined;
    const state = item ? JSON.stringify([item.suffix, this.activeIndex, item.option.label]) : '';

    if (state !== this.notified) {
      this.notified = state;
      this.activeChange.emit({ option: item?.option ?? null, index: item ? this.activeIndex : -1, id: item ? this.optionId(item) : null });
    }
  }

  /** Keeps the active option in view in the list, without scrolling the page. */
  private scrollToActive() {
    const list = this.list;
    const option = this.activeElement as HTMLElement | null;

    if (!list) {
      return;
    }
    if (!option || this.activeIndex === 0) {
      list.scrollTop = 0;
    } else if (option.offsetTop < list.scrollTop) {
      list.scrollTop = option.offsetTop;
    } else if (option.offsetTop + option.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = option.offsetTop + option.offsetHeight - list.clientHeight;
    }
  }

  /** Moves the active option by `delta` options the keys move to, stopping at the ends. `false` without any. */
  private move(delta: number): boolean {
    const indexes = this.getEnabledIndexes();
    if (!indexes.length) {
      return false;
    }
    const position = indexes.indexOf(this.activeIndex);
    const next = position < 0 ? (delta > 0 ? 0 : indexes.length - 1) : Math.max(0, Math.min(position + delta, indexes.length - 1));

    this.setActive(indexes[next], true);
    return true;
  }

  private chooseOption(index: number, source: DSSuggestionsSource): boolean {
    const item = this.items[index];
    if (!item || item.disabled) {
      return false;
    }
    this.optionSelected.emit({ option: item.option, index, source });
    return true;
  }

  //#endregion

  //#region KEYS AND POINTER

  private takeKey(event: KeyboardEvent): boolean {
    // The keys of an input method (229), and those with a modifier, are not for the list.
    if (!this.isShown || event.isComposing || event.keyCode === 229 || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) {
      return false;
    }
    let isTaken = false;

    switch (event.key) {
      case 'ArrowDown':
        isTaken = this.move(1);
        break;
      case 'ArrowUp':
        isTaken = this.move(-1);
        break;
      case 'PageDown':
        isTaken = this.move(DS_SUGGESTIONS_PAGE_SIZE);
        break;
      case 'PageUp':
        isTaken = this.move(-DS_SUGGESTIONS_PAGE_SIZE);
        break;
      case 'Enter':
      case 'Tab':
        if ((event.key === 'Enter' || this.tabChooses) && this.toEnabledIndex(this.activeIndex) > -1) {
          isTaken = true;
          if (!event.repeat) {
            this.chooseOption(this.activeIndex, 'key');
          }
        }
        break;
      case 'Escape':
      case 'Esc':
        isTaken = true;
        // Closes the list only: a modal or a sidebar around the field stays open.
        event.stopPropagation();
        this.suggestionsDismiss.emit();
        break;
    }
    if (isTaken) {
      event.preventDefault();
    }
    return isTaken;
  }

  /** A press in the list (an option, the scrollbar, a text) leaves the focus where it is; a tap too, which sends a mouse down. */
  private mouseDownHandler = (event: MouseEvent) => {
    event.preventDefault();
  };

  /** The position of the option an event comes from, -1 outside of the options. */
  private indexOfTarget(event: Event): number {
    const option = (event.target as Element).closest?.('.ds-suggestions__option');
    return option && option.parentElement === this.list ? Array.prototype.indexOf.call(this.list.children, option) : -1;
  }

  private pointerDownHandler = (event: PointerEvent) => {
    this.pressed = this.rendered[this.indexOfTarget(event)];
  };

  /** The pointer that moves over an option makes it active; not a list that scrolls under a still pointer, nor a finger. */
  private pointerMoveHandler = (event: PointerEvent) => {
    // New options are not rendered yet: the elements are not theirs.
    if (this.isStale) {
      return;
    }
    const pointer = `${event.clientX} ${event.clientY}`;
    if (event.pointerType === 'touch' || pointer === this.pointer) {
      return;
    }
    this.pointer = pointer;
    const index = this.toEnabledIndex(this.indexOfTarget(event));
    if (index > -1 && index !== this.activeIndex) {
      this.setActive(index, false);
    }
  };

  /** A click or a tap. A swipe scrolls the list, and the browser sends no click. */
  private clickHandler = (event: MouseEvent) => {
    // Not an option the user has not seen: new options not rendered yet, or rendered under the pointer since the press
    // (`detail` is 0 for a click without a pointer).
    if (this.isStale) {
      return;
    }
    const index = this.toEnabledIndex(this.indexOfTarget(event));
    if (index > -1 && !(event.detail && this.pressed && !isSameOption(this.pressed, this.items[index]))) {
      this.setActive(index, false);
      this.chooseOption(index, 'pointer');
    }
  };

  //#endregion

  //#region PLACEMENT

  /** Listens to what moves the anchor, only while a placed list is open and in the page. */
  private syncFollowing() {
    const follow = !!this.placement && !!this.open && this.host.isConnected;

    if (follow !== this.isFollowing) {
      this.isFollowing = follow;
      const method = follow ? 'addEventListener' : 'removeEventListener';
      const viewport = (window as Window & { visualViewport?: EventTarget }).visualViewport;

      // Capture: the scroll of any part of the page.
      window[method]('scroll', this.viewportHandler, true);
      window[method]('resize', this.viewportHandler);
      viewport?.[method]('resize', this.viewportHandler);
      viewport?.[method]('scroll', this.viewportHandler);
    }
    if (!follow && this.frame !== null) {
      cancelAnimationFrame(this.frame);
      this.frame = null;
    }
  }

  /** One placement per frame, however many events. */
  private viewportHandler = (event: globalThis.Event) => {
    const target = event.target as Node | null;
    // The list scrolls inside itself: it does not move.
    if (this.frame !== null || (event.type === 'scroll' && target?.nodeType === 1 && this.host.contains(target))) {
      return;
    }
    this.frame = requestAnimationFrame(() => {
      this.frame = null;
      this.updatePosition();
    });
  };

  /** A value given to `place()`, or what its function returns; a function that throws is reported once. */
  private read<T>(value: T | (() => T)): T | undefined {
    if (typeof value !== 'function') {
      return value;
    }
    const get = value as () => T;
    try {
      return get();
    } catch (error) {
      if (!this.failedFunctions.has(get)) {
        this.failedFunctions.add(get);
        console.error('[ds-suggestions] a function given to place() failed', error);
      }
      return undefined;
    }
  }

  private updatePosition() {
    if (!this.placement || !this.hasContent || !this.list) {
      return;
    }
    const { anchor, options } = this.placement;
    const box = toBox(this.read(anchor));
    const { style, classList } = this.host;

    if (!box) {
      // The list stays where it is; never placed yet, it is not shown.
      if (!classList.contains('--placed')) {
        this.setUnplaced(true);
      }
      return;
    }
    const bottom = this.read(options.bottom);
    const wasInView = this.isActiveInView();
    const scrollTop = this.list.scrollTop;
    const computed = typeof getComputedStyle === 'function' ? getComputedStyle(this.host) : undefined;
    const themeGap = parseFloat(computed?.scrollMarginTop ?? '');
    const gap = Number.isFinite(options.gap) ? options.gap : Number.isFinite(themeGap) ? themeGap : DS_SUGGESTIONS_GAP;
    const viewport = getViewport();

    // Measured in the corner, without the limit of the last placement.
    classList.add('--placed');
    style.top = '0px';
    style.left = '0px';
    style.maxHeight = '';
    style.maxWidth = `${Math.max(0, viewport.right - viewport.left - 2 * gap)}px`;

    const { top, left, maxHeight, side } = computePlacement({
      anchor: box,
      viewport,
      width: this.host.offsetWidth || 0,
      height: this.host.offsetHeight || 0,
      gap,
      bottom,
      rtl: computed?.direction === 'rtl',
    });

    style.top = `${top}px`;
    style.left = `${left}px`;
    // Never more than the maximum height of the theme.
    style.maxHeight = `min(${maxHeight}px, var(--ds-suggestions-max-height, 20rem))`;
    classList.toggle('--above', side === 'above');
    classList.toggle('--below', side === 'below');
    // The list may have been shorter without its limit for a moment.
    this.list.scrollTop = scrollTop;
    this.setUnplaced(false);
    // A shorter list (the keyboard of a phone opens) keeps the active option in view.
    if (wasInView && !this.isActiveInView()) {
      this.scrollToActive();
    }
  }

  private setUnplaced(isUnplaced: boolean) {
    if (isUnplaced === this.isUnplaced) {
      return;
    }
    this.isUnplaced = isUnplaced;
    this.host.classList.toggle('--unplaced', isUnplaced);
    // New options not rendered yet: componentDidRender() tells.
    if (!this.isStale) {
      this.notifyActive();
      this.scheduleAnnouncement();
    }
  }

  /** Takes back what `place()` set, and only that: the page may position the list itself. */
  private clearPlacement() {
    if (this.host.classList.contains('--placed')) {
      this.host.classList.remove('--placed', '--above', '--below');
      Object.assign(this.host.style, { top: '', left: '', maxHeight: '', maxWidth: '' });
    }
    this.setUnplaced(false);
  }

  //#endregion

  //#region ANNOUNCEMENTS

  /** What the live region should say of the list, `''` for nothing. */
  private getStatusText(): string {
    if (!this.isShown) {
      return '';
    }
    const labels = this.getLabels();
    if (this.loading) {
      return labels.loading;
    }
    const lang = this.host.closest('[lang]')?.getAttribute('lang') || undefined;
    return this.items.length ? formatPluralLabel(labels.count, this.items.length, lang) : labels.empty;
  }

  /** Tells the number of options once it stops changing, so that typing does not flood the screen reader. */
  private scheduleAnnouncement() {
    const text = this.getStatusText();

    if (text === this.pendingText) {
      return;
    }
    clearTimeout(this.announceTimer);
    this.pendingText = text;

    if (!text) {
      this.toldText = '';
      if (this.status) {
        this.status.textContent = '';
      }
    } else if (text !== this.toldText) {
      this.announceTimer = setTimeout(() => {
        if (this.status && this.isShown) {
          this.status.textContent = this.toldText = text;
        }
      }, DS_SUGGESTIONS_ANNOUNCE_DELAY);
    }
  }

  //#endregion

  render() {
    const labels = this.getLabels();
    const isEmpty = !this.items.length;
    const hasMessage = this.loading || (isEmpty && this.showEmpty);

    return (
      <Host
        class={{
          ...toClassList('ds-suggestions', this.mods),
          '--open': this.open,
          '--loading': this.loading,
          '--empty': isEmpty,
          // Nothing to see: no box, but the live region stays in the page.
          '--blank': isEmpty && !hasMessage,
        }}
        onMouseDown={this.mouseDownHandler}
      >
        <ul
          key="list"
          id={this.rootId}
          class="ds-suggestions__list"
          role="listbox"
          // A list that scrolls is a Tab stop in some browsers.
          tabindex="-1"
          aria-label={this.label || DS_SUGGESTIONS_LABEL}
          aria-busy={this.loading ? 'true' : undefined}
          ref={element => (this.list = element)}
          onPointerDown={this.pointerDownHandler}
          onPointerMove={this.pointerMoveHandler}
          onClick={this.clickHandler}
        >
          {this.open &&
            this.items.map((item, index) => (
              <li
                // By position, not by id: new ids would make the diff of the list quadratic.
                key={index}
                id={this.optionId(item)}
                class={{ 'ds-suggestions__option': true, '--disabled': item.disabled }}
                role="option"
                // The active one is set by applyActive(): moving it does not render the list.
                aria-selected="false"
                aria-disabled={item.disabled ? 'true' : undefined}
              >
                {/* Decorative: the label follows. A new image is a new element, never the picture of another option. */}
                {item.image ? (
                  <img key={`image ${item.image}`} class="ds-suggestions__image" src={item.image} alt="" loading="lazy" decoding="async" />
                ) : (
                  item.icon && <ds-icon key="icon" class="ds-suggestions__icon" type={item.icon}></ds-icon>
                )}
                <span key="text" class="ds-suggestions__text">
                  <span class="ds-suggestions__label">{item.parts.map(part => (part.isMarked ? <mark class="ds-suggestions__mark">{part.text}</mark> : part.text))}</span>
                  {item.description && <span class="ds-suggestions__description">{item.description}</span>}
                </span>
              </li>
            ))}
        </ul>
        {this.open && hasMessage && (
          <div key="message" class={{ 'ds-suggestions__message': true, '--loading': this.loading }}>
            {this.loading ? labels.loading : labels.empty}
          </div>
        )}
        <div key="status" class="ds-suggestions__status" aria-live="polite" aria-atomic="true" ref={element => (this.status = element)}></div>
      </Host>
    );
  }
}
