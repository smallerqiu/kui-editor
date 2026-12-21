import {sanitizeHTML} from "@kui-editor/core";
export function EditorViewer({value=""}:{value?:string}){
return <div className="k-editor k-editor-viewer"><div className="k-editor-content"><div className="ProseMirror" dangerouslySetInnerHTML={{__html:sanitizeHTML(value)}} /></div></div>
}
