import type { Editor } from "./types";

export type ColorPanelKind = "text" | "background";

/** Preset text colors, shared by the Vue and React palette panels. */
export const TEXT_COLOR_PALETTE: readonly string[] = [
  "#1f2328",
  "#cf222e",
  "#bc4c00",
  "#9a6700",
  "#1a7f37",
  "#0969da",
  "#8250df",
  "#bf3989",
];

/** Preset background colors for text highlight. */
export const BACKGROUND_COLOR_PALETTE: readonly string[] = [
  "#ffebe9",
  "#fff1e5",
  "#fff8c5",
  "#dafbe1",
  "#ddf4ff",
  "#fbefff",
  "#ffeff7",
  "#eaeef2",
];

export interface ColorState {
  /** Current text color of the selection, or null. */
  text: string | null;
  /** Current background color of the selection, or null. */
  background: string | null;
}

/** Reads the active text/background colors from the `textStyle` mark attributes. */
export function getColorState(editor: Editor): ColorState {
  const attrs = editor.getAttributes("textStyle") as {
    color?: string | null;
    backgroundColor?: string | null;
  };
  return {
    text: typeof attrs.color === "string" && attrs.color ? attrs.color : null,
    background:
      typeof attrs.backgroundColor === "string" && attrs.backgroundColor
        ? attrs.backgroundColor
        : null,
  };
}

/**
 * Apply or clear a text/background color on the current selection.
 * Pass `null`/empty color to remove the attribute. Returns true when the editor handled it.
 * `options.focus = false` keeps focus outside the editor (used by live color pickers).
 */
export function applyColor(
  editor: Editor,
  kind: ColorPanelKind,
  color: string | null,
  options: { focus?: boolean } = {},
): boolean {
  const chain = options.focus === false ? editor.chain() : editor.chain().focus();
  if (kind === "text") {
    return color ? chain.setColor(color).run() : chain.unsetColor().run();
  }
  return color ? chain.setBackgroundColor(color).run() : chain.unsetBackgroundColor().run();
}

/** Removes the whole `textStyle` mark when both color attributes are cleared. */
export function removeEmptyTextStyle(editor: Editor): void {
  const commands = editor.commands as unknown as { removeEmptyTextStyle?: () => boolean };
  commands.removeEmptyTextStyle?.();
}

// The mode Select portals its options to body, outside the editor dialog.
export function isColorPanelTarget(panel: HTMLElement | null, target: Element | null) {
  if (!panel || !target?.closest) return false;
  return (
    panel.contains(target) ||
    Boolean(
      panel.querySelector(".k-color-picker-mode .k-select-opened") &&
      target.closest(".k-select-dropdown"),
    )
  );
}

// A mode switch emits the same color in the new format before the picker re-renders.
export function isColorEdit(panel: HTMLElement | null, color: string) {
  const mode = panel?.querySelector(".k-color-picker-mode");
  if (!mode) return true;
  const format = color.startsWith("#") ? "hex" : color.startsWith("rgb") ? "rgb" : "hsl";
  return mode.classList.contains("k-color-picker-" + format);
}

export function createColorHistory(){
 const recent = { text: [] as string[], background: [] as string[] };
 return {
  remember(kind: "text"|"background",color:string){
    recent[kind]=[color,...recent[kind].filter(item=>item!==color)].slice(0,6);
  },
  last(kind: "text"|"background"){return recent[kind][0]},
  palette(kind: "text"|"background"){
    return Array.from(new Set([...recent[kind],...(kind==="text"?TEXT_COLOR_PALETTE:BACKGROUND_COLOR_PALETTE)]));
  }
 }
}
