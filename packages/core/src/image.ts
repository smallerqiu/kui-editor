import type { Editor } from "./types";

/** Default accept rule, aligned with kui Upload's `accept` syntax. */
export const DEFAULT_IMAGE_ACCEPT = "image/*";

export interface EditorImageUploadResult {
  src: string;
  alt?: string;
  title?: string;
}

export interface EditorImageUploadContext {
  /** Aborted only when the caller cancels the upload; useful for fetch/XHR adapters. */
  signal: AbortSignal;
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

/**
 * Validate, upload and insert image files at the selection captured when the batch starts.
 * Shared by toolbar picking, paste and drop in both shells.
 * Files that fail validation or upload are reported through `options.onError` and never block the rest.
 */
export async function uploadImages(
  editor: Editor,
  files: File[] | ArrayLike<File>,
  options: EditorImageOptions,
): Promise<EditorImageUploadSummary> {
  const list = Array.from(files).filter((file) => file.name !== ".DS_Store");
  const selected = options.multiple === false ? list.slice(0, 1) : list;
  if (selected.length === 0) return { inserted: 0, errors: [] };

  const startFrom = editor.state.selection.from;
  const startTo = editor.state.selection.to;

  const errors: EditorUploadError[] = [];
  const report = (error: EditorUploadError) => {
    errors.push(error);
    try {
      options.onError?.(error);
    } catch {
      // A broken error callback must not abort the rest of the batch.
    }
  };

  // Validate synchronously first so invalid files are reported immediately,
  // even while other files are still uploading.
  const results: Array<EditorImageUploadResult | null> = selected.map(() => null);
  const uploadTasks: Array<Promise<void>> = [];

  selected.forEach((file, index) => {
    const reason = getImageUploadError(file, options);
    if (reason) {
      report({ file, reason });
      return;
    }
    uploadTasks.push(
      (async () => {
        const controller = new AbortController();
        try {
          const uploaded = await options.upload(file, { signal: controller.signal });
          const attrs = normalizeUploadedImage(uploaded);
          if (!attrs) {
            report({
              file,
              reason: "failed",
              error: new Error("Upload handler resolved without a `src`"),
            });
            return;
          }
          results[index] = attrs;
        } catch (error) {
          report({ file, reason: "failed", error });
        }
      })(),
    );
  });

  await Promise.all(uploadTasks);
  const images = results.filter((item): item is EditorImageUploadResult => item !== null);

  if (images.length === 0 || editor.isDestroyed) return { inserted: 0, errors };

  const docSize = editor.state.doc.content.size;
  const from = Math.min(Math.max(0, startFrom), docSize);
  const to = Math.min(Math.max(from, startTo), docSize);
  editor
    .chain()
    .focus()
    .insertContentAt(
      { from, to },
      images.map((attrs) => ({ type: "image", attrs })),
    )
    .run();

  return { inserted: images.length, errors };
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
