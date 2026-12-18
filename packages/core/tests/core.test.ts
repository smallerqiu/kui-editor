import { Editor } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import {
  DEFAULT_TOOLBAR,
  applyLink,
  createEditorExtensions,
  getCharacterCount,
  getLinkDraft,
  getLinkInfo,
  getLinkPanelPosition,
  getToolbarItemState,
  normalizeHref,
  resolveLocale,
  resolveToolbar,
  serializeContent,
  submitLink,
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

describe("link helpers", () => {
  it("normalizes hrefs and rejects unsafe protocols", () => {
    expect(normalizeHref("  example.com ")).toBe("https://example.com");
    expect(normalizeHref("www.example.com/a?b=1")).toBe("https://www.example.com/a?b=1");
    expect(normalizeHref("https://k-ui.cn")).toBe("https://k-ui.cn");
    expect(normalizeHref("ftp://files.example.com")).toBe("ftp://files.example.com");
    expect(normalizeHref("mailto:hi@k-ui.cn")).toBe("mailto:hi@k-ui.cn");
    expect(normalizeHref("hi@k-ui.cn")).toBe("mailto:hi@k-ui.cn");
    expect(normalizeHref("/docs")).toBe("/docs");
    expect(normalizeHref("#section")).toBe("#section");
    expect(normalizeHref("?q=1")).toBe("?q=1");
    expect(normalizeHref("//cdn.example.com/x")).toBe("//cdn.example.com/x");
    expect(normalizeHref("example.com:8080/path")).toBe("https://example.com:8080/path");
    expect(normalizeHref("javascript:alert(1)")).toBe("");
    expect(normalizeHref(" Java\nScript:alert(1)")).toBe("");
    expect(normalizeHref("data:text/html,hi")).toBe("");
    expect(normalizeHref("vbscript:msgbox(1)")).toBe("");
    expect(normalizeHref("")).toBe("");
    expect(normalizeHref("   ")).toBe("");
  });

  it("reads link info and draft for a cursor or selection inside a link", () => {
    const editor = createEditor('<p><a href="https://k-ui.cn">kui</a> site</p>');
    editor.commands.setTextSelection(2);
    expect(getLinkInfo(editor)).toMatchObject({
      href: "https://k-ui.cn",
      text: "kui",
      from: 1,
      to: 4,
    });
    expect(getLinkDraft(editor)).toEqual({ href: "https://k-ui.cn", text: "kui" });

    // A selection inside the link still targets the whole link.
    editor.commands.setTextSelection({ from: 2, to: 3 });
    expect(getLinkInfo(editor)).toMatchObject({
      href: "https://k-ui.cn",
      text: "kui",
      from: 1,
      to: 4,
    });

    // A selection crossing the link boundary is not "inside a link".
    editor.commands.setTextSelection({ from: 1, to: 9 });
    expect(getLinkInfo(editor)).toBeNull();
    expect(getLinkDraft(editor)).toEqual({ href: "", text: "kui site" });
  });

  it("returns an empty draft for a collapsed cursor outside links", () => {
    const editor = createEditor("<p>hello</p>");
    editor.commands.setTextSelection(3);
    expect(getLinkInfo(editor)).toBeNull();
    expect(getLinkDraft(editor)).toEqual({ href: "", text: "" });
  });

  it("updates an existing link href and text in place", () => {
    const editor = createEditor('<p>before <a href="https://old.test">old</a> after</p>');
    editor.commands.setTextSelection(9);
    expect(getLinkDraft(editor)).toEqual({ href: "https://old.test", text: "old" });

    // Empty text keeps the existing label and only changes the href.
    expect(submitLink(editor, { href: "new.test", text: "" })).toBe("applied");
    expect(editor.getHTML()).toContain('href="https://new.test"');
    expect(editor.getText()).toBe("before old after");

    // Changing the text replaces the label and keeps a single link.
    editor.commands.setTextSelection(9);
    expect(submitLink(editor, { href: "new.test", text: "new text" })).toBe("applied");
    expect(editor.getText()).toBe("before new text after");
    expect(editor.getHTML().match(/<a /g)).toHaveLength(1);
    expect(editor.getHTML()).toContain('href="https://new.test"');
  });

  it("creates a link over a selection and replaces its text when asked", () => {
    const editor = createEditor("<p>hello world</p>");
    editor.commands.setTextSelection({ from: 1, to: 6 });

    expect(submitLink(editor, { href: "k-ui.cn", text: "" })).toBe("applied");
    expect(editor.getHTML()).toMatch(/<a[^>]*href="https:\/\/k-ui\.cn"[^>]*>hello<\/a>/);
    expect(editor.getText()).toBe("hello world");

    editor.commands.setTextSelection({ from: 1, to: 6 });
    applyLink(editor, "k-ui.cn", "hi");
    expect(editor.getText()).toBe("hi world");
    expect(editor.getHTML()).toMatch(/<a[^>]*href="https:\/\/k-ui\.cn"[^>]*>hi<\/a>/);
    expect(editor.getHTML().match(/<a /g)).toHaveLength(1);
  });

  it("inserts a new link at a collapsed cursor using the typed href as default label", () => {
    const editor = createEditor("<p>hello</p>");
    editor.commands.setTextSelection(6);

    expect(submitLink(editor, { href: "example.com", text: "" })).toBe("applied");
    expect(editor.getText()).toBe("helloexample.com");
    expect(editor.getHTML()).toContain('href="https://example.com"');

    editor.commands.setTextSelection(editor.state.doc.content.size - 1);
    expect(submitLink(editor, { href: "k-ui.cn", text: "KUI" })).toBe("applied");
    expect(editor.getText()).toBe("helloexample.comKUI");
    expect(editor.getHTML().match(/<a /g)).toHaveLength(2);
  });

  it("removes a link through submitLink with an empty href", () => {
    const editor = createEditor('<p><a href="https://k-ui.cn">kui</a> site</p>');
    editor.commands.setTextSelection(2);
    expect(submitLink(editor, { href: "", text: "" })).toBe("removed");
    expect(editor.getHTML()).toBe("<p>kui site</p>");
    expect(submitLink(editor, { href: "   ", text: "" })).toBe("invalid");
  });

  it("rejects unsafe hrefs from the panel without touching the document", () => {
    const editor = createEditor("<p>hello</p>");
    editor.commands.setTextSelection({ from: 1, to: 6 });
    expect(submitLink(editor, { href: "javascript:alert(1)", text: "" })).toBe("invalid");
    expect(editor.getHTML()).toBe("<p>hello</p>");
  });
});

describe("getLinkPanelPosition", () => {
  const fakeRect = (rect: {
    left: number;
    top: number;
    width: number;
    height: number;
    bottom: number;
  }): Pick<HTMLElement, "getBoundingClientRect"> => ({
    getBoundingClientRect: () =>
      ({
        ...rect,
        right: rect.left + rect.width,
        x: rect.left,
        y: rect.top,
        toJSON: () => ({}),
      }) as DOMRect,
  });

  const root = fakeRect({ left: 10, top: 20, width: 400, height: 200, bottom: 220 });

  it("anchors below the toolbar button relative to the editor box", () => {
    const anchor = fakeRect({ left: 50, top: 26, width: 28, height: 28, bottom: 54 });
    expect(getLinkPanelPosition(root, anchor, 288)).toEqual({ top: 38, left: 40 });
  });

  it("clamps to the right edge and the left edge of the editor box", () => {
    const nearRight = fakeRect({ left: 380, top: 26, width: 28, height: 28, bottom: 54 });
    expect(getLinkPanelPosition(root, nearRight, 288)).toEqual({ top: 38, left: 112 });
    const offLeft = fakeRect({ left: 0, top: 26, width: 28, height: 28, bottom: 54 });
    expect(getLinkPanelPosition(root, offLeft, 288)).toEqual({ top: 38, left: 0 });
  });
});
