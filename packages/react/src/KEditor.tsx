import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { EditorContent, useEditor } from "@tiptap/react";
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
  type EditorImageUploadHandler,
  type EditorLocaleInput,
  type EditorOutputFormat,
  type EditorUploadError,
  type JSONContent,
  type KEditorHandle,
  type ToolbarContext,
  type ToolbarItemName,
} from "@kui-editor/core";
import "@kui-editor/core/style.css";
import { ToolbarIcon } from "./icons";

export interface KEditorProps {
  /** Controlled value. Format follows `format` (html string by default). */
  value?: string | JSONContent;
  /** Uncontrolled initial content. */
  defaultValue?: string | JSONContent;
  /** Format of the value passed to `onChange`. Defaults to "html". */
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
  /** Set to false for SSR (Next.js); defaults to true in the browser. */
  immediatelyRender?: boolean;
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
   * Read when the editor is created; changing it later requires a remount.
   */
  highlight?: EditorHighlighter;
  /**
   * Markdown input shortcuts (`# `, `**bold**`, `[text](url)`, `++underline++`, ...) and
   * Markdown paste conversions. Read when the editor is created. Defaults to true.
   */
  markdownShortcuts?: boolean;
  /** Clean external HTML pastes through the shared sanitizer. Read when the editor is created. */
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

export const KEditor = forwardRef<KEditorHandle, KEditorProps>(function KEditor(props, ref) {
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
    className,
    style,
  } = props;

  const latest = useRef(props);
  latest.current = props;

  const locale = resolveLocale(props.locale);
  const initialContentRef = useRef<string | JSONContent>(props.value ?? props.defaultValue ?? "");
  const initialContent = initialContentRef.current;

  const rootRef = useRef<HTMLDivElement>(null);
  const panelElRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [linkPanel, setLinkPanel] = useState<LinkPanelState | null>(null);
  const linkPanelRef = useRef<LinkPanelState | null>(null);
  linkPanelRef.current = linkPanel;
  const panelOpen = linkPanel !== null;
  const [fullscreen, setFullscreen] = useState(false);

  const extensions = useMemo(
    () =>
      createEditorExtensions({
        placeholder: latest.current.placeholder ?? resolveLocale(latest.current.locale).placeholder,
        maxLength,
        highlighter: highlight,
        markdownShortcuts,
        pasteClean,
      }),
    [props.placeholder, props.locale, maxLength, highlight, markdownShortcuts, pasteClean],
  );

  const emitChange = useCallback((current: Editor) => {
    const p = latest.current;
    const html = current.getHTML();
    const json = current.getJSON();
    const payload: EditorChangePayload = { html, json, text: current.getText(), editor: current };
    const value = p.format === "json" ? json : html;
    p.onChange?.(value, payload);
  }, []);

  const onUpdate = useCallback(
    ({ editor: current }: { editor: Editor }) => emitChange(current),
    [emitChange],
  );
  const onTransaction = useCallback(() => {
    // Any document or selection change makes the open link panel stale.
    if (!linkPanelRef.current) return;
    linkPanelRef.current = null;
    setLinkPanel(null);
  }, []);
  const onBaseFocus = useCallback(({ event }: { event: FocusEvent }) => {
    latest.current.onFocus?.(event);
  }, []);
  const onBaseBlur = useCallback(({ event }: { event: FocusEvent }) => {
    latest.current.onBlur?.(event);
  }, []);
  const onCreate = useCallback(({ editor: current }: { editor: Editor }) => {
    latest.current.onReady?.(current);
  }, []);

  const editor = useEditor({
    extensions,
    content: initialContent,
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
  });

  const editable = !(readOnly || disabled);
  useEffect(() => {
    if (!editor) return;
    editor.setEditable(editable);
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

  useEffect(() => {
    if (!fullscreen) return;
    const handleKeydown = (event: KeyboardEvent) => {
      if (!shouldExitFullscreen(event, true)) return;
      event.preventDefault();
      setFullscreen(false);
    };
    document.addEventListener("keydown", handleKeydown);
    return () => document.removeEventListener("keydown", handleKeydown);
  }, [fullscreen]);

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
          onError: (error) => latest.current.onUploadError?.(error),
        };
      },
    );
  }, [editor]);

  useEffect(() => {
    if (!editor) return;
    const p = latest.current;
    if (p.value === undefined) return;
    const currentValue = p.format === "json" ? editor.getJSON() : editor.getHTML();
    if (contentEquals(p.value, currentValue)) return;
    editor.commands.setContent(p.value, { emitUpdate: false });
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
      const panel: LinkPanelState = {
        ...getLinkDraft(current),
        ...getLinkPanelPosition(root, anchor),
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
    const input = fileInputRef.current;
    if (!input) return;
    input.value = "";
    input.click();
  }, []);

  const toolbarContextFor = useCallback(
    (anchor: HTMLElement): ToolbarContext => ({
      requestLink: (current) => requestLink(current, anchor),
      requestImage,
      toggleFullscreen,
    }),
    [requestLink, requestImage, toggleFullscreen],
  );

  const handleFileInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const files = input.files ? Array.from(input.files) : [];
    input.value = "";
    const p = latest.current;
    if (!editor || !p.upload || files.length === 0) return;
    void uploadImages(editor, files, {
      upload: p.upload,
      accept: p.accept,
      maxSize: p.maxSize,
      multiple: p.multiple,
      onError: (error) => latest.current.onUploadError?.(error),
    });
  };

  // Focus and select the URL input whenever the panel transitions from closed to open.
  useEffect(() => {
    if (!panelOpen) return;
    const input = panelElRef.current?.querySelector<HTMLInputElement>('[data-field="href"]');
    input?.focus();
    input?.select();
  }, [panelOpen]);

  // Close on any mousedown outside the panel (the link toolbar button toggles via its own click).
  useEffect(() => {
    if (!panelOpen) return;
    const handleMousedown = (event: MouseEvent) => {
      const target = event.target as Element | null;
      if (target && typeof target.closest === "function") {
        if (target.closest(".k-editor-link-panel")) return;
        if (target.closest('[data-item="link"]')) return;
      }
      closeLinkPanel();
    };
    document.addEventListener("mousedown", handleMousedown);
    return () => document.removeEventListener("mousedown", handleMousedown);
  }, [panelOpen, closeLinkPanel]);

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
      getHTML: () => editor?.getHTML() ?? "",
      getJSON: () => editor?.getJSON() ?? emptyDoc(),
      getText: () => editor?.getText() ?? "",
      getCharacterCount: () => (editor ? getCharacterCount(editor) : 0),
      setContent: (value, _format = "html") => {
        if (!editor) return;
        editor.commands.setContent(value, { emitUpdate: false });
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

  const groups = resolveToolbar(
    toolbar === undefined ? getDefaultToolbar({ imageUpload: !!upload }) : toolbar,
  );
  const tableInfo = editor ? getTableInfo(editor) : null;
  const codeInfo = editor ? getCodeBlockInfo(editor) : null;
  const count = editor ? getCharacterCount(editor) : 0;
  const limitReached = !!maxLength && count >= maxLength;
  const showFooter = showCount || !!maxLength;
  const rootClassName = [
    "k-editor",
    disabled ? "is-disabled" : "",
    readOnly ? "is-readonly" : "",
    fullscreen ? "is-fullscreen" : "",
    className ?? "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      ref={rootRef}
      className={rootClassName}
      style={style}
      aria-disabled={disabled ? "true" : undefined}
    >
      {editor && groups.length > 0 && (
        <div className="k-editor-toolbar" role="toolbar" aria-label={locale.toolbar}>
          {groups.map((group) => (
            <div className="k-editor-toolbar-group" key={group.name}>
              {group.items.map((item) => {
                const state = getToolbarItemState(item, editor, { fullscreen });
                const label =
                  locale[state.active && item.activeLabelKey ? item.activeLabelKey : item.labelKey];
                const icon = state.active && item.activeIcon ? item.activeIcon : item.icon;
                return (
                  <button
                    key={item.name}
                    type="button"
                    data-item={item.name}
                    className={`k-editor-toolbar-item${state.active ? " is-active" : ""}`}
                    title={label}
                    aria-label={label}
                    aria-pressed={item.isActive ? state.active : undefined}
                    disabled={state.disabled || disabled || (item.name === "image" && !upload)}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={(event) => item.run(editor, toolbarContextFor(event.currentTarget))}
                  >
                    <ToolbarIcon name={icon} />
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      )}
      {editor && tableInfo && !(readOnly || disabled) && (
        <div className="k-editor-table-bar" role="toolbar" aria-label={locale.tableBar}>
          {tableActions.map((action) => {
            const label = locale[action.labelKey];
            const actionDisabled = action.isDisabled ? action.isDisabled(editor) : false;
            return (
              <button
                key={action.name}
                type="button"
                data-table-action={action.name}
                className={`k-editor-table-action${action.danger ? " is-danger" : ""}`}
                title={label}
                aria-label={label}
                disabled={actionDisabled}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => action.run(editor)}
              >
                {label}
              </button>
            );
          })}
        </div>
      )}
      {editor && codeInfo && !(readOnly || disabled) && (
        <div className="k-editor-code-bar" role="toolbar" aria-label={locale.codeBar}>
          <span className="k-editor-code-label">{locale.codeLanguage}</span>
          <select
            className="k-editor-code-language"
            data-code-language
            aria-label={locale.codeLanguage}
            value={codeInfo.language}
            onChange={(event) => {
              setCodeBlockLanguage(editor, event.target.value);
            }}
          >
            {getCodeLanguageOptions(codeInfo.language).map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      )}
      {upload && (
        <input
          ref={fileInputRef}
          className="k-editor-file-input"
          type="file"
          accept={accept ?? DEFAULT_IMAGE_ACCEPT}
          multiple={multiple}
          aria-hidden="true"
          tabIndex={-1}
          onChange={handleFileInputChange}
        />
      )}
      {linkPanel && (
        <div
          ref={panelElRef}
          className="k-editor-link-panel"
          role="dialog"
          aria-label={locale.linkPanel}
          style={{ top: linkPanel.top, left: linkPanel.left }}
          onKeyDown={onPanelKeydown}
        >
          <label className="k-editor-link-field">
            <span className="k-editor-link-label">{locale.linkUrl}</span>
            <input
              className="k-editor-link-input"
              data-field="href"
              type="text"
              inputMode="url"
              value={linkPanel.href}
              placeholder={locale.linkUrlPlaceholder}
              onChange={(event) => updatePanel({ href: event.target.value })}
            />
          </label>
          <label className="k-editor-link-field">
            <span className="k-editor-link-label">{locale.linkText}</span>
            <input
              className="k-editor-link-input"
              data-field="text"
              type="text"
              value={linkPanel.text}
              placeholder={locale.linkTextPlaceholder}
              onChange={(event) => updatePanel({ text: event.target.value })}
            />
          </label>
          <div className="k-editor-link-actions">
            <button
              type="button"
              className="k-editor-link-action is-primary"
              data-action="apply"
              onClick={submitLinkPanel}
            >
              {locale.linkApply}
            </button>
            {linkPanel.canRemove && (
              <button
                type="button"
                className="k-editor-link-action is-danger"
                data-action="remove"
                onClick={removeLinkFromPanel}
              >
                {locale.linkRemove}
              </button>
            )}
            <button
              type="button"
              className="k-editor-link-action"
              data-action="cancel"
              onClick={() => closeLinkPanel(true)}
            >
              {locale.linkCancel}
            </button>
          </div>
        </div>
      )}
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
