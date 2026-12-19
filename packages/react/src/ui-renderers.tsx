import { type ReactNode } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { Button, Progress } from "react-kui";
import type {
  EditorMentionPopupRenderer,
  EditorUiMount,
  EditorUploadPlaceholderRenderer,
} from "@kui-editor/core";

function createReactMount<T>(
  container: HTMLElement,
  initial: T,
  view: (state: T) => ReactNode,
): EditorUiMount<T> {
  const root = createRoot(container);
  const draw = (state: T) => {
    flushSync(() => {
      root.render(view(state));
    });
  };
  draw(initial);
  return {
    update: draw,
    unmount: () => {
      root.unmount();
    },
  };
}

/**
 * Upload placeholder card rendered with kui Progress + Button. The core decides where the
 * card lives (ProseMirror widget) and pushes state updates; this module draws its content.
 */
export const renderUploadPlaceholder: EditorUploadPlaceholderRenderer = (
  container,
  initial,
) =>
  createReactMount(container, initial, (state) => (
    <>
      <div className="k-editor-upload-info">
        <span className="k-editor-upload-name">{state.fileName}</span>
        <span className="k-editor-upload-status" title={state.errorMessage}>
          {state.statusText}
        </span>
      </div>
      <Progress
        className={`k-editor-upload-progress${
          state.state === "uploading" && state.percent === null ? " is-indeterminate" : ""
        }`}
        size="small"
        percent={state.percent ?? 35}
        status={state.state === "failed" ? "exception" : "active"}
        showInfo={false}
        strokeHeight={4}
      />
      <div className="k-editor-upload-actions">
        {state.state === "uploading" ? (
          <Button
            size="small"
            className="k-editor-upload-action"
            data-upload-action="cancel"
            onClick={state.cancel}
          >
            {state.labels.uploadCancel}
          </Button>
        ) : (
          <>
            <Button
              size="small"
              className="k-editor-upload-action"
              data-upload-action="retry"
              onClick={state.retry}
            >
              {state.labels.uploadRetry}
            </Button>
            <Button
              size="small"
              className="k-editor-upload-action"
              data-upload-action="remove"
              onClick={state.remove}
            >
              {state.labels.uploadRemove}
            </Button>
          </>
        )}
      </div>
    </>
  ));

/** @mention suggestion list rendered with kui Button. */
export const renderMentionPopup: EditorMentionPopupRenderer = (container, initial) =>
  createReactMount(container, initial, (state) => (
    <>
      {state.items.map((item, index) => (
        <Button
          key={item.id}
          size="small"
          type="text"
          className={`k-editor-mention-item${index === state.selected ? " is-active" : ""}`}
          data-mention-id={item.id}
          role="option"
          aria-selected={index === state.selected ? "true" : "false"}
          onMouseDown={(event) => {
            event.preventDefault();
            event.stopPropagation();
            state.onChoose(index);
          }}
        >
          <span className="k-editor-mention-label">{`${state.char}${item.label}`}</span>
          {item.description ? (
            <span className="k-editor-mention-description">{item.description}</span>
          ) : null}
        </Button>
      ))}
    </>
  ));
