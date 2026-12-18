import { act, fireEvent, render, screen } from "@testing-library/react";
import { StrictMode, createRef } from "react";
import { renderToString } from "react-dom/server";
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
    const { container } = render(
      <StrictMode>
        <KEditor ref={ref} defaultValue="<p>hello</p>" onChange={onChange} />
      </StrictMode>,
    );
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
