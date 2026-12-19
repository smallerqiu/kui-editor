import { mount } from "@vue/test-utils";
import { nextTick } from "vue";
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

const wrappers: ReturnType<typeof mount>[] = [];

const mountEditor = (props: Record<string, unknown> = {}) => {
  const wrapper = mount(KEditor, {
    attachTo: document.body,
    props: {
      modelValue: "<p>hello</p>",
      "onUpdate:modelValue": (value: string | object) => wrapper.setProps({ modelValue: value }),
      ...props,
    },
  });
  wrappers.push(wrapper);
  return wrapper;
};

afterEach(() => {
  wrappers.splice(0).forEach((wrapper) => wrapper.unmount());
});

describe("KEditor (Vue)", () => {
  it("renders the grouped toolbar with localized labels", async () => {
    const wrapper = mountEditor();
    await nextTick();
    await nextTick();
    expect(wrapper.find(".k-editor-toolbar").exists()).toBe(true);
    expect(wrapper.findAll(".k-editor-toolbar-group")).toHaveLength(12);
    expect(wrapper.find('button[aria-label="表格"]').exists()).toBe(true);
    expect(wrapper.find('button[aria-label="加粗"]').exists()).toBe(true);
    expect(wrapper.find('[role="toolbar"]').attributes("aria-label")).toBe("格式工具栏");
  });

  it("hides the toolbar when toolbar is false", async () => {
    const wrapper = mountEditor({ toolbar: false });
    await nextTick();
    await nextTick();
    expect(wrapper.find(".k-editor-toolbar").exists()).toBe(false);
  });

  it("runs toolbar commands and emits update:modelValue and change", async () => {
    const wrapper = mountEditor();
    await nextTick();
    await nextTick();
    const handle = wrapper.vm as unknown as KEditorHandle;
    expect(handle.getHTML()).toBe("<p>hello</p>");

    handle.editor!.commands.selectAll();
    await nextTick();
    await wrapper.find('button[aria-label="加粗"]').trigger("click");
    await nextTick();

    expect(handle.getHTML()).toBe("<p><strong>hello</strong></p>");
    const emitted = wrapper.emitted("update:modelValue");
    expect(emitted?.at(-1)?.[0]).toBe("<p><strong>hello</strong></p>");
    const change = wrapper.emitted("change");
    const payload = change?.at(-1)?.[1] as { html: string; text: string };
    expect(payload.html).toBe("<p><strong>hello</strong></p>");
    expect(payload.text).toBe("hello");
  });

  it("syncs external modelValue changes into the document", async () => {
    const wrapper = mountEditor();
    await nextTick();
    await nextTick();
    await wrapper.setProps({ modelValue: "<p>world</p>" });
    await nextTick();
    expect((wrapper.vm as unknown as KEditorHandle).getHTML()).toBe("<p>world</p>");
  });

  it("supports json format and exposes setContent/getJSON", async () => {
    const wrapper = mountEditor({
      format: "json",
      modelValue: undefined,
      defaultValue: "<p>json</p>",
    });
    await nextTick();
    await nextTick();
    const handle = wrapper.vm as unknown as KEditorHandle;
    expect(handle.getJSON()).toMatchObject({ type: "doc" });
    handle.setContent("<p>next</p>");
    await nextTick();
    expect(handle.getHTML()).toBe("<p>next</p>");
    const emitted = wrapper.emitted("update:modelValue");
    expect(emitted?.at(-1)?.[0]).toMatchObject({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "next" }] }],
    });
  });

  it("shows the character counter with maxLength", async () => {
    const wrapper = mountEditor({ maxLength: 20, showCount: true });
    await nextTick();
    await nextTick();
    const footer = wrapper.find(".k-editor-footer");
    expect(footer.exists()).toBe(true);
    expect(footer.text()).toContain("5 / 20");
  });

  it("uses the given locale", async () => {
    const wrapper = mountEditor({ locale: "en-US" });
    await nextTick();
    await nextTick();
    expect(wrapper.find('button[aria-label="Bold"]').exists()).toBe(true);
  });
});

describe("KEditor link panel (Vue)", () => {
  const ready = async (wrapper: ReturnType<typeof mountEditor>) => {
    await nextTick();
    await nextTick();
    return wrapper.vm as unknown as KEditorHandle;
  };

  const openPanel = async (wrapper: ReturnType<typeof mountEditor>) => {
    await wrapper.find('button[aria-label="链接"]').trigger("click");
    await nextTick();
  };

  const inputValue = (wrapper: ReturnType<typeof mountEditor>, field: "href" | "text") =>
    (wrapper.find(`input[data-field="${field}"]`).element as HTMLInputElement).value;

  it("opens from the toolbar with selected text and applies a normalized link", async () => {
    const wrapper = mountEditor({ modelValue: undefined, defaultValue: "<p>hello</p>" });
    const handle = await ready(wrapper);
    handle.editor!.commands.setTextSelection({ from: 1, to: 6 });
    await nextTick();

    await openPanel(wrapper);
    const dialog = wrapper.find('[role="dialog"]');
    expect(dialog.exists()).toBe(true);
    expect(dialog.attributes("aria-label")).toBe("编辑链接");
    expect(inputValue(wrapper, "href")).toBe("");
    expect(inputValue(wrapper, "text")).toBe("hello");
    expect(document.activeElement).toBe(wrapper.find('input[data-field="href"]').element);

    await wrapper.find('input[data-field="href"]').setValue("example.com");
    await wrapper.find('button[data-action="apply"]').trigger("click");
    await nextTick();

    expect(handle.getHTML()).toMatch(/<a[^>]*href="https:\/\/example\.com"[^>]*>hello<\/a>/);
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
    const emitted = wrapper.emitted("update:modelValue");
    expect(emitted?.at(-1)?.[0]).toBe(handle.getHTML());
  });

  it("submits with Enter and cancels with Escape", async () => {
    const wrapper = mountEditor({ modelValue: undefined, defaultValue: "<p>hello</p>" });
    const handle = await ready(wrapper);
    handle.editor!.commands.setTextSelection({ from: 1, to: 6 });
    await nextTick();

    await openPanel(wrapper);
    await wrapper.find('input[data-field="href"]').setValue("k-ui.cn");
    await wrapper.find('input[data-field="href"]').trigger("keydown", { key: "Enter" });
    await nextTick();
    expect(handle.getHTML()).toContain('href="https://k-ui.cn"');
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false);

    // Reopen on the link, then cancel: the document stays untouched.
    handle.editor!.commands.setTextSelection(2);
    await nextTick();
    await openPanel(wrapper);
    expect(inputValue(wrapper, "href")).toBe("https://k-ui.cn");
    await wrapper.find('input[data-field="href"]').trigger("keydown", { key: "Escape" });
    await nextTick();
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
    expect(handle.getHTML()).toContain('href="https://k-ui.cn"');
  });

  it("edits an existing link in place and removes it from the panel", async () => {
    const wrapper = mountEditor({
      modelValue: undefined,
      defaultValue: '<p>before <a href="https://old.test">old</a> after</p>',
    });
    const handle = await ready(wrapper);
    handle.editor!.commands.setTextSelection(9);
    await nextTick();

    await openPanel(wrapper);
    expect(inputValue(wrapper, "href")).toBe("https://old.test");
    expect(inputValue(wrapper, "text")).toBe("old");

    await wrapper.find('input[data-field="text"]').setValue("new text");
    await wrapper.find('input[data-field="href"]').setValue("new.test");
    await wrapper.find('button[data-action="apply"]').trigger("click");
    await nextTick();
    expect(handle.getText()).toBe("before new text after");
    expect(handle.getHTML()).toContain('href="https://new.test"');
    expect(handle.getHTML().match(/<a /g)).toHaveLength(1);

    handle.editor!.commands.setTextSelection(9);
    await nextTick();
    await openPanel(wrapper);
    await wrapper.find('button[data-action="remove"]').trigger("click");
    await nextTick();
    expect(handle.getHTML()).toBe("<p>before new text after</p>");
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
  });

  it("inserts a new link at a collapsed cursor", async () => {
    const wrapper = mountEditor({ modelValue: undefined, defaultValue: "<p>hello</p>" });
    const handle = await ready(wrapper);
    handle.editor!.commands.setTextSelection(6);
    await nextTick();

    await openPanel(wrapper);
    expect(inputValue(wrapper, "text")).toBe("");
    await wrapper.find('input[data-field="href"]').setValue("k-ui.cn");
    await wrapper.find('input[data-field="text"]').setValue("KUI");
    await wrapper.find('button[data-action="apply"]').trigger("click");
    await nextTick();

    expect(handle.getHTML()).toMatch(/<a[^>]*href="https:\/\/k-ui\.cn"[^>]*>KUI<\/a>/);
    expect(handle.getText()).toBe("helloKUI");
  });

  it("keeps the panel open for unsafe hrefs and toggles on the toolbar button", async () => {
    const wrapper = mountEditor({ modelValue: undefined, defaultValue: "<p>hello</p>" });
    const handle = await ready(wrapper);
    handle.editor!.commands.setTextSelection({ from: 1, to: 6 });
    await nextTick();

    await openPanel(wrapper);
    await wrapper.find('input[data-field="href"]').setValue("javascript:alert(1)");
    await wrapper.find('button[data-action="apply"]').trigger("click");
    await nextTick();
    expect(wrapper.find('[role="dialog"]').exists()).toBe(true);
    expect(handle.getHTML()).toBe("<p>hello</p>");

    await openPanel(wrapper);
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
  });

  it("closes when clicking outside the panel", async () => {
    const wrapper = mountEditor({ modelValue: undefined, defaultValue: "<p>hello</p>" });
    await ready(wrapper);
    await openPanel(wrapper);
    expect(wrapper.find('[role="dialog"]').exists()).toBe(true);
    document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    await nextTick();
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
  });

  it("lets requestLink replace the built-in panel", async () => {
    const requestLink = vi.fn();
    const wrapper = mountEditor({
      modelValue: undefined,
      defaultValue: "<p>hello</p>",
      requestLink,
    });
    const handle = await ready(wrapper);
    handle.editor!.commands.setTextSelection({ from: 1, to: 6 });
    await nextTick();

    await openPanel(wrapper);
    expect(requestLink).toHaveBeenCalledTimes(1);
    expect(requestLink.mock.calls[0][0]).toBe(handle.editor);
    expect(requestLink.mock.calls[0][1]).toBe("");
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
  });
});

describe("KEditor image upload (Vue)", () => {
  const makeFile = (name = "a.png", type = "image/png", size = 16) =>
    new File([new Uint8Array(size)], name, { type });

  const flush = async () => {
    await nextTick();
    await nextTick();
  };

  it("shows the image item only when upload is configured", async () => {
    const plain = mountEditor({ modelValue: undefined, defaultValue: "<p>hello</p>" });
    await flush();
    expect(plain.find('button[aria-label="图片"]').exists()).toBe(false);
    expect(plain.findAll(".k-editor-toolbar-group")).toHaveLength(12);
    expect(plain.find(".k-editor-file-upload").exists()).toBe(false);

    const withUpload = mountEditor({
      modelValue: undefined,
      defaultValue: "<p>hello</p>",
      upload: async () => "https://cdn.test/a.png",
    });
    await flush();
    expect(withUpload.find('button[aria-label="图片"]').exists()).toBe(true);
    expect(withUpload.findAll(".k-editor-toolbar-group")).toHaveLength(12);
    const input = withUpload.find(".k-editor-file-upload input.k-upload-file");
    expect(input.exists()).toBe(true);
    expect(input.attributes("accept")).toBe("image/*");
    expect(input.attributes("multiple")).toBeDefined();
  });

  it("passes accept and multiple through to the file input", async () => {
    const wrapper = mountEditor({
      modelValue: undefined,
      defaultValue: "<p>hello</p>",
      upload: async () => "https://cdn.test/a.png",
      accept: ".png,.webp",
      maxSize: 10,
      multiple: false,
    });
    await flush();
    const input = wrapper.find(".k-editor-file-upload input.k-upload-file");
    expect(input.attributes("accept")).toBe(".png,.webp");
    expect(input.attributes("multiple")).toBeUndefined();
  });

  it("opens the file picker from the image button and inserts the uploaded image", async () => {
    const upload = vi.fn(async (_file: File, _context?: { signal: AbortSignal }) => {
      return "https://cdn.test/shot.png";
    });
    const wrapper = mountEditor({
      modelValue: undefined,
      defaultValue: "<p>hello</p>",
      upload,
    });
    await flush();
    const handle = wrapper.vm as unknown as KEditorHandle;
    handle.editor!.commands.setTextSelection(6);
    await nextTick();

    const clickSpy = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => {});
    await wrapper.find('button[aria-label="图片"]').trigger("click");
    expect(clickSpy).toHaveBeenCalledTimes(1);
    clickSpy.mockRestore();

    const input = wrapper.find(".k-editor-file-upload input.k-upload-file");
    const files = [makeFile("shot.png")];
    Object.defineProperty(input.element, "files", { configurable: true, value: files });
    await input.trigger("change");

    await vi.waitFor(() => expect(handle.getHTML()).toContain('src="https://cdn.test/shot.png"'));
    expect(upload).toHaveBeenCalledTimes(1);
    expect(upload.mock.calls[0]?.[0]).toBe(files[0]);
    expect(upload.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
  });

  it("emits uploadError for rejected files and keeps the document unchanged", async () => {
    const upload = vi.fn(async () => "https://cdn.test/nope.png");
    const wrapper = mountEditor({
      modelValue: undefined,
      defaultValue: "<p>hello</p>",
      upload,
    });
    await flush();
    const input = wrapper.find(".k-editor-file-upload input.k-upload-file");
    Object.defineProperty(input.element, "files", {
      configurable: true,
      value: [makeFile("note.txt", "text/plain")],
    });
    await input.trigger("change");

    await vi.waitFor(() => expect(wrapper.emitted("uploadError")).toHaveLength(1));
    const error = wrapper.emitted("uploadError")?.[0]?.[0] as { reason: string; file: File };
    expect(error.reason).toBe("accept");
    expect(error.file.name).toBe("note.txt");
    expect(upload).not.toHaveBeenCalled();
    expect((wrapper.vm as unknown as KEditorHandle).getHTML()).toBe("<p>hello</p>");
  });

  it("uploads images pasted into the editor", async () => {
    const upload = vi.fn(async () => "https://cdn.test/pasted.png");
    const wrapper = mountEditor({
      modelValue: undefined,
      defaultValue: "<p>hello</p>",
      upload,
    });
    await flush();
    const handle = wrapper.vm as unknown as KEditorHandle;
    handle.editor!.commands.setTextSelection(6);
    await nextTick();

    const editable = wrapper.find(".ProseMirror").element;
    const event = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "clipboardData", { value: { files: [makeFile("clip.png")] } });
    editable.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    await vi.waitFor(() => expect(handle.getHTML()).toContain('src="https://cdn.test/pasted.png"'));
    expect(upload).toHaveBeenCalledTimes(1);
  });

  it("disables an explicitly requested image item when upload is missing", async () => {
    const wrapper = mountEditor({
      modelValue: undefined,
      defaultValue: "<p>hello</p>",
      toolbar: ["bold", "image"],
    });
    await flush();
    expect(wrapper.find('button[aria-label="图片"]').attributes("disabled")).toBeDefined();
  });
});

describe("KEditor table (Vue)", () => {
  const ready = async (wrapper: ReturnType<typeof mountEditor>) => {
    await nextTick();
    await nextTick();
    return wrapper.vm as unknown as KEditorHandle;
  };

  const selectText = async (handle: KEditorHandle, text: string) => {
    let found = -1;
    handle.editor!.state.doc.descendants((node, pos) => {
      if (node.isText && node.text === text) found = pos + 1;
    });
    handle.editor!.commands.setTextSelection(found);
    await nextTick();
  };

  it("inserts a table from the toolbar and shows the contextual table bar", async () => {
    const wrapper = mountEditor({ modelValue: undefined, defaultValue: "<p>hello</p>" });
    const handle = await ready(wrapper);
    handle.editor!.commands.setTextSelection(6);
    await nextTick();

    expect(wrapper.find(".k-editor-table-bar").exists()).toBe(false);
    const tableButton = wrapper.find('button[aria-label="表格"]');
    expect(tableButton.exists()).toBe(true);
    await tableButton.trigger("click");
    await nextTick();

    const html = handle.getHTML();
    expect(html).toContain('<table class="k-editor-table"');
    expect(html.match(/<th>/g)).toHaveLength(3);
    expect(html.match(/<td>/g)).toHaveLength(6);

    const bar = wrapper.find(".k-editor-table-bar");
    expect(bar.exists()).toBe(true);
    expect(bar.attributes("role")).toBe("toolbar");
    expect(bar.attributes("aria-label")).toBe("表格操作");
    expect(bar.findAll("button").map((button) => button.text())).toEqual([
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
    expect(wrapper.find('button[aria-label="表格"]').attributes("disabled")).toBeDefined();
    const emitted = wrapper.emitted("update:modelValue");
    expect(emitted?.at(-1)?.[0]).toBe(html);
  });

  it("runs row, column and table actions from the bar", async () => {
    const wrapper = mountEditor({ modelValue: undefined, defaultValue: "<p>hello</p>" });
    const handle = await ready(wrapper);
    handle.editor!.commands.setTextSelection(6);
    await nextTick();
    await wrapper.find('button[aria-label="表格"]').trigger("click");
    await nextTick();

    await wrapper.find('[data-table-action="addRowAfter"]').trigger("click");
    await nextTick();
    expect(handle.getHTML().match(/<tr>/g)).toHaveLength(4);

    await wrapper.find('[data-table-action="addColumnAfter"]').trigger("click");
    await nextTick();
    expect(handle.getHTML().match(/<th>/g)).toHaveLength(4);
    expect(handle.getHTML().match(/<td>/g)).toHaveLength(12);

    // The cursor sits in the header row, so deleting the row removes the header cells.
    await wrapper.find('[data-table-action="deleteRow"]').trigger("click");
    await nextTick();
    expect(handle.getHTML().match(/<tr>/g)).toHaveLength(3);
    expect(handle.getHTML()).not.toContain("<th>");

    await wrapper.find('[data-table-action="deleteColumn"]').trigger("click");
    await nextTick();
    expect(handle.getHTML().match(/<td>/g)).toHaveLength(9);

    await wrapper.find('[data-table-action="deleteTable"]').trigger("click");
    await nextTick();
    expect(handle.getHTML()).not.toContain("<table");
    expect(wrapper.find(".k-editor-table-bar").exists()).toBe(false);
  });

  it("disables deleting the last row or column in a single-cell table", async () => {
    const wrapper = mountEditor({
      modelValue: undefined,
      defaultValue:
        '<table class="k-editor-table"><tbody><tr><td><p>only</p></td></tr></tbody></table>',
    });
    const handle = await ready(wrapper);
    await selectText(handle, "only");

    expect(wrapper.find(".k-editor-table-bar").exists()).toBe(true);
    expect(wrapper.find('[data-table-action="deleteRow"]').attributes("disabled")).toBeDefined();
    expect(wrapper.find('[data-table-action="deleteColumn"]').attributes("disabled")).toBeDefined();
    expect(
      wrapper.find('[data-table-action="addRowAfter"]').attributes("disabled"),
    ).toBeUndefined();
  });

  it("hides the table bar in read-only mode", async () => {
    const wrapper = mountEditor({
      modelValue:
        '<table class="k-editor-table"><tbody><tr><td><p>only</p></td></tr></tbody></table>',
      readOnly: true,
    });
    const handle = await ready(wrapper);
    await selectText(handle, "only");
    expect(wrapper.find(".k-editor-table-bar").exists()).toBe(false);
  });
});

describe("KEditor code block (Vue)", () => {
  const ready = async (wrapper: ReturnType<typeof mountEditor>) => {
    await nextTick();
    await nextTick();
    return wrapper.vm as unknown as KEditorHandle;
  };

  const selectText = async (handle: KEditorHandle, text: string) => {
    let found = -1;
    handle.editor!.state.doc.descendants((node, pos) => {
      if (node.isText && node.text === text) found = pos + 1;
    });
    handle.editor!.commands.setTextSelection(found);
    await nextTick();
  };

  it("renders highlighted tokens and lets the language bar change language", async () => {
    const content = '<pre><code class="language-javascript">const answer = 42;</code></pre>';
    const wrapper = mountEditor({ modelValue: undefined, defaultValue: content });
    const handle = await ready(wrapper);
    expect(wrapper.find(".ProseMirror .k-editor-token-keyword").text()).toBe("const");
    expect(wrapper.find(".ProseMirror .k-editor-token-number").text()).toBe("42");
    expect(handle.getHTML()).toBe(content);

    const bar = wrapper.find(".k-editor-code-bar");
    expect(bar.exists()).toBe(true);
    expect(bar.attributes("role")).toBe("toolbar");
    expect(bar.attributes("aria-label")).toBe("代码块设置");
    expect(bar.find(".k-editor-code-label").text()).toBe("语言");

    const select = wrapper.find(".k-editor-code-language");
    expect(select.exists()).toBe(true);
    expect(select.classes()).toContain("k-select");
    expect(select.attributes("aria-label")).toBe("语言");
    expect(select.find(".k-select-label").text()).toBe("JavaScript");

    await select.trigger("click");
    await nextTick();
    await nextTick();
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
    (python as HTMLElement).click();
    await nextTick();
    await nextTick();
    expect(handle.getHTML()).toContain(
      '<pre><code class="language-python">const answer = 42;</code></pre>',
    );
    expect(wrapper.find(".ProseMirror .k-editor-token-keyword").exists()).toBe(false);
    expect(wrapper.find(".ProseMirror .k-editor-token-number").text()).toBe("42");
    expect(wrapper.find(".k-editor-code-language .k-select-label").text()).toBe("Python");
    expect(wrapper.emitted("update:modelValue")?.at(-1)?.[0]).toContain('class="language-python"');
  });

  it("toggles a code block from the toolbar", async () => {
    const wrapper = mountEditor({ modelValue: undefined, defaultValue: "<p>hello</p>" });
    const handle = await ready(wrapper);
    handle.editor!.commands.selectAll();
    await nextTick();

    const button = wrapper.find('button[aria-label="代码块"]');
    expect(button.exists()).toBe(true);
    await button.trigger("click");
    await nextTick();

    expect(handle.getHTML()).toContain("<pre><code>hello</code></pre>");
    await selectText(handle, "hello");
    expect(wrapper.find(".k-editor-code-bar").exists()).toBe(true);
    expect(wrapper.find('button[aria-label="代码块"]').classes()).toContain("is-active");
    expect(wrapper.find('button[aria-label="代码块"]').attributes("aria-pressed")).toBe("true");
  });

  it("hides the code bar in read-only and disabled states but keeps highlights", async () => {
    const content = '<pre><code class="language-javascript">const a = 1;</code></pre>';
    const readOnly = mountEditor({ modelValue: undefined, defaultValue: content, readOnly: true });
    await ready(readOnly);
    await selectText(readOnly.vm as unknown as KEditorHandle, "const a = 1;");
    expect(readOnly.find(".k-editor-code-bar").exists()).toBe(false);
    expect(readOnly.find(".ProseMirror .k-editor-token-keyword").text()).toBe("const");

    const disabled = mountEditor({ modelValue: undefined, defaultValue: content, disabled: true });
    await ready(disabled);
    await selectText(disabled.vm as unknown as KEditorHandle, "const a = 1;");
    expect(disabled.find(".k-editor-code-bar").exists()).toBe(false);
  });

  it("supports custom highlighters and shows unknown languages as options", async () => {
    const rust = mountEditor({
      modelValue: undefined,
      defaultValue: '<pre><code class="language-rust">fn main() {}</code></pre>',
    });
    const rustHandle = await ready(rust);
    await selectText(rustHandle, "fn main() {}");
    const select = rust.find(".k-editor-code-language");
    expect(select.find(".k-select-label").text()).toBe("rust");
    await select.trigger("click");
    await nextTick();
    await nextTick();
    const items = Array.from(document.querySelectorAll(".k-select-dropdown .k-select-item"));
    expect(items.at(-1)?.textContent?.trim()).toBe("rust");

    const custom = mountEditor({
      modelValue: undefined,
      defaultValue: '<pre><code class="language-javascript">hello</code></pre>',
      highlight: (code: string, language: string) =>
        language === "javascript"
          ? [{ text: code, type: "keyword" }]
          : [{ text: code, type: "plain" }],
    });
    await ready(custom);
    expect(custom.find(".ProseMirror .k-editor-token-keyword").text()).toBe("hello");
  });
});

describe("KEditor fullscreen and markdown shortcuts (Vue)", () => {
  const ready = async (wrapper: ReturnType<typeof mountEditor>) => {
    await nextTick();
    await nextTick();
    return wrapper.vm as unknown as KEditorHandle;
  };

  const typeText = (handle: KEditorHandle, text: string) => {
    const view = handle.editor!.view;
    for (const char of text) {
      const { from, to } = view.state.selection;
      const handled = view.someProp("handleTextInput", (handler) =>
        handler(view, from, to, char, () => view.state.tr.insertText(char, from, to)),
      );
      if (!handled) view.dispatch(view.state.tr.insertText(char, from, to));
    }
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
    target.dispatchEvent(event);
  };

  it("toggles fullscreen from the toolbar with icon, label and body lock", async () => {
    const wrapper = mountEditor();
    await ready(wrapper);
    const enter = wrapper.find('button[aria-label="全屏"]');
    expect(enter.exists()).toBe(true);
    expect(enter.attributes("aria-pressed")).toBe("false");
    expect(wrapper.classes()).not.toContain("is-fullscreen");
    expect(document.body.classList.contains("k-editor-fullscreen-lock")).toBe(false);

    await enter.trigger("click");
    await nextTick();

    expect(wrapper.classes()).toContain("is-fullscreen");
    expect(document.body.classList.contains("k-editor-fullscreen-lock")).toBe(true);
    expect(wrapper.find('button[data-item="fullscreen"]').exists()).toBe(true);
    const exit = wrapper.find('button[aria-label="退出全屏"]');
    expect(exit.exists()).toBe(true);
    expect(exit.classes()).toContain("is-active");
    expect(exit.attributes("aria-pressed")).toBe("true");

    await exit.trigger("click");
    await nextTick();

    expect(wrapper.classes()).not.toContain("is-fullscreen");
    expect(document.body.classList.contains("k-editor-fullscreen-lock")).toBe(false);
    expect(wrapper.find('button[aria-label="全屏"]').exists()).toBe(true);
  });

  it("exits fullscreen on Escape and releases the lock on unmount", async () => {
    const wrapper = mountEditor();
    await ready(wrapper);
    await wrapper.find('button[aria-label="全屏"]').trigger("click");
    await nextTick();
    expect(wrapper.classes()).toContain("is-fullscreen");

    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await nextTick();
    expect(wrapper.classes()).not.toContain("is-fullscreen");
    expect(document.body.classList.contains("k-editor-fullscreen-lock")).toBe(false);

    await wrapper.find('button[aria-label="全屏"]').trigger("click");
    await nextTick();
    expect(document.body.classList.contains("k-editor-fullscreen-lock")).toBe(true);
    wrapper.unmount();
    expect(document.body.classList.contains("k-editor-fullscreen-lock")).toBe(false);
  });

  it("disables fullscreen with the rest of the toolbar when disabled", async () => {
    const wrapper = mountEditor({ disabled: true });
    await ready(wrapper);
    const button = wrapper.find('button[aria-label="全屏"]');
    expect(button.attributes("disabled")).toBeDefined();
  });

  it("turns typed markdown into formatted content by default", async () => {
    const heading = mountEditor({ modelValue: undefined, defaultValue: "<p></p>" });
    const headingHandle = await ready(heading);
    headingHandle.editor!.commands.setTextSelection(1);
    typeText(headingHandle, "## Title ");
    expect(headingHandle.editor!.isActive("heading", { level: 2 })).toBe(true);
    expect(headingHandle.getHTML()).toContain("Title");

    const inline = mountEditor({ modelValue: undefined, defaultValue: "<p></p>" });
    const inlineHandle = await ready(inline);
    inlineHandle.editor!.commands.setTextSelection(1);
    typeText(inlineHandle, "**bold** ++under++ [KUI](https://k-ui.cn)");
    const html = inlineHandle.getHTML();
    expect(html).toContain("<strong>bold</strong>");
    expect(html).toContain("<u>under</u>");
    expect(html).toContain('href="https://k-ui.cn"');
    expect(html).toContain(">KUI</a>");
  });

  it("keeps markdown literal when markdownShortcuts is false", async () => {
    const wrapper = mountEditor({
      modelValue: undefined,
      defaultValue: "<p></p>",
      markdownShortcuts: false,
    });
    const handle = await ready(wrapper);
    handle.editor!.commands.setTextSelection(1);
    typeText(handle, "# **bold** ++u++ [a](https://k-ui.cn)");
    const html = handle.getHTML();
    expect(html).not.toContain("<h1>");
    expect(html).not.toContain("<strong>");
    expect(html).not.toContain("<u>");
    expect(html).not.toContain("<a ");
    expect(handle.getText()).toContain("# **bold** ++u++");
  });

  it("sanitizes external HTML pastes before parsing", async () => {
    const wrapper = mountEditor({ modelValue: undefined, defaultValue: "<p></p>" });
    const handle = await ready(wrapper);
    handle.editor!.commands.setTextSelection(1);
    pasteHTML(
      wrapper.element,
      '<div><b style="font-weight:normal"><span style="font-weight:700">Hi</span></b> <a href="javascript:alert(1)">bad</a> <a href="https://k-ui.cn">ok</a></div><script>alert(1)</script><img src="data:image/png;base64,AAAA">',
    );
    await nextTick();
    const html = handle.getHTML();
    expect(html).toContain("<strong>Hi</strong>");
    expect(html).toContain('href="https://k-ui.cn"');
    expect(html).not.toContain("javascript:");
    expect(html).not.toContain("data:image");
    expect(html).not.toContain("script");
    expect(handle.getText()).toContain("bad");
  });

  it("bypasses paste cleaning when pasteClean is false", async () => {
    const wrapper = mountEditor({
      modelValue: undefined,
      defaultValue: "<p></p>",
      pasteClean: false,
    });
    const handle = await ready(wrapper);
    const raw = '<p onclick="x">Hi</p>';
    const transformed = handle.editor!.view.someProp("transformPastedHTML", (handler) =>
      handler(raw, handle.editor!.view),
    );
    expect(transformed).toBe(raw);
  });
});
