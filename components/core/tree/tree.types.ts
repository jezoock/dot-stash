import { PluralLabel } from '../../utils/labels';
import { DSBadgeType } from '../badge/badge.types';
import { DS_TREE_DROP_POSITIONS } from './tree.constants';

/** A badge of a node of ds-tree: a short text, in the color of its `type` (those of ds-badge). */
export interface DSTreeBadge {
  label: string;
  type?: DSBadgeType;
}

/** A node of ds-tree (its `items` prop). */
export interface DSTreeNode {
  /** The identifier of the node, unique in the tree: the state of the tree and its events name the nodes by their keys. */
  key: string;
  /** The text of the node, which names it. */
  label: string;
  /** A `type` of ds-icon, shown before the label (decorative). */
  icon?: string;
  /** Badges shown after the label, part of the name of the node. */
  badges?: DSTreeBadge[];
  /** The children of the node, which make it a branch: an empty array is an empty branch. */
  children?: DSTreeNode[];
  /** A branch without `children`: they are loaded later by the page (`expandChange`). */
  expandable?: boolean;
  /** The node can take the focus, but cannot be selected, activated, renamed, moved, nor receive a moved node. */
  disabled?: boolean;
}

/**
 * The texts of ds-tree (its `labels` prop, JSON as an attribute), to translate them. In the templates, `{label}` is the label
 * of the node (or `several`, for more than one), `{parent}` the label of the branch it is moved into, `{index}` its position
 * in it (from 1), `{count}` the number of nodes moved.
 */
export interface DSTreeLabels {
  /** How to move a node with the keyboard, the description of the tree (`movable`). */
  instructions?: string;
  /** Told when nodes are marked to be moved (Ctrl+X), or a drag starts: `{label} picked up.` */
  grabbed?: string;
  /** Told when nodes are moved into a branch: `{label} moved into {parent}, position {index}.` */
  moved?: string;
  /** Told when nodes are moved to the top level: `{label} moved to the top level, position {index}.` */
  movedToTop?: string;
  /** Told when a move is cancelled (Escape, a drop outside the tree): `Move of {label} cancelled.` */
  cancelled?: string;
  /** Told when nodes cannot be moved where asked: `{label} cannot be moved there.` */
  refused?: string;
  /** `{label}` when several nodes are moved: `{count} items`, or one template per plural category of the language. */
  several?: PluralLabel;
  /** The name of the text field of a rename: `Rename {label}`. */
  rename?: string;
}

/** The detail of `selectedChange`: the keys of the selected nodes, in the order of the tree. */
export interface DSTreeSelectedChangeDetail {
  keys: string[];
}

/** The detail of `itemActivate` (Enter, a double click). */
export interface DSTreeItemActivateDetail {
  key: string;
}

/** The detail of `expandChange`: a branch expanded or collapsed by the user, and the keys of the branches expanded since. */
export interface DSTreeExpandChangeDetail {
  key: string;
  expanded: boolean;
  keys: string[];
}

/** The detail of `itemRename`: the new label of a node, and the one it had. */
export interface DSTreeItemRenameDetail {
  key: string;
  label: string;
  previousLabel: string;
}

/**
 * The detail of `itemMove`: the nodes moved (in the order of the tree), the key of the branch they go into (`null`: the top
 * level), and the position of the first one among its children, from 0, once the moved nodes are taken out of the tree.
 */
export interface DSTreeItemMoveDetail {
  keys: string[];
  parent: string | null;
  index: number;
}

/** The detail of `itemContextMenu`: the node, and the point of the viewport where to open a menu. */
export interface DSTreeItemContextMenuDetail {
  key: string;
  x: number;
  y: number;
}

/** Where a dragged node would go, from the row under the pointer. */
export type DSTreeDropPosition = (typeof DS_TREE_DROP_POSITIONS)[number];
