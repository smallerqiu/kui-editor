import type { Editor, JSONContent } from "./types";

/** Context passed to the AI writing adapter. */
export interface EditorAIRequest {
  /** Instruction typed by the user in the AI panel. */
  prompt: string;
  /** Plain text selected before invoking AI ("" for a collapsed cursor). */
  selection: string;
  /** Plain text before the selection, capped to the last 2000 characters. */
  before: string;
  /** Plain text after the selection, capped to the first 2000 characters. */
  after: string;
  /** Aborted when the user cancels or closes the panel. */
  signal: AbortSignal;
}

/** AI writing adapter. Return plain text; newlines become paragraphs. */
export type EditorAIHandler = (request: EditorAIRequest) => Promise<string> | string;

export interface EditorAIOptions {
  /** Enables the AI toolbar item and handles generation. */
  write: EditorAIHandler;
  /** Default instruction prefilled in the panel (overrides the localized default). */
  prompt?: string;
}

export interface EditorAIRange {
  from: number;
  to: number;
}

export interface EditorAIPreparedRequest extends EditorAIRange {
  request: EditorAIRequest;
}

const AI_CONTEXT_LIMIT = 2000;

/** Collect selection/context around the current selection for an AI request. */
export function createAIRequest(
  editor: Editor,
  prompt: string,
  signal: AbortSignal,
): EditorAIPreparedRequest {
  const { doc, selection } = editor.state;
  const from = selection.from;
  const to = selection.to;
  const selectionText = doc.textBetween(from, to, "\n");
  const before = doc.textBetween(0, from, "\n").slice(-AI_CONTEXT_LIMIT);
  const after = doc.textBetween(to, doc.content.size, "\n").slice(0, AI_CONTEXT_LIMIT);
  return {
    from,
    to,
    request: { prompt, selection: selectionText, before, after, signal },
  };
}

function textToParagraphs(text: string): JSONContent[] {
  const normalized = text.replace(/\r\n?/g, "\n");
  const lines = normalized.replace(/^\n+|\n+$/g, "").split("\n");
  return lines.map((line) =>
    line.trim().length === 0
      ? { type: "paragraph" }
      : { type: "paragraph", content: [{ type: "text", text: line }] },
  );
}

/**
 * Replace the captured range (or insert at the cursor) with AI-generated plain text.
 * Empty/whitespace-only results are ignored. Returns true when content was inserted.
 */
export function applyAIResult(editor: Editor, range: EditorAIRange, text: string): boolean {
  if (editor.isDestroyed || !editor.isEditable) return false;
  if (!text || text.trim().length === 0) return false;
  const docSize = editor.state.doc.content.size;
  const from = Math.min(Math.max(0, range.from), docSize);
  const to = Math.min(Math.max(from, range.to), docSize);
  const content = textToParagraphs(text);
  return editor
    .chain()
    .focus()
    .insertContentAt({ from, to }, content)
    .run();
}
