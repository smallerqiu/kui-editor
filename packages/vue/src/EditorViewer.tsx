import {sanitizeHTML} from "@kui-editor/core";
import {defineComponent} from "vue";
export const EditorViewer=defineComponent({name:"EditorViewer", props:{value:{type:String,default:""}},setup(props){
return ()=><div class="k-editor k-editor-viewer"><div class="k-editor-content"><div class="ProseMirror" innerHTML={sanitizeHTML(props.value)} /></div></div>
}});
