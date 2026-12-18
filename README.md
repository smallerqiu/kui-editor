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
| `requestLink`                        | `(editor, currentHref) => void`               | `prompt()` 弹窗 | 自定义链接编辑逻辑（Phase 2 将内置气泡面板）            |
| `onChange` (React) / `@change` (Vue) | `(value, payload) => void`                    | —               | `payload = { html, json, text, editor }`                |
| `onFocus` / `onBlur` / `onReady`     | 事件或回调                                    | —               | 与 kui 现有事件约定一致                                 |
| `immediatelyRender`                  | `boolean`                                     | 浏览器 `true`   | React 仅此一家：SSR（Next.js）传 `false`                |

Vue 额外支持 `v-model` 与 `@update:modelValue`；React 的值组件遵循 `MIGRATION_CHECKLIST.md` 约定（`value` / `defaultValue` / `onChange`，受控与非受控都要覆盖测试）。

### 工具栏项 `ToolbarItemName`

`undo` `redo` `bold` `italic` `underline` `strike` `code` `heading1` `heading2` `heading3` `blockquote` `bulletList` `orderedList` `link` `unlink` `clearFormat`

工具栏布局是纯数据（`ToolbarItemName[]`），Vue 与 React demo 可以逐字对照。相邻同组项合并为一组，组间绘制分隔线。

### 实例方法 `KEditorHandle`

两个框架完全同名：

`focus(position?)` `blur()` `clear()` `getHTML()` `getJSON()` `getText()` `getCharacterCount()` `setContent(value, format?)` `isEmpty()` `undo()` `redo()`，以及只读属性 `editor`（TipTap 实例）。

Vue 通过 `defineExpose` 暴露，React 通过 `ref` 转发。

## 共享契约（改 core 前先看）

- **单一 schema**：`createEditorExtensions()` 是所有能力的唯一来源；新增格式在 core 加扩展 + 在 `toolbar.ts` 加描述符，两个外壳自动获得同一行为与同一 HTML/JSON 输出。Vue 写出的内容 React 必须能无损打开。
- **单一语言包**：文案在 `core/src/locale.ts`，外壳只负责按 `labelKey` 取词，不要在组件里硬编码文案。
- **单一 CSS 源**：`.k-editor` 的 Less 只在 `packages/core/src/styles/k-editor.less`，Vue / React 构建时各自把同一份编译 CSS 打进 `dist/style.css`，不复制源码。
- **命令逻辑不进外壳**：外壳只做响应式、事件、ref 与 props 映射；能在 core 里用 `Editor` 表达的逻辑（如 `applyLink`、`getToolbarItemState`）必须放在 core，保证两端行为不漂移。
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
- **Phase 2**：链接气泡面板替代 `prompt()`；图片上传适配（对接 kui Upload 约定）；表格；代码块高亮（注意 `highlight.js` 不能进 runtime 依赖）；全屏；Markdown 快捷输入；粘贴清洗规则。
- **Phase 3**：协同（Yjs / Hocuspocus）、@提及（复用 mentions 交互思路）、AI 续写。
- **接入主库**：先独立发版，稳定后再考虑在 kui-vue / react-kui 增加 `kui-vue/editor` 这类子路径做薄转发，并且不要把 TipTap 依赖带进主包入口。
- **初始化后不可热改**：`placeholder`、`maxLength` 在编辑器创建时写入 extensions，运行期变更需重建编辑器；`readOnly` / `disabled` / `value` 可响应式更新。
- **待补的工程化**：发布流程（changesets 或三包锁步同版本）、ESLint、React 19 StrictMode 与 React Compiler 的专项回归、Playwright 行为用例（IME、选区、粘贴、拖拽）、Angular/Svelte 等第三框架暂不考虑。
