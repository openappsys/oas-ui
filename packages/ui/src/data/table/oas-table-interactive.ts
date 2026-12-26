/**
 * 行内「交互宿主」排除清单（单一事实来源）。
 *
 * table 三种行级手势统一引用本常量，语义一致：落在清单内交互宿主上的点击/双击
 * 不连带行级手势——①行点击不切换选中/不派发 oas-row-click/不触发 update() 重建
 * body（否则点单元格内嵌浮层触发重建，会把刚打开的浮层销毁成默认关闭）；
 * ②可编辑表格双击不进编辑（把内嵌控件的连点误判为「双击编辑」会误入编辑态）。
 * oas-table.ts 与 oas-table-edit.ts（L3 能力包，独立按需入口）共用本模块。
 * 同口径收编 `isTruthyCell`（checkbox 列展示与编辑初值/提交归一化共用）：纯函数零依赖，
 * 居本叶子避免编辑能力包为取值判定值导入宿主核心 `oas-table.ts`（会把宿主渲染/样式/导出/
 * 行模型整棵子图拖进 `data/table/edit` L3 按需链）。
 *
 * 常量放独立叶子模块而非从 oas-table.ts 导出：编辑能力包（data/table/edit 子路径）
 * 与其宿主核心（data/table）保持「能力包 → 共享叶子 → 宿主核心」的依赖方向——编辑
 * 能力目前只以 `import type` 引用 oas-table.ts，若为常量做值导入会把整棵核心模块
 * （OASElement/虚拟滚动等）拖进能力包按需代码路径，破坏能力包的可裁剪独立入口设计；
 * 能力注册表（oas-table-capability.ts）已是同类共享叶子先例，本模块沿用。
 *
 * 清单构成：
 * - 原生控件：button / a / input / select / textarea（键盘可达、自带交互语义）
 * - 可编辑宿主：[contenteditable]（行内富文本/直编容器）
 * - ARIA **交互**角色白名单：只列真正消费指针/键盘输入的角色（按钮、表单控件、选项、
 *   菜单/树/标签页项、弹层窗口等）——不得用 `[role]` 通配：网格语义（grid-navigation）
 *   会给 table/tr/td 挂 grid/row/gridcell，`closest('[role]')` 会命中这些**结构**角色，
 *   把行/格点击一律早退（真实浏览器真鼠标实测：rowClick/cellClick 恒 0、selected 恒空）。
 *   同理不得把 grid / row / gridcell / columnheader / rowheader / cell / rowgroup / table
 *   等结构角色收入白名单。
 * - 组件库交互组件点名：自定义组件宿主自身常无 role（如 oas-button），shadow 内部点击
 *   重定向到宿主后靠点名命中；漏点会「行点击 + 控件点击」双重响应（历史缺陷）
 * - 业务逃生口：[data-oas-row-click-ignore]——行内自定义交互内容（图表、迷你挂件等）
 *   在容器上标注即可豁免行点击/行编辑，不必等库发版扩展本清单
 *
 * ⚠️ 维护纪律：库内新增交互型组件（可被放进表格单元格/行内的表单控件、行内动作触发器、
 * 选择器、编辑类组件）必须同步追加到本清单；纯展示型组件（oas-tag / oas-progress /
 * oas-avatar 等徽章、进度、头像类）不消费指针事件，禁止加——加了会误伤「点击内容
 * 区域进编辑/选行」的合法行级手势。业务侧非交互但带 role 的内容（role=img 图表等）
 * 也不进清单：点它应当照常触发行级手势。
 */
export const ROW_INTERACTIVE_EXCLUSION = [
  // 原生交互控件
  'button',
  'a',
  'input',
  'select',
  'textarea',
  // 可编辑宿主（行内富文本/直编容器；contenteditable 任意取值）
  '[contenteditable]',
  // ARIA 交互角色白名单（widget / composite / window 三类；不含任何表格结构角色）
  '[role="button"]',
  '[role="link"]',
  '[role="checkbox"]',
  '[role="radio"]',
  '[role="switch"]',
  '[role="slider"]',
  '[role="spinbutton"]',
  '[role="textbox"]',
  '[role="searchbox"]',
  '[role="combobox"]',
  '[role="listbox"]',
  '[role="option"]',
  '[role="menu"]',
  '[role="menubar"]',
  '[role="menuitem"]',
  '[role="menuitemcheckbox"]',
  '[role="menuitemradio"]',
  '[role="radiogroup"]',
  '[role="tab"]',
  '[role="tablist"]',
  '[role="tree"]',
  '[role="treeitem"]',
  '[role="dialog"]',
  '[role="alertdialog"]',
  // OAS-UI 交互组件点名（宿主无 role，须逐一点名）
  'oas-button',
  'oas-popconfirm',
  'oas-link',
  'oas-input',
  'oas-textarea',
  'oas-select',
  'oas-checkbox',
  'oas-radio',
  'oas-switch',
  'oas-slider',
  'oas-rate',
  'oas-input-number',
  'oas-pin-input',
  'oas-cascader',
  'oas-combobox',
  'oas-auto-complete',
  'oas-mentions',
  'oas-tree-select',
  'oas-date-picker',
  'oas-time-picker',
  'oas-color-picker',
  'oas-upload',
  'oas-editable',
  'oas-toggle-button',
  'oas-toggle-group',
  'oas-segmented',
  'oas-dynamic-input',
  'oas-dynamic-tags',
  'oas-pagination',
  'oas-dropdown',
  // 业务逃生口：自定义交互内容容器标注即豁免
  '[data-oas-row-click-ignore]',
].join(', ')

/**
 * 事件路径上是否经过交互宿主（composedPath 穿透 shadow retargeting）。
 * 嵌套自定义组件（oas-input/oas-select 等）内部事件的 target 会被重定向到宿主，
 * 单靠 `event.target.closest()` 无法识别；键盘/粘贴/关闭手势统一用本判定。
 */
export function isInteractiveEvent(event: Event): boolean {
  const path = typeof event.composedPath === 'function' ? event.composedPath() : []
  for (const node of path) {
    if (!(node instanceof Element)) continue
    // 无 href 的 <a> 是占位锚点（如 oas-card 的整卡包装 .card-link），按 HTML 规范不属于交互内容——
    // 否则卡片内任何组件的键盘/指针事件都会被误判为「落在交互宿主上」而早退（range 键盘扩展实发）
    if (node.tagName === 'A' && !node.hasAttribute('href')) continue
    if (node.matches(ROW_INTERACTIVE_EXCLUSION)) return true
  }
  return false
}

/** checkbox 列值归一化（布尔/数字/字符串形态统一判定勾选态） */
export function isTruthyCell(raw: unknown): boolean {
  return raw === true || raw === 1 || raw === 'true' || raw === '1' || raw === 'on'
}
