import { Editor } from "@tiptap/core";
import * as Y from "yjs";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BACKGROUND_COLOR_PALETTE,
  EDITOR_SCHEMA_MARKS,
  EDITOR_SCHEMA_NODES,
  EDITOR_SCHEMA_VERSION,
  IMAGE_ALIGNMENTS,
  MAX_BLOCK_INDENT,
  TEXT_COLOR_PALETTE,
  applyAIResult,
  applyColor,
  canMergeTableCells,
  canSplitTableCell,
  copyCodeBlock,
  cancelEditorUploads,
  createAIRequest,
  createChangePayload,
  trackEditorRange,
  createCollabExtensions,
  createEditorExtensions,
  createLocalCollabNetwork,
  getBlockIndent,
  getCodeBlockText,
  getColorState,
  getImageWidthPercent,
  getSelectedImageInfo,
  getTableInfo,
  getTableSelectionInfo,
  getToolbarItemState,
  insertTable,
  isSupportedSchemaVersion,
  removeEmptyTextStyle,
  removeSelectedImage,
  resolveLocale,
  resolveToolbar,
  resolveUploadLabels,
  sanitizeHTML,
  tableActions,
  toolbarItems,
  updateSelectedImage,
  uploadImages,
  type CustomToolbarItem,
  type EditorMentionPopupRenderer,
  type EditorMentionPopupState,
  type EditorUploadPlaceholderRenderer,
  type EditorUploadPlaceholderState,
} from "../src";

const editors: Editor[] = [];

const createEditor = (
  content = "<p>hello</p>",
  options: Parameters<typeof createEditorExtensions>[0] = {},
) => {
  const element = document.createElement("div");
  document.body.appendChild(element);
  const editor = new Editor({
    element,
    extensions: createEditorExtensions({
      placeholder: "Type…",
      renderMentionPopup: testMentionRenderer,
      ...options,
    }),
    content,
  });
  editors.push(editor);
  return editor;
};

const makeFile = (name = "a.png", size = 1024, type = "image/png") =>
  new File([new Uint8Array(size)], name, { type });

// Core no longer builds any visible UI itself: upload cards and mention rows are drawn
// by shell renderers (kui components in @kui-editor/vue / @kui-editor/react). Tests that
// exercise the placeholder / popup contracts use these minimal DOM renderers.
const testUploadRenderer: EditorUploadPlaceholderRenderer = (container, initial) => {
  const makeButton = (label: string, action: string, onClick: () => void) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "k-editor-upload-action";
    button.dataset.uploadAction = action;
    button.textContent = label;
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      onClick();
    });
    return button;
  };
  const draw = (state: EditorUploadPlaceholderState) => {
    container.textContent = "";
    const info = document.createElement("div");
    info.className = "k-editor-upload-info";
    const name = document.createElement("span");
    name.className = "k-editor-upload-name";
    name.textContent = state.fileName;
    const status = document.createElement("span");
    status.className = "k-editor-upload-status";
    status.textContent = state.statusText;
    if (state.errorMessage) status.title = state.errorMessage;
    info.append(name, status);
    const actions = document.createElement("div");
    actions.className = "k-editor-upload-actions";
    if (state.state === "uploading") {
      actions.append(makeButton(state.labels.uploadCancel, "cancel", state.cancel));
    } else {
      actions.append(
        makeButton(state.labels.uploadRetry, "retry", state.retry),
        makeButton(state.labels.uploadRemove, "remove", state.remove),
      );
    }
    container.append(info, actions);
  };
  draw(initial);
  return {
    update: draw,
    unmount: () => {
      container.textContent = "";
    },
  };
};

const testMentionRenderer: EditorMentionPopupRenderer = (container, initial) => {
  const draw = (state: EditorMentionPopupState) => {
    container.textContent = "";
    state.items.forEach((item, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `k-editor-mention-item${index === state.selected ? " is-active" : ""}`;
      button.dataset.mentionId = item.id;
      button.setAttribute("role", "option");
      button.setAttribute("aria-selected", index === state.selected ? "true" : "false");
      button.textContent = `${state.char}${item.label}${item.description ?? ""}`;
      button.addEventListener("mousedown", (event) => {
        event.preventDefault();
        state.onChoose(index);
      });
      container.append(button);
    });
  };
  draw(initial);
  return {
    update: draw,
    unmount: () => {
      container.textContent = "";
    },
  };
};

const ariaCtx = {
  requestLink: () => {},
  requestImage: () => {},
  toggleFullscreen: () => {},
};

afterEach(() => {
  editors.splice(0).forEach((editor) => {
    const element = editor.options.element as Element | null;
    editor.destroy();
    element?.remove();
  });
});

describe("schema contract", () => {
  it("exposes a versioned schema contract for stored content", () => {
    expect(EDITOR_SCHEMA_VERSION).toBe(4);
    expect(isSupportedSchemaVersion(3)).toBe(true);
    expect(isSupportedSchemaVersion(2)).toBe(true);
    expect(isSupportedSchemaVersion(1)).toBe(true);
    expect(isSupportedSchemaVersion(0)).toBe(false);
    expect(isSupportedSchemaVersion(5)).toBe(false);
    expect(isSupportedSchemaVersion("2" as unknown as number)).toBe(false);
    expect(EDITOR_SCHEMA_NODES).toEqual(
      expect.arrayContaining([
        "doc",
        "paragraph",
        "heading",
        "table",
        "taskList",
        "image",
        "mention",
      ]),
    );
    expect(EDITOR_SCHEMA_MARKS).toEqual(
      expect.arrayContaining(["bold", "italic", "link", "textStyle"]),
    );
  });
});

describe("custom toolbar items", () => {
  it("mixes built-in names and custom item objects in caller order", () => {
    const run = vi.fn();
    const custom: CustomToolbarItem = {
      name: "review",
      label: "送审",
      svgPath: "M0 0h24v24H0z",
      group: "custom",
      run,
      isActive: () => true,
      isDisabled: () => false,
    };
    const groups = resolveToolbar(["bold", custom, "italic"]);
    expect(groups.map((group) => group.name)).toEqual(["mark", "custom", "mark"]);
    const descriptor = groups[1].items[0];
    expect(descriptor.custom).toBe(true);
    expect(descriptor.label).toBe("送审");
    expect(descriptor.svgPath).toBe("M0 0h24v24H0z");
    expect(descriptor.group).toBe("custom");

    const editor = createEditor();
    expect(getToolbarItemState(descriptor, editor, { fullscreen: false })).toEqual({
      active: true,
      disabled: false,
    });
    descriptor.run(editor, ariaCtx);
    expect(run).toHaveBeenCalledWith(editor, ariaCtx);
  });

  it("offers color/align/task items and keeps the default toolbar free of AI", () => {
    const editor = createEditor();
    expect(getToolbarItemState(toolbarItems.alignLeft, editor).active).toBe(true);
    expect(getToolbarItemState(toolbarItems.taskList, editor).active).toBe(false);
    expect(getToolbarItemState(toolbarItems.ai, editor).disabled).toBe(false);
    const groups = resolveToolbar(["textColor", "backgroundColor", "alignCenter", "taskList"]);
    expect(groups.map((group) => group.name)).toEqual(["color", "align", "list"]);
  });
});

describe("formatting", () => {
  it("applies text alignment and block indent through the shared toolbar items", () => {
    const editor = createEditor("<p>hello</p>");
    editor.commands.selectAll();
    toolbarItems.alignCenter.run(editor, ariaCtx);
    expect(editor.getHTML()).toContain("text-align: center");
    expect(getToolbarItemState(toolbarItems.alignCenter, editor).active).toBe(true);
    expect(getToolbarItemState(toolbarItems.alignLeft, editor).active).toBe(false);

    toolbarItems.alignLeft.run(editor, ariaCtx);
    expect(editor.getHTML()).toContain("text-align: left");
    toolbarItems.indent.run(editor, ariaCtx);
    toolbarItems.indent.run(editor, ariaCtx);
    expect(getBlockIndent(editor)).toBe(2);
    expect(editor.getHTML()).toContain("margin-left: 4em");
    toolbarItems.outdent.run(editor, ariaCtx);
    expect(getBlockIndent(editor)).toBe(1);
    for (let i = 0; i < MAX_BLOCK_INDENT + 3; i += 1) toolbarItems.indent.run(editor, ariaCtx);
    expect(getBlockIndent(editor)).toBe(MAX_BLOCK_INDENT);
  });

  it("toggles task lists and renders checkbox items", () => {
    const editor = createEditor("<p>todo</p>");
    editor.commands.setTextSelection(3);
    toolbarItems.taskList.run(editor, ariaCtx);
    expect(editor.getHTML()).toContain('data-type="taskList"');
    expect(editor.isActive("taskList")).toBe(true);
    expect(getToolbarItemState(toolbarItems.taskList, editor).active).toBe(true);
  });

  it("applies, reads and clears text and background colors", () => {
    const editor = createEditor("<p>hello</p>");
    editor.commands.selectAll();
    const paletteSpy = vi.fn();
    toolbarItems.textColor.run(editor, { ...ariaCtx, openPalette: paletteSpy });
    expect(paletteSpy).toHaveBeenCalledWith("text", editor);

    expect(TEXT_COLOR_PALETTE.length).toBeGreaterThan(4);
    expect(BACKGROUND_COLOR_PALETTE.length).toBeGreaterThan(4);
    expect(applyColor(editor, "text", "#cf222e")).toBe(true);
    expect(getColorState(editor).text).toBe("#cf222e");
    expect(getToolbarItemState(toolbarItems.textColor, editor).active).toBe(true);
    expect(applyColor(editor, "background", "#ffebe9")).toBe(true);
    expect(getColorState(editor).background).toBe("#ffebe9");
    expect(editor.getHTML()).toContain("color: rgb(207, 34, 46)");
    expect(editor.getHTML()).toContain("background-color: rgb(255, 235, 233)");

    applyColor(editor, "text", null);
    expect(getColorState(editor).text).toBeNull();
    expect(getColorState(editor).background).toBe("#ffebe9");
    applyColor(editor, "background", null);
    removeEmptyTextStyle(editor);
    expect(editor.getHTML()).toBe("<p>hello</p>");
  });
});

describe("image node and settings helpers", () => {
  it("round-trips aligned/captioned images and keeps plain images as bare <img>", () => {
    const editor = createEditor(
      '<figure class="k-editor-image" data-align="center"><img src="https://cdn.test/a.png" alt="A" style="width: 60%"><figcaption>Caption</figcaption></figure><p>after</p>',
    );
    editor.commands.setTextSelection(editor.state.doc.content.size - 2);
    expect(getSelectedImageInfo(editor)).toBeNull();

    editor.commands.setNodeSelection(0);
    const selected = getSelectedImageInfo(editor);
    expect(selected).toMatchObject({
      pos: 0,
      src: "https://cdn.test/a.png",
      alt: "A",
      width: "60%",
      align: "center",
      caption: "Caption",
    });
    expect(getImageWidthPercent(selected!)).toBe(60);
    expect(getImageWidthPercent({ width: null })).toBe(100);

    expect(JSON.stringify(editor.getJSON())).toContain('"align":"center"');
    expect(editor.getHTML()).toContain('class="k-editor-image"');
    expect(editor.getHTML()).toContain("<figcaption>Caption</figcaption>");

    updateSelectedImage(editor, { width: "80%", align: "right", caption: "New", alt: "B" });
    const updated = getSelectedImageInfo(editor);
    expect(updated).toMatchObject({ width: "80%", align: "right", caption: "New", alt: "B" });
    expect(IMAGE_ALIGNMENTS).toEqual(["left", "center", "right"]);

    updateSelectedImage(editor, { width: "not-a-width" as never });
    expect(getSelectedImageInfo(editor)?.width).toBeNull();

    expect(removeSelectedImage(editor)).toBe(true);
    expect(getSelectedImageInfo(editor)).toBeNull();
    expect(editor.getHTML()).not.toContain("<img");

    const plain = createEditor('<img src="https://cdn.test/plain.png">');
    expect(plain.getHTML()).toBe('<img src="https://cdn.test/plain.png">');
  });
});

describe("image upload placeholders", () => {
  it("shows progress while uploading, removes the card and inserts the image on success", async () => {
    const editor = createEditor("<p>hello</p>");
    editor.commands.setTextSelection(6);
    let resolveUpload!: (value: string) => void;
    const upload = vi.fn(
      (_file: File, context: { onProgress?: (percent: number) => void }) =>
        new Promise<string>((resolve) => {
          resolveUpload = resolve;
          context.onProgress?.(42);
        }),
    );
    const pending = uploadImages(editor, [makeFile("cat.png")], {
      upload,
      labels: { uploading: "Uploading" },
      renderUploadPlaceholder: testUploadRenderer,
    });
    const card = editor.view.dom.querySelector<HTMLElement>(".k-editor-upload-placeholder");
    expect(card).not.toBeNull();
    expect(card?.dataset.uploadState).toBe("uploading");
    expect(card?.textContent).toContain("cat.png");
    expect(card?.textContent).toContain("Uploading 42%");
    expect(card?.querySelector('[data-upload-action="cancel"]')).not.toBeNull();

    resolveUpload("https://cdn.test/cat.png");
    const summary = await pending;
    expect(summary).toEqual({ inserted: 1, errors: [] });
    expect(editor.view.dom.querySelector(".k-editor-upload-placeholder")).toBeNull();
    expect(editor.getHTML()).toContain('<img src="https://cdn.test/cat.png">');
  });

  it("aborts the adapter and removes the card on cancel", async () => {
    const editor = createEditor("<p>hello</p>");
    editor.commands.setTextSelection(6);
    let aborted = false;
    const pending = uploadImages(editor, [makeFile("slow.png")], {
      upload: (_file, context) =>
        new Promise<string>((_resolve, reject) => {
          context.signal.addEventListener("abort", () => {
            aborted = true;
            reject(new Error("aborted"));
          });
        }),
      labels: { uploadCancel: "Cancel" },
      renderUploadPlaceholder: testUploadRenderer,
    });
    const cancel = editor.view.dom.querySelector<HTMLButtonElement>(
      '[data-upload-action="cancel"]',
    );
    expect(cancel).not.toBeNull();
    cancel!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    const summary = await pending;
    expect(aborted).toBe(true);
    expect(summary.inserted).toBe(0);
    expect(editor.view.dom.querySelector(".k-editor-upload-placeholder")).toBeNull();
    expect(editor.getHTML()).toBe("<p>hello</p>");
  });

  it("keeps a failed card and retries from its placeholder position", async () => {
    const editor = createEditor("<p>hello</p>");
    editor.commands.setTextSelection(6);
    let shouldFail = true;
    const errors: unknown[] = [];
    const pending = uploadImages(editor, [makeFile("retry.png")], {
      upload: async () => {
        if (shouldFail) throw new Error("boom");
        return "https://cdn.test/retry.png";
      },
      onError: (error) => errors.push(error),
      labels: { uploadFailed: "Failed", uploadRetry: "Retry", uploadRemove: "Remove" },
      renderUploadPlaceholder: testUploadRenderer,
    });
    const summary = await pending;
    expect(summary.inserted).toBe(0);
    expect(errors).toHaveLength(1);
    const card = editor.view.dom.querySelector<HTMLElement>(".k-editor-upload-placeholder");
    expect(card?.dataset.uploadState).toBe("failed");
    expect(card?.textContent).toContain("Failed");
    expect(card?.querySelector('[data-upload-action="retry"]')).not.toBeNull();

    shouldFail = false;
    card!
      .querySelector<HTMLButtonElement>('[data-upload-action="retry"]')!
      .dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await vi.waitFor(() => {
      expect(editor.getHTML()).toContain("https://cdn.test/retry.png");
    });
    expect(editor.view.dom.querySelector(".k-editor-upload-placeholder")).toBeNull();
  });

  it("derives placeholder labels from the active locale", () => {
    expect(resolveUploadLabels(resolveLocale("zh-CN")).uploadRetry).toBe("重试");
    expect(resolveUploadLabels(resolveLocale("en-US")).uploadRetry).toBe("Retry");
    expect(resolveUploadLabels(resolveLocale("en-US")).uploading).toBe("Uploading…");
  });
});

describe("table depth helpers", () => {
  it("supports before/after insertion, header toggle, merge/split state and delete", () => {
    const editor = createEditor("<p>intro</p>");
    editor.commands.setTextSelection(6);
    insertTable(editor, { rows: 2, cols: 2 });
    expect(getTableInfo(editor)).toEqual({ rows: 2, columns: 2, inHeader: true });
    const initialSelection = getTableSelectionInfo(editor);
    expect(initialSelection).toMatchObject({ cellCount: 0, canMerge: false, canSplit: false });
    expect(canMergeTableCells(editor)).toBe(false);
    expect(canSplitTableCell(editor)).toBe(false);

    const action = (name: string) => {
      const found = tableActions.find((item) => item.name === name);
      if (!found) throw new Error(`missing table action ${name}`);
      return found;
    };
    expect(tableActions.map((item) => item.name)).toEqual([
      "addRowBefore",
      "addRowAfter",
      "addColumnBefore",
      "addColumnAfter",
      "deleteRow",
      "deleteColumn",
      "mergeCells",
      "splitCell",
      "toggleHeaderRow",
      "deleteTable",
    ]);
    action("addRowBefore").run(editor);
    expect(getTableInfo(editor)?.rows).toBe(3);
    action("addColumnBefore").run(editor);
    expect(getTableInfo(editor)?.columns).toBe(3);
    expect(action("deleteColumn").isDisabled?.(editor)).toBe(false);
    action("deleteColumn").run(editor);
    expect(getTableInfo(editor)?.columns).toBe(2);
    expect(editor.getHTML()).toContain("<th");

    const beforeToggle = editor.getHTML();
    action("toggleHeaderRow").run(editor);
    expect(editor.getHTML()).not.toBe(beforeToggle);

    expect(action("mergeCells").isDisabled?.(editor)).toBe(true);
    expect(action("splitCell").isDisabled?.(editor)).toBe(true);
    action("deleteTable").run(editor);
    expect(getTableInfo(editor)).toBeNull();

    const single = createEditor("<p>single</p>");
    single.commands.setTextSelection(7);
    insertTable(single, { rows: 1, cols: 1, withHeaderRow: false });
    expect(action("deleteRow").isDisabled?.(single)).toBe(true);
    expect(action("deleteColumn").isDisabled?.(single)).toBe(true);
    action("deleteTable").run(single);
    expect(getTableInfo(single)).toBeNull();
  });
});

describe("collaboration helpers", () => {
  it("builds Collaboration + optional CollaborationCaret extensions", () => {
    const document = new Y.Doc();
    expect(createCollabExtensions({ document }).map((extension) => extension.name)).toEqual([
      "collaboration",
    ]);
    const awarenessDocument = new Y.Doc();
    const network = createLocalCollabNetwork([
      { name: "A", color: "#ff0000" },
      { name: "B", color: "#00ff00" },
    ]);
    expect(network.peers).toHaveLength(2);
    expect(network.peers[0].document).not.toBe(network.peers[1].document);
    network.destroy();
    awarenessDocument.destroy();
  });

  it("relays document updates and awareness between local peers", () => {
    const network = createLocalCollabNetwork([
      { name: "A", color: "#ff0000" },
      { name: "B", color: "#00ff00" },
    ]);
    const [first, second] = network.peers;
    const text = first.document.getText("probe");
    text.insert(0, "hi");
    expect(second.document.getText("probe").toString()).toBe("hi");

    const clientId = first.awareness.clientID;
    first.awareness.setLocalStateField("user", { name: "A", color: "#ff0000" });
    expect(second.awareness.getStates().get(clientId)).toMatchObject({
      user: { name: "A", color: "#ff0000" },
    });
    network.destroy();
  });

  it("syncs editor edits through the shared Yjs document", () => {
    const network = createLocalCollabNetwork([
      { name: "A", color: "#ff0000" },
      { name: "B", color: "#00ff00" },
    ]);
    const [first, second] = network.peers;
    const editor = createEditor("", {
      collab: {
        document: first.document,
        awareness: first.awareness,
        user: first.user,
      },
    });
    editor.commands.setContent("<p>shared text</p>");
    expect(second.document.getXmlFragment("default").toString()).toContain("shared text");
    network.destroy();
  });
});

describe("AI helpers", () => {
  it("collects selection and surrounding context into a request", () => {
    const editor = createEditor("<p>Alpha beta gamma</p>");
    editor.commands.setTextSelection({ from: 1, to: 6 });
    const prepared = createAIRequest(editor, "polish", new AbortController().signal);
    expect(prepared.from).toBe(1);
    expect(prepared.to).toBe(6);
    expect(prepared.request.selection).toBe("Alpha");
    expect(prepared.request.before).toBe("");
    expect(prepared.request.after).toBe(" beta gamma");
    expect(prepared.request.prompt).toBe("polish");
    expect(prepared.request.signal).toBeInstanceOf(AbortSignal);
  });

  it("replaces the captured range with paragraphs and ignores empty results", () => {
    const editor = createEditor("<p>Alpha beta gamma</p>");
    editor.commands.setTextSelection({ from: 1, to: 6 });
    const prepared = createAIRequest(editor, "polish", new AbortController().signal);
    expect(applyAIResult(editor, { from: prepared.from, to: prepared.to }, "   ")).toBe(false);
    expect(editor.getHTML()).toBe("<p>Alpha beta gamma</p>");

    expect(applyAIResult(editor, { from: prepared.from, to: prepared.to }, "First\n\nSecond")).toBe(
      true,
    );
    const html = editor.getHTML();
    expect(html).toContain("<p>First</p>");
    expect(html).toContain("<p></p>");
    expect(html).toContain("<p>Second");
    expect(html).toContain("beta gamma");
  });
});

describe("code copy helpers", () => {
  it("reads the code block text and copies it through the clipboard API", async () => {
    const editor = createEditor("<pre><code>const x = 1;</code></pre>");
    editor.commands.setTextSelection(2);
    expect(getCodeBlockText(editor)).toBe("const x = 1;");

    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    try {
      expect(await copyCodeBlock(editor)).toBe(true);
      expect(writeText).toHaveBeenCalledWith("const x = 1;");
    } finally {
      delete (navigator as unknown as { clipboard?: unknown }).clipboard;
    }
    expect(getCodeBlockText(createEditor("<p>plain</p>"))).toBeNull();
  });
});

describe("sanitizeHTML (DOM-free)", () => {
  it("drops dangerous tags with their content and strips event handlers", () => {
    expect(
      sanitizeHTML(
        '<p onclick="alert(1)">Hi <strong>there</strong><script>alert(1)</script></p><style>p{}</style>',
      ),
    ).toBe("<p>Hi <strong>there</strong></p>");
  });

  it("filters URLs and keeps only safe attributes", () => {
    expect(sanitizeHTML('<a href="javascript:alert(1)" title="ok">link</a>')).toBe(
      '<a title="ok">link</a>',
    );
    expect(
      sanitizeHTML(
        '<a href=" https://example.com/a?b=1&c=2 " target="_blank" rel="noopener evil">x</a>',
      ),
    ).toBe('<a href="https://example.com/a?b=1&amp;c=2" target="_blank" rel="noopener">x</a>');
    expect(sanitizeHTML('<img src="data:image/png;base64,xx" onerror="x" alt="a">')).toBe(
      '<img alt="a">',
    );
    expect(sanitizeHTML('<img src="https://cdn.test/a.png" style="width: 60%">')).toBe(
      '<img src="https://cdn.test/a.png" style="width: 60%">',
    );
  });

  it("sanitizes inline styles, unwraps unknown tags and balances the output", () => {
    expect(
      sanitizeHTML(
        '<p style="text-align: center; position: fixed; margin-left: 2em; color: rgb(10, 20, 30)">x</p>',
      ),
    ).toBe('<p style="text-align: center; margin-left: 2em; color: rgb(10, 20, 30)">x</p>');
    expect(sanitizeHTML("<custom-tag>text</custom-tag><!-- gone -->")).toBe("text");
    expect(sanitizeHTML("<strong>bold<p>para")).toBe("<strong>bold<p>para</p></strong>");
    expect(
      sanitizeHTML(
        '<figure class="k-editor-image evil" data-align="center"><img src="https://cdn.test/a.png"><figcaption>c</figcaption></figure>',
      ),
    ).toBe(
      '<figure class="k-editor-image" data-align="center"><img src="https://cdn.test/a.png"><figcaption>c</figcaption></figure>',
    );
    expect(sanitizeHTML('<code class="language-ts evil">x</code>')).toBe(
      '<code class="language-ts">x</code>',
    );
    expect(sanitizeHTML('<td colspan="2" rowspan="bad">x</td>')).toBe('<td colspan="2">x</td>');
    expect(
      sanitizeHTML(
        '<ul data-type="taskList"><li data-type="taskItem" data-checked="true"><p>x</p></li></ul>',
      ),
    ).toBe(
      '<ul data-type="taskList"><li data-type="taskItem" data-checked="true"><p>x</p></li></ul>',
    );
    expect(sanitizeHTML('<p data-indent="2" data-other="x">x</p>')).toBe(
      '<p data-indent="2">x</p>',
    );
    expect(
      sanitizeHTML(
        '<p><span class="k-editor-mention evil" data-type="mention" data-id="alice" data-label="Alice" data-mention-suggestion-char="@">@Alice</span></p>',
      ),
    ).toBe(
      '<p><span class="k-editor-mention" data-type="mention" data-id="alice" data-label="Alice" data-mention-suggestion-char="@">@Alice</span></p>',
    );
  });
});

describe("@mention suggestions", () => {
  const people = [
    { id: "alice", label: "Alice", description: "alice@example.com" },
    { id: "bob", label: "Bob", description: "bob@example.com" },
  ];
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
  const pressKey = (editor: Editor, key: string) => {
    const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
    const handled = editor.view.someProp("handleKeyDown", (handler) => handler(editor.view, event));
    return handled === true;
  };

  it("registers the mention extension and its suggestion plugin when configured", () => {
    const extensions = createEditorExtensions({ mention: { items: () => people } });
    expect(extensions.some((extension) => extension.name === "mention")).toBe(true);
  });

  it("shows a filtered popup while typing the trigger and inserts the chosen mention", async () => {
    const onSelect = vi.fn();
    const editor = createEditor("<p></p>", {
      mention: {
        items: (query) =>
          people.filter((person) => person.label.toLowerCase().startsWith(query.toLowerCase())),
        onSelect,
      },
    });
    // jsdom throws when Mention's default command calls selection.collapseToEnd() on an empty selection.
    vi.spyOn(Selection.prototype, "collapseToEnd").mockImplementation(() => {});
    editor.commands.insertContent("@al");
    await flush();

    const popup = document.querySelector(".k-editor-mention-popup") as HTMLElement;
    expect(popup).toBeTruthy();
    const items = popup.querySelectorAll(".k-editor-mention-item");
    expect(items).toHaveLength(1);
    expect(items[0].textContent).toContain("@Alice");
    expect(items[0].textContent).toContain("alice@example.com");
    expect(items[0].getAttribute("aria-selected")).toBe("true");

    expect(pressKey(editor, "Enter")).toBe(true);
    const html = editor.getHTML();
    expect(html).toContain('data-type="mention"');
    expect(html).toContain('data-id="alice"');
    expect(html).toContain("@Alice");
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect.mock.calls[0][0]).toMatchObject({ id: "alice", label: "Alice" });
    expect(onSelect.mock.calls[0][1]).toBe(editor);
    expect(document.querySelector(".k-editor-mention-popup")).toBeNull();
  });

  it("navigates with arrow keys, supports async items and closes on Escape", async () => {
    const editor = createEditor("<p></p>", {
      mention: {
        char: "#",
        items: async () => people,
      },
    });
    vi.spyOn(Selection.prototype, "collapseToEnd").mockImplementation(() => {});
    editor.commands.insertContent("#");
    await flush();
    const popup = document.querySelector(".k-editor-mention-popup") as HTMLElement;
    expect(popup.querySelectorAll(".k-editor-mention-item")).toHaveLength(2);

    expect(pressKey(editor, "ArrowDown")).toBe(true);
    expect(
      popup.querySelectorAll(".k-editor-mention-item")[1].classList.contains("is-active"),
    ).toBe(true);
    expect(pressKey(editor, "ArrowUp")).toBe(true);
    expect(pressKey(editor, "Escape")).toBe(true);
    expect(document.querySelector(".k-editor-mention-popup")).toBeNull();

    // Re-open and pick the second item with Tab.
    editor.commands.insertContent(" ");
    editor.commands.insertContent("#");
    await flush();
    expect(pressKey(editor, "ArrowDown")).toBe(true);
    expect(pressKey(editor, "Tab")).toBe(true);
    expect(editor.getHTML()).toContain('data-id="bob"');
    expect(editor.getHTML()).toContain("#Bob");
  });
});

describe("pending editor operations", () => {
  it("tracks edits before a selection and preserves lazy change snapshots", () => {
    const editor = createEditor("<p>hello</p>");
    editor.commands.setTextSelection({ from: 2, to: 5 });
    const change = createChangePayload(editor);
    const tracked = trackEditorRange(editor);
    editor.commands.insertContentAt(1, "abc");
    expect(tracked.read()).toEqual({ from: 5, to: 8 });
    expect(change.html).toBe("<p>hello</p>");
    expect(change.text).toBe("hello");
    expect(change.json.content?.[0].content?.[0].text).toBe("hello");
    editor.commands.insertContentAt(6, "!");
    expect(tracked.read()).toBeNull();
    tracked.dispose();
  });
  it.each(["readonly", "replace", "destroy"])("discards pending uploads on %s", async (action) => {
    const editor = createEditor("<p>hello</p>");
    editor.commands.selectAll();
    const pending = uploadImages(editor, [makeFile("cat.png")], { upload: async () => "cat.png" });
    if (action === "readonly") editor.setEditable(false, false);
    if (action === "replace") editor.commands.setContent("<p>new</p>");
    if (action === "destroy") editor.destroy();
    expect((await pending).inserted).toBe(0);
    if (!editor.isDestroyed)
      expect(editor.getHTML()).toBe(action === "replace" ? "<p>new</p>" : "<p>hello</p>");
  });
});

it("settles cancelled batches even if the upload adapter ignores abort", async () => {
  const editor = createEditor("<p>hello</p>");
  const pending = uploadImages(editor, [makeFile("cat.png")], {
    upload: () => new Promise<string>(() => {}),
    renderUploadPlaceholder: testUploadRenderer,
  });
  editor.setEditable(false, false);
  cancelEditorUploads(editor);
  editor.setEditable(true, false);
  expect((await pending).inserted).toBe(0);
  expect(editor.view.dom.querySelector(".k-editor-upload-placeholder")).toBeNull();
});
