import type { EditorLocale } from "./types";
import type { Editor } from "./types";
import { getColorState, type ColorPanelKind } from "./colors";
import { insertTable } from "./table";

export type ToolbarItemName =
  | "undo"
  | "redo"
  | "bold"
  | "italic"
  | "underline"
  | "strike"
  | "code"
  | "textColor"
  | "backgroundColor"
  | "codeBlock"
  | "heading1"
  | "heading2"
  | "heading3"
  | "blockquote"
  | "bulletList"
  | "orderedList"
  | "taskList"
  | "outdent"
  | "indent"
  | "alignLeft"
  | "alignCenter"
  | "alignRight"
  | "alignJustify"
  | "horizontalRule"
  | "link"
  | "unlink"
  | "image"
  | "table"
  | "ai"
  | "fullscreen"
  | "clearFormat";

export type ToolbarGroupName =
  | "history"
  | "mark"
  | "color"
  | "block"
  | "heading"
  | "list"
  | "align"
  | "link"
  | "insert"
  | "table"
  | "clear"
  | "ai"
  | "view";

export type ToolbarIconName =
  | "Undo"
  | "Redo"
  | "Bold"
  | "Italic"
  | "Underline"
  | "Strikethrough"
  | "Code"
  | "CodeXml"
  | "Heading1"
  | "Heading2"
  | "Heading3"
  | "Quote"
  | "List"
  | "ListOrdered"
  | "ListChecks"
  | "ListIndentDecrease"
  | "ListIndentIncrease"
  | "TextAlignStart"
  | "TextAlignCenter"
  | "TextAlignEnd"
  | "TextAlignJustify"
  | "Minus"
  | "Palette"
  | "Highlighter"
  | "Link"
  | "Unlink"
  | "Image"
  | "Table"
  | "Sparkles"
  | "Maximize"
  | "Minimize"
  | "RemoveFormatting";

/** Locale keys that label a toolbar button; panel/footer/placeholder copy is excluded. */
export type ToolbarLabelKey = Exclude<
  keyof EditorLocale,
  | "placeholder"
  | "characters"
  | "toolbar"
  | "defaultColor"
  | "linkPanel"
  | "linkUrl"
  | "linkText"
  | "linkUrlPlaceholder"
  | "linkTextPlaceholder"
  | "linkApply"
  | "linkRemove"
  | "linkCancel"
  | "imageBar"
  | "imageWidth"
  | "imageResetWidth"
  | "imageAlt"
  | "imageAltPlaceholder"
  | "imageCaption"
  | "imageCaptionPlaceholder"
  | "imageDelete"
  | "tableBar"
  | "tableAddRowBefore"
  | "tableAddRow"
  | "tableAddColumnBefore"
  | "tableAddColumn"
  | "tableDeleteRow"
  | "tableDeleteColumn"
  | "tableMergeCells"
  | "tableSplitCell"
  | "tableToggleHeader"
  | "tableDelete"
  | "codeBar"
  | "codeLanguage"
  | "copyCode"
  | "codeCopied"
  | "copyFailed"
  | "uploading"
  | "uploadFailed"
  | "uploadCancel"
  | "uploadRetry"
  | "uploadRemove"
  | "aiPanel"
  | "aiPrompt"
  | "aiPromptPlaceholder"
  | "aiPromptDefault"
  | "aiContinuePrompt"
  | "aiGenerate"
  | "aiCancel"
  | "aiLoading"
  | "aiFailed"
>;

/**
 * Caller-supplied toolbar item. `toolbar` accepts built-in names and these objects in any
 * order. Adjacent items with the same `group` are rendered in one group.
 */
export interface CustomToolbarItem {
  /** Unique name used for `data-item` and as the key. */
  name: string;
  /** Localized button label, also used as title / aria-label. */
  label: string;
  /** Built-in icon name to reuse when no `svgPath` is given. */
  icon?: ToolbarIconName;
  /** Inline SVG path data rendered in a 24x24 viewBox (passed to kui Button as `icon`). */
  svgPath?: string | readonly string[];
  /** Group key for separators; defaults to `"custom"`. */
  group?: string;
  run: (editor: Editor, context: ToolbarContext) => void;
  isActive?: (editor: Editor, context?: ToolbarViewContext) => boolean;
  isDisabled?: (editor: Editor, context?: ToolbarViewContext) => boolean;
}

export type ToolbarEntry = ToolbarItemName | CustomToolbarItem;

export interface ToolbarContext {
  /**
   * Called by the `link` item.
   * Shells open their built-in link panel anchored to the clicked toolbar button,
   * unless the user supplied a custom `requestLink` prop.
   */
  requestLink: (editor: Editor) => void;
  /**
   * Called by the `image` item.
   * Shells open their hidden file input and upload the picked files through the shared image helper.
   */
  requestImage: () => void;
  /**
   * Called by the `fullscreen` item.
   * Shells toggle their fullscreen flag and sync the root class / body scroll lock via `applyFullscreen`.
   */
  toggleFullscreen: () => void;
  /** Called by `textColor` / `backgroundColor` items; shells open their palette panel. */
  openPalette?: (kind: ColorPanelKind, editor: Editor) => void;
  /** Called by the `ai` item; shells open the AI writing panel. */
  requestAI?: (editor: Editor) => void;
}

/** View state that lives in the shell rather than in the ProseMirror document. */
export interface ToolbarViewContext {
  fullscreen?: boolean;
}

export interface ToolbarItemDescriptor {
  name: string;
  group: string;
  icon?: ToolbarIconName;
  svgPath?: string | readonly string[];
  /** Icon shown while the item is active (for example `Minimize` instead of `Maximize`). */
  activeIcon?: ToolbarIconName;
  labelKey?: ToolbarLabelKey;
  /** Literal label for custom items (built-in items use `labelKey`). */
  label?: string;
  /** Label shown while the item is active (for example "Exit fullscreen"). */
  activeLabelKey?: ToolbarLabelKey;
  /** Marks caller-supplied items so shells can hand them to a custom renderer. */
  custom?: boolean;
  run: (editor: Editor, ctx: ToolbarContext) => void;
  isActive?: (editor: Editor, context?: ToolbarViewContext) => boolean;
  isDisabled?: (editor: Editor, context?: ToolbarViewContext) => boolean;
}

export interface ToolbarGroup {
  name: string;
  items: ToolbarItemDescriptor[];
}

export interface ToolbarItemState {
  active: boolean;
  disabled: boolean;
}

const toggleMark = (editor: Editor, mark: "bold" | "italic" | "underline" | "strike" | "code") => {
  switch (mark) {
    case "bold":
      editor.chain().focus().toggleBold().run();
      break;
    case "italic":
      editor.chain().focus().toggleItalic().run();
      break;
    case "underline":
      editor.chain().focus().toggleUnderline().run();
      break;
    case "strike":
      editor.chain().focus().toggleStrike().run();
      break;
    case "code":
      editor.chain().focus().toggleCode().run();
      break;
  }
};

const markItem = (
  name: Extract<ToolbarItemName, "bold" | "italic" | "underline" | "strike" | "code">,
  icon: ToolbarIconName,
): ToolbarItemDescriptor => ({
  name,
  group: "mark",
  icon,
  labelKey: name,
  run: (editor) => toggleMark(editor, name),
  isActive: (editor) => editor.isActive(name),
});

const headingItem = (level: 1 | 2 | 3): ToolbarItemDescriptor => ({
  name: `heading${level}`,
  group: "heading",
  icon: `Heading${level}`,
  labelKey: `heading${level}`,
  run: (editor) => {
    editor.chain().focus().toggleHeading({ level }).run();
  },
  isActive: (editor) => editor.isActive("heading", { level }),
});

function currentTextAlign(editor: Editor): string | null {
  const attrs = editor.isActive("heading")
    ? editor.getAttributes("heading")
    : editor.getAttributes("paragraph");
  return typeof attrs.textAlign === "string" ? attrs.textAlign : null;
}

const alignItem = (
  name: Extract<ToolbarItemName, "alignLeft" | "alignCenter" | "alignRight" | "alignJustify">,
  alignment: "left" | "center" | "right" | "justify",
  icon: ToolbarIconName,
): ToolbarItemDescriptor => ({
  name,
  group: "align",
  icon,
  labelKey: name,
  run: (editor) => {
    editor.chain().focus().setTextAlign(alignment).run();
  },
  isActive: (editor) => {
    const current = currentTextAlign(editor);
    return alignment === "left" ? current === null || current === "left" : current === alignment;
  },
  isDisabled: (editor) => {
    if (editor.isActive("codeBlock")) return true;
    return !editor.can().chain().focus().setTextAlign(alignment).run();
  },
});

export const toolbarItems: Record<ToolbarItemName, ToolbarItemDescriptor> = {
  undo: {
    name: "undo",
    group: "history",
    icon: "Undo",
    labelKey: "undo",
    run: (editor) => {
      editor.chain().focus().undo().run();
    },
    isDisabled: (editor) => !editor.can().chain().focus().undo().run(),
  },
  redo: {
    name: "redo",
    group: "history",
    icon: "Redo",
    labelKey: "redo",
    run: (editor) => {
      editor.chain().focus().redo().run();
    },
    isDisabled: (editor) => !editor.can().chain().focus().redo().run(),
  },
  bold: markItem("bold", "Bold"),
  italic: markItem("italic", "Italic"),
  underline: markItem("underline", "Underline"),
  strike: markItem("strike", "Strikethrough"),
  code: markItem("code", "Code"),
  textColor: {
    name: "textColor",
    group: "color",
    icon: "Palette",
    labelKey: "textColor",
    run: (editor, ctx) => {
      ctx.openPalette?.("text", editor);
    },
    isActive: (editor) => !!getColorState(editor).text,
  },
  backgroundColor: {
    name: "backgroundColor",
    group: "color",
    icon: "Highlighter",
    labelKey: "backgroundColor",
    run: (editor, ctx) => {
      ctx.openPalette?.("background", editor);
    },
    isActive: (editor) => !!getColorState(editor).background,
  },
  codeBlock: {
    name: "codeBlock",
    group: "block",
    icon: "CodeXml",
    labelKey: "codeBlock",
    run: (editor) => {
      editor.chain().focus().toggleCodeBlock().run();
    },
    isActive: (editor) => editor.isActive("codeBlock"),
  },
  heading1: headingItem(1),
  heading2: headingItem(2),
  heading3: headingItem(3),
  blockquote: {
    name: "blockquote",
    group: "list",
    icon: "Quote",
    labelKey: "blockquote",
    run: (editor) => {
      editor.chain().focus().toggleBlockquote().run();
    },
    isActive: (editor) => editor.isActive("blockquote"),
  },
  bulletList: {
    name: "bulletList",
    group: "list",
    icon: "List",
    labelKey: "bulletList",
    run: (editor) => {
      editor.chain().focus().toggleBulletList().run();
    },
    isActive: (editor) => editor.isActive("bulletList"),
  },
  orderedList: {
    name: "orderedList",
    group: "list",
    icon: "ListOrdered",
    labelKey: "orderedList",
    run: (editor) => {
      editor.chain().focus().toggleOrderedList().run();
    },
    isActive: (editor) => editor.isActive("orderedList"),
  },
  taskList: {
    name: "taskList",
    group: "list",
    icon: "ListChecks",
    labelKey: "taskList",
    run: (editor) => {
      editor.chain().focus().toggleTaskList().run();
    },
    isActive: (editor) => editor.isActive("taskList"),
  },
  outdent: {
    name: "outdent",
    group: "list",
    icon: "ListIndentDecrease",
    labelKey: "outdent",
    run: (editor) => {
      editor.chain().focus().outdent().run();
    },
    isDisabled: (editor) => !editor.can().chain().focus().outdent().run(),
  },
  indent: {
    name: "indent",
    group: "list",
    icon: "ListIndentIncrease",
    labelKey: "indent",
    run: (editor) => {
      editor.chain().focus().indent().run();
    },
    isDisabled: (editor) => !editor.can().chain().focus().indent().run(),
  },
  alignLeft: alignItem("alignLeft", "left", "TextAlignStart"),
  alignCenter: alignItem("alignCenter", "center", "TextAlignCenter"),
  alignRight: alignItem("alignRight", "right", "TextAlignEnd"),
  alignJustify: alignItem("alignJustify", "justify", "TextAlignJustify"),
  horizontalRule: {
    name: "horizontalRule",
    group: "insert",
    icon: "Minus",
    labelKey: "horizontalRule",
    run: (editor) => {
      editor.chain().focus().setHorizontalRule().run();
    },
  },
  link: {
    name: "link",
    group: "link",
    icon: "Link",
    labelKey: "link",
    run: (editor, ctx) => ctx.requestLink(editor),
    isActive: (editor) => editor.isActive("link"),
  },
  unlink: {
    name: "unlink",
    group: "link",
    icon: "Unlink",
    labelKey: "unlink",
    run: (editor) => {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
    },
    isDisabled: (editor) => !editor.isActive("link"),
  },
  image: {
    name: "image",
    group: "insert",
    icon: "Image",
    labelKey: "image",
    run: (_editor, ctx) => {
      ctx.requestImage();
    },
  },
  table: {
    name: "table",
    group: "table",
    icon: "Table",
    labelKey: "table",
    run: (editor) => {
      insertTable(editor);
    },
    isActive: (editor) => editor.isActive("table"),
    isDisabled: (editor) => editor.isActive("table"),
  },
  ai: {
    name: "ai",
    group: "ai",
    icon: "Sparkles",
    labelKey: "aiWrite",
    run: (editor, ctx) => {
      ctx.requestAI?.(editor);
    },
  },
  fullscreen: {
    name: "fullscreen",
    group: "view",
    icon: "Maximize",
    activeIcon: "Minimize",
    labelKey: "fullscreen",
    activeLabelKey: "exitFullscreen",
    run: (_editor, ctx) => {
      ctx.toggleFullscreen();
    },
    isActive: (_editor, context) => !!context?.fullscreen,
  },
  clearFormat: {
    name: "clearFormat",
    group: "clear",
    icon: "RemoveFormatting",
    labelKey: "clearFormat",
    run: (editor) => {
      editor.chain().focus().unsetAllMarks().clearNodes().run();
    },
  },
};

/** Default toolbar layout, shared by both shells. */
export const DEFAULT_TOOLBAR: ToolbarItemName[] = [
  "undo",
  "redo",
  "bold",
  "italic",
  "underline",
  "strike",
  "code",
  "textColor",
  "backgroundColor",
  "heading1",
  "heading2",
  "heading3",
  "blockquote",
  "bulletList",
  "orderedList",
  "taskList",
  "outdent",
  "indent",
  "alignLeft",
  "alignCenter",
  "alignRight",
  "alignJustify",
  "codeBlock",
  "link",
  "unlink",
  "image",
  "horizontalRule",
  "table",
  "clearFormat",
  "fullscreen",
];

/**
 * Toolbar layout used when the `toolbar` prop is not set.
 * The image button only appears automatically when an upload adapter is configured and the
 * AI button only when an AI adapter is configured, so editors without them keep a smaller layout.
 */
export type EditorPreset = "simple" | "standard" | "full";
export function getDefaultToolbar(options: { preset?:EditorPreset; imageUpload?: boolean; ai?: boolean } = {}): ToolbarItemName[] {
  if(options.preset === "simple") return ["undo","redo","bold","italic","underline","bulletList","link","clearFormat"];
  const items = [...DEFAULT_TOOLBAR];
  const withoutImage = options.imageUpload ? items : items.filter((name) => name !== "image");
  if (!options.ai) return withoutImage;
  const fullscreenIndex = withoutImage.indexOf("fullscreen");
  const next = [...withoutImage];
  next.splice(fullscreenIndex === -1 ? next.length : fullscreenIndex, 0, "ai");
  return next;
}

function customDescriptor(item: CustomToolbarItem): ToolbarItemDescriptor {
  return {
    name: item.name,
    group: item.group ?? "custom",
    icon: item.icon,
    svgPath: item.svgPath,
    label: item.label,
    custom: true,
    run: item.run,
    isActive: item.isActive,
    isDisabled: item.isDisabled,
  };
}

function isCustomToolbarItem(entry: ToolbarEntry): entry is CustomToolbarItem {
  return typeof entry !== "string";
}

/**
 * Turn a toolbar item list into consecutive groups (a separator is drawn between groups).
 * Built-in names and custom item objects can be mixed; passing `false` or an empty array
 * hides the toolbar.
 */
export function resolveToolbar(
  items: ToolbarEntry[] | false | undefined = DEFAULT_TOOLBAR,
): ToolbarGroup[] {
  if (items === false) return [];
  const groups: ToolbarGroup[] = [];
  for (const entry of items) {
    const descriptor = isCustomToolbarItem(entry)
      ? customDescriptor(entry)
      : toolbarItems[entry as ToolbarItemName];
    if (!descriptor) continue;
    const last = groups[groups.length - 1];
    if (last && last.name === descriptor.group) {
      last.items.push(descriptor);
    } else {
      groups.push({ name: descriptor.group, items: [descriptor] });
    }
  }
  return groups;
}

export function getToolbarItemState(
  descriptor: ToolbarItemDescriptor,
  editor: Editor,
  context: ToolbarViewContext = {},
): ToolbarItemState {
  return {
    active: descriptor.isActive ? descriptor.isActive(editor, context) : false,
    disabled: descriptor.isDisabled ? descriptor.isDisabled(editor, context) : false,
  };
}
