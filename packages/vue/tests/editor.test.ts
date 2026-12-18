import { mount } from "@vue/test-utils";
import { nextTick } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KEditor, type KEditorHandle } from "../src";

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
    expect(wrapper.findAll(".k-editor-toolbar-group")).toHaveLength(6);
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
