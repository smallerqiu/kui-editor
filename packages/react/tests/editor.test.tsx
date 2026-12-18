import { act, fireEvent, render, screen } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KEditor, type KEditorHandle } from "../src";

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
    expect(container.querySelectorAll(".k-editor-toolbar-group")).toHaveLength(6);
    expect(screen.getByRole("button", { name: "加粗" })).toBeDefined();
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
