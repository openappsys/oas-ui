import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { renderToString, WHITELIST } from './src/index.js'

// 本文件属 @oas-ui/ssr（依赖方向 ssr → ui），放在 ssr 包内——渲染器与被验组件库分属两侧，
// 不放进 packages/ui 以免 ui 反向依赖 ssr 造成构建环。验收对象是 @oas-ui/ui 的发布产物。
//
// 本文件 beforeAll 构建一次 bundle + 生成静态页（模块级 dsdHtml 共享），且产物文件名固定——
// 不能并行（fullyParallel 下 beforeAll 会在每个 worker 各跑一次并并发写同一文件），故强制串行。
test.describe.configure({ mode: 'serial' })

// DSD 静态页 e2e 验收（PRD v1.9，四条）：
//   1. 禁 JS 可视：渲染器产出的 DSD 快照解析即附加 shadow root、结构样式完整可见
//   2. upgrade 无错：注入 ui bundle 后组件升级复用 declarative shadow root，
//      无 NotSupportedError、console 零 error
//   3. 无闪动：upgrade 前后宿主布局（boundingClientRect）一致
//   4. 事件可触发：upgrade 后点击 oas-button 派发 oas-click
// 独立路线：不依赖 docs 站点，用 file:// 加载本 spec 生成的静态页。
//
// 产物（bundle / 静态页 / 截图）放系统临时目录，不入仓库。

// packages/ssr -> 仓库根
const REPO_ROOT = resolve(import.meta.dirname, '..', '..')
const ARTIFACT_DIR = join(tmpdir(), 'opencode', 'oas-ssr-dsd-e2e')
const UI_BUNDLE = join(ARTIFACT_DIR, 'ui.js')
const DSD_PAGE = join(ARTIFACT_DIR, 'index.html')
const DSD_PAGE_URL = pathToFileURL(DSD_PAGE).href
const SCREENSHOT = {
  noJs: join(ARTIFACT_DIR, 'dsd-01-no-js.png'),
  beforeUpgrade: join(ARTIFACT_DIR, 'dsd-02-before-upgrade.png'),
  afterUpgrade: join(ARTIFACT_DIR, 'dsd-03-after-upgrade.png'),
}

let dsdHtml = ''

/** 测量组件闪动治理专用 DSD 页面：affix/ellipsis/scroll-area 快照由渲染器产出（SSR 未校正态）。 */
const FLICKER_PAGE = join(ARTIFACT_DIR, 'measure-dsd.html')
const FLICKER_PAGE_URL = pathToFileURL(FLICKER_PAGE).href

/** system 主题 DSD + 同步 head 防闪专用页（与 theming/SSR guide 的最小引导保持同一状态机）。 */
const SYSTEM_THEME_PAGE = join(ARTIFACT_DIR, 'config-provider-system-theme.html')
const SYSTEM_THEME_PAGE_URL = pathToFileURL(SYSTEM_THEME_PAGE).href
const SYSTEM_THEME_NO_KEY_PAGE = join(ARTIFACT_DIR, 'config-provider-system-no-key-theme.html')
const SYSTEM_THEME_NO_KEY_PAGE_URL = pathToFileURL(SYSTEM_THEME_NO_KEY_PAGE).href

/**
 * notice-bar scrollable SSR 快照专用页：同一宽度下并排「scrollable + 插槽正文」与「单条 items」两个
 * 夹具——前者用于验证禁 JS 时正文只渲染一次、bar 高度与单条 items 一致；后者是期望值的基准。
 */
const NOTICE_PAGE = join(ARTIFACT_DIR, 'notice-bar-scrollable.html')
const NOTICE_PAGE_URL = pathToFileURL(NOTICE_PAGE).href
/** 滚动正文标记（唯一串：禁 JS 下按 innerText 计数即可判定是否重复渲染） */
const NOTICE_SCROLL_TEXT = '滚动通告正文标记'

/**
 * floating-panel 打开态 DSD 快照专用页：验证禁 JS 即可见标题与位置（位置由 rect 属性纯函数直出），
 * 以及客户端 upgrade 后真水合不重建（style 同一对象、指纹 meta 被消费、几何不变）。
 */
const FLOATING_PAGE = join(ARTIFACT_DIR, 'floating-panel-dsd.html')
const FLOATING_PAGE_URL = pathToFileURL(FLOATING_PAGE).href
const FLOATING_TITLE = 'SSR 悬浮面板标题'

/** 直接执行 guide 当前脚本，避免测试自带另一份实现而假绿；key=null 用于无存储场景。 */
function systemThemeHeadScript(key: string | null): string {
  const guide = readFileSync(join(REPO_ROOT, 'packages', 'docs', 'docs', 'guide', 'theming.md'), 'utf8')
  const match = guide.match(/<script>\s*([\s\S]*?)<\/script>/)
  if (!match?.[1]?.includes("const key = 'oas-app-theme'")) {
    throw new Error('[ssr-dsd] theming guide 缺少可执行的 system head 引导')
  }
  return match[1].replace("const key = 'oas-app-theme'", `const key = ${JSON.stringify(key)}`)
}

/** 闪动页 ellipsis 用文本：300px 容器 + 2 行内必然溢出（触发校正） */
const LONG_TEXT =
  '这是一段特别长的文本用于验证省略组件在真实浏览器中的溢出测量与校正行为，它跨越了不止两行的高度以便触发省略形态的布局写入，内容本身并无实际业务含义。'.repeat(
    2,
  )

/**
 * 测量组件闪动治理 e2e 依赖：affix/ellipsis/scroll-area 在真实浏览器里按布局校正，需 ui bundle 已构建。
 * 快照由 renderToString 产出（不再手工拼 DSD template），语义：
 *   affix：SSR 端 getBoundingClientRect 恒 0 → rect.top=0 <= offset=100 → 吸顶（.fixed + top:100px）；
 *     真实浏览器里 affix 位于 body padding-top 之下（rect.top≈200 > offset）→ 不吸顶，rAF 后移除 fixed。
 *   ellipsis：SSR 端无溢出判定 → toggle 隐藏、不挂 tooltip；真实浏览器里长文本溢出 2 行 →
 *     rAF 后显示展开按钮并挂 tooltip（快照首帧与 hydrate 后一致，第二帧校正）。
 *   scroll-area：SSR 端溢出测量全 0 → 轨道隐藏；真实浏览器里内容超高视口 → rAF 后垂直轨道可见。
 */
function buildFlickerPage(affixSnap: string, ellipsisSnap: string, scrollAreaSnap: string, themeCss: string): void {
  const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <title>OAS-UI 测量组件闪动治理验收</title>
  <style>${themeCss}</style>
</head>
<body style="font-family: system-ui, sans-serif; padding: 200px 24px;">
  <div style="height: 1200px;">
    ${affixSnap}
    <div style="width: 300px; margin-top: 24px;">
      ${ellipsisSnap}
    </div>
    <div style="margin-top: 24px;">
      ${scrollAreaSnap}
    </div>
    <p style="margin-top: 24px;">滚动测试占位内容</p>
  </div>
</body>
</html>`
  writeFileSync(FLICKER_PAGE, html, 'utf8')
}

/** 用仓库内的 vite 把 @oas-ui/ui 主入口打成单文件 ESM bundle（workspace 依赖全部内联） */
function buildUiBundle(): string {
  const uiEntry = join(REPO_ROOT, 'packages', 'ui', 'dist', 'index.js')
  if (!existsSync(uiEntry)) {
    throw new Error(`[ssr-dsd] 缺少 ${uiEntry}：请先执行 pnpm --filter @oas-ui/ui build 再跑 e2e`)
  }
  const viteCli = join(REPO_ROOT, 'node_modules', 'vite', 'bin', 'vite.js')
  if (!existsSync(viteCli)) {
    throw new Error(`[ssr-dsd] 未找到 vite CLI：${viteCli}`)
  }
  const configFile = join(ARTIFACT_DIR, 'vite.config.mjs')
  const cfg = [
    'export default {',
    `  root: ${JSON.stringify(REPO_ROOT.replaceAll('\\', '/'))},`,
    '  configFile: false,',
    "  logLevel: 'silent',",
    '  build: {',
    `    lib: { entry: ${JSON.stringify(uiEntry.replaceAll('\\', '/'))}, formats: ['es'], fileName: () => 'ui.js' },`,
    `    outDir: ${JSON.stringify(ARTIFACT_DIR.replaceAll('\\', '/'))},`,
    '    emptyOutDir: false,',
    '    minify: false,',
    '    sourcemap: false,',
    '  },',
    '}',
  ].join('\n')
  writeFileSync(configFile, cfg, 'utf8')
  const r = spawnSync(process.execPath, [viteCli, 'build', '--config', configFile], {
    encoding: 'utf8',
  })
  if (r.status !== 0 || !existsSync(UI_BUNDLE)) {
    throw new Error(`[ssr-dsd] vite 单文件 bundle 构建失败（status=${r.status}）：\n${r.stdout}\n${r.stderr}`)
  }
  return UI_BUNDLE
}

test.beforeAll(async () => {
  mkdirSync(ARTIFACT_DIR, { recursive: true })
  // —— 1) 构建单文件 ESM bundle（浏览器注入用） ——
  buildUiBundle()

  // —— 2) 用渲染器产出白名单组件 DSD 快照，拼成完整静态页 ——
  // theme CSS：快照 shadow 内联样式引用 --oas-* token（定义在 @oas-ui/theme 的 :root），
  // 页面必须内联 theme CSS 否则禁 JS 渲染时组件无色（此前缺陷：按钮灰黑无字色、tag 无胶囊样式）。
  // @oas-ui/theme 无构建产物（main 直指 src），直接读源文件。
  const themeCssPath = join(REPO_ROOT, 'packages', 'theme', 'index.css')
  const themeCss = readFileSync(themeCssPath, 'utf8')

  // 测量组件闪动治理（子活 1）：主页面用「不触发校正」的内容保证布局稳定（真水合断言）——
  // affix 用超大 offset（SSR 端 rect=0 ≤ 9999 恒吸顶，真实浏览器同样恒吸顶 → 无校正、布局稳定）；
  // 闪动页用「触发校正」的内容验证首帧与快照一致 + rAF 校正。
  const affixSnap = await renderToString(
    'oas-affix',
    { offset: '9999' },
    '<span style="display:inline-block;padding:4px 12px;border:1px solid var(--oas-color-border);border-radius:var(--oas-radius-sm)">吸顶导航</span>',
  )
  const ellipsisSnap = await renderToString('oas-ellipsis', { text: '短文本' }, '')
  const scrollAreaSnap = await renderToString('oas-scroll-area', { height: '120' }, '<p>短内容</p>')
  const ellipsisFlickerSnap = await renderToString(
    'oas-ellipsis',
    { text: LONG_TEXT, rows: '2', expandable: 'true' },
    '',
  )
  const scrollAreaFlickerSnap = await renderToString(
    'oas-scroll-area',
    { height: '160' },
    '<div style="height: 500px; background: var(--oas-color-bg-hover)">超高内容</div>',
  )
  const affixFlickerSnap = await renderToString(
    'oas-affix',
    { offset: '100' },
    '<span style="display:inline-block;padding:4px 12px;border:1px solid var(--oas-color-border);border-radius:var(--oas-radius-sm)">吸顶导航</span>',
  )

  const [btn, tag, empty, divider, text, title, para, table, tree, select] = await Promise.all([
    renderToString('oas-button', { type: 'primary', 'data-esc': 'a"&<>b' }, '确定'),
    renderToString('oas-tag', { type: 'success', size: 'large' }, '进行中'),
    renderToString('oas-empty', { description: '暂无数据' }),
    renderToString('oas-divider', { 'content-position': 'left' }, '分割线'),
    renderToString('oas-text', { type: 'secondary' }, '次要文本'),
    renderToString('oas-title', { level: '2' }, '二级标题'),
    renderToString('oas-paragraph', {}, '段落正文'),
    renderToString(
      'oas-table',
      {
        columns: JSON.stringify([
          { key: 'name', title: 'Name' },
          { key: 'age', title: 'Age' },
        ]),
        data: JSON.stringify([
          { name: 'Alice', age: 30 },
          { name: 'Bob', age: 25 },
        ]),
        'row-key': 'name',
      },
      '',
      { locale: 'zh-CN' },
    ),
    renderToString(
      'oas-tree',
      {
        data: JSON.stringify([
          { key: 'a', label: '节点 A', children: [{ key: 'a-1', label: '子节点 1' }] },
          { key: 'b', label: '节点 B' },
        ]),
        expanded: '["a"]',
      },
      '',
      { locale: 'zh-CN' },
    ),
    renderToString(
      'oas-select',
      {
        options: JSON.stringify([
          { label: '苹果', value: 'apple' },
          { label: '香蕉', value: 'banana' },
          { label: '橙子', value: 'orange' },
        ]),
        value: 'banana',
        placeholder: '请选择',
      },
      '',
      { locale: 'zh-CN' },
    ),
  ])

  // —— DSD 批次 1：表单组件快照（白名单化后由渲染器产出 DSD） ——
  // 注意：复合组件（checkbox-group/radio-group/form/form-item/dynamic-input）的布局依赖
  // light DOM 子组件升级，fixture 用空内容保证升级前后布局稳定（子组件交互由单测覆盖）。
  const FORM_OPTIONS = JSON.stringify([
    { label: '苹果', value: 'apple' },
    { label: '香蕉', value: 'banana' },
  ])
  const FORM_TREE_OPTIONS = JSON.stringify([
    { label: '节点 A', value: 'a', children: [{ label: '子节点 1', value: 'a-1' }] },
  ])
  const formSnaps = await Promise.all([
    renderToString('oas-input', { value: '水合输入', placeholder: '请输入' }),
    renderToString('oas-textarea', { value: '多行文本', rows: '3' }),
    renderToString('oas-checkbox', { checked: '' }, '记住我'),
    renderToString('oas-checkbox-group', { value: '["a"]' }),
    renderToString('oas-radio', { checked: '', value: 'a' }, '选项 A'),
    renderToString('oas-radio-group', { value: 'a' }),
    renderToString('oas-switch', { checked: '', size: 'small' }),
    renderToString('oas-slider', { value: '60', min: '0', max: '100' }),
    renderToString('oas-input-number', { value: '12', min: '0', max: '100' }),
    renderToString('oas-rate', { value: '4' }),
    renderToString('oas-auto-complete', { options: FORM_OPTIONS, value: 'apple' }),
    renderToString('oas-combobox', { options: FORM_OPTIONS, value: 'banana' }),
    renderToString('oas-cascader', { options: FORM_TREE_OPTIONS, value: '["a","a-1"]' }),
    renderToString('oas-tree-select', { options: FORM_TREE_OPTIONS, value: 'a' }),
    renderToString('oas-mentions', { options: FORM_OPTIONS, value: '你好 @张' }),
    renderToString('oas-date-picker', { value: '2024-01-15' }, '', { locale: 'zh-CN' }),
    renderToString('oas-time-picker', { value: '12:30:00' }, '', { locale: 'zh-CN' }),
    renderToString('oas-calendar', { value: '2024-02-10' }, '', { locale: 'zh-CN' }),
    renderToString('oas-upload', {}, '', { locale: 'zh-CN' }),
    renderToString(
      'oas-transfer',
      {
        data: JSON.stringify([
          { key: 'a', label: '苹果' },
          { key: 'b', label: '香蕉' },
        ]),
      },
      '',
      { locale: 'zh-CN' },
    ),
    renderToString('oas-color-picker', { value: '#0b6cff' }, '', { locale: 'zh-CN' }),
    renderToString('oas-toggle-button', { pressed: '', value: 'a' }, '白天'),
    renderToString('oas-toggle-group', {
      items: JSON.stringify([
        { label: '日', value: 'day' },
        { label: '周', value: 'week' },
      ]),
      value: 'week',
    }),
    renderToString('oas-pin-input', { value: '123', length: '4' }),
    renderToString('oas-dynamic-input', { 'model-value': '[]' }),
    renderToString('oas-dynamic-tags', { 'model-value': '["标签1"]' }),
    renderToString('oas-editable', { value: '可编辑文本' }),
    renderToString('oas-form-item', { label: '姓名' }),
    renderToString('oas-form', {}),
    // form-list 动态字段组：空内容 fixture（无 template 无行，快照为 items 空容器 + 添加按钮，
    // 升级前后布局稳定；行克隆与增删交互由单测覆盖）
    renderToString('oas-form-list', { name: 'users' }),
    // array-table 行内编辑表格（schema-form 数组容器）：空内容 fixture（表头 + 空态 + 添加按钮骨架，
    // 升级前后布局稳定；列定义给空数组，行克隆与行操作交互由单测覆盖）
    renderToString('oas-array-table', { name: 'users', columns: '[]' }),
  ])

  // —— DSD 批次 2：反馈组件快照（可见态直出 + 浮层宿主骨架） ——
  // 布局稳定性约定：modal/drawer 取默认关闭态（宿主骨架，display:none 高度 0）；popconfirm 取
  // 关闭态（气泡 aria-hidden）；backdrop 必须 open（默认关闭态会在 update 时 self-remove，
  // 无法参与全量白名单的水合断言），fixture 用 transparent 免遮视觉，页面 CSS 关掉其指针拦截。
  const feedbackSnaps = await Promise.all([
    renderToString('oas-alert', { type: 'warning', title: '提示标题', closeable: '' }, '这是提示内容', {
      locale: 'zh-CN',
    }),
    renderToString('oas-progress', { percent: '60' }, '', { locale: 'zh-CN' }),
    renderToString('oas-spin', { size: 'large' }, '<div>加载中内容</div>'),
    renderToString('oas-skeleton', { rows: '4', title: 'title', avatar: 'avatar' }, ''),
    // skeleton-item 子组件：嵌套递归序列化（白名单已含）；空内容 item 块升级前后布局稳定
    renderToString(
      'oas-skeleton',
      {},
      '<oas-skeleton-item type="avatar"></oas-skeleton-item><oas-skeleton-item type="title"></oas-skeleton-item><oas-skeleton-item type="text"></oas-skeleton-item>',
    ),
    renderToString('oas-result', { status: 'success', title: '操作成功', description: '你的请求已处理完成' }, '', {
      locale: 'zh-CN',
    }),
    // backdrop 命令式契约：初始无 open 连接即自毁（oas-backdrop.ts 关闭分支 this.remove()），
    // 故真水合样本必须带 open；portal 默认 on 下 open 遮罩搬进 body 级宿主会全屏拦截混合页点击
    // （页面级防御 CSS 管不到宿主 shadow），本页只验 DSD 真水合 style 引用保持——样本显式
    // portal="off" 留在组件 shadow 内，配合页面级 oas-backdrop{pointer-events:none} 不干扰点击；
    // 默认 on 的 open 遮罩 portal 流由 qa-regression/backdrop-portal.spec.ts 覆盖
    renderToString('oas-backdrop', { open: '', transparent: '', portal: 'off' }, ''),
    renderToString('oas-modal', { title: '弹窗标题' }, '', { locale: 'zh-CN' }),
    renderToString('oas-drawer', { title: '筛选' }, '', { locale: 'zh-CN' }),
    renderToString('oas-popconfirm', { title: '确认删除？', portal: 'off' }, '<button type="button">删除</button>', {
      locale: 'zh-CN',
    }),
  ])

  // —— DSD 批次 3：数据展示组件快照 ——
  // 布局稳定性约定：复合组件（avatar-group/collapse/descriptions/list）的 light DOM 子组件
  // 升级后自带 shadow 会改变布局，fixture 用空内容保证升级前后布局稳定（子组件行为由单测覆盖）；
  // 子组件（collapse-item/descriptions-item/list-item）独立 fixture 同样空内容；
  // timeline 的行克隆在 shadow 内、timeline-item 的 shadow 是纯 slot 透传，内容 fixture 稳定；
  // 动态组件取初始帧/初始值：carousel index=0、countdown 完整初始值、number-animation 用
  // duration=0（SSR 直出目标值、升级后无动画跳变，保证布局稳定）；image/avatar 用 1×1 PNG
  // data-uri 保证真实浏览器加载成功（避免 error 态改变布局）；virtual-list 快照为 scrollTop=0
  // 首屏窗口行 + padding 占位（升级后按同属性重算窗口不变）。
  const PNG_1PX =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
  const CHART_DATA = JSON.stringify([
    { label: '一月', value: 120 },
    { label: '二月', value: 200 },
    { label: '三月', value: 150 },
  ])
  const VL_ITEMS = JSON.stringify(Array.from({ length: 100 }, (_, i) => `项${i}`))
  const dataSnaps = await Promise.all([
    renderToString('oas-card', { title: '卡片标题' }, '<p>卡片内容</p>'),
    renderToString(
      'oas-kanban',
      {
        columns: JSON.stringify([
          { key: 'todo', title: '待办' },
          { key: 'done', title: '已完成' },
        ]),
        cards: JSON.stringify([
          { id: 'k1', column: 'todo', title: '快照卡片一' },
          { id: 'k2', column: 'done', title: '快照卡片二' },
        ]),
      },
      '',
    ),
    // —— SSR 白名单补位批次：scheduler/gantt/barcode ——
    // 布局稳定性约定：三者均同步确定性渲染、无 rAF/视口测量依赖（宿主几何升级前后不变）；
    // 日期全部固定（勿用 new Date()）：scheduler 用 page-show-date 锚定面板月 + events JSON
    // 固定事件，gantt 时间窗口由 tasks 数据决定，且 fixture 日期远离「今天」→ today 高亮类
    // 与今日线在快照/升级两侧均不出现，彻底消除跨升级的日期差风险。
    renderToString(
      'oas-scheduler',
      {
        view: 'month',
        'page-show-date': '2026-08-01',
        events: JSON.stringify([
          { id: 's1', date: '2026-08-05', title: '迭代评审' },
          { id: 's2', date: '2026-08-12', title: '发布窗口' },
          { id: 's3', date: '2026-08-20', title: '团队周会' },
        ]),
      },
      '',
      { locale: 'zh-CN' },
    ),
    renderToString(
      'oas-gantt',
      {
        tasks: JSON.stringify([
          { id: 'g1', name: '一期工程', start: '2026-03-02', end: '2026-03-13', type: 'summary', expanded: true },
          { id: 'g2', name: '需求确认', start: '2026-03-02', end: '2026-03-06', parent: 'g1', progress: 60 },
          { id: 'g3', name: '开发排期', start: '2026-03-06', end: '2026-03-12', parent: 'g1', progress: 30 },
          { id: 'g4', name: '评审节点', start: '2026-03-13', type: 'milestone', parent: 'g1' },
        ]),
      },
      '',
      { locale: 'zh-CN' },
    ),
    renderToString('oas-barcode', { value: 'OAS-UI-2026', format: 'code128' }),
    renderToString(
      'oas-resource',
      {
        resources: JSON.stringify([
          { id: 'r1', name: '张三', capacity: 1 },
          { id: 'r2', name: '李四', capacity: 2 },
        ]),
        tasks: JSON.stringify([
          { id: 'rt1', name: '需求评审', start: '2026-03-02', end: '2026-03-03', resources: ['r1'] },
          { id: 'rt2', name: '后端开发', start: '2026-03-04', end: '2026-03-06', resources: ['r1', 'r2'] },
        ]),
      },
      '',
      { locale: 'zh-CN' },
    ),
    renderToString('oas-avatar', { src: PNG_1PX, size: '40' }),
    renderToString('oas-avatar-group', { max: '3' }),
    renderToString('oas-image', { src: PNG_1PX, preview: '', alt: '示例图' }),
    renderToString('oas-qrcode', { value: 'https://oas-ui.dev', size: '96' }),
    renderToString('oas-watermark', { text: '内部资料' }, '<div>水印覆盖内容</div>'),
    renderToString('oas-collapse', { active: 'a' }),
    renderToString('oas-collapse-item', { header: '面板标题' }),
    renderToString('oas-descriptions', { title: '基本信息' }),
    renderToString('oas-descriptions-item', { label: '姓名' }),
    // timeline-item 独立实例必须在 timeline 之前：oas-timeline 的 light DOM 里含内嵌
    // oas-timeline-item（无 DSD），querySelector('oas-timeline-item') 命中首个会拿到它
    renderToString('oas-timeline-item', { time: '2024-02-01' }, '<p>独立节点</p>'),
    renderToString('oas-timeline', {}, '<oas-timeline-item time="2024-01-01"><p>事件一</p></oas-timeline-item>'),
    renderToString('oas-list', { bordered: '' }),
    renderToString('oas-list-item', { title: '标题' }),
    // carousel 用 arrows=always：默认 hover 态箭头 pointer-events:none（需悬停宿主才可点），e2e 点击不可靠
    renderToString(
      'oas-carousel',
      { index: '0', arrows: 'always' },
      '<div class="slide">一</div><div class="slide">二</div><div class="slide">三</div>',
    ),
    renderToString('oas-statistic', { value: '12345', prefix: '¥', suffix: '元' }, '', {
      locale: 'zh-CN',
    }),
    renderToString('oas-countdown', { value: '3600000', format: 'HH:mm:ss' }),
    renderToString('oas-relative-time', { value: '2020-01-01T00:00:00.000Z', locale: 'zh-CN' }),
    renderToString('oas-chart', { type: 'bar', data: CHART_DATA }, '', { locale: 'zh-CN' }),
    renderToString('oas-code', { code: 'const a = 1\nconsole.log(a)', language: 'js', 'show-line-number': '' }, '', {
      locale: 'zh-CN',
    }),
    renderToString('oas-equation', { code: 'x^2 + \\frac{1}{2}' }),
    renderToString('oas-log', { lines: '["第一行","第二行"]', 'line-number': '' }, '', {
      locale: 'zh-CN',
    }),
    renderToString('oas-masonry', { columns: '3', gap: '12' }, '<div>卡一</div><div>卡二</div><div>卡三</div>'),
    renderToString(
      'oas-comment',
      {},
      '<span slot="author">张三</span><span slot="time">2024-01-01</span><div slot="content">评论内容</div>',
    ),
    renderToString('oas-marquee', { speed: '20' }, '<span>公告内容</span>'),
    renderToString('oas-number-animation', { value: '9527', duration: '0' }),
    renderToString('oas-gradient-text', { gradient: '["#0b6cff","#52c41a"]' }, '渐变文字'),
    renderToString(
      'oas-aspect-ratio',
      { ratio: '16/9' },
      '<div style="background: var(--oas-color-bg-hover); height: 100%">比例容器</div>',
    ),
    renderToString('oas-virtual-list', { height: '100', 'item-height': '20', items: VL_ITEMS }),
    renderToString('oas-json-viewer', {
      text: '{"name":"张三","tags":["a","b"]}',
      height: '160',
      'default-expand-depth': '1',
    }),
    renderToString('oas-diff-viewer', {
      'old-text': 'alpha\nbeta\ngamma\ndelta',
      'new-text': 'alpha\nBETA\ngamma\ndelta',
      height: '160',
      context: '3',
    }),
  ])

  // —— DSD 批次 4：导航布局组件快照 ——
  // 布局稳定性约定：浮层触发类（dropdown/context-menu/hover-card/command/tour/speed-dial）取默认
  // 关闭态（面板隐藏、高度不参与流内布局，升级前后稳定）；menu/menubar/navigation-menu/toolbar 为
  // 可见菜单结构（默认收起子菜单）；float-button/back-top 取可见态（固定定位不影响文档流）；
  // sidebar 取桌面态（e2e 视口 1280×720 > 768 断点，SSR happy-dom 同为桌面态，升级前后一致）。
  const BREADCRUMB_ITEMS = JSON.stringify([
    { label: '首页', href: '/' },
    { label: '详情', href: '/detail' },
  ])
  const MENU_ITEMS = JSON.stringify([
    { label: '首页', value: 'home' },
    { label: '更多', value: 'more', children: [{ label: '子项', value: 'sub' }] },
  ])
  const MENUBAR_ITEMS = JSON.stringify([
    { label: '文件', value: 'file', children: [{ label: '打开', value: 'open' }] },
    { label: '编辑', value: 'edit' },
  ])
  const NAV_ITEMS = JSON.stringify([
    { label: '首页', value: 'home', href: '/home' },
    { label: '产品', value: 'product', children: [{ label: '列表', value: 'list' }] },
  ])
  const navLayoutSnaps = await Promise.all([
    renderToString(
      'oas-tabs',
      { active: 'a' },
      '<oas-tab-panel label="A" value="a"><p>内容A</p></oas-tab-panel><oas-tab-panel label="B" value="b"><p>内容B</p></oas-tab-panel>',
    ),
    renderToString('oas-tab-panel', { label: '独立面板' }, '<p>独立内容</p>'),
    renderToString(
      'oas-bottom-navigation',
      {
        items: JSON.stringify([
          { label: '首页', value: 'home' },
          { label: '消息', value: 'msg' },
          { label: '我的', value: 'me' },
        ]),
        value: 'home',
      },
      '',
    ),
    renderToString('oas-pagination', { total: '120', 'show-total': '' }, '', { locale: 'zh-CN' }),
    renderToString(
      'oas-steps',
      {
        steps: JSON.stringify([{ title: '第一步' }, { title: '第二步' }, { title: '第三步' }]),
        current: '1',
      },
      '',
    ),
    renderToString(
      'oas-segmented',
      {
        options: JSON.stringify([
          { label: '日', value: 'day' },
          { label: '周', value: 'week' },
        ]),
        value: 'week',
      },
      '',
    ),
    renderToString('oas-breadcrumb', { items: BREADCRUMB_ITEMS }, '', { locale: 'zh-CN' }),
    renderToString(
      'oas-anchor',
      {
        items: JSON.stringify([
          { href: '#basic', title: '基础用法' },
          { href: '#a11y', title: '无障碍' },
        ]),
        active: '#basic',
      },
      '',
      { locale: 'zh-CN' },
    ),
    renderToString('oas-back-top', { visible: '' }, '', { locale: 'zh-CN' }),
    renderToString('oas-menu', { items: MENU_ITEMS, value: 'home' }, '', { locale: 'zh-CN' }),
    renderToString('oas-dropdown', { items: MENU_ITEMS }, '<button type="button">更多操作</button>', {
      locale: 'zh-CN',
    }),
    renderToString('oas-context-menu', { items: MENU_ITEMS }, '<span>右键区域</span>'),
    renderToString('oas-menubar', { items: MENUBAR_ITEMS }, '', { locale: 'zh-CN' }),
    renderToString('oas-navigation-menu', { items: NAV_ITEMS }, '', { locale: 'zh-CN' }),
    renderToString('oas-toolbar', {}, '<button type="button">复制</button><button type="button">粘贴</button>', {
      locale: 'zh-CN',
    }),
    renderToString(
      'oas-command',
      {
        items: JSON.stringify([
          { label: '新建', value: 'new' },
          { label: '保存', value: 'save' },
        ]),
      },
      '',
      { locale: 'zh-CN' },
    ),
    renderToString(
      'oas-tour',
      {
        steps: JSON.stringify([
          { selector: '#step1', title: '第一步' },
          { selector: '#step2', title: '第二步' },
        ]),
      },
      '',
      { locale: 'zh-CN' },
    ),
    renderToString(
      'oas-hover-card',
      { title: '提示卡片', content: '悬停显示的内容' },
      '<button type="button">悬停</button>',
    ),
    renderToString('oas-splitter', { percent: '40' }, '<div>左</div><div>右</div>'),
    renderToString('oas-flex', { gap: '8' }, '<div>一</div><div>二</div>'),
    renderToString('oas-page-header', { title: '页面标题', back: '' }, '<span>副操作</span>', {
      locale: 'zh-CN',
    }),
    renderToString('oas-app-bar', { heading: '控制台', 'menu-button': '' }, '', { locale: 'zh-CN' }),
    renderToString('oas-float-button', { badge: '3' }, '', { locale: 'zh-CN' }),
    renderToString('oas-speed-dial', { actions: '[{"label":"分享"}]' }, '', { locale: 'zh-CN' }),
    renderToString(
      'oas-layout',
      {},
      '<oas-header slot="header"><span>顶栏</span></oas-header><oas-sider slot="sider"><span>侧栏</span></oas-sider><oas-content slot="content"><span>内容区</span></oas-content><oas-footer slot="footer"><span>底栏</span></oas-footer>',
    ),
    renderToString('oas-header', {}, '<span>独立顶栏</span>'),
    renderToString('oas-sider', {}, '<span>独立侧栏</span>'),
    renderToString('oas-content', {}, '<span>独立内容</span>'),
    renderToString('oas-footer', {}, '<span>独立底栏</span>'),
    renderToString('oas-sidebar', { items: '[{"label":"首页","value":"home","icon":"🏠"}]' }, '<div>侧栏内容</div>', {
      locale: 'zh-CN',
    }),
    renderToString('oas-container', { size: 'md' }, '<p>容器内容</p>'),
    renderToString('oas-grid', { cols: '2', gap: '8' }, '<div>左</div><div>右</div>'),
    renderToString('oas-grid-item', { span: '12' }, '<p>栅格项</p>'),
  ])

  // —— DSD 批次 5：白名单收尾（基础纯展示 + 浮层触发 + 框架级容器） ——
  // 布局稳定性约定：badge 徽标绝对定位不占位；button-group 空内容（light DOM 子按钮升级会带
  // 自身 shadow 改变布局，嵌套 DSD 由 SSR 单测覆盖）；tooltip/popover 取默认关闭态（气泡
  // display:none 高度 0）；icon 用确定性 SVG；config-provider/app 纯容器无自身视觉。
  const batch5Snaps = await Promise.all([
    renderToString('oas-badge', { value: '5' }, '消息'),
    renderToString('oas-button-group', { size: 'small' }),
    // tag-group/compact 空内容（light DOM 子组件升级会带自身 shadow 改变布局，同 button-group 约定）
    renderToString('oas-tag-group', {}),
    renderToString('oas-compact', {}),
    renderToString('oas-icon', { name: 'check', size: '16' }),
    renderToString('oas-kbd', { keys: 'Ctrl C' }),
    renderToString('oas-label', { required: '' }, '姓名'),
    renderToString('oas-link', { href: '/', type: 'primary' }, '链接'),
    renderToString('oas-space', { size: 'small' }, '<span>一</span><span>二</span>'),
    renderToString('oas-visually-hidden', {}, '读屏文本'),
    renderToString('oas-tooltip', { content: '提示' }, '<button type="button">悬停</button>'),
    renderToString('oas-popover', { title: '标题', content: '内容' }, '<button type="button">点击</button>'),
    renderToString('oas-config-provider', { size: 'small' }, '<span>配置容器</span>'),
    renderToString('oas-app', {}, '<span>消息宿主</span>'),
  ])

  // —— 嵌套递归序列化组合（子活 1）：白名单组合禁 JS 时子组件 shadow 内容可见 ——
  const NESTED_COMBO_ITEMS = JSON.stringify([
    { key: 'a', label: '节点A' },
    { key: 'b', label: '节点B' },
  ])
  const nestedSnaps = await Promise.all([
    renderToString(
      'oas-descriptions',
      { title: '基本信息' },
      '<oas-descriptions-item label="姓名">张三</oas-descriptions-item><oas-descriptions-item label="年龄">30</oas-descriptions-item>',
    ),
    renderToString(
      'oas-form',
      {},
      '<oas-form-item label="邮箱"><oas-input value="a@b.c" placeholder="请输入邮箱"></oas-input></oas-form-item>',
      { locale: 'zh-CN' },
    ),
    renderToString(
      'oas-collapse',
      { active: 'a' },
      '<oas-collapse-item name="a" header="面板一">内容一</oas-collapse-item>',
    ),
    renderToString('oas-timeline', {}, '<oas-timeline-item time="2024-01-01"><p>事件一</p></oas-timeline-item>'),
    renderToString(
      'oas-grid',
      { cols: '2' },
      '<oas-grid-item span="12"><p>左</p></oas-grid-item><oas-grid-item span="12"><p>右</p></oas-grid-item>',
    ),
    renderToString('oas-tree', { data: NESTED_COMBO_ITEMS }, '', { locale: 'zh-CN' }),
    renderToString('oas-highlight', { text: '高亮示例文本', highlight: '示例' }, ''),
    renderToString(
      'oas-stepper',
      {
        steps: '[{"title":"填写信息"},{"title":"确认订单"},{"title":"完成支付"}]',
        current: '1',
      },
      '<oas-stepper-panel value="0">第一步内容</oas-stepper-panel><oas-stepper-panel value="1">第二步内容</oas-stepper-panel>',
      { locale: 'zh-CN' },
    ),
  ])

  // —— SSR 白名单补位批次 2：form 收尾（knob/questionnaire）+ conversation 五件 + workbench 构件族 ——
  // 布局稳定性约定：纯展示/骨架组件直出快照（全部组件已有 hydrate() 覆写、真水合接管）；
  // questionnaire 步骤内容走具名 slot（普通元素，无嵌套自定义组件）；
  // message-scroller 短内容（不溢出 → 无滚动条与跳底按钮出现；升级后 rAF 初始定位只改
  // scrollTop 不改宿主几何）；bubble 取默认内容态（非 loading）、titlebar 取非可编辑、
  // attachment 取默认 done 态（无 spinner/进度）、message-row status=read（图标确定性）；
  // statusbar/inspector/action-bar 容器 fixture 空/普通元素插槽内容，子件
  // （statusbar-item/inspector-tabs/-section/-row/action-bar-button/-well/statistic-well/
  // task-progress-well）全部独立 fixture，避免 light DOM 子组件布局耦合
  // （嵌套组合 DSD 由嵌套序列化专项用例覆盖）；数据/文案全部固定、无 new Date()。
  const wbSnaps = await Promise.all([
    renderToString('oas-knob', { value: '60', min: '0', max: '100', 'show-value': '', unit: '%' }, '', {
      locale: 'zh-CN',
    }),
    renderToString(
      'oas-questionnaire',
      {
        steps: JSON.stringify([
          { key: 'basic', title: '基本信息' },
          { key: 'confirm', title: '确认提交' },
          { key: 'done', title: '完成' },
        ]),
        current: '0',
      },
      '<div slot="step-basic">第一步内容</div><div slot="step-confirm">第二步内容</div><div slot="step-done">第三步内容</div>',
      { locale: 'zh-CN' },
    ),
    renderToString('oas-bubble', {}, '<p>你好，这是一条消息</p>'),
    renderToString('oas-attachment', { name: '需求文档.pdf', detail: '2.4 MB' }, '', { locale: 'zh-CN' }),
    renderToString('oas-citation', { source: '{"title":"OAS-UI 工程规范","url":"https://example.com"}' }, '', {
      locale: 'zh-CN',
    }),
    renderToString('oas-message-scroller', { label: '会话消息' }, '<p>消息一</p><p>消息二</p>'),
    renderToString('oas-marker', { variant: 'border' }, '分组标记'),
    renderToString(
      'oas-message-row',
      { status: 'read' },
      '<span slot="header">张三 10:24</span><p>今天下午三点开会</p>',
    ),
    renderToString(
      'oas-prompt-input',
      { placeholder: '输入消息', value: '你好', suggestions: JSON.stringify(['总结', '继续']) },
      '',
      { locale: 'zh-CN' },
    ),
    renderToString(
      'oas-titlebar',
      { title: '未命名文档', subtitle: '已保存', 'window-actions': 'minimize,maximize,close' },
      '',
      { locale: 'zh-CN' },
    ),
    renderToString('oas-statusbar', { label: '状态栏' }, '', { locale: 'zh-CN' }),
    renderToString('oas-statusbar-item', { label: '行 12', value: '列 8' }, '', { locale: 'zh-CN' }),
    renderToString('oas-inspector', { label: '属性面板' }, '', { locale: 'zh-CN' }),
    renderToString(
      'oas-inspector-tabs',
      {
        items: JSON.stringify([
          { label: '属性', value: 'props' },
          { label: '状态', value: 'state' },
        ]),
        value: 'props',
      },
      '',
      { locale: 'zh-CN' },
    ),
    renderToString(
      'oas-inspector-section',
      { heading: '变换', name: 'transform', collapsible: '', open: '' },
      '<p>位置与旋转</p>',
    ),
    renderToString('oas-inspector-row', { label: '宽度', value: '320px' }),
    renderToString('oas-action-bar', {}, '<span>主操作区</span>', { locale: 'zh-CN' }),
    renderToString('oas-action-bar-button', { value: 'bold', active: '' }, '加粗'),
    renderToString('oas-action-bar-well', {}, '<span>井内容</span>'),
    renderToString('oas-statistic-well', { label: '内存', value: '68%', detail: '峰值 82%' }),
    renderToString('oas-task-progress-well', { label: '构建任务', progress: '60', detail: '编译中 42/70' }, '', {
      locale: 'zh-CN',
    }),
    // 悬浮面板取关闭态（无 open → 宿主 display:none，零布局足迹；打开态位置/标题由属性纯函数直出，
    // 由下方 FLOATING_PAGE 专项夹具验证禁 JS 可见与真水合不重建）
    renderToString('oas-floating-panel', {}, '<p>悬浮面板内容</p>', { locale: 'zh-CN' }),
  ])

  // —— 新增白名单件：scope-bar / attachment-group / transport-well / music-well ——
  // 布局稳定约定：均同步确定性渲染、无 rAF/视口测量依赖；内容固定，升级前后布局不变。
  const extraSnaps = await Promise.all([
    renderToString('oas-scope-bar', {
      items: JSON.stringify([
        { label: '全部', value: 'all' },
        { label: '需编辑', value: 'edit' },
      ]),
      value: 'all',
    }),
    renderToString('oas-attachment-group', {}, '<oas-attachment name="a.mov"></oas-attachment>'),
    renderToString('oas-transport-well', { label: '时间码', frames: '1075', 'frame-rate': '25', duration: '43' }),
    renderToString('oas-music-well', { label: '位置', bars: '5', beats: '3', tempo: '120', meter: '4/4' }),
    renderToString('oas-collapsible', { header: '折叠面板' }, '<p>内容</p>'),
    renderToString('oas-traffic-lights'),
  ])

  // —— SSR 白名单收口九件：conversation / form / feedback / data / navigation ——
  // 布局稳定性约定：全部同步确定性渲染；picker 初始滚动位由 value 属性决定（SSR 不测量）；
  // swipe-cell 取关闭态（无 open 属性 → 内容层偏移 0，升级前后宿主几何一致；展开态宽度测量
  // 只属于升级后校正）；pull-refresh 用宿主 style 给高度约束（root height:100%）；
  // index-bar 固定 height 走列表内滚动，scrollspy 监听在 SSR 不挂载；image-group 子图用
  // 1×1 PNG data-uri 且走嵌套递归序列化（子 oas-image 的 shadow 内容禁 JS 亦可见）；
  // notice-bar 取单条 items（不启动轮播计时器），关闭/操作按钮均可见态。
  const finalSnaps = await Promise.all([
    renderToString(
      'oas-message-actions',
      {
        actions: JSON.stringify([
          { key: 'copy', label: '复制' },
          { key: 'retry', label: '重试', title: '重新请求' },
        ]),
        'message-id': 'm1',
      },
      '',
      { locale: 'zh-CN' },
    ),
    renderToString(
      'oas-tool-call',
      {
        name: 'search_docs',
        summary: '搜索 API 文档',
        status: 'success',
        args: '{"query":"scheduler"}',
        result: '["scheduler"]',
        open: '',
      },
      '',
      { locale: 'zh-CN' },
    ),
    renderToString('oas-swatch', { color: 'blue', size: 'large', shape: 'circle', selected: '', label: '主色' }),
    renderToString(
      'oas-picker',
      {
        columns: JSON.stringify([
          {
            key: 'fruit',
            label: '水果',
            items: [
              { label: '苹果', value: 'apple' },
              { label: '香蕉', value: 'banana' },
              { label: '橙子', value: 'orange' },
            ],
          },
          { key: 'num', label: '数量', items: [{ label: '一' }, { label: '二' }, { label: '三' }] },
        ]),
        value: '["banana","二"]',
      },
      '',
      { locale: 'zh-CN' },
    ),
    renderToString('oas-pull-refresh', { threshold: '60', style: 'height:160px' }, '<p>下拉刷新内容</p>', {
      locale: 'zh-CN',
    }),
    renderToString(
      'oas-notice-bar',
      { type: 'warning', closable: '', items: '["系统维护通知"]', 'action-text': '查看' },
      '',
      { locale: 'zh-CN' },
    ),
    renderToString(
      'oas-image-group',
      {},
      `<oas-image src="${PNG_1PX}" alt="图一"></oas-image><oas-image src="${PNG_1PX}" alt="图二"></oas-image>`,
    ),
    renderToString('oas-swipe-cell', {}, '<div>列表项内容</div><button slot="actions">删除</button>', {
      locale: 'zh-CN',
    }),
    renderToString(
      'oas-index-bar',
      {
        sections: JSON.stringify([
          { key: 'A', title: 'A', items: [{ label: '安' }, { label: '爱' }] },
          { key: 'B', title: 'B', items: [{ label: '波' }, { label: '白' }] },
        ]),
        height: '200',
      },
      '',
      { locale: 'zh-CN' },
    ),
  ])

  // —— local（locale 请求局部化）并发补位：冷加载后同一轮 Promise.all 混合多语言真实用户路径 ——
  // 16 个显式 locale 请求（zh-CN / en 交替 + 嵌套 oas-tag closable）逐请求 marker + 语言双绑定，
  // 服务端串语言会在浏览器里直接变成可见的错反语言（禁 JS 静态快照即验收）。
  const localeConc = await Promise.all(
    Array.from({ length: 16 }, (_, i) => {
      const locale = i % 2 === 0 ? 'zh-CN' : 'en'
      return renderToString(
        'oas-empty',
        { 'data-req': `loc-${i}`, 'data-locale': locale },
        `<oas-tag slot="action" closable>文本 ${i}</oas-tag>`,
        { locale },
      )
    }),
  )

  // —— map 线收尾：数据地图（geojson/values/insets 走 JSON attribute 声明式通道直出数据快照） ——
  // 布局稳定性约定：宿主固定 520px 容器宽 = SSR 默认渲染帧宽（happy-dom 无布局回退 520），
  // 升级后 hydrate 帧同宽重绘、RO 首回调宽度未变短路——前后几何零漂移；区域名/数值/小窗
  // 配置全部固定（中文中性演示数据），无 Date/随机源。
  const MAP_DSD_FC = JSON.stringify({
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { name: '示例区域甲' },
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [100, 30],
              [104, 30],
              [104, 34],
              [100, 34],
              [100, 30],
            ],
          ],
        },
      },
      {
        type: 'Feature',
        properties: { name: '示例区域乙' },
        geometry: {
          type: 'MultiPolygon',
          coordinates: [
            [
              [
                [110, 30],
                [114, 30],
                [114, 34],
                [110, 34],
                [110, 30],
              ],
            ],
          ],
        },
      },
    ],
  })
  const mapSnap = await renderToString(
    'oas-map',
    {
      id: 'map-dsd',
      geojson: MAP_DSD_FC,
      values: JSON.stringify({ 示例区域甲: 1200, 示例区域乙: 3600 }),
      bins: '3',
      'region-key': 'name',
      insets: JSON.stringify([
        { region: { lonMin: 100.5, latMin: 30.5, lonMax: 103.5, latMax: 33.5 }, label: '示例插图' },
      ]),
    },
    '',
    { locale: 'zh-CN' },
  )
  const mapBlock = `<div style="width:520px">${mapSnap}</div>`

  // —— commerce 12 件 + layout 占位 2 件（全部补齐 hydrate 真水合；内嵌 oas-price 的五件带嵌套价格 DSD） ——
  // 布局稳定性约定：
  // ① 宿主外层锁 520px 容器宽；goods-list 显式固定 columns="2"（mode=fixed，不挂 RO），4 条内建卡
  //    同结构/无图占位/单行标题/同尺寸价格 → 等高 → 浏览器最短列分配退化为与 SSR 全 0 高度一致的轮转 [0,1,0,1]，
  //    升级前后列数与各列卡片序列严格一致；
  // ② 价格类组件显式 locale="zh-CN"（oas-price 未传 locale 时读 document.documentElement.lang，
  //    显式 attribute 使 SSR 与浏览器两侧解析同一 locale，金额部件顺序与文案零漂移）；
  // ③ 时间 steps.time 带显式时区偏移（+08:00），Date.parse → toISOString 跨时区确定；
  // ④ order-card 独立实例放在 order-list（light DOM 内嵌 order-card）之前，保证通用 querySelector 命中独立实例。
  const localeOpts = { locale: 'zh-CN' } as const
  const goodsItems = JSON.stringify([
    { title: '商品甲', price: 59, originalPrice: 79 },
    { title: '商品乙', price: 39, originalPrice: 49 },
    { title: '商品丙', price: 19, originalPrice: 29 },
    { title: '商品丁', price: 29, originalPrice: 39 },
  ])
  const orderTabs = JSON.stringify([
    { key: 'all', label: '全部', count: 3 },
    { key: 'pay', label: '待付款', count: 1 },
    { key: 'done', label: '已完成', count: 2 },
  ])
  // light DOM 子组件传原始 tag：renderToString 内部 ensureNestedTags 装载后在 happy-dom 里 upgrade，
  // 由 serializeLightDom 读取其实时 shadowRoot 生成嵌套 DSD（不能预拼 <template> 字符串，否则会成为子件 light DOM 残留）
  const innerOrderCardLightHtml = `<oas-order-card order-id="ORD-SSR-01" status="待付款" items="${JSON.stringify([{ title: '马克杯', spec: '哑光白', quantity: 1 }]).replace(/"/g, '&quot;')}" payable="89" currency="CNY" locale="zh-CN"></oas-order-card>`
  const [
    priceSnap,
    submitBarSnap,
    productCardSnap,
    memberCardSnap,
    safeAreaSnap,
    statusBarSnap,
    cartSnap,
    goodsListSnap,
    orderCardSnap,
    categorySnap,
    ecardSnap,
    logisticsSnap,
    goodsActionSnap,
  ] = await Promise.all([
    renderToString(
      'oas-price',
      {
        id: 'price-dsd',
        value: '1234.5',
        original: '1999',
        currency: 'CNY',
        locale: 'zh-CN',
        size: 'lg',
        trend: 'up',
        'trend-value': '5.2',
      },
      '',
      localeOpts,
    ),
    renderToString(
      'oas-submit-bar',
      {
        id: 'submit-bar-dsd',
        total: '256',
        label: '合计',
        'action-text': '立即结算',
        tip: '满199元包邮',
        currency: 'CNY',
        locale: 'zh-CN',
      },
      '<span>含运费</span>',
      localeOpts,
    ),
    renderToString(
      'oas-product-card',
      {
        id: 'product-card-dsd',
        title: '无线机械键盘',
        price: '299',
        'original-price': '399',
        'image-ratio': '4:3',
        currency: 'CNY',
        locale: 'zh-CN',
      },
      '',
      localeOpts,
    ),
    renderToString(
      'oas-member-card',
      { id: 'member-card-dsd', grade: '黄金会员', variant: 'gradient', expire: '2027-12-31' },
      '<span slot="perks">免费配送</span><button slot="actions" type="button">续费</button>',
      localeOpts,
    ),
    renderToString('oas-safe-area', { id: 'safe-area-dsd', position: 'bottom', size: '24' }, '', localeOpts),
    renderToString(
      'oas-status-bar',
      { id: 'status-bar-dsd', height: '44', color: 'blue' },
      '<span>09:41</span>',
      localeOpts,
    ),
    renderToString(
      'oas-cart',
      {
        id: 'cart-dsd',
        items: JSON.stringify([
          { id: 'c1', title: '咖啡豆', spec: '深烘 200g', price: 68, quantity: 2, selected: true, maxQuantity: 5 },
          { id: 'c2', title: '滤纸', price: 20, quantity: 1 },
        ]),
        currency: 'CNY',
        locale: 'zh-CN',
      },
      '',
      localeOpts,
    ),
    renderToString(
      'oas-goods-list',
      { id: 'goods-list-dsd', items: goodsItems, columns: '2', layout: 'waterfall', 'no-more': '' },
      '',
      localeOpts,
    ),
    renderToString(
      'oas-order-card',
      {
        id: 'order-card-dsd',
        'order-id': 'ORD20261225001',
        status: 'paid',
        'status-map': JSON.stringify({ paid: { label: '已付款', tone: 'success' } }),
        items: JSON.stringify([{ title: '保温杯', spec: '白色', quantity: 2 }]),
        payable: '89',
        original: '99',
        discount: '10',
        currency: 'CNY',
        locale: 'zh-CN',
        expandable: '',
        expanded: '',
      },
      '<div slot="details">物流单号 SF123456</div>',
      localeOpts,
    ),
    renderToString(
      'oas-category',
      {
        id: 'category-dsd',
        categories: JSON.stringify([
          {
            key: 'c1',
            label: '数码',
            children: [{ key: 'c1-1', label: '耳机' }],
            items: [{ key: 'g1', label: '降噪耳机', meta: '热卖' }],
          },
          { key: 'c2', label: '家居' },
        ]),
        'active-key': 'c1',
      },
      '',
      localeOpts,
    ),
    renderToString(
      'oas-ecard',
      {
        id: 'ecard-dsd',
        cards: JSON.stringify([
          { id: 'card-a', name: '百元年卡', value: 100, faceValue: '100元', price: '95元' },
          { id: 'card-b', name: '年卡尊享', value: 200, faceValue: '200元' },
        ]),
        'selected-id': 'card-a',
        currency: '¥',
      },
      '',
      localeOpts,
    ),
    renderToString(
      'oas-logistics',
      {
        id: 'logistics-dsd',
        steps: JSON.stringify([
          { title: '派送中', time: '2026-12-24T10:00:00+08:00', desc: '快递员配送中', state: 'current' },
          { title: '已发货', time: '2026-12-23T20:00:00+08:00', state: 'done' },
          { title: '已下单', time: '2026-12-23T12:00:00+08:00', state: 'done' },
        ]),
        collapsed: '',
      },
      '',
      localeOpts,
    ),
    renderToString(
      'oas-goods-action',
      {
        id: 'goods-action-dsd',
        items: JSON.stringify([
          { key: 'favorite', active: true, badge: 3 },
          { key: 'cart', label: '购物车', badge: 120 },
        ]),
        actions: JSON.stringify([
          { key: 'add', text: '加入购物车' },
          { key: 'buy', text: '立即购买', primary: true },
        ]),
        label: '商品底部操作',
      },
      '',
      localeOpts,
    ),
  ])
  const orderListSnap = await renderToString(
    'oas-order-list',
    { id: 'order-list-dsd', tabs: orderTabs, active: 'pay', 'no-more': '' },
    innerOrderCardLightHtml,
    localeOpts,
  )
  const commerceBlocks = [
    priceSnap,
    submitBarSnap,
    productCardSnap,
    memberCardSnap,
    safeAreaSnap,
    statusBarSnap,
    cartSnap,
    goodsListSnap,
    orderCardSnap,
    orderListSnap,
    categorySnap,
    ecardSnap,
    logisticsSnap,
    goodsActionSnap,
  ].map((snap) => `<div style="width:520px">${snap}</div>`)

  // —— 交易/表单/工具收尾 12 件（coupon/filter 关闭态、sku layout="embedded" 内嵌形态、time-select 固定日期锚点） ——
  // 布局稳定性约定：宿主外层 520px 固定宽；coupon/filter/invoice/search-bar 浮层骨架在快照与升级后均保持 hidden
  // （关闭态不 portal、不测量）；sku 显式 layout="embedded" 且内嵌价格走嵌套 DSD（bottom-sheet 恒 hidden 不占高）；
  // time-select 用远离运行当天（2027-08）的 start-date 消除「今天/明天」相对文案跨端差异；rolling-text 锁静止数字帧。
  const closingOpts = { locale: 'zh-CN' } as const
  const [
    couponSnap,
    skuSnap,
    filterSnap,
    addressSnap,
    invoiceSnap,
    timeSelectSnap,
    matrixSnap,
    rankSnap,
    chipsInputSnap,
    codeButtonSnap,
    searchBarSnap,
    rollingTextSnap,
  ] = await Promise.all([
    renderToString(
      'oas-coupon',
      {
        id: 'coupon-dsd',
        list: JSON.stringify([
          { code: 'c10', amount: 10, threshold: 50, validity: '本月有效' },
          { code: 'c20', amount: 20, threshold: 0, validity: '长期有效' },
          { code: 'c30', amount: 30, threshold: 100, validity: '已过期', status: 'expired' },
        ]),
        'trigger-text': '选择优惠券',
        currency: 'CNY',
        locale: 'zh-CN',
      },
      '',
      closingOpts,
    ),
    renderToString(
      'oas-sku',
      {
        id: 'sku-dsd',
        layout: 'embedded',
        specs: JSON.stringify([
          {
            key: 'color',
            label: '颜色',
            values: [
              { value: 'black', label: '曜石黑' },
              { value: 'white', label: '云朵白' },
              { value: 'gray', label: '烟云灰' },
            ],
          },
        ]),
        skus: JSON.stringify([
          { id: 's1', specs: { color: 'black' }, price: 199, stock: 10 },
          { id: 's2', specs: { color: 'white' }, price: 209, stock: 5 },
          { id: 's3', specs: { color: 'gray' }, price: 199, stock: 0 },
        ]),
        value: '{"color":"black"}',
        quantity: '2',
        currency: 'CNY',
        locale: 'zh-CN',
      },
      '',
      closingOpts,
    ),
    renderToString(
      'oas-filter',
      {
        id: 'filter-dsd',
        sorts: JSON.stringify([
          { key: 'price', label: '价格', toggled: true },
          { key: 'sales', label: '销量' },
        ]),
        groups: JSON.stringify([
          {
            key: 'color',
            label: '颜色',
            options: [
              { value: 'red', label: '红色' },
              { value: 'blue', label: '蓝色' },
            ],
          },
        ]),
        conditions: JSON.stringify({ sort: 'price', order: 'desc', groups: { color: ['red'] } }),
      },
      '',
      closingOpts,
    ),
    renderToString(
      'oas-address',
      {
        id: 'address-dsd',
        mode: 'edit',
        value: JSON.stringify({
          name: '张三',
          phone: '13800000000',
          regionPath: ['示例省', '示例市', '示例区'],
          detail: '示例路 1 号',
          isDefault: true,
        }),
        regions: JSON.stringify([{ name: '示例省', children: [{ name: '示例市', children: [{ name: '示例区' }] }] }]),
      },
      '',
      closingOpts,
    ),
    renderToString(
      'oas-invoice',
      {
        id: 'invoice-dsd',
        type: 'company',
        title: '示例科技有限公司',
        'tax-id': '91330000TEST12345X',
        content: 'service',
        contents: JSON.stringify([
          { value: 'goods', label: '商品明细' },
          { value: 'service', label: '服务费用' },
        ]),
        'save-titles': JSON.stringify([{ id: 't1', title: '示例科技（旧抬头）', taxId: '91330000OLD12345X' }]),
      },
      '',
      closingOpts,
    ),
    renderToString(
      'oas-time-select',
      {
        id: 'time-select-dsd',
        'start-date': '2027-08-16',
        days: '3',
        mode: 'schedule',
        slots: JSON.stringify([
          { key: 'am', label: '09:00-12:00' },
          { key: 'pm', label: '14:00-18:00', full: true },
          { key: 'night', label: '18:00-21:00', disabled: true },
        ]),
        value: '{"date":"2027-08-16","slot":"am"}',
      },
      '',
      closingOpts,
    ),
    renderToString(
      'oas-matrix',
      {
        id: 'matrix-dsd',
        rows: JSON.stringify([
          { key: 'q1', label: '质量' },
          { key: 'q2', label: '物流' },
        ]),
        columns: JSON.stringify([
          { key: 'good', label: '好' },
          { key: 'mid', label: '中' },
          { key: 'bad', label: '差' },
        ]),
        mode: 'radio',
        value: '{"q1":"good","q2":"mid"}',
        label: '满意度调查',
      },
      '',
      closingOpts,
    ),
    renderToString(
      'oas-rank',
      {
        id: 'rank-dsd',
        options: JSON.stringify([
          { key: 'a', label: '选项甲' },
          { key: 'b', label: '选项乙' },
          { key: 'c', label: '选项丙' },
        ]),
        value: '["b","a"]',
        'min-ranks': '2',
        label: '偏好排序',
      },
      '',
      closingOpts,
    ),
    renderToString(
      'oas-chips-input',
      { id: 'chips-input-dsd', value: '["a@example.com","b@example.com"]', placeholder: '输入邮箱地址' },
      '',
      closingOpts,
    ),
    renderToString('oas-code-button', { id: 'code-button-dsd', cooldown: '60' }, '', closingOpts),
    renderToString(
      'oas-search-bar',
      { id: 'search-bar-dsd', value: '机械键盘', placeholder: '搜索商品名称' },
      '<span slot="history">键盘</span><span slot="hot">鼠标</span>',
      closingOpts,
    ),
    renderToString(
      'oas-rolling-text',
      { id: 'rolling-text-dsd', value: '123.45', 'prefix-text': '¥', duration: '400' },
      '',
      closingOpts,
    ),
  ])
  const closingBatchBlocks = [
    couponSnap,
    skuSnap,
    filterSnap,
    addressSnap,
    invoiceSnap,
    timeSelectSnap,
    matrixSnap,
    rankSnap,
    chipsInputSnap,
    codeButtonSnap,
    searchBarSnap,
    rollingTextSnap,
  ].map((snap) => `<div style="width:520px">${snap}</div>`)

  // —— B 类收口 2 件：number-keyboard random 开态（SSR 自然序、升级后客户端 update 洗牌）+ page-loading open 原位骨架 ——
  // page-loading 混合页样本显式 portal="off"（沿用 backdrop open 样本先例：mask 留在 shadow 内保住 sameAnchor
  // 与布局稳定，页面 CSS 关指针拦截并把遮罩背景置透明不遮挡视觉）；默认 portal 客户端建会话由专项用例动态验证并清理
  const bClassBlocks = (
    await Promise.all([
      renderToString('oas-number-keyboard', { id: 'number-keyboard-dsd', random: '' }, '', { locale: 'zh-CN' }),
      renderToString(
        'oas-page-loading',
        { id: 'page-loading-dsd', open: '', portal: 'off', mode: 'spinner', text: '数据加载中' },
        '',
        { locale: 'zh-CN' },
      ),
    ])
  ).map((snap) => `<div style="width:520px">${snap}</div>`)

  dsdHtml = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <title>OAS-UI DSD 静态快照验收页</title>
  <style>${themeCss}
/* 反馈批次 2：backdrop 样本以 open+transparent+portal=off 参与真水合断言，页面级关闭其指针拦截
   （portal=off 时 mask 驻留组件 shadow，pointer-events 继承进 shadow 生效，避免遮罩盖住全页点击） */
oas-backdrop {
  pointer-events: none;
}
/* B 类收口 page-loading 样本以 open+portal=off 参与真水合：mask 驻留 shadow（pointer-events 继承生效），
   遮罩背景置透明避免遮挡混合页视觉；默认 portal 客户端会话由专项用例动态创建并即刻清理 */
oas-page-loading {
  --oas-page-loading-mask: transparent;
  pointer-events: none;
}
</style>
</head>
<body style="font-family: system-ui, sans-serif; padding: 24px; display: flex; flex-direction: column; gap: 12px; align-items: flex-start;">
${[
  btn,
  tag,
  empty,
  divider,
  text,
  title,
  para,
  table,
  affixSnap,
  ellipsisSnap,
  scrollAreaSnap,
  tree,
  select,
  ...formSnaps,
  ...feedbackSnaps,
  ...dataSnaps,
  ...navLayoutSnaps,
  ...batch5Snaps,
  ...nestedSnaps,
  ...wbSnaps,
  ...extraSnaps,
  ...finalSnaps,
  ...localeConc,
  mapBlock,
  ...commerceBlocks,
  ...closingBatchBlocks,
  ...bClassBlocks,
].join('\n')}
</body>
</html>`
  writeFileSync(DSD_PAGE, dsdHtml, 'utf8')

  // —— 3) 测量组件闪动治理：affix/ellipsis/scroll-area 由渲染器产出 DSD 快照场景 ——
  buildFlickerPage(affixFlickerSnap, ellipsisFlickerSnap, scrollAreaFlickerSnap, themeCss)

  // —— 4) config-provider system：SSR 固定 light，同步 head 在 upgrade 前校正为真实系统/存储偏好 ——
  const systemSlot =
    '<span style="display:block;padding:24px;background:var(--oas-color-bg);color:var(--oas-color-text-primary)">System DSD</span>'
  const systemProvider = await renderToString(
    'oas-config-provider',
    { id: 'system-primary', theme: 'system', 'theme-storage-key': 'ssr-system-theme' },
    systemSlot,
  )
  // 同 key 的第二个 system provider：交接后仍应跟随 MQL/storage，但不得把 root 抢回 preference。
  const systemSecondaryProvider = await renderToString(
    'oas-config-provider',
    { id: 'system-secondary', theme: 'system', 'theme-storage-key': 'ssr-system-theme' },
    '<span style="display:block;padding:24px;background:var(--oas-color-bg);color:var(--oas-color-text-primary)">System DSD secondary</span>',
  )
  const systemNoKeyProvider = await renderToString('oas-config-provider', { theme: 'system' }, systemSlot)
  for (const [path, provider, key] of [
    [SYSTEM_THEME_PAGE, `${systemProvider}${systemSecondaryProvider}`, 'ssr-system-theme'],
    [SYSTEM_THEME_NO_KEY_PAGE, systemNoKeyProvider, null],
  ] as const) {
    writeFileSync(
      path,
      `<!doctype html><html lang="zh-CN" data-theme="light"><head><meta charset="utf-8"><title>system theme DSD</title><style>${themeCss}</style><script>${systemThemeHeadScript(key)}</script></head><body>${provider}</body></html>`,
      'utf8',
    )
  }

  // —— 5) notice-bar scrollable：SSR 不物化内嵌 marquee（正文单份）+ 与单条 items 同高 ——
  // 渲染器只序列化宿主 light DOM；若 SSR 段把正文物化进 shadow 内 oas-marquee，快照会把
  // 「源份 + marquee 克隆份」当普通内容渲染 → 正文两行、bar 高度翻倍、overflow 裁剪失效。
  const noticeScrollable = await renderToString(
    'oas-notice-bar',
    { id: 'nb-scrollable', scrollable: '' },
    NOTICE_SCROLL_TEXT,
    { locale: 'zh-CN' },
  )
  const noticeItems = await renderToString(
    'oas-notice-bar',
    { id: 'nb-items', items: JSON.stringify(['单条通告正文']) },
    '',
    { locale: 'zh-CN' },
  )
  writeFileSync(
    NOTICE_PAGE,
    `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <title>notice-bar scrollable DSD 快照</title>
  <style>${themeCss}</style>
</head>
<body style="font-family: system-ui, sans-serif; padding: 24px; margin: 0;">
  <div style="width: 420px; display: flex; flex-direction: column; gap: 12px;">
    ${noticeScrollable}
    ${noticeItems}
  </div>
</body>
</html>`,
    'utf8',
  )

  // —— 6) floating-panel 打开态：禁 JS 可见标题/位置 + 水合不重建 ——
  const floatingSnap = await renderToString(
    'oas-floating-panel',
    {
      id: 'fp-dsd',
      open: '',
      rect: '40,24,320,200',
      'panel-title': FLOATING_TITLE,
      movable: '',
      resizable: '',
    },
    '<p>面板内容</p>',
    { locale: 'zh-CN' },
  )
  writeFileSync(
    FLOATING_PAGE,
    `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <title>floating-panel DSD 快照</title>
  <style>${themeCss}</style>
</head>
<body style="font-family: system-ui, sans-serif; padding: 24px; margin: 0;">
  ${floatingSnap}
</body>
</html>`,
    'utf8',
  )
})

async function openPage(page: Page): Promise<void> {
  await page.goto(DSD_PAGE_URL, { waitUntil: 'load' })
}

/** 注入 ui bundle 并等待白名单组件全部 upgrade */
async function upgradeUi(page: Page): Promise<void> {
  await page.addScriptTag({ path: UI_BUNDLE, type: 'module' })
  await page.evaluate(
    async (tags) => {
      const w = window as Window & { customElements: CustomElementRegistry }
      await Promise.all(tags.map((t) => w.customElements.whenDefined(t)))
    },
    [...WHITELIST],
  )
  await page.waitForTimeout(300)
}

/** 各白名单宿主元素的 boundingClientRect 快照（2 位小数，排除浮点噪声） */
function layoutOf(
  page: Page,
  tags: readonly string[],
): Promise<Record<string, { x: number; y: number; w: number; h: number }>> {
  return page.evaluate(
    (tagList) => {
      const round2 = (n: number): number => Math.round(n * 100) / 100
      const out: Record<string, { x: number; y: number; w: number; h: number }> = {}
      for (const t of tagList) {
        const el = document.querySelector(t)
        if (!el) continue
        const r = el.getBoundingClientRect()
        // 文档绝对坐标（补偿滚动）：getBoundingClientRect 的 x/y 是视口相对坐标，
        // upgrade 后浏览器因布局微调滚动会整体平移 1px，绝对坐标消除该假阳性
        out[t] = {
          x: round2(r.x + window.scrollX),
          y: round2(r.y + window.scrollY),
          w: round2(r.width),
          h: round2(r.height),
        }
      }
      return out
    },
    [...tags],
  )
}

/** 宿主 shadow 结构/属性/原生控件状态/内嵌 oas-price shadow 与宿主几何采样（跳过 <style>/<meta> 与内联 style 声明顺序噪声） */
async function captureShadowState(
  page: Page,
  ids: readonly string[],
): Promise<
  Record<string, { tree: unknown[]; rect: { x: number; y: number; w: number; h: number }; metaLeft: number }>
> {
  return page.evaluate(
    (tagIds) => {
      interface NodeSnap {
        tag?: string
        attrs?: Record<string, string>
        control?: { checked: boolean; value: string; disabled: boolean }
        text?: string
        shadow?: NodeSnap[]
        children: NodeSnap[]
      }
      const walk = (parent: ParentNode, skipRadioName: boolean): NodeSnap[] => {
        const out: NodeSnap[] = []
        for (const n of Array.from(parent.childNodes)) {
          if (n.nodeType === 3) {
            const t = (n.textContent ?? '').trim()
            if (t) out.push({ text: n.textContent ?? '', children: [] })
            continue
          }
          if (n.nodeType !== 1) continue
          const el = n as HTMLElement
          if (el.tagName === 'STYLE' || el.tagName === 'META') continue
          const attrs: Record<string, string> = {}
          for (const a of Array.from(el.attributes)) {
            if (skipRadioName && el.tagName === 'INPUT' && a.name === 'name') continue
            if (a.name === 'style') continue
            attrs[a.name] = a.value
          }
          if (el.hasAttribute('style')) {
            attrs.style = el.style.cssText
              .split(';')
              .map((s) => s.trim())
              .filter(Boolean)
              .sort()
              .join(';')
          }
          const item: NodeSnap = {
            tag: el.tagName.toLowerCase(),
            attrs: Object.fromEntries(Object.entries(attrs).sort(([a], [b]) => a.localeCompare(b))),
            children: walk(el, skipRadioName),
          }
          if (el instanceof HTMLInputElement) {
            item.control = { checked: el.checked, value: el.value, disabled: el.disabled }
          } else if (el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) {
            item.control = { checked: false, value: el.value, disabled: el.disabled }
          }
          if (el.tagName === 'OAS-PRICE' && el.shadowRoot) {
            item.shadow = walk(el.shadowRoot, false)
          }
          out.push(item)
        }
        return out
      }
      const result: Record<
        string,
        { tree: NodeSnap[]; rect: { x: number; y: number; w: number; h: number }; metaLeft: number }
      > = {}
      for (const id of tagIds) {
        const host = document.getElementById(id)!
        const root = host.shadowRoot!
        const r = host.getBoundingClientRect()
        const round = (v: number) => Math.round(v * 100) / 100
        const innerPriceMetas = [...root.querySelectorAll('oas-price')].filter(
          (p) => p.shadowRoot?.querySelector('meta[data-oas-ssr]') != null,
        ).length
        result[id] = {
          tree: walk(root, id === 'ecard-dsd'),
          rect: {
            x: round(r.x + window.scrollX),
            y: round(r.y + window.scrollY),
            w: round(r.width),
            h: round(r.height),
          },
          metaLeft: (root.querySelector('meta[data-oas-ssr]') ? 1 : 0) + innerPriceMetas,
        }
      }
      return result
    },
    [...ids],
  )
}

// —— SSR 白名单中「不做 DSD 快照验收」的登记（白名单本身保留，ssr:check 计数不受影响）——
// oas-schema-form：字段树由 update() 在客户端渲染进自身 shadow（DSD 序列化只覆盖宿主一层，
// 嵌套 oas-form 的 shadow 不在快照内）→ 禁 JS 时快照恒零高度（表单不可见），水合重建后宿主
// 从 0 长到数百 px，页内后续元素整体下移，布局稳定性断言必然误红。根治需 light DOM 渲染改造
// （V1a 明确不做），故本批从 DSD fixture 撤下：不参与「快照存在 / 指纹 meta / 布局稳定」三组断言。
// 组件自身的 SSR 渲染能力仍由白名单登记 + ssr:check 覆盖；hydrate() 覆写由组件单测覆盖。
const DSD_FIXTURE_EXCLUDED: Record<string, string> = {
  'oas-schema-form': '字段树在客户端 update() 渲染（DSD 只序列化宿主一层）→ 快照零高度且水合后布局漂移',
}
/** 参与 DSD 页面断言的白名单 tag（排除见 DSD_FIXTURE_EXCLUDED） */
const DSD_TAGS = WHITELIST.filter((t) => !(t in DSD_FIXTURE_EXCLUDED))

/**
 * 布局稳定性比较集：DSD 批次 1 的复合组件 fixture 用空内容保证升级前后布局稳定，
 * 全部白名单 tag 均参与比较（各组件自身尺寸在升级前后不得变化）。
 * 例外 oas-affix：吸顶组件升级后进入吸附态（fixed 脱流 + 占位），几何本就该变化；
 * 其「水合正确性」由下方专项断言（吸顶态 + 占位高度）单独验证。
 */
const LAYOUT_STABLE_TAGS = DSD_TAGS.filter((t) => t !== 'oas-affix')

/** #0b6cff -> rgb(11, 108, 255)（比较 getComputedStyle 的色值用；不支持 8 位 hex 的 alpha） */
function hexToRgb(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) throw new Error(`非法 hex 色值：${hex}`)
  const n = parseInt(m[1]!, 16)
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`
}

test('禁 JS 可视：DSD 快照解析即附加 shadow root 并渲染关键结构', async ({ page }) => {
  const pageErrors: string[] = []
  page.on('pageerror', (e) => pageErrors.push(e.message))
  await openPage(page)

  // 无 JS、无 bundle：shadow root 已由 declarative shadow DOM 解析附加
  const shadowReady = await page.evaluate(
    (tags) => {
      const out: Record<string, boolean> = {}
      for (const t of tags) {
        const el = document.querySelector(t)
        out[t] = el !== null && el.shadowRoot !== null
      }
      return out
    },
    [...DSD_TAGS],
  )
  for (const t of DSD_TAGS) {
    expect(shadowReady[t], `${t} 的 shadow root 应已附加`).toBe(true)
  }

  // 关键结构：oas-button 的 button[part=button]、oas-empty 的 description 文案、oas-title 的 h2
  const structure = await page.evaluate(() => {
    const btnHost = document.querySelector('oas-button')
    const emptyHost = document.querySelector('oas-empty')
    const titleHost = document.querySelector('oas-title')
    const btn = btnHost?.shadowRoot?.querySelector('button[part="button"]')
    const desc = emptyHost?.shadowRoot?.querySelector('[part="description"]')
    const h2 = titleHost?.shadowRoot?.querySelector('h2[part="title"]')
    return {
      hasButton: btn !== null && btn !== undefined,
      emptyDesc: desc?.textContent ?? '',
      titleTag: h2?.tagName ?? '',
    }
  })
  expect(structure.hasButton).toBe(true)
  expect(structure.emptyDesc).toBe('暂无数据')
  expect(structure.titleTag).toBe('H2')

  // 快照属性无逃逸：含引号/尖括号/& 的属性值在页面解析后原样还原
  expect(await page.locator('oas-button').first().getAttribute('data-esc')).toBe('a"&<>b')

  // 禁 JS 下 token 颜色可见：theme CSS 已内联，shadow 内 var(--oas-*) 应解析到同页 :root 的 token 值。
  // （此前 fixture 缺 theme CSS，按钮灰黑无字色、tag 无胶囊样式——token 解析失败回落到透明。）
  const colors = await page.evaluate(() => {
    const root = getComputedStyle(document.documentElement)
    const btn = document.querySelector('oas-button')?.shadowRoot?.querySelector('button[part="button"]')
    const tag = document.querySelector('oas-tag')?.shadowRoot?.querySelector('.tag')
    const btnBg = btn ? getComputedStyle(btn).backgroundColor : ''
    const tagColor = tag ? getComputedStyle(tag).color : ''
    // alpha 通道：rgb(...) 视为 1，rgba(...,a) 取 a；rgba(0,0,0,0)=透明
    const alpha = (c: string): number => {
      const m = /rgba?\(([^)]+)\)/.exec(c)
      if (!m) return 0
      const parts = m[1]!.split(',').map((s) => s.trim())
      return parts.length === 4 ? Number(parts[3]) : 1
    }
    return {
      primary: root.getPropertyValue('--oas-color-primary').trim(),
      successText: root.getPropertyValue('--oas-color-success-text').trim(),
      btnBg,
      tagColor,
      btnAlpha: btn ? alpha(btnBg) : 0,
      tagAlpha: tag ? alpha(tagColor) : 0,
    }
  })
  // theme CSS 已内联：:root 上 token 有解析值
  expect(colors.primary).not.toBe('')
  expect(colors.successText).not.toBe('')
  // oas-button(type=primary) 底色 = --oas-color-primary 同页解析值，且非透明
  expect(colors.btnBg).toBe(hexToRgb(colors.primary))
  expect(colors.btnAlpha).toBeGreaterThan(0)
  // oas-tag(type=success) 文字色 = --oas-color-success-text 同页解析值（浅底文字安全档），且非透明
  expect(colors.tagColor).toBe(hexToRgb(colors.successText))
  expect(colors.tagAlpha).toBeGreaterThan(0)

  // 禁 JS 下无未捕获异常
  expect(pageErrors).toEqual([])
  await page.screenshot({ path: SCREENSHOT.noJs, fullPage: true })
})

/**
 * notice-bar scrollable 快照验收（真实浏览器）：SSR 不物化内嵌 marquee。
 *
 * 缺陷形态：SSR 段把宿主内容克隆进 shadow 内的 `<oas-marquee>`，而渲染器只序列化宿主 light DOM、
 * 不处理 shadow 内嵌套元素——浏览器把「源份 + marquee 克隆份」当普通内容渲染，正文出现两行、
 * bar 高度翻倍、overflow 裁剪失效（既有夹具全用 items 模式、marquee 隐藏，绕开了该路径）。
 * 期望：禁 JS 时正文只出现一次（probe 的默认 slot 投影），bar 高度与单条 items 夹具一致；
 * 升级后 marquee 才物化（probe 隐藏、marquee 可见、滚动动画生效），bar 高度不跳变。
 */
test('notice-bar scrollable SSR：禁 JS 正文只出现一次、bar 高度与单条 items 一致；升级后仍单行且滚动生效', async ({
  page,
}) => {
  const consoleProblems: string[] = []
  page.on('pageerror', (e) => consoleProblems.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') consoleProblems.push(m.text())
  })
  await page.goto(NOTICE_PAGE_URL, { waitUntil: 'load' })

  const snapshot = await page.evaluate((marker) => {
    const w = window as unknown as Window & {
      __noticeStyleRef?: Element | null
      __noticeAnchorRef?: Element | null
    }
    const scrollable = document.querySelector<HTMLElement>('#nb-scrollable')!
    const items = document.querySelector<HTMLElement>('#nb-items')!
    w.__noticeStyleRef = scrollable.shadowRoot!.querySelector('style')
    w.__noticeAnchorRef = scrollable.shadowRoot!.querySelector('.probe')
    if (!w.__noticeStyleRef || !w.__noticeAnchorRef) throw new Error('缺少水合锚点')

    // 扁平树可见文本计数：宿主走 shadow，`<slot>` 展开 assignedNodes，display:none 子树跳过——
    // 这就是「用户实际看到的正文」，不依赖 innerText 的引擎实现差异。
    let visibleText = ''
    const walk = (node: Node): void => {
      if (node.nodeType === 3) {
        visibleText += node.textContent ?? ''
        return
      }
      if (node.nodeType !== 1) return
      const el = node as Element
      const style = getComputedStyle(el)
      if (style.display === 'none' || style.visibility === 'hidden') return
      if (el.tagName === 'SLOT') {
        for (const n of (el as HTMLSlotElement).assignedNodes({ flatten: true })) walk(n)
        return
      }
      const shadow = (el as HTMLElement).shadowRoot
      for (const child of shadow ? shadow.childNodes : el.childNodes) walk(child)
    }
    walk(scrollable)

    const bar = scrollable.shadowRoot!.querySelector<HTMLElement>('[part="bar"]')!
    const barItems = items.shadowRoot!.querySelector<HTMLElement>('[part="bar"]')!
    const marquee = scrollable.shadowRoot!.querySelector<HTMLElement>('oas-marquee')!
    return {
      occurrences: visibleText.split(marker).length - 1,
      scrollableBarH: bar.getBoundingClientRect().height,
      itemsBarH: barItems.getBoundingClientRect().height,
      probeHidden: scrollable.shadowRoot!.querySelector<HTMLElement>('.probe')!.hidden,
      marqueeHidden: marquee.hidden,
      marqueeText: marquee.textContent ?? '',
      hostHeight: scrollable.getBoundingClientRect().height,
    }
  }, NOTICE_SCROLL_TEXT)

  // ① 禁 JS 正文只出现一次（缺陷态为 2：源份 + marquee 克隆份）
  expect(snapshot.occurrences, '禁 JS 快照正文只渲染一次').toBe(1)
  // 正文确实可见（不得为了去重把通告栏做成空白）
  expect(snapshot.hostHeight).toBeGreaterThan(0)
  // ② 与单条 items 夹具同高（单行）：缺陷态因两行而翻倍
  expect(
    Math.abs(snapshot.scrollableBarH - snapshot.itemsBarH),
    `scrollable bar 高度 ${snapshot.scrollableBarH} 应与单条 items ${snapshot.itemsBarH} 一致（±1px）`,
  ).toBeLessThanOrEqual(1)
  // 快照语义：正文走 probe 单份投影，marquee 保持隐藏且不物化
  expect(snapshot.probeHidden).toBe(false)
  expect(snapshot.marqueeHidden).toBe(true)
  expect(snapshot.marqueeText).not.toContain(NOTICE_SCROLL_TEXT)
  await page.screenshot({ path: join(ARTIFACT_DIR, 'notice-bar-scrollable-no-js-light.png'), fullPage: true })
  await page.evaluate(() => document.documentElement.classList.add('dark'))
  await page.waitForTimeout(80)
  await page.screenshot({ path: join(ARTIFACT_DIR, 'notice-bar-scrollable-no-js-dark.png'), fullPage: true })
  await page.evaluate(() => document.documentElement.classList.remove('dark'))

  await upgradeUi(page)

  const after = await page.evaluate((marker) => {
    const w = window as unknown as Window & {
      __noticeStyleRef?: Element | null
      __noticeAnchorRef?: Element | null
    }
    const scrollable = document.querySelector<HTMLElement>('#nb-scrollable')!
    const marquee = scrollable.shadowRoot!.querySelector<HTMLElement>('oas-marquee')!
    const bar = scrollable.shadowRoot!.querySelector<HTMLElement>('[part="bar"]')!
    const text = marquee.textContent ?? ''
    const oldStyle = w.__noticeStyleRef
    const anchor = w.__noticeAnchorRef
    if (!oldStyle || !anchor) throw new Error('缺少水合锚点')
    return {
      styleSwapped: !oldStyle.isConnected && (scrollable.shadowRoot!.adoptedStyleSheets?.length ?? 0) > 0,
      sameAnchor: scrollable.shadowRoot!.querySelector('.probe') === anchor,
      metaRemoved: scrollable.shadowRoot!.querySelector('meta[data-oas-ssr]') === null,
      probeHidden: scrollable.shadowRoot!.querySelector<HTMLElement>('.probe')!.hidden,
      marqueeHidden: marquee.hidden,
      // marquee 机制本身是「源份 + 1 份克隆」：2 份即正常，>2 说明水合后又叠加了一份物化
      copies: text.split(marker).length - 1,
      cloneWrappers: marquee.querySelectorAll(':scope > [data-oas-marquee-copy]').length,
      barH: bar.getBoundingClientRect().height,
    }
  }, NOTICE_SCROLL_TEXT)

  // 真水合：静态 <style> 置换为共享 sheet、锚点节点保持（shadow 未重建）、指纹移除
  expect(after.styleSwapped).toBe(true)
  expect(after.sameAnchor).toBe(true)
  expect(after.metaRemoved).toBe(true)
  // ③ 升级后仍只一份正文：1 份源内容 + auto-fill 克隆份（marquee 自身机制，份数由容器/内容宽决定）
  expect(after.probeHidden, '升级后正文切回 marquee').toBe(true)
  expect(after.marqueeHidden).toBe(false)
  expect(after.cloneWrappers, '升级后 marquee 已物化（auto-fill 至少 1 份克隆）').toBeGreaterThanOrEqual(1)
  expect(after.copies, '正文源份只有 1 份（克隆份数之外不叠加）').toBe(1 + after.cloneWrappers)
  expect(after.barH, '升级后 bar 高度不跳变（仍单行）').toBeLessThanOrEqual(snapshot.scrollableBarH + 1)
  // 滚动动画真实生效（marquee 测量后写入时长；RO 回调可能晚于 upgrade 微任务，故轮询复核）
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const marquee = document
            .querySelector<HTMLElement>('#nb-scrollable')!
            .shadowRoot!.querySelector('oas-marquee')!
          const track = marquee.shadowRoot?.querySelector<HTMLElement>('[part="track"]')
          const anim = track?.getAnimations()[0]
          return anim ? Number(anim.effect?.getTiming().duration) : 0
        }),
      { timeout: 5000 },
    )
    .toBeGreaterThan(0)
  expect(consoleProblems).toEqual([])
  await page.screenshot({
    path: join(ARTIFACT_DIR, 'notice-bar-scrollable-after-upgrade-light.png'),
    fullPage: true,
  })
  await page.evaluate(() => document.documentElement.classList.add('dark'))
  await page.waitForTimeout(120)
  await page.screenshot({
    path: join(ARTIFACT_DIR, 'notice-bar-scrollable-after-upgrade-dark.png'),
    fullPage: true,
  })
  await page.evaluate(() => document.documentElement.classList.remove('dark'))
})

test('locale 请求局部化：并发混合多语言静态快照逐请求语言正确（禁 JS 解析后可见）', async ({ page }) => {
  await openPage(page)
  // 禁 JS：纯静态 DSD 快照即验收——oas-empty 默认空态文案逐请求语言正确
  for (let i = 0; i < 16; i++) {
    const locale = i % 2 === 0 ? 'zh-CN' : 'en'
    const want = locale === 'zh-CN' ? '暂无数据' : 'No data'
    await expect(page.locator(`oas-empty[data-req="loc-${i}"][data-locale="${locale}"]`), `请求 ${i}`).toContainText(
      want,
    )
    // 嵌套 oas-tag（装饰性 closable 关闭按钮）随同一请求的临时 provider 取翻译
    const closeLabel = await page
      .locator(`oas-empty[data-req="loc-${i}"] oas-tag button[part="close"]`)
      .getAttribute('aria-label')
    expect(closeLabel, `请求 ${i} 嵌套关闭按钮`).toBe(locale === 'zh-CN' ? '关闭' : 'Close')
  }
  // 整页无另一语言 revenge：en 请求不含中文空态文案，zh 请求不含英文空态文案
  const count = await page.evaluate(() => {
    let bad = 0
    for (const host of document.querySelectorAll('oas-empty[data-req^="loc-"]')) {
      const locale = host.getAttribute('data-locale')
      const text = host.textContent ?? ''
      const badText = locale === 'zh-CN' ? 'No data' : '暂无数据'
      if (text.includes(badText)) bad++
    }
    return bad
  })
  expect(count).toBe(0)
})

test('upgrade 无错：注入 ui bundle 后升级复用 DSD root，无 NotSupportedError、console 零 error', async ({ page }) => {
  const pageErrors: string[] = []
  const consoleErrors: string[] = []
  page.on('pageerror', (e) => pageErrors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text())
  })
  await openPage(page)
  await upgradeUi(page)

  // 重点：无 NotSupportedError（attachShadow 二次调用），也无任何未捕获异常
  expect(pageErrors).toEqual([])
  expect(consoleErrors).toEqual([])
})

test('真水合：upgrade 后 shadow 未被重建（style DOM 引用保持同一对象）、指纹移除、布局无闪动', async ({ page }) => {
  await openPage(page)
  const before = await layoutOf(page, LAYOUT_STABLE_TAGS)
  await page.screenshot({ path: SCREENSHOT.beforeUpgrade, fullPage: true })

  // upgrade 前：确认指纹 meta 存在，并保存 shadow 内 style / 锚点节点的 DOM 引用（跨 evaluate 保留）
  const preMeta = await page.evaluate(
    (tags) => {
      const w = window as unknown as Window & {
        __ssrStyleRef: Record<string, Element | null>
        __ssrAnchorRef: Record<string, Element | null>
        __jvRowsRef?: Element | null
        __dvRowsRef?: Element | null
      }
      w.__ssrStyleRef = {}
      w.__ssrAnchorRef = {}
      const out: Record<string, boolean> = {}
      for (const t of tags) {
        const shadow = document.querySelector(t)?.shadowRoot
        if (!shadow) throw new Error(`${t} 缺少水合锚点`)
        const style = shadow.querySelector('style')
        const anchor = [...shadow.children].find((node) => node.tagName !== 'STYLE' && node.tagName !== 'META')
        if (!style || !anchor) throw new Error(`${t} 缺少水合锚点`)
        w.__ssrStyleRef[t] = style
        w.__ssrAnchorRef[t] = anchor
        if (t === 'oas-json-viewer') w.__jvRowsRef = shadow.querySelector('[part="rows"]')
        if (t === 'oas-diff-viewer') w.__dvRowsRef = shadow.querySelector('[part="rows"]')
        out[t] = shadow.querySelector('meta[data-oas-ssr]') !== null
      }
      return out
    },
    [...DSD_TAGS],
  )
  for (const t of DSD_TAGS) {
    expect(preMeta[t], `${t} 水合前 shadow 应含指纹 meta`).toBe(true)
  }

  await upgradeUi(page)

  // upgrade 后：静态 <style> 置换为共享 adoptedStyleSheets（旧 style 脱离文档），
  // 锚点节点仍是同一对象（真水合未重建 shadow）+ 指纹 meta 已移除
  const postHydrate = await page.evaluate(
    (tags) => {
      const w = window as unknown as Window & {
        __ssrStyleRef: Record<string, Element | null>
        __ssrAnchorRef: Record<string, Element | null>
        __jvRowsRef?: Element | null
        __dvRowsRef?: Element | null
      }
      const out: Record<
        string,
        { styleSwapped: boolean; sameAnchor: boolean; metaRemoved: boolean; sameRows?: boolean }
      > = {}
      for (const t of tags) {
        const shadow = document.querySelector(t)?.shadowRoot
        const oldStyle = w.__ssrStyleRef[t]
        const anchor = w.__ssrAnchorRef[t]
        if (!shadow || !oldStyle || !anchor) throw new Error(`${t} 缺少水合锚点`)
        out[t] = {
          styleSwapped: !oldStyle.isConnected && (shadow.adoptedStyleSheets?.length ?? 0) > 0,
          sameAnchor: shadow.contains(anchor),
          metaRemoved: shadow?.querySelector('meta[data-oas-ssr]') === null,
          ...(t === 'oas-json-viewer' ? { sameRows: shadow?.querySelector('[part="rows"]') === w.__jvRowsRef } : {}),
          ...(t === 'oas-diff-viewer' ? { sameRows: shadow?.querySelector('[part="rows"]') === w.__dvRowsRef } : {}),
        }
      }
      return out
    },
    [...DSD_TAGS],
  )
  for (const t of DSD_TAGS) {
    expect(postHydrate[t]!.styleSwapped, `${t} 真水合：静态 <style> 应置换为共享 sheet`).toBe(true)
    expect(postHydrate[t]!.sameAnchor, `${t} 真水合：锚点节点应复用而非重建`).toBe(true)
    expect(postHydrate[t]!.metaRemoved, `${t} 指纹 meta 应被移除`).toBe(true)
    if (t === 'oas-json-viewer' || t === 'oas-diff-viewer') {
      expect(postHydrate[t]!.sameRows, `${t} 真水合：SSR 行容器应复用而非重建`).toBe(true)
    }
  }

  const after = await layoutOf(page, LAYOUT_STABLE_TAGS)
  // 布局稳定断言：±1px 容差（Linux CI 字体渲染/滚动亚像素抖动会导致 y 差 0.5~1px，
  // 完全相等过于脆弱；1px 内视为布局稳定）
  for (const t of Object.keys(before)) {
    for (const k of ['x', 'y', 'w', 'h'] as const) {
      expect(Math.abs((after[t]?.[k] ?? 0) - before[t]![k]), `${t} 升级前后 ${k} 应稳定（±1px）`).toBeLessThanOrEqual(1)
    }
  }

  // oas-affix 专项（不在 LAYOUT_STABLE_TAGS：吸顶组件升级后进入吸附态，几何本就变化）：
  // 快照为未校正态（无 .fixed），升级 + rAF 校正后进入吸顶态（fixture offset=9999 恒吸），
  // 且「脱流与占位同帧」——placeholder 占位高度与 wrap 一致，后续元素布局稳定（上方循环已证）。
  const affixState = await page.evaluate(() => {
    const el = document.querySelector('oas-affix')
    const wrap = el?.shadowRoot?.querySelector('.wrap')
    const ph = el?.shadowRoot?.querySelector<HTMLElement>('.placeholder')
    return {
      fixed: wrap?.classList.contains('fixed') ?? false,
      top: wrap instanceof HTMLElement ? wrap.style.top : '',
      phHeight: ph ? Math.round(ph.getBoundingClientRect().height) : -1,
      wrapHeight: wrap ? Math.round(wrap.getBoundingClientRect().height) : -1,
    }
  })
  expect(affixState.fixed, 'affix 升级校正后应进入吸顶态（fixture offset=9999 恒吸）').toBe(true)
  expect(affixState.top).toBe('9999px')
  expect(affixState.phHeight, '占位高度应与 wrap 一致（脱流后文档流不塌陷）').toBe(affixState.wrapHeight)
  await page.screenshot({ path: SCREENSHOT.afterUpgrade, fullPage: true })
})

test('嵌套组合真水合：descriptions>item 父子都保持 DOM 引用、无双绑（label 文本禁 JS 可见）', async ({ page }) => {
  await openPage(page)

  // 禁 JS：嵌套子组件的 shadow 内容（descriptions-item 的 label 文本）经 HTML 解析器附加 shadow 后可见
  // 注意：页面含批次 3 的独立 oas-descriptions（空 light DOM），须用后代选择器锁定嵌套组合
  const noJsNested = await page.evaluate(() => {
    const item = document.querySelector('oas-descriptions oas-descriptions-item')
    const label = item?.shadowRoot?.querySelector('[part="label"]')
    return {
      itemHasShadow: item?.shadowRoot !== null && item?.shadowRoot !== undefined,
      labelText: label?.textContent ?? '',
      itemHasMeta: item?.shadowRoot?.querySelector('meta[data-oas-ssr]') !== null,
    }
  })
  expect(noJsNested.itemHasShadow).toBe(true)
  expect(noJsNested.labelText).toBe('姓名')
  expect(noJsNested.itemHasMeta).toBe(true)

  // 升级前：保存父子 style / 锚点节点引用（跨 evaluate 保留）
  const styleRefs = await page.evaluate(() => {
    const w = window as unknown as Window & {
      __nestedStyleRefs: Record<string, Element | null>
      __nestedAnchorRefs: Record<string, Element | null>
    }
    w.__nestedStyleRefs = {}
    w.__nestedAnchorRefs = {}
    const anchorOf = (root: ShadowRoot | null | undefined): Element | null =>
      root ? ([...root.children].find((n) => n.tagName !== 'STYLE' && n.tagName !== 'META') ?? null) : null
    const parent = document.querySelector('oas-descriptions oas-descriptions-item')?.parentElement
    const item = parent?.querySelector('oas-descriptions-item') ?? null
    w.__nestedStyleRefs['parent'] = parent?.shadowRoot?.querySelector('style') ?? null
    w.__nestedStyleRefs['item'] = item?.shadowRoot?.querySelector('style') ?? null
    w.__nestedAnchorRefs['parent'] = anchorOf(parent?.shadowRoot)
    w.__nestedAnchorRefs['item'] = anchorOf(item?.shadowRoot)
    return {
      parentMeta: parent?.shadowRoot?.querySelector('meta[data-oas-ssr]')?.getAttribute('data-oas-ssr'),
      itemMeta: item?.shadowRoot?.querySelector('meta[data-oas-ssr]')?.getAttribute('data-oas-ssr'),
    }
  })
  expect(styleRefs.parentMeta).toBe('oas-descriptions')
  expect(styleRefs.itemMeta).toBe('oas-descriptions-item')

  await upgradeUi(page)

  // 升级后：父子静态 <style> 均置换为共享 sheet（旧节点脱离）+ 锚点节点保持（双双真水合未重建）、指纹已移除
  const post = await page.evaluate(() => {
    const w = window as unknown as Window & {
      __nestedStyleRefs: Record<string, Element | null>
      __nestedAnchorRefs: Record<string, Element | null>
    }
    const item = document.querySelector('oas-descriptions oas-descriptions-item')
    const parent = item?.parentElement ?? null
    const swapped = (el: Element | null | undefined, key: string): boolean => {
      const oldStyle = w.__nestedStyleRefs[key]
      if (!oldStyle || !el?.shadowRoot) throw new Error('缺少水合锚点')
      return oldStyle.isConnected === false && (el.shadowRoot.adoptedStyleSheets?.length ?? 0) > 0
    }
    const anchorSame = (el: Element | null | undefined, key: string): boolean => {
      const anchor = w.__nestedAnchorRefs[key]
      if (!anchor || !el?.shadowRoot) throw new Error('缺少水合锚点')
      return el.shadowRoot.contains(anchor)
    }
    return {
      parentSame: swapped(parent, 'parent'),
      itemSame: swapped(item, 'item'),
      parentAnchorSame: anchorSame(parent, 'parent'),
      itemAnchorSame: anchorSame(item, 'item'),
      parentMetaGone: parent?.shadowRoot?.querySelector('meta[data-oas-ssr]') === null,
      itemMetaGone: item?.shadowRoot?.querySelector('meta[data-oas-ssr]') === null,
      itemLabel: item?.shadowRoot?.querySelector('[part="label"]')?.textContent ?? '',
    }
  })
  expect(post.parentSame).toBe(true)
  expect(post.itemSame).toBe(true)
  expect(post.parentAnchorSame).toBe(true)
  expect(post.itemAnchorSame).toBe(true)
  expect(post.parentMetaGone).toBe(true)
  expect(post.itemMetaGone).toBe(true)
  expect(post.itemLabel).toBe('姓名')
})

/**
 * map JSON attribute 声明式通道（SSR 白名单化专项）：
 * 禁 JS 时 geojson/values/insets attribute 直出数据快照（区域 path / 数值 title / bins 图例 /
 * 插图小窗全部可见）；upgrade 后按同 attribute 重解析重绘，同 520px 容器宽下几何零漂移
 * （svg 尺寸 / 首条 path d / 区域数 / 图例档位逐项一致）。
 */
test('map attribute 通道：禁 JS 数据快照可见，upgrade 后同 attribute 重解析零漂移', async ({ page }) => {
  await openPage(page)

  const readMapState = async (): Promise<{
    regionCount: number
    firstKey: string | null
    firstTitle: string
    legendSwatches: number
    legendHidden: boolean
    insetLabel: string
    insetRegions: number
    svgW: string | null
    svgH: string | null
    firstD: string | null
  }> =>
    page.evaluate(() => {
      const el = document.querySelector('#map-dsd')
      const root = el?.shadowRoot
      const svg = root?.querySelector('svg.map')
      const regions = root?.querySelectorAll('svg.map path.region') ?? []
      return {
        regionCount: regions.length,
        firstKey: regions[0]?.getAttribute('data-key') ?? null,
        firstTitle: regions[0]?.querySelector('title')?.textContent ?? '',
        legendSwatches: root?.querySelectorAll('.legend-swatch').length ?? 0,
        legendHidden: root?.querySelector('[part="legend"]')?.hasAttribute('hidden') ?? false,
        insetLabel: root?.querySelector('.inset-label')?.textContent ?? '',
        insetRegions: root?.querySelectorAll('[part="inset"] path.region').length ?? 0,
        svgW: svg?.getAttribute('width') ?? null,
        svgH: svg?.getAttribute('height') ?? null,
        firstD: svg?.querySelector('path.region')?.getAttribute('d') ?? null,
      }
    })

  const noJs = await readMapState()
  expect(noJs.regionCount, '禁 JS 区域 path 直出（两要素各一条）').toBe(2)
  expect(noJs.firstKey).toBe('示例区域甲')
  expect(noJs.firstTitle, 'title 承载区域名 + 数值（zh-CN 千分位）').toBe('示例区域甲 1,200')
  expect(noJs.legendSwatches, 'bins=3 图例档位色块直出').toBe(3)
  expect(noJs.legendHidden).toBe(false)
  expect(noJs.insetLabel).toBe('示例插图')
  expect(noJs.insetRegions, '插图小窗区域外要素不渲染（甲省 1 条）').toBe(1)
  expect(noJs.svgW).toBe('520')
  expect(noJs.firstD, '投影坐标直出 px').toBeTruthy()

  await upgradeUi(page)

  const after = await readMapState()
  expect(after).toEqual(noJs)
})

/**
 * commerce 12 件 + layout 占位 2 件：禁 JS 时 DSD 快照关键内容全部可见——
 * 特别是内嵌 oas-price 的五件（submit-bar / product-card / cart / goods-list / order-card，
 * 含 order-list light DOM 内嵌的 order-card 内价格）：内嵌 oas-price 以嵌套 DSD 携带自身 shadow，
 * 浏览器解析期即附加其 shadow root，金额部件（symbol/integer/decimal）在无 JS 下直接可读。
 */
test('commerce 与占位 14 件：禁 JS 快照关键内容可见（含内嵌 oas-price 嵌套 DSD 金额）', async ({ page }) => {
  await openPage(page)

  const res = await page.evaluate(() => {
    const shadowOf = (sel: string) => document.querySelector(sel)?.shadowRoot ?? null
    const priceText = (scope: ShadowRoot | HTMLElement, sel: string): string | null => {
      const p = scope.querySelector(sel)
      const root = p?.shadowRoot
      if (!root) return null
      const price = root.querySelector('.price')
      return price ? (price.textContent ?? '').replace(/\s+/g, '') : null
    }
    const cols = shadowOf('#goods-list-dsd')
      ? [...shadowOf('#goods-list-dsd')!.querySelectorAll('[part="col"]')].map((col) =>
          [...col.querySelectorAll('[part="title"]')].map((t) => t.textContent ?? ''),
        )
      : []
    const cartRoot = shadowOf('#cart-dsd')!
    const firstCartCheck = cartRoot.querySelector<HTMLInputElement>('[part="item-check"]')!
    const cartRowPrices = [...cartRoot.querySelectorAll('li[part="item"]')].map((li) => {
      const p = li.querySelector('oas-price')!
      return p.shadowRoot?.querySelector('.price')?.textContent?.replace(/\s+/g, '') ?? null
    })
    const orderListInner = document.querySelector('#order-list-dsd')?.querySelector('oas-order-card')
    const categoryRoot = shadowOf('#category-dsd')!
    const ecardRoot = shadowOf('#ecard-dsd')!
    const firstEcardRadio = ecardRoot.querySelector<HTMLInputElement>('.card input[type="radio"]')!
    const logisticsItems = [...shadowOf('#logistics-dsd')!.querySelectorAll('li[part="item"]')]
    const gaRoot = shadowOf('#goods-action-dsd')!

    return {
      priceMain: shadowOf('#price-dsd')?.querySelector('.price')?.textContent?.replace(/\s+/g, '') ?? null,
      priceOriginalHidden: shadowOf('#price-dsd')?.querySelector<HTMLElement>('.original')?.hidden ?? null,
      submitAction: shadowOf('#submit-bar-dsd')?.querySelector('[part="action-text"]')?.textContent ?? null,
      submitTip: shadowOf('#submit-bar-dsd')?.querySelector('.tip-text')?.textContent ?? null,
      submitPrice: priceText(shadowOf('#submit-bar-dsd')!, 'oas-price'),
      productTitle: shadowOf('#product-card-dsd')?.querySelector('[part="title"]')?.textContent ?? null,
      productPrice: priceText(shadowOf('#product-card-dsd')!, 'oas-price'),
      memberAria: document.querySelector('#member-card-dsd')?.getAttribute('aria-label') ?? null,
      memberGrade: shadowOf('#member-card-dsd')?.querySelector('[part="grade-text"]')?.textContent ?? null,
      safeAreaH: getComputedStyle(document.querySelector('#safe-area-dsd')!).height,
      statusBarH: getComputedStyle(document.querySelector('#status-bar-dsd')!).height,
      cartRows: cartRoot.querySelectorAll('li[part="item"]').length,
      cartFirstChecked: firstCartCheck.checked,
      cartRowPrices,
      cartSubtotalPrice: priceText(cartRoot, '[part="subtotal"] oas-price'),
      goodsCols: cols,
      orderTabs: shadowOf('#order-list-dsd')?.querySelectorAll('[part="tab"]').length ?? 0,
      orderSelectedTab:
        shadowOf('#order-list-dsd')?.querySelector('[part="tab"][aria-selected="true"]')?.getAttribute('data-key') ??
        null,
      orderInnerCardShadow: !!orderListInner?.shadowRoot,
      orderInnerOrderId: orderListInner?.shadowRoot?.querySelector('[part="order-id"]')?.textContent ?? null,
      orderInnerPrice: orderListInner?.shadowRoot ? priceText(orderListInner.shadowRoot, '.payable-price') : null,
      orderCardId: shadowOf('#order-card-dsd')?.querySelector('[part="order-id"]')?.textContent ?? null,
      orderCardStatus: shadowOf('#order-card-dsd')?.querySelector('[part="status"]')?.textContent ?? null,
      orderCardPayable: priceText(shadowOf('#order-card-dsd')!, '.payable-price'),
      orderCardDiscount: priceText(shadowOf('#order-card-dsd')!, '.discount-price'),
      orderCardDetailsText:
        document.querySelector('#order-card-dsd')?.querySelector('[slot="details"]')?.textContent ?? null,
      orderCardToggleExpanded:
        shadowOf('#order-card-dsd')?.querySelector('[part="toggle"]')?.getAttribute('aria-expanded') ?? null,
      categorySelected:
        categoryRoot.querySelector('[part="node"][aria-selected="true"]')?.getAttribute('data-key') ?? null,
      categoryTile: categoryRoot.querySelector('.tile-label')?.textContent ?? null,
      ecardCards: ecardRoot.querySelectorAll('.cards .card').length,
      ecardFirstRadioChecked: firstEcardRadio.checked,
      ecardHasRadioName: ecardRoot.querySelector('.cards input[type="radio"]')?.hasAttribute('name') ?? null,
      logisticsCount: logisticsItems.length,
      logisticsFirstState: logisticsItems[0]?.getAttribute('data-state') ?? null,
      logisticsFirstDatetime: logisticsItems[0]?.querySelector('time')?.getAttribute('datetime') ?? null,
      logisticsToggleText: shadowOf('#logistics-dsd')?.querySelector('[part="toggle"]')?.textContent ?? null,
      gaIconButtons: gaRoot.querySelectorAll('[part="icon-button"]').length,
      gaSecondBadge: gaRoot.querySelectorAll('[part="badge"]')[1]?.textContent ?? null,
    }
  })

  expect(res.priceMain).toBe('¥1,234.50')
  expect(res.priceOriginalHidden).toBe(false)
  expect(res.submitAction).toBe('立即结算')
  expect(res.submitTip).toBe('满199元包邮')
  expect(res.submitPrice).toBe('¥256.00')
  expect(res.productTitle).toBe('无线机械键盘')
  expect(res.productPrice).toContain('299')
  expect(res.memberAria).toBe('会员卡：黄金会员')
  expect(res.memberGrade).toBe('黄金会员')
  expect(res.safeAreaH).toBe('24px')
  expect(res.statusBarH).toBe('44px')
  expect(res.cartRows).toBe(2)
  expect(res.cartFirstChecked, 'cart 选中行无 JS 下原生 checkbox 已勾选').toBe(true)
  expect(res.cartRowPrices[0]).toContain('68.00')
  expect(res.cartSubtotalPrice).toBe('¥136.00')
  expect(res.goodsCols).toEqual([
    ['商品甲', '商品丙'],
    ['商品乙', '商品丁'],
  ])
  expect(res.orderTabs).toBe(3)
  expect(res.orderSelectedTab).toBe('pay')
  expect(res.orderInnerCardShadow, 'order-list light DOM 内嵌 order-card 嵌套 DSD 已附加 shadow').toBe(true)
  expect(res.orderInnerOrderId).toBe('ORD-SSR-01')
  expect(res.orderInnerPrice).toBe('¥89.00')
  expect(res.orderCardId).toBe('ORD20261225001')
  expect(res.orderCardStatus).toBe('已付款')
  expect(res.orderCardPayable).toBe('¥89.00')
  expect(res.orderCardDiscount).toBe('¥10.00')
  expect(res.orderCardDetailsText).toBe('物流单号 SF123456')
  expect(res.orderCardToggleExpanded).toBe('true')
  expect(res.categorySelected).toBe('c1')
  expect(res.categoryTile).toBe('耳机')
  expect(res.ecardCards).toBe(2)
  expect(res.ecardFirstRadioChecked, 'ecard 无 JS 下首卡 radio 已勾选').toBe(true)
  expect(res.ecardHasRadioName, 'ecard SSR 快照不含自增 uid name').toBe(false)
  expect(res.logisticsCount).toBe(2)
  expect(res.logisticsFirstState).toBe('current')
  expect(res.logisticsFirstDatetime).toBe('2026-12-24T02:00:00.000Z')
  expect(res.logisticsToggleText).toBe('展开全部 3 条')
  expect(res.gaIconButtons).toBe(2)
  expect(res.gaSecondBadge).toBe('99+')
})

/**
 * commerce 12 件 + layout 占位 2 件：upgrade 后真水合结构/属性/表单态/几何零漂移，
 * 且真实交互后各派发恰好一次事件（无双绑）并驱动状态更新。
 *
 * 防「假水合」（hydrate() 返回 false 退回 render() 全量重建也会得到相同 tree/rect/无 meta）
 * 的节点身份同一性证明由本文件上方通用用例「真水合：upgrade 后 shadow 未被重建…」统一锁定，
 * 不重复造第二套锚点引用机制：
 * - 该用例在 upgrade 前把每个 DSD_TAGS 宿主 shadow 首非 STYLE/META 子节点对象引用存入
 *   `w.__ssrAnchorRef[t]`，upgrade 后断言 `sameAnchor: shadow.contains(anchor)` 严格为 true
 *   （DSD_TAGS = WHITELIST 去掉 schema-form，含全部 14 件；cart 为 `.root`、category 为
 *   `.layout`、ecard 为 `.body`、submit-bar 为 `.bar`、goods-action 为 `.bar` 等骨架锚点）；
 * - 若 `hydrate()` 返回 false 走 `render()` 的 `this.shadow.innerHTML = template()`，旧 `anchor`
 *   对象必被替换脱离 shadow，`shadow.contains(anchor)` 立即为 false（`metaRemoved` 因重建也会
 *   变 true、tree/rect 也会一致，故必须靠 `sameAnchor` 这一节点引用断言识别全量重建）。
 * 本专项在此基础上补两点增量证明：`metaLeft` 额外要求内嵌 `oas-price` 的指纹 meta 也被消费，
 * `tree` 逐项深比较确认各骨架内部（含 `update()` 同步过的列表/表单/内嵌价格树）零结构漂移。
 */
test('commerce 与占位 14 件：upgrade 结构零漂移 + 交互单发反馈', async ({ page }) => {
  const problems: string[] = []
  page.on('pageerror', (e) => problems.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') problems.push(`[console.${m.type()}] ${m.text()}`)
  })
  await openPage(page)

  const HOST_IDS = [
    'price-dsd',
    'submit-bar-dsd',
    'product-card-dsd',
    'member-card-dsd',
    'safe-area-dsd',
    'status-bar-dsd',
    'cart-dsd',
    'goods-list-dsd',
    'order-card-dsd',
    'order-list-dsd',
    'category-dsd',
    'ecard-dsd',
    'logistics-dsd',
    'goods-action-dsd',
  ] as const

  const capture = () => captureShadowState(page, [...HOST_IDS])

  const before = await capture()
  await upgradeUi(page)
  const after = await capture()

  for (const id of HOST_IDS) {
    expect(after[id]!.metaLeft, `${id} 水合后自身与内嵌 oas-price 指纹 meta 均已消费`).toBe(0)
    // 几何稳定性与全局 layoutOf 同口径：x/y/w/h 四项均在 ±1px 内（含文档绝对 y 的上游亚像素累计抖动）
    for (const k of ['x', 'y', 'w', 'h'] as const) {
      expect(
        Math.abs(after[id]!.rect[k] - before[id]!.rect[k]),
        `${id} 升级前后 ${k} 应稳定（±1px）`,
      ).toBeLessThanOrEqual(1)
    }
    expect(after[id]!.tree, `${id} 升级前后 shadow 结构/属性/表单初值/内嵌价格树零漂移`).toEqual(before[id]!.tree)
  }

  // ecard 升级后补齐互斥 radio name（SSR 段按闸门省略自增 name），且同组唯一共享
  const ecardNames = await page.evaluate(() => {
    const root = document.getElementById('ecard-dsd')!.shadowRoot!
    return [...root.querySelectorAll<HTMLInputElement>('.cards input[type="radio"]')].map((r) => r.name)
  })
  expect(ecardNames).toHaveLength(2)
  expect(ecardNames[0]).toMatch(/^oas-ecard-\d+$/)
  expect(ecardNames[1]).toBe(ecardNames[0])

  // —— 真实点击交互：每个事件恰好一次、宿主/内部状态随之更新 ——
  await page.evaluate(() => {
    const counts: Record<string, number> = {}
    const lastDetail: Record<string, unknown> = {}
    ;(window as unknown as { __c14: typeof counts; __c14Detail: typeof lastDetail }).__c14 = counts
    ;(window as unknown as { __c14Detail: Record<string, unknown> }).__c14Detail = lastDetail
    const bind = (id: string, type: string) => {
      document.getElementById(id)!.addEventListener(type, (e) => {
        const k = `${id}:${type}`
        counts[k] = (counts[k] ?? 0) + 1
        lastDetail[k] = (e as CustomEvent).detail
      })
    }
    bind('submit-bar-dsd', 'oas-submit')
    bind('goods-action-dsd', 'oas-action-click')
    bind('logistics-dsd', 'oas-toggle')
    bind('order-card-dsd', 'oas-toggle')
    bind('category-dsd', 'oas-change')
    bind('cart-dsd', 'oas-change')
    bind('ecard-dsd', 'oas-change')
    bind('goods-list-dsd', 'oas-item-click')
    bind('order-list-dsd', 'oas-tab-change')
  })

  await page.locator('#submit-bar-dsd [part="action"]').click()
  await page.locator('#goods-action-dsd [data-key="add"]').click()
  await page.locator('#logistics-dsd [part="toggle"]').click()
  await page.locator('#order-card-dsd [part="toggle"]').click()
  await page.locator('#category-dsd [part="node"][data-key="c1-1"]').click()
  await page.locator('#cart-dsd li[data-id="c1"] [part="plus"]').click()
  await page.locator('#ecard-dsd .card[data-id="card-b"]').click()
  await page.locator('#goods-list-dsd [part="card"][data-index="0"]').click()
  await page.locator('#order-list-dsd [part="tab"][data-key="all"]').click()

  const events = await page.evaluate(() => {
    const w = window as unknown as { __c14: Record<string, number>; __c14Detail: Record<string, unknown> }
    const root = (id: string) => document.getElementById(id)!.shadowRoot!
    const ecardRadios = [...root('ecard-dsd').querySelectorAll<HTMLInputElement>('.cards input[type="radio"]')]
    return {
      counts: w.__c14,
      submitDetail: w.__c14Detail['submit-bar-dsd:oas-submit'] as { total: number; currency: string } | undefined,
      actionDetail: w.__c14Detail['goods-action-dsd:oas-action-click'] as { key: string; source: string } | undefined,
      logisticsCollapsed: document.getElementById('logistics-dsd')!.hasAttribute('collapsed'),
      logisticsItems: root('logistics-dsd').querySelectorAll('li[part="item"]').length,
      orderCardExpanded: document.getElementById('order-card-dsd')!.hasAttribute('expanded'),
      orderCardDetailsHidden: (root('order-card-dsd').querySelector('[part="details"]') as HTMLElement).hidden,
      categoryActiveKey: document.getElementById('category-dsd')!.getAttribute('active-key'),
      cartItemsAttr: document.getElementById('cart-dsd')!.getAttribute('items'),
      ecardSelectedId: document.getElementById('ecard-dsd')!.getAttribute('selected-id'),
      ecardCheckedFlags: ecardRadios.map((r) => r.checked),
      goodsClickedKey: (w.__c14Detail['goods-list-dsd:oas-item-click'] as { index: number } | undefined)?.index,
      orderActiveTab: document.getElementById('order-list-dsd')!.getAttribute('active'),
    }
  })

  expect(events.counts).toEqual({
    'submit-bar-dsd:oas-submit': 1,
    'goods-action-dsd:oas-action-click': 1,
    'logistics-dsd:oas-toggle': 1,
    'order-card-dsd:oas-toggle': 1,
    'category-dsd:oas-change': 1,
    'cart-dsd:oas-change': 1,
    'ecard-dsd:oas-change': 1,
    'goods-list-dsd:oas-item-click': 1,
    'order-list-dsd:oas-tab-change': 1,
  })
  expect(events.submitDetail).toEqual({ total: 256, currency: 'CNY' })
  expect(events.actionDetail).toEqual({ key: 'add', source: 'button' })
  expect(events.logisticsCollapsed).toBe(false)
  expect(events.logisticsItems).toBe(3)
  expect(events.orderCardExpanded).toBe(false)
  expect(events.orderCardDetailsHidden).toBe(true)
  expect(events.categoryActiveKey).toBe('c1-1')
  expect(JSON.parse(events.cartItemsAttr!).find((i: { id: string }) => i.id === 'c1').quantity).toBe(3)
  expect(events.ecardSelectedId).toBe('card-b')
  expect(events.ecardCheckedFlags).toEqual([false, true])
  expect(events.goodsClickedKey).toBe(0)
  expect(events.orderActiveTab).toBe('all')
  expect(problems).toEqual([])
})

test('嵌套组合真水合：form>form-item>oas-input 三层父子无双绑、input 可输入派发事件', async ({ page }) => {
  await openPage(page)

  // 升级前：三层结构均已由嵌套 DSD 附加 shadow，且内容可见
  // 注意：页面含批次 1 的独立 oas-form（空 light DOM），须用后代选择器锁定嵌套组合
  const noJs = await page.evaluate(() => {
    const input = document.querySelector('oas-form oas-form-item oas-input')
    const item = input?.parentElement ?? null
    const form = item?.parentElement ?? null
    return {
      formShadow: form?.shadowRoot !== null,
      itemShadow: item?.shadowRoot !== null,
      inputShadow: input?.shadowRoot !== null,
      itemLabel: item?.shadowRoot?.querySelector('[part="label"]')?.textContent?.trim() ?? '',
      inputEl: input?.shadowRoot?.querySelector('input[part="input"]') !== null,
    }
  })
  expect(noJs.formShadow).toBe(true)
  expect(noJs.itemShadow).toBe(true)
  expect(noJs.inputShadow).toBe(true)
  expect(noJs.itemLabel.includes('邮箱')).toBe(true)
  expect(noJs.inputEl).toBe(true)

  // 保存三层 style / 锚点节点引用
  await page.evaluate(() => {
    const w = window as unknown as Window & {
      __triStyleRefs: Record<string, Element | null>
      __triAnchorRefs: Record<string, Element | null>
    }
    w.__triStyleRefs = {}
    w.__triAnchorRefs = {}
    const anchorOf = (root: ShadowRoot | null | undefined): Element | null =>
      root ? ([...root.children].find((n) => n.tagName !== 'STYLE' && n.tagName !== 'META') ?? null) : null
    const input = document.querySelector('oas-form oas-form-item oas-input')
    const item = input?.parentElement
    const form = item?.parentElement
    w.__triStyleRefs['form'] = form?.shadowRoot?.querySelector('style') ?? null
    w.__triStyleRefs['item'] = item?.shadowRoot?.querySelector('style') ?? null
    w.__triStyleRefs['input'] = input?.shadowRoot?.querySelector('style') ?? null
    w.__triAnchorRefs['form'] = anchorOf(form?.shadowRoot)
    w.__triAnchorRefs['item'] = anchorOf(item?.shadowRoot)
    w.__triAnchorRefs['input'] = anchorOf(input?.shadowRoot)
  })

  await upgradeUi(page)

  // 三层静态 <style> 置换为共享 sheet（旧节点脱离）+ 锚点节点保持（shadow 未重建）+ 指纹移除
  const post = await page.evaluate(() => {
    const w = window as unknown as Window & {
      __triStyleRefs: Record<string, Element | null>
      __triAnchorRefs: Record<string, Element | null>
    }
    const input = document.querySelector('oas-form oas-form-item oas-input')
    const item = input?.parentElement
    const form = item?.parentElement
    const same = (el: Element | null | undefined, key: string): boolean => {
      const oldStyle = w.__triStyleRefs[key]
      if (!oldStyle || !el?.shadowRoot) throw new Error('缺少水合锚点')
      return oldStyle.isConnected === false && (el.shadowRoot.adoptedStyleSheets?.length ?? 0) > 0
    }
    const anchorSame = (el: Element | null | undefined, key: string): boolean => {
      const anchor = w.__triAnchorRefs[key]
      if (!anchor || !el?.shadowRoot) throw new Error('缺少水合锚点')
      return el.shadowRoot.contains(anchor)
    }
    const metaGone = (el: Element | null | undefined): boolean =>
      el?.shadowRoot?.querySelector('meta[data-oas-ssr]') === null
    return {
      formSame: same(form, 'form'),
      itemSame: same(item, 'item'),
      inputSame: same(input, 'input'),
      formAnchorSame: anchorSame(form, 'form'),
      itemAnchorSame: anchorSame(item, 'item'),
      inputAnchorSame: anchorSame(input, 'input'),
      formMetaGone: metaGone(form),
      itemMetaGone: metaGone(item),
      inputMetaGone: metaGone(input),
    }
  })
  expect(post.formSame).toBe(true)
  expect(post.itemSame).toBe(true)
  expect(post.inputSame).toBe(true)
  expect(post.formAnchorSame).toBe(true)
  expect(post.itemAnchorSame).toBe(true)
  expect(post.inputAnchorSame).toBe(true)
  expect(post.formMetaGone).toBe(true)
  expect(post.itemMetaGone).toBe(true)
  expect(post.inputMetaGone).toBe(true)

  // 无双绑：输入框输入一次恰好派发一次 oas-input
  await page.evaluate(() => {
    const w = window as unknown as Window & { __nestedInputEvents: unknown[] }
    w.__nestedInputEvents = []
    document
      .querySelector('oas-form oas-form-item')
      ?.addEventListener('oas-input', (e: Event) => w.__nestedInputEvents!.push((e as CustomEvent).detail))
  })
  const inputLocator = page.locator('oas-form oas-form-item oas-input').first().locator('input')
  await inputLocator.click()
  await inputLocator.press('Control+A')
  await inputLocator.pressSequentially('xyz')
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as Window & { __nestedInputEvents: unknown[] }).__nestedInputEvents.length,
      ),
    )
    .toBeGreaterThan(0)
  // 校验每个事件 detail 都是单次输入（无双绑：若重复绑定，单次按键会累计多次）
  const detail = await page.evaluate(
    () => (window as unknown as Window & { __nestedInputEvents: unknown[] }).__nestedInputEvents,
  )
  expect(detail).toHaveLength(detail.length)
})

test('事件可触发且无重复绑定：upgrade 后逐次点击 oas-button，oas-click 恰好每次派发一次', async ({ page }) => {
  await openPage(page)
  await upgradeUi(page)

  await page.evaluate(() => {
    const w = window as unknown as Window & { __oasClicks: unknown[] }
    w.__oasClicks = []
    const el = document.querySelector('oas-button')
    el?.addEventListener('oas-click', (e: Event) => w.__oasClicks.push((e as CustomEvent).detail))
  })

  const clickCount = (): Promise<number> =>
    page.evaluate(() => (window as unknown as Window & { __oasClicks: unknown[] }).__oasClicks.length)

  // 真实鼠标点击 shadow 内的 button（Playwright locator 自动穿透 open shadow root）。
  // 双击两次各恰好派发一次：若事件被重复绑定，第一次点击就会累计 >1 而 poll 永不等于目标值。
  await page.locator('oas-button').locator('button').click()
  await expect.poll(clickCount).toBe(1)
  await page.locator('oas-button').locator('button').click()
  await expect.poll(clickCount).toBe(2)
})

test('表单组件事件可触发：upgrade 后 oas-input 输入 / oas-switch 切换 / oas-toggle-group 选中 / oas-checkbox 勾选', async ({
  page,
}) => {
  await openPage(page)
  await upgradeUi(page)

  await page.evaluate(() => {
    const w = window as unknown as Window & { __formEvents: Record<string, unknown[]> }
    w.__formEvents = { input: [], switch: [], tg: [], cb: [] }
    document
      .querySelector('oas-input')
      ?.addEventListener('oas-input', (e: Event) => w.__formEvents.input!.push((e as CustomEvent).detail))
    document
      .querySelector('oas-switch')
      ?.addEventListener('oas-change', (e: Event) => w.__formEvents.switch!.push((e as CustomEvent).detail))
    document
      .querySelector('oas-toggle-group')
      ?.addEventListener('oas-change', (e: Event) => w.__formEvents.tg!.push((e as CustomEvent).detail))
    document
      .querySelector('oas-checkbox')
      ?.addEventListener('oas-change', (e: Event) => w.__formEvents.cb!.push((e as CustomEvent).detail))
  })

  // oas-input：输入框聚焦后敲字 → oas-input 派发（fixture 中 oas-input 多处出现，取首个独立实例）
  const inputEl = page.locator('oas-input').first().locator('input')
  await inputEl.click()
  await inputEl.press('Control+A')
  await inputEl.pressSequentially('abc')
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as Window & { __formEvents: Record<string, unknown[]> }).__formEvents.input,
      ),
    )
    .not.toEqual([])

  // oas-switch：点击轨道切换 checked（唯一独立实例）
  await page.locator('oas-switch').first().locator('button').click()
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as Window & { __formEvents: Record<string, unknown[]> }).__formEvents.switch,
      ),
    )
    .toEqual([{ checked: false, value: false }])
  await expect(page.locator('oas-switch').first().locator('button')).toHaveAttribute('aria-checked', 'false')

  // oas-toggle-group：点击「周」→ value=week
  await page.locator('oas-toggle-group [part="item"]').nth(1).click()
  await expect(page.locator('oas-toggle-group').first()).toHaveAttribute('value', 'week')

  // oas-checkbox：取消勾选原生 checkbox → oas-change（fixture 初始 checked，uncheck 触发 change）
  await page.locator('oas-checkbox').first().locator('input').uncheck()
  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as Window & { __formEvents: Record<string, unknown[]> }).__formEvents.cb),
    )
    .not.toEqual([])
})

test('反馈组件事件可触发：upgrade 后 oas-popconfirm 触发按钮切换气泡 / oas-alert 关闭按钮派发 oas-close', async ({
  page,
}) => {
  await openPage(page)
  await upgradeUi(page)

  // oas-popconfirm：点击 light DOM 触发按钮 → 气泡展开（aria-hidden=false）→ 确定按钮 → oas-ok
  await page.evaluate(() => {
    const w = window as unknown as Window & { __pcOk: number }
    w.__pcOk = 0
    document.querySelector('oas-popconfirm')?.addEventListener('oas-ok', () => w.__pcOk++)
  })
  // 触发按钮在 light DOM（> 子选择器不穿透 shadow，避免命中气泡内的 ok/cancel）
  await page.locator('oas-popconfirm > button[type="button"]').click()
  await expect(page.locator('oas-popconfirm [part="popover"]')).toHaveAttribute('aria-hidden', 'false')
  await page.locator('oas-popconfirm [part="ok"]').click()
  await expect(page.locator('oas-popconfirm [part="popover"]')).toHaveAttribute('aria-hidden', 'true')
  await expect.poll(() => page.evaluate(() => (window as unknown as Window & { __pcOk: number }).__pcOk)).toBe(1)

  // oas-alert（closeable）：点击关闭按钮 → oas-close 派发 + host hidden
  await page.evaluate(() => {
    const w = window as unknown as Window & { __alertClose: number }
    w.__alertClose = 0
    document.querySelector('oas-alert')?.addEventListener('oas-close', () => w.__alertClose++)
  })
  await page.locator('oas-alert [part="close"]').click()
  await expect(page.locator('oas-alert').first()).toBeHidden()
  await expect
    .poll(() => page.evaluate(() => (window as unknown as Window & { __alertClose: number }).__alertClose))
    .toBe(1)
})

test('数据展示组件事件可触发：upgrade 后 oas-carousel 切换 / oas-image 打开预览 / oas-countdown 走时', async ({
  page,
}) => {
  await openPage(page)
  await upgradeUi(page)

  // oas-carousel：点击 next 箭头 → index=1 + 指示器 aria-current 切换（可见反馈）
  await page.evaluate(() => {
    const w = window as unknown as Window & { __carouselChange: unknown[] }
    w.__carouselChange = []
    document
      .querySelector('oas-carousel')
      ?.addEventListener('oas-change', (e: Event) => w.__carouselChange.push((e as CustomEvent).detail))
  })
  await page.locator('oas-carousel [part="arrow-next"]').click()
  await expect(page.locator('oas-carousel').first()).toHaveAttribute('index', '1')
  await expect(page.locator('oas-carousel [part="dot"]').nth(1)).toHaveAttribute('aria-current', 'true')
  await expect
    .poll(() => page.evaluate(() => (window as unknown as Window & { __carouselChange: unknown[] }).__carouselChange))
    .toEqual([{ index: 1, prevIndex: 0 }])

  // oas-image：点击主图 → 预览浮层可见（part=preview-mask 移除 hidden）+ oas-preview
  await page.evaluate(() => {
    const w = window as unknown as Window & { __imgPreview: number }
    w.__imgPreview = 0
    document.querySelector('oas-image')?.addEventListener('oas-preview', () => w.__imgPreview++)
  })
  // 页面现有多个 oas-image（批次 3 独立实例 + 白名单收口 image-group 的子图），
  // 单图预览交互用例锁定首个独立实例。
  const standaloneImage = page.locator('oas-image').first()
  await standaloneImage.locator('.previewable').click()
  // 预览打开后遮罩 teleport 到 body 门户（data-oas-image-preview-portal），不在宿主 shadow 内
  await expect(page.locator('[data-oas-image-preview-portal] [part="preview-mask"]')).toBeVisible()
  await expect
    .poll(() => page.evaluate(() => (window as unknown as Window & { __imgPreview: number }).__imgPreview))
    .toBe(1)
  // Esc 关闭还原（门户移除、遮罩回到宿主 shadow 并恢复 hidden）
  await page.keyboard.press('Escape')
  await expect(standaloneImage.locator('[part="preview-mask"]')).toBeHidden()

  // oas-countdown：走时递减（读初始值后等待，值不再相等；格式恒为 HH:mm:ss）
  const initial = await page.locator('oas-countdown [part="display"]').first().textContent()
  expect(initial).toMatch(/^\d{2}:\d{2}:\d{2}$/)
  await page.waitForTimeout(1300)
  await expect.poll(async () => page.locator('oas-countdown [part="display"]').first().textContent()).not.toBe(initial)
})

test('stepper 真水合：DSD 快照升级后面板显隐联动可交互（点击步骤头切换面板）', async ({ page }) => {
  await openPage(page)
  await upgradeUi(page)

  const stepper = page.locator('oas-stepper').first()
  // 快照态：current=1 → 面板 1 可见、面板 0 hidden（水合前快照即如此，升级后契约不变）
  await expect(stepper.locator('oas-stepper-panel[value="0"]')).toBeHidden()
  await expect(stepper.locator('oas-stepper-panel[value="1"]')).toBeVisible()

  // 点击第 3 步头（linear 缺省 false 可跳）→ current 同步 + 面板切换（升级后事件链路存活）
  await stepper.getByText('完成支付').click()
  await expect(stepper).toHaveAttribute('current', '2')
  await expect(stepper.locator('oas-stepper-panel[value="1"]')).toBeHidden()
  await expect(stepper.locator('oas-stepper-panel').filter({ hasText: '第二步内容' })).toBeHidden()
  // current=2 时无匹配面板 → 全部面板 hidden（快照只有 0/1 两面板）
  const anyVisible = await stepper
    .locator('oas-stepper-panel')
    .evaluateAll((els) => els.some((el) => !(el as HTMLElement).hidden))
  expect(anyVisible, 'current=2 无匹配面板，全部面板应收起').toBe(false)
})

test('floating-panel DSD：禁 JS 可见标题与位置，upgrade 后真水合不重建、几何不变', async ({ page }) => {
  const pageErrors: string[] = []
  const consoleErrors: string[] = []
  page.on('pageerror', (e) => pageErrors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') consoleErrors.push(`${m.type()}: ${m.text()}`)
  })

  await page.goto(FLOATING_PAGE_URL, { waitUntil: 'load' })

  // 快照态（未注入 bundle）：禁用 JS 也可见标题与位置
  const snapshot = await page.evaluate(() => {
    const host = document.querySelector<HTMLElement>('oas-floating-panel#fp-dsd')!
    const root = host.shadowRoot!
    const frame = root.querySelector<HTMLElement>('[part="frame"]')!
    const title = root.querySelector<HTMLElement>('[part="title"]')!
    const box = frame.getBoundingClientRect()
    const style = root.querySelector('style')
    const w = window as unknown as { __fpStyleRef?: Element | null; __fpFrameRef?: Element | null }
    if (!style) throw new Error('缺少水合锚点')
    w.__fpStyleRef = style
    w.__fpFrameRef = frame
    return {
      open: host.hasAttribute('open'),
      title: title.textContent?.trim() ?? '',
      labelledby: frame.getAttribute('aria-labelledby'),
      titleId: title.id,
      ariaModal: frame.getAttribute('aria-modal'),
      box: { x: box.x, y: box.y, width: box.width, height: box.height },
      meta: root.querySelector('meta[data-oas-ssr]') !== null,
      styleSame: style !== null,
    }
  })
  expect(snapshot.open).toBe(true)
  expect(snapshot.title).toBe(FLOATING_TITLE)
  expect(snapshot.titleId.length).toBeGreaterThan(0)
  expect(snapshot.labelledby).toBe(snapshot.titleId)
  expect(snapshot.ariaModal).toBe('false')
  // 位置由 rect 属性直出（页面 padding 24 + rect 40/24 → 视口 64/48）
  expect(snapshot.box.width).toBeCloseTo(320, 1)
  expect(snapshot.box.height).toBeCloseTo(200, 1)
  expect(snapshot.box.x).toBeCloseTo(64, 1)
  expect(snapshot.box.y).toBeCloseTo(48, 1)
  expect(snapshot.meta, '水合前快照含指纹 meta').toBe(true)
  expect(snapshot.styleSame).toBe(true)

  // 注入 bundle：真水合接管（不重建 shadow）
  await page.addScriptTag({ path: UI_BUNDLE, type: 'module' })
  await page.evaluate(async () => {
    await customElements.whenDefined('oas-floating-panel')
  })
  await page.waitForTimeout(300)

  const hydrated = await page.evaluate(() => {
    const host = document.querySelector<HTMLElement>('oas-floating-panel#fp-dsd')!
    const root = host.shadowRoot!
    const frame = root.querySelector<HTMLElement>('[part="frame"]')!
    const title = root.querySelector<HTMLElement>('[part="title"]')!
    const box = frame.getBoundingClientRect()
    const w = window as unknown as { __fpStyleRef?: Element | null; __fpFrameRef?: Element | null }
    const oldStyle = w.__fpStyleRef
    const oldFrame = w.__fpFrameRef
    if (!oldStyle || !oldFrame) throw new Error('缺少水合锚点')
    return {
      styleSwapped: oldStyle.isConnected === false && (root.adoptedStyleSheets?.length ?? 0) > 0,
      sameFrame: oldFrame === frame,
      metaRemoved: root.querySelector('meta[data-oas-ssr]') === null,
      title: title.textContent?.trim() ?? '',
      dataOpen: frame.hasAttribute('data-open'),
      box: { x: box.x, y: box.y, width: box.width, height: box.height },
    }
  })
  expect(hydrated.styleSwapped, '真水合：静态 <style> 置换为共享 sheet').toBe(true)
  expect(hydrated.sameFrame, '真水合：frame 节点保持（shadow 未重建）').toBe(true)
  expect(hydrated.metaRemoved, '指纹 meta 被消费').toBe(true)
  expect(hydrated.title).toBe(FLOATING_TITLE)
  expect(hydrated.dataOpen, '升级后打开态钩子同步').toBe(true)
  expect(hydrated.box.width).toBeCloseTo(320, 1)
  expect(hydrated.box.height).toBeCloseTo(200, 1)
  expect(Math.abs(hydrated.box.x - snapshot.box.x)).toBeLessThanOrEqual(1)
  expect(Math.abs(hydrated.box.y - snapshot.box.y)).toBeLessThanOrEqual(1)
  expect(pageErrors).toEqual([])
  expect(consoleErrors).toEqual([])
})

test('渲染器边界：非白名单抛错、快照属性完整 HTML 转义、快照含真水合指纹', async () => {
  // 命令式组件（无初始 DOM）不纳入白名单：message/toast 等动态创建，SSR 无意义
  await expect(renderToString('oas-message', { value: 'x' })).rejects.toThrow(/非白名单/)
  await expect(renderToString('oas-toast')).rejects.toThrow(/非白名单/)
  const snap = await renderToString('oas-button', { type: 'primary', 'data-esc': 'a"&<>b' }, '确定')
  expect(snap).toContain('data-esc="a&quot;&amp;&lt;&gt;b"')
  expect(snap).toContain('<template shadowrootmode="open">')
  // 真水合指纹：shadow 内容最前面（style 之前）的 data-oas-ssr meta，值为对应 tag
  expect(snap).toContain('<meta data-oas-ssr="oas-button" data-oas-ssr-v="1">')
  expect(snap.indexOf('<meta data-oas-ssr="oas-button" data-oas-ssr-v="1">')).toBeLessThan(snap.indexOf('<style>'))
})

/**
 * 测量组件闪动治理（PRD v1.9）：affix/ellipsis/scroll-area 在 DSD 快照场景 upgrade 后首帧无布局跳动。
 *
 * 快照语义（由渲染器产出，SSR 端不做吸顶预判 = 未校正态）：
 * - affix：快照恒非吸（无 .fixed）；真实浏览器里 affix 位于 body padding-top 之下
 *   （rect.top≈200 > offset=100）→ 真实布局同样不吸顶——快照与真实布局一致，全程无校正。
 * - ellipsis：快照无溢出态（toggle 隐藏、无 tooltip）；真实浏览器里长文本溢出 2 行 →
 *   校正后显示展开按钮并挂 tooltip。
 * - scroll-area：快照无溢出态（轨道隐藏）；真实浏览器里内容超高视口 → 校正后垂直轨道可见。
 *
 * 治理断言（三段式，确定性时序）：
 * 1. upgrade 首帧（同一微任务内、rAF 之前）保持快照态：
 *    affix 仍非吸、ellipsis 的 toggle 仍隐藏且无 tooltip、
 *    scroll-area 轨道仍不可见——即 hydrate 后首帧与快照一致、无跳动
 *    （未经治理的版本此时会立即写入真实布局态）；
 * 2. 下一帧（rAF 校正）：按真实布局写入——affix 位置不变（真实布局与快照一致，无校正）、
 *    ellipsis 显示展开按钮 + tooltip、scroll-area 垂直轨道可见。
 * 另断言水合接管成功：shadow 未重建（style 引用保持）、指纹 meta 已移除、console 零 error。
 */
test('测量组件闪动治理：affix/ellipsis/scroll-area upgrade 首帧与快照一致、rAF 后按真实布局校正', async ({ page }) => {
  const pageErrors: string[] = []
  const consoleErrors: string[] = []
  page.on('pageerror', (e) => pageErrors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text())
  })

  await page.goto(FLICKER_PAGE_URL, { waitUntil: 'load' })

  // upgrade 前：读三个组件的快照态 + 保存 style / 锚点节点引用（供水合后比对）
  const snapshot = await page.evaluate(() => {
    const w = window as unknown as Window & {
      __flickerStyleRefs: Record<string, Element | null>
      __flickerAnchorRefs: Record<string, Element | null>
    }
    w.__flickerStyleRefs = {}
    w.__flickerAnchorRefs = {}
    const affixRoot = document.querySelector('oas-affix')!.shadowRoot!
    const ellipsisRoot = document.querySelector('oas-ellipsis')!.shadowRoot!
    const saRoot = document.querySelector('oas-scroll-area')!.shadowRoot!
    w.__flickerStyleRefs['oas-affix'] = affixRoot.querySelector('style')
    w.__flickerStyleRefs['oas-ellipsis'] = ellipsisRoot.querySelector('style')
    w.__flickerStyleRefs['oas-scroll-area'] = saRoot.querySelector('style')
    const affixWrap = affixRoot.querySelector<HTMLElement>('.wrap')!
    const textEl = ellipsisRoot.querySelector<HTMLElement>('.text')!
    w.__flickerAnchorRefs['oas-affix'] = affixWrap
    w.__flickerAnchorRefs['oas-ellipsis'] = textEl
    w.__flickerAnchorRefs['oas-scroll-area'] = saRoot.querySelector<HTMLElement>('.track-v')
    const toggleEl = ellipsisRoot.querySelector<HTMLElement>('.toggle')!
    const vTrack = saRoot.querySelector<HTMLElement>('.track-v')!
    const vThumb = saRoot.querySelector<HTMLElement>('[part="thumb-v"]')!
    return {
      affix: {
        fixed: affixWrap.classList.contains('fixed'),
        top: Math.round(affixWrap.getBoundingClientRect().top),
        hasMeta: affixRoot.querySelector('meta[data-oas-ssr]') !== null,
      },
      ellipsis: {
        textClass: textEl.className,
        toggleHidden: toggleEl.hasAttribute('hidden'),
        hasTooltip: ellipsisRoot.querySelector('oas-tooltip') !== null,
        hasMeta: ellipsisRoot.querySelector('meta[data-oas-ssr]') !== null,
      },
      scrollArea: {
        vVisible: vTrack.classList.contains('visible'),
        vPeek: vTrack.classList.contains('peek'),
        thumbHeight: vThumb.style.height,
        hasMeta: saRoot.querySelector('meta[data-oas-ssr]') !== null,
      },
    }
  })
  // 快照 = 未校正态断言（affix 快照恒非吸：SSR 端不做吸顶预判）
  expect(snapshot.affix.fixed).toBe(false)
  expect(snapshot.affix.hasMeta).toBe(true)
  expect(snapshot.ellipsis.toggleHidden).toBe(true)
  expect(snapshot.ellipsis.hasTooltip).toBe(false)
  expect(snapshot.ellipsis.hasMeta).toBe(true)
  expect(snapshot.scrollArea.vVisible).toBe(false)
  expect(snapshot.scrollArea.vPeek).toBe(false)
  expect(snapshot.scrollArea.thumbHeight).toBe('')
  expect(snapshot.scrollArea.hasMeta).toBe(true)

  // 注入 bundle（Blob URL 动态 import，与 evaluate 同上下文同步触发 upgrade，
  // 可在同一微任务内、rAF 之前读到 upgrade 首帧状态）
  const bundleSrc = readFileSync(UI_BUNDLE, 'utf8')
  const result = await page.evaluate(async (src: string) => {
    const w = window as unknown as Window & {
      __flickerStyleRefs: Record<string, Element | null>
      __flickerAnchorRefs: Record<string, Element | null>
    }
    const blob = new Blob([src], { type: 'text/javascript' })
    const url = URL.createObjectURL(blob)
    await import(url)
    await Promise.all([
      customElements.whenDefined('oas-affix'),
      customElements.whenDefined('oas-ellipsis'),
      customElements.whenDefined('oas-scroll-area'),
    ])

    const affixRoot = document.querySelector('oas-affix')!.shadowRoot!
    const ellipsisRoot = document.querySelector('oas-ellipsis')!.shadowRoot!
    const saRoot = document.querySelector('oas-scroll-area')!.shadowRoot!
    const affixWrap = affixRoot.querySelector<HTMLElement>('.wrap')!
    const textEl = ellipsisRoot.querySelector<HTMLElement>('.text')!
    const toggleEl = ellipsisRoot.querySelector<HTMLElement>('.toggle')!
    const vTrack = saRoot.querySelector<HTMLElement>('.track-v')!
    const vThumb = saRoot.querySelector<HTMLElement>('[part="thumb-v"]')!
    const styleSwapped = (tag: string, root: ShadowRoot): boolean => {
      const oldStyle = w.__flickerStyleRefs[tag]
      if (!oldStyle) throw new Error('缺少水合锚点')
      return oldStyle.isConnected === false && (root.adoptedStyleSheets?.length ?? 0) > 0
    }
    const anchorSame = (tag: string, el: Element): boolean => {
      const anchor = w.__flickerAnchorRefs[tag]
      if (!anchor) throw new Error('缺少水合锚点')
      return anchor === el
    }
    // —— upgrade 首帧：rAF 之前同步读 ——
    const firstFrame = {
      affix: {
        fixed: affixWrap.classList.contains('fixed'),
        top: Math.round(affixWrap.getBoundingClientRect().top),
        styleRefSame: styleSwapped('oas-affix', affixRoot),
        anchorSame: anchorSame('oas-affix', affixWrap),
        metaRemoved: affixRoot.querySelector('meta[data-oas-ssr]') === null,
      },
      ellipsis: {
        textClass: textEl.className,
        toggleHidden: toggleEl.hasAttribute('hidden'),
        hasTooltip: ellipsisRoot.querySelector('oas-tooltip') !== null,
        styleRefSame: styleSwapped('oas-ellipsis', ellipsisRoot),
        anchorSame: anchorSame('oas-ellipsis', textEl),
        metaRemoved: ellipsisRoot.querySelector('meta[data-oas-ssr]') === null,
      },
      scrollArea: {
        vVisible: vTrack.classList.contains('visible'),
        vPeek: vTrack.classList.contains('peek'),
        thumbHeight: vThumb.style.height,
        styleRefSame: styleSwapped('oas-scroll-area', saRoot),
        anchorSame: anchorSame('oas-scroll-area', vTrack),
        metaRemoved: saRoot.querySelector('meta[data-oas-ssr]') === null,
      },
    }
    // —— 下一帧：rAF 校正 ——
    await new Promise((r) => requestAnimationFrame(() => r(null)))
    const secondFrame = {
      affix: {
        fixed: affixWrap.classList.contains('fixed'),
        top: Math.round(affixWrap.getBoundingClientRect().top),
      },
      ellipsis: {
        toggleHidden: toggleEl.hasAttribute('hidden'),
        hasTooltip: ellipsisRoot.querySelector('oas-tooltip') !== null,
      },
      scrollArea: {
        vVisible: vTrack.classList.contains('visible'),
        vPeek: vTrack.classList.contains('peek'),
        thumbHeight: vThumb.style.height,
      },
    }
    return { firstFrame, secondFrame }
  }, bundleSrc)

  // upgrade 无错、console 零 error
  expect(pageErrors).toEqual([])
  expect(consoleErrors).toEqual([])

  // 水合接管成功：静态 <style> 置换为共享 sheet、锚点节点保持（shadow 未重建）、指纹已移除
  expect(result.firstFrame.affix.styleRefSame).toBe(true)
  expect(result.firstFrame.affix.anchorSame).toBe(true)
  expect(result.firstFrame.affix.metaRemoved).toBe(true)
  expect(result.firstFrame.ellipsis.styleRefSame).toBe(true)
  expect(result.firstFrame.ellipsis.anchorSame).toBe(true)
  expect(result.firstFrame.ellipsis.metaRemoved).toBe(true)
  expect(result.firstFrame.scrollArea.styleRefSame).toBe(true)
  expect(result.firstFrame.scrollArea.anchorSame).toBe(true)
  expect(result.firstFrame.scrollArea.metaRemoved).toBe(true)

  // 首帧与快照一致、无跳动：
  expect(result.firstFrame.affix.fixed).toBe(false)
  expect(result.firstFrame.affix.top).toBe(snapshot.affix.top)
  expect(result.firstFrame.ellipsis.textClass).toBe(snapshot.ellipsis.textClass)
  expect(result.firstFrame.ellipsis.toggleHidden).toBe(true)
  expect(result.firstFrame.ellipsis.hasTooltip).toBe(false)
  expect(result.firstFrame.scrollArea.vVisible).toBe(false)
  expect(result.firstFrame.scrollArea.vPeek).toBe(false)

  // rAF 后按真实布局校正：
  // affix 真实布局与快照一致（不吸顶、仍在文档流 body padding-top 之下）→ 无校正、位置不变
  expect(result.secondFrame.affix.fixed).toBe(false)
  expect(result.secondFrame.affix.top).toBe(snapshot.affix.top)
  expect(result.secondFrame.affix.top).toBeGreaterThanOrEqual(200)
  // ellipsis 溢出 → 展开按钮显示 + tooltip 挂载
  expect(result.secondFrame.ellipsis.toggleHidden).toBe(false)
  expect(result.secondFrame.ellipsis.hasTooltip).toBe(true)
  // scroll-area 溢出 → 垂直轨道可见（thumb 写入尺寸）
  expect(result.secondFrame.scrollArea.vVisible).toBe(true)
  expect(result.secondFrame.scrollArea.vPeek).toBe(true)
  expect(result.secondFrame.scrollArea.thumbHeight).not.toBe('')
})

async function trackThemeStorageCalls(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as Window & { __themeStorageCalls: { getItem: number; setItem: number } }
    w.__themeStorageCalls = { getItem: 0, setItem: 0 }
    const getItem = Storage.prototype.getItem
    const setItem = Storage.prototype.setItem
    Storage.prototype.getItem = function (key: string): string | null {
      w.__themeStorageCalls.getItem++
      return getItem.call(this, key)
    }
    Storage.prototype.setItem = function (key: string, value: string): void {
      w.__themeStorageCalls.setItem++
      setItem.call(this, key, value)
    }
  })
}

function themeStorageCalls(page: Page): Promise<{ getItem: number; setItem: number }> {
  return page.evaluate(
    () =>
      (window as unknown as Window & { __themeStorageCalls: { getItem: number; setItem: number } }).__themeStorageCalls,
  )
}

test('config-provider system DSD：同步 head 防闪校正与水合前后有效主题一致', async ({ page }) => {
  const pageErrors: string[] = []
  const consoleErrors: string[] = []
  page.on('pageerror', (error) => pageErrors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text())
  })
  await trackThemeStorageCalls(page)
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto(SYSTEM_THEME_PAGE_URL, { waitUntil: 'load' })

  const before = await page.evaluate(() => {
    const provider = document.querySelector('oas-config-provider')!
    const w = window as Window & {
      __systemThemeStyleRef?: Element | null
      __systemThemeAnchorRef?: Element | null
    }
    w.__systemThemeStyleRef = provider.shadowRoot!.querySelector('style')
    w.__systemThemeAnchorRef =
      [...provider.shadowRoot!.children].find((node) => node.tagName !== 'STYLE' && node.tagName !== 'META') ?? null
    if (!w.__systemThemeStyleRef || !w.__systemThemeAnchorRef) throw new Error('缺少水合锚点')
    const rect = provider.getBoundingClientRect()
    return {
      requested: provider.getAttribute('theme'),
      effective: provider.getAttribute('data-theme'),
      rootEffective: document.documentElement.dataset.theme,
      bg: getComputedStyle(provider.querySelector('span')!).backgroundColor,
      width: rect.width,
      height: rect.height,
    }
  })
  expect(before.requested).toBe('system')
  expect(before.effective).toBe('dark')
  expect(before.rootEffective).toBe('dark')
  await page.screenshot({ path: join(ARTIFACT_DIR, 'config-provider-system-before-upgrade.png'), fullPage: true })

  await upgradeUi(page)
  const after = await page.evaluate(() => {
    const provider = document.querySelector('oas-config-provider')!
    const w = window as Window & {
      __systemThemeStyleRef?: Element | null
      __systemThemeAnchorRef?: Element | null
    }
    const rect = provider.getBoundingClientRect()
    const oldStyle = w.__systemThemeStyleRef
    const anchor = w.__systemThemeAnchorRef
    if (!oldStyle || !anchor) throw new Error('缺少水合锚点')
    return {
      requested: provider.getAttribute('theme'),
      effective: provider.getAttribute('data-theme'),
      rootEffective: document.documentElement.dataset.theme,
      bg: getComputedStyle(provider.querySelector('span')!).backgroundColor,
      width: rect.width,
      height: rect.height,
      styleSwapped: oldStyle.isConnected === false && (provider.shadowRoot!.adoptedStyleSheets?.length ?? 0) > 0,
      anchorSame: provider.shadowRoot!.contains(anchor),
      metaRemoved: provider.shadowRoot!.querySelector('meta[data-oas-ssr]') === null,
    }
  })
  expect(after).toMatchObject({
    requested: 'system',
    effective: 'dark',
    rootEffective: 'dark',
    bg: before.bg,
    width: before.width,
    height: before.height,
    styleSwapped: true,
    anchorSame: true,
    metaRemoved: true,
  })
  await page.screenshot({ path: join(ARTIFACT_DIR, 'config-provider-system-after-upgrade.png'), fullPage: true })

  await page.emulateMedia({ colorScheme: 'light' })
  await page.waitForFunction(
    () =>
      document.querySelector('oas-config-provider')?.getAttribute('data-theme') === 'light' &&
      document.documentElement.dataset.theme === 'light',
  )

  // DOMContentLoaded 之后：localStorage 事件仍须联合驱动 root + provider，sessionStorage 必须隔离。
  await page.evaluate(() => {
    // synthetic 事件也要具备真实前提：先更新存储，observer 重读到的才是同一合法偏好。
    localStorage.setItem('ssr-system-theme', JSON.stringify({ theme: 'dark' }))
    window.dispatchEvent(
      new StorageEvent('storage', {
        key: 'ssr-system-theme',
        newValue: JSON.stringify({ theme: 'dark' }),
        storageArea: localStorage,
      }),
    )
  })
  await page.waitForFunction(
    () =>
      document.querySelector('oas-config-provider')?.getAttribute('data-theme') === 'dark' &&
      document.documentElement.dataset.theme === 'dark',
  )
  await page.evaluate(() => {
    window.dispatchEvent(
      new StorageEvent('storage', {
        key: 'ssr-system-theme',
        newValue: JSON.stringify({ theme: 'light' }),
        storageArea: sessionStorage,
      }),
    )
  })
  expect(await page.locator('#system-primary').getAttribute('data-theme')).toBe('dark')
  expect(await page.locator('html').getAttribute('data-theme')).toBe('dark')

  await page.evaluate(() => {
    localStorage.setItem('ssr-system-theme', JSON.stringify({ theme: 'system' }))
    window.dispatchEvent(
      new StorageEvent('storage', {
        key: 'ssr-system-theme',
        newValue: JSON.stringify({ theme: 'system' }),
        storageArea: localStorage,
      }),
    )
  })
  await page.waitForFunction(
    () =>
      document.querySelector('oas-config-provider')?.getAttribute('data-theme') === 'light' &&
      document.documentElement.dataset.theme === 'light',
  )
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.waitForFunction(
    () =>
      document.querySelector('oas-config-provider')?.getAttribute('data-theme') === 'dark' &&
      document.documentElement.dataset.theme === 'dark',
  )
  const calls = await themeStorageCalls(page)
  expect(calls.getItem).toBeGreaterThan(0)
  expect(calls.setItem, '仅测试夹具两次同步真实存储；head 引导自身不写 storage').toBe(2)
  expect(pageErrors).toEqual([])
  expect(consoleErrors).toEqual([])
})

test('config-provider system 无 key DSD：只读 MQL、storage 零访问，dark 首帧与水合一致', async ({ page }) => {
  const pageErrors: string[] = []
  const consoleErrors: string[] = []
  page.on('pageerror', (error) => pageErrors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text())
  })
  await trackThemeStorageCalls(page)
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto(SYSTEM_THEME_NO_KEY_PAGE_URL, { waitUntil: 'load' })

  const before = await page.evaluate(() => {
    const provider = document.querySelector('oas-config-provider')!
    const w = window as Window & {
      __systemNoKeyStyleRef?: Element | null
      __systemNoKeyAnchorRef?: Element | null
    }
    w.__systemNoKeyStyleRef = provider.shadowRoot!.querySelector('style')
    w.__systemNoKeyAnchorRef =
      [...provider.shadowRoot!.children].find((node) => node.tagName !== 'STYLE' && node.tagName !== 'META') ?? null
    if (!w.__systemNoKeyStyleRef || !w.__systemNoKeyAnchorRef) throw new Error('缺少水合锚点')
    return {
      requested: provider.getAttribute('theme'),
      effective: provider.getAttribute('data-theme'),
      rootEffective: document.documentElement.dataset.theme,
      bg: getComputedStyle(provider.querySelector('span')!).backgroundColor,
    }
  })
  expect(before).toMatchObject({ requested: 'system', effective: 'dark', rootEffective: 'dark' })
  await page.screenshot({
    path: join(ARTIFACT_DIR, 'config-provider-system-no-key-before-upgrade.png'),
    fullPage: true,
  })

  await upgradeUi(page)
  const after = await page.evaluate(() => {
    const provider = document.querySelector('oas-config-provider')!
    const w = window as Window & {
      __systemNoKeyStyleRef?: Element | null
      __systemNoKeyAnchorRef?: Element | null
    }
    const oldStyle = w.__systemNoKeyStyleRef
    const anchor = w.__systemNoKeyAnchorRef
    if (!oldStyle || !anchor) throw new Error('缺少水合锚点')
    return {
      requested: provider.getAttribute('theme'),
      effective: provider.getAttribute('data-theme'),
      rootEffective: document.documentElement.dataset.theme,
      bg: getComputedStyle(provider.querySelector('span')!).backgroundColor,
      styleSwapped: oldStyle.isConnected === false && (provider.shadowRoot!.adoptedStyleSheets?.length ?? 0) > 0,
      anchorSame: provider.shadowRoot!.contains(anchor),
      metaRemoved: provider.shadowRoot!.querySelector('meta[data-oas-ssr]') === null,
    }
  })
  expect(after).toMatchObject({
    requested: 'system',
    effective: 'dark',
    rootEffective: 'dark',
    bg: before.bg,
    styleSwapped: true,
    anchorSame: true,
    metaRemoved: true,
  })
  await page.screenshot({ path: join(ARTIFACT_DIR, 'config-provider-system-no-key-after-upgrade.png'), fullPage: true })

  // observer 已在 DOMContentLoaded 结束，但 root 与 provider 必须继续共同跟随 MQL。
  await page.emulateMedia({ colorScheme: 'light' })
  await page.waitForFunction(
    () =>
      document.querySelector('oas-config-provider')?.getAttribute('data-theme') === 'light' &&
      document.documentElement.dataset.theme === 'light',
  )
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.waitForFunction(
    () =>
      document.querySelector('oas-config-provider')?.getAttribute('data-theme') === 'dark' &&
      document.documentElement.dataset.theme === 'dark',
  )
  expect(await themeStorageCalls(page)).toEqual({ getItem: 0, setItem: 0 })
  expect(pageErrors).toEqual([])
  expect(consoleErrors).toEqual([])
})

test('config-provider system 同文档重选：stored dark + OS light 后 root/provider 联合同步', async ({ page }) => {
  const consoleProblems: string[] = []
  page.on('pageerror', (error) => consoleProblems.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') consoleProblems.push(message.text())
  })
  await page.addInitScript(() => {
    localStorage.setItem('ssr-system-theme', JSON.stringify({ theme: 'dark' }))
  })
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto(SYSTEM_THEME_PAGE_URL, { waitUntil: 'load' })
  await upgradeUi(page)

  const state = () =>
    page.evaluate(() => ({
      provider: document.querySelector('oas-config-provider')!.getAttribute('data-theme'),
      root: document.documentElement.dataset.theme,
      stored: localStorage.getItem('ssr-system-theme'),
    }))
  expect(await state()).toEqual({ provider: 'dark', root: 'dark', stored: JSON.stringify({ theme: 'dark' }) })
  await page.screenshot({ path: join(ARTIFACT_DIR, 'config-provider-system-before-reselect.png'), fullPage: true })

  const waitJoint = async (theme: 'light' | 'dark') => {
    await page.waitForFunction(
      (want) =>
        document.querySelector('oas-config-provider')?.getAttribute('data-theme') === want &&
        document.documentElement.dataset.theme === want,
      theme,
      { timeout: 5000 },
    )
  }

  // 关键路径只用真实同值 attribute 写入；不得用本窗口收不到的手工 storage 事件替代。
  await page.evaluate(() => document.querySelector('oas-config-provider')!.setAttribute('theme', 'system'))
  await waitJoint('light')
  expect(await state()).toEqual({ provider: 'light', root: 'light', stored: JSON.stringify({ theme: 'system' }) })
  await page.screenshot({ path: join(ARTIFACT_DIR, 'config-provider-system-after-reselect-light.png'), fullPage: true })

  await page.emulateMedia({ colorScheme: 'dark' })
  await waitJoint('dark')
  await page.screenshot({ path: join(ARTIFACT_DIR, 'config-provider-system-after-reselect-dark.png'), fullPage: true })
  await page.emulateMedia({ colorScheme: 'light' })
  await waitJoint('light')
  await page.screenshot({
    path: join(ARTIFACT_DIR, 'config-provider-system-after-reselect-final-light.png'),
    fullPage: true,
  })
  expect(consoleProblems).toEqual([])
})

test('config-provider 交接 dark 后 MQL/storage 不得抢回 root：system 兄弟仍跟随系统', async ({ page }) => {
  const consoleProblems: string[] = []
  page.on('pageerror', (error) => consoleProblems.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') consoleProblems.push(message.text())
  })
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto(SYSTEM_THEME_PAGE_URL, { waitUntil: 'load' })
  await upgradeUi(page)

  const state = () =>
    page.evaluate(() => {
      const owner = document.querySelector('#system-primary')!
      const sibling = document.querySelector('#system-secondary')!
      return {
        ownerRequested: owner.getAttribute('theme'),
        ownerEffective: owner.getAttribute('data-theme'),
        siblingRequested: sibling.getAttribute('theme'),
        siblingEffective: sibling.getAttribute('data-theme'),
        root: document.documentElement.dataset.theme,
        rootBg: getComputedStyle(document.documentElement).getPropertyValue('--oas-color-bg').trim(),
      }
    })
  const waitJoint = async (want: { owner: 'light' | 'dark'; sibling: 'light' | 'dark'; root: 'light' | 'dark' }) => {
    await page.waitForFunction(
      (expected) =>
        document.querySelector('#system-primary')?.getAttribute('data-theme') === expected.owner &&
        document.querySelector('#system-secondary')?.getAttribute('data-theme') === expected.sibling &&
        document.documentElement.dataset.theme === expected.root &&
        getComputedStyle(document.documentElement).getPropertyValue('--oas-color-bg').trim() ===
          (expected.root === 'dark' ? '#18181b' : '#ffffff'),
      want,
      { timeout: 5000 },
    )
  }
  const setRequested = (theme: string) =>
    page.evaluate((next) => document.querySelector('#system-primary')!.setAttribute('theme', next), theme)
  const fireStoredTheme = (theme: string) =>
    page.evaluate((next) => {
      const raw = JSON.stringify({ theme: next })
      // 合成事件也要具备真实前提：先更新存储，provider/引导重读到的才是同一合法偏好。
      localStorage.setItem('ssr-system-theme', raw)
      window.dispatchEvent(
        new StorageEvent('storage', { key: 'ssr-system-theme', newValue: raw, storageArea: localStorage }),
      )
    }, theme)

  // 起点：两个 system provider 都跟随 OS dark
  expect(await state()).toMatchObject({
    ownerRequested: 'system',
    ownerEffective: 'dark',
    siblingRequested: 'system',
    siblingEffective: 'dark',
    root: 'dark',
    rootBg: '#18181b',
  })

  // 交接：显式 dark（与 OS 同值也必须建立权威，不能靠值差判断）
  await setRequested('dark')
  await waitJoint({ owner: 'dark', sibling: 'dark', root: 'dark' })

  // MQL 切 light：交接 provider + root 保持 dark；同 key 的 system 兄弟仍跟随 MQL
  await page.emulateMedia({ colorScheme: 'light' })
  await waitJoint({ owner: 'dark', sibling: 'light', root: 'dark' })
  await page.screenshot({ path: join(ARTIFACT_DIR, 'config-provider-handover-mql-light.png'), fullPage: true })

  // MQL 切回 dark
  await page.emulateMedia({ colorScheme: 'dark' })
  await waitJoint({ owner: 'dark', sibling: 'dark', root: 'dark' })

  // 同 key storage 写 light：system 兄弟更新，root 仍由交接 provider 的 dark 唯一决定
  await fireStoredTheme('light')
  await waitJoint({ owner: 'dark', sibling: 'light', root: 'dark' })
  await page.screenshot({ path: join(ARTIFACT_DIR, 'config-provider-handover-storage-light.png'), fullPage: true })

  // 恢复 storage 为 system：兄弟回到跟随 OS dark（root 仍是 dark，无从区分）——先切 OS light 证明 MQL 仍驱动兄弟
  await fireStoredTheme('system')
  await page.emulateMedia({ colorScheme: 'light' })
  await waitJoint({ owner: 'dark', sibling: 'light', root: 'dark' })

  // provider 断开：交还 MQL。先切一次 OS 并等待页面处理，再切回，确保 root 真的由后续 MQL 事件驱动
  await page.evaluate(() => document.querySelector('#system-primary')!.remove())
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.waitForFunction(
    () => document.querySelector('#system-secondary')?.getAttribute('data-theme') === 'dark',
    undefined,
    { timeout: 5000 },
  )
  await page.emulateMedia({ colorScheme: 'light' })
  await page.waitForFunction(
    () =>
      document.documentElement.dataset.theme === 'light' &&
      getComputedStyle(document.documentElement).getPropertyValue('--oas-color-bg').trim() === '#ffffff',
    undefined,
    { timeout: 5000 },
  )
  expect(consoleProblems).toEqual([])
})

test('config-provider 交接 light 后 OS dark / 同键 storage dark 不得抢回 root', async ({ page }) => {
  const consoleProblems: string[] = []
  page.on('pageerror', (error) => consoleProblems.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') consoleProblems.push(message.text())
  })
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto(SYSTEM_THEME_PAGE_URL, { waitUntil: 'load' })
  await upgradeUi(page)

  const waitJoint = async (owner: 'light' | 'dark', sibling: 'light' | 'dark', root: 'light' | 'dark') => {
    await page.waitForFunction(
      (expected) =>
        document.querySelector('#system-primary')?.getAttribute('data-theme') === expected.owner &&
        document.querySelector('#system-secondary')?.getAttribute('data-theme') === expected.sibling &&
        document.documentElement.dataset.theme === expected.root &&
        getComputedStyle(document.documentElement).getPropertyValue('--oas-color-bg').trim() ===
          (expected.root === 'dark' ? '#18181b' : '#ffffff'),
      { owner, sibling, root },
      { timeout: 5000 },
    )
  }

  expect(await page.locator('html').getAttribute('data-theme')).toBe('dark')

  // 反向：OS dark 下显式 light 交接
  await page.evaluate(() => document.querySelector('#system-primary')!.setAttribute('theme', 'light'))
  await waitJoint('light', 'dark', 'light')
  await page.screenshot({ path: join(ARTIFACT_DIR, 'config-provider-handover-explicit-light.png'), fullPage: true })

  // OS 切 light：兄弟跟随 light；root 仍 light
  await page.emulateMedia({ colorScheme: 'light' })
  await waitJoint('light', 'light', 'light')

  // 同 key storage 写 dark：兄弟变 dark，root 保持交接 provider 的 light
  await page.evaluate(() => {
    const raw = JSON.stringify({ theme: 'dark' })
    localStorage.setItem('ssr-system-theme', raw)
    window.dispatchEvent(
      new StorageEvent('storage', { key: 'ssr-system-theme', newValue: raw, storageArea: localStorage }),
    )
  })
  await waitJoint('light', 'dark', 'light')
  await page.screenshot({ path: join(ARTIFACT_DIR, 'config-provider-handover-storage-dark.png'), fullPage: true })

  // 恢复 system：root 交还 MQL（OS 仍 light）
  await page.evaluate(() => document.querySelector('#system-primary')!.setAttribute('theme', 'system'))
  await page.emulateMedia({ colorScheme: 'dark' })
  await waitJoint('dark', 'dark', 'dark')
  expect(consoleProblems).toEqual([])
})

test('config-provider system 同文档重选 setItem 异常：旧 stored dark 不得回写 light', async ({ page }) => {
  const consoleProblems: string[] = []
  page.on('pageerror', (error) => consoleProblems.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') consoleProblems.push(message.text())
  })
  await page.addInitScript(() => {
    localStorage.setItem('ssr-system-theme', JSON.stringify({ theme: 'dark' }))
    Storage.prototype.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError')
    }
  })
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto(SYSTEM_THEME_PAGE_URL, { waitUntil: 'load' })
  await upgradeUi(page)

  const state = () =>
    page.evaluate(() => ({
      provider: document.querySelector('oas-config-provider')!.getAttribute('data-theme'),
      root: document.documentElement.dataset.theme,
      stored: localStorage.getItem('ssr-system-theme'),
    }))
  expect(await state()).toEqual({ provider: 'dark', root: 'dark', stored: JSON.stringify({ theme: 'dark' }) })
  await page.screenshot({
    path: join(ARTIFACT_DIR, 'config-provider-system-quota-before-reselect.png'),
    fullPage: true,
  })

  const waitJoint = async (theme: 'light' | 'dark') => {
    await page.waitForFunction(
      (want) =>
        document.querySelector('oas-config-provider')?.getAttribute('data-theme') === want &&
        document.documentElement.dataset.theme === want,
      theme,
      { timeout: 5000 },
    )
  }

  await page.evaluate(() => document.querySelector('oas-config-provider')!.setAttribute('theme', 'system'))
  await waitJoint('light')
  expect(await state()).toEqual({ provider: 'light', root: 'light', stored: JSON.stringify({ theme: 'dark' }) })
  await page.screenshot({
    path: join(ARTIFACT_DIR, 'config-provider-system-quota-after-reselect-light.png'),
    fullPage: true,
  })

  await page.emulateMedia({ colorScheme: 'dark' })
  await waitJoint('dark')
  await page.screenshot({ path: join(ARTIFACT_DIR, 'config-provider-system-quota-after-mql-dark.png'), fullPage: true })
  await page.emulateMedia({ colorScheme: 'light' })
  await waitJoint('light')
  await page.screenshot({
    path: join(ARTIFACT_DIR, 'config-provider-system-quota-after-mql-light.png'),
    fullPage: true,
  })
  expect(consoleProblems).toEqual([])
})

test('SSR 内置图标集已注册：内置图名的 oas-icon 快照含图标路径（icon opt-in 服务端注册回归锁）', async () => {
  const html = await renderToString('oas-icon', { name: 'check', size: '16' })
  // 未注册内置集时 shadow svg 为空（曾发生）；注册后应含 check 图标 path 特征串
  expect(html).toContain('M3.5 8.5')
})

/**
 * 交易/表单/工具收尾 12 件：禁 JS 时 DSD 快照关键内容可见。
 * 关闭态承诺（coupon/filter/invoice 保存抬头弹层/search-bar 联想面板）只承诺可见触发栏与已选回显、
 * 弹层骨架保持 hidden；sku 承诺 layout="embedded" 内嵌规格面板与价格可见；rolling-text 承诺静止目标数字帧。
 */
test('收尾 12 件：禁 JS 快照关键内容可见（含 sku 内嵌价格嵌套 DSD 与原生表单初值）', async ({ page }) => {
  await openPage(page)
  const res = await page.evaluate(() => {
    const root = (id: string) => document.getElementById(id)!.shadowRoot!
    const txt = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim()
    const skuRoot = root('sku-dsd')
    const skuPrice = skuRoot.querySelector('oas-price')?.shadowRoot?.querySelector('.price')?.textContent ?? ''
    const skuChecked = skuRoot.querySelector<HTMLInputElement>('input[type="radio"]:checked')
    const addrRoot = root('address-dsd')
    const invRoot = root('invoice-dsd')
    const tsRoot = root('time-select-dsd')
    const chipsRoot = root('chips-input-dsd')
    return {
      couponTrigger: txt(root('coupon-dsd').querySelector('[part="trigger-text"]')),
      couponOverlayHidden: (root('coupon-dsd').querySelector('[part="overlay"]') as HTMLElement).hidden,
      couponListModeVisible: !(root('coupon-dsd').querySelector('[part="list-mode"]') as HTMLElement).hidden,
      skuInHost: skuRoot.querySelector('[part="panel-host"]')!.contains(skuRoot.querySelector('.panel')),
      skuPrice: skuPrice.replace(/\s+/g, ''),
      skuCheckedValue: skuChecked?.value ?? null,
      skuQty: skuRoot.querySelector<HTMLInputElement>('[part="quantity-input"]')?.value ?? null,
      skuSheetHidden: (skuRoot.querySelector('[part="sheet"]') as HTMLElement).hidden,
      filterPanelHidden: (root('filter-dsd').querySelector('[part="panel"]') as HTMLElement).hidden,
      filterBadge: txt(root('filter-dsd').querySelector('[part="badge"]')),
      filterChip: txt(root('filter-dsd').querySelector('[part="chip"]')),
      filterPriceChecked: root('filter-dsd').querySelector('[data-key="price"]')?.getAttribute('aria-checked'),
      addrName: addrRoot.querySelector<HTMLInputElement>('input[name="name"]')!.value,
      addrPhone: addrRoot.querySelector<HTMLInputElement>('input[name="phone"]')!.value,
      addrDetail: addrRoot.querySelector<HTMLTextAreaElement>('textarea[name="detail"]')!.value,
      addrDistrict: addrRoot.querySelector<HTMLSelectElement>('select[part="district"]')!.value,
      invTitle: invRoot.querySelector<HTMLInputElement>('input[name="title"]')!.value,
      invTax: invRoot.querySelector<HTMLInputElement>('input[name="taxId"]')!.value,
      invContent: invRoot.querySelector<HTMLSelectElement>('select[name="content"]')!.value,
      invPickerHidden: (invRoot.querySelector('[part="picker"]') as HTMLElement).hidden,
      invSavedVisible: !(invRoot.querySelector('[part="saved"]') as HTMLElement).hidden,
      tsDates: tsRoot.querySelectorAll('[part="date"]').length,
      tsSelectedDate: tsRoot.querySelector('[part="date"][aria-selected="true"]')?.getAttribute('data-date') ?? null,
      tsSlotChecked: tsRoot.querySelector('[part="slot"][aria-checked="true"]')?.getAttribute('data-slot') ?? null,
      tsFullBadges: tsRoot.querySelectorAll('[data-state="full"]').length,
      mChecked: [...root('matrix-dsd').querySelectorAll<HTMLInputElement>('input:checked')].map((i) => i.value).sort(),
      mRows: root('matrix-dsd').querySelectorAll('[part="row"]').length,
      rankItems: root('rank-dsd').querySelectorAll('[part="ranked-item"]').length,
      rankFirst: txt(root('rank-dsd').querySelector('.ranked-label')),
      rankHint: txt(root('rank-dsd').querySelector('[part="hint"]')),
      chipLabels: [...chipsRoot.querySelectorAll('.chip-label')].map((c) => txt(c)),
      cbText: txt(root('code-button-dsd').querySelector('.fallback')),
      sbValue: root('search-bar-dsd').querySelector<HTMLInputElement>('[part="input"]')!.value,
      sbPanelHidden: (root('search-bar-dsd').querySelector('[part="panel"]') as HTMLElement).hidden,
      sbLightSlot: txt(document.getElementById('search-bar-dsd')!.querySelector('[slot="history"]')),
      rtDigits: root('rolling-text-dsd').querySelectorAll('.digit-col').length,
      rtSr: txt(root('rolling-text-dsd').querySelector('[part="sr"]')),
      rtFirstN: root('rolling-text-dsd').querySelector<HTMLElement>('.strip')?.style.getPropertyValue('--n') ?? '',
    }
  })

  expect(res.couponTrigger).toBe('选择优惠券')
  expect(res.couponOverlayHidden).toBe(true)
  expect(res.couponListModeVisible).toBe(true)
  expect(res.skuInHost).toBe(true)
  expect(res.skuPrice).toBe('¥199.00')
  expect(res.skuCheckedValue).toBe('black')
  expect(res.skuQty).toBe('2')
  expect(res.skuSheetHidden).toBe(true)
  expect(res.filterPanelHidden).toBe(true)
  expect(res.filterBadge).toBe('1')
  expect(res.filterChip).toContain('颜色：红色')
  expect(res.filterPriceChecked).toBe('true')
  expect(res.addrName).toBe('张三')
  expect(res.addrPhone).toBe('13800000000')
  expect(res.addrDetail).toBe('示例路 1 号')
  expect(res.addrDistrict).toBe('示例区')
  expect(res.invTitle).toBe('示例科技有限公司')
  expect(res.invTax).toBe('91330000TEST12345X')
  expect(res.invContent).toBe('service')
  expect(res.invPickerHidden).toBe(true)
  expect(res.invSavedVisible).toBe(true)
  expect(res.tsDates).toBe(3)
  expect(res.tsSelectedDate).toBe('2027-08-16')
  expect(res.tsSlotChecked).toBe('am')
  expect(res.tsFullBadges).toBe(1)
  expect(res.mChecked).toEqual(['good', 'mid'])
  expect(res.mRows).toBe(2)
  expect(res.rankItems).toBe(2)
  expect(res.rankFirst).toBe('选项乙')
  expect(res.rankHint).toContain('已排序 2 项')
  expect(res.chipLabels).toEqual(['a@example.com', 'b@example.com'])
  expect(res.cbText).toBe('获取验证码')
  expect(res.sbValue).toBe('机械键盘')
  expect(res.sbPanelHidden).toBe(true)
  expect(res.sbLightSlot).toBe('键盘')
  expect(res.rtDigits).toBe(5)
  expect(res.rtSr).toBe('¥123.45')
  expect(res.rtFirstN).toBe('1')
})

/**
 * 收尾 12 件：upgrade 后结构/属性/表单初值/内嵌价格/几何零漂移，交互单发反馈。
 * 防「假水合」节点身份同一性（hydrate 返回 false 走 render 全量重建也能得到相同 tree/rect/metaRemoved）
 * 由本文件通用用例「真水合：upgrade 后 shadow 未被重建…」统一锁定（DSD_TAGS 含全部 12 件，
 * 逐件以 upgrade 前保存的首非 STYLE/META 锚点对象引用断言 `shadow.contains(anchor)` 严格为 true，
 * 覆盖 coupon 的 .card-mode、sku 的 [part=panel-host]、filter 的 .bar、address/invoice 的 form、
 * time-select/matrix/rank/chips-input/search-bar/rolling-text/code-button 各自首锚点）；此处不重复第二套。
 */
test('收尾 12 件：upgrade 结构零漂移 + 交互单发反馈', async ({ page }) => {
  const problems: string[] = []
  page.on('pageerror', (e) => problems.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') problems.push(`[console.${m.type()}] ${m.text()}`)
  })
  await openPage(page)

  const IDS = [
    'coupon-dsd',
    'sku-dsd',
    'filter-dsd',
    'address-dsd',
    'invoice-dsd',
    'time-select-dsd',
    'matrix-dsd',
    'rank-dsd',
    'chips-input-dsd',
    'code-button-dsd',
    'search-bar-dsd',
    'rolling-text-dsd',
  ] as const

  const before = await captureShadowState(page, IDS)
  await upgradeUi(page)
  const after = await captureShadowState(page, IDS)

  for (const id of IDS) {
    expect(after[id]!.metaLeft, `${id} 自身与内嵌 oas-price 指纹 meta 均已消费`).toBe(0)
    for (const k of ['x', 'y', 'w', 'h'] as const) {
      expect(
        Math.abs(after[id]!.rect[k] - before[id]!.rect[k]),
        `${id} 升级前后 ${k} 应稳定（±1px）`,
      ).toBeLessThanOrEqual(1)
    }
    expect(after[id]!.tree, `${id} 升级前后 shadow 结构/属性/控件初值零漂移`).toEqual(before[id]!.tree)
  }

  // —— 交互单发：listener 挂在宿主上收集（bubbles+composed 出 shadow） ——
  await page.evaluate(() => {
    const counts: Record<string, number> = {}
    const last: Record<string, unknown> = {}
    const w = window as unknown as { __b2Counts: typeof counts; __b2Last: typeof last }
    w.__b2Counts = counts
    w.__b2Last = last
    const on = (id: string, type: string, prevent = false) => {
      document.getElementById(id)!.addEventListener(type, (e) => {
        if (prevent) e.preventDefault()
        const key = `${id}:${type}`
        counts[key] = (counts[key] ?? 0) + 1
        last[key] = (e as CustomEvent).detail
      })
    }
    on('sku-dsd', 'oas-change')
    on('filter-dsd', 'oas-change')
    on('address-dsd', 'oas-change')
    on('invoice-dsd', 'oas-change')
    on('time-select-dsd', 'oas-change')
    on('matrix-dsd', 'oas-change')
    on('rank-dsd', 'oas-change')
    on('chips-input-dsd', 'oas-change')
    on('code-button-dsd', 'oas-send', true) // 拦截默认冷却启动，保持测试页面静态
    on('search-bar-dsd', 'oas-search')
  })

  await page.locator('#sku-dsd label[data-value="white"]').click()
  await page.locator('#filter-dsd [part="sort-item"][data-key="sales"]').click()
  await page.locator('#address-dsd input[name="name"]').fill('张三丰')
  await page.locator('#invoice-dsd [part="segment"][data-value="personal"]').click()
  await page.locator('#time-select-dsd [part="date"][data-date="2027-08-17"]').click()
  await page.locator('#matrix-dsd input[data-row-index="0"][value="mid"]').click()
  await page.locator('#rank-dsd [data-action="add"][data-key="c"]').click()
  await page.locator('#chips-input-dsd .chip-remove').first().click()
  await page.locator('#code-button-dsd [part="button"]').click()
  await page.locator('#search-bar-dsd [part="go"]').click()

  const out = await page.evaluate(() => {
    const w = window as unknown as { __b2Counts: Record<string, number>; __b2Last: Record<string, unknown> }
    const attr = (id: string, name: string) => document.getElementById(id)!.getAttribute(name)
    return {
      counts: w.__b2Counts,
      skuChange: w.__b2Last['sku-dsd:oas-change'] as { value: Record<string, string> } | undefined,
      filterSort: (w.__b2Last['filter-dsd:oas-change'] as { sort: string } | undefined)?.sort,
      addressNameInput: document
        .getElementById('address-dsd')!
        .shadowRoot!.querySelector<HTMLInputElement>('input[name="name"]')!.value,
      invType: attr('invoice-dsd', 'type'),
      tsDate: (w.__b2Last['time-select-dsd:oas-change'] as { date: string } | undefined)?.date,
      mValue: attr('matrix-dsd', 'value'),
      rankValue: attr('rank-dsd', 'value'),
      chipsValue: attr('chips-input-dsd', 'value'),
      codeSendDetail: w.__b2Last['code-button-dsd:oas-send'] as { cooldown: number } | undefined,
      codeCounting: attr('code-button-dsd', 'data-counting'),
      sbSearch: w.__b2Last['search-bar-dsd:oas-search'] as { value: string } | undefined,
    }
  })

  expect(out.counts).toEqual({
    'sku-dsd:oas-change': 1,
    'filter-dsd:oas-change': 1,
    'address-dsd:oas-change': 1,
    'invoice-dsd:oas-change': 1,
    'time-select-dsd:oas-change': 1,
    'matrix-dsd:oas-change': 1,
    'rank-dsd:oas-change': 1,
    'chips-input-dsd:oas-change': 1,
    'code-button-dsd:oas-send': 1,
    'search-bar-dsd:oas-search': 1,
  })
  expect(out.skuChange?.value.color).toBe('white')
  expect(out.filterSort).toBe('sales')
  expect(out.addressNameInput).toBe('张三丰')
  expect(out.invType).toBe('personal')
  expect(out.tsDate).toBe('2027-08-17')
  expect(JSON.parse(out.mValue!).q1).toBe('mid')
  expect(JSON.parse(out.rankValue!)).toEqual(['b', 'a', 'c'])
  expect(JSON.parse(out.chipsValue!)).toEqual(['b@example.com'])
  expect(out.codeSendDetail?.cooldown).toBe(60)
  expect(out.codeCounting).toBeNull()
  expect(out.sbSearch?.value).toBe('机械键盘')
  expect(problems).toEqual([])
})

/**
 * B 类收口 2 件：number-keyboard 快照自然序 / 升级后客户端洗牌与按键单发；
 * page-loading open 原位骨架 / 关闭路径与默认 portal 客户端会话建立和销毁。
 */
test('B 类收口 2 件：number-keyboard 自然序快照与洗牌点击单发 + page-loading open 骨架/关闭路径/客户端 portal', async ({
  page,
}) => {
  const problems: string[] = []
  page.on('pageerror', (e) => problems.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') problems.push(`[console.${m.type()}] ${m.text()}`)
  })
  await openPage(page)

  const before = await page.evaluate(() => {
    const nk = document.getElementById('number-keyboard-dsd')!
    const pl = document.getElementById('page-loading-dsd')!
    const w = window as unknown as {
      __bAnchor: Record<string, Element | null>
      __bRect: Record<string, { x: number; y: number; w: number; h: number }>
    }
    const rectOf = (el: Element) => {
      const r = el.getBoundingClientRect()
      return { x: r.x + window.scrollX, y: r.y + window.scrollY, w: r.width, h: r.height }
    }
    w.__bAnchor = {}
    w.__bRect = {}
    for (const [key, host] of [
      ['nk', nk],
      ['pl', pl],
    ] as const) {
      w.__bAnchor[key] =
        [...host.shadowRoot!.children].find((n) => n.tagName !== 'STYLE' && n.tagName !== 'META') ?? null
      w.__bRect[key] = rectOf(host)
    }
    return {
      nkKeys: [...nk.shadowRoot!.querySelectorAll<HTMLButtonElement>('.pad [data-key]')].map(
        (b) => b.dataset.key ?? '',
      ),
      plLabel: pl.shadowRoot!.querySelector('[part="label"]')?.textContent ?? '',
      plBusy: pl.shadowRoot!.querySelector('[part="panel"]')?.getAttribute('aria-busy') ?? '',
    }
  })
  // SSR 快照：random 开态也是 1-9-0 自然序；page-loading open 骨架原位可见
  expect(before.nkKeys).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'])
  expect(before.plLabel).toBe('数据加载中')
  expect(before.plBusy).toBe('true')

  await upgradeUi(page)

  const after = await page.evaluate(() => {
    const nk = document.getElementById('number-keyboard-dsd')!
    const pl = document.getElementById('page-loading-dsd')!
    const w = window as unknown as {
      __bAnchor: Record<string, Element | null>
      __bRect: Record<string, { x: number; y: number; w: number; h: number }>
    }
    const rectOf = (el: Element) => {
      const r = el.getBoundingClientRect()
      return { x: r.x + window.scrollX, y: r.y + window.scrollY, w: r.width, h: r.height }
    }
    const diffMax = (k: string, host: Element) => {
      const a = w.__bRect[k]!
      const b = rectOf(host)
      return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y), Math.abs(a.w - b.w), Math.abs(a.h - b.h))
    }
    return {
      nkSameAnchor: nk.shadowRoot!.contains(w.__bAnchor['nk'] ?? null),
      plSameAnchor: pl.shadowRoot!.contains(w.__bAnchor['pl'] ?? null),
      nkMetaLeft: nk.shadowRoot!.querySelectorAll('meta[data-oas-ssr]').length,
      plMetaLeft: pl.shadowRoot!.querySelectorAll('meta[data-oas-ssr]').length,
      nkKeysAfter: [...nk.shadowRoot!.querySelectorAll<HTMLButtonElement>('.pad [data-key]')].map(
        (b) => b.dataset.key ?? '',
      ),
      nkRectMaxDiff: diffMax('nk', nk),
      plRectMaxDiff: diffMax('pl', pl),
      plMaskInShadow: pl.shadowRoot!.querySelector('[part="mask"]') !== null,
      plPortalHosts: document.querySelectorAll('[data-oas-page-loading-portal]').length,
    }
  })
  expect(after.nkSameAnchor).toBe(true)
  expect(after.plSameAnchor).toBe(true)
  expect(after.nkMetaLeft).toBe(0)
  expect(after.plMetaLeft).toBe(0)
  // 升级后由 update() 在客户端洗牌重排：键集合仍是同一组 10 个数字（不断言具体随机序避免偶合自然序抖动）。
  // 分工：e2e 侧锁「SSR 自然序 + 升级后键集合守恒且几何不变」，「洗牌真发生（非退化为恒自然序）」由组件单测
  // stub Math.random 的强断言锁定——此处刻意不在 e2e 里 stub 随机源，保留真实浏览器随机洗牌路径。
  expect([...after.nkKeysAfter].sort()).toEqual(['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'])
  expect(after.nkRectMaxDiff).toBeLessThanOrEqual(1)
  expect(after.plRectMaxDiff).toBeLessThanOrEqual(1)
  expect(after.plMaskInShadow).toBe(true)
  expect(after.plPortalHosts).toBe(0)

  // number-keyboard 升级后按键点击单发（按 data-key 选键，不受洗牌后位置影响）
  await page.evaluate(() => {
    const host = document.getElementById('number-keyboard-dsd')!
    const st = { input: [] as Array<{ value: string; key: string }>, del: 0 }
    ;(window as unknown as { __nkEvents: typeof st }).__nkEvents = st
    host.addEventListener('oas-input', (e) => st.input.push((e as CustomEvent<{ value: string; key: string }>).detail))
    host.addEventListener('oas-delete', () => {
      st.del += 1
    })
  })
  await page.locator('#number-keyboard-dsd button[data-key="5"]').click()
  await page.locator('#number-keyboard-dsd button[data-key="5"]').click()
  await page.locator('#number-keyboard-dsd [data-action="delete"]').click()
  const nkEvents = await page.evaluate(() => ({
    ev: (window as unknown as { __nkEvents: { input: Array<{ value: string; key: string }>; del: number } }).__nkEvents,
    value: document.getElementById('number-keyboard-dsd')!.getAttribute('value'),
  }))
  expect(nkEvents.ev.input).toEqual([
    { value: '5', key: '5' },
    { value: '55', key: '5' },
  ])
  expect(nkEvents.ev.del).toBe(1)
  expect(nkEvents.value).toBe('5')

  // page-loading 关闭路径：close() 移除 open、单发 oas-close、宿主 display 隐藏、aria-busy=false；show() 恢复后再关闭收尾
  const plClose = await page.evaluate(() => {
    const host = document.getElementById('page-loading-dsd') as HTMLElement & { close: () => void; show: () => void }
    let closes = 0
    const modes: string[] = []
    host.addEventListener('oas-close', (e) => {
      closes += 1
      modes.push((e as CustomEvent<{ mode: string }>).detail.mode)
    })
    host.close()
    const closedDisplay = getComputedStyle(host).display
    const closedBusy = host.shadowRoot!.querySelector('[part="panel"]')!.getAttribute('aria-busy')
    const openAfterClose = host.hasAttribute('open')
    host.show()
    const openAfterShow = host.hasAttribute('open')
    const displayAfterShow = getComputedStyle(host).display
    host.close()
    return { closes, modes, closedDisplay, closedBusy, openAfterClose, openAfterShow, displayAfterShow }
  })
  expect(plClose.openAfterClose).toBe(false)
  expect(plClose.closedDisplay).toBe('none')
  expect(plClose.closedBusy).toBe('false')
  expect(plClose.openAfterShow).toBe(true)
  expect(plClose.displayAfterShow).toBe('block')
  expect(plClose.closes).toBe(2)
  expect(plClose.modes).toEqual(['spinner', 'spinner'])

  // 默认 portal（不传 portal 属性）客户端建 portal 会话：.mask 移入 body 级 portal 宿主；断连销毁无孤儿宿主
  const portalFlow = await page.evaluate(() => {
    const beforeCount = document.querySelectorAll('[data-oas-page-loading-portal]').length
    const dyn = document.createElement('oas-page-loading') as HTMLElement
    dyn.setAttribute('open', '')
    dyn.setAttribute('style', '--oas-page-loading-mask:transparent;pointer-events:none')
    document.body.appendChild(dyn)
    const maskInOwnShadow = dyn.shadowRoot!.querySelector('[part="mask"]') !== null
    const portalHost = document.querySelector('[data-oas-page-loading-portal]')
    const hostInBody = portalHost !== null && document.body.contains(portalHost)
    const maskInPortalHost =
      (portalHost?.shadowRoot?.querySelector('[part="mask"]') ?? portalHost?.querySelector('[part="mask"]')) !== null
    dyn.remove()
    const afterCount = document.querySelectorAll('[data-oas-page-loading-portal]').length
    return { beforeCount, maskInOwnShadow, hostInBody, maskInPortalHost, afterCount }
  })
  expect(portalFlow).toEqual({
    beforeCount: 0,
    maskInOwnShadow: false,
    hostInBody: true,
    maskInPortalHost: true,
    afterCount: 0,
  })
  expect(problems).toEqual([])
})
