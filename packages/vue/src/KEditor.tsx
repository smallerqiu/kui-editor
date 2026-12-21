import { computed, defineComponent, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { Editor as VueTipTapEditor, EditorContent, useEditor } from "@tiptap/vue-3";
import type { Extensions } from "@tiptap/core";
import type { PropType } from "vue";
import {
  Button,
  Popup,
  ColorPickerPanel,
  Input,
  Select,
  Slider,
  TextArea,
  Tooltip,
  Upload,
} from "kui-vue";
import { renderMentionPopup, renderUploadPlaceholder } from "./ui-renderers";
import {
  applyColor,
  applyFullscreen,
  applyLink,
  applyAIResult,

  bindImageUploadEvents,
  copyCodeBlock,
  createAIRequest,
  createEditorExtensions,
  DEFAULT_IMAGE_ACCEPT,
  cancelEditorUploads,
  createChangePayload,
  trackEditorRange,
  isColorEdit,
  isColorPanelTarget,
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
  type EditorImageOptions,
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
  /** Bound value via `v-model`. Format follows `format` (html string by default). */
  modelValue?: string | JSONContent;
  /** Uncontrolled initial content, used when `modelValue` is not bound. */
  value?: string | JSONContent;
  /** Format of the bound value. Defaults to "html". */
  format?: EditorOutputFormat;
  /** Placeholder text. Changing it later rebuilds the editor instance. */
  placeholder?: string;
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
  /**
   * Force a color scheme for this editor. Omit to follow kui's `[theme-mode="dark"]`.
   */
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
}

export const editorEmits = {
  "update:modelValue": (value: string | JSONContent) => value !== undefined,
  change: (_value: string | JSONContent, _payload: EditorChangePayload) => true,
  focus: (_event: FocusEvent) => true,
  blur: (_event: FocusEvent) => true,
  ready: (_editor: Editor) => true,
  uploadError: (_error: EditorUploadError) => true,
};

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

export const KEditor = defineComponent({
  name: "KEditor",
  props: {
    modelValue: { type: [String, Object] as PropType<string | JSONContent>, default: undefined },
    value: { type: [String, Object] as PropType<string | JSONContent>, default: undefined },
    format: { type: String as PropType<EditorOutputFormat>, default: "html" },
    placeholder: { type: String, default: undefined },
    readonly:Boolean,
    readOnly: { type: Boolean, default: false },
    disabled: { type: Boolean, default: false },
    maxLength: { type: Number, default: undefined },
    preset: {type:String as PropType<EditorPreset>, default:"standard"},
    sticky:Boolean,
    bubbleMenu:[Boolean,Array] as PropType<boolean | ToolbarEntry[]>,
    slashCommand:Boolean,
    toolbar: {
      type: [Array, Boolean] as PropType<ToolbarEntry[] | false>,
      default: undefined,
    },
    showCount: { type: Boolean, default: false },
    locale: {
      type: [String, Object] as PropType<EditorLocaleInput>,
      default: undefined,
    },
    autofocus: { type: Boolean, default: false },
    theme: { type: String as PropType<"light" | "dark">, default: undefined },
    extensions: { type: Array as PropType<Extensions>, default: undefined },
    collab: { type: Object as PropType<EditorCollabOptions>, default: undefined },
    ai: { type: Object as PropType<EditorAIOptions>, default: undefined },
    mention: { type: Object as PropType<EditorMentionOptions>, default: undefined },
    requestLink: {
      type: Function as PropType<(editor: Editor, currentHref: string) => void>,
      default: undefined,
    },
    upload: {
      type: Function as PropType<EditorImageUploadHandler>,
      default: undefined,
    },
    accept: { type: String, default: undefined },
    maxSize: { type: Number, default: undefined },
    multiple: { type: Boolean, default: true },
    highlight: {
      type: Function as PropType<EditorHighlighter>,
      default: undefined,
    },
    markdownShortcuts: { type: Boolean, default: true },
    pasteClean: { type: Boolean, default: true },
  },
  emits: editorEmits,
  setup(props, { emit, expose }) {
    const tick = ref(0);
    const locale = computed(() => resolveLocale(props.locale));
    const placeholderText = computed(
      () => props.placeholder ?? resolveLocale(props.locale).placeholder,
    );
    const initialContent = props.modelValue ?? props.value ?? "";

    const history=createColorHistory();
    const rootRef = ref<HTMLElement | null>(null);
    const panelRef = ref<HTMLElement | null>(null);
    const colorPanelRef = ref<HTMLElement | null>(null);
    const aiPanelRef = ref<HTMLElement | null>(null);
    const uploadPickerKey = ref(0);
    const linkPanel = ref<LinkPanelState | null>(null);
    const colorPanel = ref<ColorPanelState | null>(null);
    const aiPanel = ref<AIPanelState | null>(null);
    const isFullscreen = ref(false);
    const copyState = ref<"idle" | "copied" | "failed">("idle");
    let copyTimer: ReturnType<typeof setTimeout> | undefined;
    let aiController: AbortController | undefined;
    let lastEmittedValue: string | JSONContent | undefined;
    // Set while the color panel applies a color itself; that document change must not close the panel.
    let applyingPanelColor = false;

    // -----------------------------------------------------------------------
    // Editor lifecycle
    // -----------------------------------------------------------------------
    const buildEditorOptions = (content: string | JSONContent) => ({
      extensions: createEditorExtensions({
        runtime: () => ({placeholder: placeholderText.value, maxLength: props.maxLength}),
        placeholder: placeholderText.value,
        maxLength: props.maxLength,
        highlighter: props.highlight,
        markdownShortcuts: props.markdownShortcuts !== false,
        pasteClean: props.pasteClean !== false,
        extensions: props.extensions,
        collab: props.collab,
        renderMentionPopup,
        mention: props.mention
          ? {
              char: props.mention.char,
              items: (query) => props.mention?.items(query) ?? [],
              onSelect: (item, current) => props.mention?.onSelect?.(item, current),
            }
          : undefined,
      }),
      content,
      contentType:typeof content==="string" && props.format==="markdown"?"markdown" as const:undefined,
      editable: !((props.readOnly || props.readonly) || props.disabled),
      enableInputRules: props.markdownShortcuts !== false,
      enablePasteRules: props.markdownShortcuts !== false,
      autofocus: props.autofocus ? ("end" as const) : false,
      onUpdate: ({ editor: current }: { editor: Editor }) => emitChange(current),
      onTransaction: ({
        transaction,
      }: {
        transaction: { docChanged: boolean; selectionSet: boolean };
      }) => {
        tick.value += 1;
        // Only document/selection changes make the open link / color panels stale.
        // Focus/blur meta transactions (e.g. when the panel takes focus) must not close them.
        if (!transaction.docChanged && !transaction.selectionSet) return;
        if (linkPanel.value) linkPanel.value = null;
        if (!applyingPanelColor && colorPanel.value) colorPanel.value = null;
      },
      onCreate: ({ editor: current }: { editor: Editor }) => emit("ready", current),
      onFocus: ({ event }: { event: FocusEvent }) => emit("focus", event),
      onBlur: ({ event }: { event: FocusEvent }) => emit("blur", event),
    });

    const emitChange = (editor: Editor) => {
      const payload = createChangePayload(editor);
      const value = props.format==="markdown"?editor.getMarkdown():props.format === "json" ? payload.json : payload.html;
      lastEmittedValue = value;
      emit("update:modelValue", value);
      emit("change", value, payload);
    };

    // Options that are only read when the TipTap editor is created; changing any of
    // them rebuilds the instance (preserving the current document).
    const rebuildSignature = computed(() => {
      const collab = props.collab;
      return [

        idOf(props.highlight),
        props.markdownShortcuts !== false ? "1" : "0",
        props.pasteClean !== false ? "1" : "0",
        props.extensions ? props.extensions.map((extension) => idOf(extension)).join(",") : "-",
        collab ? idOf(collab.document) : "-",
        collab?.field ?? "",
        collab?.awareness ? idOf(collab.awareness) : "",
        collab?.user?.name ?? "",
        collab?.user?.color ?? "",
        props.mention ? (props.mention.char ?? "@") : "-",
      ].join("|");
    });

    const closeAllPanels = () => {
      linkPanel.value = null;
      colorPanel.value = null;
      if (aiPanel.value) closeAIPanel(false);
    };

    const editor = useEditor(buildEditorOptions(initialContent));

    const rebuildEditor = () => {
      const current = editor.value;
      if (!current || current.isDestroyed) return;
      const content = serializeContent(current,props.format);
      closeAllPanels();
      current.destroy();
      editor.value = new VueTipTapEditor(buildEditorOptions(content));
    };

    // -----------------------------------------------------------------------
    // Link panel
    // -----------------------------------------------------------------------
    const closeLinkPanel = (refocusEditor = false) => {
      if (!linkPanel.value) return;
      linkPanel.value = null;
      if (refocusEditor) editor.value?.commands.focus();
    };

    const openLinkPanel = (current: Editor, anchor: HTMLElement) => {
      if (linkPanel.value) {
        closeLinkPanel(true);
        return;
      }
      const root = rootRef.value;
      if (!root) return;
      colorPanel.value = null;
      const draft = getLinkDraft(current);

      linkPanel.value = { ...draft, anchor, canRemove: !!getLinkInfo(current) };
      nextTick(() => {
        const input = panelRef.value?.querySelector<HTMLInputElement>('[data-field="href"]');
        input?.focus();
        input?.select();
      });
    };

    const requestLink = (current: Editor, anchor?: HTMLElement) => {
      const currentHref = (current.getAttributes("link").href as string | undefined) ?? "";
      if (props.requestLink) {
        props.requestLink(current, currentHref);
        return;
      }
      if (anchor) openLinkPanel(current, anchor);
    };

    // -----------------------------------------------------------------------
    // Color palette panel
    // -----------------------------------------------------------------------
    const closeColorPanel = (refocusEditor = false) => {
      if (!colorPanel.value) return;
      colorPanel.value = null;
      if (refocusEditor) editor.value?.commands.focus();
    };

    const openColorPanel = (kind: ColorPanelKind, current: Editor, anchor: HTMLElement) => {
      if (colorPanel.value?.kind === kind) {
        closeColorPanel(true);
        return;
      }
      const root = rootRef.value;
      if (!root) return;
      linkPanel.value = null;
      const state = getColorState(current);

      colorPanel.value = {
        kind,
        anchor,
        current: (kind === "text" ? state.text : state.background) ?? history.last(kind) ?? null,
      };
      nextTick(() => colorPanelRef.value?.focus());
    };

    const applyPanelColor = (color: string | null, close: boolean) => {
      const panel = colorPanel.value;
      const current = editor.value;
      if (!panel || !current?.isEditable) return;
      applyingPanelColor = true;
      try {
        if(color) history.remember(panel.kind,color);
        applyColor(current, panel.kind, color, { focus: close });
        if (!color) removeEmptyTextStyle(current);
      } finally {
        applyingPanelColor = false;
      }
      if (close) closeColorPanel(true);
      else if (colorPanel.value) colorPanel.value = { ...colorPanel.value, current: color };
    };

    const chooseColor = (color: string | null) => applyPanelColor(color, true);

    // -----------------------------------------------------------------------
    // AI panel
    // -----------------------------------------------------------------------
    const closeAIPanel = (refocusEditor = false) => {
      if (aiController) {
        aiController.abort();
        aiController = undefined;
      }
      if (!aiPanel.value) return;
      aiPanel.value = null;
      if (refocusEditor) editor.value?.commands.focus();
    };

    const openAIPanel = (_current: Editor, anchor: HTMLElement) => {
      if (aiPanel.value) {
        closeAIPanel(true);
        return;
      }
      if (!props.ai) return;
      const root = rootRef.value;
      if (!root) return;
      linkPanel.value = null;
      colorPanel.value = null;
      const suite = locale.value;

      aiPanel.value = {
        anchor,
        prompt: props.ai.prompt ?? suite.aiPromptDefault,
        status: "idle",
      };
      nextTick(() => {
        const textarea = aiPanelRef.value?.querySelector<HTMLTextAreaElement>("textarea");
        textarea?.focus();
        textarea?.select();
      });
    };

    const generateAI = async () => {
      const panel = aiPanel.value;
      const current = editor.value;
      const ai = props.ai;
      if (!panel || !current || !ai || panel.status === "loading") return;
      const controller = new AbortController();
      aiController = controller;
      const tracked = trackEditorRange(current);
      controller.signal.addEventListener("abort", tracked.dispose, { once: true });
      const prepared = createAIRequest(current, panel.prompt.trim(), controller.signal);
      aiPanel.value = { ...panel, status: "loading", error: undefined };
      try {
        const result = await ai.write(prepared.request);
        if (controller.signal.aborted || editor.value !== current || !aiPanel.value) return;
        if (typeof result !== "string" || !result.trim()) {
          aiPanel.value = {
            ...aiPanel.value,
            status: "error",
            error: resolveLocale(props.locale).aiFailed,
          };
          return;
        }
        const range = tracked.read();
        if (range && applyAIResult(current, range, result)) {
          aiController = undefined;
          closeAIPanel(false);
        } else {
          aiPanel.value = {
            ...aiPanel.value,
            status: "error",
            error: resolveLocale(props.locale).aiFailed,
          };
        }
      } catch (error) {
        if (controller.signal.aborted || editor.value !== current) return;
        const message =
          error instanceof Error && error.message
            ? error.message
            : resolveLocale(props.locale).aiFailed;
        if (aiPanel.value) aiPanel.value = { ...aiPanel.value, status: "error", error: message };
      } finally {
        tracked.dispose();
        if (aiController === controller) aiController = undefined;
      }
    };

    // -----------------------------------------------------------------------
    // Image pick / upload
    // -----------------------------------------------------------------------
    const getImageOptions = (): EditorImageOptions | undefined => {
      if (!props.upload) return undefined;
      return {
        upload: props.upload,
        accept: props.accept,
        maxSize: props.maxSize,
        multiple: props.multiple,
        labels: resolveUploadLabels(locale.value),
        renderUploadPlaceholder,
        onError: (error) => emit("uploadError", error),
      };
    };

    const requestImage = () => {
      const input = rootRef.value?.querySelector<HTMLInputElement>(
        ".k-editor-file-upload input[type='file']",
      );
      if (!input) return;
      input.value = "";
      input.click();
    };

    const toggleFullscreen = () => {
      const root = rootRef.value;
      if (!root) return;
      const next = !isFullscreen.value;
      isFullscreen.value = next;
      applyFullscreen(root, next);
    };

    const exitFullscreen = () => {
      if (!isFullscreen.value) return;
      isFullscreen.value = false;
      if (rootRef.value) applyFullscreen(rootRef.value, false);
    };

    const onDocumentKeydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (colorPanel.value) {
          event.preventDefault();
          closeColorPanel(true);
          return;
        }
        if (aiPanel.value) {
          event.preventDefault();
          closeAIPanel(true);
          return;
        }
      }
      if (!shouldExitFullscreen(event, isFullscreen.value)) return;
      event.preventDefault();
      exitFullscreen();
    };

    // kui Upload only acts as the picker for the hidden file input: every selected file is
    // intercepted before upload (returning false skips its own XHR pipeline) and handed to the
    // editor's upload adapter; bumping the key remounts Upload so stale hidden state is cleared.
    const onUploadBefore = (_item: unknown, file: File) => {
      uploadPickerKey.value += 1;
      const current = editor.value;
      const options = getImageOptions();
      if (current && options) void uploadImages(current, [file], options);
      return false;
    };

    // -----------------------------------------------------------------------
    // Link panel handlers
    // -----------------------------------------------------------------------
    const updateLinkField = (field: "href" | "text", value: string) => {
      if (linkPanel.value) linkPanel.value[field] = value;
    };

    const submitLinkPanel = () => {
      const panel = linkPanel.value;
      const current = editor.value;
      if (!panel || !current) return;
      const result = submitLink(current, { href: panel.href, text: panel.text });
      if (result === "invalid") {
        const input = panelRef.value?.querySelector<HTMLInputElement>('[data-field="href"]');
        input?.focus();
        return;
      }
      closeLinkPanel();
    };

    const removeLinkFromPanel = () => {
      const current = editor.value;
      if (current) applyLink(current, null);
      closeLinkPanel();
    };

    const onPanelKeydown = (event: KeyboardEvent) => {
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
    };

    const onAIPanelKeydown = (event: KeyboardEvent) => {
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
    };

    const onDocumentMousedown = (event: MouseEvent) => {
      const target = event.target as Element | null;
      const closest = (selector: string) =>
        target && typeof target.closest === "function" ? target.closest(selector) : null;
      if (linkPanel.value && !closest(".k-editor-link-panel") && !closest('[data-item="link"]')) {
        closeLinkPanel();
      }
      if (
        colorPanel.value &&
        !isColorPanelTarget(colorPanelRef.value, target) &&
        !closest('[data-item="textColor"]') &&
        !closest('[data-item="backgroundColor"]')
      ) {
        closeColorPanel();
      }
      if (aiPanel.value && !closest(".k-editor-ai-panel") && !closest('[data-item="ai"]')) {
        closeAIPanel();
      }
    };

    // -----------------------------------------------------------------------
    // Code bar
    // -----------------------------------------------------------------------
    const handleCopyCode = async () => {
      const current = editor.value;
      if (!current) return;
      const ok = await copyCodeBlock(current);
      copyState.value = ok ? "copied" : "failed";
      if (copyTimer) clearTimeout(copyTimer);
      copyTimer = setTimeout(() => {
        copyState.value = "idle";
      }, 1600);
    };

    let unbindImageEvents: (() => void) | undefined;

    onMounted(() => {
      document.addEventListener("mousedown", onDocumentMousedown);
      document.addEventListener("keydown", onDocumentKeydown);
      const root = rootRef.value;
      if (root) {
        unbindImageEvents = bindImageUploadEvents(root, () => editor.value, getImageOptions);
      }
    });
    onBeforeUnmount(() => {
      document.removeEventListener("mousedown", onDocumentMousedown);
      document.removeEventListener("keydown", onDocumentKeydown);
      if (copyTimer) clearTimeout(copyTimer);
      if (aiController) aiController.abort();
      exitFullscreen();
      unbindImageEvents?.();
    });

    // -----------------------------------------------------------------------
    // Controlled value sync: skip the diff entirely when the value is the one we
    // just emitted (the common v-model round trip), only reading the document when
    // the parent actually supplied something different.
    // -----------------------------------------------------------------------
    watch(
      () => props.modelValue,
      (value) => {
        const current = editor.value;
        if (!current || value === undefined) return;
        if (value === lastEmittedValue) return;
        const currentValue = serializeContent(current,props.format);
        if (contentEquals(value, currentValue)) {
          lastEmittedValue = value;
          return;
        }
        current.commands.setContent(value, { emitUpdate: false,contentType:typeof value==="string" && props.format==="markdown"?"markdown":undefined });
        lastEmittedValue = value;
        tick.value += 1;
      },
    );

    watch(rebuildSignature, rebuildEditor);
    watch(placeholderText, () => {
      const current = editor.value;
      if (current && !current.isDestroyed) current.view.updateState(current.state);
    });

    watch(
      () => [(props.readOnly || props.readonly), props.disabled],
      () => {
        const editable = !((props.readOnly || props.readonly) || props.disabled);
        editor.value?.setEditable(editable, false);
        if (!editable) {
          if (editor.value) cancelEditorUploads(editor.value);
          closeAIPanel(false);
          linkPanel.value = colorPanel.value = null;
        }
      },
    );

    const groups = computed(() => {
      // Re-evaluate toolbar state on every transaction.
      void tick.value;
      const items =
        props.toolbar === undefined
          ? getDefaultToolbar({ preset:props.preset, imageUpload: !!props.upload, ai: !!props.ai })
          : props.toolbar;
      return resolveToolbar(items);
    });

    watch(() => [!!editor.value, props.toolbar, props.preset], (_,__,cleanup) => {
      const stop=observeToolbar(rootRef.value);
      if(stop) cleanup(stop);
    }, {flush:"post"});
    const characterCount = computed(() => {
      void tick.value;
      return editor.value ? getCharacterCount(editor.value) : 0;
    });

    const tableInfo = computed(() => {
      void tick.value;
      return editor.value ? getTableInfo(editor.value) : null;
    });

    const codeInfo = computed(() => {
      void tick.value;
      return editor.value ? getCodeBlockInfo(editor.value) : null;
    });

    const imageInfo = computed(() => {
      void tick.value;
      return editor.value ? getSelectedImageInfo(editor.value) : null;
    });

    const limitReached = computed(
      () => !!props.maxLength && characterCount.value >= props.maxLength,
    );
    const showFooter = computed(() => props.showCount || !!props.maxLength);

    const handle: KEditorHandle = {
      focus: (position) => {
        if (position === undefined) editor.value?.commands.focus();
        else editor.value?.commands.focus(position);
      },
      blur: () => {
        editor.value?.commands.blur();
      },
      clear: () => {
        editor.value?.commands.clearContent();
      },
      getMarkdown:()=>editor.value?.getMarkdown()??"",
      getHTML: () => editor.value?.getHTML() ?? "",
      getJSON: () => editor.value?.getJSON() ?? emptyDoc(),
      getText: () => editor.value?.getText() ?? "",
      getCharacterCount: () => (editor.value ? getCharacterCount(editor.value) : 0),
      setContent: (value, _format = props.format) => {
        const current = editor.value;
        if (!current) return;
        current.commands.setContent(value, { emitUpdate: false,contentType:typeof value==="string" && _format==="markdown"?"markdown":undefined });
        tick.value += 1;
        emitChange(current);
      },
      isEmpty: () => editor.value?.isEmpty ?? true,
      undo: () => {
        editor.value?.commands.undo();
      },
      redo: () => {
        editor.value?.commands.redo();
      },
      get editor() {
        return editor.value;
      },
    };

    expose(handle);

    const toolbarContextFor = (_current: Editor, anchor: HTMLElement): ToolbarContext => ({
      requestLink: (target) => requestLink(target, anchor),
      requestImage,
      toggleFullscreen,
      openPalette: (kind, target) => openColorPanel(kind, target, anchor),
      requestAI: (target) => openAIPanel(target, anchor),
    });


    const runToolbarItem = (
      item: ToolbarItemDescriptor,
      eventOrAnchor?: MouseEvent | HTMLElement,
    ) => {
      const current = editor.value;
      if (!current) return;
      let anchor: HTMLElement | null = null;
      if (eventOrAnchor instanceof HTMLElement) anchor = eventOrAnchor;
      else if (eventOrAnchor && typeof eventOrAnchor === "object") {
        const target = (eventOrAnchor as { currentTarget?: unknown }).currentTarget;
        if (target instanceof HTMLElement) anchor = target;
      }
      if (!anchor && rootRef.value) {
        anchor = rootRef.value.querySelector<HTMLElement>(`[data-item="${item.name}"]`);
      }
      item.run(current, toolbarContextFor(current, anchor ?? rootRef.value ?? document.body));
    };

    const toolsHost=ref<HTMLElement|null>(null);
    watch(()=>[toolsHost.value, editor.value, props.preset,props.toolbar,props.locale,props.bubbleMenu,props.slashCommand],(_,__,cleanup)=>{
      const current=editor.value;
      if(current&&toolsHost.value&&!current.isDestroyed)cleanup(mountEditorTools(toolsHost.value,current,resolveLocale(props.locale),{full:props.preset==="full"&&props.toolbar===undefined,english:props.locale==="en-US",bubbleMenu:props.bubbleMenu,slashCommand:props.slashCommand},runToolbarItem))
    },{flush:"post"});
    return () => {
      const current = editor.value;
      const suite = locale.value;
      const showToolbar = current && groups.value.length > 0;
      const panel = linkPanel.value;
      const palette = colorPanel.value;
      const ai = aiPanel.value;
      const editable = !(props.readOnly || props.readonly) && !props.disabled;

      return (
        <div
          ref={(el: unknown) => {
            rootRef.value = el instanceof HTMLElement ? el : null;
          }}
          class={[
            "k-editor",
            {
              "is-sticky":props.sticky,
              "is-disabled": props.disabled,
              "is-readonly": (props.readOnly || props.readonly),
              "is-fullscreen": isFullscreen.value,
              "is-dark": props.theme === "dark",
              "is-light": props.theme === "light",
            },
          ]}
          aria-disabled={props.disabled ? "true" : undefined}
        >
          {showToolbar && (
            <div class="k-editor-toolbar" role="toolbar" aria-label={suite.toolbar}>
              {groups.value.map((group) => (
                <div class="k-editor-toolbar-group" role="group" key={group.name}>
                  {group.items.map((item) => {
                    const state = current
                      ? getToolbarItemState(item, current, { fullscreen: isFullscreen.value })
                      : { active: false, disabled: true };
                    const label = item.custom
                      ? (item.label ?? item.name)
                      : suite[
                          state.active && item.activeLabelKey ? item.activeLabelKey : item.labelKey!
                        ];
                    const icon = state.active && item.activeIcon ? item.activeIcon : item.icon;
                    const iconPaths = resolveToolbarIconPaths(icon, item.svgPath);
                    const disabled =
                      state.disabled ||
                      props.disabled ||
                      (item.name === "image" && !props.upload) ||
                      (item.name === "ai" && !props.ai);
                    return (
                      <Tooltip key={item.name} title={label}>
                        <Button
                          data-item={item.name}
                          class={[
                            "k-editor-toolbar-item",
                            {
                              "is-active": state.active,
                              "has-label": !!(item.custom && item.label),
                            },
                          ]}
                          type={state.active ? "primary" : "text"}
                          theme={state.active ? "plain" : undefined}
                          size="small"
                          icon={iconPaths.length > 0 ? iconPaths : undefined}
                          disabled={disabled}
                          aria-label={label}
                          aria-pressed={item.isActive ? state.active : undefined}
                          onMousedown={(event: MouseEvent) => event.preventDefault()}
                          onClick={(event: MouseEvent) => runToolbarItem(item, event)}
                        >
                          {item.custom && item.label ? (
                            <span class="k-editor-toolbar-label">{label}</span>
                          ) : null}
                        </Button>
                      </Tooltip>
                    );
                  })}
                </div>
              ))}
              <button type="button" class="k-editor-toolbar-item k-editor-more" hidden disabled={props.disabled} aria-label={suite.more} aria-expanded="false" onMousedown={(event)=>event.preventDefault()}>•••</button>
            </div>
          )}
          {current && tableInfo.value && editable && (
            <div class="k-editor-table-bar" role="toolbar" aria-label={suite.tableBar}>
              {tableActions.map((action) => {
                const label = suite[action.labelKey];
                return (
                  <Button
                    key={action.name}
                    size="small"
                    type="text"
                    data-table-action={action.name}
                    class={["k-editor-table-action", { "is-danger": action.danger }]}
                    title={label}
                    aria-label={label}
                    disabled={action.isDisabled ? action.isDisabled(current) : false}
                    onMousedown={(event: MouseEvent) => event.preventDefault()}
                    onClick={() => action.run(current)}
                  >
                    {label}
                  </Button>
                );
              })}
            </div>
          )}
          {current && codeInfo.value && editable && (
            <div class="k-editor-code-bar" role="toolbar" aria-label={suite.codeBar}>
              <span class="k-editor-code-label">{suite.codeLanguage}</span>
              <Select
                size="small"
                class="k-editor-code-language"
                data-code-language
                aria-label={suite.codeLanguage}
                modelValue={codeInfo.value.language}
                options={getCodeLanguageOptions(codeInfo.value.language)}
                clearable={false}
                onUpdate:modelValue={(value: unknown) => {
                  setCodeBlockLanguage(current, String(Array.isArray(value) ? value[0] : value));
                }}
              />
              <Button
                size="small"
                type="text"
                class={[
                  "k-editor-table-action",
                  "k-editor-code-copy",
                  { "is-copied": copyState.value === "copied" },
                ]}
                data-code-action="copy"
                aria-live="polite"
                title={copyState.value === "copied" ? suite.codeCopied : suite.copyCode}
                onMousedown={(event: MouseEvent) => event.preventDefault()}
                onClick={() => void handleCopyCode()}
              >
                {copyState.value === "copied"
                  ? suite.codeCopied
                  : copyState.value === "failed"
                    ? suite.copyFailed
                    : suite.copyCode}
              </Button>
            </div>
          )}
          {current && imageInfo.value && editable && (
            <div class="k-editor-image-bar" role="toolbar" aria-label={suite.imageBar}>
              {IMAGE_ALIGNMENTS.map((align) => (
                <Button
                  key={align}
                  size="small"
                  type={imageInfo.value?.align === align ? "primary" : "text"}
                  theme={imageInfo.value?.align === align ? "plain" : undefined}
                  data-image-align={align}
                  class={[
                    "k-editor-table-action",
                    { "is-active": imageInfo.value?.align === align },
                  ]}
                  title={
                    align === "left"
                      ? suite.alignLeft
                      : align === "center"
                        ? suite.alignCenter
                        : suite.alignRight
                  }
                  aria-label={
                    align === "left"
                      ? suite.alignLeft
                      : align === "center"
                        ? suite.alignCenter
                        : suite.alignRight
                  }
                  aria-pressed={imageInfo.value?.align === align}
                  onMousedown={(event: MouseEvent) => event.preventDefault()}
                  onClick={() => updateSelectedImage(current, { align })}
                >
                  {align === "left"
                    ? suite.alignLeft
                    : align === "center"
                      ? suite.alignCenter
                      : suite.alignRight}
                </Button>
              ))}
              <label class="k-editor-image-field">
                <span>{suite.imageWidth}</span>
                <span
                  class="k-editor-image-range"
                  data-image-width
                  aria-label={suite.imageWidth}
                  onMousedown={(event: MouseEvent) => event.stopPropagation()}
                >
                  <Slider
                    size="small"
                    min={IMAGE_MIN_WIDTH_PERCENT}
                    max={IMAGE_MAX_WIDTH_PERCENT}
                    step={5}
                    modelValue={getImageWidthPercent(imageInfo.value)}
                    onUpdate:modelValue={(value: unknown) => {
                      updateSelectedImage(current, {
                        width: `${Array.isArray(value) ? value[0] : value}%`,
                      });
                    }}
                  />
                </span>
                <span class="k-editor-image-value">{getImageWidthPercent(imageInfo.value)}%</span>
              </label>
              <Button
                size="small"
                type="text"
                class="k-editor-table-action"
                data-image-action="reset-width"
                disabled={!imageInfo.value.width}
                title={suite.imageResetWidth}
                onMousedown={(event: MouseEvent) => event.preventDefault()}
                onClick={() => updateSelectedImage(current, { width: null })}
              >
                {suite.imageResetWidth}
              </Button>
              <label class="k-editor-image-field">
                <span>{suite.imageAlt}</span>
                <Input
                  clearable={false}
                  size="small"
                  class="k-editor-image-input"
                  data-image-alt
                  modelValue={imageInfo.value.alt ?? ""}
                  placeholder={suite.imageAltPlaceholder}
                  onUpdate:modelValue={(value: string) => {
                    updateSelectedImage(current, { alt: value });
                  }}
                />
              </label>
              <label class="k-editor-image-field">
                <span>{suite.imageCaption}</span>
                <Input
                  clearable={false}
                  size="small"
                  class="k-editor-image-input"
                  data-image-caption
                  modelValue={imageInfo.value.caption ?? ""}
                  placeholder={suite.imageCaptionPlaceholder}
                  onUpdate:modelValue={(value: string) => {
                    updateSelectedImage(current, { caption: value || null });
                  }}
                />
              </label>
              <Button
                size="small"
                type="text"
                class="k-editor-table-action is-danger"
                data-image-action="remove"
                title={suite.imageDelete}
                onMousedown={(event: MouseEvent) => event.preventDefault()}
                onClick={() => removeSelectedImage(current)}
              >
                {suite.imageDelete}
              </Button>
            </div>
          )}
          {props.upload && (
            <Upload
              key={uploadPickerKey.value}
              class="k-editor-file-upload"
              accept={props.accept ?? DEFAULT_IMAGE_ACCEPT}
              multiple={props.multiple}
              validateAccept={false}
              showUploadList={false}
              onBeforeUpload={onUploadBefore}
            />
          )}
          {panel && current && (
            <Popup open raw trigger="manual" placement="bottom-left" offset={4} closeOnOutsideClick={false} closeOnEscape={false} getPopupContainer={() => rootRef.value} target={panel.anchor} overlay={<div
              ref={(el: unknown) => {
                panelRef.value = el instanceof HTMLElement ? el : null;
              }}
              class="k-editor-link-panel"
              role="dialog"
              aria-label={suite.linkPanel}

              onKeydown={onPanelKeydown}
            >
              <label class="k-editor-link-field">
                <span class="k-editor-link-label">{suite.linkUrl}</span>
                <Input
                  clearable={false}
                  size="small"
                  class="k-editor-link-input"
                  data-field="href"
                  type="text"
                  inputmode="url"
                  modelValue={panel.href}
                  placeholder={suite.linkUrlPlaceholder}
                  onUpdate:modelValue={(value: string) => updateLinkField("href", value)}
                />
              </label>
              <label class="k-editor-link-field">
                <span class="k-editor-link-label">{suite.linkText}</span>
                <Input
                  clearable={false}
                  size="small"
                  class="k-editor-link-input"
                  data-field="text"
                  type="text"
                  modelValue={panel.text}
                  placeholder={suite.linkTextPlaceholder}
                  onUpdate:modelValue={(value: string) => updateLinkField("text", value)}
                />
              </label>
              <div class="k-editor-link-actions">
                <Button
                  size="small"
                  type="primary"
                  class="k-editor-link-action is-primary"
                  data-action="apply"
                  onClick={submitLinkPanel}
                >
                  {suite.linkApply}
                </Button>
                {panel.canRemove && (
                  <Button
                    size="small"
                    type="text"
                    class="k-editor-link-action is-danger"
                    data-action="remove"
                    onClick={removeLinkFromPanel}
                  >
                    {suite.linkRemove}
                  </Button>
                )}
                <Button
                  size="small"
                  class="k-editor-link-action"
                  data-action="cancel"
                  onClick={() => closeLinkPanel(true)}
                >
                  {suite.linkCancel}
                </Button>
              </div>
            </div>} />
          )}
          {palette && current && (
            <Popup open raw trigger="manual" placement="bottom-left" offset={4} closeOnOutsideClick={false} closeOnEscape={false} getPopupContainer={() => rootRef.value} target={palette.anchor} overlay={<div
              ref={(el: unknown) => {
                colorPanelRef.value = el instanceof HTMLElement ? el : null;
              }}
              class="k-editor-color-panel"
              role="dialog"
              aria-label={palette.kind === "text" ? suite.textColor : suite.backgroundColor}
              tabindex={-1}

              onKeydown={(event: KeyboardEvent) => {
                if (event.key === "Escape") {
                  event.preventDefault();
                  event.stopPropagation();
                  closeColorPanel(true);
                }
              }}
            >
              <span class="k-editor-color-title">
                {palette.kind === "text" ? suite.textColor : suite.backgroundColor}
              </span>
              <ColorPickerPanel
                modelValue={palette.current ?? "#000000"}
                presets={history.palette(palette.kind)}

                disabledAlpha
                onChange={(color: string) =>
                  isColorEdit(colorPanelRef.value, color) && applyPanelColor(color, false)
                }
              />
              <div class="k-editor-color-footer">
                <Button
                  size="small"
                  data-color-action="clear"
                  onMousedown={(event: MouseEvent) => event.preventDefault()}
                  onClick={() => chooseColor(null)}
                >
                  {suite.defaultColor}
                </Button>
                <Button
                  size="small"
                  type="primary"
                  data-color-action="confirm"
                  onClick={() => closeColorPanel(true)}
                >
                  {suite.colorDone}
                </Button>
              </div>
            </div>} />
          )}
          {ai && current && (
            <Popup open raw trigger="manual" placement="bottom-left" offset={4} closeOnOutsideClick={false} closeOnEscape={false} getPopupContainer={() => rootRef.value} target={ai.anchor} overlay={<div
              ref={(el: unknown) => {
                aiPanelRef.value = el instanceof HTMLElement ? el : null;
              }}
              class="k-editor-link-panel k-editor-ai-panel"
              role="dialog"
              aria-label={suite.aiPanel}

              onKeydown={onAIPanelKeydown}
            >
              <label class="k-editor-link-field">
                <span class="k-editor-link-label">{suite.aiPrompt}</span>
                <TextArea
                  class="k-editor-ai-textarea"
                  data-ai-prompt
                  modelValue={ai.prompt}
                  placeholder={suite.aiPromptPlaceholder}
                  disabled={ai.status === "loading"}
                  onUpdate:modelValue={(value: string) => {
                    if (aiPanel.value) {
                      aiPanel.value = { ...aiPanel.value, prompt: value };
                    }
                  }}
                />
              </label>
              {(ai.status === "loading" || ai.status === "error") && (
                <div
                  class={["k-editor-ai-status", { "is-error": ai.status === "error" }]}
                  role={ai.status === "error" ? "alert" : "status"}
                  aria-live="polite"
                >
                  {ai.status === "loading" ? suite.aiLoading : (ai.error ?? suite.aiFailed)}
                </div>
              )}
              <div class="k-editor-link-actions">
                <Button
                  size="small"
                  type="primary"
                  class="k-editor-link-action is-primary"
                  data-ai-action="generate"
                  disabled={ai.status === "loading" || !ai.prompt.trim()}
                  onClick={() => void generateAI()}
                >
                  {suite.aiGenerate}
                </Button>
                <Button
                  size="small"
                  class="k-editor-link-action"
                  data-ai-action="cancel"
                  onClick={() => closeAIPanel(true)}
                >
                  {suite.aiCancel}
                </Button>
              </div>
            </div>} />
          )}
          {editable && current && <div class="k-editor-tools-host" ref={toolsHost}/> }
          <div class="k-editor-content">
            <EditorContent editor={current} />
          </div>
          {showFooter.value && (
            <div class="k-editor-footer">
              <span class={["k-editor-count", { "is-limit": limitReached.value }]}>
                {characterCount.value}
                {props.maxLength ? ` / ${props.maxLength}` : ` ${suite.characters}`}
              </span>
            </div>
          )}
        </div>
      );
    };
  },
});
