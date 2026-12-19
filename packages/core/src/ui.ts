import type { EditorUploadLabels } from "./image";
import type { EditorMentionItem } from "./mention";

/**
 * Lifecycle handle returned by a shell-provided renderer. The core owns editor state and
 * positions; shells own the DOM inside `container` and render it with kui components
 * (Vue uses `render`, React uses `createRoot`).
 */
export interface EditorUiMount<T> {
  update(state: T): void;
  unmount(): void;
}

export type EditorUiRenderer<T> = (
  container: HTMLElement,
  state: T,
) => EditorUiMount<T>;

/** State passed to the shell renderer of an upload placeholder card. */
export interface EditorUploadPlaceholderState {
  id: string;
  fileName: string;
  state: "uploading" | "failed";
  /** Upload percent 0-100; null while the adapter has not reported progress. */
  percent: number | null;
  /** Localized status line, e.g. `上传中… 42%` or `上传失败`. */
  statusText: string;
  /** Error message shown as the status tooltip, when available. */
  errorMessage?: string;
  labels: EditorUploadLabels;
  cancel: () => void;
  retry: () => void;
  remove: () => void;
}

export type EditorUploadPlaceholderRenderer =
  EditorUiRenderer<EditorUploadPlaceholderState>;

/** State passed to the shell renderer of the @mention suggestion list. */
export interface EditorMentionPopupState {
  char: string;
  items: EditorMentionItem[];
  selected: number;
  onChoose: (index: number) => void;
}

export type EditorMentionPopupRenderer = EditorUiRenderer<EditorMentionPopupState>;
