# kui-editor

富文本编辑器组件，供 [kui-vue](https://github.com/smallerqiu/kui-vue) 与 [react-kui](https://github.com/smallerqiu/react-kui) 共用。内核基于 TipTap v3 / ProseMirror，与 kui 组件库融合为一体：所有可见控件（工具栏、各种面板、代码语言、图片宽度、文件选择、上传占位卡片、@提及弹层）都由 `kui-vue` / `react-kui` 组件构成；拆成 `core` / `vue` / `react` 三包只为按需安装、减小体积。

## 目录结构

```
packages/
  core/   @kui-editor/core   共享内核：扩展预设、工具栏描述、命令与状态、locale、HTML/JSON 编解码、k-editor 样式；控件通过外壳渲染器交给 kui 组件
  vue/    @kui-editor/vue    Vue 3 外壳：v-model、Form 注入、defineExpose；直接使用 kui-vue 组件（含 Button / Progress 等）
  react/  @kui-editor/react  React 外壳：value/onChange、ref 转发、受控与非受控；直接使用 react-kui 组件（含 Button / Progress 等）
```

依赖方向：`@kui-editor/vue` → `@kui-editor/core` + peer `kui-vue`；`@kui-editor/react` → `@kui-editor/core` + peer `react-kui`；`@kui-editor/core` → `@tiptap/*`。整个编辑器与 kui 融合为一体：core 负责逻辑、状态与样式，不创建任何原生表单控件；上传占位卡片、@提及弹层等放在内容区 / `body` 上的 UI，由 core 把状态交给外壳，外壳用 kui 的 `Progress` / `Button` 渲染（`renderUploadPlaceholder` / `renderMentionPopup`）。拆成三包是为了按需安装、减小体积：只用 Vue 就只装 `@kui-editor/vue` 与 `kui-vue`，不会把 React 外壳或另一套组件库带进来。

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

编辑器外壳直接使用 kui 组件库：`@kui-editor/vue` 内置 kui-vue 的 `Button` / `Tooltip` / `ColorPickerPanel` / `Input` / `TextArea`，`@kui-editor/react` 内置 react-kui 的同名组件（均声明为 `peerDependencies`，不会打进包产物）。样式读取 `--kui-*` 设计变量并带兜底值，跟随主库主题；详见面板与按钮见下文「内置的 kui 组件」。

安装时把组件库与对应外壳一起装上即可（无需另装另一套）：

```bash
pnpm add kui-vue @kui-editor/vue      # Vue
pnpm add react-kui @kui-editor/react  # React
```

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
| `toolbar`                                       | `ToolbarEntry[] \| false`                                        | 全部（见下）    | 工具栏项与顺序：内置名称与 `CustomToolbarItem` 可混排，`false` 隐藏工具栏；未传时按配置自动带 `image` / `ai`                  |
| `showCount`                                     | `boolean`                                                        | `false`         | 显示底部字符计数                                                                                                              |
| `locale`                                        | `"zh-CN" \| "en-US" \| Partial<EditorLocale>`                    | `"zh-CN"`       | 语言包，可局部覆盖                                                                                                            |
| `autofocus`                                     | `boolean`                                                        | `false`         | 挂载后聚焦到末尾                                                                                                              |
| `theme`                                         | `"light" \| "dark"`                                               | 跟随 kui 主题   | 强制亮/暗色主题（根节点 `is-light` / `is-dark`），并作用于颜色面板、链接面板、AI 面板与 @提及弹层                       |
| `extensions`                                    | `Extensions`                                                     | —               | 追加到内置预设之后的 TipTap 扩展（自定义节点/标记/插件）；变更会重建编辑器，内联数组请 memo                                  |
| `collab`                                        | `EditorCollabOptions`                                            | —               | Yjs 协同：`{ document, field?, awareness?, user? }`；传入后关闭内置撤销栈，启用 Collaboration + CollaborationCaret        |
| `ai`                                            | `EditorAIOptions`                                                | —               | AI 写作适配器 `{ write(request), prompt? }`；传入后工具栏默认加入 `ai` 按钮并启用 AI 面板                                 |
| `mention`                                       | `EditorMentionOptions`                                           | —               | @提及：`{ items(query), char?, onSelect? }`；输入触发字符弹出候选，触发字符变化会重建编辑器                               |
| `requestLink`                                   | `(editor, currentHref) => void`                                  | 内置链接面板    | 自定义链接编辑逻辑；传入后替换内置面板                                                                                        |
| `upload`                                        | `(file, { signal, onProgress? }) => Promise<string \| { src, alt?, title? }>` | —     | 图片上传适配器；配置后默认工具栏自动出现「图片」，启用粘贴/拖拽上传与上传中占位卡片                                           |
| `accept`                                        | `string`                                                         | `"image/*"`     | 图片选择与校验规则，同 kui Upload：`image/*`、`.png`、`image/png` 逗号分隔                                                    |
| `maxSize`                                       | `number`                                                         | —               | 单张图片大小上限（KB），同 kui Upload                                                                                         |
| `multiple`                                      | `boolean`                                                        | `true`          | 一次选择/粘贴/拖拽是否处理多张图片                                                                                            |
| `onUploadError` (React) / `@upload-error` (Vue) | `(error: EditorUploadError) => void`                             | —               | 每个被拒绝或失败的文件回调一次；`error = { file, reason, error? }`                                                            |
| `highlight`                                     | `(code: string, language: string) => HighlightToken[]`           | 内置分词器      | 代码块高亮器；内置覆盖常见 8 种语言，可用 `fromHighlightJs(hljs)` 适配 highlight.js；创建编辑器时读取                         |
| `markdownShortcuts`                             | `boolean`                                                        | `true`          | 输入 Markdown 语法（`# `、`**粗体**`、`[文字](地址)`、`++下划线++` 等）时自动转换，并启用 Markdown 粘贴转换；创建编辑器时读取 |
| `pasteClean`                                    | `boolean`                                                        | `true`          | 粘贴外部 HTML 前用共享清洗器重建为 schema 支持的子集；创建编辑器时读取                                                        |
| `onChange` (React) / `@change` (Vue)            | `(value, payload) => void`                                       | —               | `payload = { html, json, text, editor, schemaVersion }`                                                                       |
| `onFocus` / `onBlur` / `onReady`                | 事件或回调                                                       | —               | 与 kui 现有事件约定一致                                                                                                       |
| `immediatelyRender`                             | `boolean`                                                        | 浏览器 `true`   | React 仅此一家：SSR（Next.js）传 `false`                                                                                      |

Vue 额外支持 `v-model` 与 `@update:modelValue`；React 的值组件遵循 `MIGRATION_CHECKLIST.md` 约定（`value` / `defaultValue` / `onChange`，受控与非受控都要覆盖测试）。

### 工具栏项 `ToolbarEntry`

内置项：`undo` `redo` `bold` `italic` `underline` `strike` `code` `textColor` `backgroundColor` `heading1` `heading2` `heading3` `blockquote` `bulletList` `orderedList` `taskList` `outdent` `indent` `alignLeft` `alignCenter` `alignRight` `alignJustify` `codeBlock` `link` `unlink` `image` `horizontalRule` `table` `ai` `clearFormat` `fullscreen`。

工具栏布局是纯数据（`ToolbarEntry[]` = 内置名称或 `CustomToolbarItem`），Vue 与 React 共用同一份解析与状态逻辑。相邻同 `group` 项合并为一组，组间绘制分隔线。`toolbar` 不传时走 `getDefaultToolbar({ imageUpload, ai })`：`image` 只在配置了 `upload` 时加入，`ai` 只在配置了 `ai` 适配器时插入 `fullscreen` 之前，`fullscreen` 始终在末尾（独立 `view` 组）；`table` 始终在默认布局中，光标位于表格内时置灰（插入由表格操作栏接管）；显式传入 `toolbar` 且包含 `image` 但没有 `upload` 时该按钮置灰禁用；`toolbar={false}` 或空数组隐藏工具栏（表格/图片/代码块上下文操作栏仍各自按条件显示）。

### 自定义工具栏项 `CustomToolbarItem`

`toolbar` 数组可混入对象，渲染为与内置按钮同样式的按钮（`data-item={name}`）：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `name` | `string` | 唯一名称，写入 `data-item` 并作为 key |
| `label` | `string` | 按钮文字与 `title` / `aria-label` |
| `icon?` | `ToolbarIconName` | 复用内置图标（未提供 `svgPath` 时） |
| `svgPath?` | `string \| string[]` | 自定义 24×24 `viewBox` 的 SVG path（`d` 值，可多段） |
| `group?` | `string` | 分组名，默认 `"custom"`；相邻同组合并 |
| `run` | `(editor, context) => void` | 点击执行；`context` 提供 `requestLink` / `requestImage` / `toggleFullscreen` / `openPalette` / `requestAI` |
| `isActive?` | `(editor, context?) => boolean` | 高亮态（`is-active` / `aria-pressed`） |
| `isDisabled?` | `(editor, context?) => boolean` | 禁用态 |

### 内置的 kui 组件

编辑器与 kui 融合为一体：所有可见控件都由 kui 组件渲染，没有任何原生 `<input>` / `<select>` / `<textarea>` / `<button>` 控件，也不保留「原生回退」或公开的插槽 / render props；拆分 core / vue / react 只为按需安装、缩小体积。

| 位置 | Vue（kui-vue） | React（react-kui） | 说明 |
| --- | --- | --- | --- |
| 工具栏按钮 / 表格操作栏 / 图片设置栏 / 代码复制 / 链接与 AI 面板按钮 | `Tooltip` + `Button` | 同左 | 每个工具栏项为 `<Tooltip title={label}><Button data-item=… type="text" size="small" icon={iconPaths} /></Tooltip>`，激活态切 `type="primary" theme="plain"`；`data-item` / `data-table-action` / `data-image-align` / `data-action` 等透传到原生 `<button>` |
| 颜色面板（文字颜色 / 背景高亮） | `ColorPickerPanel` | 同左 | `modelValue`/`value` + `presets` + `mode="hex"` + `disabledAlpha`；底部「默认颜色」与「完成」用 `Button`（`data-color-action="clear"` / `"confirm"`） |
| 图片设置栏 Alt / 图注；链接面板地址 / 文字；AI 提示词 | `Input` / `TextArea` | 同左 | `Input` 传 `clearable={false}` 透传 `data-image-alt` / `data-field="href"` 等；`TextArea` 传 `data-ai-prompt` |
| 代码块语言下拉 | `Select` | 同左 | `size="small"`、`clearable={false}`、`options={getCodeLanguageOptions(...)}`；`data-code-language` 与 `aria-label` 透传到 `.k-select` 根节点，当前语言显示在 `.k-select-label` |
| 图片宽度滑块 | `Slider` | 同左 | `size="small"`、`min={IMAGE_MIN_WIDTH_PERCENT}`、`max={IMAGE_MAX_WIDTH_PERCENT}`、`step={5}`；`data-image-width` 挂在滑块根节点（Vue 用 `.k-editor-image-range` 包裹 `Slider`，React 直接挂在 `Slider` 上） |
| 图片选择入口 | `Upload` | 同左 | 仅作为隐藏的文件选择器（`.k-editor-file-upload`）：`showUploadList={false}`、`validateAccept={false}`、`accept` / `multiple` 来自 props；`onBeforeUpload` 同步拿到原始 `File` 后转交 core `uploadImages` 并返回 `false` 跳过 Upload 自带上传流程，随后更换 key 重挂组件清理其隐藏列表与预览 URL |
| 上传占位卡片（进度 / 取消 / 重试 / 移除） | `Progress` + `Button` | 同左 | core 的 `uploadImages` 只维护任务状态与占位位置，外壳通过 `renderUploadPlaceholder`（`EditorUploadPlaceholderRenderer`）用 `Progress`（`percent` / `status`、`showInfo={false}`）与 `Button`（`data-upload-action="cancel" \| "retry" \| "remove"`）绘制卡片内容，状态更新走渲染器 `update()`，移除时 `unmount()` |
| @提及弹层选项 | `Button` | 同左 | core 的 suggestion 只维护命中列表、选中项与键盘导航，外壳通过 `renderMentionPopup`（`EditorMentionPopupRenderer`）用 `Button`（`type="text"` + `k-editor-mention-item`，`data-mention-id`、`role="option"`、`aria-selected`）绘制每一项；弹层容器与 `is-dark` / `is-light` 由 core 管理 |

- **颜色面板实时预览**：`ColorPickerPanel` 的 `onChange` / `@change` 调 `applyColor(editor, kind, color, { focus: false })` 写入颜色但不把焦点抢回编辑器；外壳用 `applyingPanelColor` 标记跳过「文档变化自动关闭面板」的事务判断，所以拖选/点预设时面板保持打开，点「完成」才关闭并聚焦编辑器；「默认颜色」清除颜色并关闭。预设色板取 `TEXT_COLOR_PALETTE` / `BACKGROUND_COLOR_PALETTE`（core 共享）。
- **Tooltip 包装**：`Tooltip` 直接包裹 `Button`，hover/focus 显示本地化 `label`；`Button` 的 `disabled`、`icon`（`resolveToolbarIconPaths` 产出的 `SVGPathItem[]`）与 `aria-label` / `aria-pressed` 同步。
- **主题**：`.k-editor.is-dark` 重写 `--kui-color-*` 等变量（`--kui-color-bg-container` / `--kui-color-text` / `--kui-color-border` 等）并设置 `color-scheme: dark`，强制暗色时内置 kui 组件与面板同步变暗；未强制时跟随宿主 kui 主题。
- **点按细节**：按钮 `mousedown` 均 `preventDefault()`，避免编辑器失焦导致选区丢失、工具栏状态闪烁；面板打开时记录锚点按钮定位。
- **校验与渲染分离**：`Upload` 关闭自身 `accept` 校验（`validateAccept={false}`），把原始 `File` 交给 `uploadImages`，因此 `accept` / `maxSize` 的拒绝仍走统一的 `onUploadError` / `@upload-error`，与粘贴、拖拽上传一致；`Upload` 自带的文件列表、进度与 XHR 流程不参与编辑器上传。上传占位与 @提及弹层虽然由 core 决定位置与状态，但 DOM 内的进度条与按钮完全由外壳的 kui 渲染器绘制。
- **样式**：`.k-editor-toolbar-item.k-btn`、`.k-editor-table-action.k-btn`、`.k-editor-link-action.k-btn` 只做尺寸/间距微调，视觉与交互全部由 kui 组件自身提供。

### 链接面板

点击工具栏的「链接」按钮会在按钮下方打开内置面板（不依赖任何浮层库，Vue/React 共用同一份定位与命令逻辑）：

- **选中文字后点击**：链接地址为空、链接文字预填选中文字；确定后为选区加上链接，也可顺手改文字。
- **光标在已有链接内**（或选区完全落在链接内）：预填原地址与原文字，确定即原位修改整条链接（空文字保留原文字），并多出「移除链接」按钮。
- **光标不在链接上**：输入地址与文字后，在光标处插入新链接；文字留空时用你输入的地址作为链接文字。
- **键盘与关闭**：`Enter` 提交、`Escape` 取消并回到编辑器；点击面板外区域、或编辑器发生任何文档/选区变化时自动关闭；再次点击工具栏「链接」按钮可切换开关。
- **地址规范化**：`example.com` → `https://example.com`，`hi@k-ui.cn` → `mailto:hi@k-ui.cn`；`/path`、`#hash`、`?query`、`//host`、`http(s)/ftp/mailto/tel/sms` 等原样保留；`javascript:`、`data:`、`vbscript:`、`file:` 被拒绝，面板保持打开、文档不变。
- 自定义 `requestLink(editor, currentHref)` 可以完全接管链接编辑（例如接入自己的弹窗组件）。

### 文字颜色与背景高亮

工具栏的 `textColor` / `backgroundColor` 按钮在下方打开调色面板（共享 `TEXT_COLOR_PALETTE` / `BACKGROUND_COLOR_PALETTE`，含「默认颜色」移除项）：

- 面板打开时读取 `getColorState(editor)` 标记当前生效色；点击色块通过 `applyColor(editor, kind, color)` 写入 `textStyle` 的 `color` / `backgroundColor`，清除时同时清理空的 `textStyle` 标记。
- 焦点回到编辑器、光标/选区变化或文档变化时面板自动关闭；点击面板外部或按 `Esc` 同样关闭。
- HTML 输出为内联 `style`（`color: rgb(...)` / `background-color: rgb(...)`），JSON 为 `textStyle` 标记；`sanitizeHTML` 会保留 `span[style]` 上的 color/background-color。

### 图片上传与图片设置

图片能力由 core 统一实现，外壳只负责隐藏 `<input type="file">` 与错误事件桥接：

```tsx
const upload = async (file: File, { onProgress }: { onProgress?: (percent: number) => void }) => {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch("/api/upload", { method: "POST", body: form });
  const data = await res.json();
  return { src: data.url, alt: file.name }; // 也可以直接返回 URL 字符串
};

<KEditor upload={upload} accept="image/*" maxSize={2048} onUploadError={console.warn} />;
```

- **入口**：点击工具栏「图片」选择文件；在编辑器内直接**粘贴截图**或**拖入图片文件**也会走同一个上传流程。只有配置了 `upload` 才会拦截这些事件，普通文字粘贴与拖拽不受影响；配置了上传后，拖入非图片文件会被吞掉而不会让浏览器跳走。
- **校验对齐 kui Upload**：`accept` 支持 `image/*` 通配、`.png` 后缀、完整 MIME，逗号分隔，默认 `"image/*"`；`maxSize` 单位是 **KB**，按 `file.size / 1024 > maxSize` 判定；`multiple: false` 时只取第一个文件。这些参数也原样传给 kui Upload 内部的文件输入框（`accept` / `multiple`）。
- **上传与占位卡片**：一批文件并行上传，全部完成后按文件顺序插入到**批次开始时**的选区；返回字符串或 `{ src, alt?, title? }`；`src` 为空视为失败。上传期间在插入位置显示 `.k-editor-upload-placeholder` 卡片：`onProgress(0-100)` 驱动进度条，可取消（`signal` abort）、失败后重试或移除；卡片是 ProseMirror widget 装饰，不进入 schema，`getHTML()`/`getJSON()` 永远不含占位。单个文件校验失败或上传抛错只触发 `onUploadError` / `@upload-error`，不影响同批其他文件；全部失败时文档不变。
- **错误原因**：`reason` 为 `accept`（类型不符）、`maxSize`（超过大小上限）或 `failed`（适配器抛错或未返回 `src`；`error` 保留原始异常）。校验错误同步上报，不会等慢上传结束。
- **节点形态**：块级图片节点（`inline: false`、`allowBase64: false`，`setContent` 解析 HTML 时会忽略 `data:` 图片地址）；未设置对齐/图注时输出裸 `<img src alt title>`，设置后包成 `<figure class="k-editor-image" data-align="...">` 并可选 `<figcaption>`；宽度写成 `style="width: 60%"`。选中图片时高亮边框，`onChange` 的 HTML/JSON 都包含这些属性。

#### 图片设置栏

选中图片（NodeSelection）且编辑器可编辑时，工具栏下方出现 `.k-editor-image-bar`：

- **布局**：左/中/右对齐按钮（`data-image-align`）、宽度滑块（10%–100%，未设置时显示 100%，可一键重置宽度）、Alt 文本输入、图注输入、删除图片按钮。
- **core 辅助**：`getSelectedImageInfo(editor)`、`updateSelectedImage(editor, patch)`、`removeSelectedImage(editor)`、`getImageWidthPercent(info)`、`IMAGE_ALIGNMENTS`、`IMAGE_MIN_WIDTH_PERCENT`、`IMAGE_MAX_WIDTH_PERCENT`。改属性或删除只派发单个 ProseMirror 事务，不影响撤销栈。

### 表格

点击工具栏「表格」在光标处插入 3×3 表格（首行为 `<th>` 表头，后续为 `<td>`），光标/选区位于表格内时工具栏下方出现**表格操作栏**（10 项，`data-table-action`）：

- **行与列**：上方插入行 `addRowBefore`、下方插入行 `addRowAfter`、左侧插入列 `addColumnBefore`、右侧插入列 `addColumnAfter`、删除行 `deleteRow`、删除列 `deleteColumn`；只有一行/一列时对应的删除按钮禁用。
- **单元格与整表**：合并单元格 `mergeCells`、拆分单元格 `splitCell`、切换表头行 `toggleHeaderRow`、删除表格 `deleteTable`；删除类操作带 `danger`（悬停变红）。合并/拆分按 `CellSelection` 或当前单元格状态启用。
- **表格形态**：`table` 节点为块级 `<table class="k-editor-table">`，支持列宽拖拽（`TableKit` 的 `resizable: true`）与 `colspan`/`rowspan`；`toolbar` 中的 `table` 项在表格内 `isActive=true` 且 `isDisabled=true`（避免嵌套，插入由操作栏接管）；只读/禁用时操作栏不渲染。
- **core 辅助**：`insertTable(editor, { rows, cols, withHeaderRow })`、`getTableInfo(editor)`（`{ rows, columns, inHeader }`）、`getActiveTableCell`、`canMergeTableCells` / `canSplitTableCell`、`getTableSelectionInfo`、`tableActions`、`DEFAULT_TABLE_ROWS = 3`、`DEFAULT_TABLE_COLUMNS = 3`。
- **HTML/JSON**：走 `@tiptap/extension-table` 的 `TableKit`，`th`/`td` 内含段落；`onChange` 的 HTML/JSON 与粘贴/解析保持同一 schema。当前未内置单元格底色/垂直对齐 UI，需要时在 `onReady` 后直接使用 TipTap 表格命令。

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
- **复制代码**：代码块内（可编辑态）显示 `.k-editor-code-bar`：语言下拉框 + `复制` 按钮（`data-code-action="copy"`）；`copyCodeBlock(editor)` 读取当前代码块纯文本，优先 `navigator.clipboard.writeText`，不可用时回退 `document.execCommand("copy")`；成功显示「已复制」1.6 秒，失败显示「复制失败」。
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

### 主题

不传 `theme` 时跟随 kui 的 `[theme-mode="dark"]` 继承；传 `theme="dark"` / `"light"` 时在编辑器根节点加 `is-dark` / `is-light` 强制配色。`.is-dark` / `.is-light` 同时重写 `--kui-color-text` / `--kui-color-bg-container` / `--kui-color-border` 等 `--kui-*` 变量并设置 `color-scheme`，因此内置的 kui 组件（Button / Input / TextArea / Tooltip / ColorPickerPanel / Select / Slider / Upload）也会跟着强制主题切换；强制主题会一并同步到挂载在 `body` 下的 @提及弹层，并覆盖链接面板、AI 面板与图片/表格/代码块操作栏的配色变量；其中 `Select` 的下拉弹层由 kui 挂到 `body`，强制 `theme` 时不改变该弹层的主题（跟随宿主 kui 主题）。

### AI 写作

传入 `ai={{ write }}` 后默认工具栏在 `fullscreen` 前加入 `ai` 按钮（也可在自定义 `toolbar` 中显式放置），点击在按钮下方打开 `.k-editor-ai-panel` 面板：

```ts
const ai = {
  prompt: "请润色下面的内容",
  async write({ prompt, selection, before, after, signal }) {
    const res = await fetch("/api/ai/write", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ prompt, selection, before, after }),
      signal,
    });
    const data = await res.json();
    return data.text; // 纯文本；换行拆成段落
  },
};

<KEditor v-model="html" :ai="ai" />;
```

- **请求内容**：`EditorAIRequest = { prompt, selection, before, after, signal }`；`selection` 为打开面板时的选区纯文本（光标折叠时为空串），`before` / `after` 为选区前后各最多 2000 字符的上下文，供模型续写或润色。`prompt` 默认取 `ai.prompt`，未配置时使用语言包默认文案，可随时在面板内改写。
- **结果应用**：`write` 返回字符串后，`applyAIResult` 把**打开面板时捕获的选区**（光标时即插入点）替换为生成的纯文本：按换行拆成段落，空行生成空段落；空白结果被忽略并提示失败，面板保持打开。请求期间面板显示加载态（不可重复提交），`Ctrl/Cmd+Enter` 提交，`Esc` 或点击外部关闭，关闭/取消会 `abort` 请求并丢弃结果。
- **错误**：`write` 抛错或返回非字符串时面板显示错误文案（优先 `Error.message`，否则使用语言包 `aiFailed`）；重新提交即清除错误。`onChange` / `onReady` 等正常事件照常触发。
- **core 辅助**：`createAIRequest(editor, prompt, signal)`（返回 `{ from, to, request }`）、`applyAIResult(editor, { from, to }, text)`、`EditorAIOptions` / `EditorAIRequest` / `EditorAIHandler`。

### 协同编辑

传入 `collab={{ document, field?, awareness?, user? }}` 后启用 `@tiptap/extension-collaboration` 与 `@tiptap/extension-collaboration-caret`，并关闭 StarterKit 内置撤销栈（由 Yjs 协同撤销管理器接管 `undo` / `redo`）：

- **接入真实后端**：`document` / `awareness` 通常来自 Hocuspocus、y-websocket 等 provider；`field` 为该 `Y.Doc` 内的 XmlFragment 名称（默认 `"default"`）；`user` 为 `{ name, color }`，作为远程光标名称与标签颜色（未提供 `awareness` 时不显示光标；`user` 缺省 `{ name: "Guest", color: "#54a9ff" }`）。
- **本地演示/同页协作**：`createLocalCollabNetwork(users)` 创建一个纯内存中继，返回 `{ peers: [{ id, user, document, awareness }], destroy() }`；把不同 peer 的 `document` / `awareness` / `user` 分别传给多个 `KEditor` 即可实时同步内容与远程光标，`destroy()` 解除监听并销毁文档与 awareness。Vue / React 外壳都直接导出该函数与 `LocalCollabNetwork` / `LocalCollabPeer` 类型。
- **生命周期**：`collab` 变化（如更换 `document` / `awareness` / `user`）会重建编辑器；请保持 `collab` 对象引用稳定（如 `useMemo`），并在组件真实卸载时再 `destroy()` 本地网络。React StrictMode 下不要在 effect 清理里直接销毁跨挂载共享的网络（推荐将演示网络放在模块级，或按挂载周期创建/销毁）。
- **撤销与初始内容**：协同模式下不要用受控 `value` 反复写入初始内容，首次空文档可用 `onReady` 调 `editor.commands.setContent(html)`（已有内容的 `Y.Doc` 直接渲染即可）。
- **core 辅助**：`createCollabExtensions(options)`（可直接放进 `extensions` 或 `createEditorExtensions({ collab })`）、`createLocalCollabNetwork(users)`、`EditorCollabOptions` / `EditorCollabUser`。

### @提及

传入 `mention={{ items, char?, onSelect? }}` 后，在编辑器内输入触发字符（默认 `@`）并继续输入查询词即可弹出候选列表：

```ts
const mention = {
  char: "@",
  items: (query: string) => users.filter((u) => u.name.toLowerCase().includes(query.toLowerCase())),
  onSelect: (item, editor) => console.log("picked", item.id),
};

<KEditor v-model="html" :mention="mention" />;
```

- **弹层交互**：`.k-editor-mention-popup`（`role="listbox"`，挂在 `document.body`）显示 `label` 与可选 `description`；`ArrowUp` / `ArrowDown` 切换高亮，`Enter` / `Tab` 选中，`Esc` 关闭并把按键交还编辑器，继续输入实时过滤；`items(query)` 可返回数组或 `Promise`。弹层不进入文档，`getHTML()` / `getJSON()` 不可见。
- **插入结果**：选中后通过 TipTap Mention 命令插入内联原子节点，输出 `<span data-type="mention" class="k-editor-mention" data-id="..." data-label="..." data-mention-suggestion-char="@">...</span>`；选中后调用 `onSelect(item, editor)`。默认开启 `deleteTriggerWithBackspace`（退格可在触发字符处删除触发串）。
- **主题与重建**：弹层会镜像编辑器的 `is-dark` / `is-light` 强制主题，未强制时跟随 `[theme-mode="dark"]`。修改 `char` 会重建编辑器；`items` / `onSelect` 变更不会重建。
- **core 辅助**：`createMentionExtension(options)`、`EditorMentionOptions` / `EditorMentionItem`（从 `@kui-editor/core` 导出，外壳直接再导出类型）。`items` 应自行处理防抖/取消，避免对慢请求产生竞态。

### 内容安全与 schema 版本

- **版本契约**：`EDITOR_SCHEMA_VERSION = 3`，`EDITOR_SCHEMA_CHANGELOG` 记录 v1（基础块/标记/表格/图片）、v2（对齐/缩进/文字颜色与背景高亮/任务列表/图片对齐宽度图注/表格合并拆分等）、v3（`mention` 节点）。只做向后兼容的增量变更；每次 `onChange` / `@change` 的 `payload.schemaVersion` 都携带当前版本，持久化 JSON 时请一并保存。
- **读取旧内容**：`isSupportedSchemaVersion(version)` 接受 `null` / `undefined`（视为 v1）及 `1`–`3` 的整数，拒绝 `0`、越界值和非整数；服务端校验时可用它判断保存的版本是否可被当前构建打开。
- **白名单常量**：`EDITOR_SCHEMA_NODES`、`EDITOR_SCHEMA_MARKS`、`EDITOR_SCHEMA_ATTRIBUTES` 供服务端渲染/清洗做 allowlist（含 `mention` 节点及 `id` / `label` / `mentionSuggestionChar` 属性）。
- **DOM-free `sanitizeHTML(html)`**：纯字符串函数，不依赖 `DOMParser` / `window`，可在 Node / SSR / Worker 中用于服务端响应、富文本预览或回显前清洗。保留编辑器产出的标签子集（含 `figure.k-editor-image`、`figcaption`、`table.k-editor-table`、`ul[data-type="taskList"]`、`li[data-type="taskItem"][data-checked]`、`[data-indent="1..8"]`、`span[data-type="mention"]` 与 `code[class^="language-"]`）；`script` / `style` / `iframe` / `svg` 等危险标签连同内容移除；未知标签解包保留文字、丢弃注释与多余闭合标签；`style` 只保留 `text-align` / `margin-left` / `width` / `color` / `background-color` 的安全值；`href` / `src` 走协议白名单；事件属性与其余 `data-*` 一律丢弃；输出标签自动配平并转义。它用于展示/存储防线，不替代粘贴时的 `cleanPastedHTML`。

### 实例方法 `KEditorHandle`

两个框架完全同名：

`focus(position?)` `blur()` `clear()` `getHTML()` `getJSON()` `getText()` `getCharacterCount()` `setContent(value, format?)` `isEmpty()` `undo()` `redo()`，以及只读属性 `editor`（TipTap 实例）。

Vue 通过 `defineExpose` 暴露，React 通过 `ref` 转发。

## 共享契约（改 core 前先看）

- **单一 schema**：`createEditorExtensions()` 是所有能力的唯一来源；新增格式在 core 加扩展 + 在 `toolbar.ts` 加描述符，两个外壳自动获得同一行为与同一 HTML/JSON 输出。Vue 写出的内容 React 必须能无损打开。
- **单一语言包**：文案在 `core/src/locale.ts`，外壳只负责按 `labelKey` 取词，不要在组件里硬编码文案。
- **单一 CSS 源**：`.k-editor` 的 Less 只在 `packages/core/src/styles/k-editor.less`，Vue / React 构建时各自把同一份编译 CSS 打进 `dist/style.css`，不复制源码。
- **命令逻辑不进外壳**：外壳只做响应式、事件、ref 与 props 映射；能在 core 里用 `Editor` 表达的逻辑（如 `applyLink`、`submitLink`、`getLinkDraft`、`getLinkPanelPosition`、`uploadImages`、`bindImageUploadEvents`、`getToolbarItemState`）必须放在 core，保证两端行为不漂移。面板开关状态、隐藏的 kui Upload 选择器与事件桥接才留在各自外壳。
- **链接语义集中在 `core/src/link.ts`**：`normalizeHref`（协议白名单/补全）、`getLinkInfo`（光标需严格在链接内部，或选区被链接完整覆盖，才算「编辑已有链接」）、`getLinkDraft`、`applyLink`、`submitLink`（返回 `applied | removed | invalid`）。改链接行为只改这里，并同时跑两个外壳的链接面板测试。
- **图片语义集中在 `core/src/image.ts`**：`matchesImageAccept` / `getImageUploadError`（对齐 kui Upload 的 accept 与 KB 上限）、`uploadImages`（校验、并行上传、按原顺序插入、汇总错误，占位卡片状态通过 `EditorUploadPlaceholderRenderer` 交给外壳的 kui `Progress` + `Button` 绘制）、`getImageFilesFromDataTransfer`、`bindImageUploadEvents`（capture 阶段拦截图片粘贴/拖拽，返回解绑函数）。外壳不要另写校验或插入逻辑。
- **表格语义集中在 `core/src/table.ts`**：`insertTable`（固定默认 3×3 带表头，数值做正整数兜底）、`getTableInfo`（从 `TextSelection` / `CellSelection` / 表格节点选择定位所在表格并统计行、列、表头状态）、`tableActions`（操作栏描述符）。外壳只渲染操作栏、按 `isDisabled` 置灰，不要自行拼命令。
- **代码块高亮集中在 `core/src/highlight.ts` 与 `core/src/code-highlight.ts`**：`highlightCode` 优先使用外部 `highlight`，token 不完整或抛错时回退内置分词器；`fromHighlightJs` 只接收调用方传入的实例，不 import highlight.js；`CodeHighlight` 扩展只添加 decoration 插件，不改 schema；`getCodeBlockInfo` / `setCodeBlockLanguage` / `getCodeLanguageOptions` 供双外壳共用。外壳只渲染 `.k-editor-code-bar` 与语言下拉框，不要自行分词或改写节点属性。
- **全屏语义集中在 `core/src/fullscreen.ts`**：`applyFullscreen` 负责根节点类名与按文档引用计数的 `body` 滚动锁，`shouldExitFullscreen` 判定 `Esc`；外壳只维护 `isFullscreen` 状态、文档 `keydown` 监听、卸载清理与工具栏 context 映射，不要自行拼 `position: fixed` 类。
- **Markdown 快捷输入集中在 `core/src/extensions.ts` 与 `core/src/markdown-shortcuts.ts`**：`createEditorExtensions({ markdownShortcuts })` 决定 Link 的 `markdownLinks` 与是否挂载 `MarkdownUnderline`；两外壳必须同时把 `markdownShortcuts` 传给 `useEditor` 的 `enableInputRules` / `enablePasteRules`，否则 StarterKit 自带规则不会被关闭。
- **粘贴语义集中在 `core/src/paste.ts` 与 `core/src/paste-clean.ts`**：`cleanPastedHTML` 是纯函数（jsdom 可测），负责标签/样式/URL/表格/代码块规则；`PasteClean` 只做 `data-pm-slice` 直通判定与接线。改规则只改 `paste.ts`，不要在任一外壳里另写清洗逻辑；也不要把它改成 ProseMirror 插件 prop（会被 TipTap 组合后的 view prop 遮蔽）。
- **颜色语义集中在 `core/src/colors.ts`**：`TEXT_COLOR_PALETTE` / `BACKGROUND_COLOR_PALETTE`、`getColorState`、`applyColor`、`removeEmptyTextStyle`；外壳只负责调色面板定位与焦点/事务关闭逻辑，不要自行拼 `textStyle` 标记。
- **与 kui 融合为一体（直接联动）**：`@kui-editor/vue` 以 `kui-vue` 为 `peerDependency`（`devDependency` 用于本地开发/测试），`@kui-editor/react` 以 `react-kui` 同理，构建时 external 不打包。整个编辑器没有「core 与组件库无关」的隔离规则：`@kui-editor/core` 负责逻辑、命令、状态与 `--kui-*` 对齐的样式，不创建任何原生表单控件；所有可见控件都由外壳用 kui 组件渲染——`Tooltip` + `Button`（工具栏/操作栏/面板按钮）、`ColorPickerPanel`（颜色面板）、`Input` / `TextArea`（表单字段）、`Select`（代码块语言）、`Slider`（图片宽度）、`Upload`（隐藏文件选择器，仅在 `onBeforeUpload` 拦截原始 `File`），以及 core 通过 `EditorUploadPlaceholderRenderer` / `EditorMentionPopupRenderer` 交给外壳绘制的上传占位（`Progress` + `Button`）与 @提及弹层选项（`Button`）。给工具栏加按钮或面板时直接复用这些 kui 组件，两侧保持同一套组件与 `data-*` 钩子，不要退回原生控件或新增公开插槽。
- **@提及语义集中在 `core/src/mention.ts`**：`createMentionExtension` 负责 Mention 节点配置与 suggestion 渲染器；弹层容器、键盘选择、异步 `items` 与主题镜像都在这里，选项 DOM 由外壳通过 `renderMentionPopup` 用 kui `Button` 绘制。外壳只把 `mention` 与 `renderMentionPopup` 透传进 `createEditorExtensions`（并在触发字符变化时重建编辑器），不要在外壳里另写 suggestion 逻辑。
- **协同语义集中在 `core/src/collab.ts`**：`createCollabExtensions` 负责 Collaboration / CollaborationCaret 配置与内置撤销栈的关闭，`createLocalCollabNetwork` 负责内存中继；外壳只透传 `collab` 并在变化时重建编辑器，不要各自拼 Yjs 扩展。
- **AI 语义集中在 `core/src/ai.ts`**：`createAIRequest` 采集选区与前后文（各截断 2000 字符），`applyAIResult` 负责替换捕获范围/按换行拆段落；外壳只负责面板定位、加载/错误状态、取消请求与 `onReady`/事件联动。
- **内容安全集中在 `core/src/schema.ts` 与 `core/src/sanitize.ts`**：schema 版本、节点/标记/属性白名单与 DOM-free 的 `sanitizeHTML` 都由 core 维护；新增节点/属性必须同步更新白名单与 changelog，并补 `sanitizeHTML` 的保留/丢弃用例，外壳不要复制清洗规则。
- **TipTap 类型增强**：`packages/core/src/extensions.ts` 显式 re-export `@tiptap/extensions`、`@tiptap/extension-image` 与 `@tiptap/extension-table` 的选项类型，这样消费端加载 `@tiptap/core` 声明时能拿到 `undo/redo`、`storage.characterCount`、`setImage` 与 `insertTable/addRowAfter/deleteTable` 等命令的类型；删掉这些 re-export 外壳会报对应命令不存在。

## 脚本

| 命令                      | 作用                                                                                     |
| ------------------------- | ---------------------------------------------------------------------------------------- |
| `pnpm build`              | 递归构建三个包（拓扑顺序：core 先，`vite build` + 生成 `dist/types`）                     |
| `pnpm typecheck`          | 各包 `tsc --noEmit`（含测试）；依赖 core 的 `dist/types`，请先 `pnpm build`              |
| `pnpm test`               | 根目录 vitest（jsdom）：core 纯逻辑 + Vue/React 组件行为                                  |
| `pnpm size`               | 校验各包产物 raw / gzip 体积预算（`scripts/check-size.mjs`）                              |
| `pnpm verify`             | `build → typecheck → test → size` 一条龙                                                 |
| `pnpm format`             | Prettier                                                                                 |
| `pnpm changeset`          | 交互式创建 changeset（三包在 `.changeset/config.json` 中 `fixed` 锁步同版本）            |
| `pnpm version-packages`   | `changeset version` 并仅更新 lockfile                                                    |
| `pnpm release`            | `pnpm build && changeset publish`（CI `release.yml` 在 main 上自动执行）                  |

CI（`.github/workflows/ci.yml`）在 push/PR 上执行 `install → build → typecheck → test → size`；`.github/workflows/release.yml` 在 main 上通过 changesets action 创建版本 PR 或发布到 npm（需要 `NPM_TOKEN` / `GITHUB_TOKEN`）。

## 已知边界与下一步

- **Phase 1（已完成）**：`KEditor` 表单输入型 MVP——16 个工具栏项、HTML/JSON 双格式、受控/非受控、只读/禁用、字数上限、中英文 locale、双框架测试。
- **Phase 2（已完成）**：
  - 内置链接面板替代 `prompt()`（Vue/React 行为对齐，含地址规范化、原地编辑、移除、键盘操作、自定义 `requestLink` 覆盖）。
  - 图片上传适配（对接 kui Upload 的 `accept`/`maxSize`/`multiple` 约定，支持工具栏选择、粘贴与拖拽，含基于 kui Upload 的隐藏选择器与错误回调）。
  - 表格（工具栏插入 3×3 带表头表格 + 上下文表格操作栏，行/列增删、删除表格、单行单列保护，双框架共用 `tableActions`）。
  - 代码块高亮（工具栏「代码块」+ 代码块语言栏 + 内置 8 种语言分词器 + `fromHighlightJs` 适配器，highlight.js 不进运行时依赖）。
  - 全屏（CSS 全屏覆盖层、工具栏「全屏/退出全屏」、`Esc` 退出、`body` 滚动锁引用计数）。
  - Markdown 快捷输入（块级/行内/链接/图片/`++下划线++`，可用 `markdownShortcuts` 整体关闭）。
  - 粘贴清洗（白名单重建、样式→标记、URL 白名单、代码语言/表格跨度保留、内部切片直通，可用 `pasteClean` 关闭）。
- **Phase 3（已完成）**：
  - 排版增强：文字颜色/背景高亮调色面板、任务列表、缩进与四种对齐、分割线、清除格式（`clearFormat`）。
  - 图片设置栏：对齐/宽度百分比/Alt/图注/删除；上传中占位卡片支持进度、取消、重试、移除。
  - 表格增强：10 项操作（含合并/拆分单元格、切换表头行、上方/左侧插入）与列宽拖拽。
  - 代码块复制按钮；工具栏支持 `false` 隐藏与 `CustomToolbarItem` 自定义按钮；`theme` 强制亮/暗色主题。
  - AI 写作（可替换 `write` 适配器，选区替换/续写、取消与错误处理）、协同编辑（Yjs Collaboration + Caret、`createLocalCollabNetwork`）、@提及（suggestion 弹层、异步候选、键盘/主题适配）。
  - 内容契约：`EDITOR_SCHEMA_VERSION = 3`、`isSupportedSchemaVersion`、DOM-free `sanitizeHTML` 与节点/标记/属性白名单。
  - 工程化：changesets 锁步发版、GitHub Actions CI/Release、`pnpm size` 预算、`pnpm verify`。
- **接入主库**：已在 kui-vue / kui-react 文档站提供 editor demo（排版、图片设置、表格、自定义工具栏、主题、AI、协同、@提及等），外壳直接内置使用 kui-vue / react-kui 的 Button / Tooltip / ColorPickerPanel / Input / TextArea；独立发版稳定后再考虑在 kui-vue / react-kui 增加 `kui-vue/editor` 这类子路径做薄转发，并且不要把 TipTap 依赖带进主包入口。
- **初始化后不可热改**：`placeholder`、`maxLength`、`highlight`、`markdownShortcuts`、`pasteClean`、`mention.char`、`collab`（更换 document/awareness/user）以及 `extensions` 数组变化都会重建编辑器，运行期变更需重建；`readOnly` / `disabled` / `value` / `theme` / `toolbar` / `locale` / `ai` 可响应式更新。`mention.items` / `onSelect`、`upload` 等回调读取最新 props，不触发重建。
- **链接面板边界**：面板位置在打开时按视口计算一次并限制在编辑器宽度内，窗口滚动/缩放期间不会跟随按钮移动；超出编辑器可视区域时可能被裁切——需要更复杂的定位时再引入 floating-ui 一类依赖。
- **图片边界**：插入位置取批次开始时的选区（期间文档被编辑则按当时选区位置截断后插入）；宽度仅支持百分比（10%–100%），不读取/不改写图片原始像素尺寸，也不支持裁剪/缩放拖拽手柄；`upload` 适配器返回的地址不做额外信任校验，服务端应对文件内容与访问权限负责；粘贴/拖拽的图片仍受 `allowBase64: false` 限制，`data:` 地址会被忽略。
- **表格边界**：列宽拖拽由 TableKit 提供，列宽写入单元格 `colwidth`；未内置单元格对齐/底色/垂直对齐 UI 与插入时选行列数的尺寸面板；`getTableInfo` 的行列按节点直接子元素计数，合并单元格时为原始格数；在表格内再次点击工具栏「表格」被禁用（避免嵌套表格），但通过粘贴等方式产生的嵌套结构仍由 TipTap schema 决定；删除光标所在表头行会把该行单元格变为普通 `td`（TipTap 行为），需要保留表头时请先移出表头行再删除。
- **代码块边界**：内置分词器是轻量正则高亮（不解析语法树、不处理多行注释嵌套/模板字符串内插值/正则字面量/JSX 标签），复杂语言请用 `highlight` 接入 highlight.js 或 Shiki；`highlight` 在创建编辑器时读取，运行期更换需重建编辑器（与 `placeholder`/`maxLength` 相同）；高亮仅作用于选区在代码块内时的语言切换与展示，只读模式仍显示高亮但隐藏语言栏与复制按钮；高亮装饰在每次文档变更时重建整篇代码块，超大文档且代码块极多时后续可加按节点缓存；`fromHighlightJs` 仅适配 highlight.js v10/v11 的 `highlight(code, { language, ignoreIllegals })` 返回值，未注册的语言会被 highlight.js 抛错并回退内置分词器，不会自动加载语言包；切换语言栏不会自动聚焦回编辑器；复制依赖 `navigator.clipboard` 或 `execCommand("copy")`，在非安全上下文或剪贴板权限被拒时会显示复制失败。
- **全屏边界**：全屏是 CSS 固定定位覆盖层，不触发浏览器原生 Fullscreen API（不隐藏浏览器地址栏、不改变系统全屏状态）；若祖先元素带 `transform` / `filter` / `perspective` / `contain: paint`，`position: fixed` 会被该祖先包含而无法真正铺满视口；目前只提供工具栏按钮与 `Esc` 退出，没有受控全屏 prop 或实例方法；全屏覆盖层不锁定编辑器外部页面交互（除 `body` 滚动外）；只读模式下工具栏隐藏后无法通过按钮进入全屏，但若进入全屏后切入只读仍可用 `Esc` 退出。
- **AI 边界**：仅支持单轮「提交 prompt → 返回纯文本」，没有流式输出、逐字插入、diff 预览/接受拒绝、多轮对话或内置模型调用；生成结果按纯文本段落整体替换打开面板时的选区，不保留选区原有行内格式；上下文 `before` / `after` 各截断 2000 字符，`prompt` 不在前端做长度限制；请求在关闭/取消/重建编辑器时 abort，若适配器忽略 `signal` 仍可能继续消耗网络；生成期间用户继续编辑导致文档变化时仍按捕获的 `from/to` 夹取后写入（可能落到变化后的相近位置）；面板不支持拖拽/自定义宽度，定位方式同链接面板。
- **协同边界**：包内不包含 WebSocket/Hocuspocus provider 与持久化，只提供扩展装配与本地内存中继；协同模式下撤销/重做由 Yjs 管理，与本地单机语义略有差异（例如远端操作的撤销分组）；`createLocalCollabNetwork` 仅适合同页 demo/测试，所有 peer 在同一 JS 内；`awareness` 的在线状态与心跳由调用方 provider 负责；协同与 `placeholder`/`characterCount` 可共存，但多端并发写入的字数上限只在本地拦截；修改 `collab` 选项会重建编辑器，需保持引用稳定。
- **@提及边界**：只支持单一触发字符（`char`），不支持多触发前缀或每个触发符不同的数据源；输入过滤不做内置防抖，`items` 连续调用时旧 promise 返回会被忽略（由 suggestion 侧按最新查询渲染），但请求本身不自动取消；弹层定位随输入更新但不会重新做视口翻转；候选不支持分组、头像/自定义插槽或富文本 label，仅 `label` + `description`；插入节点为内联原子，`mention` 节点只在渲染时保留 `id/label/mentionSuggestionChar`，`description` 不写入文档；用户实体解析与权限由业务侧负责。
- **主题边界**：`theme` 只负责编辑器根节点与自带弹层/面板的配色，不修改宿主页面其他区域，也不改变 `prefers-color-scheme`；弹层暗色镜像在每次 `render()` 时同步，若在弹层打开期间仅切换宿主主题（未强制 `theme`）需依赖 CSS `[theme-mode="dark"]` 选择器即时生效。
- **待补**：Element Plus / Ant Design 以外的 UI 生态适配不做；Playwright 行为用例（IME、选区、粘贴、拖拽、mention 弹层定位、协同光标）目前以主库文档站冒烟脚本覆盖，尚未沉淀进本仓库 CI；React Compiler 专项回归与 Angular/Svelte 等第三框架暂不考虑。React 19 StrictMode 单实例挂载与 `immediatelyRender={false}` 的 SSR 字符串渲染已有回归测试。
