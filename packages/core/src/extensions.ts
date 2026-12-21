import { Extension } from "@tiptap/core";
import { Markdown } from "@tiptap/markdown";
import { Subscript } from "@tiptap/extension-subscript";
import { Superscript } from "@tiptap/extension-superscript";
import {FontFamily,FontSize,LineHeight} from "@tiptap/extension-text-style";
import type { Extensions } from "@tiptap/core";
import { Color } from "@tiptap/extension-color";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { TextAlign } from "@tiptap/extension-text-align";
import { BackgroundColor, TextStyle } from "@tiptap/extension-text-style";
import StarterKit from "@tiptap/starter-kit";
import { TableKit } from "@tiptap/extension-table";
import { CharacterCount, Placeholder } from "@tiptap/extensions";
import { CodeHighlight } from "./code-highlight";
import type { EditorHighlighter } from "./highlight";
import { EditorImage, ImageUploadPlaceholder } from "./image";
import { MarkdownUnderline } from "./markdown-shortcuts";
import { PasteClean } from "./paste-clean";
import { Indent, TEXT_ALIGNMENTS } from "./formatting";
import { createCollabExtensions, type EditorCollabOptions } from "./collab";
import { createMentionExtension, type EditorMentionOptions } from "./mention";
import type { EditorMentionPopupRenderer } from "./ui";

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
export type { TaskItemOptions, TaskListOptions } from "@tiptap/extension-list";
export type { TextAlignOptions } from "@tiptap/extension-text-align";

export interface EditorPresetOptions {
  runtime?: () => { placeholder: string; maxLength?: number };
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
  /** Extra TipTap extensions appended after the built-in preset (custom nodes / marks / plugins). */
  extensions?: Extensions;
  /** Enable real-time collaboration through Yjs; disables the built-in undo/redo extension. */
  collab?: EditorCollabOptions;
  /** Enable @mention suggestions with a popup fed by `items(query)`. */
  mention?: EditorMentionOptions;
  /** Shell renderer for the @mention suggestion items (shells pass kui Button). */
  renderMentionPopup?: EditorMentionPopupRenderer;
}

/**
 * The single extension list used by the Vue and React shells.
 * StarterKit v3 already bundles bold, italic, underline, strike, code, heading, link,
 * blockquote, lists, code block, horizontal rule and undo/redo (unless collaboration is on).
 * Formatting additions: TextAlign (paragraph/heading), Indent (data-indent + list nesting),
 * TextStyle + Color + BackgroundColor (inline text color / highlight), TaskList/TaskItem.
 * CodeHighlight paints syntax colors on code blocks as decorations (schema unchanged).
 * MarkdownUnderline adds the `++text++` underline shortcut (StarterKit has no underline rule).
 * EditorImage wraps TipTap's image with align/width/caption; plain images stay `<img>`.
 * ImageUploadPlaceholder renders transient upload progress cards as widget decorations.
 * TableKit adds table/tableRow/tableHeader/tableCell with resizable columns and merge/split.
 * PasteClean rebuilds external HTML pastes into the schema-supported subset.
 */
export function createEditorExtensions(options: EditorPresetOptions = {}): Extensions {
  const {
    placeholder = "",
    maxLength,
    highlighter,
    markdownShortcuts = true,
    pasteClean = true,
    extensions,
    collab,
    mention,
    renderMentionPopup,
  } = options;

  const preset: Extensions = [
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
      link: {
        openOnClick: false,
        autolink: true,
        linkOnPaste: true,
        markdownLinks: markdownShortcuts,
      },
      ...(collab ? { undoRedo: false } : {}),
    }),
    Markdown, Subscript, Superscript, FontFamily, FontSize, LineHeight,
    Extension.create({
      name:"editorLayout",
      addGlobalAttributes(){
        const style=(key:string,css:string)=>({
          default:null,parseHTML:(el:HTMLElement)=>el.style.getPropertyValue(css)||null,
          renderHTML:(attrs:Record<string,string>)=>attrs[key]?{style:css+": "+attrs[key]}:{}
        });
        return [
          {types:["paragraph","heading"],attributes:{spaceAfter:style("spaceAfter","margin-bottom")}},
          {types:["tableHeader","tableCell"],attributes:{
             cellColor:style("cellColor","background-color"),verticalAlign:style("verticalAlign","vertical-align"),cellAlign:style("cellAlign","text-align")
          }}
        ];
      }
    }),
    TextStyle,
    Color,
    BackgroundColor,
    TextAlign.configure({
      types: ["heading", "paragraph"],
      alignments: [...TEXT_ALIGNMENTS],
    }),
    Indent,
    TaskList,
    TaskItem.configure({ nested: true }),
    EditorImage.configure({
      inline: false,
      allowBase64: false,
    }),
    ImageUploadPlaceholder,
    TableKit.configure({
      table: {
        resizable: true,
        HTMLAttributes: { class: "k-editor-table" },
      },
    }),
    Placeholder.configure({
      placeholder: options.runtime ? () => options.runtime!().placeholder : placeholder,
      showOnlyWhenEditable: false,
    }),
    CharacterCount.extend({
      addProseMirrorPlugins(){
        Object.defineProperty(this.options,"limit",{configurable:true,get:()=>{
          const limit=options.runtime ? options.runtime().maxLength : maxLength;
          return limit && limit>0?limit:null;
        }});
        return this.parent!();
      }
    }),
    CodeHighlight.configure({ highlighter }),
    ...(markdownShortcuts ? [MarkdownUnderline] : []),
    PasteClean.configure({ clean: pasteClean }),
    ...(mention ? createMentionExtension(mention, { renderPopup: renderMentionPopup }) : []),
  ];

  return [
    ...preset,
    ...(collab ? createCollabExtensions(collab) : []),
    ...(extensions ?? []),
  ];
}
