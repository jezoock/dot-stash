import { DSTreeNode } from './tree.types';

/**
 * The data of ds-tree, indexed: what the component needs from its `items`, without changing them. Each function does a work
 * proportional to the nodes it reads, at most.
 */

/** A node of the tree, with its place in it. */
export interface DSTreeEntry {
  node: DSTreeNode;
  key: string;
  label: string;
  parent: DSTreeEntry | null;
  children: DSTreeEntry[];
  isBranch: boolean;
  /** From 1. */
  level: number;
  /** Its position among its siblings, from 0. */
  index: number;
  /** Its position in the order of the whole tree (depth first). */
  order: number;
}

export interface DSTreeModel {
  roots: DSTreeEntry[];
  entries: Map<string, DSTreeEntry>;
}

/** A move that can be made: the nodes, the branch they go into (`null`: the top level) and their position in it. */
export interface DSTreeMove {
  keys: string[];
  parent: DSTreeEntry | null;
  index: number;
  /** Whether the move changes the tree: not when the nodes already are there. */
  changes: boolean;
}

/** Builds the index of the nodes. A node without a key, or with the key of another one, is left out (with a warning). */
export const buildTreeModel = (nodes: DSTreeNode[]): DSTreeModel => {
  const entries = new Map<string, DSTreeEntry>();
  let order = 0;

  const build = (list: DSTreeNode[], parent: DSTreeEntry | null): DSTreeEntry[] => {
    const siblings: DSTreeEntry[] = [];
    for (const node of list) {
      const key = node && node.key !== undefined && node.key !== null ? String(node.key) : '';
      if (!key || entries.has(key)) {
        console.warn(`[ds-tree] ${key ? `two nodes have the key "${key}"` : 'a node has no key'}: it is not shown`, node);
        continue;
      }
      const entry: DSTreeEntry = {
        node,
        key,
        label: String(node.label ?? ''),
        parent,
        children: [],
        isBranch: Array.isArray(node.children) || !!node.expandable,
        level: parent ? parent.level + 1 : 1,
        index: siblings.length,
        order: order++,
      };
      siblings.push(entry);
      entries.set(key, entry);
      if (Array.isArray(node.children)) {
        entry.children = build(node.children, entry);
      }
    }
    return siblings;
  };

  return { roots: build(Array.isArray(nodes) ? nodes : [], null), entries };
};

/** Whether a node is shown: every one of its ancestors is expanded. */
export const isShown = (entry: DSTreeEntry, expanded: Set<string>): boolean => {
  for (let parent = entry.parent; parent; parent = parent.parent) {
    if (!expanded.has(parent.key)) {
      return false;
    }
  }
  return true;
};

/** The nodes shown, in their order. */
export const getShownEntries = (model: DSTreeModel, expanded: Set<string>): DSTreeEntry[] => {
  const shown: DSTreeEntry[] = [];
  const add = (entries: DSTreeEntry[]) => {
    for (const entry of entries) {
      shown.push(entry);
      if (entry.isBranch && expanded.has(entry.key)) {
        add(entry.children);
      }
    }
  };
  add(model.roots);
  return shown;
};

/**
 * The node that takes the place of one that goes away, from the tree it was in: its next sibling that is still shown, else
 * its previous one, else its parent, and so on up the tree; `null` when none is left.
 */
export const getNearestKey = (previous: DSTreeModel, key: string, isAvailable: (key: string) => boolean): string | null => {
  for (let entry = previous.entries.get(key); entry; entry = entry.parent) {
    const siblings = entry.parent ? entry.parent.children : previous.roots;
    for (let index = entry.index + 1; index < siblings.length; index++) {
      if (isAvailable(siblings[index].key)) {
        return siblings[index].key;
      }
    }
    for (let index = entry.index - 1; index >= 0; index--) {
      if (isAvailable(siblings[index].key)) {
        return siblings[index].key;
      }
    }
    if (entry.parent && isAvailable(entry.parent.key)) {
      return entry.parent.key;
    }
  }
  return null;
};

/** The nodes of some keys that can move: not disabled, without those inside another one of them, in the order of the tree. */
export const getMovableKeys = (model: DSTreeModel, keys: string[]): string[] => {
  const set = new Set(keys);
  const isInside = (entry: DSTreeEntry) => {
    for (let parent = entry.parent; parent; parent = parent.parent) {
      if (set.has(parent.key)) {
        return true;
      }
    }
    return false;
  };
  return Array.from(set)
    .map(key => model.entries.get(key))
    .filter(entry => entry && !entry.node.disabled && !isInside(entry))
    .sort((a, b) => a.order - b.order)
    .map(entry => entry.key);
};

/**
 * The move of some nodes into a branch (`null`: the top level), before the child at `position` (the number of children:
 * after the last one). `null` when they cannot go there: into themselves or one of their descendants, or into a disabled
 * node (or one inside a disabled node), or into a node that is not a branch.
 */
export const resolveMove = (model: DSTreeModel, keys: string[], parent: DSTreeEntry | null, position: number): DSTreeMove | null => {
  const moved = new Set(keys);
  if (!moved.size || (parent && !parent.isBranch)) {
    return null;
  }
  for (let entry = parent; entry; entry = entry.parent) {
    if (moved.has(entry.key) || entry.node.disabled) {
      return null;
    }
  }
  const children = parent ? parent.children : model.roots;
  const index = children.slice(0, position).filter(child => !moved.has(child.key)).length;
  const result = children.filter(child => !moved.has(child.key)).map(child => child.key);
  result.splice(index, 0, ...keys);
  // Unchanged: the same children in the same order (a moved node that was elsewhere makes the list longer).
  const changes = result.length !== children.length || result.some((key, at) => key !== children[at].key);

  return { keys, parent, index, changes };
};

/** A text as the search by typed characters compares it: without case nor accents. */
export const foldText = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase();
