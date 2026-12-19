import type { Editor } from "./types";
import type { Node as ProseMirrorNode, ResolvedPos } from "@tiptap/pm/model";
import { CellSelection } from "@tiptap/pm/tables";

/** Default table shape inserted by the `table` toolbar item. */
export const DEFAULT_TABLE_ROWS = 3;
export const DEFAULT_TABLE_COLUMNS = 3;

export interface EditorTableInfo {
  /** Number of rows in the table that contains the selection. */
  rows: number;
  /** Number of cells in the first row (tables are rectangular unless cells are merged). */
  columns: number;
  /** True when the selection is inside a header cell. */
  inHeader: boolean;
}

export interface InsertTableOptions {
  /** Total rows including the header row. Defaults to 3. */
  rows?: number;
  /** Columns per row. Defaults to 3. */
  cols?: number;
  /** Render the first row as `<th>`. Defaults to true. */
  withHeaderRow?: boolean;
}

export type TableActionName =
  | "addRowBefore"
  | "addRowAfter"
  | "addColumnBefore"
  | "addColumnAfter"
  | "deleteRow"
  | "deleteColumn"
  | "mergeCells"
  | "splitCell"
  | "toggleHeaderRow"
  | "deleteTable";

export type TableActionLabelKey =
  | "tableAddRowBefore"
  | "tableAddRow"
  | "tableAddColumnBefore"
  | "tableAddColumn"
  | "tableDeleteRow"
  | "tableDeleteColumn"
  | "tableMergeCells"
  | "tableSplitCell"
  | "tableToggleHeader"
  | "tableDelete";

export interface TableActionDescriptor {
  name: TableActionName;
  labelKey: TableActionLabelKey;
  run: (editor: Editor) => void;
  isDisabled?: (editor: Editor) => boolean;
  danger?: boolean;
}

const positiveInt = (value: number | undefined, fallback: number): number => {
  if (value === undefined || !Number.isFinite(value)) return fallback;
  return Math.max(1, Math.floor(value));
};

function findTableNode(editor: Editor): { node: ProseMirrorNode; pos: number } | null {
  const { selection } = editor.state;
  // NodeSelection on a whole table (e.g. after `deleteTable` fallbacks or programmatic selection).
  const selectedNode = (selection as unknown as { node?: ProseMirrorNode }).node;
  if (selectedNode?.type.name === "table") {
    return { node: selectedNode, pos: selection.from };
  }
  // CellSelection keeps its anchor in `$anchorCell`; TextSelection resolves through `$from`.
  const cellPos = (selection as unknown as { $anchorCell?: ResolvedPos }).$anchorCell;
  const $pos: ResolvedPos | undefined = cellPos ?? selection.$from;
  if (!$pos) return null;
  for (let depth = $pos.depth; depth > 0; depth -= 1) {
    const node = $pos.node(depth);
    if (node.type.name === "table") {
      return { node, pos: $pos.before(depth) };
    }
  }
  return null;
}

/** Info about the table containing the current selection, or null when outside any table. */
export function getTableInfo(editor: Editor): EditorTableInfo | null {
  const table = findTableNode(editor);
  if (!table) return null;
  const rows = table.node.childCount;
  const firstRow = rows > 0 ? table.node.child(0) : null;
  return {
    rows,
    columns: firstRow ? firstRow.childCount : 0,
    inHeader: editor.isActive("tableHeader"),
  };
}

/** The table cell node containing the selection, if any. */
export function getActiveTableCell(
  editor: Editor,
): { node: ProseMirrorNode; pos: number } | null {
  const selection = editor.state.selection as unknown as {
    $anchorCell?: ResolvedPos;
    $from: ResolvedPos;
  };
  const $pos = selection.$anchorCell ?? selection.$from;
  for (let depth = $pos.depth; depth > 0; depth -= 1) {
    const node = $pos.node(depth);
    if (node.type.name === "tableCell" || node.type.name === "tableHeader") {
      return { node, pos: $pos.before(depth) };
    }
  }
  return null;
}

function countSelectedCells(selection: unknown): number {
  if (!(selection instanceof CellSelection)) return 0;
  let count = 0;
  selection.forEachCell(() => {
    count += 1;
  });
  return count;
}

/** True when at least two cells are selected (merge is possible). */
export function canMergeTableCells(editor: Editor): boolean {
  return countSelectedCells(editor.state.selection) > 1;
}

/** True when the active cell spans more than one row/column (split is possible). */
export function canSplitTableCell(editor: Editor): boolean {
  const cell = getActiveTableCell(editor);
  if (!cell) return false;
  return Number(cell.node.attrs.colspan ?? 1) > 1 || Number(cell.node.attrs.rowspan ?? 1) > 1;
}

/** Number of rows/columns and selection ranges, shared by the table bar and tests. */
export function getTableSelectionInfo(editor: Editor): {
  cellCount: number;
  canMerge: boolean;
  canSplit: boolean;
  inHeaderRow: boolean;
} {
  const selection = editor.state.selection;
  const cellCount = countSelectedCells(selection);
  return {
    cellCount,
    canMerge: canMergeTableCells(editor),
    canSplit: canSplitTableCell(editor),
    inHeaderRow: editor.isActive("tableHeader"),
  };
}

/** Insert a table at the current selection. Returns true when the command ran. */
export function insertTable(editor: Editor, options: InsertTableOptions = {}): boolean {
  return editor
    .chain()
    .focus()
    .insertTable({
      rows: positiveInt(options.rows, DEFAULT_TABLE_ROWS),
      cols: positiveInt(options.cols, DEFAULT_TABLE_COLUMNS),
      withHeaderRow: options.withHeaderRow ?? true,
    })
    .run();
}

/**
 * Contextual table actions rendered by the shells while the selection is inside a table.
 * Delete row/column are disabled on the last remaining row/column so the table is only
 * removed through the explicit `deleteTable` action. Merge/split reflect the selection.
 */
export const tableActions: TableActionDescriptor[] = [
  {
    name: "addRowBefore",
    labelKey: "tableAddRowBefore",
    run: (editor) => {
      editor.chain().focus().addRowBefore().run();
    },
  },
  {
    name: "addRowAfter",
    labelKey: "tableAddRow",
    run: (editor) => {
      editor.chain().focus().addRowAfter().run();
    },
  },
  {
    name: "addColumnBefore",
    labelKey: "tableAddColumnBefore",
    run: (editor) => {
      editor.chain().focus().addColumnBefore().run();
    },
  },
  {
    name: "addColumnAfter",
    labelKey: "tableAddColumn",
    run: (editor) => {
      editor.chain().focus().addColumnAfter().run();
    },
  },
  {
    name: "deleteRow",
    labelKey: "tableDeleteRow",
    danger: true,
    run: (editor) => {
      editor.chain().focus().deleteRow().run();
    },
    isDisabled: (editor) => {
      const info = getTableInfo(editor);
      return !info || info.rows <= 1;
    },
  },
  {
    name: "deleteColumn",
    labelKey: "tableDeleteColumn",
    danger: true,
    run: (editor) => {
      editor.chain().focus().deleteColumn().run();
    },
    isDisabled: (editor) => {
      const info = getTableInfo(editor);
      return !info || info.columns <= 1;
    },
  },
  {
    name: "mergeCells",
    labelKey: "tableMergeCells",
    run: (editor) => {
      editor.chain().focus().mergeCells().run();
    },
    isDisabled: (editor) => !canMergeTableCells(editor),
  },
  {
    name: "splitCell",
    labelKey: "tableSplitCell",
    run: (editor) => {
      editor.chain().focus().splitCell().run();
    },
    isDisabled: (editor) => !canSplitTableCell(editor),
  },
  {
    name: "toggleHeaderRow",
    labelKey: "tableToggleHeader",
    run: (editor) => {
      editor.chain().focus().toggleHeaderRow().run();
    },
  },
  {
    name: "deleteTable",
    labelKey: "tableDelete",
    danger: true,
    run: (editor) => {
      editor.chain().focus().deleteTable().run();
    },
  },
];
