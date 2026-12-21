import { getHTMLFromFragment, getText, getTextSerializersFromSchema } from "@tiptap/core";
import { EDITOR_SCHEMA_VERSION } from "./schema";
import type { EditorChangePayload } from "./types";
import type { JSONContent } from "@tiptap/core";
import type { Editor } from "./types";

/** Serialize the current document into the requested format. */
export function serializeContent(editor: Editor, format: "html" | "markdown"): string;
export function serializeContent(editor: Editor, format: "json"): JSONContent;
export function serializeContent(editor: Editor, format?: "html" | "json" | "markdown"): string | JSONContent;
export function serializeContent(
  editor: Editor,
  format: "html" | "json" | "markdown" = "html",
): string | JSONContent {
  if(format==="markdown")return editor.getMarkdown();
  return format === "json" ? editor.getJSON() : editor.getHTML();
}

/** Character count from the CharacterCount extension, with a text-length fallback. */
export function getCharacterCount(editor: Editor): number {
  const storage = editor.storage as { characterCount?: { characters: () => number } };
  return storage.characterCount ? storage.characterCount.characters() : editor.getText().length;
}

// Keep the immutable document snapshot, even when a consumer reads the payload later.
export function createChangePayload(editor: Editor): EditorChangePayload {
  const { doc, schema } = editor.state;
  let html: string | undefined, json: JSONContent | undefined, text: string | undefined;
  return {
    editor,
    schemaVersion: EDITOR_SCHEMA_VERSION,
    get html() {
      return (html ??= getHTMLFromFragment(doc.content, schema));
    },
    get json() {
      return (json ??= doc.toJSON());
    },
    get text() {
      return (text ??= getText(doc, {
        blockSeparator: "\n\n",
        textSerializers: getTextSerializersFromSchema(schema),
      }));
    },
  };
}
