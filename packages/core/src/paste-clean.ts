import { Extension } from "@tiptap/core";
import { cleanPastedHTML, isInternalClipboardHtml } from "./paste";

export interface PasteCleanOptions {
  /** Set to false to leave pasted HTML untouched (the editor schema still filters it). */
  clean: boolean;
}

/**
 * Cleans external HTML pastes before ProseMirror parses them.
 *
 * Uses TipTap v3's extension-level `transformPastedHTML` field (not a ProseMirror plugin prop:
 * TipTap installs a single composed `transformPastedHTML` view prop, so plugin-level props
 * would be shadowed). Internal clipboard HTML carrying ProseMirror's `data-pm-slice` marker
 * passes through so in-editor copy/paste keeps slice semantics; everything else goes through
 * `cleanPastedHTML`.
 */
export const PasteClean = Extension.create<PasteCleanOptions>({
  name: "pasteClean",

  addOptions() {
    return { clean: true };
  },

  transformPastedHTML(html) {
    if (!this.options.clean) return html;
    return isInternalClipboardHtml(html) ? html : cleanPastedHTML(html);
  },
});
