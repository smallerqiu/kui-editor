import type { JSONContent } from "@tiptap/core";
import type { Editor } from "./types";

/** Serialize the current document into the requested format. */
export function serializeContent(editor: Editor, format: "html"): string;
export function serializeContent(editor: Editor, format: "json"): JSONContent;
export function serializeContent(editor: Editor, format?: "html" | "json"): string | JSONContent;
export function serializeContent(
  editor: Editor,
  format: "html" | "json" = "html",
): string | JSONContent {
  return format === "json" ? editor.getJSON() : editor.getHTML();
}

/** Character count from the CharacterCount extension, with a text-length fallback. */
export function getCharacterCount(editor: Editor): number {
  const storage = editor.storage as { characterCount?: { characters: () => number } };
  return storage.characterCount ? storage.characterCount.characters() : editor.getText().length;
}

/**
 * Apply or remove a link on the current selection.
 * Shared by both shells so link behaviour cannot drift between Vue and React.
 */
export function applyLink(editor: Editor, href: string | null): void {
  const chain = editor.chain().focus().extendMarkRange("link");
  if (href === null || href.trim() === "") {
    chain.unsetLink().run();
    return;
  }
  chain.setLink({ href: href.trim() }).run();
}
