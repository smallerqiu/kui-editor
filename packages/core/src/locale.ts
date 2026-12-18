import type { EditorLocale, EditorLocaleCode, EditorLocaleInput } from "./types";

export const zhCNLocale: EditorLocale = {
  undo: "撤销",
  redo: "重做",
  bold: "加粗",
  italic: "斜体",
  underline: "下划线",
  strike: "删除线",
  code: "行内代码",
  heading1: "一级标题",
  heading2: "二级标题",
  heading3: "三级标题",
  blockquote: "引用",
  bulletList: "无序列表",
  orderedList: "有序列表",
  link: "链接",
  unlink: "取消链接",
  linkPanel: "编辑链接",
  linkUrl: "链接地址",
  linkText: "链接文字",
  linkUrlPlaceholder: "输入或粘贴链接地址",
  linkTextPlaceholder: "留空则使用链接地址",
  linkApply: "确定",
  linkRemove: "移除链接",
  linkCancel: "取消",
  image: "图片",
  table: "表格",
  tableBar: "表格操作",
  tableAddRow: "下方插入行",
  tableAddColumn: "右侧插入列",
  tableDeleteRow: "删除行",
  tableDeleteColumn: "删除列",
  tableDelete: "删除表格",
  clearFormat: "清除格式",
  placeholder: "请输入内容…",
  characters: "字符",
  toolbar: "格式工具栏",
};

export const enUSLocale: EditorLocale = {
  undo: "Undo",
  redo: "Redo",
  bold: "Bold",
  italic: "Italic",
  underline: "Underline",
  strike: "Strikethrough",
  code: "Inline code",
  heading1: "Heading 1",
  heading2: "Heading 2",
  heading3: "Heading 3",
  blockquote: "Quote",
  bulletList: "Bullet list",
  orderedList: "Ordered list",
  link: "Link",
  unlink: "Remove link",
  linkPanel: "Edit link",
  linkUrl: "Link URL",
  linkText: "Link text",
  linkUrlPlaceholder: "Paste or type a link",
  linkTextPlaceholder: "Defaults to the URL when empty",
  linkApply: "Apply",
  linkRemove: "Remove link",
  linkCancel: "Cancel",
  image: "Image",
  table: "Table",
  tableBar: "Table actions",
  tableAddRow: "Insert row below",
  tableAddColumn: "Insert column right",
  tableDeleteRow: "Delete row",
  tableDeleteColumn: "Delete column",
  tableDelete: "Delete table",
  clearFormat: "Clear formatting",
  placeholder: "Type something…",
  characters: "characters",
  toolbar: "Formatting toolbar",
};

export const locales: Record<EditorLocaleCode, EditorLocale> = {
  "zh-CN": zhCNLocale,
  "en-US": enUSLocale,
};

export const defaultLocaleCode: EditorLocaleCode = "zh-CN";

export function resolveLocale(input?: EditorLocaleInput): EditorLocale {
  if (!input) return locales[defaultLocaleCode];
  if (typeof input === "string") return locales[input] ?? locales[defaultLocaleCode];
  return { ...locales[defaultLocaleCode], ...input };
}
