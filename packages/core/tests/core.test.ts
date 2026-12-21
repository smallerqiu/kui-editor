import { Editor } from "@tiptap/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_CODE_LANGUAGE,
  DEFAULT_IMAGE_ACCEPT,
  DEFAULT_TABLE_COLUMNS,
  DEFAULT_TABLE_ROWS,
  DEFAULT_TOOLBAR,
  FULLSCREEN_CLASS,
  FULLSCREEN_LOCK_CLASS,
  HIGHLIGHT_TOKEN_TYPES,
  applyFullscreen,
  applyLink,
  cleanPastedHTML,
  isInternalClipboardHtml,
  sanitizePastedHref,
  sanitizePastedImageSrc,
  shouldExitFullscreen,
  bindImageUploadEvents,
  codeLanguages,
  createEditorExtensions,
  fromHighlightJs,
  getCharacterCount,
  getCodeBlockInfo,
  getCodeLanguageOptions,
  getDefaultToolbar,
  getImageFilesFromDataTransfer,
  getImageUploadError,
  getLinkDraft,
  getLinkInfo,
  getLinkPanelPosition,
  getTableInfo,
  getToolbarItemState,
  highlightCode,
  matchesImageAccept,
  normalizeHref,
  normalizeLanguage,
  resolveLocale,
  resolveToolbar,
  setCodeBlockLanguage,
  insertTable,
  serializeContent,
  submitLink,
  tableActions,
  tokensFromHighlightHtml,
  toolbarItems,
  uploadImages,
  type EditorHighlighter,
  type HighlightToken,
  type KEditorHandle,
} from "../src";

const editors: Editor[] = [];

interface CreateEditorOptions {
  maxLength?: number;
  highlighter?: EditorHighlighter;
  markdownShortcuts?: boolean;
  pasteClean?: boolean;
}

const createEditor = (content = "<p>hello</p>", options: CreateEditorOptions = {}) => {
  const shortcuts = options.markdownShortcuts !== false;
  const editor = new Editor({
    element: document.createElement("div"),
    extensions: createEditorExtensions({
      placeholder: "请输入内容…",
      maxLength: options.maxLength,
      highlighter: options.highlighter,
      markdownShortcuts: options.markdownShortcuts,
      pasteClean: options.pasteClean,
    }),
    enableInputRules: shortcuts,
    enablePasteRules: shortcuts,
    content,
  });
  editors.push(editor);
  return editor;
};

/** Type text through ProseMirror's handleTextInput chain, so input rules run like real typing. */
const typeText = (editor: Editor, text: string): void => {
  const { view } = editor;
  for (const char of text) {
    const { from, to } = view.state.selection;
    const handled = view.someProp("handleTextInput", (handler) =>
      handler(view, from, to, char, () => view.state.tr.insertText(char, from, to)),
    );
    if (!handled) view.dispatch(view.state.tr.insertText(char, from, to));
  }
};

/** Paste HTML by dispatching a real paste event on the ProseMirror DOM node. */
const pasteHTML = (editor: Editor, html: string, plain = ""): void => {
  const event = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", {
    value: {
      types: plain ? ["text/html", "text/plain"] : ["text/html"],
      getData: (type: string) => (type === "text/html" ? html : type === "text/plain" ? plain : ""),
    },
  });
  editor.view.dom.dispatchEvent(event);
};

const findTextPos = (editor: Editor, text: string): number => {
  let found = -1;
  editor.state.doc.descendants((node, pos) => {
    if (node.isText && node.text === text) found = pos + 1;
  });
  return found;
};

const tokenText = (tokens: HighlightToken[], type: HighlightToken["type"]): string[] =>
  tokens.filter((token) => token.type === type).map((token) => token.text);

const expectTokensCoverCode = (code: string, tokens: HighlightToken[]): void => {
  expect(tokens.map((token) => token.text).join("")).toBe(code);
  expect(
    tokens.every((token) => token.text.length > 0 && HIGHLIGHT_TOKEN_TYPES.includes(token.type)),
  ).toBe(true);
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
      "color",
      "heading",
      "list",
      "align",
      "block",
      "link",
      "insert",
      "table",
      "clear",
      "view",
    ]);
    expect(groups.flatMap((group) => group.items.map((item) => item.name))).toEqual(
      DEFAULT_TOOLBAR,
    );
  });

  it("hides the toolbar when false is passed", () => {
    expect(resolveToolbar(false)).toEqual([]);
  });

  it("only offers the image item in the default layout when upload is configured", () => {
    expect(getDefaultToolbar()).not.toContain("image");
    expect(getDefaultToolbar()).toContain("table");
    expect(getDefaultToolbar({ imageUpload: true })).toContain("image");
    expect(getDefaultToolbar({ imageUpload: true })).toEqual(DEFAULT_TOOLBAR);
  });

  it("keeps caller order and merges adjacent items of the same group", () => {
    const groups = resolveToolbar(["bold", "undo", "italic"]);
    expect(groups.map((group) => group.name)).toEqual(["mark", "history", "mark"]);
    expect(groups[0].items.map((item) => item.name)).toEqual(["bold"]);
  });
});

describe("toolbar commands", () => {
  const ctx = { requestLink: () => {}, requestImage: () => {}, toggleFullscreen: () => {} };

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

  it("routes the image item to requestImage", () => {
    const requestImage = vi.fn();
    const editor = createEditor("<p>hello</p>");
    toolbarItems.image.run(editor, {
      requestLink: () => {},
      requestImage,
      toggleFullscreen: () => {},
    });
    expect(requestImage).toHaveBeenCalledTimes(1);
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
    expect(resolveLocale().image).toBe("图片");
    expect(resolveLocale("en-US").image).toBe("Image");
    expect(resolveLocale().table).toBe("表格");
    expect(resolveLocale().tableDelete).toBe("删除表格");
    expect(resolveLocale("en-US").tableAddRow).toBe("Insert row below");
    expect(resolveLocale().codeBlock).toBe("代码块");
    expect(resolveLocale().codeBar).toBe("代码块设置");
    expect(resolveLocale("en-US").codeLanguage).toBe("Language");
  });
});

describe("KEditorHandle contract", () => {
  it("is structurally satisfied by the shared helpers", () => {
    const editor = createEditor();
    const handle = {
      focus: () => editor.commands.focus(),
      blur: () => editor.commands.blur(),
      clear: () => editor.commands.clearContent(),
      getMarkdown:()=>editor.getMarkdown(),
      getHTML: () => serializeContent(editor, "html"),
      getJSON: () => serializeContent(editor, "json"),
      getText: () => editor.getText(),
      getCharacterCount: () => getCharacterCount(editor),
      setContent: (value: string | Record<string, unknown>, _format?: "html" | "json" | "markdown") => {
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

  it("opens below the whole toolbar when the trigger sits in a wrapped first row", () => {
    const toolbar = fakeRect({ left: 10, top: 20, width: 300, height: 76, bottom: 96 });
    const anchor = {
      ...fakeRect({ left: 50, top: 26, width: 28, height: 28, bottom: 54 }),
      closest: (selector: string) =>
        selector === ".k-editor-toolbar" ? toolbar : null,
    } as unknown as Pick<HTMLElement, "getBoundingClientRect">;
    expect(getLinkPanelPosition(root, anchor, 258)).toEqual({ top: 80, left: 40 });
  });
});

describe("image helpers", () => {
  const makeFile = (name = "a.png", size = 1024, type = "image/png") =>
    new File([new Uint8Array(size)], name, { type });

  it("matches accept rules and enforces maxSize in KB like kui Upload", () => {
    expect(DEFAULT_IMAGE_ACCEPT).toBe("image/*");
    expect(matchesImageAccept(makeFile())).toBe(true);
    expect(matchesImageAccept(makeFile("a.jpg", 1, "image/jpeg"), "image/png, .webp")).toBe(false);
    expect(matchesImageAccept(makeFile("a.WEBP", 1, ""), ".webp")).toBe(true);
    expect(matchesImageAccept(makeFile("a.jpg", 1, "image/jpeg"), "image/png, .jpg")).toBe(true);
    expect(matchesImageAccept(makeFile("a.jpg", 1, "image/jpeg"), "image/*")).toBe(true);
    expect(matchesImageAccept(makeFile("a.txt", 1, "text/plain"), "")).toBe(true);

    expect(getImageUploadError(makeFile("a.txt", 10, "text/plain"))).toBe("accept");
    expect(getImageUploadError(makeFile("a.png", 2048), { maxSize: 1 })).toBe("maxSize");
    expect(getImageUploadError(makeFile("a.png", 1024), { maxSize: 1 })).toBeNull();
    expect(getImageUploadError(makeFile(), { accept: "image/*", maxSize: 10 })).toBeNull();
  });

  it("uploads and inserts an image at the cursor from a string result", async () => {
    const editor = createEditor("<p>hello</p>");
    editor.commands.setTextSelection(6);
    const onError = vi.fn();
    const summary = await uploadImages(editor, [makeFile()], {
      upload: async () => "https://cdn.test/a.png",
      onError,
    });

    expect(summary).toEqual({ inserted: 1, errors: [] });
    expect(onError).not.toHaveBeenCalled();
    expect(editor.getHTML()).toBe('<p>hello</p><img src="https://cdn.test/a.png"><p></p>');
  });

  it("supports object results with alt and title", async () => {
    const editor = createEditor("<p>hello</p>");
    editor.commands.setTextSelection(6);
    const summary = await uploadImages(editor, [makeFile("cat.png")], {
      upload: async () => ({ src: "https://cdn.test/cat.png", alt: "cat", title: "Cat" }),
    });
    expect(summary.inserted).toBe(1);
    expect(editor.getHTML()).toBe(
      '<p>hello</p><img src="https://cdn.test/cat.png" alt="cat" title="Cat"><p></p>',
    );
  });

  it("passes the file and an AbortSignal, and keeps upload order", async () => {
    const editor = createEditor("<p>hello</p>");
    editor.commands.setTextSelection(6);
    const files = [makeFile("a.png"), makeFile("b.png")];
    const upload = vi.fn(async (file: File, _context?: { signal: AbortSignal }) => {
      return `https://cdn.test/${file.name}`;
    });

    const summary = await uploadImages(editor, files, { upload });
    expect(summary).toEqual({ inserted: 2, errors: [] });
    expect(upload).toHaveBeenCalledTimes(2);
    expect(upload.mock.calls[0]?.[0]).toBe(files[0]);
    expect(upload.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
    const html = editor.getHTML();
    expect(html.indexOf("a.png")).toBeGreaterThan(-1);
    expect(html.indexOf("a.png")).toBeLessThan(html.indexOf("b.png"));
  });

  it("only keeps the first file when multiple is false", async () => {
    const editor = createEditor("<p>hello</p>");
    const upload = vi.fn(async (file: File) => `https://cdn.test/${file.name}`);
    const summary = await uploadImages(editor, [makeFile("a.png"), makeFile("b.png")], {
      upload,
      multiple: false,
    });
    expect(summary.inserted).toBe(1);
    expect(upload).toHaveBeenCalledTimes(1);
    expect(editor.getHTML()).toContain("a.png");
    expect(editor.getHTML()).not.toContain("b.png");
  });

  it("reports rejected and failed files while still inserting the valid ones", async () => {
    const editor = createEditor("<p>hello</p>");
    editor.commands.setTextSelection(6);
    const onError = vi.fn();
    const upload = vi.fn(async (file: File) => {
      if (file.name === "boom.png") throw new Error("network");
      if (file.name === "empty.png") return "   ";
      return "https://cdn.test/ok.png";
    });
    const summary = await uploadImages(
      editor,
      [
        makeFile("note.txt", 16, "text/plain"),
        makeFile("big.png", 4096),
        makeFile("boom.png"),
        makeFile("empty.png"),
        makeFile("ok.png"),
      ],
      { upload, onError, accept: "image/*", maxSize: 1 },
    );

    expect(summary.inserted).toBe(1);
    expect(summary.errors.map((item) => `${item.file.name}:${item.reason}`)).toEqual([
      "note.txt:accept",
      "big.png:maxSize",
      "boom.png:failed",
      "empty.png:failed",
    ]);
    expect(onError).toHaveBeenCalledTimes(4);
    expect((summary.errors[2].error as Error).message).toBe("network");
    expect(upload).toHaveBeenCalledTimes(3);
    expect(editor.getHTML()).toContain("https://cdn.test/ok.png");
  });

  it("does not insert anything when every file fails", async () => {
    const editor = createEditor("<p>hello</p>");
    const summary = await uploadImages(editor, [makeFile("boom.png")], {
      upload: async () => {
        throw new Error("offline");
      },
    });
    expect(summary.inserted).toBe(0);
    expect(summary.errors).toHaveLength(1);
    expect(editor.getHTML()).toBe("<p>hello</p>");
  });

  it("filters image files out of a DataTransfer", () => {
    const files = [
      makeFile(),
      makeFile("doc.txt", 4, "text/plain"),
      new File(["x"], "photo.webp", { type: "" }),
      new File(["x"], "noext", { type: "application/octet-stream" }),
    ];
    expect(getImageFilesFromDataTransfer({ files }).map((file) => file.name)).toEqual([
      "a.png",
      "photo.webp",
    ]);
    expect(getImageFilesFromDataTransfer(null)).toEqual([]);
  });

  it("intercepts image paste in capture phase and ignores non-image paste", async () => {
    const editor = createEditor("<p>hello</p>");
    editor.commands.setTextSelection(6);
    const root = document.createElement("div");
    const host = document.createElement("div");
    root.appendChild(host);
    document.body.appendChild(root);

    const upload = vi.fn(async () => "https://cdn.test/pasted.png");
    const unbind = bindImageUploadEvents(
      root,
      () => editor,
      () => ({ upload }),
    );

    let reachedHost = 0;
    host.addEventListener("paste", () => {
      reachedHost += 1;
    });

    const textPaste = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(textPaste, "clipboardData", {
      value: { files: [makeFile("note.txt", 4, "text/plain")] },
    });
    host.dispatchEvent(textPaste);
    expect(textPaste.defaultPrevented).toBe(false);
    expect(reachedHost).toBe(1);

    const imagePaste = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(imagePaste, "clipboardData", {
      value: { files: [makeFile("shot.png")] },
    });
    host.dispatchEvent(imagePaste);
    expect(imagePaste.defaultPrevented).toBe(true);
    expect(reachedHost).toBe(1);
    await vi.waitFor(() => expect(editor.getHTML()).toContain("https://cdn.test/pasted.png"));
    expect(upload).toHaveBeenCalledTimes(1);

    unbind();
    const afterUnbind = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(afterUnbind, "clipboardData", {
      value: { files: [makeFile("late.png")] },
    });
    host.dispatchEvent(afterUnbind);
    expect(afterUnbind.defaultPrevented).toBe(false);
    root.remove();
  });

  it("does not intercept paste at all when upload is not configured", () => {
    const editor = createEditor("<p>hello</p>");
    const root = document.createElement("div");
    const host = document.createElement("div");
    root.appendChild(host);
    const unbind = bindImageUploadEvents(
      root,
      () => editor,
      () => undefined,
    );
    const event = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "clipboardData", { value: { files: [makeFile()] } });
    host.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    unbind();
  });
});

describe("table helpers", () => {
  const ctx = { requestLink: () => {}, requestImage: () => {}, toggleFullscreen: () => {} };

  it("inserts a 3x3 table with a header row through the toolbar item", () => {
    const editor = createEditor("<p>hello</p>");
    editor.commands.setTextSelection(6);
    expect(getTableInfo(editor)).toBeNull();
    expect(getToolbarItemState(toolbarItems.table, editor)).toEqual({
      active: false,
      disabled: false,
    });

    toolbarItems.table.run(editor, ctx);

    const info = getTableInfo(editor);
    expect(info).toEqual({
      rows: DEFAULT_TABLE_ROWS,
      columns: DEFAULT_TABLE_COLUMNS,
      inHeader: true,
    });
    const html = editor.getHTML();
    expect(html).toContain('<table class="k-editor-table"');
    expect(html.match(/<th>/g)).toHaveLength(3);
    expect(html.match(/<td>/g)).toHaveLength(6);
    expect(getToolbarItemState(toolbarItems.table, editor)).toEqual({
      active: true,
      disabled: true,
    });
    expect(editor.getJSON().content?.some((node) => node.type === "table")).toBe(true);
  });

  it("honours custom shape options", () => {
    const editor = createEditor("<p>hello</p>");
    editor.commands.setTextSelection(6);
    expect(insertTable(editor, { rows: 2, cols: 4, withHeaderRow: false })).toBe(true);
    expect(getTableInfo(editor)).toEqual({ rows: 2, columns: 4, inHeader: false });
    const html = editor.getHTML();
    expect(html.match(/<tr>/g)).toHaveLength(2);
    expect(html.match(/<th>/g)).toBeNull();
    expect(html.match(/<td>/g)).toHaveLength(8);

    // Invalid numbers fall back to sane defaults.
    const another = createEditor("<p>hello</p>");
    another.commands.setTextSelection(6);
    insertTable(another, { rows: 0, cols: Number.NaN });
    expect(getTableInfo(another)).toMatchObject({ rows: 1, columns: DEFAULT_TABLE_COLUMNS });
  });

  it("adds and deletes rows and columns through the shared descriptors", () => {
    const editor = createEditor("<p>hello</p>");
    editor.commands.setTextSelection(6);
    insertTable(editor);

    const action = (name: string) => tableActions.find((item) => item.name === name)!;
    action("addRowAfter").run(editor);
    expect(getTableInfo(editor)).toMatchObject({ rows: 4, columns: 3 });
    action("addColumnAfter").run(editor);
    expect(getTableInfo(editor)).toMatchObject({ rows: 4, columns: 4 });

    action("deleteRow").run(editor);
    expect(getTableInfo(editor)).toMatchObject({ rows: 3, columns: 4 });
    action("deleteColumn").run(editor);
    expect(getTableInfo(editor)).toMatchObject({ rows: 3, columns: 3 });

    action("deleteTable").run(editor);
    expect(getTableInfo(editor)).toBeNull();
    expect(editor.getHTML()).toBe("<p>hello</p><p></p>");
    expect(getToolbarItemState(toolbarItems.table, editor).disabled).toBe(false);
  });

  it("disables deleting the last row or column and marks destructive actions", () => {
    const editor = createEditor("<p>hello</p>");
    editor.commands.setTextSelection(6);
    insertTable(editor, { rows: 1, cols: 1, withHeaderRow: false });
    const action = (name: string) => tableActions.find((item) => item.name === name)!;

    expect(action("deleteRow").isDisabled?.(editor)).toBe(true);
    expect(action("deleteColumn").isDisabled?.(editor)).toBe(true);
    expect(action("addRowAfter").isDisabled).toBeUndefined();
    expect(tableActions.filter((item) => item.danger).map((item) => item.name)).toEqual([
      "deleteRow",
      "deleteColumn",
      "deleteTable",
    ]);
  });

  it("locates the table from a selection inside a cell and updates header state", () => {
    const editor = createEditor(
      '<table class="k-editor-table"><tbody><tr><th><p>h</p></th></tr><tr><td><p>c</p></td></tr></tbody></table>',
    );
    const textPos = (text: string) => {
      let found = -1;
      editor.state.doc.descendants((node, pos) => {
        if (node.isText && node.text === text) found = pos + 1;
      });
      return found;
    };
    editor.commands.setTextSelection(textPos("h"));
    expect(getTableInfo(editor)).toEqual({ rows: 2, columns: 1, inHeader: true });
    editor.commands.setTextSelection(textPos("c"));
    const info = getTableInfo(editor);
    expect(info).toMatchObject({ rows: 2, columns: 1 });
    if (!info) throw new Error("expected table info");
    expect(info.inHeader).toBe(false);
  });

  it("supports selecting the whole table node", () => {
    const editor = createEditor("<p>before</p>");
    editor.commands.setTextSelection(7);
    insertTable(editor, { rows: 2, cols: 2 });
    const tableNode = editor.getJSON().content?.find((node) => node.type === "table");
    const tablePos = 7 + 1; // after paragraph node
    editor.commands.setNodeSelection(tablePos);
    expect(getTableInfo(editor)).toEqual({ rows: 2, columns: 2, inHeader: false });
    expect(tableNode).toBeDefined();
  });
});

describe("code highlighting", () => {
  it("normalizes language aliases and builds language options", () => {
    expect(normalizeLanguage(undefined)).toBe(DEFAULT_CODE_LANGUAGE);
    expect(normalizeLanguage("   ")).toBe("text");
    expect(normalizeLanguage("JS")).toBe("javascript");
    expect(normalizeLanguage("language-ts")).toBe("typescript");
    expect(normalizeLanguage("Rust")).toBe("rust");
    expect(codeLanguages[0]).toEqual({ value: "text", label: "Plain text" });
    expect(getCodeLanguageOptions("js").map((option) => option.value)).toEqual(
      codeLanguages.map((option) => option.value),
    );
    const extras = getCodeLanguageOptions("Rust");
    expect(extras.at(-1)).toEqual({ value: "rust", label: "Rust" });
    expect(extras.filter((option) => option.value === "rust")).toHaveLength(1);
  });

  it("tokenizes JavaScript and TypeScript with the built-in highlighter", () => {
    const code =
      'const answer = "42"; const count = 7; // note\nfunction greet(name) {\n  return `${name}!`;\n}';
    const tokens = highlightCode(code, "js");
    expectTokensCoverCode(code, tokens);
    expect(tokenText(tokens, "keyword")).toEqual(["const", "const", "function", "return"]);
    expect(tokenText(tokens, "string")).toEqual(['"42"', "`${name}!`"]);
    expect(tokenText(tokens, "comment")).toEqual(["// note"]);
    expect(tokenText(tokens, "function")).toEqual(["greet"]);
    expect(tokenText(tokens, "number")).toEqual(["7"]);
    expectTokensCoverCode(code, highlightCode(code, "typescript"));
  });

  it("tokenizes JSON objects with keys highlighted as properties", () => {
    const code = '{"name": "kui", "count": 2, "ok": true, "none": null}';
    const tokens = highlightCode(code, "json");
    expectTokensCoverCode(code, tokens);
    expect(tokenText(tokens, "property")).toEqual(['"name"', '"count"', '"ok"', '"none"']);
    expect(tokenText(tokens, "string")).toEqual(['"kui"']);
    expect(tokenText(tokens, "number")).toEqual(["2"]);
    expect(tokenText(tokens, "literal")).toEqual(["true", "null"]);
  });

  it("tokenizes HTML, CSS, Bash and Python snippets", () => {
    const html = '<div class="box">hello &amp; <!-- note --></div>';
    const htmlTokens = highlightCode(html, "html");
    expectTokensCoverCode(html, htmlTokens);
    expect(tokenText(htmlTokens, "tag")).toEqual(["<div", "</div"]);
    expect(tokenText(htmlTokens, "attr")).toEqual(["class"]);
    expect(tokenText(htmlTokens, "string")).toEqual(['"box"']);
    expect(tokenText(htmlTokens, "literal")).toEqual(["&amp;"]);
    expect(tokenText(htmlTokens, "comment")).toEqual(["<!-- note -->"]);

    const css = ".box { color: #fff; padding: 8px 12px; display: flex; }";
    const cssTokens = highlightCode(css, "css");
    expectTokensCoverCode(css, cssTokens);
    expect(tokenText(cssTokens, "attr")).toEqual([".box"]);
    expect(tokenText(cssTokens, "property")).toEqual(["color", "padding", "display"]);
    expect(tokenText(cssTokens, "literal")).toEqual(["#fff"]);
    expect(tokenText(cssTokens, "number")).toEqual(["8px", "12px"]);
    expect(tokenText(cssTokens, "keyword")).toEqual(["flex"]);

    const bash = 'echo $HOME && NAME=world # greet\nif [ -f "a b" ]; then echo ok; fi';
    const bashTokens = highlightCode(bash, "bash");
    expectTokensCoverCode(bash, bashTokens);
    expect(tokenText(bashTokens, "builtin")).toEqual(["echo", "echo"]);
    expect(tokenText(bashTokens, "variable")).toEqual(["$HOME"]);
    expect(tokenText(bashTokens, "operator")).toEqual(["&&", "=", ";", ";"]);
    expect(tokenText(bashTokens, "comment")).toEqual(["# greet"]);
    expect(tokenText(bashTokens, "keyword")).toEqual(["if", "then", "fi"]);
    expect(tokenText(bashTokens, "attr")).toEqual(["-f"]);
    expect(tokenText(bashTokens, "string")).toEqual(['"a b"']);

    const python = 'def greet(name):\n    """doc"""\n    return f"hi {name}"  # note';
    const pythonTokens = highlightCode(python, "python");
    expectTokensCoverCode(python, pythonTokens);
    expect(tokenText(pythonTokens, "keyword")).toEqual(["def", "return"]);
    expect(tokenText(pythonTokens, "function")).toEqual(["greet"]);
    expect(tokenText(pythonTokens, "string")).toEqual(['"""doc"""', 'f"hi {name}"']);
    expect(tokenText(pythonTokens, "comment")).toEqual(["# note"]);
  });

  it("returns plain text for unknown languages and empty input", () => {
    const code = "const a = 1;";
    expect(highlightCode(code, "text")).toEqual([{ text: code, type: "plain" }]);
    expect(highlightCode(code, "unknown-lang")).toEqual([{ text: code, type: "plain" }]);
    expect(highlightCode("", "javascript")).toEqual([]);
  });

  it("uses custom highlighters only when their tokens cover the code", () => {
    const seen: Array<[string, string]> = [];
    const highlighter: EditorHighlighter = (code, language) => {
      seen.push([code, language]);
      return [
        { text: "const", type: "keyword" },
        { text: " a = ", type: "plain" },
        { text: "1", type: "number" },
        { text: ";", type: "punctuation" },
      ];
    };
    const tokens = highlightCode("const a = 1;", "TS", highlighter);
    expect(seen).toEqual([["const a = 1;", "typescript"]]);
    expect(tokenText(tokens, "keyword")).toEqual(["const"]);
    expect(tokenText(tokens, "number")).toEqual(["1"]);

    // Tokens that do not reproduce the source fall back to the built-in tokenizer.
    const broken: EditorHighlighter = () => [{ text: "const", type: "keyword" }];
    const fallback = highlightCode("const a = 1;", "javascript", broken);
    expect(tokenText(fallback, "number")).toEqual(["1"]);
    expectTokensCoverCode("const a = 1;", fallback);

    // A throwing highlighter never breaks editing.
    const boom: EditorHighlighter = () => {
      throw new Error("boom");
    };
    expect(tokenText(highlightCode('const s = "x";', "javascript", boom), "string")).toEqual([
      '"x"',
    ]);

    // Unknown token types degrade to plain; adjacent tokens of one type merge.
    const unknown: EditorHighlighter = () => [
      { text: "a", type: "weird" as never },
      { text: "b", type: "plain" },
    ];
    expect(highlightCode("ab", "javascript", unknown)).toEqual([{ text: "ab", type: "plain" }]);
  });

  it("adapts highlight.js output without depending on highlight.js", () => {
    const code = 'const x = 1 < 2 && "a&b";';
    const value =
      '<span class="hljs-keyword">const</span> x = <span class="hljs-number">1</span> &lt; <span class="hljs-number">2</span> &amp;&amp; <span class="hljs-string">&quot;a&amp;b&quot;</span>;';
    const hljs = {
      highlight: vi.fn(
        (_code: string, _options: { language: string; ignoreIllegals?: boolean }) => ({
          value,
        }),
      ),
    };
    const tokens = highlightCode(code, "js", fromHighlightJs(hljs));
    expectTokensCoverCode(code, tokens);
    expect(tokenText(tokens, "keyword")).toEqual(["const"]);
    expect(tokenText(tokens, "number")).toEqual(["1", "2"]);
    expect(tokenText(tokens, "string")).toEqual(['"a&b"']);
    expect(hljs.highlight).toHaveBeenCalledWith(code, {
      language: "javascript",
      ignoreIllegals: true,
    });

    hljs.highlight.mockClear();
    highlightCode("hi", "text", fromHighlightJs(hljs));
    expect(hljs.highlight).toHaveBeenCalledWith("hi", {
      language: "plaintext",
      ignoreIllegals: true,
    });

    expect(
      tokensFromHighlightHtml(
        '<span class="hljs-title function_">foo</span>(<span class="hljs-params">x</span>)',
      ),
    ).toEqual([
      { text: "foo", type: "function" },
      { text: "(", type: "plain" },
      { text: "x", type: "variable" },
      { text: ")", type: "plain" },
    ]);
  });
});

describe("code block toolbar item and decorations", () => {
  const ctx = { requestLink: () => {}, requestImage: () => {}, toggleFullscreen: () => {} };

  it("toggles a code block from the toolbar and tracks active state", () => {
    const editor = createEditor("<p>hello</p>");
    editor.commands.selectAll();
    expect(getCodeBlockInfo(editor)).toBeNull();
    toolbarItems.codeBlock.run(editor, ctx);
    expect(editor.getHTML()).toContain("<pre><code>hello</code></pre>");
    editor.commands.setTextSelection(findTextPos(editor, "hello"));
    expect(getToolbarItemState(toolbarItems.codeBlock, editor)).toEqual({
      active: true,
      disabled: false,
    });
    expect(getCodeBlockInfo(editor)).toEqual({ language: "text" });
    toolbarItems.codeBlock.run(editor, ctx);
    expect(editor.getHTML()).toContain("<p>hello</p>");
    expect(editor.getHTML()).not.toContain("<pre>");
    expect(getToolbarItemState(toolbarItems.codeBlock, editor).active).toBe(false);
  });

  it("changes and clears the language of the code block at the selection", () => {
    const editor = createEditor("<pre><code>const a = 1;</code></pre>");
    editor.commands.setTextSelection(findTextPos(editor, "const a = 1;"));
    expect(getCodeBlockInfo(editor)).toEqual({ language: "text" });
    expect(setCodeBlockLanguage(editor, "JS")).toBe(true);
    expect(editor.getHTML()).toContain(
      '<pre><code class="language-javascript">const a = 1;</code></pre>',
    );
    expect(getCodeBlockInfo(editor)).toEqual({ language: "javascript" });
    expect(setCodeBlockLanguage(editor, "text")).toBe(true);
    expect(editor.getHTML()).toContain("<pre><code>const a = 1;</code></pre>");
    expect(editor.getHTML()).not.toContain("language-");
    expect(getCodeBlockInfo(editor)).toEqual({ language: "text" });

    const outside = createEditor("<p>hello</p>");
    outside.commands.selectAll();
    expect(getCodeBlockInfo(outside)).toBeNull();
    expect(setCodeBlockLanguage(outside, "python")).toBe(false);
    expect(outside.getHTML()).toBe("<p>hello</p>");
  });

  it("supports a node selection on the code block itself", () => {
    const editor = createEditor("<pre><code>let x = 1;</code></pre>");
    editor.commands.setNodeSelection(0);
    expect(getCodeBlockInfo(editor)).toEqual({ language: "text" });
    expect(setCodeBlockLanguage(editor, "json")).toBe(true);
    expect(editor.getHTML()).toContain('class="language-json"');
  });

  it("paints syntax tokens as decorations without changing HTML output", () => {
    const content = '<pre><code class="language-javascript">const answer = 42;</code></pre>';
    const editor = createEditor(content);
    expect(editor.view.dom.querySelector(".k-editor-token-keyword")?.textContent).toBe("const");
    expect(editor.view.dom.querySelector(".k-editor-token-number")?.textContent).toBe("42");
    expect(editor.getHTML()).toBe(content);

    editor.commands.setTextSelection(findTextPos(editor, "const answer = 42;"));
    expect(setCodeBlockLanguage(editor, "text")).toBe(true);
    expect(editor.view.dom.querySelector(".k-editor-token-keyword")).toBeNull();
    expect(editor.getHTML()).toContain("<pre><code>const answer = 42;</code></pre>");
    expect(editor.getHTML()).not.toContain("language-");
  });

  it("re-tokenizes when the language changes and supports custom highlighters", () => {
    const json = '<pre><code class="language-json">{"a": 1}</code></pre>';
    const editor = createEditor(json);
    expect(editor.view.dom.querySelector(".k-editor-token-property")?.textContent).toBe('"a"');
    editor.commands.setTextSelection(findTextPos(editor, '{"a": 1}'));
    expect(setCodeBlockLanguage(editor, "javascript")).toBe(true);
    expect(editor.view.dom.querySelector(".k-editor-token-property")).toBeNull();
    expect(editor.view.dom.querySelector(".k-editor-token-string")?.textContent).toBe('"a"');
    expect(editor.view.dom.querySelector(".k-editor-token-number")?.textContent).toBe("1");

    const highlighter: EditorHighlighter = (code, language) =>
      language === "javascript"
        ? [{ text: code, type: "keyword" }]
        : [{ text: code, type: "plain" }];
    const custom = createEditor('<pre><code class="language-javascript">hello</code></pre>', {
      highlighter,
    });
    expect(custom.view.dom.querySelector(".k-editor-token-keyword")?.textContent).toBe("hello");
  });
});

describe("fullscreen helper and toolbar item", () => {
  it("toggles the fullscreen class and body scroll lock", () => {
    const root = document.createElement("div");
    applyFullscreen(root, true);
    expect(root.classList.contains(FULLSCREEN_CLASS)).toBe(true);
    expect(document.body.classList.contains(FULLSCREEN_LOCK_CLASS)).toBe(true);
    applyFullscreen(root, false);
    expect(root.classList.contains(FULLSCREEN_CLASS)).toBe(false);
    expect(document.body.classList.contains(FULLSCREEN_LOCK_CLASS)).toBe(false);
    // Unlocking a root that was not fullscreen keeps the body untouched.
    const other = document.createElement("div");
    applyFullscreen(root, true);
    applyFullscreen(other, false);
    expect(root.classList.contains(FULLSCREEN_CLASS)).toBe(true);
    expect(document.body.classList.contains(FULLSCREEN_LOCK_CLASS)).toBe(true);
    applyFullscreen(root, false);
    expect(document.body.classList.contains(FULLSCREEN_LOCK_CLASS)).toBe(false);
  });

  it("reference-counts the body lock across several fullscreen roots", () => {
    const first = document.createElement("div");
    const second = document.createElement("div");
    applyFullscreen(first, true);
    applyFullscreen(second, true);
    expect(document.body.classList.contains(FULLSCREEN_LOCK_CLASS)).toBe(true);
    applyFullscreen(first, false);
    expect(first.classList.contains(FULLSCREEN_CLASS)).toBe(false);
    expect(second.classList.contains(FULLSCREEN_CLASS)).toBe(true);
    expect(document.body.classList.contains(FULLSCREEN_LOCK_CLASS)).toBe(true);
    applyFullscreen(second, false);
    expect(document.body.classList.contains(FULLSCREEN_LOCK_CLASS)).toBe(false);
  });

  it("only treats Escape while active as an exit request", () => {
    expect(shouldExitFullscreen({ key: "Escape" }, true)).toBe(true);
    expect(shouldExitFullscreen({ key: "Escape" }, false)).toBe(false);
    expect(shouldExitFullscreen({ key: "Enter" }, true)).toBe(false);
  });

  it("describes the fullscreen item and routes toggles to the shell", () => {
    const editor = createEditor();
    const toggleFullscreen = vi.fn();
    const item = toolbarItems.fullscreen;
    expect(item.group).toBe("view");
    expect(item.labelKey).toBe("fullscreen");
    expect(item.activeLabelKey).toBe("exitFullscreen");
    expect(item.icon).toBe("Maximize");
    expect(item.activeIcon).toBe("Minimize");
    expect(getToolbarItemState(item, editor)).toEqual({ active: false, disabled: false });
    expect(getToolbarItemState(item, editor, { fullscreen: true }).active).toBe(true);
    item.run(editor, { requestLink: () => {}, requestImage: () => {}, toggleFullscreen });
    expect(toggleFullscreen).toHaveBeenCalledTimes(1);
    expect(DEFAULT_TOOLBAR).toContain("fullscreen");
    expect(resolveLocale().fullscreen).toBe("全屏");
    expect(resolveLocale("en-US").exitFullscreen).toBe("Exit fullscreen");
  });
});

describe("markdown shortcuts", () => {
  const typeFromStart = (text: string, options: CreateEditorOptions = {}) => {
    const editor = createEditor("<p></p>", options);
    editor.commands.setTextSelection(1);
    typeText(editor, text);
    return editor;
  };

  it("converts block prefixes for headings, quotes and lists", () => {
    const h1 = typeFromStart("# ");
    expect(h1.isActive("heading", { level: 1 })).toBe(true);
    const h2 = typeFromStart("## ");
    expect(h2.isActive("heading", { level: 2 })).toBe(true);
    const h3 = typeFromStart("### ");
    expect(h3.isActive("heading", { level: 3 })).toBe(true);
    const quote = typeFromStart("> ");
    expect(quote.isActive("blockquote")).toBe(true);
    const bullet = typeFromStart("- ");
    expect(bullet.isActive("bulletList")).toBe(true);
    const ordered = typeFromStart("1. ");
    expect(ordered.isActive("orderedList")).toBe(true);
  });

  it("converts inline markdown syntax including the ++underline++ shortcut", () => {
    expect(typeFromStart("**bold**").getHTML()).toContain("<strong>bold</strong>");
    expect(typeFromStart("*italic*").getHTML()).toContain("<em>italic</em>");
    expect(typeFromStart("~~strike~~").getHTML()).toContain("<s>strike</s>");
    expect(typeFromStart("`code`").getHTML()).toContain("<code>code</code>");
    expect(typeFromStart("++underline++").getHTML()).toContain("<u>underline</u>");
    const html = typeFromStart("**bold** and ++under++").getHTML();
    expect(html).toContain("<strong>bold</strong>");
    expect(html).toContain("<u>under</u>");
  });

  it("does not convert unfinished inline markers", () => {
    const editor = typeFromStart("a ++ b ++");
    expect(editor.getHTML()).not.toContain("<u>");
    expect(editor.getText()).toBe("a ++ b ++");
  });

  it("creates markdown links and images", () => {
    const link = typeFromStart("[KUI](https://k-ui.cn)");
    expect(link.getHTML()).toContain('href="https://k-ui.cn"');
    expect(link.getText()).toBe("KUI");

    const titled = typeFromStart('[Docs](https://k-ui.cn/docs "Guide")');
    expect(titled.getHTML()).toContain('href="https://k-ui.cn/docs"');
    expect(titled.getHTML()).toContain('title="Guide"');

    const image = typeFromStart("![logo](https://k-ui.cn/logo.png)");
    expect(image.getHTML()).toContain('<img src="https://k-ui.cn/logo.png" alt="logo">');
  });

  it("rejects unsafe markdown links", () => {
    const editor = typeFromStart("[bad](javascript:alert(1))");
    expect(editor.getHTML()).not.toContain("href=");
  });

  it("converts code fences with a language and horizontal rules", () => {
    const code = typeFromStart("```js ");
    expect(code.isActive("codeBlock")).toBe(true);
    expect(getCodeBlockInfo(code)).toEqual({ language: "javascript" });

    const plain = typeFromStart("``` ");
    expect(plain.isActive("codeBlock")).toBe(true);
    expect(getCodeBlockInfo(plain)).toEqual({ language: "text" });

    const hr = typeFromStart("---");
    expect(hr.getHTML()).toContain("<hr>");
  });

  it("disables shortcuts when markdownShortcuts is false", () => {
    const editor = createEditor("<p></p>", { markdownShortcuts: false });
    editor.commands.setTextSelection(1);
    typeText(editor, "# **bold** ++u++ [x](https://k-ui.cn)");
    const html = editor.getHTML();
    expect(html).not.toContain("<h1>");
    expect(html).not.toContain("<strong>");
    expect(html).not.toContain("<u>");
    expect(html).not.toContain("<a ");
    expect(editor.getText()).toContain("# **bold** ++u++");
  });
});

describe("paste cleaning", () => {
  it("drops dangerous tags with their content and keeps clean markup", () => {
    expect(
      cleanPastedHTML(
        "<style>p{color:red}</style><script>alert(1)</script><p>Hello <strong>world</strong></p><iframe src='x'>x</iframe>",
      ),
    ).toBe("<p>Hello <strong>world</strong></p>");
    expect(cleanPastedHTML("<svg><script>x</script></svg><p>ok</p>")).toBe("<p>ok</p>");
    expect(cleanPastedHTML("<form><input value='x'><button>Go</button></form><p>after</p>")).toBe(
      "<p>after</p>",
    );
    expect(cleanPastedHTML("")).toBe("");
    expect(cleanPastedHTML(" <!-- only a comment --> ")).toBe("");
  });

  it("escapes text and rebuilds plain text into a paragraph", () => {
    expect(cleanPastedHTML("<p>a &amp; b &lt; c</p>")).toBe("<p>a &amp; b &lt; c</p>");
    expect(cleanPastedHTML("a < b & c")).toBe("<p>a &lt; b &amp; c</p>");
  });

  it("normalizes semantic tags and inline styles into editor marks", () => {
    expect(
      cleanPastedHTML("<p><b>a</b><i>b</i><u>c</u><s>d</s><del>e</del><code>f</code></p>"),
    ).toBe("<p><strong>a</strong><em>b</em><u>c</u><s>d</s><s>e</s><code>f</code></p>");
    expect(cleanPastedHTML("<p><em>x</em><ins>y</ins><strike>z</strike><kbd>k</kbd></p>")).toBe(
      "<p><em>x</em><u>y</u><s>z</s><code>k</code></p>",
    );
    expect(
      cleanPastedHTML(
        '<p><span style="font-weight: 700">bold</span> <span style="font-style: italic">italic</span> <span style="text-decoration: underline">under</span> <span style="text-decoration: line-through">del</span></p>',
      ),
    ).toBe("<p><strong>bold</strong> <em>italic</em> <u>under</u> <s>del</s></p>");
    // Explicit `normal` wins over the tag, as in Google Docs clipboard wrappers.
    expect(
      cleanPastedHTML(
        '<p><b style="font-weight:400">plain</b> <strong style="font-weight:700">heavy</strong> <i style="font-style: normal">upright</i></p>',
      ),
    ).toBe("<p>plain <strong>heavy</strong> upright</p>");
    // Nested marks are not duplicated.
    expect(cleanPastedHTML("<p><strong><strong>x</strong></strong><em><b>y</b></em></p>")).toBe(
      "<p><strong>x</strong><em><strong>y</strong></em></p>",
    );
  });

  it("keeps small inline wrappers without their styles or classes", () => {
    expect(
      cleanPastedHTML(
        '<p style="color:red" class="p1" id="x"><span style="font-size:20px;color:blue" class="c1">text</span> <mark data-x="1">marked</mark></p>',
      ),
    ).toBe("<p>text marked</p>");
  });

  it("keeps safe links, preserves relative hrefs and unwraps unsafe ones", () => {
    expect(
      cleanPastedHTML(
        '<p><a href="https://k-ui.cn" title="KUI" target="_blank" onclick="evil()" style="color:red">site</a></p>',
      ),
    ).toBe('<p><a href="https://k-ui.cn" title="KUI">site</a></p>');
    expect(cleanPastedHTML('<p><a href="/docs?a=1#top">docs</a></p>')).toBe(
      '<p><a href="/docs?a=1#top">docs</a></p>',
    );
    expect(
      cleanPastedHTML('<p><a href="mailto:hi@k-ui.cn">mail</a> <a href="tel:+86123">tel</a></p>'),
    ).toBe('<p><a href="mailto:hi@k-ui.cn">mail</a> <a href="tel:+86123">tel</a></p>');
    expect(cleanPastedHTML('<p><a href="javascript:alert(1)">bad</a></p>')).toBe("<p>bad</p>");
    expect(cleanPastedHTML('<p><a href="java\tscript:alert(1)">bad</a></p>')).toBe("<p>bad</p>");
    expect(cleanPastedHTML('<p><a href="data:text/html,&lt;script&gt;">bad</a></p>')).toBe(
      "<p>bad</p>",
    );
    expect(cleanPastedHTML('<p><a href="vbscript:msgbox(1)">bad</a></p>')).toBe("<p>bad</p>");
    expect(cleanPastedHTML('<p><a href="file:///etc/passwd">bad</a></p>')).toBe("<p>bad</p>");
    expect(cleanPastedHTML("<p><a>no href</a></p>")).toBe("<p>no href</p>");
  });

  it("sanitizes image sources and hoists block images out of paragraphs", () => {
    expect(
      cleanPastedHTML(
        '<p><img src="https://k-ui.cn/a.png" alt="A" title="T" onerror="evil()" style="width:99px" srcset="x.png 2x"></p>',
      ),
    ).toBe('<img src="https://k-ui.cn/a.png" alt="A" title="T">');
    expect(cleanPastedHTML('<p><img src="/img/a.png" alt="rel"></p>')).toBe(
      '<img src="/img/a.png" alt="rel">',
    );
    expect(cleanPastedHTML('<p><img src="//cdn.k-ui.cn/a.png"></p>')).toBe(
      '<img src="//cdn.k-ui.cn/a.png" alt="">',
    );
    expect(cleanPastedHTML('<p><img src="data:image/png;base64,AAAA" alt="x"></p>')).toBe("");
    expect(cleanPastedHTML('<p><img src="javascript:alert(1)" alt="x"></p>')).toBe("");
    expect(cleanPastedHTML('<p><img src="vbscript:x" alt="x"></p>')).toBe("");
    expect(cleanPastedHTML('<p>before <img src="https://k-ui.cn/a.png" alt="a"> after</p>')).toBe(
      '<p>before </p><img src="https://k-ui.cn/a.png" alt="a"><p> after</p>',
    );
    expect(
      cleanPastedHTML(
        '<span><a href="https://k-ui.cn"><img src="https://k-ui.cn/a.png" alt="a"></a></span>',
      ),
    ).toBe('<img src="https://k-ui.cn/a.png" alt="a">');
  });

  it("flattens block containers and drops empty paragraphs and comments", () => {
    expect(
      cleanPastedHTML(
        "<!--StartFragment--><div>one</div><div><p>two</p></div><section><h2>Title</h2><p>body</p></section>",
      ),
    ).toBe("<p>one</p><p>two</p><h2>Title</h2><p>body</p>");
    expect(cleanPastedHTML("<h1>H1</h1><h3>H3</h3><h4>H4</h4><h6>H6</h6>")).toBe(
      "<h1>H1</h1><h3>H3</h3><p>H4</p><p>H6</p>",
    );
    expect(cleanPastedHTML("<p>&nbsp;</p><p>keep</p><p><br></p><p>a<!--x-->b</p>")).toBe(
      "<p>keep</p><p>ab</p>",
    );
    expect(cleanPastedHTML("<blockquote><p>quote</p></blockquote>")).toBe(
      "<blockquote><p>quote</p></blockquote>",
    );
    expect(cleanPastedHTML("<blockquote>bare text</blockquote>")).toBe(
      "<blockquote><p>bare text</p></blockquote>",
    );
  });

  it("normalizes lists and keeps nested lists and ordered start", () => {
    expect(
      cleanPastedHTML("<ul><li>One</li><li><p>Two</p><ul><li>Nested</li></ul></li><li></li></ul>"),
    ).toBe("<ul><li><p>One</p></li><li><p>Two</p><ul><li><p>Nested</p></li></ul></li></ul>");
    expect(cleanPastedHTML('<ol start="3"><li>Third</li></ol>')).toBe(
      '<ol start="3"><li><p>Third</p></li></ol>',
    );
    expect(cleanPastedHTML('<ol start="1"><li>First</li></ol>')).toBe(
      "<ol><li><p>First</p></li></ol>",
    );
    expect(cleanPastedHTML("<ul><span>text</span></ul>")).toBe("");
  });

  it("cleans code blocks, keeps safe language classes and drops empty ones", () => {
    expect(
      cleanPastedHTML('<pre><code class="language-js">const a = 1 &lt; 2;\n</code></pre>'),
    ).toBe('<pre><code class="language-js">const a = 1 &lt; 2;</code></pre>');
    expect(
      cleanPastedHTML(
        '<pre><code class="language-js hljs"><span class="hljs-keyword">const</span> x = 1;</code></pre>',
      ),
    ).toBe('<pre><code class="language-js">const x = 1;</code></pre>');
    expect(
      cleanPastedHTML('<pre class="lang-python"><code>print(1)\r\nprint(2)\r\n</code></pre>'),
    ).toBe('<pre><code class="language-python">print(1)\nprint(2)</code></pre>');
    expect(cleanPastedHTML("<pre>raw</pre>")).toBe("<pre><code>raw</code></pre>");
    expect(cleanPastedHTML('<pre><code class="language-js&amp;evil">x</code></pre>')).toBe(
      "<pre><code>x</code></pre>",
    );
    expect(cleanPastedHTML("<pre><code></code></pre><pre><code>\n</code></pre>")).toBe("");
  });

  it("cleans tables, keeps valid spans and drops nested tables", () => {
    expect(
      cleanPastedHTML(
        '<table class="t" style="width:100%"><thead><tr><th colspan="2" style="width:10px" onclick="x">H</th></tr></thead><tbody><tr><td>A</td><td><p>B</p></td></tr></tbody></table>',
      ),
    ).toBe(
      '<table><tr><th colspan="2"><p>H</p></th></tr><tr><td><p>A</p></td><td><p>B</p></td></tr></table>',
    );
    expect(
      cleanPastedHTML(
        '<table><tr><td rowspan="2">A</td><td colspan="1">B</td><td colspan="0">C</td></tr></table>',
      ),
    ).toBe(
      '<table><tr><td rowspan="2"><p>A</p></td><td><p>B</p></td><td><p>C</p></td></tr></table>',
    );
    expect(
      cleanPastedHTML(
        "<table><tr><td><table><tr><td>inner</td></tr></table>after</td></tr></table>",
      ),
    ).toBe("<table><tr><td><p>after</p></td></tr></table>");
    expect(cleanPastedHTML("<table><tr></tr></table>")).toBe("");
  });

  it("cleans Google Docs and Word style clipboard HTML", () => {
    expect(
      cleanPastedHTML(
        '<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1"><p dir="ltr" style="line-height:1.38"><span style="font-weight:700">Title</span></p></b>',
      ),
    ).toBe("<p><strong>Title</strong></p>");
    expect(
      cleanPastedHTML(
        '<p class="MsoNormal"><b>Hello</b> <span style="font-family:Consolas">world</span><o:p></o:p></p>',
      ),
    ).toBe("<p><strong>Hello</strong> world</p>");
  });

  it("exposes URL helpers and detects internal ProseMirror clipboard HTML", () => {
    expect(sanitizePastedHref(" https://k-ui.cn ")).toBe("https://k-ui.cn");
    expect(sanitizePastedHref("javascript:alert(1)")).toBe("");
    expect(sanitizePastedHref("/relative")).toBe("/relative");
    expect(sanitizePastedImageSrc("https://k-ui.cn/a.png")).toBe("https://k-ui.cn/a.png");
    expect(sanitizePastedImageSrc("/a.png")).toBe("/a.png");
    expect(sanitizePastedImageSrc("data:image/png;base64,AA")).toBe("");
    expect(sanitizePastedImageSrc("JAVA\tSCRIPT:alert(1)")).toBe("");
    expect(isInternalClipboardHtml('<p data-pm-slice="1 1 []">x</p>')).toBe(true);
    expect(
      isInternalClipboardHtml(
        '<p data-pm-slice="1 1 {&quot;type&quot;:&quot;paragraph&quot;}">x</p>',
      ),
    ).toBe(true);
    expect(isInternalClipboardHtml('<p data-pm-slice="2 3 -1 [&quot;listItem&quot;]">x</p>')).toBe(
      true,
    );
    expect(isInternalClipboardHtml('<p data-pm-slice="bad">x</p>')).toBe(false);
    expect(isInternalClipboardHtml('<p data-x="1">x</p>')).toBe(false);
  });
});

describe("PasteClean extension", () => {
  it("cleans external HTML through transformPastedHTML and passes internal slices through", () => {
    const editor = createEditor("<p></p>");
    const transformed = editor.view.someProp("transformPastedHTML", (handler) =>
      handler('<p onclick="x">Hi <script>alert(1)</script></p>', editor.view),
    );
    expect(transformed).toBe("<p>Hi </p>");
    const internalWithAttrs =
      '<p data-pm-slice="1 1 {&quot;type&quot;:&quot;paragraph&quot;}">x</p>';
    expect(
      editor.view.someProp("transformPastedHTML", (handler) =>
        handler(internalWithAttrs, editor.view),
      ),
    ).toBe(internalWithAttrs);
    const internalSlice = '<p data-pm-slice="1 1 []">hello <strong>world</strong></p>';
    expect(
      editor.view.someProp("transformPastedHTML", (handler) => handler(internalSlice, editor.view)),
    ).toBe(internalSlice);
  });

  it("leaves pasted HTML untouched when pasteClean is false", () => {
    const editor = createEditor("<p></p>", { pasteClean: false });
    const raw = '<p onclick="x">Hi <script>alert(1)</script></p>';
    const transformed = editor.view.someProp("transformPastedHTML", (handler) =>
      handler(raw, editor.view),
    );
    expect(transformed).toBe(raw);
  });

  it("applies the sanitizer when pasting external HTML into the editor", () => {
    const editor = createEditor("<p></p>");
    editor.commands.setTextSelection(1);
    pasteHTML(
      editor,
      '<div><b style="font-weight:normal"><span style="font-weight:700">Hi</span></b> <a href="javascript:alert(1)">bad</a> <a href="https://k-ui.cn">ok</a></div><script>alert(1)</script><img src="data:image/png;base64,AAAA">',
    );
    const html = editor.getHTML();
    expect(html).toContain("<strong>Hi</strong>");
    expect(html).toContain('href="https://k-ui.cn"');
    expect(html).not.toContain("javascript:");
    expect(html).not.toContain("data:image");
    expect(html).not.toContain("script");
    expect(editor.getText()).toContain("bad");
  });

  it("keeps rich pasted content such as tables, code blocks and lists", () => {
    const editor = createEditor("<p></p>");
    editor.commands.setTextSelection(1);
    pasteHTML(
      editor,
      '<h2>Title</h2><ul><li><p>Item</p></li></ul><pre><code class="language-js">const a = 1;</code></pre><table><tr><th>H</th></tr><tr><td>D</td></tr></table>',
    );
    const html = editor.getHTML();
    expect(html).toContain("<h2>Title</h2>");
    expect(html).toContain("<ul>");
    expect(html).toContain('class="language-js"');
    expect(html).toContain("<table");
    expect(html).toContain("<th>");
  });

  it("keeps internal ProseMirror slices intact when pasting back", () => {
    const internal = '<p data-pm-slice="1 1 []">hello <strong>world</strong></p>';
    const target = createEditor("<p></p>");
    target.commands.setTextSelection(1);
    pasteHTML(target, internal);
    // Slice markers survive, so ProseMirror parses it as an inline slice, not as external HTML.
    expect(target.getHTML()).toContain("<strong>world</strong>");
    expect(target.getHTML().match(/<p>/g)).toHaveLength(1);
  });
});
