# kui-editor

富文本编辑器组件，供 [kui-vue](https://github.com/smallerqiu/kui-vue) 与 [react-kui](https://github.com/smallerqiu/react-kui) 共用。内核基于 TipTap v3 / ProseMirror，只有一份框架无关的 `core`，Vue 与 React 各自只做一层薄外壳。

## 目录结构

```
packages/
  core/   @kui-editor/core   框架无关：扩展预设、工具栏描述、命令与状态、locale、HTML/JSON 编解码、k-editor 样式
  vue/    @kui-editor/vue    Vue 3 外壳：v-model、slots、Form 注入、defineExpose
  react/  @kui-editor/react  React 外壳：value/onChange、ReactNode、ref 转发、受控与非受控
```

依赖方向：`@kui-editor/vue`、`@kui-editor/react` → `@kui-editor/core` → `@tiptap/*`。

## 开发

```bash
corepack enable pnpm # 如本机尚未安装 pnpm
pnpm install
pnpm build           # 按依赖顺序构建 core → vue / react
pnpm typecheck
pnpm test
```

> vue / react 的类型检查依赖 `core` 的 `dist/types`，请先执行一次 `pnpm build`。

## 快速开始

### Vue 3

```ts
import { createApp } from "vue";
import { KEditor } from "@kui-editor/vue";
import "@kui-editor/vue/style.css";

createApp({
  components: { KEditor },
  template: `<KEditor v-model="html" />`,
  data: () => ({ html: "<p>你好</p>" }),
}).mount("#app");
```

```vue
<KEditor v-model="html" placeholder="写点什么…" :max-length="2000" show-count @ready="onReady" />
```

### React

```tsx
import { useRef, useState } from "react";
import { KEditor, type KEditorHandle } from "@kui-editor/react";
import "@kui-editor/react/style.css";

export function Demo() {
  const ref = useRef<KEditorHandle>(null);
  const [html, setHtml] = useState("<p>你好</p>");
  return <KEditor ref={ref} value={html} onChange={(value) => setHtml(value as string)} />;
}
```

样式与 kui 的设计变量对齐：组件内所有颜色/圆角/字号都读取 `--kui-*` 变量并带兜底值，因此在 kui-vue / react-kui 项目里会自动跟随主题；独立使用时也不依赖主库 CSS。

## API

### Props

| 名称                                            | 类型                                                             | 默认值          | 说明                                                                                                                          |
| ----------------------------------------------- | ---------------------------------------------------------------- | --------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `v-model` (Vue) / `value` (React)               | `string \| JSONContent`                                          | —               | 受控值，格式由 `format` 决定                                                                                                  |
| `defaultValue`                                  | `string \| JSONContent`                                          | —               | 非受控初始内容                                                                                                                |
| `format`                                        | `"html" \| "json"`                                               | `"html"`        | 值格式；两份输出始终同时可得（见 `onChange` payload）                                                                         |
| `placeholder`                                   | `string`                                                         | locale 默认文案 | 空文档占位提示                                                                                                                |
| `readOnly`                                      | `boolean`                                                        | `false`         | 只读：隐藏工具栏，内容不可编辑                                                                                                |
| `disabled`                                      | `boolean`                                                        | `false`         | 禁用：置灰，工具栏按钮全部禁用                                                                                                |
| `maxLength`                                     | `number`                                                         | —               | 字数上限（CharacterCount 拦截输入），设置后自动显示计数                                                                       |
| `toolbar`                                       | `ToolbarItemName[] \| false`                                     | 全部（见下）    | 工具栏项与顺序，`false` 隐藏工具栏；未传时配置了 `upload` 才带 `image`                                                        |
| `showCount`                                     | `boolean`                                                        | `false`         | 显示底部字符计数                                                                                                              |
| `locale`                                        | `"zh-CN" \| "en-US" \| Partial<EditorLocale>`                    | `"zh-CN"`       | 语言包，可局部覆盖                                                                                                            |
| `autofocus`                                     | `boolean`                                                        | `false`         | 挂载后聚焦到末尾                                                                                                              |
| `requestLink`                                   | `(editor, currentHref) => void`                                  | 内置链接面板    | 自定义链接编辑逻辑；传入后替换内置面板                                                                                        |
| `upload`                                        | `(file, { signal }) => Promise<string \| { src, alt?, title? }>` | —               | 图片上传适配器；配置后默认工具栏自动出现「图片」，并启用粘贴/拖拽图片上传                                                     |
| `accept`                                        | `string`                                                         | `"image/*"`     | 图片选择与校验规则，同 kui Upload：`image/*`、`.png`、`image/png` 逗号分隔                                                    |
| `maxSize`                                       | `number`                                                         | —               | 单张图片大小上限（KB），同 kui Upload                                                                                         |
| `multiple`                                      | `boolean`                                                        | `true`          | 一次选择/粘贴/拖拽是否处理多张图片                                                                                            |
| `onUploadError` (React) / `@upload-error` (Vue) | `(error: EditorUploadError) => void`                             | —               | 每个被拒绝或失败的文件回调一次；`error = { file, reason, error? }`                                                            |
| `highlight`                                     | `(code: string, language: string) => HighlightToken[]`           | 内置分词器      | 代码块高亮器；内置覆盖常见 8 种语言，可用 `fromHighlightJs(hljs)` 适配 highlight.js；创建编辑器时读取                         |
| `markdownShortcuts`                             | `boolean`                                                        | `true`          | 输入 Markdown 语法（`# `、`**粗体**`、`[文字](地址)`、`++下划线++` 等）时自动转换，并启用 Markdown 粘贴转换；创建编辑器时读取 |
| `pasteClean`                                    | `boolean`                                                        | `true`          | 粘贴外部 HTML 前用共享清洗器重建为 schema 支持的子集；创建编辑器时读取                                                        |
| `onChange` (React) / `@change` (Vue)            | `(value, payload) => void`                                       | —               | `payload = { html, json, text, editor }`                                                                                      |
| `onFocus` / `onBlur` / `onReady`                | 事件或回调                                                       | —               | 与 kui 现有事件约定一致                                                                                                       |
| `immediatelyRender`                             | `boolean`                                                        | 浏览器 `true`   | React 仅此一家：SSR（Next.js）传 `false`                                                                                      |

Vue 额外支持 `v-model` 与 `@update:modelValue`；React 的值组件遵循 `MIGRATION_CHECKLIST.md` 约定（`value` / `defaultValue` / `onChange`，受控与非受控都要覆盖测试）。

### 工具栏项 `ToolbarItemName`

`undo` `redo` `bold` `italic` `underline` `strike` `code` `codeBlock` `heading1` `heading2` `heading3` `blockquote` `bulletList` `orderedList` `link` `unlink` `image` `table` `clearFormat` `fullscreen`

工具栏布局是纯数据（`ToolbarItemName[]`），Vue 与 React demo 可以逐字对照。相邻同组项合并为一组，组间绘制分隔线。`toolbar` 不传时走 `getDefaultToolbar()`：`image` 只在配置了 `upload` 时自动加入；`table` 始终在默认布局中，光标位于表格内时置灰（插入操作由表格操作栏接管）；`fullscreen` 始终在末尾（独立 `view` 组）；显式传入 `toolbar` 且包含 `image` 但没有 `upload` 时，该按钮置灰禁用。

### 链接面板

点击工具栏的「链接」按钮会在按钮下方打开内置面板（不依赖任何浮层库，Vue/React 共用同一份定位与命令逻辑）：

- **选中文字后点击**：链接地址为空、链接文字预填选中文字；确定后为选区加上链接，也可顺手改文字。
- **光标在已有链接内**（或选区完全落在链接内）：预填原地址与原文字，确定即原位修改整条链接（空文字保留原文字），并多出「移除链接」按钮。
- **光标不在链接上**：输入地址与文字后，在光标处插入新链接；文字留空时用你输入的地址作为链接文字。
- **键盘与关闭**：`Enter` 提交、`Escape` 取消并回到编辑器；点击面板外区域、或编辑器发生任何文档/选区变化时自动关闭；再次点击工具栏「链接」按钮可切换开关。
- **地址规范化**：`example.com` → `https://example.com`，`hi@k-ui.cn` → `mailto:hi@k-ui.cn`；`/path`、`#hash`、`?query`、`//host`、`http(s)/ftp/mailto/tel/sms` 等原样保留；`javascript:`、`data:`、`vbscript:`、`file:` 被拒绝，面板保持打开、文档不变。
- 自定义 `requestLink(editor, currentHref)` 可以完全接管链接编辑（例如接入自己的弹窗组件）。

### 图片上传

图片能力仍然由 core 统一实现，外壳只负责一个隐藏 `<input type="file">` 与错误事件桥接：

```tsx
const upload = async (file: File) => {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch("/api/upload", { method: "POST", body: form });
  const data = await res.json();
  return { src: data.url, alt: file.name }; // 也可以直接返回 URL 字符串
};

<KEditor upload={upload} accept="image/*" maxSize={2048} onUploadError={console.warn} />;
```

- **入口**：点击工具栏「图片」选择文件；在编辑器内直接**粘贴截图**或**拖入图片文件**也会走同一个上传流程。只有配置了 `upload` 才会拦截这些事件，普通文字粘贴与拖拽不受影响；配置了上传后，拖入非图片文件会被吞掉而不会让浏览器跳走。
- **校验对齐 kui Upload**：`accept` 支持 `image/*` 通配、`.png` 后缀、完整 MIME，逗号分隔，默认 `"image/*"`；`maxSize` 单位是 **KB**，按 `file.size / 1024 > maxSize` 判定；`multiple: false` 时只取第一个文件。这些参数也原样传给隐藏的 file input。
- **上传与插入**：一批文件并行上传，全部完成后按文件顺序插入到**批次开始时**的选区；返回字符串或 `{ src, alt?, title? }`；`src` 为空视为失败。单个文件校验失败或上传抛错只会触发 `onUploadError` / `@upload-error`，不影响同批其他文件；全部失败时文档不变。
- **错误原因**：`reason` 为 `accept`（类型不符）、`maxSize`（超过大小上限）或 `failed`（适配器抛错或未返回 `src`；`error` 保留原始异常）。校验错误同步上报，不会等慢上传结束。
- **节点形态**：`@tiptap/extension-image` 的块级图片 `<img src alt title>`（`inline: false`、`allowBase64: false`，`setContent` 解析 HTML 时会忽略 `data:` 图片地址）；选中图片有高亮边框，`onChange` 的 HTML/JSON 都会包含图片。

### 表格

点击工具栏「表格」会在光标处插入 3×3 表格（首行为 `<th>` 表头，后续为 `<td>`），随后在工具栏下方出现**表格操作栏**，仅在光标/选区位于表格内时显示：

- **操作项**：`下方插入行`、`右侧插入列`、`删除行`、`删除列`、`删除表格`（后三项为危险操作，悬停变红）；只有一行或一列时对应的删除按钮禁用，避免误删整张表。
- **入口与状态**：表格节点为块级 `table`（`class="k-editor-table"`），`toolbar` 中的 `table` 项在表格内 `isActive=true` 且 `isDisabled=true`；只读/禁用状态下操作栏不渲染（只读时工具栏也隐藏）。
- **core 辅助**：`insertTable(editor, { rows, cols, withHeaderRow })`、`getTableInfo(editor)`（返回 `{ rows, columns, inHeader }`，不在表格内为 `null`）、`tableActions`（操作栏描述符，含 `danger` 与 `isDisabled`）；默认值 `DEFAULT_TABLE_ROWS = 3`、`DEFAULT_TABLE_COLUMNS = 3`。
- **HTML/JSON**：走 `@tiptap/extension-table` 的 `TableKit`（固定布局 `resizable: false`），`th`/`td` 内含段落；`onChange` 的 HTML/JSON 与粘贴/解析保持同一 schema。
- 如需自定义表格尺寸或更多能力（合并/拆分单元格、列宽拖拽、对齐），可在拿到 `ready` 后直接使用 `editor.chain().insertTable(...)` 及 TipTap 原生命令，当前外壳未内置这些 UI。

### 代码块高亮

工具栏「代码块」切换当前块为 `<pre><code>`（也可在空段落输入 ` ```js ` 等 Markdown 围栏自动转换），光标位于代码块内时工具栏下方出现**代码块语言栏**，可切换语法高亮语言：

- **零运行时依赖**：高亮完全在 `core` 内完成，不依赖 `highlight.js` / `lowlight`；内置分词器覆盖 `Plain text`（无高亮）、`JavaScript`（含 TypeScript/JSX 别名）、`TypeScript`、`HTML`（含 XML/Vue 别名）、`CSS`（含 SCSS/Less 别名）、`JSON`、`Bash`、`Python`。别名会归一化（`js` → `javascript`、`sh` → `bash` 等）。
- **不改变文档结构**：高亮以 ProseMirror inline decoration 渲染，只给文本加 `.k-editor-token-*` 类（颜色由 `--k-editor-token-*` 变量控制，兜底值见 `k-editor.less`），HTML/JSON 输出仍是 StarterKit 默认的 `<pre><code class="language-x">`，不会把 `<span>` 写进内容。
- **语言栏**：仅当选区位于代码块内且非只读/禁用时显示（`.k-editor-code-bar`）；下拉框值为归一化语言，`text` 对应无 `class` 的纯文本；文档里已有但不在内置列表的语言（如 `rust`）会作为额外选项保留。切换语言只更新节点的 `language` 属性并立即重新分词。
- **接入 highlight.js**：在应用侧安装 `highlight.js`，用 `fromHighlightJs(hljs)` 包成 `highlight` 回调即可，`core` 不引用它；适配器会解析 highlight.js 返回的转义 HTML（含嵌套 `<span>` 与实体）并按 `hljs-*` 类名映射到 token 类型：

```ts
import hljs from "highlight.js";
import { KEditor } from "@kui-editor/vue";
import { fromHighlightJs } from "@kui-editor/core";

<KEditor v-model="html" :highlight="fromHighlightJs(hljs)" />;
```

- **自定义高亮器**：`highlight(code, language)` 返回 `{ text, type }[]`（`type` 取 `keyword` / `string` / `comment` / `number` / `function` / `property` / `tag` / `attr` / `variable` / `builtin` / `operator` / `punctuation` / `literal` / `meta` / `regexp` / `plain`）。token 必须首尾相接并完整覆盖 `code`；若不满足或回调抛错，会自动回退到内置分词器，不会影响编辑。
- **core 辅助**：`highlightCode(code, language?, highlighter?)`、`normalizeLanguage`、`getCodeLanguageOptions`、`tokensFromHighlightHtml`、`fromHighlightJs`、`getCodeBlockInfo(editor)`、`setCodeBlockLanguage(editor, language)`（传 `text` 清空语言标签）。

### 全屏

工具栏末尾的「全屏」按钮把编辑器切换为占满视口的全屏模式（`is-fullscreen`），再次点击或按 `Esc` 退出：

- **CSS 全屏而非浏览器 Fullscreen API**：通过根节点 `.k-editor.is-fullscreen { position: fixed; inset: 0; z-index: var(--k-editor-fullscreen-z-index, 2000) }` 实现，不弹权限提示、在 iframe / iOS Safari 中也可用；同时给 `<body>` 加 `k-editor-fullscreen-lock` 锁定背景滚动（同一文档多个编辑器共用一个引用计数锁，互不误解锁）。
- **按钮状态**：进入全屏后图标由 `Maximize` 切换为 `Minimize`，无障碍名称由「全屏」变为「退出全屏」，`aria-pressed` 随状态变化；只读时随工具栏一起隐藏，禁用时按钮禁用。
- **退出时机**：再次点击按钮、按 `Esc`、或组件卸载时自动退出并移除根节点/`body` 类名。
- **core 辅助**：`applyFullscreen(root, active)`、`shouldExitFullscreen(event, active)`、`FULLSCREEN_CLASS`、`FULLSCREEN_LOCK_CLASS`；工具栏项 `fullscreen` 为独立 `view` 组，`isActive` 读取外壳传入的 `ToolbarViewContext { fullscreen }`。

### Markdown 快捷输入

默认开启（`markdownShortcuts`）。输入以下语法会自动转换为对应格式，粘贴纯文本时同类的 Markdown 语法也会转换：

- **块级**：`# ` / `## ` / `### ` → 一/二/三级标题；`> ` → 引用；`- ` / `* ` / `+ ` → 无序列表；`1. ` / `1) ` → 有序列表；` ``` ` 或 ` ```js ` 后接空格 → 代码块（可带语言）；`---` / `***` / `___` → 分割线。以上来自 StarterKit 自带输入规则。
- **行内**：`**粗体**` / `__粗体__` → 加粗；`*斜体*` / `_斜体_` → 斜体；`~~删除线~~` → 删除线；`` `行内代码` `` → 行内代码；`++下划线++` → 下划线（`core/src/markdown-shortcuts.ts` 的 `MarkdownUnderline` 扩展补充，StarterKit 的 Underline 没有输入规则；`++` 不是标准 Markdown 语法，属于编辑器约定，内容首尾不能是空白，`a ++ b ++` 会保持字面量）。
- **链接与图片**：`[文字](https://k-ui.cn)`、`[文字](地址 "标题")` → 链接（通过开启 `Link` 的 `markdownLinks`，地址仍走 `isAllowedUri` 校验，`javascript:` 等会被拒绝）；`![说明](https://k-ui.cn/logo.png)` → 块级图片。
- **关闭**：`:markdown-shortcuts="false"`（React `markdownShortcuts={false}`）时外壳同时关闭 `enableInputRules` / `enablePasteRules`，`# `、`**粗体**`、`[a](url)` 等全部按字面文本保留；该选项在创建编辑器时读取。
- **core 辅助**：`MarkdownUnderline`、`UNDERLINE_INPUT_REGEX`。

### 粘贴清洗

粘贴外部 HTML（网页、Word、Google Docs、其他编辑器）时，由 `PasteClean` 扩展在 ProseMirror 解析前调用 `cleanPastedHTML` 重建内容（默认开启，`pasteClean={false}` 可关闭）：

- **丢弃危险/非正文标签及其内容**：`script`、`style`、`iframe`、`svg`、`math`、表单控件、`meta`/`link` 等。
- **语义标签与内联样式归一为编辑器标记**：`<b>`/`<strong>` → `<strong>`、`<i>`/`<em>` → `<em>`、`<u>`/`<ins>` → `<u>`、`<s>`/`<del>`/`<strike>` → `<s>`、`<code>`/`<kbd>`/`<samp>`/`<tt>` → `<code>`；`font-weight`、`font-style`、`text-decoration` 内联样式同样转换。显式 `normal` 优先于标签（Google Docs 剪贴板的 `<b style="font-weight: normal">` 外层不会被整段加粗）。所有 `style`、`class`、`id`、事件属性一律剥离。
- **链接与图片地址白名单**：链接仅保留 `href`（及可选 `title`），协议限 `http(s)`/`ftp(s)`/`mailto`/`tel`/`callto`/`sms`/`cid`/`xmpp` 或相对地址，`javascript:`/`data:`/`vbscript:`/`file:`（含 `java\tscript:` 等混淆）会被去掉 `a` 标签只留文字；图片仅保留 `src`/`alt`/`title`，`src` 只允许 `http(s)` 或相对地址，`data:` / `javascript:` 图片会被丢弃。图片是块级节点，段落里的图片会被提前到段落之间，包在 `<a>`/`<span>` 里的图片也会被提升为独立图片块（外层链接不保留）。
- **保留结构**：`p`、`h1`–`h3`（`h4`–`h6` 降级为段落）、`blockquote`、`ul`/`ol`（含嵌套列表与 `ol[start]`）、`pre/code`（保留 `language-*` 语言类，剥离代码高亮 `<span>`，去掉末尾一个换行；空代码块丢弃）、`table`（去除 `thead/tbody` 包裹，保留 `th/td` 与合法 `colspan`/`rowspan`，嵌套表格丢弃）、`hr`、`img`；`div`/`section`/`figure` 等容器块扁平化，连续行内内容自动包成 `<p>`，空段落/空列表项/空表格行/注释丢弃。
- **内部复制不走清洗**：编辑器内复制出的 HTML 带 ProseMirror `data-pm-slice` 标记时原样直通，保持选区/切片语义；其余一律清洗。`PasteClean` 使用 TipTap v3 的扩展级 `transformPastedHTML` 字段（TipTap 会把自己的组合函数装到 view 层，插件级同名 prop 会被遮蔽，不能改成 ProseMirror 插件 prop）。
- **core 辅助**：`cleanPastedHTML(html)`、`sanitizePastedHref(raw)`、`sanitizePastedImageSrc(raw)`、`isInternalClipboardHtml(html)`、`PasteClean`。

### 实例方法 `KEditorHandle`

两个框架完全同名：

`focus(position?)` `blur()` `clear()` `getHTML()` `getJSON()` `getText()` `getCharacterCount()` `setContent(value, format?)` `isEmpty()` `undo()` `redo()`，以及只读属性 `editor`（TipTap 实例）。

Vue 通过 `defineExpose` 暴露，React 通过 `ref` 转发。

## 共享契约（改 core 前先看）

- **单一 schema**：`createEditorExtensions()` 是所有能力的唯一来源；新增格式在 core 加扩展 + 在 `toolbar.ts` 加描述符，两个外壳自动获得同一行为与同一 HTML/JSON 输出。Vue 写出的内容 React 必须能无损打开。
- **单一语言包**：文案在 `core/src/locale.ts`，外壳只负责按 `labelKey` 取词，不要在组件里硬编码文案。
- **单一 CSS 源**：`.k-editor` 的 Less 只在 `packages/core/src/styles/k-editor.less`，Vue / React 构建时各自把同一份编译 CSS 打进 `dist/style.css`，不复制源码。
- **命令逻辑不进外壳**：外壳只做响应式、事件、ref 与 props 映射；能在 core 里用 `Editor` 表达的逻辑（如 `applyLink`、`submitLink`、`getLinkDraft`、`getLinkPanelPosition`、`uploadImages`、`bindImageUploadEvents`、`getToolbarItemState`）必须放在 core，保证两端行为不漂移。面板开关状态、隐藏 file input 与错误事件桥接才留在各自外壳。
- **链接语义集中在 `core/src/link.ts`**：`normalizeHref`（协议白名单/补全）、`getLinkInfo`（光标需严格在链接内部，或选区被链接完整覆盖，才算「编辑已有链接」）、`getLinkDraft`、`applyLink`、`submitLink`（返回 `applied | removed | invalid`）。改链接行为只改这里，并同时跑两个外壳的链接面板测试。
- **图片语义集中在 `core/src/image.ts`**：`matchesImageAccept` / `getImageUploadError`（对齐 kui Upload 的 accept 与 KB 上限）、`uploadImages`（校验、并行上传、按原顺序插入、汇总错误）、`getImageFilesFromDataTransfer`、`bindImageUploadEvents`（capture 阶段拦截图片粘贴/拖拽，返回解绑函数）。外壳不要另写校验或插入逻辑。
- **表格语义集中在 `core/src/table.ts`**：`insertTable`（固定默认 3×3 带表头，数值做正整数兜底）、`getTableInfo`（从 `TextSelection` / `CellSelection` / 表格节点选择定位所在表格并统计行、列、表头状态）、`tableActions`（操作栏描述符）。外壳只渲染操作栏、按 `isDisabled` 置灰，不要自行拼命令。
- **代码块高亮集中在 `core/src/highlight.ts` 与 `core/src/code-highlight.ts`**：`highlightCode` 优先使用外部 `highlight`，token 不完整或抛错时回退内置分词器；`fromHighlightJs` 只接收调用方传入的实例，不 import highlight.js；`CodeHighlight` 扩展只添加 decoration 插件，不改 schema；`getCodeBlockInfo` / `setCodeBlockLanguage` / `getCodeLanguageOptions` 供双外壳共用。外壳只渲染 `.k-editor-code-bar` 与语言下拉框，不要自行分词或改写节点属性。
- **全屏语义集中在 `core/src/fullscreen.ts`**：`applyFullscreen` 负责根节点类名与按文档引用计数的 `body` 滚动锁，`shouldExitFullscreen` 判定 `Esc`；外壳只维护 `isFullscreen` 状态、文档 `keydown` 监听、卸载清理与工具栏 context 映射，不要自行拼 `position: fixed` 类。
- **Markdown 快捷输入集中在 `core/src/extensions.ts` 与 `core/src/markdown-shortcuts.ts`**：`createEditorExtensions({ markdownShortcuts })` 决定 Link 的 `markdownLinks` 与是否挂载 `MarkdownUnderline`；两外壳必须同时把 `markdownShortcuts` 传给 `useEditor` 的 `enableInputRules` / `enablePasteRules`，否则 StarterKit 自带规则不会被关闭。
- **粘贴语义集中在 `core/src/paste.ts` 与 `core/src/paste-clean.ts`**：`cleanPastedHTML` 是纯函数（jsdom 可测），负责标签/样式/URL/表格/代码块规则；`PasteClean` 只做 `data-pm-slice` 直通判定与接线。改规则只改 `paste.ts`，不要在任一外壳里另写清洗逻辑；也不要把它改成 ProseMirror 插件 prop（会被 TipTap 组合后的 view prop 遮蔽）。
- **TipTap 类型增强**：`packages/core/src/extensions.ts` 显式 re-export `@tiptap/extensions`、`@tiptap/extension-image` 与 `@tiptap/extension-table` 的选项类型，这样消费端加载 `@tiptap/core` 声明时能拿到 `undo/redo`、`storage.characterCount`、`setImage` 与 `insertTable/addRowAfter/deleteTable` 等命令的类型；删掉这些 re-export 外壳会报对应命令不存在。

## 脚本

| 命令             | 作用                                                     |
| ---------------- | -------------------------------------------------------- |
| `pnpm build`     | 递归构建三个包（拓扑顺序：core 先）                      |
| `pnpm typecheck` | 各包 `tsc --noEmit`（含测试）                            |
| `pnpm test`      | 根目录 vitest（jsdom）：core 纯逻辑 + Vue/React 组件行为 |
| `pnpm format`    | Prettier                                                 |

## 已知边界与下一步

- **Phase 1（已完成）**：`KEditor` 表单输入型 MVP——16 个工具栏项、HTML/JSON 双格式、受控/非受控、只读/禁用、字数上限、中英文 locale、双框架测试。
- **Phase 2（已完成）**：
  - 内置链接面板替代 `prompt()`（Vue/React 行为对齐，含地址规范化、原地编辑、移除、键盘操作、自定义 `requestLink` 覆盖）。
  - 图片上传适配（对接 kui Upload 的 `accept`/`maxSize`/`multiple` 约定，支持工具栏选择、粘贴与拖拽，含隐藏 file input 与错误回调）。
  - 表格（工具栏插入 3×3 带表头表格 + 上下文表格操作栏，行/列增删、删除表格、单行单列保护，双框架共用 `tableActions`）。
  - 代码块高亮（工具栏「代码块」+ 代码块语言栏 + 内置 8 种语言分词器 + `fromHighlightJs` 适配器，highlight.js 不进运行时依赖）。
  - 全屏（CSS 全屏覆盖层、工具栏「全屏/退出全屏」、`Esc` 退出、`body` 滚动锁引用计数）。
  - Markdown 快捷输入（块级/行内/链接/图片/`++下划线++`，可用 `markdownShortcuts` 整体关闭）。
  - 粘贴清洗（白名单重建、样式→标记、URL 白名单、代码语言/表格跨度保留、内部切片直通，可用 `pasteClean` 关闭）。
- **Phase 3**：协同（Yjs / Hocuspocus）、@提及（复用 mentions 交互思路）、AI 续写。
- **接入主库**：先独立发版，稳定后再考虑在 kui-vue / react-kui 增加 `kui-vue/editor` 这类子路径做薄转发，并且不要把 TipTap 依赖带进主包入口。
- **初始化后不可热改**：`placeholder`、`maxLength` 在编辑器创建时写入 extensions，运行期变更需重建编辑器；`readOnly` / `disabled` / `value` 可响应式更新。
- **链接面板边界**：面板位置在打开时按视口计算一次并限制在编辑器宽度内，窗口滚动/缩放期间不会跟随按钮移动；超出编辑器可视区域时可能被裁切——需要更复杂的定位时再引入 floating-ui 一类依赖。
- **图片上传边界**：上传中/进度/取消 UI 尚未内置（适配器可拿到 `AbortSignal`，但暂无取消按钮）；插入位置取批次开始时的选区（期间文档被编辑则按当时选区位置截断后插入）；图片目前没有缩放/对齐/图注工具栏；`upload` 适配器返回的地址不做额外信任校验，服务端应对文件内容与访问权限负责。
- **表格边界**：表格为固定布局，未内置列宽拖拽、合并/拆分单元格、单元格对齐/底色、表头切换、插入点选行列数的尺寸面板；`getTableInfo` 的行列按节点直接子元素计数，合并单元格时为原始格数；在表格内再次点击工具栏「表格」被禁用（避免嵌套表格），但通过粘贴等方式产生的嵌套结构仍由 TipTap schema 决定；删除光标所在表头行会把该行单元格变为普通 `td`（TipTap 行为），需要保留表头时请先移出表头行再删除。
- **代码块边界**：内置分词器是轻量正则高亮（不解析语法树、不处理多行注释嵌套/模板字符串内插值/正则字面量/JSX 标签），复杂语言请用 `highlight` 接入 highlight.js 或 Shiki；`highlight` 在创建编辑器时读取，运行期更换需重建编辑器（与 `placeholder`/`maxLength` 相同）；高亮仅作用于选区在代码块内时的语言切换与展示，只读模式仍显示高亮但隐藏语言栏；高亮装饰在每次文档变更时重建整篇代码块，超大文档且代码块极多时后续可加按节点缓存；`fromHighlightJs` 仅适配 highlight.js v10/v11 的 `highlight(code, { language, ignoreIllegals })` 返回值，未注册的语言会被 highlight.js 抛错并回退内置分词器，不会自动加载语言包；切换语言栏不会自动聚焦回编辑器。
- **全屏边界**：全屏是 CSS 固定定位覆盖层，不触发浏览器原生 Fullscreen API（不隐藏浏览器地址栏、不改变系统全屏状态）；若祖先元素带 `transform` / `filter` / `perspective` / `contain: paint`，`position: fixed` 会被该祖先包含而无法真正铺满视口；目前只提供工具栏按钮与 `Esc` 退出，没有受控全屏 prop 或实例方法；全屏覆盖层不锁定编辑器外部页面交互（除 `body` 滚动外）；只读模式下工具栏隐藏后无法通过按钮进入全屏，但若进入全屏后切入只读仍可用 `Esc` 退出。
- **Markdown 快捷输入边界**：`++下划线++` 是非标准语法扩展；Markdown 里没有下划线的其他写法（`<u>` 标签）不支持输入转换；行内标记输入规则只在文本块末尾匹配（中文输入法组合期间的中间态可能到上屏后才触发，真实 IME 行为待 Playwright 用例覆盖）；`markdownShortcuts=false` 会同时关闭 Markdown 粘贴转换与纯 URL 粘贴自动加链接，但 `linkOnPaste`（选中文字后粘贴链接）仍可用；Markdown 粘贴转换同样作用于从剪贴板粘贴的纯文本，而 `pasteClean` 只处理 HTML 剪贴板。
- **粘贴清洗边界**：清洗结果只覆盖当前 schema（标题仅至 `h3`、`h4`–`h6` 降为段落、无对齐/缩进/颜色/字体/高亮/上下标/任务列表支持）；Word `mso-list` 的列表符号不会重建为 `ul`/`ol`（保留为段落文字），`font-family: monospace` 不会转成 `code`；链接只留 `href`/`title`（丢弃 `target` 等自定义属性），图片只留 `src`/`alt`/`title`（丢弃宽高/`srcset`），`data:` 与 `blob:` 图片会被丢弃；仅 `data-pm-slice` 格式匹配的剪贴板 HTML 会跳过清洗，该标记可由外部伪造，最终的 schema 白名单仍是安全边界；`DOMParser` 依赖浏览器/jsdom 环境，纯 Node SSR 不会走到粘贴路径。
- **待补的工程化**：发布流程（changesets 或三包锁步同版本）、ESLint、React Compiler 专项回归、Playwright 行为用例（IME、选区、粘贴、拖拽）、Angular/Svelte 等第三框架暂不考虑。React 19 StrictMode 单实例挂载与 `immediatelyRender={false}` 的 SSR 字符串渲染已有回归测试。
