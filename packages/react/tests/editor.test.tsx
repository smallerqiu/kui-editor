import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { StrictMode, createRef } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KEditor, type KEditorHandle } from "../src";

// kui Upload creates preview object URLs for image files while picking; jsdom's Blob is not
// compatible with the runtime's URL.createObjectURL, so stub it for the upload tests.
Object.defineProperty(URL, "createObjectURL", {
  configurable: true,
  writable: true,
  value: () => "blob:kui-editor-preview",
});
Object.defineProperty(URL, "revokeObjectURL", {
  configurable: true,
  writable: true,
  value: () => {},
});

const cleanups: Array<() => void> = [];

const renderEditor = (props: Record<string, unknown> = {}) => {
  const ref = createRef<KEditorHandle>();
  const utils = render(<KEditor ref={ref} defaultValue="<p>hello</p>" {...props} />);
  cleanups.push(utils.unmount);
  return { ref, ...utils };
};

afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup());
});

describe("KEditor (React)", () => {
  it("renders the grouped toolbar with localized labels", () => {
    const { container } = renderEditor();
    expect(container.querySelector(".k-editor-toolbar")).not.toBeNull();
    expect(container.querySelectorAll(".k-editor-toolbar-group")).toHaveLength(12);
    expect(screen.getByRole("button", { name: "加粗" })).toBeDefined();
    expect(screen.getByRole("button", { name: "表格" })).toBeDefined();
    expect(screen.getByRole("toolbar").getAttribute("aria-label")).toBe("格式工具栏");
  });

  it("hides the toolbar when toolbar is false", () => {
    const { container } = renderEditor({ toolbar: false });
    expect(container.querySelector(".k-editor-toolbar")).toBeNull();
  });

  it("runs toolbar commands and reports onChange with html and json", () => {
    const onChange = vi.fn();
    const { ref } = renderEditor({ onChange });
    expect(ref.current?.getHTML()).toBe("<p>hello</p>");

    act(() => {
      ref.current?.editor?.commands.selectAll();
    });
    fireEvent.click(screen.getByRole("button", { name: "加粗" }));

    expect(ref.current?.getHTML()).toBe("<p><strong>hello</strong></p>");
    const [value, payload] = onChange.mock.calls.at(-1) ?? [];
    expect(value).toBe("<p><strong>hello</strong></p>");
    expect(payload).toMatchObject({ html: "<p><strong>hello</strong></p>", text: "hello" });
    expect(screen.getByRole("button", { name: "加粗" })).toHaveProperty("ariaPressed", "true");
  });

  it("syncs controlled value changes into the document", () => {
    const { ref, rerender } = renderEditor({ value: "<p>hello</p>" });
    expect(ref.current?.getHTML()).toBe("<p>hello</p>");
    rerender(<KEditor ref={ref} value="<p>world</p>" />);
    expect(ref.current?.getHTML()).toBe("<p>world</p>");
  });

  it("supports json format and exposes imperative methods", () => {
    const onChange = vi.fn();
    const { ref } = renderEditor({ format: "json", defaultValue: "<p>json</p>", onChange });
    expect(ref.current?.getJSON()).toMatchObject({ type: "doc" });

    act(() => {
      ref.current?.setContent("<p>next</p>");
    });

    expect(ref.current?.getHTML()).toBe("<p>next</p>");
    const [value] = onChange.mock.calls.at(-1) ?? [];
    expect(value).toMatchObject({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "next" }] }],
    });
  });

  it("shows the character counter with maxLength", () => {
    const { container } = renderEditor({ maxLength: 20, showCount: true });
    const footer = container.querySelector(".k-editor-footer");
    expect(footer?.textContent).toContain("5 / 20");
  });

  it("uses the given locale", () => {
    renderEditor({ locale: "en-US" });
    expect(screen.getByRole("button", { name: "Bold" })).toBeDefined();
  });

  it("disables toolbar buttons when disabled", () => {
    renderEditor({ disabled: true });
    expect(screen.getByRole("button", { name: "加粗" })).toHaveProperty("disabled", true);
  });
});

describe("KEditor link panel (React)", () => {
  const openPanel = () => {
    fireEvent.click(screen.getByRole("button", { name: "链接" }));
  };

  const field = (name: "链接地址" | "链接文字") => screen.getByLabelText(name) as HTMLInputElement;

  it("opens from the toolbar with selected text and applies a normalized link", () => {
    const onChange = vi.fn();
    const { ref } = renderEditor({ defaultValue: "<p>hello</p>", onChange });
    act(() => {
      ref.current?.editor?.commands.setTextSelection({ from: 1, to: 6 });
    });

    openPanel();
    const dialog = screen.getByRole("dialog", { name: "编辑链接" });
    expect(dialog).toBeDefined();
    expect(field("链接地址").value).toBe("");
    expect(field("链接文字").value).toBe("hello");
    expect(document.activeElement).toBe(field("链接地址"));

    fireEvent.change(field("链接地址"), { target: { value: "example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "确定" }));

    expect(ref.current?.getHTML()).toMatch(/<a[^>]*href="https:\/\/example\.com"[^>]*>hello<\/a>/);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(onChange.mock.calls.at(-1)?.[0]).toBe(ref.current?.getHTML());
  });

  it("submits with Enter and cancels with Escape", () => {
    const { ref } = renderEditor({ defaultValue: "<p>hello</p>" });
    act(() => {
      ref.current?.editor?.commands.setTextSelection({ from: 1, to: 6 });
    });

    openPanel();
    fireEvent.change(field("链接地址"), { target: { value: "k-ui.cn" } });
    fireEvent.keyDown(field("链接地址"), { key: "Enter" });
    expect(ref.current?.getHTML()).toContain('href="https://k-ui.cn"');
    expect(screen.queryByRole("dialog")).toBeNull();

    act(() => {
      ref.current?.editor?.commands.setTextSelection(2);
    });
    openPanel();
    expect(field("链接地址").value).toBe("https://k-ui.cn");
    fireEvent.keyDown(field("链接地址"), { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(ref.current?.getHTML()).toContain('href="https://k-ui.cn"');
  });

  it("edits an existing link in place and removes it from the panel", () => {
    const { ref } = renderEditor({
      defaultValue: '<p>before <a href="https://old.test">old</a> after</p>',
    });
    act(() => {
      ref.current?.editor?.commands.setTextSelection(9);
    });

    openPanel();
    expect(field("链接地址").value).toBe("https://old.test");
    expect(field("链接文字").value).toBe("old");

    fireEvent.change(field("链接文字"), { target: { value: "new text" } });
    fireEvent.change(field("链接地址"), { target: { value: "new.test" } });
    fireEvent.click(screen.getByRole("button", { name: "确定" }));
    expect(ref.current?.getText()).toBe("before new text after");
    expect(ref.current?.getHTML()).toContain('href="https://new.test"');
    expect(ref.current?.getHTML().match(/<a /g)).toHaveLength(1);

    act(() => {
      ref.current?.editor?.commands.setTextSelection(9);
    });
    openPanel();
    fireEvent.click(screen.getByRole("button", { name: "移除链接" }));
    expect(ref.current?.getHTML()).toBe("<p>before new text after</p>");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("inserts a new link at a collapsed cursor", () => {
    const { ref } = renderEditor({ defaultValue: "<p>hello</p>" });
    act(() => {
      ref.current?.editor?.commands.setTextSelection(6);
    });

    openPanel();
    expect(field("链接文字").value).toBe("");
    fireEvent.change(field("链接地址"), { target: { value: "k-ui.cn" } });
    fireEvent.change(field("链接文字"), { target: { value: "KUI" } });
    fireEvent.click(screen.getByRole("button", { name: "确定" }));

    expect(ref.current?.getHTML()).toMatch(/<a[^>]*href="https:\/\/k-ui\.cn"[^>]*>KUI<\/a>/);
    expect(ref.current?.getText()).toBe("helloKUI");
  });

  it("keeps the panel open for unsafe hrefs and toggles on the toolbar button", () => {
    const { ref } = renderEditor({ defaultValue: "<p>hello</p>" });
    act(() => {
      ref.current?.editor?.commands.setTextSelection({ from: 1, to: 6 });
    });

    openPanel();
    fireEvent.change(field("链接地址"), { target: { value: "javascript:alert(1)" } });
    fireEvent.click(screen.getByRole("button", { name: "确定" }));
    expect(screen.getByRole("dialog")).toBeDefined();
    expect(ref.current?.getHTML()).toBe("<p>hello</p>");

    openPanel();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("closes when clicking outside the panel", () => {
    const { container } = renderEditor({ defaultValue: "<p>hello</p>" });
    openPanel();
    expect(screen.getByRole("dialog")).toBeDefined();
    fireEvent.mouseDown(container.querySelector(".k-editor-content")!);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("lets requestLink replace the built-in panel", () => {
    const requestLink = vi.fn();
    const { ref } = renderEditor({ defaultValue: "<p>hello</p>", requestLink });
    act(() => {
      ref.current?.editor?.commands.setTextSelection({ from: 1, to: 6 });
    });
    openPanel();
    expect(requestLink).toHaveBeenCalledTimes(1);
    expect(requestLink.mock.calls[0][0]).toBe(ref.current?.editor);
    expect(requestLink.mock.calls[0][1]).toBe("");
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("KEditor React 19 regressions", () => {
  it("mounts a single editor under StrictMode and still edits", () => {
    const ref = createRef<KEditorHandle>();
    const onChange = vi.fn();
    const { container, unmount } = render(
      <StrictMode>
        <KEditor ref={ref} defaultValue="<p>hello</p>" onChange={onChange} />
      </StrictMode>,
    );
    cleanups.push(unmount);
    expect(container.querySelectorAll(".ProseMirror")).toHaveLength(1);
    expect(container.querySelectorAll(".k-editor-toolbar")).toHaveLength(1);

    act(() => {
      ref.current?.editor?.commands.selectAll();
    });
    fireEvent.click(screen.getByRole("button", { name: "加粗" }));
    expect(ref.current?.getHTML()).toBe("<p><strong>hello</strong></p>");
    expect(onChange.mock.calls.at(-1)?.[0]).toBe("<p><strong>hello</strong></p>");
  });

  it("renders to string with immediatelyRender=false for SSR", () => {
    const html = renderToString(<KEditor immediatelyRender={false} defaultValue="<p>ssr</p>" />);
    expect(html).toContain("k-editor");
    expect(html).not.toContain("ProseMirror");
  });
});

describe("KEditor image upload (React)", () => {
  const makeFile = (name = "a.png", type = "image/png", size = 16) =>
    new File([new Uint8Array(size)], name, { type });

  it("does not show the image item when upload is not configured", () => {
    const { container } = renderEditor({ defaultValue: "<p>hello</p>" });
    expect(screen.queryByRole("button", { name: "图片" })).toBeNull();
    expect(container.querySelectorAll(".k-editor-toolbar-group")).toHaveLength(12);
    expect(container.querySelector(".k-editor-file-upload")).toBeNull();
  });

  it("shows the image item and a hidden file input when upload is configured", () => {
    const { container } = renderEditor({
      defaultValue: "<p>hello</p>",
      upload: async () => "https://cdn.test/a.png",
    });
    expect(screen.getByRole("button", { name: "图片" })).toBeDefined();
    expect(container.querySelectorAll(".k-editor-toolbar-group")).toHaveLength(12);
    const input = container.querySelector(".k-editor-file-upload input.k-upload-file") as HTMLInputElement;
    expect(input.accept).toBe("image/*");
    expect(input.multiple).toBe(true);
  });

  it("passes accept and multiple through to the file input", () => {
    const { container } = renderEditor({
      defaultValue: "<p>hello</p>",
      upload: async () => "https://cdn.test/a.png",
      accept: ".png,.webp",
      maxSize: 10,
      multiple: false,
    });
    const input = container.querySelector(".k-editor-file-upload input.k-upload-file") as HTMLInputElement;
    expect(input.accept).toBe(".png,.webp");
    expect(input.multiple).toBe(false);
  });

  it("opens the file picker from the image button and inserts the uploaded image", async () => {
    const upload = vi.fn(async (_file: File, _context?: { signal: AbortSignal }) => {
      return "https://cdn.test/shot.png";
    });
    const { ref, container } = renderEditor({
      defaultValue: "<p>hello</p>",
      upload,
    });
    act(() => {
      ref.current?.editor?.commands.setTextSelection(6);
    });

    const clickSpy = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => {});
    fireEvent.click(screen.getByRole("button", { name: "图片" }));
    expect(clickSpy).toHaveBeenCalledTimes(1);
    clickSpy.mockRestore();

    const input = container.querySelector(".k-editor-file-upload input.k-upload-file") as HTMLInputElement;
    const files = [makeFile("shot.png")];
    Object.defineProperty(input, "files", { configurable: true, value: files });
    fireEvent.change(input);

    await waitFor(() =>
      expect(ref.current?.getHTML()).toContain('src="https://cdn.test/shot.png"'),
    );
    expect(upload).toHaveBeenCalledTimes(1);
    expect(upload.mock.calls[0]?.[0]).toBe(files[0]);
    expect(upload.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
  });

  it("reports rejected files through onUploadError and keeps the document unchanged", async () => {
    const onUploadError = vi.fn();
    const upload = vi.fn(async () => "https://cdn.test/nope.png");
    const { ref, container } = renderEditor({
      defaultValue: "<p>hello</p>",
      upload,
      onUploadError,
    });
    const input = container.querySelector(".k-editor-file-upload input.k-upload-file") as HTMLInputElement;
    Object.defineProperty(input, "files", {
      configurable: true,
      value: [makeFile("note.txt", "text/plain")],
    });
    fireEvent.change(input);

    await waitFor(() => expect(onUploadError).toHaveBeenCalledTimes(1));
    expect(onUploadError.mock.calls[0]?.[0]).toMatchObject({ reason: "accept" });
    expect(upload).not.toHaveBeenCalled();
    expect(ref.current?.getHTML()).toBe("<p>hello</p>");
  });

  it("uploads images pasted or dropped onto the editor", async () => {
    const upload = vi.fn(async (file: File) => `https://cdn.test/${file.name}`);
    const { ref, container } = renderEditor({
      defaultValue: "<p>hello</p>",
      upload,
    });
    act(() => {
      ref.current?.editor?.commands.setTextSelection(6);
    });
    const editable = container.querySelector(".ProseMirror")!;

    const pasteEvent = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(pasteEvent, "clipboardData", {
      value: { files: [makeFile("clip.png")] },
    });
    editable.dispatchEvent(pasteEvent);
    expect(pasteEvent.defaultPrevented).toBe(true);
    await waitFor(() =>
      expect(ref.current?.getHTML()).toContain('src="https://cdn.test/clip.png"'),
    );

    const dropEvent = new Event("drop", { bubbles: true, cancelable: true });
    Object.defineProperty(dropEvent, "dataTransfer", {
      value: { files: [makeFile("drop.png")], types: ["Files"], dropEffect: "none" },
    });
    editable.dispatchEvent(dropEvent);
    expect(dropEvent.defaultPrevented).toBe(true);
    await waitFor(() =>
      expect(ref.current?.getHTML()).toContain('src="https://cdn.test/drop.png"'),
    );
    expect(upload).toHaveBeenCalledTimes(2);
  });

  it("disables an explicitly requested image item when upload is missing", () => {
    renderEditor({ defaultValue: "<p>hello</p>", toolbar: ["bold", "image"] });
    expect(screen.getByRole("button", { name: "图片" })).toHaveProperty("disabled", true);
  });
});

describe("KEditor table (React)", () => {
  const selectText = (ref: React.RefObject<KEditorHandle | null>, text: string) => {
    let found = -1;
    ref.current?.editor?.state.doc.descendants((node, pos) => {
      if (node.isText && node.text === text) found = pos + 1;
    });
    act(() => {
      ref.current?.editor?.commands.setTextSelection(found);
    });
  };

  it("inserts a table from the toolbar and shows the contextual table bar", () => {
    const onChange = vi.fn();
    const { ref } = renderEditor({ defaultValue: "<p>hello</p>", onChange });
    act(() => {
      ref.current?.editor?.commands.setTextSelection(6);
    });
    expect(document.querySelector(".k-editor-table-bar")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "表格" }));

    const html = ref.current?.getHTML() ?? "";
    expect(html).toContain('<table class="k-editor-table"');
    expect(html.match(/<th>/g)).toHaveLength(3);
    expect(html.match(/<td>/g)).toHaveLength(6);
    expect(onChange.mock.calls.at(-1)?.[0]).toBe(html);

    const bar = screen.getByRole("toolbar", { name: "表格操作" });
    expect(Array.from(bar.querySelectorAll("button")).map((button) => button.textContent)).toEqual([
      "上方插入行",
      "下方插入行",
      "左侧插入列",
      "右侧插入列",
      "删除行",
      "删除列",
      "合并单元格",
      "拆分单元格",
      "切换表头行",
      "删除表格",
    ]);
    expect(screen.getByRole("button", { name: "表格" })).toHaveProperty("disabled", true);
  });

  it("runs row, column and table actions from the bar", () => {
    const { ref } = renderEditor({ defaultValue: "<p>hello</p>" });
    act(() => {
      ref.current?.editor?.commands.setTextSelection(6);
    });
    fireEvent.click(screen.getByRole("button", { name: "表格" }));

    fireEvent.click(screen.getByRole("button", { name: "下方插入行" }));
    expect(ref.current?.getHTML().match(/<tr>/g)).toHaveLength(4);

    fireEvent.click(screen.getByRole("button", { name: "右侧插入列" }));
    expect(ref.current?.getHTML().match(/<th>/g)).toHaveLength(4);
    expect(ref.current?.getHTML().match(/<td>/g)).toHaveLength(12);

    // The cursor sits in the header row, so deleting the row removes the header cells.
    fireEvent.click(screen.getByRole("button", { name: "删除行" }));
    expect(ref.current?.getHTML().match(/<tr>/g)).toHaveLength(3);
    expect(ref.current?.getHTML()).not.toContain("<th>");

    fireEvent.click(screen.getByRole("button", { name: "删除列" }));
    expect(ref.current?.getHTML().match(/<td>/g)).toHaveLength(9);

    fireEvent.click(screen.getByRole("button", { name: "删除表格" }));
    expect(ref.current?.getHTML()).not.toContain("<table");
    expect(screen.queryByRole("toolbar", { name: "表格操作" })).toBeNull();
  });

  it("disables deleting the last row or column in a single-cell table", () => {
    const { ref } = renderEditor({
      defaultValue:
        '<table class="k-editor-table"><tbody><tr><td><p>only</p></td></tr></tbody></table>',
    });
    selectText(ref, "only");

    expect(screen.getByRole("toolbar", { name: "表格操作" })).toBeDefined();
    expect(screen.getByRole("button", { name: "删除行" })).toHaveProperty("disabled", true);
    expect(screen.getByRole("button", { name: "删除列" })).toHaveProperty("disabled", true);
    expect(screen.getByRole("button", { name: "下方插入行" })).toHaveProperty("disabled", false);
  });

  it("hides the table bar in read-only mode", () => {
    const { ref } = renderEditor({
      readOnly: true,
      defaultValue:
        '<table class="k-editor-table"><tbody><tr><td><p>only</p></td></tr></tbody></table>',
    });
    selectText(ref, "only");
    expect(screen.queryByRole("toolbar", { name: "表格操作" })).toBeNull();
  });
});

describe("KEditor code block (React)", () => {
  const selectText = (ref: React.RefObject<KEditorHandle | null>, text: string) => {
    let found = -1;
    ref.current?.editor?.state.doc.descendants((node, pos) => {
      if (node.isText && node.text === text) found = pos + 1;
    });
    act(() => {
      ref.current?.editor?.commands.setTextSelection(found);
    });
  };

  it("renders highlighted tokens and lets the language bar change language", () => {
    const content = '<pre><code class="language-javascript">const answer = 42;</code></pre>';
    const onChange = vi.fn();
    const { ref, container } = renderEditor({ defaultValue: content, onChange });
    expect(container.querySelector(".ProseMirror .k-editor-token-keyword")?.textContent).toBe(
      "const",
    );
    expect(container.querySelector(".ProseMirror .k-editor-token-number")?.textContent).toBe("42");
    expect(ref.current?.getHTML()).toBe(content);

    const bar = screen.getByRole("toolbar", { name: "代码块设置" });
    expect(bar.querySelector(".k-editor-code-label")?.textContent).toBe("语言");
    const select = screen.getByRole("combobox", { name: "语言" });
    expect(select.className).toContain("k-select");
    expect(select.querySelector(".k-select-label")?.textContent).toBe("JavaScript");

    fireEvent.click(select);
    const items = Array.from(document.querySelectorAll(".k-select-dropdown .k-select-item"));
    expect(items.map((item) => item.textContent?.trim())).toEqual([
      "Plain text",
      "JavaScript",
      "TypeScript",
      "HTML",
      "CSS",
      "JSON",
      "Bash",
      "Python",
    ]);

    const python = items.find((item) => item.textContent?.trim() === "Python");
    expect(python).toBeDefined();
    fireEvent.click(python!);
    expect(ref.current?.getHTML()).toContain(
      '<pre><code class="language-python">const answer = 42;</code></pre>',
    );
    expect(container.querySelector(".ProseMirror .k-editor-token-keyword")).toBeNull();
    expect(container.querySelector(".ProseMirror .k-editor-token-number")?.textContent).toBe("42");
    expect(select.querySelector(".k-select-label")?.textContent).toBe("Python");
    expect(onChange.mock.calls.at(-1)?.[0]).toContain('class="language-python"');
  });

  it("toggles a code block from the toolbar", () => {
    const { ref } = renderEditor({ defaultValue: "<p>hello</p>" });
    act(() => {
      ref.current?.editor?.commands.selectAll();
    });
    fireEvent.click(screen.getByRole("button", { name: "代码块" }));
    expect(ref.current?.getHTML()).toContain("<pre><code>hello</code></pre>");

    selectText(ref, "hello");
    expect(screen.getByRole("toolbar", { name: "代码块设置" })).toBeDefined();
    const button = screen.getByRole("button", { name: "代码块" });
    expect(button.className).toContain("is-active");
    expect(button.getAttribute("aria-pressed")).toBe("true");
  });

  it("hides the code bar in read-only and disabled states but keeps highlights", () => {
    const content = '<pre><code class="language-javascript">const a = 1;</code></pre>';
    const readOnly = renderEditor({ defaultValue: content, readOnly: true });
    selectText(readOnly.ref, "const a = 1;");
    expect(screen.queryByRole("toolbar", { name: "代码块设置" })).toBeNull();
    expect(
      readOnly.container.querySelector(".ProseMirror .k-editor-token-keyword")?.textContent,
    ).toBe("const");

    const disabled = renderEditor({ defaultValue: content, disabled: true });
    selectText(disabled.ref, "const a = 1;");
    expect(screen.queryByRole("toolbar", { name: "代码块设置" })).toBeNull();
  });

  it("supports custom highlighters and shows unknown languages as options", () => {
    const rust = renderEditor({
      defaultValue: '<pre><code class="language-rust">fn main() {}</code></pre>',
    });
    selectText(rust.ref, "fn main() {}");
    const select = screen.getByRole("combobox", { name: "语言" });
    expect(select.querySelector(".k-select-label")?.textContent).toBe("rust");
    fireEvent.click(select);
    const items = Array.from(document.querySelectorAll(".k-select-dropdown .k-select-item"));
    expect(items.at(-1)?.textContent?.trim()).toBe("rust");

    const custom = renderEditor({
      defaultValue: '<pre><code class="language-javascript">hello</code></pre>',
      highlight: (code: string, language: string) =>
        language === "javascript"
          ? [{ text: code, type: "keyword" }]
          : [{ text: code, type: "plain" }],
    });
    expect(
      custom.container.querySelector(".ProseMirror .k-editor-token-keyword")?.textContent,
    ).toBe("hello");
  });
});

describe("KEditor fullscreen and markdown shortcuts (React)", () => {
  const typeText = (ref: React.RefObject<KEditorHandle | null>, text: string) => {
    const view = ref.current?.editor?.view;
    if (!view) return;
    act(() => {
      for (const char of text) {
        const { from, to } = view.state.selection;
        const handled = view.someProp("handleTextInput", (handler) =>
          handler(view, from, to, char, () => view.state.tr.insertText(char, from, to)),
        );
        if (!handled) view.dispatch(view.state.tr.insertText(char, from, to));
      }
    });
  };

  const pasteHTML = (root: Element, html: string) => {
    const target = root.querySelector(".ProseMirror") ?? root;
    const event = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "clipboardData", {
      value: {
        types: ["text/html"],
        getData: (type: string) => (type === "text/html" ? html : ""),
      },
    });
    act(() => {
      target.dispatchEvent(event);
    });
  };

  it("toggles fullscreen from the toolbar with icon, label and body lock", () => {
    const { container, ref } = renderEditor();
    const root = container.querySelector(".k-editor") as HTMLElement;
    const enter = screen.getByRole("button", { name: "全屏" });
    expect(enter.getAttribute("aria-pressed")).toBe("false");
    expect(root.classList.contains("is-fullscreen")).toBe(false);
    expect(document.body.classList.contains("k-editor-fullscreen-lock")).toBe(false);

    fireEvent.click(enter);

    expect(root.classList.contains("is-fullscreen")).toBe(true);
    expect(document.body.classList.contains("k-editor-fullscreen-lock")).toBe(true);
    const exit = screen.getByRole("button", { name: "退出全屏" });
    expect(exit.className).toContain("is-active");
    expect(exit.getAttribute("aria-pressed")).toBe("true");
    expect(ref.current?.getHTML()).toBe("<p>hello</p>");

    fireEvent.click(exit);

    expect(root.classList.contains("is-fullscreen")).toBe(false);
    expect(document.body.classList.contains("k-editor-fullscreen-lock")).toBe(false);
    expect(screen.getByRole("button", { name: "全屏" })).toBeDefined();
  });

  it("exits fullscreen on Escape and releases the lock on unmount", () => {
    const { container, unmount } = renderEditor();
    const root = container.querySelector(".k-editor") as HTMLElement;
    fireEvent.click(screen.getByRole("button", { name: "全屏" }));
    expect(root.classList.contains("is-fullscreen")).toBe(true);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(root.classList.contains("is-fullscreen")).toBe(false);
    expect(document.body.classList.contains("k-editor-fullscreen-lock")).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "全屏" }));
    expect(document.body.classList.contains("k-editor-fullscreen-lock")).toBe(true);
    unmount();
    expect(document.body.classList.contains("k-editor-fullscreen-lock")).toBe(false);
  });

  it("disables fullscreen with the rest of the toolbar when disabled", () => {
    renderEditor({ disabled: true });
    expect(screen.getByRole("button", { name: "全屏" })).toHaveProperty("disabled", true);
  });

  it("turns typed markdown into formatted content by default", () => {
    const heading = renderEditor({ defaultValue: "<p></p>" });
    act(() => {
      heading.ref.current?.editor?.commands.setTextSelection(1);
    });
    typeText(heading.ref, "### Title ");
    expect(heading.ref.current?.editor?.isActive("heading", { level: 3 })).toBe(true);
    expect(heading.ref.current?.getHTML()).toContain("Title");

    const inline = renderEditor({ defaultValue: "<p></p>" });
    act(() => {
      inline.ref.current?.editor?.commands.setTextSelection(1);
    });
    typeText(inline.ref, "**bold** ++under++ [KUI](https://k-ui.cn)");
    const html = inline.ref.current?.getHTML() ?? "";
    expect(html).toContain("<strong>bold</strong>");
    expect(html).toContain("<u>under</u>");
    expect(html).toContain('href="https://k-ui.cn"');
    expect(html).toContain(">KUI</a>");

    const content = renderEditor({ defaultValue: "<p></p>" });
    act(() => {
      content.ref.current?.editor?.commands.setTextSelection(1);
    });
    typeText(content.ref, "![logo](https://k-ui.cn/logo.png)");
    expect(content.ref.current?.getHTML()).toContain(
      '<img src="https://k-ui.cn/logo.png" alt="logo">',
    );
  });

  it("keeps markdown literal when markdownShortcuts is false", () => {
    const { ref } = renderEditor({ defaultValue: "<p></p>", markdownShortcuts: false });
    act(() => {
      ref.current?.editor?.commands.setTextSelection(1);
    });
    typeText(ref, "# **bold** ++u++ [a](https://k-ui.cn)");
    const html = ref.current?.getHTML() ?? "";
    expect(html).not.toContain("<h1>");
    expect(html).not.toContain("<strong>");
    expect(html).not.toContain("<u>");
    expect(html).not.toContain("<a ");
    expect(ref.current?.getText()).toContain("# **bold** ++u++");
  });

  it("sanitizes external HTML pastes before parsing", () => {
    const { container, ref } = renderEditor({ defaultValue: "<p></p>" });
    act(() => {
      ref.current?.editor?.commands.setTextSelection(1);
    });
    pasteHTML(
      container,
      '<div><b style="font-weight:normal"><span style="font-weight:700">Hi</span></b> <a href="javascript:alert(1)">bad</a> <a href="https://k-ui.cn">ok</a></div><script>alert(1)</script><img src="data:image/png;base64,AAAA">',
    );
    const html = ref.current?.getHTML() ?? "";
    expect(html).toContain("<strong>Hi</strong>");
    expect(html).toContain('href="https://k-ui.cn"');
    expect(html).not.toContain("javascript:");
    expect(html).not.toContain("data:image");
    expect(html).not.toContain("script");
    expect(ref.current?.getText()).toContain("bad");
  });

  it("bypasses paste cleaning when pasteClean is false", () => {
    const { ref } = renderEditor({ defaultValue: "<p></p>", pasteClean: false });
    const raw = '<p onclick="x">Hi</p>';
    const transformed = ref.current?.editor?.view.someProp("transformPastedHTML", (handler) =>
      handler(raw, ref.current!.editor!.view),
    );
    expect(transformed).toBe(raw);
  });
});
