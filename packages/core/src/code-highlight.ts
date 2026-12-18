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

function buildDecorations(doc: ProseMirrorNode, highlighter?: EditorHighlighter): DecorationSet {
  const decorations: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name !== "codeBlock") return true;
    const code = node.textContent;
    if (!code) return false;
    const language = normalizeLanguage(node.attrs.language as string | null | undefined);
    let offset = pos + 1;
    for (const token of highlightCode(code, language, highlighter)) {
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
    return [
      new Plugin<DecorationSet>({
        key: codeHighlightPluginKey,
        state: {
          init: (_config, { doc }) => buildDecorations(doc, highlighter),
          apply: (tr, value, _oldState, newState) =>
            tr.docChanged ? buildDecorations(newState.doc, highlighter) : value,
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
