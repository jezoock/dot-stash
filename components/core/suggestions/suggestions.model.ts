import { getSafeImageUrl } from '../../utils/url';
import { DSSuggestion } from './suggestions.types';

/** A part of a label: its text, marked or not. */
export interface LabelPart {
  text: string;
  isMarked: boolean;
}

/** An option as the list shows it. */
export interface SuggestionItem {
  /** The object of `options`, given back by the events. */
  option: DSSuggestion;
  /** The `id` of the option as a string, which follows it from a list of options to the next; `null` without one. */
  key: string | null;
  /** The end of the id of its element, unique in the list. */
  suffix: string;
  parts: LabelPart[];
  description: string | null;
  image: string | null;
  icon: string | null;
  disabled: boolean;
}

/**
 * Whether two items are the same option to the user, from a list of options to the next: the same `id`; without one, the
 * same object, or the same texts.
 */
export const isSameOption = (item: SuggestionItem | undefined, other: SuggestionItem | undefined): boolean => {
  if (!item || !other) {
    return false;
  }
  if (item.key !== null || other.key !== null) {
    return item.key === other.key;
  }
  return item.option === other.option || (item.option.label === other.option.label && item.option.description === other.option.description);
};

/** An `id` of an option that can be a part of the id of an element. */
const SAFE_ID = /^[\w.:-]{1,100}$/;

const ICON = /^[a-z0-9-]+$/i;

const isHighSurrogate = (code: number) => code >= 0xd800 && code <= 0xdbff;
const isLowSurrogate = (code: number) => code >= 0xdc00 && code <= 0xdfff;

/** Whether an index of a text is between the two halves of a character (a surrogate pair). */
const splits = (text: string, index: number) => isHighSurrogate(text.charCodeAt(index - 1)) && isLowSurrogate(text.charCodeAt(index));

/**
 * The ranges of a label to mark, from `highlight`: those that are pairs of numbers, rounded, clamped to the label,
 * widened so as not to split a surrogate pair, sorted and merged; `isValid` is `false` when some were not pairs of numbers.
 */
export const getRanges = (highlight: unknown, label: string): { ranges: [number, number][]; isValid: boolean } => {
  if (highlight === undefined || highlight === null) {
    return { ranges: [], isValid: true };
  }
  if (!Array.isArray(highlight)) {
    return { ranges: [], isValid: false };
  }
  let isValid = true;
  const ranges: [number, number][] = [];
  const clamp = (index: number) => Math.max(0, Math.min(Math.trunc(index), label.length));

  for (const range of highlight) {
    if (!Array.isArray(range) || range.length !== 2 || !range.every(index => typeof index === 'number' && !Number.isNaN(index))) {
      isValid = false;
      continue;
    }
    let [start, end] = [clamp(range[0]), clamp(range[1])];
    if (end <= start) {
      continue;
    }
    start -= splits(label, start) ? 1 : 0;
    end += splits(label, end) ? 1 : 0;
    ranges.push([start, end]);
  }
  ranges.sort((a, b) => a[0] - b[0]);

  const merged: [number, number][] = [];
  for (const [start, end] of ranges) {
    const last = merged[merged.length - 1];
    if (last && start <= last[1]) {
      last[1] = Math.max(last[1], end);
    } else {
      merged.push([start, end]);
    }
  }
  return { ranges: merged, isValid };
};

/** A label cut at the ranges to mark. */
export const getLabelParts = (label: string, ranges: [number, number][]): LabelPart[] => {
  const parts: LabelPart[] = [];
  let index = 0;

  for (const [start, end] of ranges) {
    if (start > index) {
      parts.push({ text: label.slice(index, start), isMarked: false });
    }
    parts.push({ text: label.slice(start, end), isMarked: true });
    index = end;
  }
  if (index < label.length) {
    parts.push({ text: label.slice(index), isMarked: false });
  }
  return parts;
};

/**
 * The options the list shows, from its `options` prop: an array, or its JSON string. Bad data never throws: what is not
 * an array gives no option, an option without a text label is skipped, and each kind of error is reported once.
 */
export const buildSuggestions = (value: unknown): SuggestionItem[] => {
  let options = value;

  if (typeof value === 'string') {
    try {
      options = value.trim() === '' ? [] : JSON.parse(value);
    } catch {
      console.error('[ds-suggestions] options is not valid JSON');
      return [];
    }
  }
  if (options === undefined || options === null) {
    return [];
  }
  if (!Array.isArray(options)) {
    console.error('[ds-suggestions] options is not an array');
    return [];
  }

  const items: SuggestionItem[] = [];
  const used = new Set<string>();
  let skipped = 0;
  let badRanges = 0;

  for (let position = 0; position < options.length; position++) {
    const option = options[position] as DSSuggestion;
    const label: unknown = option?.label;

    if (typeof label !== 'string' || label.trim() === '') {
      skipped++;
      continue;
    }
    const { ranges, isValid } = getRanges(option.highlight, label);
    badRanges += isValid ? 0 : 1;

    const key = typeof option.id === 'string' || Number.isFinite(option.id) ? String(option.id) : null;
    // `id-<id>` and `<index>` cannot be the same; a second option with the same id takes its index.
    const fromKey = key !== null && SAFE_ID.test(key) && !used.has(key) ? `id-${key}` : null;
    if (fromKey) {
      used.add(key);
    }

    items.push({
      option,
      key,
      suffix: fromKey ?? String(items.length),
      parts: getLabelParts(label, ranges),
      description: typeof option.description === 'string' && option.description !== '' ? option.description : null,
      image: getSafeImageUrl(option.image),
      icon: typeof option.icon === 'string' && ICON.test(option.icon) ? option.icon : null,
      disabled: !!option.disabled,
    });
  }

  if (skipped) {
    console.warn(`[ds-suggestions] ${skipped} option(s) without a text label skipped`);
  }
  if (badRanges) {
    console.warn(`[ds-suggestions] ${badRanges} option(s) with a bad highlight: it takes [start, end] pairs of numbers`);
  }
  return items;
};
