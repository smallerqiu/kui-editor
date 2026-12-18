import type { Editor, JSONContent } from "@tiptap/core";

export type { Editor, JSONContent };

/** Output format of the editor value. */
export type EditorOutputFormat = "html" | "json";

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
  table: string;
  tableBar: string;
  tableAddRow: string;
  tableAddColumn: string;
  tableDeleteRow: string;
  tableDeleteColumn: string;
  tableDelete: string;
  codeBar: string;
  codeLanguage: string;
  fullscreen: string;
  exitFullscreen: string;
  clearFormat: string;
  placeholder: string;
  characters: string;
  toolbar: string;
}

export type EditorLocaleInput = EditorLocaleCode | Partial<EditorLocale>;

/** Payload passed to `onChange` by every framework shell. */
export interface EditorChangePayload {
  html: string;
  json: JSONContent;
  text: string;
  editor: Editor;
}

/** Imperative API exposed through the component ref. Identical in Vue and React shells. */
export interface KEditorHandle {
  focus: (position?: "start" | "end" | number | boolean) => void;
  blur: () => void;
  clear: () => void;
  getHTML: () => string;
  getJSON: () => JSONContent;
  getText: () => string;
  getCharacterCount: () => number;
  setContent: (value: string | JSONContent, format?: EditorOutputFormat) => void;
  isEmpty: () => boolean;
  undo: () => void;
  redo: () => void;
  readonly editor: Editor | undefined;
}
