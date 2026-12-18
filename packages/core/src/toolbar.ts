import type { EditorLocale } from "./types";
import type { Editor } from "./types";
import { insertTable } from "./table";

export type ToolbarItemName =
  | "undo"
  | "redo"
  | "bold"
  | "italic"
  | "underline"
  | "strike"
  | "code"
  | "codeBlock"
  | "heading1"
  | "heading2"
  | "heading3"
  | "blockquote"
  | "bulletList"
  | "orderedList"
  | "link"
  | "unlink"
  | "image"
  | "table"
  | "fullscreen"
  | "clearFormat";

export type ToolbarGroupName =
  | "history"
  | "mark"
  | "block"
  | "heading"
  | "list"
  | "link"
  | "insert"
  | "table"
  | "view"
  | "clear";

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
  | "Link"
  | "Unlink"
  | "Image"
  | "Table"
  | "Maximize"
  | "Minimize"
  | "RemoveFormatting";

/** Locale keys that label a toolbar button; panel/footer/placeholder copy is excluded. */
export type ToolbarLabelKey = Exclude<
  keyof EditorLocale,
  | "placeholder"
  | "characters"
  | "toolbar"
  | "linkPanel"
  | "linkUrl"
  | "linkText"
  | "linkUrlPlaceholder"
  | "linkTextPlaceholder"
  | "linkApply"
  | "linkRemove"
  | "linkCancel"
  | "tableBar"
  | "tableAddRow"
  | "tableAddColumn"
  | "tableDeleteRow"
  | "tableDeleteColumn"
  | "tableDelete"
  | "codeBar"
  | "codeLanguage"
>;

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
}

/** View state that lives in the shell rather than in the ProseMirror document. */
export interface ToolbarViewContext {
  fullscreen?: boolean;
}

export interface ToolbarItemDescriptor {
  name: ToolbarItemName;
  group: ToolbarGroupName;
  icon: ToolbarIconName;
  /** Icon shown while the item is active (for example `Minimize` instead of `Maximize`). */
  activeIcon?: ToolbarIconName;
  labelKey: ToolbarLabelKey;
  /** Label shown while the item is active (for example "Exit fullscreen"). */
  activeLabelKey?: ToolbarLabelKey;
  run: (editor: Editor, ctx: ToolbarContext) => void;
  isActive?: (editor: Editor, context?: ToolbarViewContext) => boolean;
  isDisabled?: (editor: Editor) => boolean;
}

export interface ToolbarGroup {
  name: ToolbarGroupName;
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
  "codeBlock",
  "heading1",
  "heading2",
  "heading3",
  "blockquote",
  "bulletList",
  "orderedList",
  "link",
  "unlink",
  "image",
  "table",
  "clearFormat",
  "fullscreen",
];

/**
 * Toolbar layout used when the `toolbar` prop is not set.
 * The image button only appears automatically when an upload adapter is configured,
 * so editors without uploads keep the original layout (and default layout tests).
 */
export function getDefaultToolbar(options: { imageUpload?: boolean } = {}): ToolbarItemName[] {
  if (options.imageUpload) return [...DEFAULT_TOOLBAR];
  return DEFAULT_TOOLBAR.filter((name) => name !== "image");
}

/**
 * Turn a toolbar item list into consecutive groups (a separator is drawn between groups).
 * Passing `false` or an empty array hides the toolbar.
 */
export function resolveToolbar(
  items: ToolbarItemName[] | false | undefined = DEFAULT_TOOLBAR,
): ToolbarGroup[] {
  if (items === false) return [];
  const groups: ToolbarGroup[] = [];
  for (const name of items) {
    const descriptor = toolbarItems[name];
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
    disabled: descriptor.isDisabled ? descriptor.isDisabled(editor) : false,
  };
}
