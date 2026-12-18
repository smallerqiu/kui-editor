import { computed, defineComponent, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { EditorContent, useEditor } from "@tiptap/vue-3";
import type { PropType } from "vue";
import {
  applyFullscreen,
  applyLink,
  bindImageUploadEvents,
  createEditorExtensions,
  DEFAULT_IMAGE_ACCEPT,
  getCharacterCount,
  getCodeBlockInfo,
  getCodeLanguageOptions,
  getDefaultToolbar,
  getLinkDraft,
  getLinkInfo,
  getLinkPanelPosition,
  getTableInfo,
  getToolbarItemState,
  resolveLocale,
  resolveToolbar,
  setCodeBlockLanguage,
  shouldExitFullscreen,
  submitLink,
  tableActions,
  uploadImages,
  type Editor,
  type EditorChangePayload,
  type EditorHighlighter,
  type EditorImageOptions,
  type EditorImageUploadHandler,
  type EditorLocaleInput,
  type EditorOutputFormat,
  type EditorUploadError,
  type JSONContent,
  type KEditorHandle,
  type ToolbarItemName,
} from "@kui-editor/core";
import "@kui-editor/core/style.css";
import { ToolbarIcon } from "./icons";

export interface KEditorProps {
  /** Bound value via `v-model`. Format follows `format` (html string by default). */
  modelValue?: string | JSONContent;
  /** Uncontrolled initial content, used when `modelValue` is not bound. */
  defaultValue?: string | JSONContent;
  /** Format of the bound value. Defaults to "html". */
  format?: EditorOutputFormat;
  placeholder?: string;
  readOnly?: boolean;
  disabled?: boolean;
  /** Character limit, enforced by the shared CharacterCount extension. */
  maxLength?: number;
  /** Toolbar item list in display order, or `false` to hide the toolbar. */
  toolbar?: ToolbarItemName[] | false;
  /** Show the footer character counter. Automatically shown when `maxLength` is set. */
  showCount?: boolean;
  locale?: EditorLocaleInput;
  autofocus?: boolean;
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
   * Used when the editor is created (changing it later needs a remount).
   */
  highlight?: EditorHighlighter;
  /**
   * Markdown input shortcuts (`# `, `**bold**`, `[text](url)`, `++underline++`, ...) and
   * Markdown paste conversions. Read when the editor is created. Defaults to true.
   */
  markdownShortcuts?: boolean;
  /** Clean external HTML pastes through the shared sanitizer. Read when the editor is created. */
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
  top: number;
  left: number;
  canRemove: boolean;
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

export const KEditor = defineComponent({
  name: "KEditor",
  props: {
    modelValue: { type: [String, Object] as PropType<string | JSONContent>, default: undefined },
    defaultValue: { type: [String, Object] as PropType<string | JSONContent>, default: undefined },
    format: { type: String as PropType<EditorOutputFormat>, default: "html" },
    placeholder: { type: String, default: undefined },
    readOnly: { type: Boolean, default: false },
    disabled: { type: Boolean, default: false },
    maxLength: { type: Number, default: undefined },
    toolbar: {
      type: [Array, Boolean] as PropType<ToolbarItemName[] | false>,
      default: undefined,
    },
    showCount: { type: Boolean, default: false },
    locale: {
      type: [String, Object] as PropType<EditorLocaleInput>,
      default: undefined,
    },
    autofocus: { type: Boolean, default: false },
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
    const initialPlaceholder = props.placeholder ?? resolveLocale(props.locale).placeholder;
    const initialContent = props.modelValue ?? props.defaultValue ?? "";
    const initialMarkdownShortcuts = props.markdownShortcuts !== false;
    const initialPasteClean = props.pasteClean !== false;

    const rootRef = ref<HTMLElement | null>(null);
    const panelRef = ref<HTMLElement | null>(null);
    const fileInputRef = ref<HTMLInputElement | null>(null);
    const linkPanel = ref<LinkPanelState | null>(null);
    const isFullscreen = ref(false);

    const emitChange = (editor: Editor) => {
      const html = editor.getHTML();
      const json = editor.getJSON();
      const payload: EditorChangePayload = { html, json, text: editor.getText(), editor };
      const value = props.format === "json" ? json : html;
      emit("update:modelValue", value);
      emit("change", value, payload);
    };

    const editor = useEditor({
      extensions: createEditorExtensions({
        placeholder: initialPlaceholder,
        maxLength: props.maxLength,
        highlighter: props.highlight,
        markdownShortcuts: initialMarkdownShortcuts,
        pasteClean: initialPasteClean,
      }),
      content: initialContent,
      editable: !(props.readOnly || props.disabled),
      enableInputRules: initialMarkdownShortcuts,
      enablePasteRules: initialMarkdownShortcuts,
      autofocus: props.autofocus ? "end" : false,
      onUpdate: ({ editor: current }) => emitChange(current),
      onTransaction: () => {
        tick.value += 1;
        // Any document or selection change makes the open link panel stale.
        if (linkPanel.value) linkPanel.value = null;
      },
      onCreate: ({ editor: current }) => emit("ready", current),
      onFocus: ({ event }) => emit("focus", event as FocusEvent),
      onBlur: ({ event }) => emit("blur", event as FocusEvent),
    });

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
      const draft = getLinkDraft(current);
      const position = getLinkPanelPosition(root, anchor);
      linkPanel.value = { ...draft, ...position, canRemove: !!getLinkInfo(current) };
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

    const getImageOptions = (): EditorImageOptions | undefined => {
      if (!props.upload) return undefined;
      return {
        upload: props.upload,
        accept: props.accept,
        maxSize: props.maxSize,
        multiple: props.multiple,
        onError: (error) => emit("uploadError", error),
      };
    };

    const requestImage = () => {
      const input = fileInputRef.value;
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
      if (!shouldExitFullscreen(event, isFullscreen.value)) return;
      event.preventDefault();
      exitFullscreen();
    };

    const onFileInputChange = (event: Event) => {
      const input = event.target as HTMLInputElement;
      const files = input.files ? Array.from(input.files) : [];
      input.value = "";
      const current = editor.value;
      const options = getImageOptions();
      if (!current || !options || files.length === 0) return;
      void uploadImages(current, files, options);
    };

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

    const onDocumentMousedown = (event: MouseEvent) => {
      if (!linkPanel.value) return;
      const target = event.target as Element | null;
      if (target && typeof target.closest === "function") {
        // Clicks inside the panel and on the link toggle button are handled by their own handlers.
        if (target.closest(".k-editor-link-panel")) return;
        if (target.closest('[data-item="link"]')) return;
      }
      closeLinkPanel();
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
      exitFullscreen();
      unbindImageEvents?.();
    });

    watch(
      () => props.modelValue,
      (value) => {
        const current = editor.value;
        if (!current || value === undefined) return;
        const currentValue = props.format === "json" ? current.getJSON() : current.getHTML();
        if (contentEquals(value, currentValue)) return;
        current.commands.setContent(value, { emitUpdate: false });
        tick.value += 1;
      },
    );

    watch(
      () => [props.readOnly, props.disabled],
      () => {
        editor.value?.setEditable(!(props.readOnly || props.disabled));
      },
    );

    const groups = computed(() => {
      // Re-evaluate toolbar state on every transaction.
      void tick.value;
      const items =
        props.toolbar === undefined
          ? getDefaultToolbar({ imageUpload: !!props.upload })
          : props.toolbar;
      return resolveToolbar(items);
    });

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
      getHTML: () => editor.value?.getHTML() ?? "",
      getJSON: () => editor.value?.getJSON() ?? emptyDoc(),
      getText: () => editor.value?.getText() ?? "",
      getCharacterCount: () => (editor.value ? getCharacterCount(editor.value) : 0),
      setContent: (value, _format = "html") => {
        const current = editor.value;
        if (!current) return;
        current.commands.setContent(value, { emitUpdate: false });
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

    return () => {
      const current = editor.value;
      const suite = locale.value;
      const showToolbar = current && groups.value.length > 0;
      const panel = linkPanel.value;

      return (
        <div
          ref={(el: unknown) => {
            rootRef.value = el instanceof HTMLElement ? el : null;
          }}
          class={[
            "k-editor",
            {
              "is-disabled": props.disabled,
              "is-readonly": props.readOnly,
              "is-fullscreen": isFullscreen.value,
            },
          ]}
          aria-disabled={props.disabled ? "true" : undefined}
        >
          {showToolbar && (
            <div class="k-editor-toolbar" role="toolbar" aria-label={suite.toolbar}>
              {groups.value.map((group) => (
                <div class="k-editor-toolbar-group" key={group.name}>
                  {group.items.map((item) => {
                    const state = current
                      ? getToolbarItemState(item, current, { fullscreen: isFullscreen.value })
                      : { active: false, disabled: true };
                    const label =
                      suite[
                        state.active && item.activeLabelKey ? item.activeLabelKey : item.labelKey
                      ];
                    const icon = state.active && item.activeIcon ? item.activeIcon : item.icon;
                    return (
                      <button
                        key={item.name}
                        type="button"
                        data-item={item.name}
                        class={["k-editor-toolbar-item", { "is-active": state.active }]}
                        title={label}
                        aria-label={label}
                        aria-pressed={item.isActive ? state.active : undefined}
                        disabled={
                          state.disabled ||
                          props.disabled ||
                          (item.name === "image" && !props.upload)
                        }
                        onMousedown={(event: MouseEvent) => event.preventDefault()}
                        onClick={(event: MouseEvent) => {
                          if (!current) return;
                          const button = event.currentTarget as HTMLElement;
                          item.run(current, {
                            requestLink: (target) => requestLink(target, button),
                            requestImage,
                            toggleFullscreen,
                          });
                        }}
                      >
                        <ToolbarIcon name={icon} />
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
          {current && tableInfo.value && !props.readOnly && !props.disabled && (
            <div class="k-editor-table-bar" role="toolbar" aria-label={suite.tableBar}>
              {tableActions.map((action) => {
                const label = suite[action.labelKey];
                return (
                  <button
                    key={action.name}
                    type="button"
                    data-table-action={action.name}
                    class={["k-editor-table-action", { "is-danger": action.danger }]}
                    title={label}
                    aria-label={label}
                    disabled={action.isDisabled ? action.isDisabled(current) : false}
                    onMousedown={(event: MouseEvent) => event.preventDefault()}
                    onClick={() => action.run(current)}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          )}
          {current && codeInfo.value && !props.readOnly && !props.disabled && (
            <div class="k-editor-code-bar" role="toolbar" aria-label={suite.codeBar}>
              <span class="k-editor-code-label">{suite.codeLanguage}</span>
              <select
                class="k-editor-code-language"
                data-code-language
                aria-label={suite.codeLanguage}
                value={codeInfo.value.language}
                onChange={(event: Event) => {
                  setCodeBlockLanguage(current, (event.target as HTMLSelectElement).value);
                }}
              >
                {getCodeLanguageOptions(codeInfo.value.language).map((option) => (
                  <option
                    key={option.value}
                    value={option.value}
                    selected={option.value === codeInfo.value?.language}
                  >
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          )}
          {props.upload && (
            <input
              ref={(el: unknown) => {
                fileInputRef.value = el instanceof HTMLInputElement ? el : null;
              }}
              class="k-editor-file-input"
              type="file"
              accept={props.accept ?? DEFAULT_IMAGE_ACCEPT}
              multiple={props.multiple}
              aria-hidden="true"
              tabindex={-1}
              onChange={onFileInputChange}
            />
          )}
          {panel && current && (
            <div
              ref={(el: unknown) => {
                panelRef.value = el instanceof HTMLElement ? el : null;
              }}
              class="k-editor-link-panel"
              role="dialog"
              aria-label={suite.linkPanel}
              style={{ top: `${panel.top}px`, left: `${panel.left}px` }}
              onKeydown={onPanelKeydown}
            >
              <label class="k-editor-link-field">
                <span class="k-editor-link-label">{suite.linkUrl}</span>
                <input
                  class="k-editor-link-input"
                  data-field="href"
                  type="text"
                  inputmode="url"
                  value={panel.href}
                  placeholder={suite.linkUrlPlaceholder}
                  onInput={(event: Event) => {
                    updateLinkField("href", (event.target as HTMLInputElement).value);
                  }}
                />
              </label>
              <label class="k-editor-link-field">
                <span class="k-editor-link-label">{suite.linkText}</span>
                <input
                  class="k-editor-link-input"
                  data-field="text"
                  type="text"
                  value={panel.text}
                  placeholder={suite.linkTextPlaceholder}
                  onInput={(event: Event) => {
                    updateLinkField("text", (event.target as HTMLInputElement).value);
                  }}
                />
              </label>
              <div class="k-editor-link-actions">
                <button
                  type="button"
                  class="k-editor-link-action is-primary"
                  data-action="apply"
                  onClick={submitLinkPanel}
                >
                  {suite.linkApply}
                </button>
                {panel.canRemove && (
                  <button
                    type="button"
                    class="k-editor-link-action is-danger"
                    data-action="remove"
                    onClick={removeLinkFromPanel}
                  >
                    {suite.linkRemove}
                  </button>
                )}
                <button
                  type="button"
                  class="k-editor-link-action"
                  data-action="cancel"
                  onClick={() => closeLinkPanel(true)}
                >
                  {suite.linkCancel}
                </button>
              </div>
            </div>
          )}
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
