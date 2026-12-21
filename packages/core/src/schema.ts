/**
 * Content contract for KEditor HTML/JSON output.
 *
 * Version policy (additive only):
 * - Never remove a node, mark or attribute, and never change the meaning of an existing
 *   one within the same major line. Old HTML/JSON produced by an earlier schema version
 *   must still open and round-trip; new attributes are optional with safe defaults.
 * - Adding nodes, marks, attributes, toolbar items or new HTML wrappers bumps the version.
 * - Consumers that persist JSON may store `schemaVersion` next to `json` (the same value is
 *   delivered in every `onChange` / `@change` payload); content saved without a version is
 *   treated as version 1.
 * - Sanitizers/renderers on the server should only accept the nodes/marks listed in
 *   `EDITOR_SCHEMA_NODES` / `EDITOR_SCHEMA_MARKS`.
 */
export const EDITOR_SCHEMA_VERSION = 4 as const;

export type EditorSchemaVersion = typeof EDITOR_SCHEMA_VERSION;

export interface EditorSchemaChange {
  version: number;
  summary: string;
}

export const EDITOR_SCHEMA_CHANGELOG: readonly EditorSchemaChange[] = [
  {
    version: 1,
    summary:
      "Initial contract: paragraphs, h1-h3, blockquote, lists, codeBlock (language), horizontalRule, hardBreak, image (src/alt/title), table (3x3 header, colspan/rowspan); marks bold/italic/underline/strike/code/link; placeholder, character count and paste sanitizer.",
  },
  {
    version: 2,
    summary:
      "Additive: paragraph/heading textAlign and indent attributes, textStyle color/backgroundColor marks, taskList/taskItem nodes, image align/width/caption attributes, richer table actions (merge/split/header toggle/resizable columns). Image captions/alignment wrap the image in <figure class=\"k-editor-image\">; plain images keep the bare <img> output.",
  },
  {
    version: 3,
    summary:
      "Additive: mention node (<span data-type=\"mention\" class=\"k-editor-mention\" data-id data-label data-mention-suggestion-char>) inserted when the @mention feature is configured. Inline atoms store the picked id/label; suggestion popups are UI only and never persisted.",
  },
  {version:4,summary:"Add typography, spacing, cell formatting, subscript and superscript."},
];

/** Nodes supported by the schema. Useful for server-side allowlists. */
export const EDITOR_SCHEMA_NODES: readonly string[] = [
  "doc",
  "paragraph",
  "text",
  "heading",
  "blockquote",
  "bulletList",
  "orderedList",
  "listItem",
  "taskList",
  "taskItem",
  "codeBlock",
  "horizontalRule",
  "hardBreak",
  "image",
  "table",
  "tableRow",
  "tableHeader",
  "tableCell",
  "mention",
];

/** Marks supported by the schema. Useful for server-side allowlists. */
export const EDITOR_SCHEMA_MARKS: readonly string[] = [
  "bold",
  "italic",
  "underline",
  "strike",
  "code",
  "link",
  "textStyle", "subscript","superscript",
];

/** Content attributes accepted per node (beyond inline content). */
export const EDITOR_SCHEMA_ATTRIBUTES: Readonly<Record<string, readonly string[]>> = {
  heading: ["level", "textAlign", "indent", "spaceAfter"],
  paragraph: ["textAlign", "indent", "spaceAfter"],
  codeBlock: ["language"],
  image: ["src", "alt", "title", "width", "align", "caption"],
  table: [],
  tableRow: [],
  tableHeader: ["colspan", "rowspan", "colwidth","cellColor","cellAlign","verticalAlign"],
  tableCell: ["colspan", "rowspan", "colwidth","cellColor","cellAlign","verticalAlign"],
  taskItem: ["checked"],
  link: ["href", "target", "rel", "class"],
  textStyle: ["color", "backgroundColor","fontFamily","fontSize","lineHeight"],
  mention: ["id", "label", "mentionSuggestionChar"],
};

/** Returns true when a stored content version can be opened by this build. */
export function isSupportedSchemaVersion(version: number | null | undefined): boolean {
  if (version === null || version === undefined) return true;
  return Number.isInteger(version) && version >= 1 && version <= EDITOR_SCHEMA_VERSION;
}
