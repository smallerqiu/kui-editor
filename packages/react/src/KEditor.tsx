import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  type CSSProperties,
} from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import {
  applyLink,
  createEditorExtensions,
  getCharacterCount,
  getToolbarItemState,
  resolveLocale,
  resolveToolbar,
  type Editor,
  type EditorChangePayload,
  type EditorLocaleInput,
  type EditorOutputFormat,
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
  /** Custom link handler. Defaults to a prompt() dialog. */
  requestLink?: (editor: Editor, currentHref: string) => void;
  onChange?: (value: string | JSONContent, payload: EditorChangePayload) => void;
  onFocus?: (event: FocusEvent) => void;
  onBlur?: (event: FocusEvent) => void;
  onReady?: (editor: Editor) => void;
  className?: string;
  style?: CSSProperties;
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
    className,
    style,
  } = props;

  const latest = useRef(props);
  latest.current = props;

  const locale = resolveLocale(props.locale);
  const initialContentRef = useRef<string | JSONContent>(props.value ?? props.defaultValue ?? "");
  const initialContent = initialContentRef.current;

  const extensions = useMemo(
    () =>
      createEditorExtensions({
        placeholder: latest.current.placeholder ?? resolveLocale(latest.current.locale).placeholder,
        maxLength,
      }),
    [props.placeholder, props.locale, maxLength],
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
  const onBaseFocus = useCallback(({ event }: { event: FocusEvent }) => {
    latest.current.onFocus?.(event);
  }, []);
  const onBaseBlur = useCallback(({ event }: { event: FocusEvent }) => {
    latest.current.onBlur?.(event);
  }, []);
  const onCreate = useCallback(({ editor: current }: { editor: Editor }) => {
    latest.current.onReady?.(current);
  }, []);

  const requestLink = useCallback((current: Editor) => {
    const p = latest.current;
    const currentHref = (current.getAttributes("link").href as string | undefined) ?? "";
    if (p.requestLink) {
      p.requestLink(current, currentHref);
      return;
    }
    if (typeof window === "undefined") return;
    const href = window.prompt(resolveLocale(p.locale).linkPrompt, currentHref);
    if (href === null) return;
    applyLink(current, href);
  }, []);
  const toolbarContext = useMemo<ToolbarContext>(() => ({ requestLink }), [requestLink]);

  const editor = useEditor({
    extensions,
    content: initialContent,
    editable: !(readOnly || disabled),
    autofocus: autofocus ? "end" : false,
    immediatelyRender: immediatelyRender ?? typeof window !== "undefined",
    shouldRerenderOnTransaction: true,
    onUpdate,
    onFocus: onBaseFocus,
    onBlur: onBaseBlur,
    onCreate,
  });

  const editable = !(readOnly || disabled);
  useEffect(() => {
    if (!editor) return;
    editor.setEditable(editable);
  }, [editor, editable]);

  useEffect(() => {
    if (!editor) return;
    const p = latest.current;
    if (p.value === undefined) return;
    const currentValue = p.format === "json" ? editor.getJSON() : editor.getHTML();
    if (contentEquals(p.value, currentValue)) return;
    editor.commands.setContent(p.value, { emitUpdate: false });
  }, [editor, props.value, props.format]);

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

  const groups = resolveToolbar(toolbar);
  const count = editor ? getCharacterCount(editor) : 0;
  const limitReached = !!maxLength && count >= maxLength;
  const showFooter = showCount || !!maxLength;
  const rootClassName = [
    "k-editor",
    disabled ? "is-disabled" : "",
    readOnly ? "is-readonly" : "",
    className ?? "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={rootClassName} style={style} aria-disabled={disabled ? "true" : undefined}>
      {editor && groups.length > 0 && (
        <div className="k-editor-toolbar" role="toolbar" aria-label={locale.toolbar}>
          {groups.map((group) => (
            <div className="k-editor-toolbar-group" key={group.name}>
              {group.items.map((item) => {
                const state = getToolbarItemState(item, editor);
                const label = locale[item.labelKey];
                return (
                  <button
                    key={item.name}
                    type="button"
                    className={`k-editor-toolbar-item${state.active ? " is-active" : ""}`}
                    title={label}
                    aria-label={label}
                    aria-pressed={item.isActive ? state.active : undefined}
                    disabled={state.disabled || disabled}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => item.run(editor, toolbarContext)}
                  >
                    <ToolbarIcon name={item.icon} />
                  </button>
                );
              })}
            </div>
          ))}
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
