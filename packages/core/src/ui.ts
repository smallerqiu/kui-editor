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

// Keep the original button nodes mounted so opening a panel never loses its anchor.
export function observeToolbar(root:HTMLElement | null) {
 const bar=root?.querySelector<HTMLElement>(".k-editor-toolbar");
 if (!bar || typeof ResizeObserver === "undefined") return;
 const more=bar.querySelector<HTMLButtonElement>(".k-editor-more")!;
 const close=()=>{bar.removeAttribute("data-expanded"); more.setAttribute("aria-expanded","false")};
 const measure=()=>{
   const items=Array.from(bar.children).filter((el):el is HTMLElement=>el instanceof HTMLElement && el!==more);
   const available=bar.clientWidth-12;
   if(available<=0) return;
   const widths=items.map(el=>el.offsetWidth+parseFloat(getComputedStyle(el).marginLeft||"0")+2);
   const overflow=widths.reduce((a,b)=>a+b,0)>available+2;
   more.hidden=!overflow;
   if(!overflow) close();
   let used=0;
   items.forEach((el,i)=>{used+=widths[i];el.toggleAttribute("data-overflow",overflow && used>available-32)});
 };
 const observer=new ResizeObserver(measure);
 observer.observe(bar);
 const toggle=()=>{if(bar.hasAttribute("data-expanded")) close(); else {bar.setAttribute("data-expanded","");more.setAttribute("aria-expanded","true")}};
 const outside=(e:Event)=>{if(!root?.contains(e.target as Node)) close()};
 const key=(e:KeyboardEvent)=>{if(e.key==="Escape")close()};
 more.addEventListener("click",toggle);
 document.addEventListener("mousedown",outside);
 bar.addEventListener("keydown",key);
 const changes=new MutationObserver(measure);
 changes.observe(bar,{childList:true,subtree:true,characterData:true});
 measure();
 return ()=>{changes.disconnect();observer.disconnect();more.removeEventListener("click",toggle);document.removeEventListener("mousedown",outside);bar.removeEventListener("keydown",key)};
}
