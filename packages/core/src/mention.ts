import type { Extensions } from "@tiptap/core";
import { Mention } from "@tiptap/extension-mention";
import { PluginKey } from "@tiptap/pm/state";
import type { SuggestionKeyDownProps, SuggestionProps } from "@tiptap/suggestion";
import type { Editor } from "./types";
import type { EditorMentionPopupRenderer, EditorMentionPopupState, EditorUiMount } from "./ui";

export interface EditorMentionItem {
  id: string;
  label: string;
  /** Secondary line shown in the suggestion popup (not stored in the document). */
  description?: string;
}

/**
 * @mention configuration. Typing the trigger character opens a popup listing the items
 * returned by `items(query)`; selecting inserts a `mention` node with `id` / `label`.
 */
export interface EditorMentionOptions {
  /** Users (or other entities) matching the typed query. May be async. */
  items: (query: string) => EditorMentionItem[] | Promise<EditorMentionItem[]>;
  /** Trigger character. Defaults to `"@"`. */
  char?: string;
  /** Called after an item is inserted (for notifications, analytics, ...). */
  onSelect?: (item: EditorMentionItem, editor: Editor) => void;
}

interface MentionRendererState {
  popup: HTMLDivElement | null;
  items: EditorMentionItem[];
  selected: number;
  props: SuggestionProps<EditorMentionItem, { id: string; label: string }> | null;
  unmount: (() => void) | null;
  mount: EditorUiMount<EditorMentionPopupState> | null;
  options: EditorMentionOptions;
  editor: Editor | null;
}

export interface MentionUi {
  /** Shell renderer for the suggestion items (kui Button in both shells). */
  renderPopup?: EditorMentionPopupRenderer;
}

function createMentionRenderer(options: EditorMentionOptions, ui?: MentionUi) {
  const state: MentionRendererState = {
    popup: null,
    items: [],
    selected: 0,
    props: null,
    unmount: null,
    mount: null,
    options,
    editor: null,
  };

  const teardownMount = () => {
    if (state.unmount) {
      state.unmount();
      state.unmount = null;
    }
  };

  const choose = (index: number) => {
    const item = state.items[index];
    const props = state.props;
    if (!item || !props) return;
    props.command({ id: item.id, label: item.label });
    if (state.editor) state.options.onSelect?.(item, state.editor);
  };

  const render = () => {
    let popup = state.popup;
    if (!popup) {
      popup = document.createElement("div");
      popup.className = "k-editor-mention-popup";
      popup.setAttribute("role", "listbox");
      popup.contentEditable = "false";
      state.popup = popup;
    }
    // The popup is mounted on document.body, outside the editor root, so mirror the
    // editor's forced color scheme (theme="dark" / theme="light") onto the popup.
    const editorRoot = state.editor?.view?.dom?.closest?.(".k-editor");
    popup.classList.toggle("is-dark", Boolean(editorRoot?.classList.contains("is-dark")));
    popup.classList.toggle("is-light", Boolean(editorRoot?.classList.contains("is-light")));
    if (state.items.length === 0) {
      state.mount?.unmount();
      state.mount = null;
      popup.style.display = "none";
      teardownMount();
      return;
    }
    popup.style.display = "";
    const nextState: EditorMentionPopupState = {
      char: options.char ?? "@",
      items: state.items,
      selected: state.selected,
      onChoose: choose,
    };
    if (ui?.renderPopup) {
      if (state.mount) state.mount.update(nextState);
      else state.mount = ui.renderPopup(popup, nextState);
    }
  };

  const mountIfNeeded = (props: SuggestionProps<EditorMentionItem, { id: string; label: string }>) => {
    if (!state.popup || state.unmount || state.items.length === 0) return;
    state.unmount = props.mount(state.popup);
  };

  return {
    onStart: (props: SuggestionProps<EditorMentionItem, { id: string; label: string }>) => {
      state.editor = props.editor as unknown as Editor;
      state.props = props;
      state.items = props.items;
      state.selected = 0;
      render();
      mountIfNeeded(props);
    },
    onUpdate: (props: SuggestionProps<EditorMentionItem, { id: string; label: string }>) => {
      state.editor = props.editor as unknown as Editor;
      state.props = props;
      state.items = props.items;
      state.selected = Math.min(state.selected, Math.max(0, state.items.length - 1));
      render();
      mountIfNeeded(props);
    },
    onKeyDown: ({ event }: SuggestionKeyDownProps): boolean => {
      if (!state.props || state.items.length === 0) return false;
      if (event.key === "ArrowDown") {
        state.selected = (state.selected + 1) % state.items.length;
        render();
        return true;
      }
      if (event.key === "ArrowUp") {
        state.selected = (state.selected - 1 + state.items.length) % state.items.length;
        render();
        return true;
      }
      if (event.key === "Enter" || event.key === "Tab") {
        choose(state.selected);
        return true;
      }
      if (event.key === "Escape") {
        teardownMount();
        if (state.popup) state.popup.style.display = "none";
        return true;
      }
      return false;
    },
    onExit: () => {
      teardownMount();
      state.mount?.unmount();
      state.mount = null;
      if (state.popup) {
        state.popup.remove();
        state.popup = null;
      }
      state.items = [];
      state.props = null;
    },
  };
}

/** Builds the TipTap Mention extension with the KEditor popup renderer. */
export function createMentionExtension(
  options: EditorMentionOptions,
  ui?: MentionUi,
): Extensions {
  const char = options.char ?? "@";
  return [
    Mention.configure({
      HTMLAttributes: { class: "k-editor-mention" },
      deleteTriggerWithBackspace: true,
      suggestion: {
        char,
        pluginKey: new PluginKey("kuiMention"),
        items: ({ query }) => options.items(query),
        render: () => createMentionRenderer(options, ui),
      },
    }),
  ];
}
