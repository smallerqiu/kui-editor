import type { Editor, EditorLocale } from "./types";
import {getSelectedImageInfo,updateSelectedImage} from "./image";
import {insertTable} from "./table";
import {getToolbarItemState,resolveToolbar,type ToolbarEntry,type ToolbarItemDescriptor} from "./toolbar";
import type {Mark} from "@tiptap/pm/model";

export interface EditorTools {
  bubbleMenu?:boolean|ToolbarEntry[];
  slashCommand?:boolean;
}

function button(host:HTMLElement,label:string,run:()=>void,text=label){
 const el=document.createElement("button");
 el.type="button";el.title=label;el.setAttribute("aria-label",label);el.textContent=text;
 el.onmousedown=e=>e.preventDefault();
 el.onclick=run;
 host.append(el);return el;
}
function choice(host:HTMLElement,name:string,options:string[],run:(value:string)=>void){
 const el=document.createElement("select");
 el.setAttribute("aria-label",name);
 el.add(new Option(name,""));
 for(const value of options)el.add(new Option(value,value));
 el.onchange=()=>{if(el.value)run(el.value);el.value=""};
 host.append(el);
}
function panel(host:HTMLElement,name:string){
 const el=document.createElement("div");el.className="k-editor-tools "+name;host.append(el);return el;
}

// Find within a text block, including words split by inline formatting.
export function findNext(editor:Editor,query:string){
 if(!query)return false;
 const ranges:{from:number;to:number}[]=[];
 editor.state.doc.descendants((node,pos)=>{
  if(!node.isTextblock)return true;
  const text=node.textBetween(0,node.content.size,"","\uFFFC");
  for(let i=text.indexOf(query);i>=0;i=text.indexOf(query,i+query.length)){
   ranges.push({from:pos+1+i,to:pos+1+i+query.length});
  }
  return false;
 });
 const range=ranges.find(range=>range.from>=editor.state.selection.to)??ranges[0];
 return !!range&&editor.chain().setTextSelection(range).scrollIntoView().run();
}

function addFormatting(host:HTMLElement,editor:Editor,t:(cn:string,en:string)=>string){
 const bar=panel(host,"k-editor-format");
 const chain=()=>editor.chain().focus();
 choice(bar,t("字体","Font"),["Arial","Georgia","serif","sans-serif","monospace"],v=>chain().setFontFamily(v).run());
 choice(bar,t("字号","Size"),[12,14,16,18,20,24,28,32,36,48].map(n=>n+"px"),v=>chain().setFontSize(v).run());
 choice(bar,t("行高","Line height"),["1","1.5","2","2.5"],v=>chain().setLineHeight(v).run());
 choice(bar,t("段后距","Spacing"),["0px","4px","8px","12px","16px","24px"],v=>chain().updateAttributes("paragraph",{spaceAfter:v}).updateAttributes("heading",{spaceAfter:v}).run());
 button(bar,t("上标","Superscript"),()=>chain().unsetSubscript().toggleSuperscript().run(),"x²");
 button(bar,t("下标","Subscript"),()=>chain().unsetSuperscript().toggleSubscript().run(),"x₂");
 let marks:readonly Mark[]|null=null;
 const brush=button(bar,t("格式刷","Format painter"),()=>{
  if(marks){
   const {from,to}=editor.state.selection;
   if(from===to){marks=null}else{
    const tr=editor.state.tr.removeMark(from,to);
    for(const mark of marks)tr.addMark(from,to,mark);
    editor.view.dispatch(tr); marks=null;
   }
  }else{
   const {$from}=editor.state.selection;
   marks=($from.nodeAfter?.marks??$from.marks()).filter(mark=>mark.type.name!=="link");
  }
  brush.setAttribute("aria-pressed",String(!!marks));
 });
 const search=panel(host,"k-editor-search");search.hidden=true;
 const query=document.createElement("input"), replacement=document.createElement("input");
 query.placeholder=t("查找","Find");replacement.placeholder=t("替换为","Replace with");
 for(const input of [query,replacement]){input.setAttribute("aria-label",input.placeholder);search.append(input)}
 button(bar,t("查找替换","Find & replace"),()=>{search.hidden=!search.hidden;if(!search.hidden)query.focus()});
 const next=()=>findNext(editor,query.value);
 button(search,t("下一个","Next"),next);
 button(search,t("替换","Replace"),()=>{
  const {doc,selection:{from,to}}=editor.state;
  if(query.value&&doc.textBetween(from,to,"\n")===query.value)editor.view.dispatch(editor.state.tr.insertText(replacement.value,from,to));
  next();
 });
 search.onkeydown=e=>{if(e.key==="Enter"&&!e.isComposing)next();if(e.key==="Escape"){search.hidden=true;editor.commands.focus()}};
 const grid=panel(host,"k-editor-grid");grid.hidden=true;
 const label=t("选择表格尺寸","Table dimensions");
 const trigger=button(bar,label,()=>{grid.hidden=!grid.hidden},"▦ ▾");
 for(let rows=1;rows<=8;rows++)for(let cols=1;cols<=10;cols++){
  const cell=button(grid,rows+" × "+cols,()=>{grid.hidden=true;if(!editor.isActive("table"))insertTable(editor,{rows,cols})},"");
  cell.onmouseenter=cell.onfocus=()=>{Array.from(grid.children).forEach((item,i)=>item.classList.toggle("picked",Math.floor(i/10)<rows && i%10<cols))};
 }
 const cells=panel(host,"k-editor-cells");
 const attr=(key:string,v:string)=>chain().setCellAttribute(key,v).run();
 choice(cells,t("水平对齐","Align"),["left","center","right"],v=>attr("cellAlign",v));
 choice(cells,t("垂直对齐","Vertical"),["top","middle","bottom"],v=>attr("verticalAlign",v));
 const bg=document.createElement("input");bg.type="color";bg.setAttribute("aria-label",t("单元格背景","Cell color"));bg.onchange=()=>attr("cellColor",bg.value);cells.append(bg);
 button(cells,t("清除底色","Clear fill"),()=>chain().setCellAttribute("cellColor",null).run());
 return ()=>{cells.hidden=!editor.isActive("table");trigger.disabled=!cells.hidden;if(trigger.disabled)grid.hidden=true};
}

export function mountEditorTools(host:HTMLElement,editor:Editor,locale:EditorLocale,options:EditorTools & {full:boolean; english:boolean},run:(item:ToolbarItemDescriptor,anchor:HTMLElement)=>void){
 const t=(cn:string,en:string)=>options.english?en:cn;
 const format=options.full?addFormatting(host,editor,t):null;
 const bubble=panel(host,"k-editor-floating");
 const slash=panel(host,"k-editor-floating k-editor-slash");
 const bubbleItems=resolveToolbar(Array.isArray(options.bubbleMenu)?options.bubbleMenu:["bold","italic","underline","strike","code"]).flatMap(g=>g.items);
 const actions=bubbleItems.map(item=>{
  const label=item.label??locale[item.labelKey!]??item.name;
  const el=button(bubble,label,()=>run(item,el));
  return {item,el};
 });
 let index=0;
 const commands=resolveToolbar(["heading1","heading2","bulletList","taskList","blockquote","codeBlock","horizontalRule","table"]).flatMap(g=>g.items);
 const execute=(item:ToolbarItemDescriptor,el:HTMLElement)=>{
   const {from}=editor.state.selection;
   if(!slash.hidden&&editor.isEditable){slash.hidden=true;editor.commands.deleteRange({from:from-1,to:from});run(item,el)}
 };
 const choices=commands.map(item=>{
   const el=button(slash,locale[item.labelKey!],()=>execute(item,el));return el;
 });
 const image=panel(host,"k-editor-image-actions");
 const preview=button(image,t("预览","Preview"),()=>{
   const info=getSelectedImageInfo(editor);if(!info)return;
   const dialog=document.createElement("dialog");dialog.className="k-editor-preview";
   const img=new Image();img.src=info.src;img.alt=info.alt??"";
   dialog.append(img);dialog.onclick=()=>dialog.close();dialog.onclose=()=>dialog.remove();host.append(dialog);dialog.showModal();
 });
 const grip=button(image,t("拖动调整大小","Drag to resize"),()=>{},"↘");
 let stop:(()=>void)|undefined;
 function selected(){
   const info=getSelectedImageInfo(editor);
   if(!info)return;
   const node=editor.view.nodeDOM(info.pos);
   const img=node instanceof HTMLImageElement?node:node instanceof HTMLElement?node.querySelector("img"):null;
   return img?{info,img}:undefined;
 }
 grip.onpointerdown=e=>{
   const item=selected();if(!item||!editor.isEditable)return;
   e.preventDefault();const {img,info}=item;
   const width=img.parentElement!.clientWidth;if(!width)return;
   const original=img.style.width,start=img.getBoundingClientRect().width;
   const move=(event:PointerEvent)=>{img.style.width=Math.min(100,Math.max(10,Math.round((start+(event.clientX-e.clientX)*(info.align==="center"?2:1))/width*100)))+"%";placeImage()};
   const end=()=>{const next=img.style.width;stop?.();if(editor.isEditable&&selected()?.img===img&&next!==original)updateSelectedImage(editor,{width:next})};
   stop=()=>{img.style.width=original;window.removeEventListener("pointermove",move);window.removeEventListener("pointerup",end);window.removeEventListener("pointercancel",cancel);stop=undefined};
   const cancel=()=>{stop?.();placeImage()};
   window.addEventListener("pointermove",move);window.addEventListener("pointerup",end);window.addEventListener("pointercancel",cancel);
 };
 function placeImage(){
  const item=selected();image.hidden=!item;if(!item)return;
  const r=item.img.getBoundingClientRect(),base=host.getBoundingClientRect();
  preview.hidden=r.width<70;
  image.style.left=Math.max(0,r.right-base.left-image.offsetWidth)+"px";image.style.top=(r.bottom-base.top-image.offsetHeight)+"px";
 }
 const place=(el:HTMLElement,above:boolean)=>{
   if(el.hidden)return;
   const rect=editor.view.coordsAtPos(editor.state.selection.from),base=host.getBoundingClientRect();
   el.style.left=Math.min(Math.max(0,rect.left-base.left),Math.max(0,base.width-el.offsetWidth))+"px";
   el.style.top=(above&&rect.top>el.offsetHeight+8?rect.top-el.offsetHeight-6:rect.bottom+6)-base.top+"px";
 };
 const update=()=>{
  if(editor.isDestroyed)return;
  const {selection}=editor.state;
  format?.();
  bubble.hidden=!options.bubbleMenu||selection.empty||!editor.state.doc.textBetween(selection.from,selection.to);
  if(!bubble.hidden)for(const {item,el} of actions){
    const state=getToolbarItemState(item,editor);
    el.disabled=state.disabled;el.setAttribute("aria-pressed",String(state.active));
  }
  const show=options.slashCommand&&selection.empty&&selection.$from.parent.type.name==="paragraph"&&selection.$from.parent.textContent==="/"&&selection.$from.parentOffset===1;
  if(!show)index=0;
  slash.hidden=!show;
  if(show)choices.forEach((el,i)=>el.setAttribute("aria-selected",String(index===i)));
  place(bubble,true);place(slash,false);placeImage();
 };
 const key=(e:KeyboardEvent)=>{
   if(e.isComposing)return;
   if(e.key==="Escape"){slash.hidden=bubble.hidden=true;stop?.();return}
   if(slash.hidden)return;
   if(e.key==="Enter"){e.preventDefault();choices[index].click()}
   else if(e.key==="ArrowUp"||e.key==="ArrowDown"){e.preventDefault();index=(index+(e.key==="ArrowDown"?1:-1)+choices.length)%choices.length;update()}
 };
 const parent=host.parentElement;
 const dom=editor.view.dom;
 const position=()=>{if(!editor.isDestroyed){place(bubble,true);place(slash,false);placeImage()}};
 editor.on("transaction",update);dom.addEventListener("keydown",key,true);
 window.addEventListener("resize",position);dom.addEventListener("load",position,true);
 parent?.addEventListener("scroll",position,true);
 update();
 return ()=>{stop?.();editor.off("transaction",update);dom.removeEventListener("keydown",key,true);window.removeEventListener("resize",position);dom.removeEventListener("load",position,true);parent?.removeEventListener("scroll",position,true);host.replaceChildren()};
}
