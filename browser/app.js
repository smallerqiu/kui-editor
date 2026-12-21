const params=new URLSearchParams(location.search)
const props={preset:"full",sticky:true,bubbleMenu:true,slashCommand:true,locale:"en-US",value:"<p>Hello</p>"}
if(params.has("markdown"))Object.assign(props,{format:"markdown",value:"# Heading"})
if(params.get("framework")==="vue"){
 const {h,createApp}=await import("vue")
 const {KEditor}=await import("../packages/vue/dist/index.js")
 await import("../packages/vue/node_modules/kui-vue/style/index.css")
 await import("../packages/vue/dist/style.css")
 createApp({render:()=>h(KEditor,{...props,ref:el=>window.handle=el})}).mount("#app")
}else{
 const {createElement}=await import("react")
 const {createRoot}=await import("react-dom/client")
 const {KEditor}=await import("../packages/react/dist/index.js")
 await import("../packages/react/node_modules/react-kui/style/index.css")
 await import("../packages/react/dist/style.css")
 createRoot(document.getElementById("app")).render(createElement(KEditor,{...props,ref:el=>{window.handle=el}}))
}
