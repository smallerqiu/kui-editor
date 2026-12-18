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

| 名称                                 | 类型                                          | 默认值          | 说明                                                    |
| ------------------------------------ | --------------------------------------------- | --------------- | ------------------------------------------------------- |
| `v-model` (Vue) / `value` (React)    | `string \| JSONContent`                       | —               | 受控值，格式由 `format` 决定                            |
| `defaultValue`                       | `string \| JSONContent`                       | —               | 非受控初始内容                                          |
| `format`                             | `"html" \| "json"`                            | `"html"`        | 值格式；两份输出始终同时可得（见 `onChange` payload）   |
| `placeholder`                        | `string`                                      | locale 默认文案 | 空文档占位提示                                          |
| `readOnly`                           | `boolean`                                     | `false`         | 只读：隐藏工具栏，内容不可编辑                          |
| `disabled`                           | `boolean`                                     | `false`         | 禁用：置灰，工具栏按钮全部禁用                          |
| `maxLength`                          | `number`                                      | —               | 字数上限（CharacterCount 拦截输入），设置后自动显示计数 |
| `toolbar`                            | `ToolbarItemName[] \| false`                  | 全部            | 工具栏项与顺序，`false` 隐藏工具栏                      |
| `showCount`                          | `boolean`                                     | `false`         | 显示底部字符计数                                        |
| `locale`                             | `"zh-CN" \| "en-US" \| Partial<EditorLocale>` | `"zh-CN"`       | 语言包，可局部覆盖                                      |
| `autofocus`                          | `boolean`                                     | `false`         | 挂载后聚焦到末尾                                        |
| `requestLink`                        | `(editor, currentHref) => void`               | 内置链接面板    | 自定义链接编辑逻辑；传入后替换内置面板                  |
| `onChange` (React) / `@change` (Vue) | `(value, payload) => void`                    | —               | `payload = { html, json, text, editor }`                |
| `onFocus` / `onBlur` / `onReady`     | 事件或回调                                    | —               | 与 kui 现有事件约定一致                                 |
| `immediatelyRender`                  | `boolean`                                     | 浏览器 `true`   | React 仅此一家：SSR（Next.js）传 `false`                |

Vue 额外支持 `v-model` 与 `@update:modelValue`；React 的值组件遵循 `MIGRATION_CHECKLIST.md` 约定（`value` / `defaultValue` / `onChange`，受控与非受控都要覆盖测试）。

### 工具栏项 `ToolbarItemName`

`undo` `redo` `bold` `italic` `underline` `strike` `code` `heading1` `heading2` `heading3` `blockquote` `bulletList` `orderedList` `link` `unlink` `clearFormat`

工具栏布局是纯数据（`ToolbarItemName[]`），Vue 与 React demo 可以逐字对照。相邻同组项合并为一组，组间绘制分隔线。

### 链接面板

点击工具栏的「链接」按钮会在按钮下方打开内置面板（不依赖任何浮层库，Vue/React 共用同一份定位与命令逻辑）：

- **选中文字后点击**：链接地址为空、链接文字预填选中文字；确定后为选区加上链接，也可顺手改文字。
- **光标在已有链接内**（或选区完全落在链接内）：预填原地址与原文字，确定即原位修改整条链接（空文字保留原文字），并多出「移除链接」按钮。
- **光标不在链接上**：输入地址与文字后，在光标处插入新链接；文字留空时用你输入的地址作为链接文字。
- **键盘与关闭**：`Enter` 提交、`Escape` 取消并回到编辑器；点击面板外区域、或编辑器发生任何文档/选区变化时自动关闭；再次点击工具栏「链接」按钮可切换开关。
- **地址规范化**：`example.com` → `https://example.com`，`hi@k-ui.cn` → `mailto:hi@k-ui.cn`；`/path`、`#hash`、`?query`、`//host`、`http(s)/ftp/mailto/tel/sms` 等原样保留；`javascript:`、`data:`、`vbscript:`、`file:` 被拒绝，面板保持打开、文档不变。
- 自定义 `requestLink(editor, currentHref)` 可以完全接管链接编辑（例如接入自己的弹窗组件）。

### 实例方法 `KEditorHandle`

两个框架完全同名：

`focus(position?)` `blur()` `clear()` `getHTML()` `getJSON()` `getText()` `getCharacterCount()` `setContent(value, format?)` `isEmpty()` `undo()` `redo()`，以及只读属性 `editor`（TipTap 实例）。

Vue 通过 `defineExpose` 暴露，React 通过 `ref` 转发。

## 共享契约（改 core 前先看）

- **单一 schema**：`createEditorExtensions()` 是所有能力的唯一来源；新增格式在 core 加扩展 + 在 `toolbar.ts` 加描述符，两个外壳自动获得同一行为与同一 HTML/JSON 输出。Vue 写出的内容 React 必须能无损打开。
- **单一语言包**：文案在 `core/src/locale.ts`，外壳只负责按 `labelKey` 取词，不要在组件里硬编码文案。
- **单一 CSS 源**：`.k-editor` 的 Less 只在 `packages/core/src/styles/k-editor.less`，Vue / React 构建时各自把同一份编译 CSS 打进 `dist/style.css`，不复制源码。
- **命令逻辑不进外壳**：外壳只做响应式、事件、ref 与 props 映射；能在 core 里用 `Editor` 表达的逻辑（如 `applyLink`、`submitLink`、`getLinkDraft`、`getLinkPanelPosition`、`getToolbarItemState`）必须放在 core，保证两端行为不漂移。面板的打开/关闭状态与 DOM 事件监听才留在各自外壳。
- **链接语义集中在 `core/src/link.ts`**：`normalizeHref`（协议白名单/补全）、`getLinkInfo`（光标需严格在链接内部，或选区被链接完整覆盖，才算「编辑已有链接」）、`getLinkDraft`、`applyLink`、`submitLink`（返回 `applied | removed | invalid`）。改链接行为只改这里，并同时跑两个外壳的链接面板测试。
- **`@tiptap/extensions` 类型增强**：`packages/core/src/extensions.ts` 显式 re-export 扩展选项类型，这样消费端加载 `@tiptap/core` 声明时能拿到 `undo/redo` 命令与 `storage.characterCount` 类型；删掉这行外壳会报 `undo` 不存在。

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
  - 已完成：内置链接面板替代 `prompt()`（Vue/React 行为对齐，含地址规范化、原地编辑、移除、键盘操作、自定义 `requestLink` 覆盖）。
  - 待做：图片上传适配（对接 kui Upload 约定）；表格；代码块高亮（注意 `highlight.js` 不能进 runtime 依赖）；全屏；Markdown 快捷输入；粘贴清洗规则。
- **Phase 3**：协同（Yjs / Hocuspocus）、@提及（复用 mentions 交互思路）、AI 续写。
- **接入主库**：先独立发版，稳定后再考虑在 kui-vue / react-kui 增加 `kui-vue/editor` 这类子路径做薄转发，并且不要把 TipTap 依赖带进主包入口。
- **初始化后不可热改**：`placeholder`、`maxLength` 在编辑器创建时写入 extensions，运行期变更需重建编辑器；`readOnly` / `disabled` / `value` 可响应式更新。
- **链接面板边界**：面板位置在打开时按视口计算一次并限制在编辑器宽度内，窗口滚动/缩放期间不会跟随按钮移动；超出编辑器可视区域时可能被裁切——需要更复杂的定位时再引入 floating-ui 一类依赖。
- **待补的工程化**：发布流程（changesets 或三包锁步同版本）、ESLint、React Compiler 专项回归、Playwright 行为用例（IME、选区、粘贴、拖拽）、Angular/Svelte 等第三框架暂不考虑。React 19 StrictMode 单实例挂载与 `immediatelyRender={false}` 的 SSR 字符串渲染已有回归测试。
