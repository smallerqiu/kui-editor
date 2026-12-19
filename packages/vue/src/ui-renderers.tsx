import { render as renderVue, type VNode } from "vue";
import { Button, Progress } from "kui-vue";
import type {
  EditorMentionPopupRenderer,
  EditorUiMount,
  EditorUploadPlaceholderRenderer,
} from "@kui-editor/core";

function createVueMount<T>(
  container: HTMLElement,
  initial: T,
  view: (state: T) => VNode,
): EditorUiMount<T> {
  const draw = (state: T) => renderVue(view(state), container);
  draw(initial);
  return {
    update: draw,
    unmount: () => renderVue(null, container),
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
  createVueMount(container, initial, (state) => (
    <>
      <div class="k-editor-upload-info">
        <span class="k-editor-upload-name">{state.fileName}</span>
        <span class="k-editor-upload-status" title={state.errorMessage}>
          {state.statusText}
        </span>
      </div>
      <Progress
        class={[
          "k-editor-upload-progress",
          {
            "is-indeterminate": state.state === "uploading" && state.percent === null,
          },
        ]}
        size="small"
        percent={state.percent ?? 35}
        status={state.state === "failed" ? "exception" : "active"}
        showInfo={false}
        strokeHeight={4}
      />
      <div class="k-editor-upload-actions">
        {state.state === "uploading" ? (
          <Button
            size="small"
            class="k-editor-upload-action"
            data-upload-action="cancel"
            onClick={state.cancel}
          >
            {state.labels.uploadCancel}
          </Button>
        ) : (
          <>
            <Button
              size="small"
              class="k-editor-upload-action"
              data-upload-action="retry"
              onClick={state.retry}
            >
              {state.labels.uploadRetry}
            </Button>
            <Button
              size="small"
              class="k-editor-upload-action"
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
  createVueMount(container, initial, (state) => (
    <>
      {state.items.map((item, index) => (
        <Button
          key={item.id}
          size="small"
          type="text"
          class={["k-editor-mention-item", { "is-active": index === state.selected }]}
          data-mention-id={item.id}
          role="option"
          aria-selected={index === state.selected ? "true" : "false"}
          onMousedown={(event: MouseEvent) => {
            event.preventDefault();
            event.stopPropagation();
            state.onChoose(index);
          }}
        >
          <span class="k-editor-mention-label">{`${state.char}${item.label}`}</span>
          {item.description ? (
            <span class="k-editor-mention-description">{item.description}</span>
          ) : null}
        </Button>
      ))}
    </>
  ));
