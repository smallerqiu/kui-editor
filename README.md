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

| 名称                                            | 类型                                                             | 默认值          | 说明                                                                                                  |
| ----------------------------------------------- | ---------------------------------------------------------------- | --------------- | ----------------------------------------------------------------------------------------------------- |
| `v-model` (Vue) / `value` (React)               | `string \| JSONContent`                                          | —               | 受控值，格式由 `format` 决定                                                                          |
| `defaultValue`                                  | `string \| JSONContent`                                          | —               | 非受控初始内容                                                                                        |
| `format`                                        | `"html" \| "json"`                                               | `"html"`        | 值格式；两份输出始终同时可得（见 `onChange` payload）                                                 |
| `placeholder`                                   | `string`                                                         | locale 默认文案 | 空文档占位提示                                                                                        |
| `readOnly`                                      | `boolean`                                                        | `false`         | 只读：隐藏工具栏，内容不可编辑                                                                        |
| `disabled`                                      | `boolean`                                                        | `false`         | 禁用：置灰，工具栏按钮全部禁用                                                                        |
| `maxLength`                                     | `number`                                                         | —               | 字数上限（CharacterCount 拦截输入），设置后自动显示计数                                               |
| `toolbar`                                       | `ToolbarItemName[] \| false`                                     | 全部（见下）    | 工具栏项与顺序，`false` 隐藏工具栏；未传时配置了 `upload` 才带 `image`                                |
| `showCount`                                     | `boolean`                                                        | `false`         | 显示底部字符计数                                                                                      |
| `locale`                                        | `"zh-CN" \| "en-US" \| Partial<EditorLocale>`                    | `"zh-CN"`       | 语言包，可局部覆盖                                                                                    |
| `autofocus`                                     | `boolean`                                                        | `false`         | 挂载后聚焦到末尾                                                                                      |
| `requestLink`                                   | `(editor, currentHref) => void`                                  | 内置链接面板    | 自定义链接编辑逻辑；传入后替换内置面板                                                                |
| `upload`                                        | `(file, { signal }) => Promise<string \| { src, alt?, title? }>` | —               | 图片上传适配器；配置后默认工具栏自动出现「图片」，并启用粘贴/拖拽图片上传                             |
| `accept`                                        | `string`                                                         | `"image/*"`     | 图片选择与校验规则，同 kui Upload：`image/*`、`.png`、`image/png` 逗号分隔                            |
| `maxSize`                                       | `number`                                                         | —               | 单张图片大小上限（KB），同 kui Upload                                                                 |
| `multiple`                                      | `boolean`                                                        | `true`          | 一次选择/粘贴/拖拽是否处理多张图片                                                                    |
| `onUploadError` (React) / `@upload-error` (Vue) | `(error: EditorUploadError) => void`                             | —               | 每个被拒绝或失败的文件回调一次；`error = { file, reason, error? }`                                    |
| `highlight`                                     | `(code: string, language: string) => HighlightToken[]`           | 内置分词器      | 代码块高亮器；内置覆盖常见 8 种语言，可用 `fromHighlightJs(hljs)` 适配 highlight.js；创建编辑器时读取 |
| `onChange` (React) / `@change` (Vue)            | `(value, payload) => void`                                       | —               | `payload = { html, json, text, editor }`                                                              |
| `onFocus` / `onBlur` / `onReady`                | 事件或回调                                                       | —               | 与 kui 现有事件约定一致                                                                               |
| `immediatelyRender`                             | `boolean`                                                        | 浏览器 `true`   | React 仅此一家：SSR（Next.js）传 `false`                                                              |

Vue 额外支持 `v-model` 与 `@update:modelValue`；React 的值组件遵循 `MIGRATION_CHECKLIST.md` 约定（`value` / `defaultValue` / `onChange`，受控与非受控都要覆盖测试）。

### 工具栏项 `ToolbarItemName`

`undo` `redo` `bold` `italic` `underline` `strike` `code` `codeBlock` `heading1` `heading2` `heading3` `blockquote` `bulletList` `orderedList` `link` `unlink` `image` `table` `clearFormat`

工具栏布局是纯数据（`ToolbarItemName[]`），Vue 与 React demo 可以逐字对照。相邻同组项合并为一组，组间绘制分隔线。`toolbar` 不传时走 `getDefaultToolbar()`：`image` 只在配置了 `upload` 时自动加入；`table` 始终在默认布局中，光标位于表格内时置灰（插入操作由表格操作栏接管）；显式传入 `toolbar` 且包含 `image` 但没有 `upload` 时，该按钮置灰禁用。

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
- **Phase 2（进行中）**：
  - 已完成：内置链接面板替代 `prompt()`（Vue/React 行为对齐，含地址规范化、原地编辑、移除、键盘操作、自定义 `requestLink` 覆盖）；图片上传适配（对接 kui Upload 的 `accept`/`maxSize`/`multiple` 约定，支持工具栏选择、粘贴与拖拽，含隐藏 file input 与错误回调）；表格（工具栏插入 3×3 带表头表格 + 上下文表格操作栏，行/列增删、删除表格、单行单列保护，双框架共用 `tableActions`）；代码块高亮（工具栏「代码块」+ 代码块语言栏 + 内置 8 种语言分词器 + `fromHighlightJs` 适配器，highlight.js 不进运行时依赖）。
  - 待做：全屏；Markdown 快捷输入；粘贴清洗规则。
- **Phase 3**：协同（Yjs / Hocuspocus）、@提及（复用 mentions 交互思路）、AI 续写。
- **接入主库**：先独立发版，稳定后再考虑在 kui-vue / react-kui 增加 `kui-vue/editor` 这类子路径做薄转发，并且不要把 TipTap 依赖带进主包入口。
- **初始化后不可热改**：`placeholder`、`maxLength` 在编辑器创建时写入 extensions，运行期变更需重建编辑器；`readOnly` / `disabled` / `value` 可响应式更新。
- **链接面板边界**：面板位置在打开时按视口计算一次并限制在编辑器宽度内，窗口滚动/缩放期间不会跟随按钮移动；超出编辑器可视区域时可能被裁切——需要更复杂的定位时再引入 floating-ui 一类依赖。
- **图片上传边界**：上传中/进度/取消 UI 尚未内置（适配器可拿到 `AbortSignal`，但暂无取消按钮）；插入位置取批次开始时的选区（期间文档被编辑则按当时选区位置截断后插入）；图片目前没有缩放/对齐/图注工具栏；`upload` 适配器返回的地址不做额外信任校验，服务端应对文件内容与访问权限负责。
- **表格边界**：表格为固定布局，未内置列宽拖拽、合并/拆分单元格、单元格对齐/底色、表头切换、插入点选行列数的尺寸面板；`getTableInfo` 的行列按节点直接子元素计数，合并单元格时为原始格数；在表格内再次点击工具栏「表格」被禁用（避免嵌套表格），但通过粘贴等方式产生的嵌套结构仍由 TipTap schema 决定；删除光标所在表头行会把该行单元格变为普通 `td`（TipTap 行为），需要保留表头时请先移出表头行再删除。
- **代码块边界**：内置分词器是轻量正则高亮（不解析语法树、不处理多行注释嵌套/模板字符串内插值/正则字面量/JSX 标签），复杂语言请用 `highlight` 接入 highlight.js 或 Shiki；`highlight` 在创建编辑器时读取，运行期更换需重建编辑器（与 `placeholder`/`maxLength` 相同）；高亮仅作用于选区在代码块内时的语言切换与展示，只读模式仍显示高亮但隐藏语言栏；高亮装饰在每次文档变更时重建整篇代码块，超大文档且代码块极多时后续可加按节点缓存；`fromHighlightJs` 仅适配 highlight.js v10/v11 的 `highlight(code, { language, ignoreIllegals })` 返回值，未注册的语言会被 highlight.js 抛错并回退内置分词器，不会自动加载语言包；切换语言栏不会自动聚焦回编辑器。
- **待补的工程化**：发布流程（changesets 或三包锁步同版本）、ESLint、React Compiler 专项回归、Playwright 行为用例（IME、选区、粘贴、拖拽）、Angular/Svelte 等第三框架暂不考虑。React 19 StrictMode 单实例挂载与 `immediatelyRender={false}` 的 SSR 字符串渲染已有回归测试。
