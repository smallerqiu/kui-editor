import { Extension } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { Editor } from "./types";
import {
  DEFAULT_CODE_LANGUAGE,
  highlightCode,
  normalizeLanguage,
  type EditorHighlighter,
} from "./highlight";

export interface CodeHighlightOptions {
  /**
   * Custom syntax highlighter. Omit to use the dependency-free built-in tokenizer.
   * Read when the editor is created; changing it later requires recreating the editor.
   */
  highlighter?: EditorHighlighter;
}

export interface EditorCodeBlockInfo {
  /** Normalized language of the code block containing the selection (`text` when untagged). */
  language: string;
}

const codeHighlightPluginKey = new PluginKey<DecorationSet>("codeHighlight");

function buildDecorations(doc: ProseMirrorNode, highlighter?: EditorHighlighter, cache=new WeakMap<ProseMirrorNode,ReturnType<typeof highlightCode>>()): DecorationSet {
  const decorations: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name !== "codeBlock") return true;
    const code = node.textContent;
    if (!code) return false;
    const language = normalizeLanguage(node.attrs.language as string | null | undefined);
    let offset = pos + 1;
    let tokens=cache.get(node);
    if(!tokens){
      tokens=highlightCode(code,language,highlighter);
      cache.set(node,tokens);
    }
    for (const token of tokens) {
      const from = offset;
      const to = offset + token.text.length;
      if (token.type !== "plain" && to > from) {
        decorations.push(Decoration.inline(from, to, { class: `k-editor-token-${token.type}` }));
      }
      offset = to;
    }
    return false;
  });
  return DecorationSet.create(doc, decorations);
}

/**
 * Renders syntax colors as ProseMirror inline decorations, so the document schema and
 * HTML/JSON output stay identical to plain StarterKit code blocks.
 */
export const CodeHighlight = Extension.create<CodeHighlightOptions>({
  name: "codeHighlight",

  addOptions() {
    return { highlighter: undefined };
  },

  addProseMirrorPlugins() {
    const highlighter = this.options.highlighter;
    const cache=new WeakMap<ProseMirrorNode,ReturnType<typeof highlightCode>>();
    return [
      new Plugin<DecorationSet>({
        key: codeHighlightPluginKey,
        state: {
          init: (_config, { doc }) => buildDecorations(doc, highlighter,cache),
          apply: (tr, value, _oldState, newState) =>
            tr.docChanged ? buildDecorations(newState.doc, highlighter,cache) : value,
        },
        props: {
          decorations: (state) => codeHighlightPluginKey.getState(state) ?? DecorationSet.empty,
        },
      }),
    ];
  },
});

function findCodeBlock(editor: Editor): { node: ProseMirrorNode; pos: number } | null {
  const selection = editor.state.selection as unknown as { node?: ProseMirrorNode };
  if (selection.node?.type.name === "codeBlock") {
    return { node: selection.node, pos: editor.state.selection.from };
  }
  const { $from } = editor.state.selection;
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    const node = $from.node(depth);
    if (node.type.name === "codeBlock") {
      return { node, pos: $from.before(depth) };
    }
  }
  return null;
}

/** Language info when the selection is inside a code block, otherwise null. */
export function getCodeBlockInfo(editor: Editor): EditorCodeBlockInfo | null {
  const found = findCodeBlock(editor);
  if (!found) return null;
  return {
    language: normalizeLanguage(found.node.attrs.language as string | null | undefined),
  };
}

/**
 * Change the language of the code block containing the selection.
 * Pass `"text"` (or an empty value) to clear the language tag. Returns true when handled.
 */
export function setCodeBlockLanguage(editor: Editor, language?: string | null): boolean {
  const found = findCodeBlock(editor);
  if (!found) return false;
  const normalized = normalizeLanguage(language);
  const nextLanguage = normalized === DEFAULT_CODE_LANGUAGE ? null : normalized;
  if ((found.node.attrs.language ?? null) === nextLanguage) return true;
  const tr = editor.state.tr.setNodeMarkup(found.pos, undefined, {
    ...found.node.attrs,
    language: nextLanguage,
  });
  editor.view.dispatch(tr);
  return true;
}

/** Plain text of the code block containing the selection, or null when outside a code block. */
export function getCodeBlockText(editor: Editor): string | null {
  return findCodeBlock(editor)?.node.textContent ?? null;
}

/**
 * Copy text to the system clipboard. Uses the async Clipboard API when available and
 * falls back to a hidden textarea + `execCommand("copy")` (older browsers / non-secure origins).
 * Resolves false when neither path is available or the copy was rejected.
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to the legacy path.
  }
  try {
    if (typeof document === "undefined" || !document.body) return false;
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "-9999px";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const ok = typeof document.execCommand === "function" ? document.execCommand("copy") : false;
    textarea.remove();
    return ok;
  } catch {
    return false;
  }
}

/** Copy the plain text of the code block containing the selection. Resolves true on success. */
export async function copyCodeBlock(editor: Editor): Promise<boolean> {
  const text = getCodeBlockText(editor);
  if (text === null) return false;
  return copyTextToClipboard(text);
}
