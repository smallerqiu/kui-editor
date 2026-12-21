import { trackEditorRange } from "./async-range";
import { Extension } from "@tiptap/core";
import Image from "@tiptap/extension-image";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { Editor } from "./types";
import type {
  EditorUiMount,
  EditorUploadPlaceholderRenderer,
  EditorUploadPlaceholderState,
} from "./ui";

/** Default accept rule, aligned with kui Upload's `accept` syntax. */
export const DEFAULT_IMAGE_ACCEPT = "image/*";

export type ImageAlignment = "left" | "center" | "right";

/** Allowed image wrapper alignment values. */
export const IMAGE_ALIGNMENTS: readonly ImageAlignment[] = ["left", "center", "right"];

/** Width range (percent of the editor width) used by the image settings bar slider. */
export const IMAGE_MIN_WIDTH_PERCENT = 10;
export const IMAGE_MAX_WIDTH_PERCENT = 100;

export interface EditorImageUploadResult {
  src: string;
  alt?: string;
  title?: string;
}

export interface EditorImageUploadContext {
  /** Aborted only when the caller cancels the upload; useful for fetch/XHR adapters. */
  signal: AbortSignal;
  /** Optional progress callback (0-100). Adapters using XHR can wire `upload.onprogress`. */
  onProgress?: (percent: number) => void;
}

/**
 * Upload adapter for a single image file.
 * Return the final URL, or an object when you also want `alt` / `title` set on the `<img>`.
 * Wire it to kui Upload's `customRequest` / your own OSS client.
 */
export type EditorImageUploadHandler = (
  file: File,
  context: EditorImageUploadContext,
) => Promise<string | EditorImageUploadResult> | string | EditorImageUploadResult;

export type EditorUploadErrorReason = "accept" | "maxSize" | "failed";

export interface EditorUploadError {
  file: File;
  /** `accept` / `maxSize` come from local validation; `failed` comes from the upload adapter. */
  reason: EditorUploadErrorReason;
  error?: unknown;
}

/** Text used by the upload placeholder rendered in the editor while files are in flight. */
export interface EditorUploadLabels {
  uploading: string;
  uploadFailed: string;
  uploadCancel: string;
  uploadRetry: string;
  uploadRemove: string;
}

const DEFAULT_UPLOAD_LABELS: EditorUploadLabels = {
  uploading: "上传中…",
  uploadFailed: "上传失败",
  uploadCancel: "取消",
  uploadRetry: "重试",
  uploadRemove: "移除",
};

export interface EditorImageOptions {
  upload: EditorImageUploadHandler;
  /** Same syntax as kui Upload: comma separated MIME types, `image/*` wildcards or `.ext` suffixes. */
  accept?: string;
  /** Per-file size limit in KB, same unit as kui Upload's `maxSize`. */
  maxSize?: number;
  /** Allow handling several files from one pick/paste/drop. Defaults to true. */
  multiple?: boolean;
  /** Called for each rejected or failed file; other files in the same batch still upload. */
  onError?: (error: EditorUploadError) => void;
  /** Localized labels for upload placeholders (falls back to Chinese defaults). */
  labels?: Partial<EditorUploadLabels>;
  /**
   * Shell renderer for the transient upload placeholder cards. Every visible control in
   * the card (progress bar and cancel / retry / remove buttons) is rendered by the shell
   * with kui components; without a renderer no placeholder card is shown.
   */
  renderUploadPlaceholder?: EditorUploadPlaceholderRenderer;
}

export interface EditorImageUploadSummary {
  /** Number of images inserted into the document. */
  inserted: number;
  errors: EditorUploadError[];
}

interface SizeAndType {
  name: string;
  type: string;
  size: number;
}

/**
 * Mirrors kui Upload's `accept` matching:
 * `.png` (suffix), `image/*` (MIME prefix) and `image/png` (exact MIME).
 * An empty/undefined rule accepts everything, matching kui Upload when `accept` is unset.
 */
export function matchesImageAccept(
  file: Pick<SizeAndType, "name" | "type">,
  accept: string = DEFAULT_IMAGE_ACCEPT,
): boolean {
  if (!accept.trim()) return true;
  return accept.split(",").some((rule) => {
    const value = rule.trim().toLowerCase();
    if (!value) return false;
    if (value.startsWith(".")) return file.name.toLowerCase().endsWith(value);
    if (value.endsWith("/*")) return file.type.toLowerCase().startsWith(value.slice(0, -1));
    return file.type.toLowerCase() === value;
  });
}

/** Local validation before calling the upload adapter. Returns null when the file is acceptable. */
export function getImageUploadError(
  file: Pick<SizeAndType, "name" | "type" | "size">,
  options: { accept?: string; maxSize?: number } = {},
): EditorUploadErrorReason | null {
  const accept = options.accept === undefined ? DEFAULT_IMAGE_ACCEPT : options.accept;
  if (!matchesImageAccept(file, accept)) return "accept";
  if (options.maxSize !== undefined && options.maxSize >= 0 && file.size / 1024 > options.maxSize) {
    return "maxSize";
  }
  return null;
}

function normalizeUploadedImage(
  uploaded: string | EditorImageUploadResult,
): EditorImageUploadResult | null {
  const result = typeof uploaded === "string" ? { src: uploaded } : uploaded;
  if (!result || typeof result.src !== "string") return null;
  const src = result.src.trim();
  if (!src) return null;
  return {
    src,
    ...(result.alt ? { alt: result.alt } : {}),
    ...(result.title ? { title: result.title } : {}),
  };
}

// ---------------------------------------------------------------------------
// Image node: adds align / width / caption attributes on top of TipTap's Image.
// ---------------------------------------------------------------------------

const IMAGE_WIDTH_PATTERN = /^\d+(?:\.\d+)?(?:%|px)$/;
const FIGURE_SELECTOR = "figure.k-editor-image";

function pickImageElement(element: HTMLElement): HTMLElement | null {
  if (element.tagName === "IMG") return element;
  return element.querySelector("img");
}

function normalizeImageWidth(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const value = raw.trim();
  return IMAGE_WIDTH_PATTERN.test(value) ? value : null;
}

function normalizeImageAlign(raw: string | null | undefined): ImageAlignment | null {
  return raw === "left" || raw === "center" || raw === "right" ? raw : null;
}

function figureOf(element: HTMLElement): HTMLElement | null {
  if (element.matches?.(FIGURE_SELECTOR)) return element;
  return element.closest?.(FIGURE_SELECTOR) ?? null;
}

/**
 * Image node used by both shells. Plain images render as a bare `<img>`; adding an
 * alignment or caption wraps them in `<figure class="k-editor-image">` with an optional
 * `<figcaption>`. Existing saved `<img>` markup parses back losslessly.
 */
export const EditorImage = Image.extend({
  name: "image",

  addAttributes() {
    return {
      src: {
        default: null,
        parseHTML: (element) => pickImageElement(element)?.getAttribute("src") ?? null,
      },
      alt: {
        default: null,
        parseHTML: (element) => pickImageElement(element)?.getAttribute("alt"),
      },
      title: {
        default: null,
        parseHTML: (element) => pickImageElement(element)?.getAttribute("title"),
      },
      width: {
        default: null,
        parseHTML: (element) =>
          normalizeImageWidth(
            element.getAttribute("data-width") ?? pickImageElement(element)?.style.width,
          ),
      },
      align: {
        default: null,
        parseHTML: (element) =>
          normalizeImageAlign(
            element.getAttribute("data-align") ?? figureOf(element)?.getAttribute("data-align"),
          ),
      },
      caption: {
        default: null,
        parseHTML: (element) => figureOf(element)?.querySelector("figcaption")?.textContent ?? null,
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: FIGURE_SELECTOR,
        getAttrs: (element) => (pickImageElement(element as HTMLElement) ? null : false),
      },
      { tag: "img[src]" },
    ];
  },

  renderHTML({ node }) {
    const { src, alt, title, width, align, caption } = node.attrs as {
      src: string | null;
      alt: string | null;
      title: string | null;
      width: string | null;
      align: ImageAlignment | null;
      caption: string | null;
    };
    const imgAttrs: Record<string, string> = {};
    if (src) imgAttrs.src = src;
    if (alt) imgAttrs.alt = alt;
    if (title) imgAttrs.title = title;
    if (width) imgAttrs.style = `width: ${width}`;

    if (align || caption) {
      const figureAttrs: Record<string, string> = { class: "k-editor-image" };
      if (align) figureAttrs["data-align"] = align;
      const children: unknown[] = [["img", imgAttrs]];
      if (caption) children.push(["figcaption", {}, caption]);
      return ["figure", figureAttrs, ...children];
    }
    return ["img", imgAttrs];
  },
});

export interface SelectedImageInfo {
  pos: number;
  src: string;
  alt: string | null;
  title: string | null;
  width: string | null;
  align: ImageAlignment | null;
  caption: string | null;
}

function selectedImageNode(editor: Editor): { node: ProseMirrorNode; pos: number } | null {
  const selection = editor.state.selection as unknown as {
    node?: ProseMirrorNode;
    from: number;
  };
  if (selection.node?.type.name !== "image") return null;
  return { node: selection.node, pos: selection.from };
}

/** Info about the image node selected as a NodeSelection, otherwise null. */
export function getSelectedImageInfo(editor: Editor): SelectedImageInfo | null {
  const found = selectedImageNode(editor);
  if (!found) return null;
  const attrs = found.node.attrs;
  return {
    pos: found.pos,
    src: String(attrs.src ?? ""),
    alt: typeof attrs.alt === "string" ? attrs.alt : null,
    title: typeof attrs.title === "string" ? attrs.title : null,
    width: normalizeImageWidth(attrs.width),
    align: normalizeImageAlign(attrs.align),
    caption: typeof attrs.caption === "string" && attrs.caption ? attrs.caption : null,
  };
}

/** Patch attributes of the currently selected image node. Returns true when handled. */
export function updateSelectedImage(
  editor: Editor,
  patch: Partial<Omit<SelectedImageInfo, "pos" | "src">>,
): boolean {
  const found = selectedImageNode(editor);
  if (!found || editor.isDestroyed) return false;
  const nextAttrs: Record<string, unknown> = { ...found.node.attrs, ...patch };
  if ("width" in patch) nextAttrs.width = normalizeImageWidth(patch.width);
  if ("align" in patch) nextAttrs.align = normalizeImageAlign(patch.align);
  if ("caption" in patch) nextAttrs.caption = patch.caption ? patch.caption : null;
  if ("alt" in patch) nextAttrs.alt = patch.alt ? patch.alt : null;
  const tr = editor.state.tr.setNodeMarkup(found.pos, undefined, nextAttrs);
  editor.view.dispatch(tr);
  return true;
}

/** Delete the currently selected image node. */
export function removeSelectedImage(editor: Editor): boolean {
  const found = selectedImageNode(editor);
  if (!found || editor.isDestroyed) return false;
  const tr = editor.state.tr.delete(found.pos, found.pos + found.node.nodeSize);
  editor.view.dispatch(tr);
  return true;
}

/** Width percentage shown by the image bar slider (falls back to 100). */
export function getImageWidthPercent(info: Pick<SelectedImageInfo, "width">): number {
  if (info.width && info.width.endsWith("%")) {
    const value = Number.parseFloat(info.width);
    if (Number.isFinite(value)) {
      return Math.min(IMAGE_MAX_WIDTH_PERCENT, Math.max(IMAGE_MIN_WIDTH_PERCENT, value));
    }
  }
  return IMAGE_MAX_WIDTH_PERCENT;
}

// ---------------------------------------------------------------------------
// Upload placeholders: transient progress cards rendered as ProseMirror widgets.
// They never enter the document model, so getHTML()/getJSON() stay clean.
// ---------------------------------------------------------------------------

const uploadPlaceholderKey = new PluginKey<UploadPlaceholderState>("kuiUploadPlaceholder");

interface UploadEntry {
  id: string;
  pos: number;
  dom: HTMLElement;
}

interface UploadPlaceholderState {
  entries: UploadEntry[];
  decorations: DecorationSet;
}

type UploadPlaceholderMeta =
  | { type: "add"; entries: Array<{ id: string; pos: number; dom: HTMLElement }> }
  | { type: "remove"; ids: string[] }
  | { type: "clear" };

const clampPos = (doc: ProseMirrorNode, pos: number): number =>
  Math.min(Math.max(0, pos), doc.content.size);

function buildUploadDecorations(doc: ProseMirrorNode, entries: UploadEntry[]): DecorationSet {
  if (entries.length === 0) return DecorationSet.empty;
  const decorations = entries.map((entry) =>
    Decoration.widget(clampPos(doc, entry.pos), entry.dom, {
      key: entry.id,
      side: -1,
      ignoreSelection: true,
    }),
  );
  return DecorationSet.create(doc, decorations);
}

/**
 * ProseMirror plugin backing the upload placeholder cards. Positions are mapped through
 * edits so the cards stay attached while the user keeps typing during an upload.
 * Never part of the schema: `getHTML()` / `getJSON()` never contain placeholders.
 */
export const ImageUploadPlaceholder = Extension.create({
  name: "kuiImageUploadPlaceholder",

  addProseMirrorPlugins() {
    return [
      new Plugin<UploadPlaceholderState>({
        key: uploadPlaceholderKey,
        state: {
          init: () => ({ entries: [], decorations: DecorationSet.empty }),
          apply: (tr, prev, _oldState, newState) => {
            let entries = prev.entries;
            if (tr.docChanged && entries.length > 0) {
              const mapping = tr.mapping;
              entries = entries.flatMap((entry) => {
                const mapped = mapping.mapResult(entry.pos, 1);
                return mapped.deletedAcross ||
                  (mapped.deletedBefore && mapped.pos === newState.doc.content.size)
                  ? []
                  : [{ ...entry, pos: clampPos(newState.doc, mapped.pos) }];
              });
            }
            const meta = tr.getMeta(uploadPlaceholderKey) as UploadPlaceholderMeta | undefined;
            if (meta) {
              if (meta.type === "add") {
                const ids = new Set(meta.entries.map((entry) => entry.id));
                entries = [
                  ...entries.filter((entry) => !ids.has(entry.id)),
                  ...meta.entries.map((entry) => ({
                    ...entry,
                    pos: clampPos(newState.doc, entry.pos),
                  })),
                ];
              } else if (meta.type === "remove") {
                const ids = new Set(meta.ids);
                entries = entries.filter((entry) => !ids.has(entry.id));
              } else {
                entries = [];
              }
            }
            if (tr.docChanged || meta) {
              return { entries, decorations: buildUploadDecorations(newState.doc, entries) };
            }
            return prev;
          },
        },
        props: {
          decorations: (state) => uploadPlaceholderKey.getState(state)?.decorations,
        },
      }),
    ];
  },
});

function resolveUploadLabels(input?: Partial<EditorUploadLabels>): EditorUploadLabels {
  return { ...DEFAULT_UPLOAD_LABELS, ...input };
}

const activeUploads = new WeakMap<Editor, Set<UploadTask>>();
export function cancelEditorUploads(editor: Editor) {
  activeUploads.get(editor)?.forEach((task) => task.remove());
}

interface UploadTask {
  watchPlaceholder: () => void;
  release: () => void;
  id: string;
  index: number;
  file: File;
  state: "uploading" | "failed";
  progress: number | null;
  error?: unknown;
  controller?: AbortController;
  cancelled: boolean;
  settled: boolean;
  done: boolean;
  labels: EditorUploadLabels;
  dom: HTMLElement;
  mount: EditorUiMount<EditorUploadPlaceholderState> | null;
  cancel: () => void;
  retry: () => void;
  remove: () => void;
  resolveInitial: () => void;
}

let uploadTaskSeq = 0;

function uploadTaskState(task: UploadTask): EditorUploadPlaceholderState {
  const percent = task.progress === null ? null : Math.round(task.progress);
  const failed = task.state === "failed";
  const message = task.error instanceof Error ? task.error.message : "";
  return {
    id: task.id,
    fileName: task.file.name,
    state: task.state,
    percent: failed ? 100 : percent,
    statusText: failed
      ? task.labels.uploadFailed
      : percent === null
        ? task.labels.uploading
        : `${task.labels.uploading} ${percent}%`,
    errorMessage: failed && message ? message : undefined,
    labels: task.labels,
    cancel: task.cancel,
    retry: task.retry,
    remove: task.remove,
  };
}

function refreshUploadTask(task: UploadTask): void {
  task.dom.dataset.uploadState = task.state;
  task.mount?.update(uploadTaskState(task));
}

function createUploadTaskDom(
  task: UploadTask,
  renderer: EditorUploadPlaceholderRenderer | undefined,
): HTMLElement {
  const dom = document.createElement("div");
  dom.className = "k-editor-upload-placeholder";
  dom.dataset.uploadId = task.id;
  dom.dataset.uploadState = task.state;
  dom.contentEditable = "false";
  dom.setAttribute("role", "status");
  task.dom = dom;
  if (renderer) task.mount = renderer(dom, uploadTaskState(task));
  return dom;
}

function cleanupUploadTask(task: UploadTask): void {
  task.release();
  task.mount?.unmount();
  task.mount = null;
}

const getUploadPlaceholderState = (editor: Editor): UploadPlaceholderState | undefined =>
  uploadPlaceholderKey.getState(editor.state);

function placeholderInsertPos(editor: Editor, from: number): number {
  const doc = editor.state.doc;
  const $pos = doc.resolve(clampPos(doc, from));
  if ($pos.depth === 0) return clampPos(doc, from);
  return clampPos(doc, $pos.after(1));
}

function addUploadPlaceholders(
  editor: Editor,
  entries: Array<{ id: string; pos: number; dom: HTMLElement }>,
): void {
  if (editor.isDestroyed || !getUploadPlaceholderState(editor) || entries.length === 0) return;
  editor.view.dispatch(
    editor.state.tr.setMeta(uploadPlaceholderKey, {
      type: "add",
      entries,
    } satisfies UploadPlaceholderMeta),
  );
}

function removeUploadPlaceholders(editor: Editor, ids: string[]): void {
  if (editor.isDestroyed || ids.length === 0 || !getUploadPlaceholderState(editor)) return;
  editor.view.dispatch(
    editor.state.tr.setMeta(uploadPlaceholderKey, {
      type: "remove",
      ids,
    } satisfies UploadPlaceholderMeta),
  );
}

/**
 * Validate, upload and insert image files at the selection captured when the batch starts.
 * Shared by toolbar picking, paste and drop in both shells.
 *
 * While files upload, a placeholder card (progress / cancel, or retry / remove on failure)
 * is rendered as a ProseMirror widget; placeholders never enter HTML/JSON. Failed uploads
 * keep a retry card without touching the document. Files that fail validation or upload are
 * reported through `options.onError` and never block the rest.
 */
export async function uploadImages(
  editor: Editor,
  files: File[] | ArrayLike<File>,
  options: EditorImageOptions,
): Promise<EditorImageUploadSummary> {
  const list = Array.from(files).filter((file) => file.name !== ".DS_Store");
  const selected = options.multiple === false ? list.slice(0, 1) : list;
  const errors: EditorUploadError[] = [];
  if (editor.isDestroyed || !editor.isEditable || selected.length === 0)
    return { inserted: 0, errors };

  const labels = resolveUploadLabels(options.labels);
  const startFrom = editor.state.selection.from;
  const active = activeUploads.get(editor) ?? new Set<UploadTask>();
  activeUploads.set(editor, active);
  const results: Array<EditorImageUploadResult | null> = selected.map(() => null);
  const supported =
    !editor.isDestroyed && !!getUploadPlaceholderState(editor) && !!options.renderUploadPlaceholder;
  const basePos = supported ? placeholderInsertPos(editor, startFrom) : 0;
  const tasks: UploadTask[] = [];

  const report = (error: EditorUploadError) => {
    errors.push(error);
    try {
      options.onError?.(error);
    } catch {
      // A broken error callback must not abort the rest of the batch.
    }
  };

  const settleInitial = (task: UploadTask) => {
    if (task.settled) return;
    task.settled = true;
    task.resolveInitial();
  };

  const insertImageForTask = (task: UploadTask, attrs: EditorImageUploadResult): boolean => {
    if (editor.isDestroyed) return false;
    const state = getUploadPlaceholderState(editor);
    const entry = state?.entries.find((item) => item.id === task.id);
    if (!entry || !editor.isEditable) {
      removeUploadPlaceholders(editor, [task.id]);
      cleanupUploadTask(task);
      return false;
    }
    const doc = editor.state.doc;
    const pos = clampPos(doc, entry.pos);
    const tr = editor.state.tr;
    let inserted = false;
    try {
      tr.insert(pos, editor.schema.nodes.image.create(attrs));
      inserted = true;
    } catch {
      inserted = false;
    }
    if (inserted) {
      tr.setMeta(uploadPlaceholderKey, {
        type: "remove",
        ids: [task.id],
      } satisfies UploadPlaceholderMeta);
      editor.view.dispatch(tr);
      cleanupUploadTask(task);
      return true;
    }
    removeUploadPlaceholders(editor, [task.id]);
    cleanupUploadTask(task);
    return false;
  };

  const failTask = (task: UploadTask, error: unknown): void => {
    task.error = error;
    task.state = "failed";
    refreshUploadTask(task);
    report({ file: task.file, reason: "failed", error });
    settleInitial(task);
  };

  const runAttempt = async (task: UploadTask, isRetry: boolean): Promise<void> => {
    if (editor.isDestroyed || !editor.isEditable) {
      task.remove();
      return;
    }
    task.state = "uploading";
    task.progress = null;
    task.error = undefined;
    task.cancelled = false;
    task.controller = new AbortController();
    refreshUploadTask(task);
    try {
      const uploaded = await options.upload(task.file, {
        signal: task.controller.signal,
        onProgress: (percent: number) => {
          if (task.cancelled || task.state !== "uploading") return;
          if (typeof percent !== "number" || !Number.isFinite(percent)) return;
          task.progress = Math.max(0, Math.min(100, percent));
          refreshUploadTask(task);
        },
      });
      if (task.cancelled || task.controller.signal.aborted) return;
      if (!editor.isEditable || editor.isDestroyed) return task.remove();
      const attrs = normalizeUploadedImage(uploaded);
      if (!attrs) {
        failTask(task, new Error("Upload handler resolved without a `src`"));
        return;
      }
      if (isRetry) {
        task.done = true;
        insertImageForTask(task, attrs);
        return;
      }
      results[task.index] = attrs;
      task.done = true;
      settleInitial(task);
    } catch (error) {
      if (task.cancelled) return;
      failTask(task, error);
    }
  };

  const cancelTask = (task: UploadTask) => {
    if (task.cancelled || task.done) return;
    task.cancelled = true;
    task.controller?.abort();
    removeUploadPlaceholders(editor, [task.id]);
    cleanupUploadTask(task);
    settleInitial(task);
  };

  const removeTask = (task: UploadTask) => {
    results[task.index] = null;
    task.cancelled = true;
    task.controller?.abort();
    removeUploadPlaceholders(editor, [task.id]);
    cleanupUploadTask(task);
    settleInitial(task);
  };

  const retryTask = (task: UploadTask) => {
    if (task.state !== "failed" || editor.isDestroyed) return;
    void runAttempt(task, true);
  };

  // Validate synchronously first so invalid files are reported immediately,
  // even while other files are still uploading (and never get a placeholder).
  selected.forEach((file, index) => {
    const reason = getImageUploadError(file, options);
    if (reason) {
      report({ file, reason });
      return;
    }
    const task: UploadTask = {
      id: `upload-${Date.now().toString(36)}-${(uploadTaskSeq += 1)}`,
      index,
      file,
      state: "uploading",
      progress: null,
      cancelled: false,
      settled: false,
      done: false,
      labels,
      dom: document.createElement("div"),
      mount: null,
      cancel: () => cancelTask(task),
      retry: () => retryTask(task),
      remove: () => removeTask(task),
      resolveInitial: () => {},
      watchPlaceholder: () => editor.on("transaction", checkPlaceholder),
      release: () => {
        active.delete(task);
        editor.off("destroy", destroy);
        editor.off("transaction", checkPlaceholder);
      },
    };
    const destroy = () => {
      task.cancelled = true;
      task.controller?.abort();
      cleanupUploadTask(task);
      settleInitial(task);
    };
    const checkPlaceholder = ({ transaction }: { transaction: { docChanged: boolean } }) => {
      if (!transaction.docChanged || task.done) return;
      if (!getUploadPlaceholderState(editor)?.entries.some((entry) => entry.id === task.id)) {
        destroy();
      }
    };
    editor.on("destroy", destroy);
    active.add(task);
    createUploadTaskDom(task, supported ? options.renderUploadPlaceholder : undefined);
    tasks.push(task);
  });

  const tracked = trackEditorRange(editor);
  if (supported) {
    addUploadPlaceholders(
      editor,
      tasks.map((task) => ({ id: task.id, pos: basePos, dom: task.dom })),
    );
  }

  if (supported) tasks.forEach((task) => task.watchPlaceholder());
  await Promise.all(
    tasks.map(
      (task) =>
        new Promise<void>((resolve) => {
          task.resolveInitial = resolve;
          if (task.settled) resolve();
          else void runAttempt(task, false);
        }),
    ),
  );
  const range = tracked.read();
  tracked.dispose();
  const images = results.filter((item): item is EditorImageUploadResult => item !== null);
  const finished = tasks.filter((task) => active.has(task) && (task.done || !supported || !range));
  removeUploadPlaceholders(
    editor,
    finished.map((task) => task.id),
  );
  finished.forEach(cleanupUploadTask);
  if (!range || !images.length) return { inserted: 0, errors };
  const inserted = editor
    .chain()
    .insertContentAt(
      range,
      images.map((attrs) => ({ type: "image", attrs })),
      {
        updateSelection:
          editor.state.selection.from === range.from && editor.state.selection.to === range.to,
      },
    )
    .run();
  return { inserted: inserted ? images.length : 0, errors };
}

const IMAGE_FILE_PATTERN = /\.(?:png|jpe?g|gif|webp|bmp|ico|svg|avif|apng)$/i;

/** Image files contained in a paste/drop DataTransfer (by MIME type or file extension). */
export function getImageFilesFromDataTransfer(
  transfer: { files?: ArrayLike<File> | null } | null | undefined,
): File[] {
  if (!transfer?.files) return [];
  return Array.from(transfer.files).filter(
    (file) => file.type.toLowerCase().startsWith("image/") || IMAGE_FILE_PATTERN.test(file.name),
  );
}

/**
 * Intercept image paste and drop on the editor root and route the files through `uploadImages`.
 * Attach in capture phase so ProseMirror never handles those files itself. Returns a cleanup function.
 * When `getOptions()` returns undefined (no upload configured) nothing is intercepted.
 */
export function bindImageUploadEvents(
  root: HTMLElement,
  getEditor: () => Editor | undefined,
  getOptions: () => EditorImageOptions | undefined,
): () => void {
  const handlePaste = (event: ClipboardEvent) => {
    const editor = getEditor();
    const options = getOptions();
    if (!editor || !options) return;
    const files = getImageFilesFromDataTransfer(event.clipboardData);
    if (files.length === 0) return;
    event.preventDefault();
    event.stopPropagation();
    void uploadImages(editor, files, options);
  };

  const handleDragOver = (event: DragEvent) => {
    if (!getEditor() || !getOptions()) return;
    const types = Array.from(event.dataTransfer?.types ?? []);
    if (!types.includes("Files")) return;
    // Needed so the browser allows dropping and fires `drop` for file drags.
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
  };

  const handleDrop = (event: DragEvent) => {
    const editor = getEditor();
    const options = getOptions();
    if (!editor || !options) return;
    const files = getImageFilesFromDataTransfer(event.dataTransfer);
    if (files.length === 0) {
      // File drags accepted by `handleDragOver` must not fall through to browser navigation.
      if ((event.dataTransfer?.files?.length ?? 0) > 0) {
        event.preventDefault();
        event.stopPropagation();
      }
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    void uploadImages(editor, files, options);
  };

  root.addEventListener("paste", handlePaste, true);
  root.addEventListener("dragover", handleDragOver, true);
  root.addEventListener("drop", handleDrop, true);
  return () => {
    root.removeEventListener("paste", handlePaste, true);
    root.removeEventListener("dragover", handleDragOver, true);
    root.removeEventListener("drop", handleDrop, true);
  };
}
