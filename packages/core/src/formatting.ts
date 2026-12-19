import { Extension, type CommandProps } from "@tiptap/core";

/** Maximum nesting steps for block indent (`data-indent`). */
export const MAX_BLOCK_INDENT = 8;
/** Each indent step renders as `margin-left: 2em`. */
export const BLOCK_INDENT_STEP_EM = 2;

export const TEXT_ALIGNMENTS = ["left", "center", "right", "justify"] as const;
export type TextAlignment = (typeof TEXT_ALIGNMENTS)[number];

export interface IndentOptions {
  types: string[];
  maxIndent: number;
}

const INDENTED_TYPES = ["paragraph", "heading"];

function blockIndentTargets(
  state: CommandProps["state"],
): Array<{ pos: number; node: { attrs: Record<string, unknown>; type: { name: string } } }> {
  const targets: Array<{ pos: number; node: { attrs: Record<string, unknown>; type: { name: string } } }> = [];
  const { selection, doc } = state;
  if (selection.empty) {
    const { $from } = selection;
    for (let depth = $from.depth; depth > 0; depth -= 1) {
      const node = $from.node(depth);
      if (INDENTED_TYPES.includes(node.type.name)) {
        targets.push({ pos: $from.before(depth), node });
        break;
      }
      if (node.isTextblock) break;
    }
    return targets;
  }
  doc.nodesBetween(selection.from, selection.to, (node, pos) => {
    if (INDENTED_TYPES.includes(node.type.name)) {
      targets.push({ pos, node });
      return false;
    }
    return true;
  });
  return targets;
}

function changeIndent(
  props: CommandProps,
  delta: number,
  dispatch: ((tr: CommandProps["tr"]) => void) | undefined,
): boolean {
  const { state, editor, commands } = props;
  // Lists indent by nesting the list item instead of a margin attribute.
  if (editor.isActive("taskItem")) {
    return delta > 0 ? commands.sinkListItem("taskItem") : commands.liftListItem("taskItem");
  }
  if (editor.isActive("listItem")) {
    return delta > 0 ? commands.sinkListItem("listItem") : commands.liftListItem("listItem");
  }
  const max = (editor.extensionManager.extensions.find((ext) => ext.name === "kuiIndent")?.options as
    | IndentOptions
    | undefined)?.maxIndent ?? MAX_BLOCK_INDENT;
  const tr = state.tr;
  let changed = false;
  for (const { pos, node } of blockIndentTargets(state)) {
    const current = typeof node.attrs.indent === "number" ? node.attrs.indent : 0;
    const next = Math.min(max, Math.max(0, current + delta));
    if (next === current) continue;
    tr.setNodeMarkup(pos, undefined, { ...node.attrs, indent: next > 0 ? next : null });
    changed = true;
  }
  if (changed && dispatch) dispatch(tr);
  return changed;
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    kuiIndent: {
      /** Indent the current paragraph/heading (or nest the current list/task item). */
      indent: () => ReturnType;
      /** Outdent the current paragraph/heading (or lift the current list/task item). */
      outdent: () => ReturnType;
    };
  }
}

/**
 * Adds a `data-indent` attribute to paragraphs and headings (rendered as
 * `margin-left: N * 2em`) plus `indent` / `outdent` commands. Inside lists and task
 * lists the same commands nest / lift the list item instead, matching editor expectations.
 */
export const Indent = Extension.create<IndentOptions>({
  name: "kuiIndent",

  addOptions() {
    return { types: [...INDENTED_TYPES], maxIndent: MAX_BLOCK_INDENT };
  },

  addGlobalAttributes() {
    return [
      {
        types: this.options.types,
        attributes: {
          indent: {
            default: null,
            parseHTML: (element) => {
              const raw = element.getAttribute("data-indent");
              if (raw === null || raw === "") {
                const margin = /margin-left:\s*([\d.]+)em/i.exec(element.getAttribute("style") ?? "");
                if (!margin) return null;
                const steps = Math.round(Number(margin[1]) / BLOCK_INDENT_STEP_EM);
                return steps > 0 ? Math.min(steps, this.options.maxIndent) : null;
              }
              const value = Number.parseInt(raw, 10);
              return Number.isFinite(value) && value > 0
                ? Math.min(value, this.options.maxIndent)
                : null;
            },
            renderHTML: (attributes) => {
              const indent = Number(attributes.indent);
              if (!Number.isFinite(indent) || indent <= 0) return {};
              return {
                "data-indent": indent,
                style: `margin-left: ${indent * BLOCK_INDENT_STEP_EM}em`,
              };
            },
          },
        },
      },
    ];
  },

  addCommands() {
    return {
      indent:
        () =>
        (props) =>
          changeIndent(props, 1, props.dispatch),
      outdent:
        () =>
        (props) =>
          changeIndent(props, -1, props.dispatch),
    };
  },

  addKeyboardShortcuts() {
    return {
      "Mod-]": () => this.editor.commands.indent(),
      "Mod-[": () => this.editor.commands.outdent(),
    };
  },
});

export interface IndentInfo {
  indent: number;
}

/** Current block indent of the selection (0 when none). */
export function getBlockIndent(editor: CommandProps["editor"]): number {
  const attrs = editor.getAttributes("paragraph");
  if (typeof attrs.indent === "number") return attrs.indent;
  const heading = editor.getAttributes("heading");
  return typeof heading.indent === "number" ? heading.indent : 0;
}
