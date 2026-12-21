if(typeof Range.prototype.getClientRects !== "function") Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
import { mount } from "@vue/test-utils";
import { createSSRApp, h, nextTick } from "vue";
import { renderToString } from "vue/server-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { uploadImages } from "@kui-editor/core";
import { KEditor, type KEditorHandle } from "../src";
import { renderUploadPlaceholder } from "../src/ui-renderers";

const wrappers: ReturnType<typeof mount>[] = [];

const flush = async () => {
  await nextTick();
  await nextTick();
};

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

describe("KEditor (Vue) new capabilities", () => {
  it("includes the schema version in change payloads", async () => {
    const wrapper = mountEditor();
    await flush();
    const handle = wrapper.vm as unknown as KEditorHandle;
    handle.setContent("<p>next</p>");
    await flush();
    const change = wrapper.emitted("change");
    expect(change?.length).toBeGreaterThan(0);
    const payload = change?.at(-1)?.[1] as { html: string; schemaVersion: number; text: string };
    expect(payload).toMatchObject({ html: "<p>next</p>", schemaVersion: 4, text: "next" });
  });

  it("renders custom toolbar items with labels, svg paths and handlers", async () => {
    const run = vi.fn();
    const custom = {
      name: "review",
      label: "送审",
      svgPath: "M0 0h24v24H0z",
      run,
      isActive: () => false,
    };
    const wrapper = mountEditor({ toolbar: ["bold", custom] });
    await flush();
    const button = wrapper.find('button[data-item="review"]');
    expect(button.exists()).toBe(true);
    expect(button.text()).toContain("送审");
    expect(button.find("svg path").attributes("d")).toBe("M0 0h24v24H0z");
    await button.trigger("click");
    expect(run).toHaveBeenCalledTimes(1);
    expect(run.mock.calls[0][0]).toBe((wrapper.vm as unknown as KEditorHandle).editor);
    expect(run.mock.calls[0][1]).toMatchObject({
      requestImage: expect.any(Function),
      toggleFullscreen: expect.any(Function),
    });
  });

  it("switches color formats without applying a mark or closing the dialog", async () => {
    const wrapper = mountEditor();
    await flush();
    const handle = wrapper.vm as unknown as KEditorHandle;
    handle.editor?.commands.selectAll();
    await flush();
    await wrapper.find('button[data-item="textColor"]').trigger("click");
    await wrapper.find(".k-color-picker-mode .k-select").trigger("click");
    await flush();
    const rgb = document.querySelectorAll<HTMLElement>(".k-select-dropdown .k-select-item")[1];
    rgb.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    rgb.click();
    await flush();
    expect(wrapper.find(".k-color-picker-rgb").exists()).toBe(true);
    expect(handle.getHTML()).toBe("<p>hello</p>");
    expect(wrapper.emitted("change")).toBeUndefined();
    await wrapper.find('.k-color-picker-presets span[aria-label="#cf222e"]').trigger("click");
    await flush();
    expect(handle.getHTML()).toContain("color: rgb(207, 34, 46)");
    const count = wrapper.emitted("change")?.length;
    await wrapper.setProps({ readOnly: true });
    expect(wrapper.emitted("change")?.length).toBe(count);
  });

  it("opens the color palette, applies a swatch and clears it again", async () => {
    const wrapper = mountEditor();
    await flush();
    const handle = wrapper.vm as unknown as KEditorHandle;
    handle.editor?.commands.selectAll();
    await flush();
    await wrapper.find('button[data-item="textColor"]').trigger("click");
    expect(wrapper.find(".k-editor-color-panel").exists()).toBe(true);

    await wrapper.find('.k-color-picker-presets span[aria-label="#cf222e"]').trigger("click");
    await flush();
    expect(handle.getHTML()).toContain("color: rgb(207, 34, 46)");
    expect(wrapper.find(".k-editor-color-panel").exists()).toBe(true);
    await wrapper.find('[data-color-action="confirm"]').trigger("click");
    await flush();
    expect(wrapper.find(".k-editor-color-panel").exists()).toBe(false);

    await wrapper.find('button[data-item="textColor"]').trigger("click");
    await wrapper.find('[data-color-action="clear"]').trigger("click");
    await flush();
    expect(handle.getHTML()).not.toContain("color:");
  });

  it("shows image settings for a selected image and edits alignment, width, alt and caption", async () => {
    const wrapper = mountEditor({
      modelValue:
        '<figure class="k-editor-image" data-align="center"><img src="https://cdn.test/a.png" alt="A"><figcaption>Cap</figcaption></figure><p>after</p>',
    });
    await flush();
    const handle = wrapper.vm as unknown as KEditorHandle;
    handle.editor?.commands.setNodeSelection(0);
    await flush();
    const bar = wrapper.find(".k-editor-image-bar");
    expect(bar.exists()).toBe(true);

    await wrapper.find('[data-image-align="right"]').trigger("click");
    await flush();
    expect(handle.getHTML()).toContain('data-align="right"');

    for (let i = 0; i < 4; i += 1) {
      await wrapper.find('[data-image-width] [role="slider"]').trigger("keydown", {
        key: "ArrowLeft",
      });
      await flush();
    }
    expect(handle.getHTML()).toContain("width: 80%");

    await wrapper.find("[data-image-alt]").setValue("New alt");
    await flush();
    expect(handle.getHTML()).toContain('alt="New alt"');

    await wrapper.find("[data-image-caption]").setValue("New caption");
    await flush();
    expect(handle.getHTML()).toContain("New caption");

    await wrapper.find('[data-image-action="remove"]').trigger("click");
    await flush();
    expect(handle.getHTML()).not.toContain("<img");
    expect(wrapper.find(".k-editor-image-bar").exists()).toBe(false);
  });

  it("generates AI content through the adapter and applies it to the selection", async () => {
    const write = vi.fn(async (request: { selection: string; prompt: string }) => {
      return `${request.prompt}: ${request.selection}`;
    });
    const wrapper = mountEditor({ ai: { write } });
    await flush();
    const handle = wrapper.vm as unknown as KEditorHandle;
    handle.editor?.commands.setTextSelection({ from: 1, to: 6 });
    await flush();

    await wrapper.find('button[data-item="ai"]').trigger("click");
    const panel = wrapper.find(".k-editor-ai-panel");
    expect(panel.exists()).toBe(true);
    expect(panel.find<HTMLTextAreaElement>("textarea").element.value).toBe("请润色这段文字");

    await wrapper.find('[data-ai-action="generate"]').trigger("click");
    await vi.waitFor(() => {
      expect(handle.getHTML()).toContain("请润色这段文字: hello");
    });
    expect(write).toHaveBeenCalledTimes(1);
    const request = write.mock.calls[0][0] as unknown as {
      selection: string;
      before: string;
      after: string;
      signal: AbortSignal;
    };
    expect(request.selection).toBe("hello");
    expect(request.signal).toBeInstanceOf(AbortSignal);
    expect(wrapper.find(".k-editor-ai-panel").exists()).toBe(false);
  });

  it("aborts a pending AI request when cancelled and keeps the document unchanged", async () => {
    let resolveWrite!: (value: string) => void;
    let receivedSignal: AbortSignal | undefined;
    const write = vi.fn((request: { signal: AbortSignal }) => {
      receivedSignal = request.signal;
      return new Promise<string>((resolve) => {
        resolveWrite = resolve;
      });
    });
    const wrapper = mountEditor({ ai: { write } });
    await flush();
    const handle = wrapper.vm as unknown as KEditorHandle;
    await wrapper.find('button[data-item="ai"]').trigger("click");
    await wrapper.find('[data-ai-action="generate"]').trigger("click");
    await flush();
    expect(wrapper.find(".k-editor-ai-status").text()).toContain("生成中…");

    await wrapper.find('[data-ai-action="cancel"]').trigger("click");
    await flush();
    expect(receivedSignal?.aborted).toBe(true);
    expect(wrapper.find(".k-editor-ai-panel").exists()).toBe(false);
    resolveWrite("should not apply");
    await flush();
    expect(handle.getHTML()).toBe("<p>hello</p>");
  });

  it("updates maxLength without replacing the editor or trimming existing content", async () => {
    const wrapper = mountEditor({ maxLength: 20 });
    await flush();
    const handle = wrapper.vm as unknown as KEditorHandle;
    const first = handle.editor;
    expect(first).toBeDefined();
    handle.setContent("<p>changed</p>");
    await flush();

    await wrapper.setProps({ maxLength: 5 });
    await flush();
    await flush();
    const second = handle.editor;
    expect(second).toBeDefined();
    expect(second).toBe(first);
    expect(first?.isDestroyed).toBe(false);
    first?.commands.insertContent("x");
    expect(handle.getHTML()).toBe("<p>changed</p>");
  });

  it("renders on the server without creating an editor instance", async () => {
    const app = createSSRApp({
      render: () => h(KEditor, { value: "<p>ssr</p>", toolbar: false }),
    });
    const html = await renderToString(app);
    expect(html).toContain("k-editor");
    expect(html).toContain("k-editor-content");
  });

  it("opens the mention popup while typing the trigger and inserts the selected user", async () => {
    vi.spyOn(Selection.prototype, "collapseToEnd").mockImplementation(() => {});
    const onSelect = vi.fn();
    const mention = {
      items: (query: string) =>
        [
          { id: "alice", label: "Alice", description: "alice@example.com" },
          { id: "bob", label: "Bob", description: "bob@example.com" },
        ].filter((user) => user.label.toLowerCase().includes(query.toLowerCase())),
      onSelect,
    };
    const wrapper = mountEditor({ modelValue: "<p></p>", mention });
    await flush();
    const handle = wrapper.vm as unknown as KEditorHandle;
    handle.editor?.commands.insertContent("@al");
    await vi.waitFor(() => {
      expect(document.querySelector(".k-editor-mention-popup")).toBeTruthy();
    });
    const popup = document.querySelector(".k-editor-mention-popup") as HTMLElement;
    const items = popup.querySelectorAll(".k-editor-mention-item");
    expect(items).toHaveLength(1);
    expect(items[0].textContent).toContain("@Alice");
    expect(items[0].classList.contains("k-btn")).toBe(true);
    expect(items[0].querySelector(".k-editor-mention-label")?.textContent).toBe("@Alice");

    items[0].dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
    await vi.waitFor(() => {
      expect(handle.getHTML()).toContain('data-id="alice"');
    });
    expect(handle.getHTML()).toContain('class="k-editor-mention"');
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect.mock.calls[0][0]).toMatchObject({ id: "alice", label: "Alice" });
    expect(onSelect.mock.calls[0][1]).toBe(handle.editor);
    expect(document.querySelector(".k-editor-mention-popup")).toBeNull();
  });

  it("renders upload placeholder progress and actions with kui Progress + Button", async () => {
    const wrapper = mountEditor();
    await flush();
    const editor = (wrapper.vm as unknown as KEditorHandle).editor!;
    editor.commands.setTextSelection(6);
    let resolveUpload!: (value: string) => void;
    const pending = uploadImages(editor, [new File(["x"], "cat.png", { type: "image/png" })], {
      upload: (_file, context) =>
        new Promise<string>((resolve) => {
          resolveUpload = resolve;
          context.onProgress?.(42);
        }),
      renderUploadPlaceholder,
    });
    await flush();
    const card = editor.view.dom.querySelector<HTMLElement>(".k-editor-upload-placeholder");
    expect(card).not.toBeNull();
    expect(card?.querySelector(".k-progress.k-editor-upload-progress")).not.toBeNull();
    const cancel = card?.querySelector<HTMLButtonElement>('[data-upload-action="cancel"]');
    expect(cancel?.classList.contains("k-btn")).toBe(true);
    expect(cancel?.classList.contains("k-editor-upload-action")).toBe(true);
    expect(cancel?.textContent).toContain("取消");
    expect(card?.textContent).toContain("上传中… 42%");

    resolveUpload("https://cdn.test/cat.png");
    await pending;
    await flush();
    expect(editor.view.dom.querySelector(".k-editor-upload-placeholder")).toBeNull();
    expect(editor.getHTML()).toContain("https://cdn.test/cat.png");
  });

  it("renders the toolbar with kui Button + Tooltip and the color panel with kui ColorPickerPanel", async () => {
    const customRun = vi.fn();
    const custom = {
      name: "review",
      label: "送审",
      svgPath: "M0 0h24v24H0z",
      run: customRun,
    };
    const wrapper = mountEditor({ toolbar: ["bold", "textColor", custom] });
    await flush();

    const bold = wrapper.find('.k-editor-toolbar button[data-item="bold"]');
    expect(bold.exists()).toBe(true);
    expect(bold.classes()).toContain("k-btn");
    expect(bold.classes()).toContain("k-editor-toolbar-item");
    expect(bold.find("svg").exists()).toBe(true);
    expect(wrapper.findAll(".k-editor-toolbar .k-btn").length).toBe(3);

    const review = wrapper.find('.k-editor-toolbar button[data-item="review"]');
    expect(review.text()).toContain("送审");
    await review.trigger("click");
    await flush();
    expect(customRun).toHaveBeenCalledTimes(1);
    expect(customRun.mock.calls[0][0]).toBe((wrapper.vm as unknown as KEditorHandle).editor);

    const handle = wrapper.vm as unknown as KEditorHandle;
    handle.editor?.commands.selectAll();
    await flush();
    await wrapper.find('button[data-item="textColor"]').trigger("click");
    expect(wrapper.find(".k-editor-color-panel .k-color-picker-panel").exists()).toBe(true);
    expect(wrapper.find(".k-editor-palette").exists()).toBe(false);

    await wrapper.find('.k-color-picker-presets span[aria-label="#cf222e"]').trigger("click");
    await flush();
    expect(handle.getHTML()).toContain("color: rgb(207, 34, 46)");
    expect(wrapper.find(".k-editor-color-panel").exists()).toBe(true);

    await wrapper.find('[data-color-action="confirm"]').trigger("click");
    await flush();
    expect(wrapper.find(".k-editor-color-panel").exists()).toBe(false);
  });
});
