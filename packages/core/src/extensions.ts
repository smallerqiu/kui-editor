import type { Extensions } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";
import { TableKit } from "@tiptap/extension-table";
import { CharacterCount, Placeholder } from "@tiptap/extensions";
import { CodeHighlight } from "./code-highlight";
import type { EditorHighlighter } from "./highlight";
import { MarkdownUnderline } from "./markdown-shortcuts";
import { PasteClean } from "./paste-clean";

// Re-export the extension option types so the `@tiptap/core` command augmentation
// (undo/redo, characterCount storage, ...) is loaded in every consumer project.
export type {
  CharacterCountOptions,
  CharacterCountStorage,
  PlaceholderOptions,
  UndoRedoOptions,
} from "@tiptap/extensions";
// Same reason as above: loading the Image option types also augments `editor.commands.setImage`.
export type { ImageOptions, SetImageOptions } from "@tiptap/extension-image";
// And the table option types load the `editor.commands.insertTable/addRowAfter/...` augmentation.
export type {
  TableCellOptions,
  TableHeaderOptions,
  TableKitOptions,
  TableOptions,
  TableRowOptions,
} from "@tiptap/extension-table";

export interface EditorPresetOptions {
  /** Placeholder text shown while the document is empty. */
  placeholder?: string;
  /** Maximum character count. When set, input beyond the limit is blocked by CharacterCount. */
  maxLength?: number;
  /** Custom syntax highlighter for code blocks; defaults to the built-in tokenizer. */
  highlighter?: EditorHighlighter;
  /**
   * Markdown input shortcuts (`# `, `**bold**`, `[text](url)`, `++underline++`, ...) and
   * Markdown paste rules. Defaults to true. Shells must also pass
   * `enableInputRules: markdownShortcuts` and `enablePasteRules: markdownShortcuts` so the
   * StarterKit rules are switched off together with the shortcuts added here.
   */
  markdownShortcuts?: boolean;
  /** Sanitize external HTML pastes through `cleanPastedHTML`. Defaults to true. */
  pasteClean?: boolean;
}

/**
 * The single extension list used by both the Vue and React shells.
 * StarterKit v3 already bundles bold, italic, underline, strike, code, heading, link,
 * blockquote, lists, code block, horizontal rule and undo/redo.
 * CodeHighlight paints syntax colors on code blocks as decorations (schema unchanged).
 * MarkdownUnderline adds the `++text++` underline shortcut (StarterKit has no underline rule).
 * Image is added explicitly (block-level, `<img src alt title>`), with base64 sources disabled.
 * TableKit adds table/tableRow/tableHeader/tableCell (fixed layout, no drag handles).
 * PasteClean rebuilds external HTML pastes into the schema-supported subset.
 */
export function createEditorExtensions(options: EditorPresetOptions = {}): Extensions {
  const {
    placeholder = "",
    maxLength,
    highlighter,
    markdownShortcuts = true,
    pasteClean = true,
  } = options;

  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
      link: {
        openOnClick: false,
        autolink: true,
        linkOnPaste: true,
        markdownLinks: markdownShortcuts,
      },
    }),
    Image.configure({
      inline: false,
      allowBase64: false,
    }),
    TableKit.configure({
      table: {
        resizable: false,
        HTMLAttributes: { class: "k-editor-table" },
      },
    }),
    Placeholder.configure({
      placeholder,
      showOnlyWhenEditable: false,
    }),
    CharacterCount.configure({
      limit: maxLength && maxLength > 0 ? maxLength : null,
    }),
    CodeHighlight.configure({ highlighter }),
    ...(markdownShortcuts ? [MarkdownUnderline] : []),
    PasteClean.configure({ clean: pasteClean }),
  ];
}
