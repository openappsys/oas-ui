import { test, expect, type Page } from '@playwright/test'
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { lockInPlacePortal } from './qa-regression/helpers'

interface ManifestEntry {
  tag: string
  demo: string | null
  imperative: boolean
  attrs: string[]
  events: string[]
}

declare global {
  interface Window {
    __fired: Set<string>
  }
}

// 能力清单：从我们自己的组件源码现算（自包含，不依赖外部生成物，可提交进 CI）
const SRC = join(process.cwd(), 'packages', 'ui', 'src')
const DOCS_DIR = join(process.cwd(), 'packages', 'docs', 'docs', 'components')
const TAG_OVERRIDE: Record<string, string> = { contextmenu: 'oas-context-menu' }
const DEMO_OVERRIDE: Record<string, string> = {
  contextmenu: 'context-menu',
  'avatar-group': 'avatar',
  compact: 'space',
}
// 同一目录多组件：dir -> 额外组件名（如 space 目录内的 oas-compact，demo 页共用 space.md）
const DIR_EXTRA: Record<string, string[]> = { space: ['compact'] }
// CSS-only 属性（只被 :host([x]) 规则消费、不经 getAttr/hasAttr，正则扫描不到）与
// 特殊通道属性（组件 JS 无属性名字符串读取点）显式登记补覆盖——主组件与 DIR_EXTRA 额外组件共用
const SUPPLEMENT_ATTRS: Record<string, string[]> = {
  compact: ['block'],
  // schema-form 的 disabled：observedAttributes 登记 + forwardFormAttributes 表级透传给内核
  // oas-form（禁用链路复用 form 内核），不走 4 个 helper、不调 injectDisabled，正则扫不到
  'schema-form': ['disabled'],
}
// Light DOM 增强型组件（直接 extends HTMLElement，不经 OASElement 的 getAttr/emit 封装，
// 正则扫描抓不到能力）：能力面显式登记。value/expanded/label/items 为全部公开属性，
// oas-expand-change 为全部公开事件。
const LIGHT_DOM_CAPS: Record<string, { attrs: string[]; events: string[] }> = {
  sidenav: { attrs: ['items', 'value', 'expanded', 'label', 'tree-lines'], events: ['oas-expand-change'] },
}
const IMPERATIVE = new Set(['message', 'notification', 'toast', 'snackbar', 'confirm', 'loading-bar'])

function walk(dir: string): string[] {
  const out: string[] = []
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name)
    if (e.isDirectory()) out.push(...walk(p))
    else if (/\.ts$/.test(e.name) && !/\.(test|spec)\.ts$/.test(e.name)) out.push(p)
  }
  return out
}

function extractCaps(files: string[]): { attrs: string[]; events: string[] } {
  const body = files.map((f) => readFileSync(f, 'utf8')).join('\n')
  const attrs = new Set<string>()
  for (const a of body.matchAll(/(?:getAttr|hasAttr|getBool|getNum)\(\s*['"`]([a-z0-9-]+)['"`]/g)) {
    // data-* 是组件内部数据通道（组下发/状态镜像等），HTML 规范保留，不算公开 API，不要求 demo
    if (!a[1]!.startsWith('data-')) attrs.add(a[1]!)
  }
  // injectDisabled() 消费 disabled 属性（config-provider 全局禁用继承判定点，无参调用——
  // 正则扫不到属性名字符串；与 scripts/api-docs/scan.mjs ATTR_HELPERS 同口径）：命中即登记 disabled
  if (/\binjectDisabled\(\)/.test(body)) attrs.add('disabled')
  const events = new Set<string>()
  for (const a of body.matchAll(/emit\(\s*['"`]([a-z-]+)['"`]/g)) events.add('oas-' + a[1]!)
  return { attrs: [...attrs].sort(), events: [...events].sort() }
}

function walkTs(dir: string): string[] {
  return walk(dir).filter((f) => /\.ts$/.test(f) && !/\.(test|spec)\.ts$/.test(f))
}

function buildManifest(): Record<string, ManifestEntry> {
  const idx = readFileSync(join(SRC, 'index.ts'), 'utf8')
  const manifest: Record<string, ManifestEntry> = {}
  for (const line of idx.split('\n')) {
    const m = line.match(/^import '\.\/(.+)\/index\.js'/)
    if (!m) continue
    const d = m[1]!
    const abs = join(SRC, d)
    if (!existsSync(abs)) continue
    const name = d.split('/').pop()!
    const demoName = DEMO_OVERRIDE[name] || name
    const caps = extractCaps(walkTs(abs))
    // Light DOM 组件：正则扫描（getAttr/emit 封装）不适用，用显式登记的能力面；
    // 登记补覆盖属性合并去重（主组件与额外组件共用 SUPPLEMENT_ATTRS）
    const override = LIGHT_DOM_CAPS[name]
    const mergedAttrs = [...new Set([...(override ? override.attrs : caps.attrs), ...(SUPPLEMENT_ATTRS[name] ?? [])])]
    manifest[name] = {
      tag: TAG_OVERRIDE[name] || `oas-${name}`,
      demo: existsSync(join(DOCS_DIR, `${demoName}.md`)) ? demoName : null,
      imperative: IMPERATIVE.has(name),
      attrs: mergedAttrs.sort(),
      events: override ? [...override.events] : caps.events,
    }
    // 同目录额外组件（oas-compact 等）：能力按各自类文件提取，demo 页与主组件一致
    for (const extra of DIR_EXTRA[name] ?? []) {
      const tag = TAG_OVERRIDE[extra] || `oas-${extra}`
      const extraDemo = DEMO_OVERRIDE[extra] || demoName
      const caps = extractCaps([join(abs, `oas-${extra}.ts`)])
      caps.attrs.push(...(SUPPLEMENT_ATTRS[extra] ?? []))
      manifest[extra] = {
        tag,
        demo: existsSync(join(DOCS_DIR, `${extraDemo}.md`)) ? extraDemo : null,
        imperative: IMPERATIVE.has(extra),
        ...caps,
      }
    }
  }
  return manifest
}

const manifest = buildManifest()

// 文件内 test 并行：playwright 同文件 test 默认串行共享 1 个 worker（本文件 ~320 test 曾独占 worker 跑 10min+）。
// mode: 'parallel' 让各组件 test 分发到多个 worker；每个 test 独立 page 且无共享状态，隔离安全。
test.describe.configure({ mode: 'parallel' })

// 需特殊触发、通用探针难以触达的事件：定时器/滚动/步骤流/填满/折叠下拉展开
const EXEMPT_EVENTS = new Set([
  'oas-finish',
  'oas-scroll',
  'oas-step',
  'oas-complete',
  'oas-collapse-click',
  // 组件间协议信号（checkbox 子项→组的内部转发，组对外统一派 oas-exceed-limit），非宿主 API
  'oas-limit-blocked',
  // 特殊交互才能触发（通用探针无法触达，均有 qa-regression 单独固化）：
  'oas-whole-remove', // mentions：光标紧跟提及段按 Backspace 整段删（demo 有专门块）
  'oas-exceed-limit', // combobox：多选达 max-count 后越界点击才触发（qa-regression/combobox.spec.ts 真点第 4 项固化 + demo 有反馈块）
  'oas-preview-nav', // image：预览内 prev/next 翻页（image-group 共享预览转发）
  'oas-node-rename', // tree：双击节点 label/F2 进内联编辑后 Enter 提交（demo 有专门块）
  'oas-crop', // upload：裁剪需完整对话框流程（选图→拖拽→确认），通用探针不可达（qa-regression/upload.spec.ts 已固化真实链路）
  'oas-remind', // scheduler：提醒按真实时刻到点派发（定时器语义，探针不可达，单测已固化调度与到点派发）
  'oas-seek', // transport-well：时间码滑轨需键盘聚焦后方向键触发（通用探针不可达；qa-regression/workbench.spec.ts 已固化真实键盘 seek 链路）
  'oas-create', // scheduler：时间格拖拽创建需真指针拖出手势（通用探针不可达；qa-regression/scheduler.spec.ts 已固化真实拖拽创建链路）
  'oas-reparent', // gantt：行拖拽改父子/重排需真指针拖拽行（通用探针不可达；qa-regression/gantt.spec.ts 已固化真实行拖拽链路）
  'oas-dependencies-change', // gantt：连线建依赖/删需悬停出点后真拖与选中删除（通用探针不可达；qa-regression/gantt.spec.ts 已固化真实链路）
  'oas-selection-change', // gantt：多选需真点行（通用探针不可达；qa-regression/gantt.spec.ts 已固化真实点选链路）
  'oas-task-add', // gantt：命令式/行内新建需真点按钮或拖出区间（通用探针不可达；qa-regression/gantt.spec.ts 已固化真实链路）
  'oas-reschedule', // gantt：依赖联动排程需 auto-schedule 开启后真拖前置（通用探针不可达；qa-regression/gantt.spec.ts 已固化真实链路）
  'oas-history-change', // gantt：history 为 opt-in，需点专用更新/撤销/重做按钮（通用探针不可达；qa-regression/gantt.spec.ts 已固化真实链路）
  'oas-level', // gantt：超配避让需点「执行避让」按钮调 levelConflicts()（通用探针不可达；qa-regression/gantt.spec.ts 已固化真实链路）
  'oas-submit', // prompt-input：需在 shadow textarea 内真输入并回车（通用探针不可达；qa-regression/prompt-input.spec.ts 已固化）
  'oas-stop', // prompt-input：需点 shadow 内 loading 停止钮（qa-regression/prompt-input.spec.ts 已固化）
  'oas-suggestion-select', // prompt-input：需点 shadow 内建议项（qa-regression/prompt-input.spec.ts 已固化）
  'oas-action', // message-actions：需点 shadow 内操作按钮（qa-regression/ai-actions.spec.ts 已固化）
  'oas-toggle', // tool-call：需点 shadow 内头部（qa-regression/ai-actions.spec.ts 已固化）
  'oas-window-request', // table：windowed 模式需宿主只喂可视窗口切片才触发（通用探针不可达；qa-regression/table.spec.ts 已固化真实滚动→请求→回填链路）
  'oas-rows-request', // table：row-model="server" 需宿主监听取数回填才触发（通用探针不可达；qa-regression/table-server.spec.ts 已固化真实请求链路）
  'oas-rows-error', // table：server 行模型失败反馈需宿主 reportRowsError 通知（通用探针不可达；qa-regression/table-server.spec.ts 已固化失败链路）
  'oas-range-request', // gantt/resource：宿主托管时间范围时滚到轴端才触发（通用探针不可达；qa-regression/gantt.spec.ts 与 resource.spec.ts 已固化真实链路）
  'oas-item-click', // barrage：弹幕项随时间漂移，通用探针（click 首元素）命中窗口不稳定——qa-regression/barrage.spec.ts 先暂停再点项固化真实点击链路。同名事件另见 index-bar / statusbar，二者在 COMPONENT_STEPS 中有显式点击步骤（豁免不影响其覆盖）
  // drag：三个事件都要「指针按下 → 越过 4px 阈值 → 移动 → 松手」的真实拖拽序列，
  // 通用探针（点击/悬停/滚轮）不可达；qa-regression/drag.spec.ts 已固化真实拖拽链路与阈值内点击语义
  'oas-drag-start',
  'oas-drag',
  'oas-drag-end',
])

// 容器托管的反射属性（由父组件按 active/受控集合写回，非宿主直驱 API）：豁免静态演示要求
// key = demo 页组件名，value = 豁免的属性名
const EXEMPT_ATTRS: Record<string, string[]> = {
  collapse: ['open'], // oas-collapse-item 的 open 由容器按展开集合写回（API 表已注明「由容器托管」）
  // portal：内部挂载开关（浮层默认 portal 程序的接线属性，非视觉/交互属性）——
  // 静态 demo 不演示该属性（默认 on 即生效），机制由 portal-regression 与各组件 portal
  // 专属回归在真实浏览器覆盖；豁免理由与「由容器托管」同型：属性由机制托管而非 demo 驱动
  select: ['portal'],
  dropdown: ['portal'],
  'date-picker': ['portal'],
  'time-picker': ['portal'],
  'tree-select': ['portal'],
  cascader: ['portal'],
  combobox: ['portal'],
  'auto-complete': ['portal'],
  mentions: ['portal'],
  popconfirm: ['portal'],
  contextmenu: ['portal'],
  'bottom-sheet': ['portal'],
  'page-loading': ['portal'],
  backdrop: ['portal'],
  coupon: ['portal'],
  filter: ['portal'],
  'avatar-group': ['portal'],
  chart: ['portal'],
  sidebar: ['portal'],
  'color-picker': ['portal'],
  popover: ['portal'],
  tooltip: ['portal'],
  'hover-card': ['portal'],
  command: ['portal'],
  tour: ['portal'],
  // portal：挂载机制开关（默认 portal="on" 即生效），静态 demo 不单独演示；
  // 机制由 qa-regression/breadcrumb-portal.spec.ts 三引擎覆盖，append-to 见组件文档示例
  breadcrumb: ['portal'],
  // portal：挂载机制开关（默认 portal="on" 即生效），静态 demo 不单独演示；
  // 机制由 qa-regression/menubar-portal.spec.ts 三引擎覆盖；append-to 见组件文档示例（不豁免）
  menubar: ['portal'],
  // haptics：触觉反馈 opt-in 增强属性（默认关闭），demo 不单独演示；机制由单测与
  // qa-regression/{number-keyboard,pull-refresh,swipe-cell}.spec 覆盖
  'number-keyboard': ['haptics'],
  'pull-refresh': ['haptics'],
  'swipe-cell': ['haptics'],
  // share-sheet/curtain 的 open 为受控显隐属性（宿主写入驱动，demo 演示 auto-open 交互路径）——
  // 与 collapse 的 open 由容器托管同型：受控属性由宿主管理而非 demo 驱动
  'share-sheet': ['portal', 'open'],
  curtain: ['portal', 'open'],
  // windowed 要求宿主只喂可视窗口切片并回填（服务端行窗口协议），静态 demo 无法体现——
  // 静态演示会派无人应答的取数请求；机制由 oas-table-windowed 单测与 qa-regression/table.spec
  // 覆盖（API 表已注明属宿主集成模式）。row-model="server" 不豁免：配方代码块计入
  // attrDemoedInMd（静态文本匹配），机制由 oas-table-server-rows 单测与 qa-regression/table-server.spec 覆盖
  table: ['windowed', 'window-start', 'portal'],
  // 同上：windowed + 宿主托管时间轴（range-start/range-end）为宿主集成模式，静态 demo 不可体现；
  // 机制由各自单测与 qa-regression/{gantt,resource}.spec 覆盖
  gantt: ['windowed', 'total', 'window-start', 'range-start', 'range-end'],
  resource: ['windowed', 'total', 'window-start', 'range-start', 'range-end'],
  // tree/list：windowed 为宿主窗口协议（需宿主回填切片），静态 demo 无法体现；
  // 机制由各自单测与 qa-regression/{tree,list}.spec 覆盖
  tree: ['windowed', 'total', 'window-start'],
  list: ['windowed', 'total', 'window-start'],
  // kanban：预估步长为数值调优通道（默认 68 已覆盖常规场景），静态 demo 不单独演示；
  // portal 为浮层挂载机制属性（默认 on 即生效），机制由 portal-regression 覆盖
  kanban: ['card-estimate', 'portal'],
  // drag：aria-label 缺省走 i18n drag.label（demo 无需覆写，机制由单测与 qa-regression/drag.spec 覆盖可访问名）；
  // keyboard 缺省开启，demo 只演示开启路径（关闭路径由单测 keyboard="false" 固化）
  drag: ['aria-label', 'keyboard'],
  // time-select：start-date 是宿主指定发货日 / 测试固定时点的通道，静态 demo 写死日期会让「今天 / 明天」相对文案失真；
  // 机制由单测（start-date 解析与非法回落）与 qa-regression/time-select.spec 覆盖
  'time-select': ['start-date'],
}

// manifest 的 tag 与真实注册 tag 不一致的组件（demo 页用真实 tag 渲染）
const WAIT_TAGS: Record<string, string[]> = {
  typography: ['oas-text', 'oas-title', 'oas-paragraph'],
}
// demo 页元素由交互动态创建（无静态元素可等），跳过 tag 等待
const SKIP_WAIT = new Set(['backdrop'])

const INTERACTIONS: Array<[string, string]> = [
  ['oas-button button', 'click'],
  ['oas-switch button', 'click'],
  ['oas-checkbox input', 'click'],
  ['oas-radio input', 'click'],
  ['oas-rate button', 'click'],
  ['oas-tabs [role="tab"]', 'click'],
  // segmented 底座改原生 radio（label>input），无 button 元素——点击 label 项
  ['oas-segmented [part="item"]', 'click'],
  ['oas-toggle-button button', 'click'],
  ['oas-collapse summary', 'click'],
  ['oas-collapse-item button', 'click'],
  ['oas-tag [part="close"]', 'click'],
  ['oas-input input', 'fill:x'],
  ['oas-textarea textarea', 'fill:x'],
  ['oas-input-number input', 'fill:5'],
  ['oas-pin-input input', 'fill:1'],
  ['oas-editable button', 'click'],
  ['oas-slider input', 'click'],
  ['oas-calendar td', 'click'],
  ['oas-table th', 'click'],
  ['oas-table tbody tr', 'click'],
  ['oas-table input[type="checkbox"]', 'click'],
  ['oas-select', 'click'],
  ['oas-dropdown', 'click'],
  ['oas-popconfirm button', 'click'],
  ['oas-modal button', 'click'],
  ['oas-drawer button', 'click'],
  ['oas-breadcrumb a[href="#"]', 'click'],
  ['oas-pagination button', 'click'],
  ['oas-back-top', 'click'],
  ['oas-float-button button', 'click'],
  ['oas-speed-dial button', 'click'],
  ['oas-tree [role="treeitem"]', 'click'],
  ['oas-menu [role="menuitem"]', 'click'],
  ['oas-color-picker', 'click'],
  ['oas-command input', 'fill:x'],
  // resource：泳道任务条真点 → oas-task-click（Playwright CSS 穿透 open shadow DOM 命中 .bar）
  ['oas-resource .row.lane .bar', 'click'],
  // time-select：模式钮真点 → oas-change（Playwright CSS 穿透 open shadow DOM 命中 [part="mode"]；
  // 每页取前 2 个匹配 = 首个实例的两个模式钮，点「预约配送」即派发）
  ['oas-time-select [part="mode"]', 'click'],
]

// ===== 组件级探针步骤（key = manifest 组件名）=====
// 动作约定：
//   click         真实点击第一个匹配（不可见时回落 DOM click，浮层/隐藏态 handler 仍会执行）
//   click:n<idx>  点击第 idx 个匹配
//   domclick      直接 el.click()（绕过 mouseenter 副作用 / <a href> 跳转）
//   hover         真实鼠标悬停（内部 hover 通道；受控写属性静默后事件探针走真实交互）
//   pover         派发合成 pointerover（冒泡）——svg 委托监听 pointerover 的组件（chart tooltip 等）
//   rightclick    右键（contextmenu）
//   fill:<v>      填充第一个匹配
//   fillall:<v>   填充所有匹配（如 pin-input 逐格）
//   rmattr:<attr> 移除所有匹配元素的指定属性（受控显隐复位：重复探针时强制重新走开/合动画）
//   press:<Key>   键盘按键
//   open          给所有匹配元素设置 open 属性（受控组件的打开入口）
//   grant         授予 clipboard-write 权限（复制成功路径）
//   file          对第一个匹配 setInputFiles（隐藏 file input）
//   drag          拖拽分隔条（真实指针手势）
//   dragto        HTML5 拖放：源 = 第 1 个匹配，目标 = 第 2 个匹配（Playwright dragTo 触发真实 dragstart/drop）
//   dragdown:<px> 纵向真实指针拖拽（默认 120px）：匹配元素中心按下 → 垂直下拖 → 松开
//                 （下拉刷新类手势组件的通用触发；真实鼠标事件驱动组件自身的手势接管链路）
//   wait:<ms>     等待
//   waitfor       sel 字段为 JS 条件表达式，等页面求值为真（demo 异步注入 onMounted 等）
//   file:svg      设置 SVG 图片文件（走 accept 过滤但可用于触达 max 超限/预览）
//   scrollbottom  把匹配容器 shadow 视口确定性滚到底（scrollTop=scrollHeight + 补发 scroll →
//                 oas-end-reached；真实滚轮受鼠标位置影响不可靠）
//   resizecol     DOM 列宽拖拽：在匹配 th 右缘热区派发 pointerdown/move/up 合成事件序列
//                 （真实指针会被原生 draggable 拖拽启动/视口外遮挡干扰）
const COMPONENT_STEPS: Record<string, Array<[string, string, string?]>> = {
  // barcode：oas-invalid 由「非法 value 渲染失败」派发（同一非法输入指纹去重只派一次）。
  // demo 的交互链：改 #barcode-invalid-input → 点「生成条码」宿主把值写入 #barcode-invalid-demo
  barcode: [
    ['#barcode-invalid-input input', 'fill:ABC', '改非法内容（EAN-13 字符集不符 → reason=charset）'],
    [
      '#barcode-invalid-btn',
      'domclick',
      '点「生成条码」→ demo 写 value → update 编码失败 → oas-invalid（DOM click 直达宿主监听）',
    ],
  ],
  // calendar：oas-mode-change 在 mode 属性变化时派发（受控宿主语义）。demo「模式切换」块
  // 的两个宿主按钮分别 setAttribute('mode', ...) —— 年→月各点一次保证两次迁移至少一次派发
  calendar: [
    ['#calendar-mode-year', 'domclick', '宿主置 mode=year → oas-mode-change'],
    ['#calendar-mode-month', 'domclick', '宿主置 mode=month → oas-mode-change'],
  ],
  // offline：组件只认 navigator.onLine 真值 + window online/offline 事件；demo 用
  // defineProperty 覆写 onLine + 派 window 事件模拟（探针无浏览器级断网通道，走 demo 通道）
  offline: [
    ['#of-off', 'domclick', '模拟断网（覆写 navigator.onLine=false + 派 window offline）→ oas-offline'],
    ['#of-on', 'domclick', '模拟恢复（onLine=true + 派 window online）→ oas-online'],
  ],
  'password-strength': [
    // score-change 是「变化才派发」语义：通用探针的固定填充打不出分数变化，须填真强口令
    ['#ps-demo-pwd input', 'fill:MyStr0ng!Pass', '密码输入驱动分数变化 → oas-score-change'],
  ],
  scanner: [
    ['[part="manual"] input', 'fill:6901234567892', '手动行填码值'],
    ['[part="manual"] button', 'click', '提交 → oas-scan'],
  ],
  signature: [['oas-signature [part="canvas"]', 'dragdown:100', '画布纵向下拖成笔 → oas-change']],
  chart: [['#chart-tip-format rect.bar', 'pover', 'pointerover 命中柱体 → oas-chart-tooltip']],
  titlebar: [
    ['oas-titlebar [part="win-button"]', 'click', '点窗口操作钮 → oas-window-action'],
    [
      'oas-titlebar[editable] [part="doc-title"]',
      'fill:新标题',
      '文档井改名（probe 末尾 Enter 提交）→ oas-title-change',
    ],
  ],
  statusbar: [['oas-statusbar-item[button] [part="item"]', 'click', '点可点单元格 → oas-item-click']],
  inspector: [
    ['oas-inspector-tabs [role="tab"]', 'click', '点 tab → oas-change'],
    ['oas-inspector-section[collapsible] [part="section-toggle"]', 'click', '点折叠头 → oas-toggle'],
    ['oas-inspector-row[reset] [part="row-reset"]', 'click', '点行级复位 → oas-row-reset'],
  ],
  'action-bar': [
    ['oas-action-bar-button [part="button"]', 'click', '点命令按钮 → oas-action'],
    ['oas-task-progress-well [part="well-cancel"]', 'click', '点任务井取消 → oas-cancel'],
  ],
  'floating-panel': [
    ['#fp-basic [part="titlebar"]', 'scrolldrag', '真实指针拖标题栏 → oas-move'],
    ['#fp-basic [part="handle"][data-edge="se"]', 'scrolldrag', '真实指针拖 se 手柄 → oas-resize'],
    // before-close 由关闭钮 / Esc / close() 先派（可取消）；demo 的 #fp-close 宿主按钮调 ctrl.close()。
    // 通用探针可能已真实点过这俩按钮（面板状态不定）——先 show() 收敛到「开」，再 close() 走完整关闭链
    ['#fp-open', 'domclick', 'show() 收敛到打开（幂等，对冲通用探针可能已点过 close）'],
    ['#fp-close', 'domclick', 'close() → oas-before-close + oas-open-change(false)'],
  ],
  grid: [['oas-grid[collapsed-rows] [part="collapse-tail-btn"]', 'click', '点折叠尾格展开 → oas-collapse']],
  // map：oas-region-click 由点击省份面触发（通用探针的表单类交互打不到地图 path）；
  // 先等边界数据异步注入渲染出区域面再点（fetch + topoToGeo 链路慢于 upgrade 等待）
  map: [
    [
      'document.querySelector("oas-map")?.shadowRoot?.querySelectorAll("path.region").length >= 5',
      'waitfor',
      '等首张地图渲染出区域面（fetch 边界数据异步注入）',
    ],
    ['oas-map .region', 'click', '点省份面 → oas-region-click'],
  ],
  swatch: [['oas-swatch-group:not([disabled]) oas-swatch:not([disabled])', 'click', '点色板 → 组 oas-change']],
  scheduler: [
    ['oas-scheduler .chip', 'click', '点事件芯片 → oas-event-click'],
    ['oas-scheduler .day:not(.outside)', 'click', '点当月日格 → oas-day-click'],
    ['oas-scheduler [part="views"] button[data-view="week"]', 'click', '切周视图 → oas-view-change'],
  ],
  gantt: [
    ['oas-gantt .bars .bar[data-id="dg1"]', 'click', '点任务条 → oas-task-click'],
    ['oas-gantt .bars .bar[data-id="dg1"]', 'dblclick', '双击任务条 → oas-task-dblclick'],
    [
      'oas-gantt .bars .bar[data-id="dg1"]',
      'drag',
      '真指针拖条身右移 → oas-task-change + oas-tasks-change（pointerup 收口写回）',
    ],
    ['oas-gantt .bars .bar[data-id="dg1"] .progress-handle', 'drag', '真指针拖进度手柄 → oas-progress-change'],
    ['oas-gantt .row-name[data-key] .toggle', 'click', '点行树折叠钮 → oas-expand-change'],
  ],
  kanban: [
    ['oas-kanban .card', 'dragmockto:oas-kanban .column:nth-of-type(2) .card', '拖拽首卡跨列到第二列首卡 → oas-change'],
    [
      'oas-kanban .column-drag',
      'dragmockto:oas-kanban .column:nth-of-type(2) .column-head',
      '列头手柄拖到第二列头 → oas-column-reorder（落点右半区插后，原位零操作不触发）',
    ],
    // 折叠钮仅 #kanban-collapse demo 实例渲染（collapsible）；重复探针时可能已折叠（钮消失），
    // 两步配对兜底：折叠钮缺席跳过、窄条补点展开，至少触发一次 oas-collapse-change
    ['#kanban-collapse .column-collapse', 'click', '点列头折叠钮 → oas-collapse-change'],
    ['#kanban-collapse .column-rail', 'click', '点窄条展开 → oas-collapse-change'],
  ],
  list: [
    ['oas-list[sortable] [part="data-items"] oas-list-item', 'dragmock', '拖拽数据通道行（shadow 内）→ oas-reorder'],
    ['oas-list[sortable] > oas-list-item', 'dragmock', '拖拽声明式行（light DOM）→ oas-reorder'],
  ],
  collapsible: [['oas-collapsible [part="trigger"]', 'click', '点触发器 → oas-toggle']],
  // sidenav：Light DOM 增强型，公开事件只有 oas-expand-change——点可见分组按钮开合触发
  // （通用探针的 shadow 配方打不到；组按钮在 light DOM，选择器直取）
  sidenav: [['oas-sidenav .oas-sidenav-group-btn', 'click', '点分组按钮开合 → oas-expand-change']],
  stepper: [['oas-stepper[clickable] [role="tab"]', 'click', '点步骤头 → oas-change']],
  carousel: [['oas-carousel [part="arrow-next"]', 'click', '点下一张箭头 → oas-change']],
  'color-picker': [
    ['oas-color-picker[clearable] [part="clear"]', 'domclick', '清空钮（demo 带 value）→ oas-clear'],
    ['#cp-presets [part="preset"]', 'domclick', '点自定义预设首格（该实例无初始 value）→ oas-change'],
  ],
  tag: [
    ['oas-tag[clickable]:not([disabled]) [part="tag"]', 'click', '点整签派发 oas-click'],
    ['oas-tag[checkable]:not([disabled]) [part="tag"]', 'click', '点可选中签切换 → oas-change'],
    [
      'oas-tag-group:not([disabled]) oas-tag[checkable]:not([disabled]) [part="tag"]',
      'click',
      '点组内可选中签 → 组 oas-change',
    ],
  ],
  link: [['oas-link:not([disabled]) a', 'click']],
  typography: [
    ['oas-text[copyable] [part="copy"]', 'click', '无剪贴板权限 → oas-copy-error'],
    ['clipboard', 'grant'],
    ['oas-text[copyable] [part="copy"]', 'click', '授权后 → oas-copy'],
  ],
  input: [
    ['oas-input[clearable] [part="clear"]', 'click', 'demo 带 value，清除钮可见 → oas-clear'],
    [
      'oas-input[allow-over-max] input',
      'fill:这段文本远超最大长度限制用于触发越界校验事件',
      '超限 + 后续交互致失焦 → oas-validate',
    ],
  ],
  textarea: [['oas-textarea[clearable] [part="clear"]', 'click', 'demo 带初始内容，清除钮可见 → oas-clear']],
  'input-number': [
    ['oas-input-number[clearable] [part="clear"]', 'click', 'demo 带 value，清除钮可见 → oas-clear'],
    ['oas-input-number [part="up"]', 'click', '步进提交 → oas-change'],
  ],
  select: [
    ['oas-select[allow-create] [part="trigger"]', 'click', '展开允许创建 demo'],
    ['oas-select[allow-create] [part="search-input"]', 'fill:新词', '输入不存在词 → 出现创建行'],
    ['oas-select[allow-create] [role="option"]', 'click', '点创建行 → oas-create'],
    ['oas-select[clearable] [part="clear"]', 'click', '有选中值时清空钮可见 → oas-clear'],
    ['oas-select[remote] [part="trigger"]', 'click', '展开远程下拉（搜索框常驻仅受 searchable 控制）'],
    ['oas-select[remote] [part="search-input"]', 'fill:x', 'remote 模式输入 → oas-input（过滤交给宿主）'],
    ['oas-select[max-count] [part="trigger"]', 'click', '展开多选上限 demo'],
    ['oas-select[max-count] [role="option"]', 'click', '选第 1 项'],
    ['oas-select[max-count] [role="option"]', 'click:n1', '选第 2 项（达上限）'],
    ['oas-select[max-count] [role="option"]', 'click:n2', '点置灰第 3 项 → oas-exceed-limit'],
  ],
  combobox: [
    ['oas-combobox[clearable] [part="clear"]', 'click', 'demo 带 value，清空钮可见 → oas-clear'],
    ['oas-combobox input', 'fill:苹', '输入过滤词 → oas-input（首实例匹配「苹果」保证有选项）'],
    ['oas-combobox [role="option"]', 'click', '选中 → oas-change'],
  ],
  rate: [
    ['oas-rate:not([disabled]) [part="star"]', 'click'],
    ['oas-rate:not([disabled]) [part="star"]', 'click:n1', '点不同星兜底（防 allow-clear 恰好清空）'],
  ],
  'auto-complete': [
    ['oas-auto-complete:not([disabled]) input', 'fill:苹', '匹配「苹果」保证有选项'],
    ['oas-auto-complete [role="option"]', 'click', '选中 → oas-change'],
    ['oas-auto-complete[clearable] [part="clear"]', 'click', '有值时清除钮 → oas-clear'],
  ],
  cascader: [
    ['oas-cascader:not([disabled]) [part="trigger"]', 'click', '展开面板'],
    ['oas-cascader [role="option"]', 'click', '点父级下钻'],
    ['oas-cascader [role="option"]', 'click:n1', '点第二层面板叶子 → oas-change'],
    ['oas-cascader[clearable] [part="clear"]', 'domclick', '清空钮（demo 带 value）→ oas-clear'],
    ['oas-cascader[filterable] [part="trigger"]', 'click', '展开可搜索 demo'],
    ['oas-cascader[filterable] [part="search-input"]', 'fill:杭', '搜索输入 → oas-search'],
  ],
  'tree-select': [
    ['oas-tree-select:not([disabled]) [part="trigger"]', 'click', '展开下拉'],
    ['oas-tree-select [role="treeitem"]', 'click', '点根节点提交 → oas-change'],
    ['#ts-virtual [part="trigger"]', 'click', '展开万级虚拟下拉（窗口化渲染）'],
    ['#ts-virtual [role="treeitem"]', 'click:n1', '虚拟行勾选 → oas-change'],
    ['oas-tree-select[clearable] [part="clear"]', 'click', '清空 → oas-clear'],
    ['oas-tree-select[filterable] [part="trigger"]', 'click', '展开可搜索 demo'],
    ['oas-tree-select[filterable] [part="search-input"]', 'fill:x', '搜索输入 → oas-search'],
    ['oas-tree-select[lazy] [part="trigger"]', 'click', '展开懒加载 demo'],
    ['oas-tree-select[lazy] .toggle', 'click', '展开懒加载节点 → oas-load'],
  ],
  mentions: [
    ['oas-mentions:not([disabled]) [part="textarea"]', 'fill:@', '触发 @ 建议面板'],
    ['oas-mentions [role="option"]', 'click', '选中 → oas-select + oas-change'],
    ['#mention-clear [part="clear"]', 'click', '清空 → oas-clear'],
    ['#noop', 'press:Tab', '焦点移出 → oas-blur'],
  ],
  form: [['oas-form[rules] oas-button button', 'click', '必填为空提交 → oas-validate-fail']],
  'date-picker': [
    ['oas-date-picker:not([disabled]) [part="trigger"]', 'click', '展开日历面板'],
    ['oas-date-picker [part="grid"] .day', 'click', '选日 → oas-change'],
    ['oas-date-picker[type="daterange"]:not([disabled]) [part="trigger"]', 'click', '展开范围面板'],
    ['oas-date-picker[type="daterange"] [part="grid"] .day', 'click', '范围起点落选 → oas-calendar-change'],
    [
      'oas-date-picker[clearable] [part="clear"]:not([hidden])',
      'click',
      '清空钮（校验态 demo 带 value）→ oas-clear：只点可见钮，避开 clearable 但无值（按钮 hidden）的实例',
    ],
    ['oas-date-picker[type="datetime"]:not([disabled]) [part="trigger"]', 'click', '展开 datetime 面板'],
    ['oas-date-picker[type="datetime"] [part="confirm"]', 'click', '点「确定」→ oas-confirm'],
  ],
  'time-picker': [
    ['oas-time-picker:not([disabled]) [part="trigger"]', 'click', '展开时间列'],
    ['oas-time-picker [role="option"]', 'click:n1', '点第 2 个时值（首个即当前选中值，点它不会产生 diff）'],
    ['keyboard', 'press:Enter', '面板聚焦时 Enter → confirm → oas-change'],
    ['oas-time-picker[clearable] [part="clear"]', 'click', '清空钮（校验态 demo 带 value）→ oas-clear'],
  ],
  upload: [
    ['oas-upload .file-input', 'file', '首个实例加文件 → oas-change'],
    ['oas-upload[auto-upload] .file-input', 'file', '自动上传实例 → oas-upload'],
    ['wait:700', 'wait', '等模拟上传进度事件'],
    ['oas-upload [part="item"] .remove', 'click', '删文件 → oas-remove'],
    [
      'document.getElementById("upload-full")?.files?.length >= 3',
      'waitfor',
      '等 upload-full 预置 3 张（onMounted 异步注入）',
    ],
    ['#upload-full [part="item"] .thumb', 'click', '点缩略图 → oas-preview'],
    ['#upload-full .file-input', 'file:svg', '第 4 张 SVG → 超 max=3 → oas-exceed'],
    ['#upload-action .file-input', 'file', '真实通道 /api/upload 404 → oas-error'],
    ['wait:900', 'wait', '等 XHR 失败落定 + 重试按钮渲染'],
    [
      '#upload-action .retry',
      'domclick',
      '点重试 → oas-retry（DOM click：demo 的 oas-error 监听弹 message 浮层会拦截真实点击）',
    ],
    ['#upload-request .file-input', 'file', 'custom-request 慢速通道加文件 → 自动上传'],
    ['wait:150', 'wait', '等 uploading 态渲染取消钮'],
    [
      '#upload-request .act-inline.cancel',
      'domclick',
      '上传中取消 → oas-cancel（DOM click 避开页面残留 message 浮层）',
    ],
    ['#upload-request .file-input', 'file', '再次加文件 → 自动上传'],
    ['wait:900', 'wait', '等模拟通道推进到 100% → oas-success'],
  ],
  transfer: [
    ['oas-transfer[searchable] .search-input', 'fill:杭', '面板搜索输入 → oas-search'],
    ['oas-transfer[searchable] .search-input', 'fill:', '清空搜索恢复行（防过滤空面板堵死后续探针）'],
    ['oas-transfer:not([disabled]) .option', 'click', '切换左面板首行选中态'],
    [
      'oas-transfer:not([disabled]) .option',
      'click:n1',
      '再点第 2 行（通用探针可能已翻转首行选中态，双行点击保证选中集非空）',
    ],
    ['oas-transfer .actions .to-right', 'click', '点「右移」穿梭 → oas-change'],
  ],
  'toggle-group': [
    ['oas-toggle-group [part="item"]', 'click:n1', '点非默认选中项 → oas-change'],
    ['oas-toggle-group[max-count] [part="item"]', 'click:n1', '达上限前选第 2 项'],
    ['oas-toggle-group[max-count] [part="item"]', 'click:n2', '点置灰第 3 项 → oas-exceed-limit'],
  ],
  checkbox: [
    ['oas-checkbox-group[max] oas-checkbox input', 'click:n1', '选第 2 项（达上限）'],
    ['oas-checkbox-group[max] oas-checkbox input', 'click:n2', '点置灰第 3 项 → oas-exceed-limit'],
  ],
  'checkbox-group': [],
  'pin-input': [['oas-pin-input [part="cell"]', 'fillall:1', '填满全部格 → oas-change']],
  'dynamic-input': [
    ['oas-dynamic-input [part="add"]', 'click', '末尾「添加」→ oas-add'],
    [
      `(() => { for (const host of document.querySelectorAll('oas-dynamic-input:not([disabled]):not([readonly])')) { const btn = host.shadowRoot?.querySelector('.icon-btn.remove:not([disabled])'); if (btn) { btn.click(); return true } } return false })()`,
      'waitfor',
      '任一非禁用删除钮确定性点击（行渲染在 shadow 内；点 add 后行重排会让真实点击的命中测试打偏）→ oas-remove',
    ],
  ],
  'dynamic-tags': [
    ['oas-dynamic-tags:not([disabled]) [part="input"]', 'fill:tag-x'],
    ['oas-dynamic-tags [part="input"]', 'press:Enter', '回车新增 → oas-add + oas-change'],
    ['oas-dynamic-tags [part="tag-remove"]', 'click', '删标签 → oas-remove'],
    ['oas-dynamic-tags[clearable] [part="clear"]', 'click', '清空全部 → oas-clear'],
    ['oas-dynamic-tags [part="tag"]', 'dblclick', '双击标签进原位编辑'],
    ['oas-dynamic-tags .tag-edit', 'fill:tag-renamed', '编辑输入新值（首实例 tag，非重复值）'],
    ['oas-dynamic-tags .tag-edit', 'press:Enter', '提交编辑 → oas-edit'],
  ],
  // chips-input：oas-focus/blur 由 fill 聚焦与后续点击失焦带出；oas-add/change 由 Enter 成 chip 带出
  'chips-input': [
    ['#chips-basic [part="input"]', 'fill:probe@example.com', '聚焦输入 → oas-focus'],
    ['#chips-basic [part="input"]', 'press:Enter', '成 chip → oas-add + oas-change'],
    ['#chips-basic [part="chip-remove"]', 'click', '点 chip 删除钮（输入框失焦 → oas-blur）→ oas-remove'],
    ['#chips-invalid [part="input"]', 'fill:not-an-email', '输入非法邮箱'],
    ['#chips-invalid [part="input"]', 'press:Enter', '非法邮箱成 chip → oas-invalid'],
    ['#chips-max [part="input"]', 'fill:one@b.co', 'max=3 已有 2 枚：再填 1 枚'],
    ['#chips-max [part="input"]', 'press:Enter', '第 3 枚入列（恰达上限）'],
    ['#chips-max [part="input"]', 'fill:two@b.co', '继续填第 4 枚'],
    ['#chips-max [part="input"]', 'press:Enter', '超限 → oas-exceed-limit'],
  ],
  editable: [
    ['oas-editable:not([disabled]) [part="display"]', 'click', '进入编辑'],
    ['oas-editable [part="field"]', 'fill:new-val'],
    ['oas-editable [part="ok"]', 'click', '提交 → oas-change'],
    ['oas-editable:not([disabled]) [part="display"]', 'click', '再次进入编辑'],
    ['oas-editable [part="cancel"]', 'click', '取消 → oas-cancel'],
  ],
  equation: [
    ['#eq-editable [part="equation"]', 'click', '点公式进编辑态 → oas-editing'],
    ['#eq-editable [part="field"]', 'fill:x^3', '改源码（节流实时预览）'],
    ['#eq-editable [part="field"]', 'press:Enter', 'Enter 提交 → oas-change + oas-editing(false)'],
    ['#eq-editable [part="equation"]', 'click', '再次进编辑态'],
    ['#eq-editable [part="field"]', 'press:Escape', 'Esc 取消恢复原值 → oas-cancel'],
  ],
  snackbar: [
    ['oas-snackbar', 'open', '静态实例置 open → oas-open'],
    ['wait:300', 'wait'],
    ['oas-snackbar[action-text] [part="action"]', 'domclick', 'DOM click：真实点击会被同位置堆叠的 tmp 实例拦走'],
    [
      'oas-button:has-text("连发四条") button',
      'click',
      '连发 4 条 → 堆叠溢出 → 最老实例同步 oas-close（比等 4s 定时器稳定）',
    ],
  ],
  toast: [
    ['oas-button:has-text("不自动关闭") button', 'domclick', '创建 duration=0 常驻 toast（句柄存 window.toastHandle）'],
    ['wait:200', 'wait', '等入场动画'],
    [
      'oas-button:has-text("手动关闭") button',
      'domclick',
      'close() → oas-close；离场移除 → oas-destroy（不依赖自动关闭定时器，杜绝高负载 flaky）',
    ],
    ['wait:350', 'wait', '等离场移除'],
  ],
  backdrop: [
    [
      'typeof window.openBackdrop === "function"',
      'waitfor',
      '等 demo onMounted 注入 openBackdrop（SKIP_WAIT 跳过 tag 等待，并行负载下注入可能较慢）',
    ],
    [
      `(() => {
        const id = 'bd-coverage'
        let el = document.getElementById(id)
        if (el) el.remove()
        el = document.createElement('oas-backdrop')
        el.id = id
        // 不自带 demo oas-click 监听（点遮罩只派发事件不关闭），after-show/click/close 链路全由本步骤驱动
        el.setAttribute('open', '')
        document.body.appendChild(el)
        return !!document.getElementById(id)
      })()`,
      'waitfor',
      '创建自管 backdrop 实例：demo 残留实例可能还开着、open 幂等不产生新淡入周期',
    ],
    ['wait:300', 'wait', '等淡入动画结束（20ms + 180ms）→ oas-after-show'],
    ['#bd-coverage [part="mask"]', 'click', '点遮罩本体 → oas-click（组件只派发、不自关）'],
    [
      `(() => { const el = document.getElementById('bd-coverage'); if (el) el.removeAttribute('open'); return true })()`,
      'waitfor',
      '移除 open → 播放退场 → oas-after-close + 卸载',
    ],
    ['wait:300', 'wait', '等退场动画结束'],
  ],
  slider: [
    [
      '#slider-range input[type="range"]:not([hidden])',
      'click:n1',
      '点第 2 个可见轨道（range 双滑块 demo value=[20,80]，中心点击 ≈50 → 值变化 → oas-input + oas-change；fill 不支持原生 range，首轨道 hidden 为双滑块实现）',
    ],
  ],
  knob: [
    [
      `(() => { const el = document.querySelector('oas-knob:not([readonly]):not([disabled])'); el?.scrollIntoView({ block: 'center' }); return !!el?.shadowRoot })()`,
      'waitfor',
      '滚到首个可交互旋钮（drag 动作按 boundingBox 直拖不自动滚动，先就位视口）',
    ],
    [
      'oas-knob:not([readonly]):not([disabled])',
      'drag',
      '真指针右向拖拽（auto 解析圆周跟随，相对手势）→ oas-drag-start + oas-input + oas-drag-end + oas-change',
    ],
    [
      `(() => { const el = document.querySelector('oas-knob[default-value]'); const f = el?.shadowRoot?.querySelector('[part="frame"]'); if (!f) return false; f.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); return true })()`,
      'waitfor',
      '穿透 shadow 对 frame 派发 dblclick（dblclick 动作只派发到 light DOM 元素，够不到 shadow 内监听）→ oas-reset',
    ],
  ],
  modal: [
    [
      '#modal-basic',
      'rmattr:visible',
      '复位基础对话框：通用探针可能已留开（open 幂等 → 再开不产生新开合周期，opened 永不触发）',
    ],
    [
      'oas-button:has-text("打开可最大化对话框")',
      'domclick',
      '打开可最大化对话框（modal 受控属性是 visible，open 动作不适用）',
    ],
    ['wait:420', 'wait', '等开合动画结束'],
    ['oas-modal[maximizable] [part="maximize"]', 'click', '点最大化钮 → oas-maximize'],
    ['oas-modal[maximizable] [part="close"]', 'click', '关掉（避免遮挡后续）'],
    ['wait:350', 'wait', '等可能的关闭动画播完'],
    [
      'oas-button:has-text("打开对话框") button',
      'domclick',
      'DOM click 打开基础对话框：真实点击会被 sticky 导航栏/浮层拦截（force 点不滚动到安全区）',
    ],
    ['wait:420', 'wait', '等开合动画结束 → oas-opened（fade+scale ~200ms）'],
    ['#modal-basic[visible] [part="ok"]', 'click', '点确定 → oas-ok'],
    ['wait:300', 'wait', '等关闭动画 → oas-closed'],
  ],
  drawer: [
    ['#drawer-right', 'rmattr:visible', '复位右抽屉（通用探针可能留开，open 幂等不重放动画）'],
    ['wait:350', 'wait', '等可能的关闭动画播完'],
    ['oas-button:has-text("右侧抽屉") button', 'domclick', 'DOM click 打开右侧抽屉 → oas-open'],
    ['wait:420', 'wait', '等打开动画结束 → oas-opened'],
    ['#drawer-right[visible] [part="ok"]', 'click', '点确定 → oas-before-close + oas-ok'],
    ['wait:450', 'wait', '等关闭动画 → oas-close + oas-closed'],
    ['#drawer-resize', 'rmattr:visible', '复位 resizable 抽屉（重复探针时先收掉上一轮残留）'],
    ['wait:350', 'wait', '等可能的关闭动画播完'],
    ['oas-button:has-text("打开可调宽抽屉") button', 'domclick', 'DOM click 打开 resizable 抽屉（rail 拖拽调宽演示）'],
    ['wait:450', 'wait', '等打开动画结束'],
    ['#drawer-resize [part="rail"]', 'drag', '真实指针拖拽 rail → oas-resize'],
    ['wait:300', 'wait'],
    // oas-cancel 只在取消语义关闭（取消钮 / 遮罩 / Esc）派发，ok 路径不派——demo「取消语义事件」块
    // 的 #drawer-cancel 专演此路径：打开 → 点 footer 取消钮（DOM click 直达 shadow part）
    ['#drawer-cancel', 'rmattr:visible', '复位取消演示抽屉（重复探针时先收掉残留）'],
    ['wait:350', 'wait', '等可能的关闭动画播完'],
    ['oas-button:has-text("打开并观察取消事件") button', 'domclick', '打开取消语义抽屉 → oas-open'],
    ['wait:450', 'wait', '等打开动画结束'],
    [
      '#drawer-cancel[visible] [part="cancel"]',
      'domclick',
      '点取消钮 → oas-before-close + oas-cancel + oas-close{source:cancel}',
    ],
    ['wait:400', 'wait', '等关闭动画播完（防残留浮层遮挡后续探针）'],
  ],
  message: [['oas-message [part="close"]', 'click', '点消息右上角关闭 ×（通用探针已点按钮创建消息）→ oas-close']],
  notification: [
    ['oas-button:has-text("信息") button', 'domclick', 'DOM click 点“信息”创建一条通知（默认 4.5s 自动关）'],
    ['oas-notification', 'click', '点通知体（避开 ✕ 中心区域）→ oas-click'],
    ['oas-notification [part="close"]', 'click', '点 ✕ → oas-close（detail.source=close）'],
  ],
  popconfirm: [
    ['oas-popconfirm', 'click', '点触发器打开气泡'],
    ['oas-popconfirm [part="ok"]', 'click', '确认 → oas-ok'],
    ['oas-popconfirm', 'click', '再次打开'],
    ['oas-popconfirm [part="cancel"]', 'click', '取消 → oas-cancel'],
  ],
  alert: [['oas-alert[closeable] [part="close"]', 'click', '点关闭钮 → oas-close']],
  dropdown: [
    ['#dd-split > oas-button', 'domclick', '点拆分主按钮（精确定位非 disabled 的 split demo）→ oas-action'],
    ['#dd-split [part="split-arrow"]', 'domclick', '点箭头 → 展开拆分菜单'],
    ['#dd-split [role="menuitem"]', 'domclick', '选拆分菜单项 → oas-select'],
    ['oas-dropdown:not([split]):not([disabled])', 'domclick', '普通下拉展开'],
    ['oas-dropdown:not([split]):not([disabled]) [role="menuitemradio"]', 'domclick', '选菜单项 → oas-select'],
  ],
  contextmenu: [
    ['oas-context-menu', 'rightclick', '右键打开菜单'],
    ['oas-context-menu [role="menuitemradio"]', 'click', '点菜单项 → oas-select'],
  ],
  command: [
    ['oas-command[open]', 'rmattr:open', '先收掉通用探针可能打开的面板，释放背景 inert'],
    ['#command-basic', 'open', '受控 open 打开基础面板 → oas-open-change'],
    ['#command-basic [part="search"]', 'press:ArrowDown', '方向键移动 → oas-active'],
    ['#command-basic [part="option"]', 'click', '选命令 → oas-select（选中自动收起）'],
    ['oas-command[open]', 'rmattr:open', '关闭前一命令面板释放背景 inert'],
    ['#command-multi', 'open', '打开多选面板'],
    ['#command-multi [part="option"]', 'domclick', '多选勾选 → oas-change'],
    ['#command-multi [part="confirm"]', 'domclick', '批量执行 → oas-select'],
    ['oas-command[open]', 'rmattr:open', '关闭前一命令面板释放背景 inert'],
    ['#command-pages', 'open', '打开嵌套子页面板'],
    ['#command-pages [part="option"]', 'domclick', '进子页 → oas-page-change(push)'],
    ['#command-pages [part="back"]', 'domclick', '面包屑回退 → oas-page-change(pop)'],
    ['oas-command[open]', 'rmattr:open', '关闭前一命令面板释放背景 inert'],
    ['#command-filter', 'open', '打开外部过滤面板（背景不再被前一实例屏蔽）'],
    ['#command-filter [part="search"]', 'fill:o', '外部过滤输入 → oas-input'],
    ['oas-command[open]', 'rmattr:open', '关闭前一命令面板释放背景 inert'],
    ['#command-views', 'open', '打开视图面板'],
    ['#command-views [part="option"]', 'domclick', '进视图 → oas-view-change'],
    ['oas-command[open]', 'rmattr:open', '关闭前一命令面板释放背景 inert'],
    ['#command-children', 'open', '展开 children 多级 demo'],
    [
      '#command-children [part="option"]',
      'domclick',
      '点首项「项目」（带 children）→ 进入下一级 → oas-navigate { path, level }',
    ],
    ['oas-command[open]', 'rmattr:open', '收尾关闭面板，避免残留遮罩遮挡后续交互'],
  ],
  'hover-card': [
    // 受控按钮（宿主写 open 属性）按统一口径静默；事件探针改走内部 hover 通道。
    // 悬停锚点子元素（宿主自定义元素可能是零尺寸 inline，直接 hover 宿主不稳）
    ['oas-hover-card:not([disabled]) > oas-button', 'hover', '悬停锚点（合成 mouseenter → scheduleOpen）'],
    [
      'wait:450',
      'wait',
      '等默认 open-delay 300ms 计时器走完 → 内部写 open → oas-open-change（探针步间 60ms 赶不上计时器，须显式等）',
    ],
    ['oas-hover-card:not([disabled])', 'rmattr:open', '复位悬停卡（宿主写属性静默吸收收起，重复探针可重新走开合）'],
  ],
  menubar: [
    ['oas-menubar [part="top-item"]', 'domclick', 'DOM click 避开 mouseenter 展开与 click 收起的抵消'],
    ['oas-menubar [part="item"]', 'click', '点子菜单项 → oas-select'],
  ],
  'app-bar': [
    ['oas-app-bar[menu-button] [part="menu-button"]', 'domclick', '点汉堡钮 → oas-menu-toggle'],
    ['#ab-overflow [part="more"]', 'click', '点「···」展开溢出弹层'],
    ['#ab-overflow [role="menuitem"]', 'click', '点镜像项回派原按钮 → oas-click'],
  ],
  'float-button': [
    // 选择器必须用 part="btn" 精确定位 shadow 主钮：`oas-float-button button` 会同时命中
    // light DOM 的 group 子钮（slot="action"），且 Playwright 穿透匹配顺序非文档序，
    // .first() 会拿到子钮（点击不派发 oas-click）；菜单项也是 <button> 会干扰主钮定位
    ['oas-float-button:not([disabled]) [part="btn"]', 'domclick', '点主钮 → oas-click'],
    ['oas-float-button[mode="menu"] [part="btn"]', 'domclick', '展开菜单 → oas-expand-change'],
    [
      'oas-float-button[mode="menu"] [role="menuitem"]',
      'domclick',
      '点菜单项 → oas-select（并收起再派 expand-change）',
    ],
  ],
  'bottom-sheet': [
    ['#bs-open', 'click', '点按钮打开抽屉（open 受控）'],
    ['oas-bottom-sheet [part="backdrop"]', 'domclick', '点遮罩请求关闭 → oas-close{reason:backdrop}'],
  ],
  toolbar: [
    ['oas-toolbar-toggle[multiple] [part="item"]', 'click:n0', '点多选切换组（加粗）→ oas-change'],
    ['oas-toolbar-toggle:not([multiple]) [part="item"]', 'click:n1', '点单选对齐组第 2 项 → oas-change'],
    ['oas-toolbar-input input', 'fill:x', '输入 → oas-input'],
    ['oas-toolbar-input input', 'press:Enter', 'Enter 提交 → oas-change'],
  ],
  'navigation-menu': [
    ['oas-navigation-menu [part="top-item"]', 'domclick'],
    ['oas-navigation-menu [part="item"]', 'domclick', 'li DOM click 避免 <a href> 跳转'],
  ],
  'speed-dial': [
    ['oas-speed-dial:not([disabled]) [part="fab"]', 'click', '展开 → oas-open'],
    ['oas-speed-dial [part="actions"] button', 'click', '点动作 → oas-select'],
  ],
  'theme-editor': [['oas-theme-editor input[type="number"]', 'fill:13', '改数字 token → oas-change']],
  anchor: [['oas-anchor [part="link"]', 'click', '点锚点 → oas-change（组件已 preventDefault）']],
  'index-bar': [
    ['oas-index-bar [part="item"]', 'click', '点条目 → oas-item-click'],
    ['oas-index-bar [part="letter"]', 'click:n1', '点第二个字母 → oas-change（跳转联动）'],
  ],
  'notice-bar': [
    ['oas-notice-bar [part="close"]', 'click', '点关闭按钮 → oas-close（组件自隐藏）'],
    ['oas-notice-bar button.action', 'click', '点按钮形态 action → oas-action-click'],
  ],
  'pull-refresh': [
    ['oas-pull-refresh', 'dragdown:140', '顶部下拉超阈值释放 → oas-refresh（demo 宿主置 refreshing→success 复位）'],
  ],
  picker: [['oas-picker [part="column"]', 'press:ArrowDown', '方向键移动选中 → oas-change']],
  'swipe-cell': [
    ['oas-swipe-cell', 'open', '设置 open 属性 → oas-open（受控开态也派发）'],
    ['oas-swipe-cell', 'rmattr:open', '移除 open 属性 → oas-close'],
  ],
  avatar: [
    ['oas-avatar [part="trigger"]', 'domclick', '点换头像遮罩（hover/focus 才显形，DOM click 直达）→ oas-trigger'],
  ],
  attachment: [
    ['oas-attachment[removable] [part="remove"]', 'domclick', '点删除钮 → oas-remove'],
    ['oas-attachment[downloadable] [part="download"]', 'domclick', '点下载钮 → oas-download'],
    ['oas-attachment[href] [part="trigger"]', 'domclick', 'DOM click 整卡触发（真实点击会 # 导航抖动）→ oas-open'],
  ],
  bubble: [
    [
      'oas-bubble[reactions] [part="reactions"] button.reaction',
      'click',
      '点表情回应按钮 → oas-reaction（真按钮，选中态 aria-pressed）',
    ],
  ],
  comment: [
    ['#comment-composer [part="composer-input"]', 'fill:探针评论', '聚焦内置输入行'],
    ['#comment-composer [part="composer-input"]', 'press:Enter', 'Enter 提交 → oas-submit'],
    [
      '#comment-resolve-open [part="resolve"]',
      'domclick',
      'DOM click：oas-submit 后 message 浮层可能拦截真实点击 → oas-resolve',
    ],
  ],
  citation: [
    // 受控写 open 静默吸收；事件探针走内部 hover/click 通道（hover 打开延迟 150ms 须显式等）
    [
      'oas-citation:not([disabled]):not([data-empty]) [part="trigger"]',
      'hover',
      '悬停触发器 → 延迟打开 → oas-open-change',
    ],
    ['wait:260', 'wait', '等 150ms 悬停打开延迟走完'],
    [
      'oas-citation:not([disabled]):not([data-empty]) [part="trigger"]',
      'click',
      '点触发器 → oas-click（并切换开合 → oas-open-change）',
    ],
    ['wait:80', 'wait'],
  ],
  'message-scroller': [
    [
      'oas-message-scroller',
      'scrollbottom',
      '视口确定性滚到底（shadow .viewport scrollTop=scrollHeight）→ oas-scroll-state',
    ],
  ],
  'bottom-navigation': [['oas-bottom-navigation [part="tab"]', 'click:n1', '点非激活 tab → oas-change']],
  sidebar: [
    ['oas-sidebar [part="toggle"]', 'domclick', '折叠开关 → oas-collapse'],
    ['oas-sidebar [part="item"]', 'domclick', '菜单项 → oas-select'],
    ['oas-sidebar [part="action"]', 'domclick', '项操作按钮 → oas-action'],
    ['oas-sidebar[resizable] [part="rail"]', 'click', 'rail 真实点击聚焦（自动滚动入视口）'],
    ['oas-sidebar[resizable] [part="rail"]', 'press:ArrowRight', '方向键调宽 → oas-resize'],
    ['#sidebar-kbd-reorder [part="item"]', 'focus', '聚焦条目（press 不聚焦、domclick 不聚焦——focus 动作确定性聚焦）'],
    ['#noop', 'press:Alt+ArrowDown', 'Alt+↓ 重排 → oas-reorder'],
  ],
  image: [['oas-image[preview] [part="wrapper"]', 'click', '点图 → oas-preview']],
  code: [
    ['oas-code [part="copy"]', 'click', '无剪贴板权限 → oas-copy-error'],
    ['clipboard', 'grant'],
    ['oas-code [part="copy"]', 'click', '授权后 → oas-copy'],
  ],
  'json-viewer': [
    ['oas-json-viewer [part="search"]', 'fill:a', '搜索输入 → oas-search-change'],
    [
      'oas-json-viewer [part="expand-all"]',
      'domclick',
      '工具栏全部展开（DOM click 直达 handler；真实点击会被页内浮层/滚动打偏）→ expandAll → oas-expanded-change（applyBulk 无条件派发，重复探针幂等）',
    ],
    ['oas-json-viewer [part="copy-path"]', 'domclick', '无权限复制 → oas-copy / oas-copy-error'],
    ['clipboard', 'grant'],
    ['oas-json-viewer [part="copy-value"]', 'domclick', '授权后复制 → oas-copied'],
  ],
  'diff-viewer': [
    ['oas-diff-viewer [part="fold-toggle"]', 'click', '点折叠块 → oas-hunk-toggle'],
    ['#dv-update', 'click', '更新内容 → oas-diff-change'],
  ],
  collapse: [['oas-collapse-item [part="head"]', 'click', '点头部切换 → oas-change']],
  qrcode: [['#qrcode-status [part="refresh"]', 'click', '过期态点刷新按钮 → oas-refresh']],
  watermark: [['#wm-tamper-simulate', 'click', '模拟篡改删层 → oas-remove']],
  steps: [['oas-steps[clickable] [part="item"]', 'click', '点步骤项（整项可点）→ oas-change']],
  tabs: [
    ['oas-tabs [role="tab"]', 'rightclick', '右键标签 → oas-tab-contextmenu'],
    [
      'oas-tabs[closable] .tab-close',
      'domclick',
      'DOM click 关闭 ×：真实点击触发 demo 弹 message 后，vitepress 搜索浮层会间歇性打开，backdrop 拦截后续 force-click',
    ],
    [
      'oas-tabs[addable] [part="add-button"]',
      'domclick',
      'DOM click + 按钮：+ 在视口外远处，搜索浮层 backdrop 可能拦截真实点击 → oas-add',
    ],
    ['#tabs-before [role="tab"][data-value="b"]', 'domclick', '点击触发 oas-before-change（+ oas-change）'],
    ['#tabs-sortable', 'wait:300', '等 sortable demo 升级渲染'],
    ['#tabs-sortable [role="tab"][data-value]', 'dragmock', '拖拽第 1 个标签到第 2 个 → oas-reorder'],
    ['#tabs-rename [role="tab"][data-value="a"]', 'dblclick', '双击 editable 标签进入重命名输入态'],
    ['#tabs-rename', 'wait:200', '等重命名输入框渲染'],
    ['#tabs-rename', 'renamecommit:重命名X', '输入框赋值 + Enter 确认 → oas-rename'],
  ],
  tree: [
    ['oas-tree[checkable] [role="treeitem"] input[type="checkbox"]', 'click', '勾选节点（非全选行）→ oas-check'],
    ['oas-tree[check-all] .check-all-check', 'click', '点全选行 → oas-check-all'],
    // #tree-dnd 可见行依次为 grp-1 / item-1 / item-2 / grp-2（[part="row"] 与 [role="treeitem"] 同一节点）：
    // 固定 nth(0)→nth(1) 须锁定无祖先关系的根节点 grp-1、grp-2，避开「父节点拖向子节点」被防成环守卫拒绝
    [
      'oas-tree[draggable] [role="treeitem"]:is([data-key="grp-1"], [data-key="grp-2"])',
      'dragfull',
      '拖根节点 grp-1 到 grp-2（避开父子成环守卫）→ dragstart/dragover/dragleave/drop/dragend',
    ],

    ['oas-tree[lazy] [part="toggle"]', 'click', '展开未加载节点（dir-a）→ oas-load'],
    [
      'oas-tree[draggable] [part="row"]:is([data-key="grp-1"], [data-key="grp-2"])',
      'dragto',
      '拖根节点 grp-1 到 grp-2（避开父子成环守卫）→ oas-node-drop',
    ],
    [
      '#tree-lazy-fail [part="row"][data-key="fail"] [part="toggle"]',
      'click',
      '懒加载失败节点（fail）→ oas-load-error',
    ],
    ['oas-list [part="item"]', 'click', 'list 行点击 → oas-click'],
    ['oas-timeline-item', 'click', 'timeline 节点点击 → oas-click'],
  ],
  table: [
    ['oas-table[exportable] .export-btn', 'click', '点导出钮 → oas-export'],
    ['oas-table tbody tr', 'dblclick', '双击数据行 → oas-row-dblclick'],
    ['oas-table[row-draggable] .row-drag-handle', 'dragmock', '拖拽手柄换位 → oas-row-reorder'],
    ['oas-table .expand-toggle-cell .toggle', 'click', '点行尾展开钮 → oas-expand'],
    ['oas-table .action-btn', 'click', '操作列点编辑 → 进入编辑'],
    ['oas-table input.cell-editor', 'fill:演示', '填充单元格 → 待提交'],
    ['oas-table .action-btn.save', 'click', '点保存 → oas-edit'],
    ['oas-table .action-btn', 'click', '再次进入编辑'],
    ['oas-table input.cell-editor', 'fill:回退', '修改值'],
    ['oas-table .action-btn.danger', 'click', '点取消 → oas-edit-cancel'],
    ['#table-builtin-pager .pagination oas-pagination [part="next"]', 'click', '内置分页下一页 → oas-page-change'],
    ['#table-filter .filter-btn', 'click', '点列头过滤图标打开弹层'],
    ['#table-filter .filter-option', 'click', '点选项应用过滤 → oas-filter-change'],
    ['#table-col-setting th[data-key]', 'dragmock', '拖列头重排 → oas-column-order'],
    ['#table-col-setting th[data-key]', 'resizecol', '列宽热区拖拽 → oas-column-resize'],
    // validate demo（#table-edit-validate）：amount 列 property 通道 validate 要求正数——
    // 双击金额格进编辑 → 填负数 → Enter 提交被拦截 → oas-edit-invalid（validate 是函数通道，
    // attribute JSON 声明式表无法演示，只能走这个专用 demo 的 property 注入列）
    ['#table-edit-validate tbody tr td:nth-child(2)', 'dblclick', '双击金额单元格进编辑（validate 列）'],
    ['#table-edit-validate input.cell-editor', 'fill:-5', '填非法负数（金额必须为正数）'],
    ['#table-edit-validate input.cell-editor', 'press:Enter', 'Enter 提交被 validate 拦截 → oas-edit-invalid'],
    ['#table-context tbody tr td[data-col]', 'rightclick', '右键数据格 → oas-cell-context'],
  ],
  'page-header': [['oas-page-header[back] [part="back"]', 'domclick', '返回钮 → oas-back（真实点击会被下方元素拦截）']],
  splitter: [['oas-splitter [part="splitter"]', 'drag', '拖拽分隔条 → oas-resize']],
  questionnaire: [
    ['#q-skip oas-input[name="nickname"] input', 'fill:小明', '填必填昵称（下一步门控放行）'],
    ['#q-skip [part="next"]', 'click', '下一步 → oas-before-change + oas-step-validate + oas-change'],
    ['#q-skip [part="skip"]', 'click', '跳过可选步 → oas-skip（不校验直接前进）'],
    ['#q-skip [part="next"]', 'click', '末步完成 → 重校全部步后 oas-submit'],
    // q-when：切「不需要延保」把延保方案步按 when 隐藏，再点下一步让声明式 goto 命中直达完成
    ['#q-when oas-radio[value="no"] input', 'click', '选「不需要（直达完成）」→ when 隐藏延保方案步'],
    ['#q-when [part="next"]', 'click', '下一步 → goto 命中（跳转成功）→ oas-goto'],
    // q-score：作答变化 80ms 防抖后派发 oas-score，需显式等过防抖窗口
    ['#q-score oas-radio[value="5"] input', 'click', '选「非常满意」→ 作答变化触发评分重算'],
    ['wait:200', 'wait', '等 80ms 防抖窗口过去 → oas-score'],
  ],
  'scroll-area': [
    ['oas-scroll-area', 'scrollbottom', '视口确定性滚到底（shadow .viewport scrollTop=scrollHeight）→ oas-end-reached'],
  ],
  // barrage：弹幕随时间漂移，先补发一条再暂停舞台，点赞控件位置才稳定（真点 → oas-like）
  barrage: [
    ['#bg-like-send', 'domclick', '点「发一条正常弹幕」补一条带点赞控件的条目'],
    [
      `(() => { const el = document.getElementById('bg-like'); if (!el) return false; el.setAttribute('paused', ''); return true })()`,
      'waitfor',
      '暂停舞台（弹幕静止后点赞控件可稳定命中）',
    ],
    ['#bg-like [part="like"]', 'click', '点弹幕心形点赞控件 → oas-like'],
  ],
  tour: [
    ['oas-tour .beacon', 'click', '点信标 → 打开气泡'],
    ['oas-tour [part="hint-dismiss"]', 'click', '知道了 → 关闭气泡'],
    ['oas-tour [part="bullet"]', 'click', '圆点跳步 → oas-step'],
    ['oas-tour [part="next"]', 'click', '下一步 → oas-step'],
    ['oas-tour [part="close"]', 'click', '关闭按钮 → oas-close'],
    ['oas-tour [part="skip"]', 'click', '跳过 → oas-skip + oas-cancel + oas-destroy'],
    ['oas-tour [part="mask-top"]', 'click', '遮罩点击 → oas-cancel'],
    ['oas-button:has-text("已记忆则不显示") button', 'click', '预置记忆并打开 → oas-dismiss'],
  ],
  // commerce 族：JSON 属性供数 + 弹层/按钮组等 shadow 内控件，通用探针够不到
  coupon: [
    ['oas-coupon[list] [part="trigger"]', 'domclick', 'DOM click 触发按钮展开弹层 → oas-open-change'],
    ['oas-coupon[list] input[type="radio"]', 'domclick', 'DOM click 首个可用券 radio → oas-select（选中即关闭）'],
    ['oas-coupon[list] [part="trigger"]', 'domclick', '再次展开弹层（分组 / 出口探针）'],
    ['oas-coupon[list] [part="clear-entry"]', 'domclick', '点「不使用优惠券」出口 → oas-clear + 空选 oas-select'],
    // 多选叠加规则：cp-combo（max-select=2；列表 s1/s2 同属 store 互斥组，p1 独立组，f1 无组）
    // 路径：选 s1 → 选 s2（同组换选，s1 被淘汰）→ 选 p1（满 2 张）→ 点 f1（净 3 张）→ oas-select-invalid
    ['#cp-combo-open', 'domclick', '命令式打开叠加规则 demo 弹层'],
    ['#cp-combo input[type="checkbox"]', 'click:n0', '勾选 store 组 s1'],
    ['#cp-combo input[type="checkbox"]', 'click:n1', '勾选同组 s2 → 互斥换选（removed 回传 s1）'],
    ['#cp-combo input[type="checkbox"]', 'click:n2', '勾选 platform 组 p1 → 已满 max-select=2'],
    ['#cp-combo input[type="checkbox"]', 'click:n3', '再勾无组券 f1 → 净 3 张超上限 → oas-select-invalid'],
  ],
  sku: [
    ['#sku-basic [part="option"]', 'domclick', 'DOM click 基础内嵌 demo 首个规格选项 → oas-change'],
    ['#sku-popup-open', 'click', '点击打开弹层 → oas-open-change（双形态 demo）'],
  ],
  'goods-action': [
    ['oas-goods-action [part="icon-button"]', 'domclick', '点 icon 项 → oas-action-click（source=icon）'],
    ['oas-goods-action [part="button"]', 'domclick', '点主按钮 → oas-action-click（source=button）'],
  ],
  address: [
    ['#address-list-demo [part="add"]', 'click', '列表模式新增钮 → oas-add'],
    ['#address-list-demo .card input[type="radio"]', 'click:n1', '选第二地址 → oas-select'],
    ['#address-validate-demo button[type="submit"]', 'click', '空表单提交 → oas-invalid'],
    ['#address-validate-demo input[name="name"]', 'fill:张三', '输入姓名 → oas-change'],
    ['#address-validate-demo input[name="phone"]', 'fill:13800000000', '补齐电话'],
    ['#address-validate-demo button[type="submit"]', 'click', '校验通过 → oas-submit'],
    ['#address-edit-delete-demo [part="card-edit"]', 'domclick', '点行内编辑钮 → oas-edit'],
    [
      '#address-edit-delete-demo [part="card-delete"]',
      'domclick',
      '点行内删除钮 → oas-delete（确认归宿主 popconfirm）',
    ],
    ['#address-validator-demo button[type="submit"]', 'click', 'validator 拉黑手机号 → oas-invalid'],
  ],
  category: [
    ['#category-demo .node[data-key="home"]', 'click', '点左侧类目 → oas-change'],
    ['#category-demo .tile', 'click', '点宫格子类 → oas-change'],
    ['#category-demo .tile', 'click', '点商品位 → oas-select'],
  ],
  ecard: [
    ['#ecard-submit-demo .cards .card input[type="radio"]', 'click:n1', '换选卡种 → oas-change'],
    ['#ecard-submit-demo .confirm', 'click', '未勾协议 → oas-invalid'],
    ['#ecard-submit-demo .agreement-row input', 'click', '勾选协议 → oas-change'],
    ['#ecard-submit-demo .confirm', 'click', '确认提交 → oas-submit'],
  ],
  invoice: [
    ['#invoice-company-demo input[name="title"]', 'fill:探针公司', '输入抬头 → oas-change'],
    ['#invoice-company-demo input[name="taxId"]', 'fill:123', '填非法税号'],
    ['#invoice-company-demo button[type="submit"]', 'click', '税号非法 → oas-invalid'],
    ['#invoice-company-demo [part="segment"][data-value="personal"]', 'click', '切个人抬头 → oas-change'],
    ['#invoice-company-demo button[type="submit"]', 'click', '个人抬头提交 → oas-submit'],
    ['#invoice-saved-demo [part="saved-trigger"]', 'click', '打开已保存抬头弹层'],
    ['#invoice-saved-demo [role="option"]', 'click', '选已保存抬头 → oas-title-select'],
  ],
  'number-keyboard': [
    ['#nk-basic [data-key="1"]', 'click', '点数字键 → oas-input（value 写回属性）'],
    ['#nk-basic [data-action="delete"]', 'click', '删除末位 → oas-delete'],
    ['#nk-basic [data-action="done"]', 'click', '完成键 → oas-done'],
  ],
  // oas-send：冷却期按钮禁用，用 cooldown=3 的实例（点一次即派发）
  'code-button': [['#cb-fast [part="button"]', 'click', '点发送（cooldown=3）→ oas-send']],
  // rank / matrix：oas-invalid 只由 validate() 公开方法未过时派发（交互选择只静默复检）——
  // 走 demo 的 validate 提交钮；rmattr:value 先清空作答（value 是 JSON 属性通道），保证必败
  rank: [
    ['#rk-min', 'rmattr:value', '清空名次（min-ranks demo 回到未选态）'],
    ['#rk-min-submit', 'domclick', 'validate() 未达 min-ranks=2 → oas-invalid'],
  ],
  matrix: [
    ['#mx-required', 'rmattr:value', '清空作答（必答 demo 回到全未答态）'],
    ['#mx-required-submit', 'domclick', 'validate() 有未答行未过 → oas-invalid'],
  ],
  'image-picker': [
    ['#ip-basic input[type="file"]', 'file:svg', '选一张 SVG 图 → oas-change'],
    ['#ip-basic input[type="file"]', 'file', '非图片文件被 accept 过滤 → oas-reject'],
    // oas-exceed-limit 由 EXEMPT_EVENTS 统一豁免（需要真选超量文件，qa-regression/image-picker.spec.ts 已固化）
  ],
  // oas-load / oas-error 由 demo 图片加载成功与 404 态自动派发；oas-crop 需真点确认按钮
  'image-cropper': [
    ['#ic-event [data-act="rotate"]', 'click', '点旋转 → oas-change'],
    ['#ic-free [data-act="confirm"]', 'click', '点裁剪（#ic-free 已加载图片）→ oas-crop'],
  ],
  // 需「先打开受控浮层再点内部」的事件：通用探针只点宿主按钮，渠道/关闭钮够不到
  'share-sheet': [
    ['#ss-open', 'domclick', '打开分享面板（show() 幂等，通用探针已打开也不重复开合）'],
    ['oas-share-sheet[open] [part="channel"]', 'domclick', '点首个渠道 → oas-select + oas-close{reason:select}'],
  ],
  curtain: [
    ['#ct-open', 'domclick', '打开幕帘'],
    ['oas-curtain[open] [part="close"]', 'domclick', '点关闭钮 → oas-close{reason:button}'],
  ],
  // —— 交易链路三件：交互控件都在 shadow 内，通用探针够不到，按 part 定点 ——
  cart: [
    ['#cart-basic [part="item-check"]', 'click:n1', '点第二件勾选框 → oas-change'],
    ['#cart-basic [part="plus"]', 'click', '点加号 → oas-change（数量 +1）'],
    ['#cart-basic [part="item-body"]', 'click', '点条目主体 → oas-item-click'],
    ['#cart-delete-button [part="remove"]', 'click', '点行尾删除钮 → oas-remove + oas-change'],
    ['#cart-delete-swipe [part="swipe-remove"]', 'click', '点滑动删除钮（滑动档常驻 Tab 序）→ oas-remove'],
  ],
  'order-card': [['#oc-expand [part="toggle"]', 'click', '点「展开明细」→ oas-toggle']],
  // filter：交互控件全在 shadow 内（排序项 / 触发器 / 面板选项 / chips / 重置）。
  // drawer 形态的 fixed 遮罩会拦截后续真实点击——探针只操作 dropdown 形态（qa-regression/filter.spec.ts 真点 drawer）
  filter: [
    ['oas-filter:not([panel="drawer"]) [part="sort-item"]', 'click:n1', '点第二个排序项 → oas-change'],
    [
      'oas-filter:not([panel="drawer"]):not([open]) [part="trigger"]',
      'click',
      '展开首个未开的下拉面板 → oas-open-change',
    ],
    ['oas-filter[open] [part="option"]', 'click', '面板内点首个条件 → oas-change'],
    ['oas-filter [part="chip"]', 'click', '点已选 chip 撤销 → oas-change'],
    ['oas-filter [part="reset"]', 'click', '一键重置 → oas-change'],
  ],
  // goods-list：oas-load-more 需哨兵真实进入视口（demo 页头部较长，挂载时不触发）；
  // oas-item-click 需真点 shadow 内建卡
  'goods-list': [
    [
      `(() => { const el = document.querySelector('#gl-more'); if (!el) return false; el.scrollIntoView({ block: 'center' }); document.dispatchEvent(new Event('scroll')); return true })()`,
      'waitfor',
      '滚到加载更多 demo（哨兵进入视口）→ oas-load-more（宿主协议追加数据）',
    ],
    ['oas-goods-list [part="card"]', 'click', '点首个内建商品卡 → oas-item-click'],
  ],
  // —— 电商扩容二波轻量四件：交互控件全在 shadow 内，按 part 定点 ——
  'search-bar': [
    ['oas-search-bar:not([disabled]) [part="input"]', 'fill:x', '输入实时通道 → oas-input（onInput 同步 value 属性）'],
    [
      'oas-search-bar:not([disabled]) [part="go"]',
      'domclick',
      '点搜索钮 → oas-search（fill 后有值；空值是组件语义不派发，DOM click 对冲 CI 负载下真实点击打偏）',
    ],
    ['oas-search-bar:not([disabled]) [part="cancel"]', 'domclick', '点取消钮 → oas-cancel（detail 携带清空前值）'],
  ],
  logistics: [['oas-logistics [part="toggle"]', 'click', '点展开/收起切换 → oas-toggle']],
  'order-list': [
    // 初始 active="pending"（第二个页签）——点第一个（未激活）页签才派 oas-tab-change（已激活再点不重复派发）
    ['oas-order-list [part="tab"]', 'click:n0', '点第一个页签（初始未激活）→ oas-tab-change'],
    [
      `(() => { const el = document.querySelector('#ol-more'); if (!el) return false; el.scrollIntoView({ block: 'center' }); document.dispatchEvent(new Event('scroll')); return true })()`,
      'waitfor',
      '滚到加载更多 demo（哨兵进入视口）→ oas-load-more（宿主协议追加订单卡）',
    ],
  ],
  // member-card：零事件（纯展示卡），静态属性已由 demo 模板覆盖，无探针义务
}

/** 真实点击，失败回落 DOM click（隐藏/浮层关闭态下 handler 仍会执行） */
async function clickNth(page: Page, sel: string, nth: number): Promise<boolean> {
  const el = page.locator(sel).nth(nth)
  if (!(await el.count())) return false
  try {
    await el.click({ timeout: 400, force: true })
    return true
  } catch {
    try {
      await el.evaluate((e) => (e as HTMLElement).click())
      return true
    } catch {
      return false
    }
  }
}

async function runSteps(page: Page, steps: Array<[string, string, string?]>): Promise<void> {
  for (const [sel, act] of steps) {
    try {
      if (act === 'click') {
        await clickNth(page, sel, 0)
      } else if (act.startsWith('click:n')) {
        await clickNth(page, sel, Number(act.slice(7)))
      } else if (act === 'domclick') {
        const el = page.locator(sel).first()
        if (await el.count()) await el.evaluate((e) => (e as HTMLElement).click())
      } else if (act.startsWith('fill:')) {
        const el = page.locator(sel).first()
        if (await el.count()) await el.fill(act.slice(5), { timeout: 400 })
      } else if (act.startsWith('rmattr:')) {
        // 移除匹配元素的指定属性（受控显隐复位：探针重复时让组件重新走开/合动画）
        const attr = act.slice(7)
        await page.locator(sel).evaluateAll((els, name) => els.forEach((e) => e.removeAttribute(name)), attr)
      } else if (act.startsWith('fillall:')) {
        const v = act.slice(8)
        const els = page.locator(sel)
        for (let i = 0; i < Math.min(await els.count(), 20); i++) {
          try {
            await els.nth(i).fill(v, { timeout: 300 })
          } catch {}
        }
      } else if (act.startsWith('press:')) {
        await page.keyboard.press(act.slice(6))
      } else if (act === 'focus') {
        // el.focus() 确定性聚焦（click 在元素不可见时回落 DOM click 不聚焦；键盘路径组件必备前置）
        // 先滚入视口——离屏 demo 有 content-visibility 不渲染，选择器静默失配（sidebar 探针实抓）
        const el = page.locator(sel).first()
        if (await el.count()) {
          await el.scrollIntoViewIfNeeded()
          await el.evaluate((e) => (e as HTMLElement).focus())
        }
      } else if (act === 'hover') {
        // 悬停内部通道（mouseenter 不冒泡，直接派发到锚点，避免滚动容器/粘性头遮挡导致真实 hover 不稳）；
        // 受控写属性静默后，事件探针必须走组件内部交互
        const el = page.locator(sel).first()
        if (await el.count()) {
          await el.evaluate((e) => e.dispatchEvent(new MouseEvent('mouseenter', { bubbles: false })))
        }
      } else if (act === 'pover') {
        // pointerover 派发（svg 委托监听 pointerover 的组件——mouseenter 合成事件够不着；
        // 在 shadow 内目标上冒泡派发即达 svg 委托，无需跨边界）
        const el = page.locator(sel).first()
        if (await el.count()) {
          await el.evaluate((e) => e.dispatchEvent(new PointerEvent('pointerover', { bubbles: true })))
        }
      } else if (act === 'rightclick') {
        const el = page.locator(sel).first()
        if (await el.count()) {
          // contextmenu 是手势事件：真实右键在浮层/遮挡下会命中错误顶层元素且不抛错（force 点穿）——
          // DOM 派发确定性优先（组件 capture 监听照常收到，合成 composed 事件跨 shadow 到达）。
          // button=2 与真实右键同值（键盘合成的 contextmenu 是 button=0，组件可据此区分，探针须还原手势语义）
          await el.evaluate((e) =>
            e.dispatchEvent(
              new MouseEvent('contextmenu', { bubbles: true, cancelable: true, composed: true, button: 2 }),
            ),
          )
        }
      } else if (act === 'open') {
        await page.locator(sel).evaluateAll((els) => els.forEach((e) => e.setAttribute('open', '')))
      } else if (act === 'grant') {
        await page.context().grantPermissions(['clipboard-write'])
      } else if (act === 'file') {
        const el = page.locator(sel).first()
        if (await el.count()) {
          await el.setInputFiles(
            { name: 'demo.txt', mimeType: 'text/plain', buffer: Buffer.from('oas-ui demo file') },
            { timeout: 400 },
          )
        }
      } else if (act.startsWith('file:')) {
        const payload =
          act.slice(5) === 'svg'
            ? {
                name: 'photo.svg',
                mimeType: 'image/svg+xml',
                buffer: Buffer.from(
                  '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20" rx="4" fill="#0b6cff"/></svg>',
                ),
              }
            : {
                name: 'demo.txt',
                mimeType: 'text/plain',
                buffer: Buffer.from('oas-ui demo file'),
              }
        const el = page.locator(sel).first()
        if (await el.count()) {
          await el.setInputFiles(payload, { timeout: 400 })
        }
      } else if (act === 'waitfor') {
        // sel 字段承载 JS 条件表达式（页面上下文求值）；8s 超时静默跳过
        try {
          await page.waitForFunction(sel, undefined, { timeout: 8000 })
        } catch {}
      } else if (act === 'drag') {
        const el = page.locator(sel).first()
        if (await el.count()) {
          const box = (await el.boundingBox())!
          await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
          await page.mouse.down()
          await page.mouse.move(box.x + box.width / 2 + 80, box.y + box.height / 2, { steps: 6 })
          await page.mouse.up()
        }
      } else if (act === 'scrolldrag') {
        // 先滚入视口再真拖：长页面上通用探针可能已把页面滚到别处，直接 mouse 事件会落到视口外
        const el = page.locator(sel).first()
        if (await el.count()) {
          await el.evaluate((e) => (e as HTMLElement).scrollIntoView({ block: 'center' }))
          const box = (await el.boundingBox())!
          await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
          await page.mouse.down()
          await page.mouse.move(box.x + box.width / 2 + 80, box.y + box.height / 2 + 40, { steps: 6 })
          await page.mouse.up()
        }
      } else if (act.startsWith('dragdown:')) {
        // 纵向真实指针拖拽：元素中心按下 → 垂直下拖指定距离（默认 120）→ 松开。
        // 下拉刷新类手势组件（scrollTop=0 起手）的通用触发；先滚进视口（mouse 事件不自动滚动）
        const dist = Number(act.slice(9)) || 120
        const el = page.locator(sel).first()
        if (await el.count()) {
          await el.evaluate((e) => (e as HTMLElement).scrollIntoView({ block: 'center' }))
          const box = (await el.boundingBox())!
          const cx = box.x + box.width / 2
          const cy = box.y + Math.min(box.height / 2, 60)
          await page.mouse.move(cx, cy)
          await page.mouse.down()
          await page.mouse.move(cx, cy + dist, { steps: 8 })
          await page.mouse.up()
        }
      } else if (act === 'dragto') {
        // HTML5 拖放：Playwright dragTo 走真实指针 + CDP drag 事件（dragstart/dragover/drop 都会触发）
        const els = page.locator(sel)
        if ((await els.count()) >= 2) {
          await els.nth(0).dragTo(els.nth(1), { timeout: 400, force: true })
        }
      } else if (act === 'dragfull') {
        // 完整 HTML5 DnD 生命周期（dragstart/dragover/dragleave/drop/dragend）——
        // dragmock 只到 drop，缺 dragleave/dragend（tree 拖拽生命周期事件需要）；
        // 元素引用固定（drop 触发宿主重排重建后，dragend 必须落在「被拖的那一行」上——
        // 重取 nth(0) 会命中重排后的新首行，key 对不上导致 dragend 守卫拦截）
        const els = page.locator(sel)
        if ((await els.count()) >= 2) {
          const src = (await els.nth(0).elementHandle())!
          const tgt = (await els.nth(1).elementHandle())!
          await src.evaluate((s) => {
            const dt = new DataTransfer()
            s.dispatchEvent(new DragEvent('dragstart', { bubbles: true, composed: true, dataTransfer: dt }))
          })
          await tgt.evaluate((t) => {
            const dt = new DataTransfer()
            t.dispatchEvent(new DragEvent('dragover', { bubbles: true, composed: true, dataTransfer: dt }))
            t.dispatchEvent(new DragEvent('dragleave', { bubbles: true, composed: true, dataTransfer: dt }))
            t.dispatchEvent(new DragEvent('drop', { bubbles: true, composed: true, dataTransfer: dt }))
          })
          await src.evaluate((s) => {
            s.dispatchEvent(
              new DragEvent('dragend', { bubbles: true, composed: true, dataTransfer: new DataTransfer() }),
            )
          })
        }
      } else if (act === 'dblclick') {
        // 双击（DOM dispatchEvent，规避真实双击的浮层 backdrop 拦截）
        const el = page.locator(sel).first()
        if (await el.count())
          await el.evaluate((e) => (e as HTMLElement).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })))
      } else if (act === 'dragmock') {
        // HTML5 DnD 模拟（dragstart/dragover/drop 序列，mock dataTransfer）：真实 dragTo 在
        // 部分环境（button draggable / CI 高负载）drop 不命中，用 DOM 事件序列确定性触发
        const els = page.locator(sel)
        const n = await els.count()
        if (process.env.DC_DEBUG) console.log('[dragmock]', sel, 'count', n)
        if (n >= 2) {
          await els.nth(0).evaluate((src) => {
            const dt = new DataTransfer()
            src.dispatchEvent(new DragEvent('dragstart', { bubbles: true, composed: true, dataTransfer: dt }))
          })
          await els.nth(1).evaluate((tgt) => {
            const dt = new DataTransfer()
            tgt.dispatchEvent(new DragEvent('dragover', { bubbles: true, composed: true, dataTransfer: dt }))
            tgt.dispatchEvent(new DragEvent('drop', { bubbles: true, composed: true, dataTransfer: dt }))
          })
        }
      } else if (act.startsWith('dragmockto:')) {
        // 显式目标的 DnD 模拟：dragmock 的 nth(0)→nth(1) 对「紧随其后就位零操作」语义的组件
        //（如 kanban 拖到邻卡 = 原位）不触发事件；本动作显式指定跨列/跨位目标。
        // 坐标给定 clientX 大值 + clientY=0：列重排（水平左右半区）落右半区插后（真移动），
        // 卡片跨列（垂直上下半区）落上半区插前（跨列必真移动）——两族语义均避开原位零操作
        const targetSel = act.slice('dragmockto:'.length)
        const src = page.locator(sel).first()
        const tgt = page.locator(targetSel).first()
        if ((await src.count()) && (await tgt.count())) {
          await src.evaluate((s) => {
            s.dispatchEvent(
              new DragEvent('dragstart', { bubbles: true, composed: true, dataTransfer: new DataTransfer() }),
            )
          })
          await tgt.evaluate((t) => {
            const dt = new DataTransfer()
            t.dispatchEvent(
              new DragEvent('dragover', {
                bubbles: true,
                composed: true,
                dataTransfer: dt,
                clientX: 9999,
                clientY: 0,
              } as DragEventInit),
            )
            t.dispatchEvent(new DragEvent('drop', { bubbles: true, composed: true, dataTransfer: dt }))
          })
        }
      } else if (act.startsWith('wait:')) {
        // audit-exception: 声明式等待步——ms 参数来自 demo 交互配置表（['wait:400', ...]），
        // 各 demo 语义不同，harness 层不存在统一的 DOM 就绪信号可等
        await page.waitForTimeout(Number(act.slice(5)))
      } else if (act === 'wait') {
        // 等待步历史约定：参数编码在 sel 位（['wait:400', 'wait', ...]），act 恒为 'wait'
        const ms = Number(sel.startsWith('wait:') ? sel.slice(5) : 0)
        // audit-exception: 同上，声明式等待步（demo 配置表驱动），无通用 DOM 信号
        if (Number.isFinite(ms) && ms > 0) await page.waitForTimeout(ms)
      } else if (act === 'scrollbottom') {
        // 把匹配容器 shadow 视口确定性滚到底：scrollTop 赋值会触发原生 scroll，
        // 补发一次 scroll 事件保证 rAF 节流链一定启动（→ checkEndReached → oas-end-reached）
        await page.locator(sel).evaluateAll((els) => {
          for (const el of els) {
            const vp = (el as HTMLElement).shadowRoot?.querySelector<HTMLElement>('.viewport')
            if (!vp || vp.scrollHeight <= vp.clientHeight) continue
            vp.scrollTop = vp.scrollHeight
            vp.dispatchEvent(new Event('scroll'))
          }
        })
      } else if (act === 'resizecol') {
        // 列宽拖拽（DOM 确定性）：在首个可调宽列头右缘热区派发 pointerdown/move/up 序列。
        // 真实指针会受原生 draggable 拖拽启动与视口外遮挡影响；pointerdown 里 setPointerCapture
        // 对合成 pointerId 抛错（resizeState 已在抛错前写入），try 包住后 move/up 照常走 handler。
        const el = page.locator(sel).first()
        if (await el.count()) {
          await el.evaluate((th) => {
            const host = th as HTMLElement
            const rect = host.getBoundingClientRect()
            const x = rect.right - 3
            const y = rect.top + rect.height / 2
            const fire = (type: string, cx: number) => {
              try {
                host.dispatchEvent(
                  new PointerEvent(type, {
                    bubbles: true,
                    cancelable: true,
                    clientX: cx,
                    clientY: y,
                    pointerId: 1,
                  }),
                )
              } catch {}
            }
            fire('pointerdown', x)
            fire('pointermove', x - 40)
            fire('pointerup', x - 40)
          })
        }
      } else if (act.startsWith('renamecommit:')) {
        // tabs editable 重命名确认：dblclick 后输入框可能尚未就绪/焦点丢失，用 DOM 确定性提交
        // ——找输入框赋值 + dispatch Enter（fill/press 分步在 CI 高负载下时序不稳）
        const newLabel = act.slice(13)
        const host = page.locator(sel).first()
        if (await host.count()) {
          await host.evaluate((el, label) => {
            const root = (el as HTMLElement).shadowRoot
            const input = root?.querySelector('.tab-rename-input') as HTMLInputElement | null
            if (input) {
              input.value = label
              input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
            }
          }, newLabel)
        }
      }
    } catch {
      // 探针步骤失败不致命：其余步骤继续，事件覆盖以最终 __fired 为准
    }
    // audit-exception: 异构步进间的通用 pacing——步骤类型各异（点击/拖拽序列/合成事件），
    // harness 层不存在统一 DOM 信号；拖拽序列依赖步间真实间隔（双 rAF 过快会吞掉 oas-resize）
    await page.waitForTimeout(60)
  }
}

async function probe(page: Page, name: string) {
  for (const [sel, act] of INTERACTIONS) {
    const els = page.locator(sel)
    const n = Math.min(await els.count(), 2)
    for (let i = 0; i < n; i++) {
      try {
        if (act === 'click') await els.nth(i).click({ timeout: 300, force: true })
        else await els.nth(i).fill(act.slice(5), { timeout: 300 })
      } catch {}
    }
  }
  // 浮层选项：打开后点第一个选项
  for (const opt of ['[role="option"]', '[role="menuitem"]', 'oas-menu-item', '[data-value]']) {
    try {
      const o = page.locator(opt).first()
      if (await o.count()) await o.click({ timeout: 300, force: true })
    } catch {}
  }
  // 多步交互补刀：数字加减 / 评分选星 / 日历选日 / 确认 / 编辑提交
  const EXTRA: Array<[string, string]> = [
    ['oas-input-number button', 'click'],
    ['oas-calendar [role="gridcell"]', 'click'],
    ['oas-popconfirm [part="ok"]', 'click'],
    ['oas-editable input', 'fill:x'],
  ]
  for (const [sel, act] of EXTRA) {
    const els = page.locator(sel)
    const n = Math.min(await els.count(), 2)
    for (let i = 0; i < n; i++) {
      try {
        if (act === 'click') await els.nth(i).click({ timeout: 300, force: true })
        else await els.nth(i).fill(act.slice(5), { timeout: 300 })
      } catch {}
    }
  }
  // 组件级探针步骤（读 shadow 真实结构）
  await runSteps(page, COMPONENT_STEPS[name] ?? [])
  try {
    await page.keyboard.press('Enter')
  } catch {}
  try {
    await page.mouse.wheel(0, 500)
  } catch {}
}

// 判定某属性是否在 demo 中呈现：读 .md 源文件的 demo 区域（模板含子元素标签 attr、布尔 attr + script setup 的 setAttribute/受控驱动），排除 API 文档表
function attrDemoedInMd(mdDemoRegion: string, attr: string): boolean {
  const esc = attr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const pats = [
    new RegExp(`\\s${esc}=["'\`]`), // attr="..."（含子元素标签）
    new RegExp(`[\\s>]${esc}(?=[\\s>\`])`), // 布尔 attr（空格/>/反引号 结尾）
    new RegExp(`(?:set|remove|toggle|has)Attribute\\(\\s*['"\`]${esc}['"\`]`), // setAttribute/removeAttribute/toggleAttribute/hasAttribute
  ]
  return pats.some((p) => p.test(mdDemoRegion))
}

// 事件探针配方选择器依赖面板驻留组件内（如 oas-select [part="search-input"]）；浮层组件
// portal 缺省开启后面板搬进 body 级宿主，配方选择器落空（步骤 try/catch 静默吞错 → 事件
// 漏触发）。本套件度量的是公开事件 API 面（与挂载位置无关），统一 patch portal=off 维持
// 原位路径；portal 流由 overlay-default-portal.spec.ts 与各组件 portal 专属回归在真实浏览器覆盖。
test.beforeEach(async ({ page }) => {
  await lockInPlacePortal(page)
})

for (const [name, m] of Object.entries(manifest)) {
  if (!m.demo) continue

  test.describe(`${name}`, () => {
    test('静态属性全部演示', async () => {
      if (m.imperative) {
        test.skip(true, '命令式组件，静态属性自动核对不适用')
        return
      }
      // 读 demo 源文件（模板 + script setup 全在里面，比渲染后 HTML 更全：受控 setAttribute 也能抓到）
      const md = readFileSync(join(process.cwd(), 'packages', 'docs', 'docs', 'components', `${m.demo}.md`), 'utf8')
      const demoRegion = md.split(/^##\s*API/m)[0] ?? md
      const exempt = new Set(EXEMPT_ATTRS[name] ?? [])
      const missing = m.attrs.filter((a) => !exempt.has(a) && !attrDemoedInMd(demoRegion, a))
      expect(missing, `未演示属性: ${missing.join(', ')}`).toEqual([])
    })

    test('事件全部触发（通用探针）', async ({ page }) => {
      if (m.events.length === 0) {
        test.skip(true, '无事件')
      }
      await page.addInitScript(() => {
        window.__fired = new Set()
        const orig = EventTarget.prototype.dispatchEvent
        EventTarget.prototype.dispatchEvent = function (ev) {
          if (ev && ev.type && ev.type.startsWith('oas-')) window.__fired.add(ev.type)
          return orig.call(this, ev)
        }
      })
      await page.goto(`/components/${m.demo}.html`, { waitUntil: 'networkidle' })
      // 等组件 upgrade 再 probe——并行高负载下 attached 立即满足但 upgrade 排队，
      // 探针太早会全部扑空（「已触发: 无」）；backdrop 由交互创建，跳过。
      // 就绪信号兼容两类组件：Shadow DOM 组件（shadowRoot 出现）/ Light DOM 增强型组件
      // （is-enhanced 升级类，无 shadowRoot）；2 核 CI runner 上 6 workers 并发加载时
      // upgrade 排队可达数秒，超时放宽到 10s
      if (!SKIP_WAIT.has(name)) {
        const tags = WAIT_TAGS[name] ?? [m.tag]
        for (const t of tags) {
          try {
            await page.waitForFunction(
              (sel) => {
                const el = document.querySelector(sel)
                return el instanceof HTMLElement && (el.shadowRoot != null || el.classList.contains('is-enhanced'))
              },
              t,
              { timeout: 10_000 },
            )
            break
          } catch {}
        }
      }
      await probe(page, name)
      // 首轮读数前的 settle：双 rAF 等帧节流 handler 落定（漏事件由重试循环兜底）
      await page.evaluate(
        () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
      )
      let fired = await page.evaluate(() => [...window.__fired])
      let notFired = m.events.filter((e) => !fired.includes(e) && !EXEMPT_EVENTS.has(e))
      // 事件未全触发：大概率是组件 upgrade 晚于首次 probe（CI 慢机）。重试 probe——
      // __fired 是 Set 单调累积，重复交互只会补充事件类型，不会误判；重试间隔给 upgrade 喘息
      for (let attempt = 0; attempt < 2 && notFired.length > 0; attempt++) {
        // audit-exception: 重试退避间隔（给慢机 upgrade 喘息后再次 probe），属覆盖 harness
        // 的退避策略而非 UI 状态等待——事件是否出现无前置 DOM 信号（漏事件正是要探明的结果）
        await page.waitForTimeout(1000)
        await probe(page, name)
        await page.evaluate(
          () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
        )
        fired = await page.evaluate(() => [...window.__fired])
        notFired = m.events.filter((e) => !fired.includes(e) && !EXEMPT_EVENTS.has(e))
      }
      expect(notFired, `未触发事件: ${notFired.join(', ')}（已触发: ${fired.join(', ') || '无'}）`).toEqual([])
    })
  })
}
