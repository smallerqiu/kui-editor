# @kui-editor/react

## 0.2.0

### Minor Changes

- 515ae55: 补齐富文本编辑器的排版、图片、表格与扩展能力，并建立发布链路：

  - 排版：文字颜色/背景高亮调色面板、任务列表、段落/标题缩进与四种对齐、分割线、清除格式。
  - 图片：设置栏（对齐 / 宽度百分比 / Alt / 图注 / 删除）与上传占位卡片（进度、取消、失败重试、移除）。
  - 表格：操作栏扩展到 10 项（含合并/拆分单元格、切换表头行、上方/左侧插入）并支持列宽拖拽。
  - 代码块：复制按钮；工具栏支持 `false` 隐藏与 `CustomToolbarItem` 自定义按钮；`theme` 强制亮/暗色主题。
  - 与 kui 融合为一体：`@kui-editor/vue` 以 `kui-vue`、`@kui-editor/react` 以 `react-kui` 为 peerDependency（构建 external 不打包），外壳直接使用 kui 的 Tooltip + Button（工具栏与操作栏）、ColorPickerPanel（文字颜色/背景颜色面板）、Input / TextArea（图片 Alt 与图注、链接面板、AI 提示词）、Select（代码块语言）、Slider（图片宽度）、Upload（隐藏文件选择器，拦截原始文件后交给上传适配器）；上传占位卡片改用 kui Progress + Button、@提及弹层选项改用 kui Button，由 core 通过 `EditorUploadPlaceholderRenderer` / `EditorMentionPopupRenderer` 把状态交给外壳渲染；编辑器内不再有任何原生 input/select/textarea/range/button 控件，拆包只为按需安装减体积；`applyColor` 支持 `{ focus: false }` 供取色面板实时预览不抢焦点、不关闭面板，「完成」按钮关闭（locale 新增 `colorDone`）；`.k-editor.is-dark` 同步覆盖 `--kui-color-*` 变量使内置 kui 组件随强制暗色切换。
  - 新增 AI 写作（`ai` 适配器 + 面板）、协同编辑（`collab` + `createLocalCollabNetwork`）、@提及（`mention`）能力。
  - 内容契约升级到 `schemaVersion = 3`：新导出 `isSupportedSchemaVersion`、`EDITOR_SCHEMA_NODES/MARKS/ATTRIBUTES` 与 DOM-free `sanitizeHTML`。
  - 工程化：changesets 三包锁步发版、CI/Release 工作流、`pnpm size` 体积预算与 `pnpm verify`。

### Patch Changes

- Updated dependencies [515ae55]
  - @kui-editor/core@0.2.0
