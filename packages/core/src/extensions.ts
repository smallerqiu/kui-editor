import type { Extensions } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";
import { TableKit } from "@tiptap/extension-table";
import { CharacterCount, Placeholder } from "@tiptap/extensions";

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
}

/**
 * The single extension list used by both the Vue and React shells.
 * StarterKit v3 already bundles bold, italic, underline, strike, code, heading, link,
 * blockquote, lists, code block, horizontal rule and undo/redo.
 * Image is added explicitly (block-level, `<img src alt title>`), with base64 sources disabled.
 * TableKit adds table/tableRow/tableHeader/tableCell (fixed layout, no drag handles).
 */
export function createEditorExtensions(options: EditorPresetOptions = {}): Extensions {
  const { placeholder = "", maxLength } = options;

  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
      link: {
        openOnClick: false,
        autolink: true,
        linkOnPaste: true,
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
  ];
}
