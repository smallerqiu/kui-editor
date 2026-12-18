import { mount } from "@vue/test-utils";
import { nextTick } from "vue";
import { afterEach, describe, expect, it } from "vitest";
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
