/** Class toggled on the editor root while it fills the viewport. */
export const FULLSCREEN_CLASS = "is-fullscreen";
/** Class toggled on `<body>` while an editor is fullscreen, to stop background scrolling. */
export const FULLSCREEN_LOCK_CLASS = "k-editor-fullscreen-lock";

/** Fullscreen roots per document, so several mounted editors do not unlock each other's body. */
const fullscreenRoots = new WeakMap<Document, Set<HTMLElement>>();

/**
 * Toggle the full-viewport overlay on an editor root.
 *
 * Fullscreen is a CSS overlay (`position: fixed; inset: 0`) instead of the browser
 * Fullscreen API: it works in iframes and on iOS Safari without a permission prompt and
 * keeps the editor in its own DOM tree. Shells own the reactive flag and must call
 * `applyFullscreen(root, false)` when unmounting while active so `<body>` is unlocked.
 * The `<body>` scroll lock is reference-counted per document across all fullscreen roots.
 */
export function applyFullscreen(root: HTMLElement, active: boolean): void {
  root.classList.toggle(FULLSCREEN_CLASS, active);
  const doc = root.ownerDocument;
  if (!doc) return;
  const roots = fullscreenRoots.get(doc);
  if (active) {
    const next = roots ?? new Set<HTMLElement>();
    next.add(root);
    fullscreenRoots.set(doc, next);
    doc.body?.classList.add(FULLSCREEN_LOCK_CLASS);
    return;
  }
  if (!roots) return;
  roots.delete(root);
  if (roots.size === 0) {
    fullscreenRoots.delete(doc);
    doc.body?.classList.remove(FULLSCREEN_LOCK_CLASS);
  }
}

/** Whether a keydown should leave fullscreen (Escape while active). */
export function shouldExitFullscreen(event: Pick<KeyboardEvent, "key">, active: boolean): boolean {
  return active && event.key === "Escape";
}
