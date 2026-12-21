import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { uploadImages } from "@kui-editor/core";
import { KEditor, type KEditorHandle } from "../src";
import { renderUploadPlaceholder } from "../src/ui-renderers";

// jsdom does not implement layout APIs used by ProseMirror's scrollIntoView after focus().
if (typeof Range !== "undefined") {
  if (typeof Range.prototype.getClientRects !== "function") {
    Range.prototype.getClientRects = function getClientRects() {
      return [] as unknown as DOMRectList;
    };
  }
  if (typeof Range.prototype.getBoundingClientRect !== "function") {
    Range.prototype.getBoundingClientRect = function getBoundingClientRect() {
      return new DOMRect(0, 0, 0, 0);
    };
  }
}

const cleanups: Array<() => void> = [];

const presetSwatch = (container: HTMLElement, rgb: string): HTMLElement => {
  const swatches = Array.from(
    container.querySelectorAll<HTMLElement>(".k-color-picker-presets span"),
  );
  const match =
    swatches.find((span) => span.style.backgroundColor.replace(/\s+/g, "") === rgb) ??
    swatches.find((span) => {
      const style = (span.getAttribute("style") ?? "").toLowerCase();
      return style.includes("207, 34, 46") || style.includes("cf222e");
    });
  if (!match) {
    throw new Error(
      `preset swatch ${rgb} not found (${swatches.length}: ${swatches
        .map((span) => span.getAttribute("style"))
        .join(" | ")})`,
    );
  }
  return match;
};

const renderEditor = (props: Record<string, unknown> = {}) => {
  const ref = createRef<KEditorHandle>();
  const utils = render(<KEditor ref={ref} value="<p>hello</p>" {...props} />);
  cleanups.push(utils.unmount);
  return { ref, ...utils };
};

afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup());
});

describe("KEditor (React) new capabilities", () => {
  it("includes the schema version in onChange payloads", () => {
    const onChange = vi.fn();
    const { ref } = renderEditor({ onChange });
    act(() => {
      ref.current?.setContent("<p>next</p>");
    });
    const payload = onChange.mock.calls.at(-1)?.[1] as {
      html: string;
      schemaVersion: number;
      text: string;
    };
    expect(payload).toMatchObject({ html: "<p>next</p>", schemaVersion: 4, text: "next" });
  });

  it("renders custom toolbar items with labels, svg paths and handlers", () => {
    const run = vi.fn();
    const custom = {
      name: "review",
      label: "送审",
      svgPath: "M0 0h24v24H0z",
      run,
      isActive: () => false,
    };
    const { container } = renderEditor({ toolbar: ["bold", custom] });
    const button = container.querySelector<HTMLButtonElement>('button[data-item="review"]');
    expect(button).not.toBeNull();
    expect(button?.textContent).toContain("送审");
    expect(button?.querySelector("svg path")?.getAttribute("d")).toBe("M0 0h24v24H0z");
    fireEvent.click(button!);
    expect(run).toHaveBeenCalledTimes(1);
    expect(run.mock.calls[0][1]).toMatchObject({
      requestImage: expect.any(Function),
      toggleFullscreen: expect.any(Function),
    });
  });

  it("switches color formats without applying a mark or closing the dialog", async () => {
    const onChange = vi.fn();
    const { ref, container, rerender } = renderEditor({ onChange });
    act(() => {
      ref.current?.editor?.commands.selectAll();
    });
    fireEvent.click(container.querySelector('button[data-item="textColor"]')!);
    fireEvent.click(container.querySelector(".k-color-picker-mode .k-select")!);
    const rgb = document.querySelectorAll(".k-select-dropdown .k-select-item")[1];
    fireEvent.mouseDown(rgb);
    fireEvent.click(rgb);
    expect(container.querySelector(".k-color-picker-rgb")).not.toBeNull();
    expect(ref.current?.getHTML()).toBe("<p>hello</p>");
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(presetSwatch(container, "rgb(207, 34, 46)"));
    expect(ref.current?.getHTML()).toContain("color: rgb(207, 34, 46)");
    const count = onChange.mock.calls.length;
    rerender(<KEditor ref={ref} readOnly onChange={onChange} />);
    expect(onChange).toHaveBeenCalledTimes(count);
  });

  it("opens the color palette, applies a swatch and clears it again", () => {
    const { ref, container } = renderEditor();
    act(() => {
      ref.current?.editor?.commands.selectAll();
    });
    fireEvent.click(container.querySelector('button[data-item="textColor"]')!);
    expect(container.querySelector(".k-editor-color-panel")).not.toBeNull();
    fireEvent.click(presetSwatch(container, "rgb(207, 34, 46)"));
    expect(ref.current?.getHTML()).toContain("color: rgb(207, 34, 46)");
    expect(container.querySelector(".k-editor-color-panel")).not.toBeNull();
    fireEvent.click(container.querySelector('[data-color-action="confirm"]')!);
    expect(container.querySelector(".k-editor-color-panel")).toBeNull();

    fireEvent.click(container.querySelector('button[data-item="textColor"]')!);
    fireEvent.click(container.querySelector('[data-color-action="clear"]')!);
    expect(ref.current?.getHTML()).not.toContain("color:");
  });

  it("edits a selected image through the image settings bar", () => {
    const { ref, container } = renderEditor({
      value:
        '<figure class="k-editor-image" data-align="center"><img src="https://cdn.test/a.png" alt="A"><figcaption>Cap</figcaption></figure><p>after</p>',
    });
    act(() => {
      ref.current?.editor?.commands.setNodeSelection(0);
    });
    expect(container.querySelector(".k-editor-image-bar")).not.toBeNull();
    fireEvent.click(container.querySelector('[data-image-align="right"]')!);
    expect(ref.current?.getHTML()).toContain('data-align="right"');

    for (let i = 0; i < 4; i += 1) {
      fireEvent.keyDown(container.querySelector('[data-image-width] [role="slider"]')!, {
        key: "ArrowLeft",
      });
    }
    expect(ref.current?.getHTML()).toContain("width: 80%");

    const alt = container.querySelector<HTMLInputElement>("[data-image-alt]")!;
    fireEvent.input(alt, { target: { value: "New alt" } });
    expect(ref.current?.getHTML()).toContain('alt="New alt"');

    const caption = container.querySelector<HTMLInputElement>("[data-image-caption]")!;
    fireEvent.input(caption, { target: { value: "New caption" } });
    expect(ref.current?.getHTML()).toContain("New caption");

    fireEvent.click(container.querySelector('[data-image-action="remove"]')!);
    expect(ref.current?.getHTML()).not.toContain("<img");
    expect(container.querySelector(".k-editor-image-bar")).toBeNull();
  });

  it("generates AI content through the adapter and applies it to the selection", async () => {
    const write = vi.fn(async (request: { selection: string; prompt: string }) => {
      return `${request.prompt}: ${request.selection}`;
    });
    const { ref, container } = renderEditor({ ai: { write } });
    act(() => {
      ref.current?.editor?.commands.setTextSelection({ from: 1, to: 6 });
    });
    fireEvent.click(container.querySelector('button[data-item="ai"]')!);
    const panel = container.querySelector<HTMLElement>(".k-editor-ai-panel");
    expect(panel).not.toBeNull();
    expect(panel?.querySelector("textarea")?.value).toBe("请润色这段文字");

    fireEvent.click(container.querySelector('[data-ai-action="generate"]')!);
    await waitFor(() => {
      expect(ref.current?.getHTML()).toContain("请润色这段文字: hello");
    });
    const request = write.mock.calls[0][0] as unknown as {
      selection: string;
      signal: AbortSignal;
    };
    expect(request.selection).toBe("hello");
    expect(request.signal).toBeInstanceOf(AbortSignal);
    expect(container.querySelector(".k-editor-ai-panel")).toBeNull();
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
    const { ref, container } = renderEditor({ ai: { write } });
    fireEvent.click(container.querySelector('button[data-item="ai"]')!);
    fireEvent.click(container.querySelector('[data-ai-action="generate"]')!);
    expect(container.querySelector(".k-editor-ai-status")?.textContent).toContain("生成中…");

    fireEvent.click(container.querySelector('[data-ai-action="cancel"]')!);
    expect(receivedSignal?.aborted).toBe(true);
    expect(container.querySelector(".k-editor-ai-panel")).toBeNull();
    await act(async () => {
      resolveWrite("should not apply");
    });
    expect(ref.current?.getHTML()).toBe("<p>hello</p>");
  });

  it("updates maxLength without replacing the editor or trimming existing content", () => {
    const { ref, rerender } = renderEditor({ maxLength: 20 });
    const first = ref.current?.editor;
    expect(first).toBeDefined();
    act(() => {
      ref.current?.setContent("<p>changed</p>");
    });
    expect(ref.current?.getHTML()).toBe("<p>changed</p>");

    rerender(<KEditor ref={ref} maxLength={5} />);
    const second = ref.current?.editor;
    expect(second).toBeDefined();
    expect(second).toBe(first);
    expect(first?.isDestroyed).toBe(false);
    first?.commands.insertContent("x");
    expect(ref.current?.getHTML()).toBe("<p>changed</p>");
  });

  it("copies a code block from the code bar", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    try {
      const { ref, container } = renderEditor({
        value: "<pre><code>const x = 1;</code></pre>",
      });
      act(() => {
        ref.current?.editor?.commands.setTextSelection(2);
      });
      await waitFor(() => {
        expect(container.querySelector('[data-code-action="copy"]')).not.toBeNull();
      });
      fireEvent.click(container.querySelector('[data-code-action="copy"]')!);
      await waitFor(() => {
        expect(writeText).toHaveBeenCalledWith("const x = 1;");
        expect(container.querySelector('[data-code-action="copy"]')?.textContent).toBe("已复制");
      });
    } finally {
      delete (navigator as unknown as { clipboard?: unknown }).clipboard;
    }
  });

  it("opens the link panel above the button when the viewport bottom is close", async () => {
    const { container } = renderEditor();
    const linkButton = container.querySelector<HTMLButtonElement>('button[data-item="link"]')!;
    const toolbar = container.querySelector<HTMLElement>(".k-editor-toolbar")!;
    linkButton.getBoundingClientRect = () =>
      ({
        left: 40,
        top: window.innerHeight - 60,
        width: 28,
        height: 28,
        bottom: window.innerHeight - 32,
        right: 68,
        x: 40,
        y: window.innerHeight - 60,
        toJSON: () => ({}),
      }) as DOMRect;
    toolbar.getBoundingClientRect = () =>
      ({
        left: 0,
        top: window.innerHeight - 90,
        width: 600,
        height: 40,
        bottom: window.innerHeight - 50,
        right: 600,
        x: 0,
        y: window.innerHeight - 90,
        toJSON: () => ({}),
      }) as DOMRect;
    fireEvent.click(linkButton);
    const panel = container.querySelector<HTMLElement>(".k-editor-link-panel");
    expect(panel).not.toBeNull();
    expect(panel!.hasAttribute("k-placement")).toBe(true);
    expect(await screen.findByRole("dialog", { name: "编辑链接" })).toBeDefined();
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
    const { ref } = renderEditor({ value: "<p></p>", mention });
    act(() => {
      ref.current?.editor?.commands.insertContent("@al");
    });
    await waitFor(() => {
      expect(document.querySelector(".k-editor-mention-popup")).toBeTruthy();
    });
    const popup = document.querySelector(".k-editor-mention-popup") as HTMLElement;
    const items = popup.querySelectorAll(".k-editor-mention-item");
    expect(items).toHaveLength(1);
    expect(items[0].textContent).toContain("@Alice");
    expect(items[0].classList.contains("k-btn")).toBe(true);
    expect(items[0].querySelector(".k-editor-mention-label")?.textContent).toBe("@Alice");

    fireEvent.mouseDown(items[0]);
    await waitFor(() => {
      expect(ref.current?.getHTML()).toContain('data-id="alice"');
    });
    expect(ref.current?.getHTML()).toContain('class="k-editor-mention"');
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect.mock.calls[0][0]).toMatchObject({ id: "alice", label: "Alice" });
    expect(onSelect.mock.calls[0][1]).toBe(ref.current?.editor);
    expect(document.querySelector(".k-editor-mention-popup")).toBeNull();
  });

  it("renders upload placeholder progress and actions with kui Progress + Button", async () => {
    const { ref } = renderEditor();
    const editor = ref.current?.editor;
    expect(editor).toBeDefined();
    let resolveUpload!: (value: string) => void;
    let pending!: Promise<unknown>;
    act(() => {
      editor!.commands.setTextSelection(6);
      pending = uploadImages(editor!, [new File(["x"], "cat.png", { type: "image/png" })], {
        upload: (_file, context) =>
          new Promise<string>((resolve) => {
            resolveUpload = resolve;
            context.onProgress?.(42);
          }),
        renderUploadPlaceholder,
      });
    });
    const card = editor!.view.dom.querySelector<HTMLElement>(".k-editor-upload-placeholder");
    expect(card).not.toBeNull();
    expect(card?.querySelector(".k-progress.k-editor-upload-progress")).not.toBeNull();
    const cancel = card?.querySelector<HTMLButtonElement>('[data-upload-action="cancel"]');
    expect(cancel?.classList.contains("k-btn")).toBe(true);
    expect(cancel?.classList.contains("k-editor-upload-action")).toBe(true);
    expect(cancel?.textContent).toContain("取消");
    expect(card?.textContent).toContain("上传中… 42%");

    await act(async () => {
      resolveUpload("https://cdn.test/cat.png");
      await pending;
    });
    expect(editor!.view.dom.querySelector(".k-editor-upload-placeholder")).toBeNull();
    expect(ref.current?.getHTML()).toContain("https://cdn.test/cat.png");
  });

  it("renders the toolbar with kui Button + Tooltip and the color panel with kui ColorPickerPanel", () => {
    const customRun = vi.fn();
    const custom = {
      name: "review",
      label: "送审",
      svgPath: "M0 0h24v24H0z",
      run: customRun,
    };
    const { ref, container } = renderEditor({ toolbar: ["bold", "textColor", custom] });

    const bold = container.querySelector<HTMLButtonElement>(
      '.k-editor-toolbar button[data-item="bold"]',
    )!;
    expect(bold).not.toBeNull();
    expect(bold.classList.contains("k-btn")).toBe(true);
    expect(bold.classList.contains("k-editor-toolbar-item")).toBe(true);
    expect(bold.querySelector("svg")).not.toBeNull();
    expect(container.querySelectorAll(".k-editor-toolbar .k-btn").length).toBe(3);

    const review = container.querySelector<HTMLButtonElement>(
      '.k-editor-toolbar button[data-item="review"]',
    )!;
    expect(review.textContent).toContain("送审");
    fireEvent.click(review);
    expect(customRun).toHaveBeenCalledTimes(1);
    expect(customRun.mock.calls[0][0]).toBe(ref.current?.editor);

    act(() => {
      ref.current?.editor?.commands.selectAll();
    });
    fireEvent.click(container.querySelector('button[data-item="textColor"]')!);
    expect(container.querySelector(".k-editor-color-panel .k-color-picker-panel")).not.toBeNull();
    expect(container.querySelector(".k-editor-palette")).toBeNull();

    fireEvent.click(presetSwatch(container, "rgb(207, 34, 46)"));
    expect(ref.current?.getHTML()).toContain("color: rgb(207, 34, 46)");
    expect(container.querySelector(".k-editor-color-panel")).not.toBeNull();

    fireEvent.click(container.querySelector('[data-color-action="confirm"]')!);
    expect(container.querySelector(".k-editor-color-panel")).toBeNull();
  });
});
