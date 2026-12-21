import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import type { Extensions } from "@tiptap/core";
import {
  Button,
  Popup, Form,
  ColorPickerPanel,
  Input,
  Select,
  Slider,
  TextArea,
  Tooltip,
  Upload,
} from "react-kui";
import { renderMentionPopup, renderUploadPlaceholder } from "./ui-renderers";
import {
  applyAIResult,
  applyColor,
  applyFullscreen,
  applyLink,

  bindImageUploadEvents,
  copyCodeBlock,
  createAIRequest,
  createEditorExtensions,
  DEFAULT_IMAGE_ACCEPT,
  cancelEditorUploads,
  createChangePayload,
  trackEditorRange,
  isColorPanelTarget,
  isColorEdit,
  getCharacterCount,
  getCodeBlockInfo,
  getCodeLanguageOptions,
  getColorState, serializeContent,
  mountEditorTools, getDefaultToolbar, observeToolbar, createColorHistory, type EditorPreset,
  getImageWidthPercent,
  getLinkDraft,
  getLinkInfo,

  getSelectedImageInfo,
  getTableInfo,
  getToolbarItemState,
  IMAGE_ALIGNMENTS,
  IMAGE_MAX_WIDTH_PERCENT,
  IMAGE_MIN_WIDTH_PERCENT,
  removeEmptyTextStyle,
  removeSelectedImage,
  resolveLocale,
  resolveToolbar,
  resolveUploadLabels,
  setCodeBlockLanguage,
  shouldExitFullscreen,
  submitLink,
  tableActions,

  updateSelectedImage,
  uploadImages,
  type ColorPanelKind,
  type Editor,
  type EditorAIOptions,
  type EditorChangePayload,
  type EditorCollabOptions,
  type EditorHighlighter,
  type EditorImageUploadHandler,
  type EditorMentionOptions,
  type EditorLocaleInput,
  type EditorOutputFormat,
  type EditorUploadError,
  type JSONContent,
  type KEditorHandle,
  type ToolbarContext,
  type ToolbarEntry,
  type ToolbarItemDescriptor,
} from "@kui-editor/core";
import "@kui-editor/core/style.css";
import { resolveToolbarIconPaths } from "./icons";

export interface KEditorProps {
  /** Controlled value. Format follows `format` (html string by default). */
  value?: string | JSONContent;
  /** Format of the value passed to `onChange`. Defaults to "html". */
  format?: EditorOutputFormat;
  /** Placeholder text. Changing it later rebuilds the editor instance. */
  placeholder?: string;
  id?:string;
  "aria-invalid"?:boolean;
  "aria-describedby"?:string;
  "aria-labelledby"?:string;
  "aria-required"?:boolean;
  readOnly?: boolean;
  disabled?: boolean;
  /** Character limit, enforced by the shared CharacterCount extension. Changing it rebuilds. */
  maxLength?: number;
  /**
   * Toolbar items in display order, or `false` to hide the toolbar.
   * Accepts built-in item names and `CustomToolbarItem` objects in any mix.
   */
  toolbar?: ToolbarEntry[] | false;
  preset?: EditorPreset;
  bubbleMenu?: boolean | ToolbarEntry[];
  slashCommand?: boolean;
  sticky?: boolean;
  /** Show the footer character counter. Automatically shown when `maxLength` is set. */
  showCount?: boolean;
  locale?: EditorLocaleInput;
  autofocus?: boolean;
  /** Set to false for SSR (Next.js); defaults to true in the browser. */
  immediatelyRender?: boolean;
  /** Force a color scheme for this editor. Omit to follow kui's `[theme-mode="dark"]`. */
  theme?: "light" | "dark";
  /**
   * Extra TipTap extensions appended after the built-in preset (custom nodes, marks, plugins).
   * Rebuilding on change compares the extension instances, so memoize inline arrays.
   */
  extensions?: Extensions;
  /** Enable Yjs collaboration (Collaboration + CollaborationCaret). Rebuilds when changed. */
  collab?: EditorCollabOptions;
  /** AI writing adapter. Enables the AI toolbar item and panel when provided. */
  ai?: EditorAIOptions;
  /**
   * @mention configuration. Typing the trigger character opens a suggestion popup fed by
   * `items(query)`; changing the trigger character rebuilds the editor instance.
   */
  mention?: EditorMentionOptions;
  /**
   * Custom link handler that replaces the built-in link panel.
   * Receives the editor and the href of the link at the current selection ("" when creating one).
   */
  requestLink?: (editor: Editor, currentHref: string) => void;
  /**
   * Image upload adapter. Configuring it enables the image toolbar item (in the default
   * layout), hidden file picking, and paste/drop image uploads.
   */
  upload?: EditorImageUploadHandler;
  /** Accept rule for picking and validating images, same syntax as kui Upload. Defaults to "image/*". */
  accept?: string;
  /** Per-file size limit in KB, same unit as kui Upload's `maxSize`. */
  maxSize?: number;
  /** Allow handling several images from one pick/paste/drop. Defaults to true. */
  multiple?: boolean;
  /**
   * Custom syntax highlighter for code blocks. Omit for the built-in tokenizer.
   * Changing it later rebuilds the editor instance.
   */
  highlight?: EditorHighlighter;
  /**
   * Markdown input shortcuts (`# `, `**bold**`, `[text](url)`, `++underline++`, ...) and
   * Markdown paste conversions. Changing it later rebuilds the editor instance. Defaults to true.
   */
  markdownShortcuts?: boolean;
  /** Clean external HTML pastes through the shared sanitizer. Changing it rebuilds. Defaults to true. */
  pasteClean?: boolean;
  /** Called for each rejected or failed image file; other files in the same batch still upload. */
  onUploadError?: (error: EditorUploadError) => void;
  onChange?: (value: string | JSONContent, payload: EditorChangePayload) => void;
  onFocus?: (event: FocusEvent) => void;
  onBlur?: (event: FocusEvent) => void;
  onReady?: (editor: Editor) => void;
  className?: string;
  style?: CSSProperties;
}

interface LinkPanelState {
  href: string;
  text: string;
  anchor: HTMLElement;
  canRemove: boolean;
}

interface ColorPanelState {
  kind: ColorPanelKind;
  anchor: HTMLElement;
  current: string | null;
}

interface AIPanelState {
  prompt: string;
  anchor: HTMLElement;
  status: "idle" | "loading" | "error";
  error?: string;
}

const contentEquals = (
  a: string | JSONContent | undefined,
  b: string | JSONContent | undefined,
): boolean => {
  if (a === b) return true;
  if (typeof a === "string" || typeof b === "string") return false;
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
};

const emptyDoc = (): JSONContent => ({ type: "doc", content: [{ type: "paragraph" }] });

// Stable identity tokens for arbitrary extension / Yjs objects used in the rebuild signature.
const identityIds = new WeakMap<object, number>();
let identitySeq = 0;
const idOf = (value: unknown): string => {
  if (value === null || value === undefined) return "";
  if (typeof value === "function" || typeof value === "object") {
    const key = value as object;
    let id = identityIds.get(key);
    if (id === undefined) {
      id = ++identitySeq;
      identityIds.set(key, id);
    }
    return String(id);
  }
  return String(value);
};

const EditorControl = forwardRef<KEditorHandle, KEditorProps>(function KEditor(props, ref) {
  const {
    readOnly = false,
    disabled = false,
    maxLength,
    toolbar,
    showCount = false,
    autofocus = false,
    immediatelyRender,
    upload,
    highlight,
    markdownShortcuts = true,
    pasteClean = true,
    accept,
    multiple = true,
    extensions: extraExtensions,
    collab,
    ai,
    mention,
    theme,
    className,
    style,
  } = props;

  const history=useMemo(createColorHistory,[]);
  const latest = useRef(props);
  latest.current = props;
  const mentionRef = useRef(props.mention);
  mentionRef.current = props.mention;

  const locale = resolveLocale(props.locale);
  const placeholderText = props.placeholder ?? locale.placeholder;
  const initialContentRef = useRef<string | JSONContent>(props.value ?? "");
  // Latest document value, read when the editor is rebuilt so content survives option changes.
  const currentContentRef = useRef<string | JSONContent | null>(null);
  const lastEmittedRef = useRef<string | JSONContent | undefined>(undefined);

  const rootRef = useRef<HTMLDivElement>(null);
  const panelElRef = useRef<HTMLDivElement>(null);
  const colorPanelElRef = useRef<HTMLDivElement>(null);
  // Set while the color panel applies a color itself; that document change must not close the panel.
  const applyingColorRef = useRef(false);
  const aiPanelElRef = useRef<HTMLDivElement>(null);
  const [uploadPickerKey, setUploadPickerKey] = useState(0);
  const [linkPanel, setLinkPanel] = useState<LinkPanelState | null>(null);
  const linkPanelRef = useRef<LinkPanelState | null>(null);
  linkPanelRef.current = linkPanel;
  const panelOpen = linkPanel !== null;
  const [colorPanel, setColorPanel] = useState<ColorPanelState | null>(null);
  const colorPanelRefState = useRef<ColorPanelState | null>(null);
  colorPanelRefState.current = colorPanel;
  const colorPanelOpen = colorPanel !== null;
  const [aiPanel, setAiPanel] = useState<AIPanelState | null>(null);
  const aiPanelRef = useRef<AIPanelState | null>(null);
  aiPanelRef.current = aiPanel;
  const aiPanelOpen = aiPanel !== null;
  const aiControllerRef = useRef<AbortController | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Options read only when the editor is created; when this signature changes the hook
  // rebuilds the editor instance (preserving content via currentContentRef).
  const rebuildSignature = [

    idOf(highlight),
    markdownShortcuts ? "1" : "0",
    pasteClean ? "1" : "0",
    extraExtensions ? extraExtensions.map((extension) => idOf(extension)).join(",") : "-",
    collab ? idOf(collab.document) : "-",
    collab?.field ?? "",
    collab?.awareness ? idOf(collab.awareness) : "",
    collab?.user?.name ?? "",
    collab?.user?.color ?? "",
    mention ? (mention.char ?? "@") : "-",
  ].join("|");

  const extensions = useMemo(
    () =>
      createEditorExtensions({
        runtime: () => ({placeholder: latest.current.placeholder ?? resolveLocale(latest.current.locale).placeholder, maxLength: latest.current.maxLength}),
        placeholder: placeholderText,
        maxLength,
        highlighter: highlight,
        markdownShortcuts,
        pasteClean,
        extensions: extraExtensions,
        collab,
        renderMentionPopup,
        mention: mention
          ? {
              char: mention.char,
              items: (query) => mentionRef.current?.items(query) ?? [],
              onSelect: (item, current) => mentionRef.current?.onSelect?.(item, current),
            }
          : undefined,
      }),
    // Every value read above is represented in rebuildSignature.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rebuildSignature],
  );

  const emitChange = useCallback((current: Editor) => {
    const p = latest.current;
    const payload = createChangePayload(current);
    const value = p.format==="markdown"?current.getMarkdown():p.format === "json" ? payload.json : payload.html;
    lastEmittedRef.current = value;
    currentContentRef.current = value;
    p.onChange?.(value, payload);
  }, []);

  const onUpdate = useCallback(
    ({ editor: current }: { editor: Editor }) => emitChange(current),
    [emitChange],
  );
  const onTransaction = useCallback(
    ({ transaction }: { transaction: { docChanged: boolean; selectionSet: boolean } }) => {
      // Only document/selection changes make the open link / color panels stale.
      // Focus/blur meta transactions (e.g. when the panel takes focus) must not close them.
      if (!transaction.docChanged && !transaction.selectionSet) return;
      if (linkPanelRef.current) {
        linkPanelRef.current = null;
        setLinkPanel(null);
      }
      if (!applyingColorRef.current) {
        colorPanelRefState.current = null;
        setColorPanel(null);
      }
    },
    [],
  );
  const onBaseFocus = useCallback(({ event }: { event: FocusEvent }) => {
    latest.current.onFocus?.(event);
  }, []);
  const onBaseBlur = useCallback(({ event }: { event: FocusEvent }) => {
    latest.current.onBlur?.(event);
  }, []);
  const onCreate = useCallback(({ editor: current }: { editor: Editor }) => {
    latest.current.onReady?.(current);
  }, []);

  const editor = useEditor(
    {
      extensions,
      contentType:props.format==="markdown" && typeof(currentContentRef.current??initialContentRef.current)==="string"?"markdown":undefined,
      content: currentContentRef.current ?? initialContentRef.current,
      editable: !(readOnly || disabled),
      enableInputRules: markdownShortcuts,
      enablePasteRules: markdownShortcuts,
      autofocus: autofocus ? "end" : false,
      immediatelyRender: immediatelyRender ?? typeof window !== "undefined",
      shouldRerenderOnTransaction: true,
      onUpdate,
      onTransaction,
      onFocus: onBaseFocus,
      onBlur: onBaseBlur,
      onCreate,
    },
    [rebuildSignature],
  );

  useEffect(
    () => () => {
      aiControllerRef.current?.abort();
      if (editor && !editor.isDestroyed) cancelEditorUploads(editor);
    },
    [editor],
  );

  // Close transient panels and abort pending AI work when the editor instance is rebuilt.
  useEffect(() => {
    linkPanelRef.current = null;
    setLinkPanel(null);
    setColorPanel(null);
    aiPanelRef.current = null;
    setAiPanel(null);
    if (aiControllerRef.current) {
      aiControllerRef.current.abort();
      aiControllerRef.current = null;
    }
  }, [editor]);

  const editorRef = useRef<Editor | null>(null);
  editorRef.current = editor ?? null;

  useEffect(() => {
    if (editor && !editor.isDestroyed) editor.view.updateState(editor.state);
  }, [editor, placeholderText]);
  const editable = !(readOnly || disabled);
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    editor.setEditable(editable, false);
    if (!editable) {
      cancelEditorUploads(editor);
      aiControllerRef.current?.abort();
      aiPanelRef.current = null;
      linkPanelRef.current = null;
      colorPanelRefState.current = null;
      setAiPanel(null);
      setLinkPanel(null);
      setColorPanel(null);
    }
  }, [editor, editable]);

  const toggleFullscreen = useCallback(() => {
    setFullscreen((value) => !value);
  }, []);

  // Sync the root class / body scroll lock; the cleanup also unlocks on unmount.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    applyFullscreen(root, fullscreen);
    return () => applyFullscreen(root, false);
  }, [fullscreen]);

  // Escape closes color / AI panels first, otherwise exits fullscreen.
  useEffect(() => {
    if (!fullscreen && !colorPanelOpen && !aiPanelOpen) return;
    const handleKeydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (colorPanelRefState.current) {
          event.preventDefault();
          colorPanelRefState.current = null;
          setColorPanel(null);
          editor?.commands.focus();
          return;
        }
        if (aiPanelRef.current) {
          event.preventDefault();
          if (aiControllerRef.current) {
            aiControllerRef.current.abort();
            aiControllerRef.current = null;
          }
          aiPanelRef.current = null;
          setAiPanel(null);
          editor?.commands.focus();
          return;
        }
      }
      if (!fullscreen || !shouldExitFullscreen(event, true)) return;
      event.preventDefault();
      setFullscreen(false);
    };
    document.addEventListener("keydown", handleKeydown);
    return () => document.removeEventListener("keydown", handleKeydown);
  }, [fullscreen, colorPanelOpen, aiPanelOpen, editor]);

  // Intercept image paste/drop on the editor root (capture phase, before ProseMirror).
  useEffect(() => {
    const root = rootRef.current;
    if (!root || !editor) return;
    return bindImageUploadEvents(
      root,
      () => editor,
      () => {
        const p = latest.current;
        if (!p.upload) return undefined;
        return {
          upload: p.upload,
          accept: p.accept,
          maxSize: p.maxSize,
          multiple: p.multiple,
          labels: resolveUploadLabels(resolveLocale(p.locale)),
          renderUploadPlaceholder,
          onError: (error) => latest.current.onUploadError?.(error),
        };
      },
    );
  }, [editor]);

  // Controlled value sync: skip reading the document when the value is the one we just
  // emitted (the common controlled round trip).
  useEffect(() => {
    // Under StrictMode (or a fast remount) the editor instance from the previous
    // effect pass may already be destroyed by the time this effect runs; calling
    // getHTML()/getJSON() on it throws because its schema has been cleared.
    if (!editor || editor.isDestroyed) return;
    const p = latest.current;
    if (p.value === undefined) return;
    if (p.value === lastEmittedRef.current) return;
    const currentValue = serializeContent(editor,p.format);
    if (contentEquals(p.value, currentValue)) {
      lastEmittedRef.current = p.value;
      currentContentRef.current = p.value;
      return;
    }
    editor.commands.setContent(p.value, { emitUpdate: false,contentType:typeof p.value==="string" && p.format==="markdown"?"markdown":undefined });
    lastEmittedRef.current = p.value;
    currentContentRef.current = p.value;
  }, [editor, props.value, props.format]);

  const closeLinkPanel = useCallback(
    (refocusEditor = false) => {
      if (linkPanelRef.current) {
        linkPanelRef.current = null;
        setLinkPanel(null);
      }
      if (refocusEditor) editor?.commands.focus();
    },
    [editor],
  );

  const openLinkPanel = useCallback(
    (current: Editor, anchor: HTMLElement) => {
      if (linkPanelRef.current) {
        closeLinkPanel(true);
        return;
      }
      const root = rootRef.current;
      if (!root) return;
      colorPanelRefState.current = null;
      setColorPanel(null);
      const panel: LinkPanelState = {
        ...getLinkDraft(current),
        anchor,
        canRemove: !!getLinkInfo(current),
      };
      linkPanelRef.current = panel;
      setLinkPanel(panel);
    },
    [closeLinkPanel],
  );

  const requestLink = useCallback(
    (current: Editor, anchor?: HTMLElement) => {
      const p = latest.current;
      const currentHref = (current.getAttributes("link").href as string | undefined) ?? "";
      if (p.requestLink) {
        p.requestLink(current, currentHref);
        return;
      }
      if (anchor) openLinkPanel(current, anchor);
    },
    [openLinkPanel],
  );

  const requestImage = useCallback(() => {
    const input = rootRef.current?.querySelector<HTMLInputElement>(
      ".k-editor-file-upload input[type='file']",
    );
    if (!input) return;
    input.value = "";
    input.click();
  }, []);

  // -------------------------------------------------------------------------
  // Color palette
  // -------------------------------------------------------------------------
  const closeColorPanel = useCallback(
    (refocusEditor = false) => {
      if (colorPanelRefState.current) {
        colorPanelRefState.current = null;
        setColorPanel(null);
      }
      if (refocusEditor) editor?.commands.focus();
    },
    [editor],
  );

  const openColorPanel = useCallback(
    (kind: ColorPanelKind, current: Editor, anchor: HTMLElement) => {
      if (colorPanelRefState.current?.kind === kind) {
        closeColorPanel(true);
        return;
      }
      const root = rootRef.current;
      if (!root) return;
      linkPanelRef.current = null;
      setLinkPanel(null);
      const state = getColorState(current);
      const panel: ColorPanelState = {
        kind,
        anchor,
        current: (kind === "text" ? state.text : state.background) ?? history.last(kind) ?? null,
      };
      colorPanelRefState.current = panel;
      setColorPanel(panel);
    },
    [closeColorPanel],
  );

  const applyPanelColor = useCallback(
    (color: string | null, close: boolean) => {
      const panel = colorPanelRefState.current;
      const current = editor && !editor.isDestroyed ? editor : null;
      if (!panel || !current || !current.isEditable) return;
      applyingColorRef.current = true;
      try {
        if(color) history.remember(panel.kind,color);
        applyColor(current, panel.kind, color, { focus: close });
        if (!color) removeEmptyTextStyle(current);
      } finally {
        applyingColorRef.current = false;
      }
      if (close) {
        colorPanelRefState.current = null;
        setColorPanel(null);
        current.commands.focus();
      } else {
        const next = { ...panel, current: color };
        colorPanelRefState.current = next;
        setColorPanel(next);
      }
    },
    [editor],
  );

  const chooseColor = useCallback(
    (color: string | null) => applyPanelColor(color, true),
    [applyPanelColor],
  );

  // -------------------------------------------------------------------------
  // AI panel
  // -------------------------------------------------------------------------
  const closeAIPanel = useCallback(
    (refocusEditor = false) => {
      if (aiControllerRef.current) {
        aiControllerRef.current.abort();
        aiControllerRef.current = null;
      }
      if (aiPanelRef.current) {
        aiPanelRef.current = null;
        setAiPanel(null);
      }
      if (refocusEditor) editor?.commands.focus();
    },
    [editor],
  );

  const openAIPanel = useCallback(
    (_current: Editor, anchor: HTMLElement) => {
      if (aiPanelRef.current) {
        closeAIPanel(true);
        return;
      }
      if (!latest.current.ai) return;
      const root = rootRef.current;
      if (!root) return;
      linkPanelRef.current = null;
      setLinkPanel(null);
      colorPanelRefState.current = null;
      setColorPanel(null);
      const suite = resolveLocale(latest.current.locale);
      const panel: AIPanelState = {
        anchor,
        prompt: latest.current.ai.prompt ?? suite.aiPromptDefault,
        status: "idle",
      };
      aiPanelRef.current = panel;
      setAiPanel(panel);
    },
    [closeAIPanel],
  );

  const generateAI = useCallback(async () => {
    const panel = aiPanelRef.current;
    const current = editor && !editor.isDestroyed ? editor : null;
    const aiOptions = latest.current.ai;
    if (!panel || !current || !aiOptions || panel.status === "loading") return;
    const controller = new AbortController();
    aiControllerRef.current = controller;
    const tracked = trackEditorRange(current);
    controller.signal.addEventListener("abort", tracked.dispose, { once: true });
    const prepared = createAIRequest(current, panel.prompt.trim(), controller.signal);
    const loading: AIPanelState = { ...panel, status: "loading", error: undefined };
    aiPanelRef.current = loading;
    setAiPanel(loading);
    try {
      const result = await aiOptions.write(prepared.request);
      if (controller.signal.aborted || editorRef.current !== current || !aiPanelRef.current) return;
      if (typeof result !== "string" || !result.trim()) {
        const failed: AIPanelState = {
          ...aiPanelRef.current,
          status: "error",
          error: resolveLocale(latest.current.locale).aiFailed,
        };
        aiPanelRef.current = failed;
        setAiPanel(failed);
        return;
      }
      const range = tracked.read();
      if (range && applyAIResult(current, range, result)) {
        aiControllerRef.current = null;
        aiPanelRef.current = null;
        setAiPanel(null);
      } else {
        const failed: AIPanelState = {
          ...aiPanelRef.current,
          status: "error",
          error: resolveLocale(latest.current.locale).aiFailed,
        };
        aiPanelRef.current = failed;
        setAiPanel(failed);
      }
    } catch (error) {
      if (controller.signal.aborted || editorRef.current !== current) return;
      if (!aiPanelRef.current) return;
      const message =
        error instanceof Error && error.message
          ? error.message
          : resolveLocale(latest.current.locale).aiFailed;
      const failed: AIPanelState = { ...aiPanelRef.current, status: "error", error: message };
      aiPanelRef.current = failed;
      setAiPanel(failed);
    } finally {
      tracked.dispose();
      if (aiControllerRef.current === controller) aiControllerRef.current = null;
    }
  }, [editor]);

  const toolbarContextFor = useCallback(
    (anchor: HTMLElement): ToolbarContext => ({
      requestLink: (current) => requestLink(current, anchor),
      requestImage,
      toggleFullscreen,
      openPalette: (kind, current) => openColorPanel(kind, current, anchor),
      requestAI: (current) => openAIPanel(current, anchor),
    }),
    [requestLink, requestImage, toggleFullscreen, openColorPanel, openAIPanel],
  );

  const runToolbarItem = useCallback(
    (item: ToolbarItemDescriptor, eventOrAnchor?: ReactMouseEvent<HTMLElement> | HTMLElement) => {
      if (!editor || editor.isDestroyed) return;
      let anchor: HTMLElement | null = null;
      if (eventOrAnchor instanceof HTMLElement) anchor = eventOrAnchor;
      else if (eventOrAnchor) {
        const target = eventOrAnchor.currentTarget;
        if (target instanceof HTMLElement) anchor = target;
      }
      if (!anchor && rootRef.current) {
        anchor = rootRef.current.querySelector<HTMLElement>(`[data-item="${item.name}"]`);
      }
      item.run(editor, toolbarContextFor(anchor ?? rootRef.current ?? document.body));
    },
    [editor, toolbarContextFor],
  );

  // kui Upload only acts as the picker for the hidden file input: every selected file is
  // intercepted before upload (returning false skips its own XHR pipeline) and handed to the
  // editor's upload adapter; bumping the key remounts Upload so stale hidden state is cleared.
  const handleUploadBefore = useCallback((_item: unknown, file: File) => {
    setUploadPickerKey((key) => key + 1);
    const current = editorRef.current;
    const p = latest.current;
    if (!current || !p.upload) return false;
    void uploadImages(current, [file], {
      upload: p.upload,
      accept: p.accept,
      maxSize: p.maxSize,
      multiple: p.multiple,
      labels: resolveUploadLabels(resolveLocale(p.locale)),
      renderUploadPlaceholder,
      onError: (error) => latest.current.onUploadError?.(error),
    });
    return false;
  }, []);

  // Focus and select the URL input whenever the panel transitions from closed to open.
  useEffect(() => {
    if (!panelOpen) return;
    const input = panelElRef.current?.querySelector<HTMLInputElement>('[data-field="href"]');
    input?.focus();
    input?.select();
  }, [panelOpen]);

  useEffect(() => {
    if (!colorPanelOpen) return;
    colorPanelElRef.current?.focus();
  }, [colorPanelOpen]);

  useEffect(() => {
    if (!aiPanelOpen) return;
    const textarea = aiPanelElRef.current?.querySelector<HTMLTextAreaElement>("textarea");
    textarea?.focus();
    textarea?.select();
  }, [aiPanelOpen]);

  // Close panels on any mousedown outside the panel or its trigger.
  useEffect(() => {
    if (!panelOpen && !colorPanelOpen && !aiPanelOpen) return;
    const handleMousedown = (event: MouseEvent) => {
      const target = event.target as Element | null;
      const closest = (selector: string) =>
        target && typeof target.closest === "function" ? target.closest(selector) : null;
      if (
        linkPanelRef.current &&
        !closest(".k-editor-link-panel") &&
        !closest('[data-item="link"]')
      ) {
        closeLinkPanel();
      }
      if (
        colorPanelRefState.current &&
        !isColorPanelTarget(colorPanelElRef.current, target) &&
        !closest('[data-item="textColor"]') &&
        !closest('[data-item="backgroundColor"]')
      ) {
        closeColorPanel();
      }
      if (aiPanelRef.current && !closest(".k-editor-ai-panel") && !closest('[data-item="ai"]')) {
        closeAIPanel();
      }
    };
    document.addEventListener("mousedown", handleMousedown);
    return () => document.removeEventListener("mousedown", handleMousedown);
  }, [panelOpen, colorPanelOpen, aiPanelOpen, closeLinkPanel, closeColorPanel, closeAIPanel]);

  // Copy code feedback timer cleanup.
  useEffect(
    () => () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    },
    [],
  );

  const handleCopyCode = useCallback(async () => {
    const current = editor && !editor.isDestroyed ? editor : null;
    if (!current) return;
    const ok = await copyCodeBlock(current);
    setCopyState(ok ? "copied" : "failed");
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopyState("idle"), 1600);
  }, [editor]);

  const updatePanel = useCallback((patch: Partial<LinkPanelState>) => {
    setLinkPanel((current) => {
      if (!current) return current;
      const next = { ...current, ...patch };
      linkPanelRef.current = next;
      return next;
    });
  }, []);

  const submitLinkPanel = useCallback(() => {
    const panel = linkPanelRef.current;
    if (!panel || !editor) return;
    const result = submitLink(editor, { href: panel.href, text: panel.text });
    if (result === "invalid") {
      const input = panelElRef.current?.querySelector<HTMLInputElement>('[data-field="href"]');
      input?.focus();
      return;
    }
    closeLinkPanel();
  }, [editor, closeLinkPanel]);

  const removeLinkFromPanel = useCallback(() => {
    if (editor) applyLink(editor, null);
    closeLinkPanel();
  }, [editor, closeLinkPanel]);

  const onPanelKeydown = useCallback(
    (event: ReactKeyboardEvent<HTMLDivElement>) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        closeLinkPanel(true);
        return;
      }
      const target = event.target as HTMLElement | null;
      if (event.key === "Enter" && target?.tagName === "INPUT") {
        event.preventDefault();
        submitLinkPanel();
      }
    },
    [closeLinkPanel, submitLinkPanel],
  );

  const onAIPanelKeydown = useCallback(
    (event: ReactKeyboardEvent<HTMLDivElement>) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        closeAIPanel(true);
        return;
      }
      if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        void generateAI();
      }
    },
    [closeAIPanel, generateAI],
  );

  useImperativeHandle(
    ref,
    (): KEditorHandle => ({
      focus: (position) => {
        if (position === undefined) editor?.commands.focus();
        else editor?.commands.focus(position);
      },
      blur: () => {
        editor?.commands.blur();
      },
      clear: () => {
        editor?.commands.clearContent();
      },
      getMarkdown:()=>editor?.getMarkdown()??"",
      getHTML: () => editor?.getHTML() ?? "",
      getJSON: () => editor?.getJSON() ?? emptyDoc(),
      getText: () => editor?.getText() ?? "",
      getCharacterCount: () => (editor ? getCharacterCount(editor) : 0),
      setContent: (value, _format = latest.current.format) => {
        if (!editor) return;
        editor.commands.setContent(value, { emitUpdate: false,contentType:typeof value==="string" && _format==="markdown"?"markdown":undefined });
        emitChange(editor);
      },
      isEmpty: () => editor?.isEmpty ?? true,
      undo: () => {
        editor?.commands.undo();
      },
      redo: () => {
        editor?.commands.redo();
      },
      get editor() {
        return editor ?? undefined;
      },
    }),
    [editor, emitChange],
  );

  useEffect(()=>observeToolbar(rootRef.current),[editor,toolbar,props.preset]);
  const toolsHost=useRef<HTMLDivElement>(null);
  useEffect(()=>{
   if(!editor||editor.isDestroyed||!toolsHost.current||!editable)return;
   return mountEditorTools(toolsHost.current,editor,locale,{full:props.preset==="full"&&toolbar===undefined,english:props.locale==="en-US",bubbleMenu:props.bubbleMenu,slashCommand:props.slashCommand},runToolbarItem)
  },[editor,editable,props.preset,toolbar,props.locale,props.bubbleMenu,props.slashCommand,runToolbarItem]);
  const groups = resolveToolbar(
    toolbar === undefined ? getDefaultToolbar({ preset:props.preset, imageUpload: !!upload, ai: !!ai }) : toolbar,
  );
  const tableInfo = editor && !editor.isDestroyed ? getTableInfo(editor) : null;
  const codeInfo = editor && !editor.isDestroyed ? getCodeBlockInfo(editor) : null;
  const imageInfo = editor && !editor.isDestroyed ? getSelectedImageInfo(editor) : null;
  const count = editor && !editor.isDestroyed ? getCharacterCount(editor) : 0;
  const limitReached = !!maxLength && count >= maxLength;
  const showFooter = showCount || !!maxLength;
  const rootClassName = [
    "k-editor",
    props.sticky ? "is-sticky" : "",
    disabled ? "is-disabled" : "",
    readOnly ? "is-readonly" : "",
    fullscreen ? "is-fullscreen" : "",
    theme === "dark" ? "is-dark" : "",
    theme === "light" ? "is-light" : "",
    className ?? "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      ref={rootRef}
      className={rootClassName}
      style={style}
      id={props.id} aria-invalid={props["aria-invalid"]} aria-describedby={props["aria-describedby"]} aria-labelledby={props["aria-labelledby"]} aria-required={props["aria-required"]}
      aria-disabled={disabled ? "true" : undefined}
    >
      {editor && groups.length > 0 && (
        <div className="k-editor-toolbar" role="toolbar" aria-label={locale.toolbar}>
          {groups.map((group) => (
            <div className="k-editor-toolbar-group" role="group" key={group.name}>
              {group.items.map((item) => {
                const state = getToolbarItemState(item, editor, { fullscreen });
                const label = item.custom
                  ? (item.label ?? item.name)
                  : locale[
                      state.active && item.activeLabelKey ? item.activeLabelKey : item.labelKey!
                    ];
                const icon = state.active && item.activeIcon ? item.activeIcon : item.icon;
                const itemDisabled =
                  state.disabled ||
                  disabled ||
                  (item.name === "image" && !upload) ||
                  (item.name === "ai" && !ai);
                const iconPaths = resolveToolbarIconPaths(icon, item.svgPath);
                return (
                  <Tooltip key={item.name} title={label}>
                    <Button
                      data-item={item.name}
                      type={state.active ? "primary" : "text"}
                      theme={state.active ? "plain" : undefined}
                      size="small"
                      icon={iconPaths.length > 0 ? iconPaths : undefined}
                      disabled={itemDisabled}
                      aria-label={label}
                      aria-pressed={item.isActive ? state.active : undefined}
                      className={`k-editor-toolbar-item${state.active ? " is-active" : ""}${
                        item.custom && item.label ? " has-label" : ""
                      }`}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={(event) => runToolbarItem(item, event)}
                    >
                      {item.custom && item.label ? (
                        <span className="k-editor-toolbar-label">{label}</span>
                      ) : null}
                    </Button>
                  </Tooltip>
                );
              })}
            </div>
          ))}
          <button type="button" className="k-editor-toolbar-item k-editor-more" hidden disabled={disabled} aria-label={locale.more} aria-expanded="false" onMouseDown={event=>event.preventDefault()}>•••</button>
        </div>
      )}
      {editor && tableInfo && editable && (
        <div className="k-editor-table-bar" role="toolbar" aria-label={locale.tableBar}>
          {tableActions.map((action) => {
            const label = locale[action.labelKey];
            const actionDisabled = action.isDisabled ? action.isDisabled(editor) : false;
            return (
              <Button
                key={action.name}
                size="small"
                type="text"
                data-table-action={action.name}
                className={`k-editor-table-action${action.danger ? " is-danger" : ""}`}
                title={label}
                aria-label={label}
                disabled={actionDisabled}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => action.run(editor)}
              >
                {label}
              </Button>
            );
          })}
        </div>
      )}
      {editor && codeInfo && editable && (
        <div className="k-editor-code-bar" role="toolbar" aria-label={locale.codeBar}>
          <span className="k-editor-code-label">{locale.codeLanguage}</span>
          <Select
            size="small"
            className="k-editor-code-language"
            data-code-language
            aria-label={locale.codeLanguage}
            value={codeInfo.language}
            options={getCodeLanguageOptions(codeInfo.language)}
            clearable={false}
            onChange={(value) => {
              setCodeBlockLanguage(editor, String(Array.isArray(value) ? value[0] : value));
            }}
          />
          <Button
            size="small"
            type="text"
            className={`k-editor-table-action k-editor-code-copy${
              copyState === "copied" ? " is-copied" : ""
            }`}
            data-code-action="copy"
            aria-live="polite"
            title={copyState === "copied" ? locale.codeCopied : locale.copyCode}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => void handleCopyCode()}
          >
            {copyState === "copied"
              ? locale.codeCopied
              : copyState === "failed"
                ? locale.copyFailed
                : locale.copyCode}
          </Button>
        </div>
      )}
      {editor && imageInfo && editable && (
        <div className="k-editor-image-bar" role="toolbar" aria-label={locale.imageBar}>
          {IMAGE_ALIGNMENTS.map((align) => {
            const label =
              align === "left"
                ? locale.alignLeft
                : align === "center"
                  ? locale.alignCenter
                  : locale.alignRight;
            const active = imageInfo.align === align;
            return (
              <Button
                key={align}
                size="small"
                type={active ? "primary" : "text"}
                theme={active ? "plain" : undefined}
                data-image-align={align}
                className={`k-editor-table-action${active ? " is-active" : ""}`}
                title={label}
                aria-label={label}
                aria-pressed={active}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => updateSelectedImage(editor, { align })}
              >
                {label}
              </Button>
            );
          })}
          <label className="k-editor-image-field">
            <span>{locale.imageWidth}</span>
            <Slider
              className="k-editor-image-range"
              data-image-width
              size="small"
              min={IMAGE_MIN_WIDTH_PERCENT}
              max={IMAGE_MAX_WIDTH_PERCENT}
              step={5}
              value={getImageWidthPercent(imageInfo)}
              aria-label={locale.imageWidth}
              onMouseDown={(event) => event.stopPropagation()}
              onChange={(value) => {
                updateSelectedImage(editor, {
                  width: `${Array.isArray(value) ? value[0] : value}%`,
                });
              }}
            />
            <span className="k-editor-image-value">{getImageWidthPercent(imageInfo)}%</span>
          </label>
          <Button
            size="small"
            type="text"
            className="k-editor-table-action"
            data-image-action="reset-width"
            disabled={!imageInfo.width}
            title={locale.imageResetWidth}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => updateSelectedImage(editor, { width: null })}
          >
            {locale.imageResetWidth}
          </Button>
          <label className="k-editor-image-field">
            <span>{locale.imageAlt}</span>
            <Input
              clearable={false}
              size="small"
              className="k-editor-image-input"
              data-image-alt
              value={imageInfo.alt ?? ""}
              placeholder={locale.imageAltPlaceholder}
              onChange={(value) => updateSelectedImage(editor, { alt: value })}
            />
          </label>
          <label className="k-editor-image-field">
            <span>{locale.imageCaption}</span>
            <Input
              clearable={false}
              size="small"
              className="k-editor-image-input"
              data-image-caption
              value={imageInfo.caption ?? ""}
              placeholder={locale.imageCaptionPlaceholder}
              onChange={(value) =>
                updateSelectedImage(editor, {
                  caption: value || null,
                })
              }
            />
          </label>
          <Button
            size="small"
            type="text"
            className="k-editor-table-action is-danger"
            data-image-action="remove"
            title={locale.imageDelete}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => removeSelectedImage(editor)}
          >
            {locale.imageDelete}
          </Button>
        </div>
      )}
      {upload && (
        <Upload
          key={uploadPickerKey}
          className="k-editor-file-upload"
          accept={accept ?? DEFAULT_IMAGE_ACCEPT}
          multiple={multiple}
          validateAccept={false}
          showUploadList={false}
          onBeforeUpload={handleUploadBefore}
        />
      )}
      {linkPanel && (
        <Popup open raw trigger="manual" placement="bottom-left" offset={4} closeOnOutsideClick={false} closeOnEscape={false} getPopupContainer={() => rootRef.current} target={{current:linkPanel.anchor}} onAfterOpen={()=>panelElRef.current?.querySelector<HTMLInputElement>('[data-field="href"]')?.focus()} overlay={<div
          ref={panelElRef}
          className="k-editor-link-panel"
          role="dialog"
          aria-label={locale.linkPanel}

          onKeyDown={onPanelKeydown}
        >
          <label className="k-editor-link-field">
            <span className="k-editor-link-label">{locale.linkUrl}</span>
            <Input
              clearable={false}
              size="small"
              className="k-editor-link-input"
              data-field="href"
              type="text"
              inputMode="url"
              value={linkPanel.href}
              placeholder={locale.linkUrlPlaceholder}
              onChange={(value) => updatePanel({ href: value })}
            />
          </label>
          <label className="k-editor-link-field">
            <span className="k-editor-link-label">{locale.linkText}</span>
            <Input
              clearable={false}
              size="small"
              className="k-editor-link-input"
              data-field="text"
              type="text"
              value={linkPanel.text}
              placeholder={locale.linkTextPlaceholder}
              onChange={(value) => updatePanel({ text: value })}
            />
          </label>
          <div className="k-editor-link-actions">
            <Button
              size="small"
              type="primary"
              className="k-editor-link-action is-primary"
              data-action="apply"
              onClick={submitLinkPanel}
            >
              {locale.linkApply}
            </Button>
            {linkPanel.canRemove && (
              <Button
                size="small"
                type="text"
                className="k-editor-link-action is-danger"
                data-action="remove"
                onClick={removeLinkFromPanel}
              >
                {locale.linkRemove}
              </Button>
            )}
            <Button
              size="small"
              className="k-editor-link-action"
              data-action="cancel"
              onClick={() => closeLinkPanel(true)}
            >
              {locale.linkCancel}
            </Button>
          </div>
        </div>} />
      )}
      {colorPanel && (
        <Popup open raw trigger="manual" placement="bottom-left" offset={4} closeOnOutsideClick={false} closeOnEscape={false} getPopupContainer={() => rootRef.current} target={{current:colorPanel.anchor}} overlay={<div
          ref={colorPanelElRef}
          className="k-editor-color-panel"
          role="dialog"
          aria-label={colorPanel.kind === "text" ? locale.textColor : locale.backgroundColor}
          tabIndex={-1}

          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              event.stopPropagation();
              closeColorPanel(true);
            }
          }}
        >
          <span className="k-editor-color-title">
            {colorPanel.kind === "text" ? locale.textColor : locale.backgroundColor}
          </span>
          <ColorPickerPanel
            value={colorPanel.current ?? "#000000"}
            presets={history.palette(colorPanel.kind)}

            disabledAlpha
            onChange={(color) =>
              isColorEdit(colorPanelElRef.current, color) && applyPanelColor(color, false)
            }
          />
          <div className="k-editor-color-footer">
            <Button
              size="small"
              data-color-action="clear"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => chooseColor(null)}
            >
              {locale.defaultColor}
            </Button>
            <Button
              size="small"
              type="primary"
              data-color-action="confirm"
              onClick={() => closeColorPanel(true)}
            >
              {locale.colorDone}
            </Button>
          </div>
        </div>} />
      )}
      {aiPanel && editor && (
        <Popup open raw trigger="manual" placement="bottom-left" offset={4} closeOnOutsideClick={false} closeOnEscape={false} getPopupContainer={() => rootRef.current} target={{current:aiPanel.anchor}} overlay={<div
          ref={aiPanelElRef}
          className="k-editor-link-panel k-editor-ai-panel"
          role="dialog"
          aria-label={locale.aiPanel}

          onKeyDown={onAIPanelKeydown}
        >
          <label className="k-editor-link-field">
            <span className="k-editor-link-label">{locale.aiPrompt}</span>
            <TextArea
              className="k-editor-ai-textarea"
              data-ai-prompt
              value={aiPanel.prompt}
              placeholder={locale.aiPromptPlaceholder}
              disabled={aiPanel.status === "loading"}
              onChange={(value) => {
                const next = { ...aiPanel, prompt: value };
                aiPanelRef.current = next;
                setAiPanel(next);
              }}
            />
          </label>
          {(aiPanel.status === "loading" || aiPanel.status === "error") && (
            <div
              className={`k-editor-ai-status${aiPanel.status === "error" ? " is-error" : ""}`}
              role={aiPanel.status === "error" ? "alert" : "status"}
              aria-live="polite"
            >
              {aiPanel.status === "loading" ? locale.aiLoading : (aiPanel.error ?? locale.aiFailed)}
            </div>
          )}
          <div className="k-editor-link-actions">
            <Button
              size="small"
              type="primary"
              className="k-editor-link-action is-primary"
              data-ai-action="generate"
              disabled={aiPanel.status === "loading" || !aiPanel.prompt.trim()}
              onClick={() => void generateAI()}
            >
              {locale.aiGenerate}
            </Button>
            <Button
              size="small"
              className="k-editor-link-action"
              data-ai-action="cancel"
              onClick={() => closeAIPanel(true)}
            >
              {locale.aiCancel}
            </Button>
          </div>
        </div>} />
      )}
      {editable && editor && <div className="k-editor-tools-host" ref={toolsHost}/> }
      <div className="k-editor-content">
        <EditorContent editor={editor} />
      </div>
      {showFooter && (
        <div className="k-editor-footer">
          <span className={`k-editor-count${limitReached ? " is-limit" : ""}`}>
            {count}
            {maxLength ? ` / ${maxLength}` : ` ${locale.characters}`}
          </span>
        </div>
      )}
    </div>
  );
});

// Older react-kui releases do not expose the external field adapter yet.
const formAdapter=Form as typeof Form & {createField?:(control:typeof EditorControl,options:{inherit:string[]})=>typeof EditorControl};
export const KEditor=formAdapter.createField?.(EditorControl,{inherit:["disabled","readOnly"]})??EditorControl;
