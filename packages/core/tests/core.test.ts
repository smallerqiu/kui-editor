import { Editor } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import {
  DEFAULT_TOOLBAR,
  applyLink,
  createEditorExtensions,
  getCharacterCount,
  getToolbarItemState,
  resolveLocale,
  resolveToolbar,
  serializeContent,
  toolbarItems,
  type KEditorHandle,
} from "../src";

const editors: Editor[] = [];

const createEditor = (content = "<p>hello</p>", options: { maxLength?: number } = {}) => {
  const editor = new Editor({
    element: document.createElement("div"),
    extensions: createEditorExtensions({
      placeholder: "请输入内容…",
      maxLength: options.maxLength,
    }),
    content,
  });
  editors.push(editor);
  return editor;
};

afterEach(() => {
  editors.splice(0).forEach((editor) => editor.destroy());
});

describe("resolveToolbar", () => {
  it("groups the default toolbar into consecutive groups", () => {
    const groups = resolveToolbar();
    expect(groups.map((group) => group.name)).toEqual([
      "history",
      "mark",
      "heading",
      "list",
      "link",
      "clear",
    ]);
    expect(groups.flatMap((group) => group.items.map((item) => item.name))).toEqual(
      DEFAULT_TOOLBAR,
    );
  });

  it("hides the toolbar when false is passed", () => {
    expect(resolveToolbar(false)).toEqual([]);
  });

  it("keeps caller order and merges adjacent items of the same group", () => {
    const groups = resolveToolbar(["bold", "undo", "italic"]);
    expect(groups.map((group) => group.name)).toEqual(["mark", "history", "mark"]);
    expect(groups[0].items.map((item) => item.name)).toEqual(["bold"]);
  });
});

describe("toolbar commands", () => {
  const ctx = { requestLink: () => {} };

  it("toggles marks through the shared descriptors", () => {
    const editor = createEditor();
    editor.commands.selectAll();
    toolbarItems.bold.run(editor, ctx);
    expect(editor.getHTML()).toBe("<p><strong>hello</strong></p>");
    expect(getToolbarItemState(toolbarItems.bold, editor)).toEqual({
      active: true,
      disabled: false,
    });
    toolbarItems.bold.run(editor, ctx);
    expect(editor.getHTML()).toBe("<p>hello</p>");
    expect(getToolbarItemState(toolbarItems.bold, editor).active).toBe(false);
  });

  it("tracks undo availability and restores content", () => {
    const editor = createEditor();
    expect(getToolbarItemState(toolbarItems.undo, editor).disabled).toBe(true);
    editor.commands.selectAll();
    toolbarItems.bold.run(editor, ctx);
    expect(getToolbarItemState(toolbarItems.undo, editor).disabled).toBe(false);
    toolbarItems.undo.run(editor, ctx);
    expect(editor.getHTML()).toBe("<p>hello</p>");
    expect(getToolbarItemState(toolbarItems.redo, editor).disabled).toBe(false);
    toolbarItems.redo.run(editor, ctx);
    expect(editor.getHTML()).toBe("<p><strong>hello</strong></p>");
  });

  it("clears formatting with clearFormat", () => {
    const editor = createEditor("<h1><strong>hello</strong></h1>");
    editor.commands.selectAll();
    toolbarItems.clearFormat.run(editor, ctx);
    expect(editor.getHTML()).toContain("<p>hello</p>");
    expect(editor.getHTML()).not.toContain("<strong>");
    expect(editor.getHTML()).not.toContain("<h1>");
  });

  it("applies and removes links with the shared applyLink helper", () => {
    const editor = createEditor();
    editor.commands.selectAll();
    applyLink(editor, "https://k-ui.cn");
    expect(editor.getHTML()).toContain('href="https://k-ui.cn"');
    expect(getToolbarItemState(toolbarItems.link, editor).active).toBe(true);
    expect(getToolbarItemState(toolbarItems.unlink, editor).disabled).toBe(false);
    applyLink(editor, "");
    expect(editor.getHTML()).toBe("<p>hello</p>");
    expect(getToolbarItemState(toolbarItems.unlink, editor).disabled).toBe(true);
  });
});

describe("serialization", () => {
  it("serializes html and json from the same document", () => {
    const editor = createEditor("<p>hello</p>");
    expect(serializeContent(editor, "html")).toBe("<p>hello</p>");
    expect(serializeContent(editor, "json")).toMatchObject({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "hello" }] }],
    });
    expect(serializeContent(editor)).toBe("<p>hello</p>");
  });

  it("reports the character count", () => {
    const editor = createEditor("<p>hello</p>");
    expect(getCharacterCount(editor)).toBe(5);
  });

  it("accepts json content in setContent", () => {
    const editor = createEditor("<p>hello</p>");
    editor.commands.setContent(
      { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "world" }] }] },
      { emitUpdate: false },
    );
    expect(editor.getHTML()).toBe("<p>world</p>");
  });
});

describe("locale", () => {
  it("resolves locale codes and partial overrides", () => {
    expect(resolveLocale().undo).toBe("撤销");
    expect(resolveLocale("en-US").bold).toBe("Bold");
    expect(resolveLocale({ bold: "加粗！" }).bold).toBe("加粗！");
    expect(resolveLocale({ bold: "加粗！" }).italic).toBe("斜体");
  });
});

describe("KEditorHandle contract", () => {
  it("is structurally satisfied by the shared helpers", () => {
    const editor = createEditor();
    const handle = {
      focus: () => editor.commands.focus(),
      blur: () => editor.commands.blur(),
      clear: () => editor.commands.clearContent(),
      getHTML: () => serializeContent(editor, "html"),
      getJSON: () => serializeContent(editor, "json"),
      getText: () => editor.getText(),
      getCharacterCount: () => getCharacterCount(editor),
      setContent: (value: string | Record<string, unknown>, _format?: "html" | "json") => {
        editor.commands.setContent(value, { emitUpdate: false });
      },
      isEmpty: () => editor.isEmpty,
      undo: () => editor.commands.undo(),
      redo: () => editor.commands.redo(),
      editor,
    } satisfies KEditorHandle;
    expect(handle.getText()).toBe("hello");
    expect(handle.isEmpty()).toBe(false);
  });
});
