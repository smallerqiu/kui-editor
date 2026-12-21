import type { Editor } from "./types";
import type { Transaction } from "@tiptap/pm/state";

// Follow edits outside the selection. Never replace text another edit has touched.
export function trackEditorRange(editor: Editor) {
  let { from, to } = editor.state.selection;
  let valid = true;
  const update = ({ transaction }: { transaction: Transaction }) => {
    if (!valid || !transaction.docChanged) return;
    for (const [index, map] of transaction.mapping.maps.entries()) {
      map.forEach((start, end) => {
        if (
          (start < to && end > from) ||
          (start === 0 && end === transaction.docs[index].content.size)
        )
          valid = false;
      });
      const cursor = from === to;
      from = map.map(from, 1);
      to = cursor ? from : map.map(to, -1);
    }
  };
  editor.on("transaction", update);
  return {
    read: () => (valid && !editor.isDestroyed && editor.isEditable ? { from, to } : null),
    dispose: () => {
      editor.off("transaction", update);
    },
  };
}
