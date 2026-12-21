import type { Editor, JSONContent } from "@tiptap/core";
import type { EditorSchemaVersion } from "./schema";

export type { Editor, JSONContent };

/** Output format of the editor value. */
export type EditorOutputFormat = "html" | "json" | "markdown";

export type EditorLocaleCode = "zh-CN" | "en-US";

/** All editable text used by the editor shell, so both framework packages share one dictionary. */
export interface EditorLocale {
  undo: string;
  redo: string;
  bold: string;
  italic: string;
  underline: string;
  strike: string;
  code: string;
  codeBlock: string;
  heading1: string;
  heading2: string;
  heading3: string;
  blockquote: string;
  bulletList: string;
  orderedList: string;
  taskList: string;
  indent: string;
  outdent: string;
  alignLeft: string;
  alignCenter: string;
  alignRight: string;
  alignJustify: string;
  horizontalRule: string;
  textColor: string;
  backgroundColor: string;
  defaultColor: string;
  colorDone: string;
  link: string;
  unlink: string;
  linkPanel: string;
  linkUrl: string;
  linkText: string;
  linkUrlPlaceholder: string;
  linkTextPlaceholder: string;
  linkApply: string;
  linkRemove: string;
  linkCancel: string;
  image: string;
  imageBar: string;
  imageWidth: string;
  imageResetWidth: string;
  imageAlt: string;
  imageAltPlaceholder: string;
  imageCaption: string;
  imageCaptionPlaceholder: string;
  imageDelete: string;
  table: string;
  tableBar: string;
  tableAddRowBefore: string;
  tableAddRow: string;
  tableAddColumnBefore: string;
  tableAddColumn: string;
  tableDeleteRow: string;
  tableDeleteColumn: string;
  tableMergeCells: string;
  tableSplitCell: string;
  tableToggleHeader: string;
  tableDelete: string;
  codeBar: string;
  codeLanguage: string;
  copyCode: string;
  codeCopied: string;
  copyFailed: string;
  fullscreen: string;
  exitFullscreen: string;
  clearFormat: string;
  uploading: string;
  uploadFailed: string;
  uploadCancel: string;
  uploadRetry: string;
  uploadRemove: string;
  aiWrite: string;
  aiPanel: string;
  aiPrompt: string;
  aiPromptPlaceholder: string;
  aiPromptDefault: string;
  aiContinuePrompt: string;
  aiGenerate: string;
  aiCancel: string;
  aiLoading: string;
  aiFailed: string;
  placeholder: string;
  characters: string;
  toolbar: string;
  more: string;
}

export type EditorLocaleInput = EditorLocaleCode | Partial<EditorLocale>;

/** Payload passed to `onChange` by every framework shell. */
export interface EditorChangePayload {
  html: string;
  json: JSONContent;
  text: string;
  editor: Editor;
  /** Content schema version of this build (see `EDITOR_SCHEMA_VERSION`). */
  schemaVersion: EditorSchemaVersion;
}

/** Imperative API exposed through the component ref. Identical in Vue and React shells. */
export interface KEditorHandle {
  focus: (position?: "start" | "end" | number | boolean) => void;
  blur: () => void;
  clear: () => void;
  getHTML: () => string;
  getMarkdown: () => string;
  getJSON: () => JSONContent;
  getText: () => string;
  getCharacterCount: () => number;
  setContent: (value: string | JSONContent, format?: EditorOutputFormat) => void;
  isEmpty: () => boolean;
  undo: () => void;
  redo: () => void;
  readonly editor: Editor | undefined;
}
