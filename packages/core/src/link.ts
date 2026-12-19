import { getMarkRange } from "@tiptap/core";
import type { Mark, MarkType, Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { Editor } from "./types";

/** Existing link targeted by the link panel. */
export interface LinkInfo {
  href: string;
  /** Full text of the link (not just the selected part). */
  text: string;
  from: number;
  to: number;
}

/** Values shown in the link panel inputs. */
export interface LinkDraft {
  href: string;
  text: string;
}

export type LinkSubmitResult = "applied" | "removed" | "invalid";

export interface LinkPanelPosition {
  top: number;
  left: number;
}

const BLOCKED_PROTOCOL = /^(?:javascript|data|vbscript|file):/i;
const HAS_AUTHORITY = /^[a-z][a-z0-9+.-]*:\/\//i;
const SPECIAL_SCHEME = /^(?:mailto|tel|sms|callto|xmpp|cid):/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Normalize user input into a safe href.
 * - trims whitespace
 * - rejects script/data protocols (returns "")
 * - keeps absolute URLs, root-relative paths, `//host`, `#hash` and `?query`
 * - turns bare e-mail addresses into `mailto:`
 * - prefixes other host-like input with `https://`
 */
export function normalizeHref(input: string): string {
  const href = input.trim();
  if (!href) return "";
  if (BLOCKED_PROTOCOL.test(href.replace(/\s+/g, ""))) return "";
  if (href.startsWith("/") || href.startsWith("#") || href.startsWith("?")) return href;
  if (HAS_AUTHORITY.test(href) || SPECIAL_SCHEME.test(href)) return href;
  if (EMAIL.test(href)) return `mailto:${href}`;
  return `https://${href}`;
}

function findLinkMark(
  doc: ProseMirrorNode,
  markType: MarkType,
  from: number,
  to: number,
): Mark | null {
  const marks: Mark[] = [];
  doc.nodesBetween(from, to, (node) => {
    const mark = node.marks.find((item) => item.type === markType);
    if (mark) marks.push(mark);
  });
  return marks[0] ?? null;
}

/**
 * The link the panel should edit for the current selection.
 * - Collapsed cursor strictly inside a link (a cursor touching either edge is "outside"): that link.
 * - Non-empty selection fully covered by a link: that whole link.
 * - Anything else (no link, or a selection crossing the link boundary): null.
 */
export function getLinkInfo(editor: Editor): LinkInfo | null {
  const { state } = editor;
  const markType = state.schema.marks.link;
  if (!markType) return null;

  const { selection, doc } = state;
  const { from, to, empty } = selection;
  const range = getMarkRange(doc.resolve(from), markType);
  if (!range) return null;
  if (empty) {
    // A cursor touching either edge of a link is treated as "outside" it, so the panel
    // creates a new link instead of silently editing the neighbouring one.
    if (from <= range.from || from >= range.to) return null;
  } else if (range.to <= from || range.from > from || range.to < to) {
    // A non-empty selection must be fully covered by the link.
    return null;
  }

  const mark = findLinkMark(doc, markType, range.from, range.to);
  if (!mark) return null;

  return {
    href: String(mark.attrs.href ?? ""),
    text: doc.textBetween(range.from, range.to),
    from: range.from,
    to: range.to,
  };
}

/** Initial input values for the link panel. */
export function getLinkDraft(editor: Editor): LinkDraft {
  const info = getLinkInfo(editor);
  if (info) return { href: info.href, text: info.text };
  const { selection, doc } = editor.state;
  return {
    href: "",
    text: selection.empty ? "" : doc.textBetween(selection.from, selection.to),
  };
}

function removeLink(editor: Editor): boolean {
  if (!getLinkInfo(editor) && !editor.isActive("link")) return false;
  editor.chain().focus().extendMarkRange("link").unsetLink().run();
  return true;
}

function replaceRangeWithLink(
  editor: Editor,
  from: number,
  to: number,
  href: string,
  text: string,
) {
  editor
    .chain()
    .focus()
    .insertContentAt({ from, to }, text)
    .setTextSelection({ from, to: from + text.length })
    .setLink({ href })
    .setTextSelection(from + text.length)
    .run();
}

/**
 * Apply, update or remove a link. Shared by both shells.
 *
 * - `href` null/empty: remove the link at the selection/cursor.
 * - Existing link under the selection: edits the whole link in place; empty `text` keeps its text.
 * - Non-empty selection: links it (or replaces its text when `text` is given).
 * - Collapsed cursor outside a link: inserts a new link; empty `text` falls back to the typed href.
 *
 * Returns whether the document was changed.
 */
export function applyLink(editor: Editor, href: string | null, text?: string): boolean {
  const raw = href?.trim() ?? "";
  if (!raw) return removeLink(editor);

  const normalized = normalizeHref(raw);
  if (!normalized) return false;

  const nextText = (text ?? "").trim();
  const target = getLinkInfo(editor);
  if (target) {
    if (nextText && nextText !== target.text) {
      replaceRangeWithLink(editor, target.from, target.to, normalized, nextText);
    } else {
      editor
        .chain()
        .focus()
        .setTextSelection({ from: target.from, to: target.to })
        .setLink({ href: normalized })
        .run();
    }
    return true;
  }

  const { selection, doc } = editor.state;
  if (!selection.empty) {
    const selected = doc.textBetween(selection.from, selection.to);
    if (nextText && nextText !== selected) {
      replaceRangeWithLink(editor, selection.from, selection.to, normalized, nextText);
    } else {
      editor.chain().focus().setLink({ href: normalized }).run();
    }
    return true;
  }

  const label = nextText || raw;
  editor
    .chain()
    .focus()
    .insertContentAt(selection.from, label)
    .setTextSelection({ from: selection.from, to: selection.from + label.length })
    .setLink({ href: normalized })
    .setTextSelection(selection.from + label.length)
    .run();
  return true;
}

/** Commit the link panel inputs. Empty href removes an existing link; unsafe URLs are rejected. */
export function submitLink(editor: Editor, draft: LinkDraft): LinkSubmitResult {
  const href = draft.href.trim();
  if (!href) {
    return removeLink(editor) ? "removed" : "invalid";
  }
  if (!normalizeHref(href)) return "invalid";
  applyLink(editor, href, draft.text);
  return "applied";
}

/**
 * Anchor a floating panel right below the trigger button, clamped to the editor box.
 * When `panelHeight` is given the panel flips above the button if it would overflow the
 * viewport bottom (and there is room above), so panels near the bottom of the screen stay
 * usable. Keeps positioning math out of both shells so panels land identically in Vue/React.
 */
export function getLinkPanelPosition(
  root: Pick<HTMLElement, "getBoundingClientRect">,
  anchor: Pick<HTMLElement, "getBoundingClientRect">,
  panelWidth = 288,
  panelHeight = 0,
): LinkPanelPosition {
  const rootRect = root.getBoundingClientRect();
  const anchorRect = anchor.getBoundingClientRect();
  const maxLeft = Math.max(0, rootRect.width - panelWidth);
  const left = Math.min(Math.max(0, anchorRect.left - rootRect.left), maxLeft);
  // The trigger lives in the toolbar; when the toolbar wraps onto several rows the panel
  // still opens below the whole toolbar instead of covering the next row of buttons.
  const closest = (anchor as Partial<HTMLElement>).closest;
  const toolbar =
    typeof closest === "function" ? closest.call(anchor, ".k-editor-toolbar") : null;
  const anchorBottom = toolbar
    ? Math.max(anchorRect.bottom, toolbar.getBoundingClientRect().bottom)
    : anchorRect.bottom;
  let top = anchorBottom - rootRect.top + 4;
  if (panelHeight > 0 && typeof window !== "undefined") {
    const belowBottom = anchorBottom + 4 + panelHeight;
    const aboveTop = anchorRect.top - 4 - panelHeight;
    if (belowBottom > window.innerHeight && aboveTop >= 0) {
      top = anchorRect.top - rootRect.top - 4 - panelHeight;
    }
  }
  return { top: Math.max(0, top), left };
}
