#!/usr/bin/env node
/**
 * NVDA 屏幕阅读器实测通道（本地 opt-in，不进 CI——CI runner 没有读屏器）。
 *
 * 用法：
 *   1. 构建文档站并起静态服务：pnpm build && node scripts/e2e/serve-dist.mjs packages/docs/docs/.vitepress/dist 4204
 *   2. pnpm a11y:nvda（默认 http://localhost:4204，可用 --base 覆盖）
 *   3. --browser <chromium|firefox>（默认 chromium）：NVDA+Firefox 组合走查（T42 读屏矩阵组合之一）。
 *      Firefox 下 NVDA 走 IA2 桥接；断言容错遇到两浏览器措辞差异时在对应正则旁注明「Chromium 词 → Firefox 词」。
 *      Firefox 启动不带 --force-renderer-accessibility（chromium 专有 flag；Firefox 检测到 NVDA 自动启用 IA2）。
 *
 * 机制：Guidepup 驱动本机真实 NVDA（带 UI Access 的 guidepup 发行版），Playwright 有头
 * 浏览器制造焦点/交互，Win32 SetForegroundWindow 把浏览器拉到 OS 前台（Playwright 的
 * bringToFront 在 Windows 上不保证前台），再读取 NVDA 的真实朗读日志断言关键语义。
 *
 * 前置（一次性）：
 *   - npx @guidepup/setup install（下载 guidepup 的 NVDA 资产）
 *   - 首次运行 Windows 防火墙会弹窗请求 NVDA 联网（guidepup 走本地 socket 通信）——
 *     必须点「允许访问」，否则 NVDA 只能读到系统对话框、读不到浏览器
 *
 * 断言口径：**命令式驱动**——用 NVDA 的 report 命令（reportCurrentFocus / moveToNextTable 等）
 * 主动取当前焦点/表格语义，settle 等待播报完成后读 `lastSpokenPhrase()`。
 * 为什么不是读日志增量：NVDA 只响应命令，页面加载不会自己读，`spokenPhraseLog` 在这种驱动方式下
 * 根本不增长（早期版本用日志切片断言，实测永远为空，属假绿）。命令会覆盖 lastSpokenPhrase，
 * 所以每段必须「一条命令 + 一次读取」，不能连发命令再读。
 * 播报语言随系统（中英混合），断言同时接受中英；关键语义必须出现：名称、角色、状态、错误文案、表格维度。
 *
 * 覆盖场景（与 issue #2 a11y 承诺对账）：
 *   ① button   名称（Chromium 可访问性树真值）+ 角色 + 聚焦状态（NVDA 播报）
 *   ② modal    visible 驱动打开 → 焦点陷阱生效（activeElement 进入对话框、焦点落在内部按钮）
 *   ③ form     空提交后聚焦无效字段 → 内层 aria-invalid（status 通道转发）触发「无效/错误的输入」播报
 *   ④ table    moveToNextTable：表格角色 + 行列维度 + 当前格列名
 *   ⑤ checkbox 勾选状态切换播报（方向由 DOM checked 真值佐证）
 *   ⑥ select   combobox 展开 → aria-activedescendant 落到选项（播报含选项文本 + option 角色类词）
 *   ⑦ tabs     激活第二个标签：aria-selected 前后差分 + 选中态播报
 *   ⑧ dialog-close 关闭对话框后焦点返回打开前元素（dialog 焦点返回契约）+ 播报变化
 *   ⑨ message  live region 动态播报：role=status 插入即自动朗读（toast 的命根子）
 *   ⑩ tree     展开：行聚焦读节点文本；展开钮 aria-expanded 差分 + expanded 状态播报
 *   ⑪ menu     键盘导航：aria-activedescendant 差分 + 菜单项文本/角色播报
 *   ⑫ loading  card aria-busy 同步宿主 + busy 加载态播报
 *   ⑬ form     空提交多错误：多条 .error-text[role=alert] + 错误文本断言性播报
 *   ⑭ nested-dialog 焦点在最上层对话框；Esc 关最上层后焦点回下层（不掉 body）
 *   ⑮ notification 通知区域契约：role=region + aria-label + 文本（非 live region，日志参考）
 *   ⑯ drawer   打开焦点入抽屉（✕）+ Tab/Shift+Tab 焦点循环不出抽屉
 *   ⑰ upload   模拟上传进度：role=progressbar + aria-valuenow 递增 + 进度/百分比播报
 *   ⑱ table    双击进单元格编辑：编辑器聚焦与名称播报；Esc 退出焦点回单元格
 *   ⑲ pagination 翻页：aria-current 页码差分 + 新页码播报
 *   ⑳ popover  initial-focus 焦点入面板内容；Esc 关闭后焦点回触发元素
 *   ㉑ date-picker 打开面板焦点落日格（grid/gridcell）+ ArrowRight 键盘移动日期（长日期播报）
 *   ㉒ time-picker 面板列 listbox/option + 键盘选值（ArrowDown 调整 + Enter 提交回输入框播报）
 *   ㉓ color-picker 触发器可访问名 + 面板 dialog 语义 + sv/hue 滑块可达性（role/aria-label）
 *   ㉔ cascader 逐级菜单 listbox + 叶子选中回填触发器（combobox 值播报）
 *   ㉕ tree-select 下拉树 tree/treeitem + 展开两级 + 叶子选中回填（trigger 可访问名播报）
 *   ㉖ slider 原生 range 把手键盘（真实按键 ArrowRight → aria-valuenow 差分 + 新值播报）
 *   ㉗ rate role=slider 星级 + 方向键设值（aria-valuenow 差分 + 新值播报）
 *   ㉘ transfer 双侧 listbox 语义 + 选中穿梭（两侧数量差分 + 目标项播报）
 *   ㉙ virtual-list keyboard 模式 listbox 语义 + ArrowDown roving（活动行播报差分）
 *   ㉚ drag 宿主焦点停靠 + 方向键微移（position 差分 + aria-live 位置播报 DOM 契约）
 *   ㉛~㊳ zh 页抽验通道（8 个）：button/modal/select/checkbox/drawer/pagination/message/form——
 *          中文页面 + 中文 i18n aria-label + 中文 demo 文案完整播报链（en 通道读不到的支路）
 *   ㊴ select 虚拟（无文本输入）：展开即把焦点移入首条活动行，活动项变更继续 roving——跨 shadow
 *          focus 绕开 NVDA 不解析跨 shadow IDREF 的缺口，播报含选项文本
 *   ㊴b select 虚拟 + searchable：焦点必须留在搜索框，活动项写 shadow 内 live region 播报
 *        （展开即播报当前高亮项——虚拟通道下 activedescendant 跨 shadow 不被 AT 解析，
 *        展开不播报则用户只知道「有列表」，不知道落在哪一项）
 *   ㊵ combobox 虚拟：展开即播报当前高亮项，活动项写 shadow 内 live region
 *        （DOM 契约硬断言 + 播报日志作参考）
 *   ㊶ citation 出处预览：触发器可聚焦/展开语义（aria-haspopup/aria-expanded）+ 点击开卡 +
 *        卡内来源链接可聚焦且 safeUrl 白名单保留 href，播报命中出处标题与链接角色词；附 zh 页双语抽查
 *   ㊷ image-preview 预览浮层：portal 宿主 + 预览图可达 + 关闭钮 i18n 可访问名播报；
 *        preview-image-action="close" demo 点大图关闭并归还焦点
 *   ㊸ drag-inertia 惯性滑行：合成 PointerEvent 确定性速度 → data-coasting 出现后移除 +
 *        终值 x>105、y=0 + live 区终值坐标 + 滑行前后宿主可访问名播报
 *
 * 播报读取有两种口径：命令式（reportCurrentFocus 等，绝大多数场景）与零命令直读
 * （lastSpokenPhrase——仅 live region 场景用：role=status/alert 插入即自动播报，
 * 发命令反而会覆盖 lastSpokenPhrase；⑨⑬ 属此类。⑮ notification 为 role=region 非
 * live region，本就不自动播报，同走零命令日志口径仅作参考）。
 */
import { createRequire } from 'node:module'
import { execSync } from 'node:child_process'

const require = createRequire(import.meta.url)
const { chromium, firefox } = require('@playwright/test')
const { nvda, NVDAKeyCodeCommands } = require('@guidepup/guidepup')

const args = process.argv.slice(2)
const baseIdx = args.indexOf('--base')
const BASE = baseIdx >= 0 ? args[baseIdx + 1] : 'http://localhost:4204'
// --browser <chromium|firefox>（默认 chromium，零破坏）：T42 读屏矩阵要 NVDA+Firefox
// 组合实测。NVDA 对 Firefox 走 IA2（NVDA 的老本行），Guidepup 驱动 NVDA 本身、与浏览器
// 无关——换浏览器只影响 Playwright 侧。
const browserIdx = args.indexOf('--browser')
const BROWSER = browserIdx >= 0 ? args[browserIdx + 1] : 'chromium'
if (BROWSER !== 'chromium' && BROWSER !== 'firefox') {
  console.error(`[a11y:nvda] --browser 仅支持 chromium | firefox，收到「${BROWSER}」`)
  process.exit(1)
}

/** --only <scenario>：场景以 open() 边界登记（--list 可列）；无 --only 时全量跑，行为与不传参一致。 */
const SCENARIO_NAMES = [
  'button',
  'modal',
  'form',
  'table',
  'checkbox',
  'select',
  'tabs',
  'modal-2',
  'message',
  'tree',
  'menu',
  'card',
  'form-2',
  'modal-3',
  'notification',
  'drawer',
  'upload',
  'table-2',
  'pagination',
  'popover',
  'date-picker',
  'time-picker',
  'color-picker',
  'cascader',
  'tree-select',
  'slider',
  'rate',
  'transfer',
  'virtual-list',
  'drag',
  'button-2',
  'modal-4',
  'select-2',
  'checkbox-2',
  'drawer-2',
  'pagination-2',
  'message-2',
  'form-3',
  'select-3',
  'combobox',
  'citation',
  'image-preview',
  'drag-inertia',
]
const onlyIdx = args.indexOf('--only')
const ONLY = onlyIdx >= 0 ? (args[onlyIdx + 1] ?? '') : ''
if (args.includes('--list')) {
  console.log(SCENARIO_NAMES.join('\n'))
  process.exit(0)
}
if (ONLY && !SCENARIO_NAMES.includes(ONLY)) {
  console.error(`[a11y:nvda] 未知场景「${ONLY}」；可用场景：${SCENARIO_NAMES.join(' / ')}`)
  process.exit(1)
}
const SCENARIO = (name) => !ONLY || ONLY === name
if (ONLY) console.log(`[a11y:nvda] 单场景模式：${ONLY}`)

/**
 * 用 Win32 API 把目标标题的浏览器窗口拉到 OS 前台，并**回读前台窗口标题**做校验。
 * 为什么需要：Playwright 的 bringToFront 在 Windows 上不保证 OS 前台；而 SetForegroundWindow
 * 会被系统前台锁拒绝（实测某次运行前台停在 Windows 搜索框，NVDA 读的全是系统搜索框——
 * 5 个场景集体假失败）。所以这里「激活 → 回读 → 由调用方重试」，拿不到前台就明确报环境问题，
 * 不与 a11y 断言失败混为一谈。
 * @returns 激活后真实的前台窗口标题（激活失败时可能仍是别的窗口）
 */
function activateWindow(match) {
  const ps = [
    '[Console]::OutputEncoding=[Text.Encoding]::UTF8',
    '$target = $env:OAS_ACTIVATE_TITLE',
    'Add-Type @"',
    'using System;using System.Runtime.InteropServices;using System.Text;',
    'public class Win {',
    '  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);',
    '  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int n);',
    '  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr hWnd);',
    '  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc cb, IntPtr l);',
    '  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);',
    '  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);',
    '  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();',
    '  [DllImport("user32.dll")] public static extern int GetWindowThreadProcessId(IntPtr h, out int pid);',
    '  public delegate bool EnumWindowsProc(IntPtr h, IntPtr l);',
    '}',
    '"@',
    '$script:found = [IntPtr]::Zero',
    '[Win]::EnumWindows({ param($h, $l)',
    '  if (-not [Win]::IsWindowVisible($h)) { return $true }',
    '  $sb = New-Object System.Text.StringBuilder 512',
    '[void][Win]::GetWindowText($h, $sb, 512)',
    // 用字面量 Contains（标题经环境变量传入，不拼进脚本）——页面标题含 `|` 时
    // 用 -match 会变成正则「或」，把「精确匹配」悄悄降级成模糊匹配
    '  if ($sb.ToString().Contains($target)) { $script:found = $h; return $false }',
    '  return $true',
    '}, [IntPtr]::Zero) | Out-Null',
    'if ($script:found -eq [IntPtr]::Zero) { Write-Output "NOTFOUND"; exit 0 }',
    '[void][Win]::ShowWindow($script:found, 9)',
    '[void][Win]::BringWindowToTop($script:found)',
    '[void][Win]::SetForegroundWindow($script:found)',
    // 前台锁兜底：按 PID 走 WScript.Shell.AppActivate（经典绕法）
    '$fg = [Win]::GetForegroundWindow()',
    'if ($fg -ne $script:found) {',
    '  $pid2 = 0',
    '  [void][Win]::GetWindowThreadProcessId($script:found, [ref]$pid2)',
    '  try { (New-Object -ComObject WScript.Shell).AppActivate($pid2) | Out-Null } catch {}',
    '}',
    'Start-Sleep -Milliseconds 150',
    '$fg2 = [Win]::GetForegroundWindow()',
    '$sb2 = New-Object System.Text.StringBuilder 512',
    '[void][Win]::GetWindowText($fg2, $sb2, 512)',
    'Write-Output $sb2.ToString()',
  ].join('\n')
  try {
    return execSync(`powershell -NoProfile -EncodedCommand ${Buffer.from(ps, 'utf16le').toString('base64')}`, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      env: { ...process.env, OAS_ACTIVATE_TITLE: match },
    }).trim()
  } catch {
    return ''
  }
}

/**
 * 只读查询当前前台窗口标题（诊断用，不做任何激活动作）。
 * 错误路径必须用它——用 activateWindow 取诊断信息会顺手改前台，出现「说没到前台但其实已到」的自相矛盾。
 */
function foregroundTitle() {
  const ps = [
    '[Console]::OutputEncoding=[Text.Encoding]::UTF8',
    'Add-Type @"',
    'using System;using System.Runtime.InteropServices;using System.Text;',
    'public class Fgq {',
    '  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();',
    '  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);',
    '}',
    '"@',
    '$sb = New-Object System.Text.StringBuilder 512',
    '[void][Fgq]::GetWindowText([Fgq]::GetForegroundWindow(), $sb, 512)',
    'Write-Output $sb.ToString()',
  ].join('\n')
  try {
    return execSync(`powershell -NoProfile -EncodedCommand ${Buffer.from(ps, 'utf16le').toString('base64')}`, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
  } catch {
    return ''
  }
}

/** 激活并校验前台（最多 3 次）；返回 null 表示环境未就绪 */
async function ensureForeground(expected) {
  let last = ''
  for (let i = 0; i < 3; i++) {
    last = activateWindow(expected)
    if (last.includes(expected)) return last
    await new Promise((r) => setTimeout(r, 400))
  }
  return null
}

const results = []
function record(name, ok, detail) {
  results.push({ name, ok })
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` —— ${detail}` : ''}`)
}

async function main() {
  try {
    const probe = await fetch(BASE, { signal: AbortSignal.timeout(5000) })
    if (!probe.ok) throw new Error(`HTTP ${probe.status}`)
  } catch (error) {
    console.error(`[a11y:nvda] 预览服务不可达（${BASE}）：${String(error)}`)
    console.error(
      '先构建并起静态服务：pnpm build && node scripts/e2e/serve-dist.mjs packages/docs/docs/.vitepress/dist 4204',
    )
    process.exit(1)
  }

  console.log(`[a11y:nvda] 浏览器=${BROWSER}，页面源 ${BASE}`)

  await nvda.start()
  // chromium：--force-renderer-accessibility 强制开可访问性树（Chromium 默认按需开启，
  // 对读屏器场景有开启延迟）；firefox：检测到 NVDA 时自动启用 IA2，无需也不接受该 flag
  const browser =
    BROWSER === 'firefox'
      ? await firefox.launch({ headless: false })
      : await chromium.launch({ headless: false, args: ['--force-renderer-accessibility'] })
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage()

  // portal 感知辅助（页面侧，随每次导航注入）：浮层默认 portal 化后，面板搬进 body 级宿主
  // （`[data-oas-<comp>-portal]`，宿主 `__overlayPortalOwner === 组件元素`）的 shadowRoot 内；
  // 组件自身 shadowRoot 只剩触发器等原位结构。面板/焦点查询统一走这里，场景内不再各自拼。
  await page.addInitScript(() => {
    /** 按组件元素找它的 portal 宿主（多实例同开按 __overlayPortalOwner 精确匹配，类名会撞） */
    const portalHostOf = (el, comp) => {
      if (!(el instanceof HTMLElement)) return null
      const hosts = document.querySelectorAll(`[data-oas-${comp}-portal]`)
      return [...hosts].find((h) => h.__overlayPortalOwner === el) ?? null
    }
    /**
     * 面板查询：先组件自身 shadowRoot（`portal="off"` 原位 / 关闭态面板归还原位），
     * 未命中且存在 portal 宿主时再查宿主 shadowRoot（兼容「trigger 留组件内、面板搬 portal」
     * 的混合结构）。
     */
    const queryPanel = (el, comp, selector) => {
      const local = el?.shadowRoot?.querySelector(selector)
      if (local != null) return local
      return portalHostOf(el, comp)?.shadowRoot?.querySelector(selector) ?? null
    }
    /** 同 queryPanel 的多命中版（宿主 shadow 命中保持文档序，追加在组件 shadow 命中之后） */
    const queryAllPanel = (el, comp, selector) => {
      const out = [...(el?.shadowRoot?.querySelectorAll(selector) ?? [])]
      out.push(...(portalHostOf(el, comp)?.shadowRoot?.querySelectorAll(selector) ?? []))
      return out
    }
    /**
     * 沿 shadowRoot.activeElement 下钻到最终聚焦元素：面板在 portal 宿主 shadow 内时，
     * document.activeElement 停在宿主 div（NVDA 实读的「焦点」是宿主 shadow 内的真实控件），
     * 必须下钻才是用户语义上的焦点。
     */
    const deepActiveElement = () => {
      let deep = document.activeElement
      while (deep && deep.shadowRoot && deep.shadowRoot.activeElement) deep = deep.shadowRoot.activeElement
      return deep
    }
    /** 影子感知包含判定：Node.contains 不跨 shadow 边界，沿 parentNode + ShadowRoot.host 上溯 */
    const containsDeep = (root, node) => {
      let n = node
      while (n) {
        if (n === root) return true
        if (n instanceof ShadowRoot) {
          n = n.host
          continue
        }
        n = n.parentNode
      }
      return false
    }
    /** 焦点圈闭判定：最终聚焦元素是否落在组件子树或其 portal 宿主子树内（含嵌套 shadow） */
    const isFocusWithin = (el, comp) => {
      const deep = deepActiveElement()
      if (!deep) return false
      if (containsDeep(el, deep)) return true
      const host = portalHostOf(el, comp)
      return host != null && containsDeep(host, deep)
    }
    window.__oasPortal = { portalHostOf, queryPanel, queryAllPanel, deepActiveElement, containsDeep, isFocusWithin }
  })

  const command = async (name, settleMs = 600) => {
    await nvda.perform(NVDAKeyCodeCommands[name])
    await new Promise((r) => setTimeout(r, settleMs))
    return (await nvda.lastSpokenPhrase()) ?? ''
  }

  /**
   * live region 场景的读取口径：role=status/alert 的自动播报不走命令，`lastSpokenPhrase`
   * 未必捕获（它偏命令驱动）。改为读 `spokenPhraseLog` 全量日志的切片——live region 的
   * 自动播报会进日志。返回 mark 之后新增的播报文本（拼接）。
   */
  const logMark = async () => (await nvda.spokenPhraseLog()).length
  const logSince = async (mark) => (await nvda.spokenPhraseLog()).slice(mark).join(' | ')

  /** 打开页面并把浏览器拉到 OS 前台（其他窗口随时可能抢焦点，场景切换后必重拉） */
  async function open(path) {
    await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(600)
    // 用页面标题（形如 "Button | OAS-UI"）精确匹配本次 Playwright 窗口，
    // 避免同机多开浏览器时激活到别人的窗口
    const title = await page.title()
    const fg = await ensureForeground(title.includes('OAS-UI') ? title : 'OAS-UI')
    if (!fg) {
      throw new Error(
        `浏览器未到 OS 前台（前台窗口停在「${foregroundTitle() || '未知'}」）——环境未就绪，本次读数不可信；` +
          '请关闭抢焦点的窗口（如 Windows 搜索/开始菜单）后重跑',
      )
    }
    await page.waitForTimeout(400)
  }

  try {
    // ① button：名称（Chromium 可访问性树真值）+ 角色 + 聚焦状态（NVDA 播报）
    if (SCENARIO('button')) {
      await open('/en/components/button.html')
      // oas-button 宿主无 tabindex、未开 delegatesFocus——宿主 focus() 是 no-op，必须聚焦 shadow 内原生按钮
      const focusPrimary = () =>
        page.evaluate(() => {
          const btn = [...document.querySelectorAll('oas-button')].find((b) => b.getAttribute('type') === 'primary')
          const inner = btn?.shadowRoot?.querySelector('button')
          ;(inner ?? btn)?.focus()
          return document.activeElement?.tagName ?? null
        })
      let domFocused = await focusPrimary()
      await page.waitForTimeout(700)
      if (domFocused !== 'OAS-BUTTON') {
        domFocused = await focusPrimary()
        await page.waitForTimeout(500)
      }
      // 名称不能只靠 NVDA 的一句话：reportCurrentFocus 有时只报角色+状态。
      // 名称以浏览器可访问性树为准（ariaSnapshot 输出形如 `- button "Primary"`）。
      const snapshot = await page.locator('oas-button[type="primary"]').first().ariaSnapshot()
      // 读取播报前重激活前台：其他窗口（搜索/编辑器）随时可能抢焦点，NVDA 只读前台窗口
      const btnTitle = await page.title()
      await ensureForeground(btnTitle.includes('OAS-UI') ? btnTitle : 'OAS-UI')
      const buttonFocus = await command('reportCurrentFocus')
      record(
        'button：名称/角色/聚焦播报',
        domFocused === 'OAS-BUTTON' &&
          /button\s+"Primary"/.test(snapshot) &&
          /按钮|button/i.test(buttonFocus) &&
          /focused|已聚焦/i.test(buttonFocus),
        `DOM 焦点=${domFocused}，可访问性树「${snapshot.replace(/\s+/g, ' ').trim()}」，NVDA「${buttonFocus}」`,
      )

      // ② modal：受控属性是 visible（不是 open）；打开后焦点入内（落在对话框内按钮上即证焦点陷阱生效）
    }
    if (SCENARIO('modal')) {
      await open('/en/components/modal.html')
      const modalState = await page.evaluate(async () => {
        const P = window.__oasPortal
        const modal = document.querySelector('oas-modal')
        modal?.setAttribute('visible', '')
        await new Promise((r) => setTimeout(r, 1200))
        return {
          active: document.activeElement?.tagName ?? null,
          // portal 化后焦点在 body 级宿主 shadow 内的对话框控件上，document.activeElement
          // 停在宿主 div——焦点圈闭按「深活动元素落在 modal 子树/portal 宿主内」判定
          focusInside: P.isFocusWithin(modal, 'modal'),
        }
      })
      await page.waitForTimeout(500)
      const modalFocus = await command('reportCurrentFocus', 700)
      record(
        'modal：打开后焦点入内（对话框内控件聚焦）',
        modalState.focusInside === true && /按钮|button/i.test(modalFocus) && !/文档|document/i.test(modalFocus),
        `activeElement=${modalState.active}（焦点圈闭=${modalState.focusInside}），焦点播报「${modalFocus}」`,
      )

      // ③ form：空提交后聚焦无效字段——内层控件 aria-invalid 经 status 通道落地，NVDA 播报「无效」
    }
    if (SCENARIO('form')) {
      await open('/en/components/form.html')
      const formErr = await page.evaluate(async () => {
        const form = document.getElementById('form-phone-email')
        form?.submit()
        await new Promise((r) => setTimeout(r, 1000))
        const input = form?.querySelector('oas-input')?.shadowRoot?.querySelector('input')
        input?.focus()
        return {
          errText: form?.querySelector('.error-text')?.textContent?.trim() ?? '',
          invalid: input?.getAttribute('aria-invalid') ?? null,
        }
      })
      const focusPhone = () =>
        page.evaluate(() => {
          const form = document.getElementById('form-phone-email')
          const input = form?.querySelector('oas-input')?.shadowRoot?.querySelector('input')
          input?.focus()
          return document.activeElement?.tagName ?? null
        })
      let formDomFocus = await focusPhone()
      await page.waitForTimeout(500)
      if (formDomFocus !== 'OAS-INPUT') {
        formDomFocus = await focusPhone()
        await page.waitForTimeout(400)
      }
      // 读取播报前重激活前台（其他窗口抢焦点时 NVDA 会读到别处的编辑框）
      const formTitle = await page.title()
      await ensureForeground(formTitle.includes('OAS-UI') ? formTitle : 'OAS-UI')
      const formFocus = await command('reportCurrentFocus', 800)
      record(
        'form：无效字段聚焦播报（aria-invalid 经 status 通道落到内层控件）',
        formDomFocus === 'OAS-INPUT' &&
          formErr.errText !== '' &&
          formErr.invalid === 'true' &&
          /错误的输入|无效|invalid/i.test(formFocus),
        `DOM 焦点=${formDomFocus}，错误「${formErr.errText}」（内层 aria-invalid=${formErr.invalid}），播报「${formFocus}」`,
      )

      // ④ table：moveToNextTable 朗读表格角色 + 行列维度 + 当前格列名
    }
    if (SCENARIO('table')) {
      await open('/en/components/table.html')
      await page.evaluate(() => {
        const t = document.querySelector('oas-table')
        const scroll = t?.shadowRoot?.querySelector('.table-scroll')
        if (scroll instanceof HTMLElement) scroll.focus()
      })
      await page.waitForTimeout(500)
      const tableFocus = await command('moveToNextTable', 800)
      record(
        'table：表格角色/维度/当前格播报',
        /表格|table/i.test(tableFocus) && /行|row/i.test(tableFocus) && /列|column/i.test(tableFocus),
        `实际「${tableFocus}」`,
      )

      // ⑤ checkbox：切换前后的状态差分（方向由 DOM checked 真值佐证，播报只证角色与状态被读）
    }
    if (SCENARIO('checkbox')) {
      await open('/en/components/checkbox.html')
      const before = await page.evaluate(async () => {
        const box = document.querySelector('oas-checkbox')
        const input = box?.shadowRoot?.querySelector('input')
        input?.focus()
        await new Promise((r) => setTimeout(r, 300))
        return { checked: input?.checked ?? null }
      })
      const beforeFocus = await command('reportCurrentFocus', 700)
      await page.evaluate(() => {
        const box = document.querySelector('oas-checkbox')
        box?.shadowRoot?.querySelector('input')?.click()
      })
      await page.waitForTimeout(500)
      const after = await page.evaluate(() => {
        const box = document.querySelector('oas-checkbox')
        return { checked: box?.shadowRoot?.querySelector('input')?.checked ?? null }
      })
      const afterFocus = await command('reportCurrentFocus', 700)
      record(
        'checkbox：勾选状态朗读',
        before.checked !== null &&
          after.checked === !before.checked &&
          afterFocus !== beforeFocus &&
          /复选框|checkbox/i.test(afterFocus),
        `DOM ${before.checked}→${after.checked}；播报「${beforeFocus}」→「${afterFocus}」`,
      )

      // ⑥ select：点击 trigger 展开弹层——DOM 先证 aria-expanded/listbox 打开 + activedescendant 落选项，
      // 播报再证选项文本与 option 角色类词被读（非 searchable 时焦点留在 trigger）
    }
    if (SCENARIO('select')) {
      await open('/en/components/select.html')
      const selectBefore = await page.evaluate(async () => {
        const sel = document.querySelector('oas-select')
        const trigger = sel?.shadowRoot?.querySelector('.trigger')
        if (trigger instanceof HTMLElement) trigger.focus()
        await new Promise((r) => setTimeout(r, 300))
        return { expanded: trigger?.getAttribute('aria-expanded') ?? null }
      })
      const selectBeforeFocus = await command('reportCurrentFocus', 700)
      const selMark = await logMark()
      const selectOpen = await page.evaluate(async () => {
        const P = window.__oasPortal
        const sel = document.querySelector('oas-select')
        const trigger = sel?.shadowRoot?.querySelector('.trigger')
        if (trigger instanceof HTMLElement) trigger.click()
        await new Promise((r) => setTimeout(r, 600))
        // portal 态组件有意不写 aria-activedescendant（IDREF 跨 shadow 不被 AT 解析，悬空引用）——
        // 活动项以宿主 shadow 内 .option.active 行为真值；选项文本播报契约落在组件 shadow 内
        // live region（同 ㊴b searchable 口径：DOM 硬断言，NVDA 日志作参考）
        const activeRow = P.queryPanel(sel, 'select', '.option.active')
        const live = sel?.shadowRoot?.querySelector('.a11y-live') ?? null
        return {
          expanded: trigger?.getAttribute('aria-expanded') ?? null,
          dropdownOpen: P.queryPanel(sel, 'select', '.dropdown')?.classList.contains('open') ?? null,
          activeRole: activeRow?.getAttribute('role') ?? null,
          activeText: activeRow?.querySelector('.option-label')?.textContent?.trim() ?? '',
          liveRole: live?.getAttribute('role') ?? null,
          liveText: live?.textContent?.trim() ?? '',
        }
      })
      await page.waitForTimeout(400)
      const selectAfterFocus = await command('reportCurrentFocus', 800)
      const selLiveLog = await logSince(selMark)
      record(
        'select：展开后聚焦项播报（选项文本 + option 角色类词）',
        selectBefore.expanded === 'false' &&
          selectOpen.expanded === 'true' &&
          selectOpen.dropdownOpen === true &&
          selectOpen.activeRole === 'option' &&
          selectOpen.activeText !== '' &&
          // portal 态活动项播报契约：live region（role=status）文案含活动项文本
          selectOpen.liveRole === 'status' &&
          selectOpen.liveText.includes(selectOpen.activeText) &&
          selectAfterFocus !== selectBeforeFocus &&
          /已展开|expanded/i.test(selectAfterFocus),
        `aria-expanded ${selectBefore.expanded}→${selectOpen.expanded}，dropdown.open=${selectOpen.dropdownOpen}，` +
          `active=${selectOpen.activeRole}「${selectOpen.activeText}」，live region「${selectOpen.liveText}」；` +
          `播报「${selectBeforeFocus}」→「${selectAfterFocus}」，NVDA 日志「${selLiveLog || '（本环境不播报 live region）'}」`,
      )

      // ⑦ tabs：聚焦第二个标签并点击激活——DOM 先证 aria-selected 前后差分（含 active 属性落位），
      // 播报再证选中态词（排除「未选中/not selected」误配）；activate() 重建标签栏后焦点落新标签
    }
    if (SCENARIO('tabs')) {
      await open('/en/components/tabs.html')
      const tabsBefore = await page.evaluate(async () => {
        const tabs = document.querySelector('oas-tabs')
        const tabEls = [...(tabs?.shadowRoot?.querySelectorAll('[role="tab"][data-value]') ?? [])]
        const second = tabEls[1]
        if (second instanceof HTMLElement) second.focus()
        await new Promise((r) => setTimeout(r, 300))
        return {
          count: tabEls.length,
          secondValue: second?.getAttribute('data-value') ?? null,
          selected: tabEls.map((t) => t.getAttribute('aria-selected')),
        }
      })
      const tabsBeforeFocus = await command('reportCurrentFocus', 700)
      const tabsAfter = await page.evaluate(async () => {
        const tabs = document.querySelector('oas-tabs')
        const tabEls = [...(tabs?.shadowRoot?.querySelectorAll('[role="tab"][data-value]') ?? [])]
        const second = tabEls[1]
        if (second instanceof HTMLElement) second.click()
        await new Promise((r) => setTimeout(r, 600))
        // update() 会重建标签按钮，aria-selected 必须重新查询（旧引用已脱离 DOM）
        const rebuilt = [...(tabs?.shadowRoot?.querySelectorAll('[role="tab"][data-value]') ?? [])]
        return {
          active: tabs?.getAttribute('active') ?? null,
          selected: rebuilt.map((t) => t.getAttribute('aria-selected')),
        }
      })
      await page.waitForTimeout(400)
      const tabsAfterFocus = await command('reportCurrentFocus', 800)
      record(
        'tabs：激活第二个标签（aria-selected 差分 + 选中态播报）',
        tabsBefore.count >= 2 &&
          tabsBefore.selected[0] === 'true' &&
          tabsBefore.selected[1] === 'false' &&
          tabsAfter.selected[0] === 'false' &&
          tabsAfter.selected[1] === 'true' &&
          tabsAfter.active === tabsBefore.secondValue &&
          tabsAfterFocus !== tabsBeforeFocus &&
          /selected|已选中|已選取|已选择|已選擇/i.test(tabsAfterFocus) &&
          !/not selected|未选中|未選取|未选择|未選擇/i.test(tabsAfterFocus),
        `aria-selected [${tabsBefore.selected.join(',')}]→[${tabsAfter.selected.join(',')}]，active=${tabsAfter.active}；` +
          `播报「${tabsBeforeFocus}」→「${tabsAfterFocus}」`,
      )

      // ⑧ dialog-close：打开对话框前先把焦点放到打开按钮上（previousFocus 来源），点 ✕ 关闭后
      // 焦点必须回到该元素（dialog 焦点返回契约）；播报随焦点回迁变化
    }
    if (SCENARIO('modal-2')) {
      await open('/en/components/modal.html')
      const dlgOpened = await page.evaluate(async () => {
        const P = window.__oasPortal
        const modal = document.querySelector('oas-modal')
        // basic demo 结构：<oas-button>Open dialog</oas-button> 紧邻 <oas-modal> 之前；
        // 兜底按 onclick 里的 #id 反查「打开这个对话框的按钮」
        const sib = modal?.previousElementSibling
        const opener =
          (sib?.tagName === 'OAS-BUTTON' ? sib : null) ??
          [...document.querySelectorAll('oas-button')].find((b) =>
            modal?.id ? (b.getAttribute('onclick') ?? '').includes(`#${modal.id}`) : false,
          ) ??
          null
        if (opener instanceof HTMLElement) {
          opener.setAttribute('data-nvda-opener', '')
          // oas-button 宿主 focus() 是 no-op——聚焦 shadow 内原生按钮，
          // document.activeElement 才会落到宿主（modal 的 previousFocus 才能记到它）
          const inner = opener.shadowRoot?.querySelector('button')
          ;(inner ?? opener).focus()
        }
        await new Promise((r) => setTimeout(r, 300))
        const focusedOpener = document.activeElement?.hasAttribute('data-nvda-opener') ?? false
        modal?.setAttribute('visible', '')
        await new Promise((r) => setTimeout(r, 1200))
        return {
          openerFound: opener !== null,
          focusedOpener,
          visible: modal?.hasAttribute('visible') ?? null,
          active: document.activeElement?.tagName ?? null,
          // portal 化后焦点在宿主 shadow 内的对话框控件上——activeElement 是宿主 div，
          // 焦点圈闭按深活动元素归属判定
          focusInside: P.isFocusWithin(modal, 'modal'),
        }
      })
      const dlgOpenFocus = await command('reportCurrentFocus', 700)
      const dlgClosed = await page.evaluate(async () => {
        const P = window.__oasPortal
        const modal = document.querySelector('oas-modal')
        const opener = document.querySelector('[data-nvda-opener]')
        // 关闭钮随面板搬进 portal 宿主 shadow——去宿主里找
        const closeBtn = P.queryPanel(modal, 'modal', '.close-btn')
        if (closeBtn instanceof HTMLElement) closeBtn.click()
        await new Promise((r) => setTimeout(r, 1000))
        const deep = P.deepActiveElement()
        const active = document.activeElement
        return {
          visible: modal?.hasAttribute('visible') ?? null,
          // 焦点归还按深活动元素归属判定（归还目标 opener 是 light DOM 宿主；
          // 深活动元素是其自身或其 shadow 内原生按钮都算回到 opener）
          backOnOpener:
            (deep != null && (deep.hasAttribute('data-nvda-opener') || P.containsDeep(opener, deep))) ||
            (active?.hasAttribute('data-nvda-opener') ?? false),
          activeTag: active?.tagName ?? null,
          deepTag: deep?.tagName ?? null,
        }
      })
      await page.waitForTimeout(400)
      const dlgCloseFocus = await command('reportCurrentFocus', 700)
      record(
        'dialog-close：关闭后焦点返回打开前元素',
        dlgOpened.openerFound === true &&
          dlgOpened.focusedOpener === true &&
          dlgOpened.visible === true &&
          dlgOpened.focusInside === true &&
          dlgClosed.visible === false &&
          dlgClosed.backOnOpener === true &&
          dlgCloseFocus !== dlgOpenFocus &&
          /按钮|button/i.test(dlgCloseFocus),
        `opener=${dlgOpened.openerFound ? '已聚焦' : '未找到'}，打开后 activeElement=${dlgOpened.active}` +
          `（焦点圈闭=${dlgOpened.focusInside}），` +
          `关闭后 visible=${dlgClosed.visible}、activeElement=${dlgClosed.activeTag}（深焦点=${dlgClosed.deepTag}、` +
          `回 opener=${dlgClosed.backOnOpener}）；播报「${dlgOpenFocus}」→「${dlgCloseFocus}」`,
      )

      // ⑨ message：live region 动态播报是 toast 的命根子（不读 = 用户不知道操作结果）。
      // 页面上有声明式 <oas-message> demo（同样带 role=status），必须用固定消息文本锁定本次触发实例；
      // role=status 是 polite live region——插入即自动播报，发命令反而会覆盖 lastSpokenPhrase，
      // 所以本段是「零命令 + 一次读取」（live region 与命令式驱动的差异点，见文件头口径说明）
    }
    if (SCENARIO('message')) {
      await open('/en/components/message.html')
      const msgTitle = await page.title()
      // 播报在插入瞬间发出，前台必须在触发前就位（被抢焦点时 NVDA 读不到浏览器）
      await ensureForeground(msgTitle.includes('OAS-UI') ? msgTitle : 'OAS-UI')
      const msgMark = await logMark()
      const msgProbe = await page.evaluate(async () => {
        const btn = [...document.querySelectorAll('oas-button')].find((b) => b.textContent?.trim() === 'Info')
        const apiReady = typeof window.message?.info === 'function'
        if (btn instanceof HTMLElement) btn.click()
        else window.message?.info?.('This is a message')
        await new Promise((r) => setTimeout(r, 900))
        const hit = [...document.querySelectorAll('oas-message')].find((el) =>
          el.shadowRoot?.querySelector('[part="box"]')?.textContent?.includes('This is a message'),
        )
        const box = hit?.shadowRoot?.querySelector('[part="box"]')
        const announcer = document.body.querySelector('div[role="status"][aria-live="polite"]')
        return {
          btnFound: btn instanceof HTMLElement,
          apiReady,
          boxRole: box?.getAttribute('role') ?? null,
          boxText: box?.textContent?.trim() ?? '',
          announcerText: announcer?.textContent?.trim() ?? null,
        }
      })
      await page.waitForTimeout(1200)
      const msgSpeech = await logSince(msgMark)
      // 硬断言 = 我们能把控的 DOM 契约：toast 的 role=status 就位 + 常驻 announcer 写入消息文本
      // （live region 播报机制）。NVDA 是否实际发声取决于环境的 dynamic content reporting——
      // 本环境实测不播报任何 live region（日志为空），故日志只作参考不作通过条件。
      record(
        'message：live region 动态播报（role=status 自动朗读消息文本）',
        msgProbe.boxRole === 'status' &&
          msgProbe.boxText.includes('This is a message') &&
          msgProbe.announcerText !== null &&
          msgProbe.announcerText.includes('This is a message'),
        `触发=${msgProbe.btnFound ? 'demo 按钮' : 'API 兜底'}，DOM box role=${msgProbe.boxRole}「${msgProbe.boxText}」，announcer「${msgProbe.announcerText}」，NVDA 日志「${msgSpeech || '（本环境不播报 live region）'}」`,
      )

      // ⑩ tree：展开语义。DOM 现实：aria-expanded 挂在行内展开钮（button.toggle）上，treeitem 行
      // 本身不携带展开态——「节点文本」与「展开态词」分两次聚焦读取：先聚焦行（treeitem）证节点
      // 文本被读；再点展开钮。注意点击后 update() 重建整树行（旧 toggle 脱离 DOM、其 aria-expanded
      // 从未翻转，NVDA 看不到状态变化），必须重新查询新 toggle 并聚焦，reportCurrentFocus 才能读到
      // 新按钮上的 aria-expanded=true
    }
    if (SCENARIO('tree')) {
      await open('/en/components/tree.html')
      const treeBefore = await page.evaluate(async () => {
        const tree = document.querySelector('oas-tree')
        const row = [...(tree?.shadowRoot?.querySelectorAll('[role="treeitem"]') ?? [])].find((r) =>
          r.querySelector('.toggle:not(.leaf)'),
        )
        if (!(row instanceof HTMLElement)) {
          return { found: false, focused: null, label: '', expanded: null, rowCount: 0 }
        }
        row.focus()
        await new Promise((r) => setTimeout(r, 400))
        return {
          found: true,
          focused: document.activeElement?.tagName ?? null,
          label: row.querySelector('.label')?.textContent?.trim() ?? '',
          expanded: row.querySelector('.toggle:not(.leaf)')?.getAttribute('aria-expanded') ?? null,
          rowCount: tree?.shadowRoot?.querySelectorAll('[role="treeitem"]').length ?? 0,
        }
      })
      const treeRowFocus = await command('reportCurrentFocus', 800)
      const treeExpanded = await page.evaluate(async () => {
        const tree = document.querySelector('oas-tree')
        const findFirstExpandable = () =>
          [...(tree?.shadowRoot?.querySelectorAll('[role="treeitem"]') ?? [])].find((r) =>
            r.querySelector('.toggle:not(.leaf)'),
          )
        const row = findFirstExpandable()
        const toggle = row?.querySelector('.toggle:not(.leaf)')
        if (!(row instanceof HTMLElement) || !(toggle instanceof HTMLElement)) {
          return { clicked: false, focused: null, expanded: null, rowCount: 0 }
        }
        const key = row.getAttribute('data-key')
        toggle.focus()
        await new Promise((r) => setTimeout(r, 300))
        toggle.click()
        await new Promise((r) => setTimeout(r, 800))
        // update() 重建行：aria-expanded 与焦点目标都重新查询（旧引用已脱离 DOM）
        const rowAfter = [...(tree?.shadowRoot?.querySelectorAll('[role="treeitem"]') ?? [])].find(
          (r) => r.getAttribute('data-key') === key,
        )
        const toggleAfter = rowAfter?.querySelector('.toggle:not(.leaf)')
        if (toggleAfter instanceof HTMLElement) toggleAfter.focus()
        await new Promise((r) => setTimeout(r, 400))
        return {
          clicked: true,
          focused: document.activeElement?.tagName ?? null,
          expanded: toggleAfter?.getAttribute('aria-expanded') ?? null,
          rowCount: tree?.shadowRoot?.querySelectorAll('[role="treeitem"]').length ?? 0,
        }
      })
      const treeToggleFocus = await command('reportCurrentFocus', 800)
      // 展开态词只认状态词本身：展开钮 aria-label 是「Expand/Collapse」（不含 expanded），
      // 中文 label「展开/收起」含「展开」二字，故不收裸「展开」防 label 造成假绿
      const treeExpandedWord = /expanded|已展开|已展開|已擴展/i.test(treeToggleFocus)
      record(
        'tree：展开节点（aria-expanded 差分 + 节点文本/展开态播报）',
        treeBefore.found === true &&
          treeBefore.focused === 'OAS-TREE' &&
          treeBefore.label !== '' &&
          treeRowFocus.includes(treeBefore.label) &&
          /tree|树|樹/i.test(treeRowFocus) &&
          treeBefore.expanded === 'false' &&
          treeExpanded.clicked === true &&
          treeExpanded.focused === 'OAS-TREE' &&
          treeExpanded.expanded === 'true' &&
          treeExpanded.rowCount > treeBefore.rowCount &&
          treeExpandedWord,
        `行聚焦播报「${treeRowFocus}」（节点「${treeBefore.label}」），` +
          `aria-expanded ${treeBefore.expanded}→${treeExpanded.expanded}，行数 ${treeBefore.rowCount}→${treeExpanded.rowCount}，` +
          `展开钮复读「${treeToggleFocus}」`,
      )

      // ⑪ menu：键盘导航——菜单是 activedescendant 焦点模型（焦点恒在 ul[role=menu] 上，方向键只
      // 移动 aria-activedescendant 高亮，DOM 内无焦点移动）。合成 keydown 驱动组件键盘链路
      // （NVDA 浏览模式下真实方向键归读屏器虚拟光标，page.keyboard 到不了组件），再证 AT 跟随
      // 高亮项播报文本与角色
    }
    if (SCENARIO('menu')) {
      await open('/en/components/menu.html')
      const menuBefore = await page.evaluate(async () => {
        const menu = document.querySelector('oas-menu')
        const ul = menu?.shadowRoot?.querySelector('ul[role="menu"]')
        if (!(ul instanceof HTMLElement)) return { found: false, focused: null, activeDesc: null }
        ul.focus()
        await new Promise((r) => setTimeout(r, 400))
        return {
          found: true,
          focused: document.activeElement?.tagName ?? null,
          activeDesc: ul.getAttribute('aria-activedescendant'),
        }
      })
      const menuUlFocus = await command('reportCurrentFocus', 800)
      const menuMoved = await page.evaluate(async () => {
        const menu = document.querySelector('oas-menu')
        const ul = menu?.shadowRoot?.querySelector('ul[role="menu"]')
        if (!(ul instanceof HTMLElement)) return { moved: false, activeDesc: '', itemRole: null, itemText: '' }
        ul.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }))
        await new Promise((r) => setTimeout(r, 500))
        const activeId = ul.getAttribute('aria-activedescendant') ?? ''
        const item = activeId ? ul.querySelector(`#${CSS.escape(activeId)}`) : null
        return {
          moved: true,
          activeDesc: activeId,
          itemRole: item?.getAttribute('role') ?? null,
          itemText: item?.querySelector('.label')?.textContent?.trim() ?? '',
        }
      })
      await page.waitForTimeout(300)
      const menuItemFocus = await command('reportCurrentFocus', 800)
      record(
        'menu：ArrowDown 键盘导航（aria-activedescendant 差分 + 菜单项播报）',
        menuBefore.found === true &&
          menuBefore.focused === 'OAS-MENU' &&
          (menuBefore.activeDesc === null || menuBefore.activeDesc === '') &&
          /menu|菜单|菜單|選單/i.test(menuUlFocus) &&
          menuMoved.moved === true &&
          menuMoved.activeDesc !== '' &&
          /^menuitem/.test(menuMoved.itemRole ?? '') &&
          menuMoved.itemText !== '' &&
          menuItemFocus.toLowerCase().includes(menuMoved.itemText.toLowerCase()) &&
          /menu\s?item|菜单项|菜單項|選單項目|单选|單選/i.test(menuItemFocus),
        `ul 聚焦播报「${menuUlFocus}」，activedescendant ${menuBefore.activeDesc ?? '∅'}→${menuMoved.activeDesc}，` +
          `高亮项 role=${menuMoved.itemRole}「${menuMoved.itemText}」，播报「${menuItemFocus}」`,
      )

      // ⑫ loading：加载态感知——card loading 把 aria-busy 同步在宿主上（正文切骨架、骨架
      // aria-hidden），加载不被感知 = 用户以为页面死了。宿主是非交互卡（无 tabindex），测试侧补
      // tabindex=-1 落焦（不进 Tab 序、不改组件行为），证 NVDA 能读出 busy 态。
      // 注意断言词不收裸「loading」：卡片标题文本是「Loading data」，裸词会被标题假绿
    }
    if (SCENARIO('card')) {
      await open('/en/components/card.html')
      const cardBusy = await page.evaluate(async () => {
        const card = document.querySelector('#card-loading')
        if (!(card instanceof HTMLElement)) {
          return { found: false, loading: null, busy: null, skeletonShown: null, focused: false }
        }
        // demo 静态带 loading；等一拍让 update() 把 aria-busy 同步到宿主
        await new Promise((r) => setTimeout(r, 500))
        const busy = card.getAttribute('aria-busy')
        const skeletonShown = card.shadowRoot?.querySelector('[part="skeleton"]')?.hidden === false
        card.setAttribute('tabindex', '-1')
        card.focus()
        await new Promise((r) => setTimeout(r, 400))
        return {
          found: true,
          loading: card.hasAttribute('loading'),
          busy,
          skeletonShown,
          focused: document.activeElement === card,
        }
      })
      const cardTitle = await page.title()
      await ensureForeground(cardTitle.includes('OAS-UI') ? cardTitle : 'OAS-UI')
      const cardBusyFocus = await command('reportCurrentFocus', 800)
      record(
        'loading：card 加载态 busy 感知（aria-busy + 播报）',
        cardBusy.found === true &&
          cardBusy.loading === true &&
          cardBusy.busy === 'true' &&
          cardBusy.skeletonShown === true &&
          cardBusy.focused === true &&
          /busy|忙碌|加载|載入/i.test(cardBusyFocus),
        `DOM loading=${cardBusy.loading}、aria-busy=${cardBusy.busy}、骨架在场=${cardBusy.skeletonShown}，` +
          `聚焦=${cardBusy.focused}，播报「${cardBusyFocus}」`,
      )

      // ⑬ form：多错误汇总——空提交触发两个必填错误，每个错误位都是 role=alert（断言性 live
      // region，插入即自动播报，与 ⑨ 同属「零命令 + 一次读取」）。DOM 先证两条
      // .error-text[role=alert] 落地 + 内层控件 aria-invalid，再读自动播报（含首条错误文本即证
      // alert 通道工作；两条 alert 相互打断，lastSpokenPhrase 只留最后一条，故用 some 匹配）
    }
    if (SCENARIO('form-2')) {
      await open('/en/components/form.html')
      const formMultiTitle = await page.title()
      await ensureForeground(formMultiTitle.includes('OAS-UI') ? formMultiTitle : 'OAS-UI')
      const formMultiMark = await logMark()
      const formMulti = await page.evaluate(async () => {
        const form = document.getElementById('form-validate')
        if (!(form instanceof HTMLElement)) return { found: false, count: 0, errors: [], invalids: [] }
        form.submit()
        await new Promise((r) => setTimeout(r, 1200))
        const errors = [...form.querySelectorAll('.error-text[role="alert"]')].map((el) => el.textContent?.trim() ?? '')
        const invalids = [...form.querySelectorAll('oas-input')].map(
          (f) => f.shadowRoot?.querySelector('input')?.getAttribute('aria-invalid') ?? null,
        )
        return { found: true, count: errors.length, errors, invalids }
      })
      await page.waitForTimeout(1200)
      const formAlertSpeech = await logSince(formMultiMark)
      // 硬断言 = DOM 契约：两条 .error-text[role=alert] 落地 + 内层控件 aria-invalid=true
      // （live region 断言通道与字段关联就绪）。NVDA 是否实际发声取决于环境 dynamic content
      // reporting——本环境实测不播报任何 live region（日志为空），故日志只作参考。
      record(
        'form：空提交多错误汇总（多条 role=alert + 错误文本播报）',
        formMulti.found === true &&
          formMulti.count === 2 &&
          formMulti.errors.every((t) => t !== '') &&
          formMulti.invalids.length === 2 &&
          formMulti.invalids.every((v) => v === 'true'),
        `错误 ${formMulti.count} 条「${formMulti.errors.join(' / ')}」，内层 aria-invalid=[${formMulti.invalids.join(',')}]，` +
          `NVDA 日志「${formAlertSpeech || '（本环境不播报 live region）'}」`,
      )

      // ⑭ nested-dialog：无现成嵌套 demo——evaluate 动态创建第二个 oas-modal 压到最上层
      // （isTopmost = DOM 序最后可见的 oas-modal[visible]，appendChild 到 body 末尾即成最上层），
      // 证焦点在最上层；Esc 走文档级 overlay-stack 唯一监听（合成 Escape keydown 同链路可达），
      // 关闭最上层后焦点必须回下层对话框内而不是掉 body（dialog 焦点返回契约的嵌套形态）
    }
    if (SCENARIO('modal-3')) {
      await open('/en/components/modal.html')
      const nestedOpen = await page.evaluate(async () => {
        const P = window.__oasPortal
        const lower = document.querySelector('#modal-basic')
        if (!(lower instanceof HTMLElement)) {
          return {
            found: false,
            lowerFocusInside: null,
            lowerVisible: null,
            upperVisible: null,
            upperFocusInside: null,
            activeIsBody: null,
          }
        }
        lower.setAttribute('visible', '')
        await new Promise((r) => setTimeout(r, 1200))
        // 下层打开后焦点先落到下层对话框内（portal 化后深焦点在宿主 shadow 内控件上）——
        // 上层的 previousFocus 才能记到下层
        const lowerFocusInside = P.isFocusWithin(lower, 'modal')
        const upper = document.createElement('oas-modal')
        upper.id = 'nvda-nested-modal'
        upper.setAttribute('title', 'Nested dialog')
        upper.innerHTML = '<p>Nested layer content</p>'
        document.body.appendChild(upper)
        upper.setAttribute('visible', '')
        await new Promise((r) => setTimeout(r, 1200))
        return {
          found: true,
          lowerFocusInside,
          lowerVisible: lower.hasAttribute('visible'),
          upperVisible: upper.hasAttribute('visible'),
          // 双 modal 各自的 portal 宿主按 __overlayPortalOwner 精确匹配——深焦点必须落在
          // 上层子树内（落到下层/掉 body 都算失败）
          upperFocusInside: P.isFocusWithin(upper, 'modal'),
          activeIsBody: document.activeElement === document.body,
        }
      })
      const nestedTitle = await page.title()
      await ensureForeground(nestedTitle.includes('OAS-UI') ? nestedTitle : 'OAS-UI')
      const nestedUpperFocus = await command('reportCurrentFocus', 800)
      const nestedClosed = await page.evaluate(async () => {
        const P = window.__oasPortal
        const upper = document.querySelector('#nvda-nested-modal')
        const lower = document.querySelector('#modal-basic')
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
        await new Promise((r) => setTimeout(r, 1000))
        return {
          upperVisible: upper?.hasAttribute('visible') ?? null,
          lowerVisible: lower?.hasAttribute('visible') ?? null,
          lowerFocusInside: lower instanceof HTMLElement ? P.isFocusWithin(lower, 'modal') : null,
          activeIsBody: document.activeElement === document.body,
        }
      })
      await page.waitForTimeout(400)
      const nestedBackFocus = await command('reportCurrentFocus', 800)
      record(
        'nested-dialog：焦点在最上层，Esc 关闭后回下层对话框',
        nestedOpen.found === true &&
          nestedOpen.lowerFocusInside === true &&
          nestedOpen.lowerVisible === true &&
          nestedOpen.upperVisible === true &&
          nestedOpen.upperFocusInside === true &&
          nestedOpen.activeIsBody === false &&
          nestedClosed.upperVisible === false &&
          nestedClosed.lowerVisible === true &&
          nestedClosed.lowerFocusInside === true &&
          nestedClosed.activeIsBody === false &&
          /按钮|button/i.test(nestedBackFocus),
        `打开后下层焦点圈闭=${nestedOpen.lowerFocusInside}、上层焦点圈闭=${nestedOpen.upperFocusInside}` +
          `（上层播报「${nestedUpperFocus}」），` +
          `Esc 后 upper.visible=${nestedClosed.upperVisible}、lower.visible=${nestedClosed.lowerVisible}、` +
          `回下层焦点圈闭=${nestedClosed.lowerFocusInside}（掉 body=${nestedClosed.activeIsBody}），` +
          `回下层播报「${nestedBackFocus}」`,
      )
      // 清场放在最后一次读取之后：关下层会把焦点还原到 body，先清场再读播报必假失败
      await page.evaluate(() => {
        document.querySelector('#nvda-nested-modal')?.remove()
        document.querySelector('#modal-basic')?.removeAttribute('visible')
      })

      // ⑮ notification：通知区域契约。实现为 role="region" + aria-label（oas-notification
      // [part="box"]），不是 message 的 role=status live region——插入不会自动播报，所以硬断言
      // 落在 DOM 契约（区域角色/可访问名/标题文本），NVDA 日志按 ⑨ 的零命令口径只作参考。
      // 用固定标题文本锁定本次触发实例（页面上无声明式 oas-notification demo，实例只来自本次触发）
    }
    if (SCENARIO('notification')) {
      await open('/en/components/notification.html')
      const notifTitle = await page.title()
      // 触发前重激活前台（与 ⑨ 同理：被抢焦点时 NVDA 读不到浏览器）
      await ensureForeground(notifTitle.includes('OAS-UI') ? notifTitle : 'OAS-UI')
      const notifMark = await logMark()
      const notifProbe = await page.evaluate(async () => {
        const btn = [...document.querySelectorAll('oas-button')].find((b) => b.textContent?.trim() === 'Info')
        const apiReady = typeof window.notification?.info === 'function'
        if (btn instanceof HTMLElement) btn.click()
        else window.notification?.info?.({ title: 'Info notification', description: 'This is a regular notification' })
        await new Promise((r) => setTimeout(r, 900))
        const hit = [...document.querySelectorAll('oas-notification')].find((el) =>
          el.shadowRoot?.querySelector('[part="box"]')?.textContent?.includes('Info notification'),
        )
        const box = hit?.shadowRoot?.querySelector('[part="box"]')
        return {
          btnFound: btn instanceof HTMLElement,
          apiReady,
          boxRole: box?.getAttribute('role') ?? null,
          boxLabel: box?.getAttribute('aria-label') ?? null,
          boxText: box?.textContent?.trim() ?? '',
        }
      })
      await page.waitForTimeout(800)
      const notifSpeech = await logSince(notifMark)
      record(
        'notification：通知区域契约（role=region + aria-label + 文本）',
        notifProbe.boxRole === 'region' &&
          (notifProbe.boxLabel ?? '') !== '' &&
          notifProbe.boxText.includes('Info notification'),
        `触发=${notifProbe.btnFound ? 'demo 按钮' : 'API 兜底'}（API 就绪=${notifProbe.apiReady}），` +
          `DOM box role=${notifProbe.boxRole}、aria-label「${notifProbe.boxLabel}」、文本「${notifProbe.boxText}」，` +
          `NVDA 日志「${notifSpeech || '（region 非 live region，本环境不自动播报）'}」`,
      )

      // ⑯ drawer：焦点陷阱。打开后 focusInitial 默认落 ✕（[part="close"]），Tab 在末位可聚焦
      // 元素（[part="ok"]）上循环回首位、Shift+Tab 反向循环，全程深活动元素恒在抽屉
      // （portal 宿主 shadow 内）——焦点不出抽屉。合成 Tab keydown 走组件 document 级陷阱监听
      // （同 ⑪ 的合成按键口径）；#drawer-right 带默认 footer（cancel/ok），可聚焦元素为
      // close/cancel/ok 三个
    }
    if (SCENARIO('drawer')) {
      await open('/en/components/drawer.html')
      const drawerOpen = await page.evaluate(async () => {
        const P = window.__oasPortal
        const d = document.getElementById('drawer-right')
        if (!(d instanceof HTMLElement)) return { found: false }
        d.setAttribute('visible', '')
        await new Promise((r) => setTimeout(r, 1200))
        const panel = P.queryPanel(d, 'drawer', '.panel')
        return {
          found: true,
          visible: d.hasAttribute('visible'),
          active: document.activeElement?.tagName ?? null,
          // 焦点在 portal 宿主 shadow 内的 ✕ 上——深活动元素的 part 才是真实落点
          shadowActivePart: P.deepActiveElement()?.getAttribute('part') ?? null,
          role: panel?.getAttribute('role') ?? null,
          ariaModal: panel?.getAttribute('aria-modal') ?? null,
          focusInside: P.isFocusWithin(d, 'drawer'),
        }
      })
      const drawerTitle = await page.title()
      await ensureForeground(drawerTitle.includes('OAS-UI') ? drawerTitle : 'OAS-UI')
      const drawerFocus = await command('reportCurrentFocus', 800)
      const drawerTrap = await page.evaluate(async () => {
        const P = window.__oasPortal
        const d = document.getElementById('drawer-right')
        // ok/close 随面板搬进 portal 宿主 shadow——查询走 portal 感知
        const ok = P.queryPanel(d, 'drawer', '[part="ok"]')
        const close = P.queryPanel(d, 'drawer', '[part="close"]')
        if (!(ok instanceof HTMLElement) || !(close instanceof HTMLElement)) return { ready: false }
        // Tab 循环起止点判定基准 = ok 当前所在的 root（portal 宿主 shadowRoot）
        const sr = ok.getRootNode()
        ok.focus()
        await new Promise((r) => setTimeout(r, 200))
        const onLast = sr.activeElement === ok
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }))
        await new Promise((r) => setTimeout(r, 200))
        const tabWrapsToFirst = sr.activeElement === close
        document.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true, shiftKey: true }),
        )
        await new Promise((r) => setTimeout(r, 200))
        const shiftTabWrapsToLast = sr.activeElement === ok
        return {
          ready: true,
          onLast,
          tabWrapsToFirst,
          shiftTabWrapsToLast,
          focusInside: P.isFocusWithin(d, 'drawer'),
          active: document.activeElement?.tagName ?? null,
        }
      })
      record(
        'drawer：打开焦点入抽屉 + Tab/Shift+Tab 循环不出抽屉',
        drawerOpen.found === true &&
          drawerOpen.visible === true &&
          drawerOpen.role === 'dialog' &&
          drawerOpen.ariaModal === 'true' &&
          drawerOpen.focusInside === true &&
          drawerOpen.shadowActivePart === 'close' &&
          /按钮|button/i.test(drawerFocus) &&
          drawerTrap.ready === true &&
          drawerTrap.onLast === true &&
          drawerTrap.tabWrapsToFirst === true &&
          drawerTrap.shiftTabWrapsToLast === true &&
          drawerTrap.focusInside === true,
        `打开后 activeElement=${drawerOpen.active}（焦点圈闭=${drawerOpen.focusInside}）、` +
          `shadow 焦点 part=${drawerOpen.shadowActivePart}，` +
          `panel role=${drawerOpen.role}/aria-modal=${drawerOpen.ariaModal}，播报「${drawerFocus}」；` +
          `循环：末位就位=${drawerTrap.onLast}、Tab→首位=${drawerTrap.tabWrapsToFirst}、` +
          `Shift+Tab→末位=${drawerTrap.shiftTabWrapsToLast}、全程焦点圈闭=${drawerTrap.focusInside}` +
          `（activeElement=${drawerTrap.active}）`,
      )

      // ⑰ upload：模拟上传进度感知。#upload-drag（auto-upload）经 files property + startUpload()
      // 触发内置模拟通道（无 action/custom-request 时 +20%/120ms）；进度复用 oas-progress
      // （[role="progressbar"] + aria-valuenow）。renderList 每拍重建进度元素，采样必须重新查询；
      // 播报阶段给 progressbar 补 tabindex=-1 落焦（同 ⑫ 的非交互元素聚焦口径，不进 Tab 序）
    }
    if (SCENARIO('upload')) {
      await open('/en/components/upload.html')
      const uploadProg = await page.evaluate(async () => {
        const el = document.getElementById('upload-drag')
        if (!(el instanceof HTMLElement)) return { found: false }
        const readNow = () =>
          el.shadowRoot
            ?.querySelector('oas-progress')
            ?.shadowRoot?.querySelector('[role="progressbar"]')
            ?.getAttribute('aria-valuenow') ?? null
        el.files = [new File(['oas nvda progress probe '.repeat(64)], 'nvda-progress.txt', { type: 'text/plain' })]
        el.startUpload()
        await new Promise((r) => setTimeout(r, 200))
        const v1 = readNow()
        await new Promise((r) => setTimeout(r, 260))
        const v2 = readNow()
        return { found: true, v1, v2 }
      })
      await page.waitForTimeout(900)
      const uploadDone = await page.evaluate(async () => {
        const el = document.getElementById('upload-drag')
        const bar = el?.shadowRoot?.querySelector('oas-progress')?.shadowRoot?.querySelector('[role="progressbar"]')
        if (!(bar instanceof HTMLElement)) return { done: false, finalNow: null, focused: null }
        const finalNow = bar.getAttribute('aria-valuenow')
        bar.setAttribute('tabindex', '-1')
        bar.focus()
        await new Promise((r) => setTimeout(r, 300))
        return { done: true, finalNow, focused: document.activeElement?.tagName ?? null }
      })
      const uploadTitle = await page.title()
      await ensureForeground(uploadTitle.includes('OAS-UI') ? uploadTitle : 'OAS-UI')
      const uploadFocus = await command('reportCurrentFocus', 800)
      record(
        'upload：模拟上传进度（role=progressbar + aria-valuenow 递增 + 进度播报）',
        uploadProg.found === true &&
          uploadProg.v1 !== null &&
          uploadProg.v2 !== null &&
          Number(uploadProg.v2) > Number(uploadProg.v1) &&
          uploadDone.done === true &&
          uploadDone.focused === 'OAS-UPLOAD' &&
          /progress|进度|進度|percent|百分之|%/i.test(uploadFocus),
        `aria-valuenow 采样 ${uploadProg.v1}→${uploadProg.v2}（完成态=${uploadDone.finalNow}），` +
          `聚焦=${uploadDone.focused}，播报「${uploadFocus}」`,
      )

      // ⑱ table：单元格编辑。#table-edit（editable）双击进编辑：td[data-editing] + 编辑器
      // input.cell-editor 聚焦（aria-label 含列名/行键）；Esc 取消后焦点回单元格（td tabindex=0）。
      // 双击走组件的手工判定委托（同行同列 500ms 内两击，首击可能触发行重建），合成两次
      // click 且间中重查活节点即达真实双击链路
    }
    if (SCENARIO('table-2')) {
      await open('/en/components/table.html')
      const tableEdit = await page.evaluate(async () => {
        const t = document.getElementById('table-edit')
        const findCell = () =>
          t?.shadowRoot?.querySelector('tr[data-key="Alice"] td.editable-cell[data-col="name"]') ??
          t?.shadowRoot?.querySelector('td.editable-cell')
        const td = findCell()
        if (!(td instanceof HTMLElement)) return { found: false }
        td.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
        await new Promise((r) => setTimeout(r, 120))
        const td2 = findCell()
        if (!(td2 instanceof HTMLElement)) return { found: false }
        td2.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
        await new Promise((r) => setTimeout(r, 500))
        const editingTd = t.shadowRoot?.querySelector('td[data-editing="true"]')
        const editor = editingTd?.querySelector('input.cell-editor')
        return {
          found: true,
          editing: editingTd instanceof HTMLElement,
          editorFocused: editor instanceof HTMLElement && t.shadowRoot?.activeElement === editor,
          editorLabel: editor?.getAttribute('aria-label') ?? null,
          active: document.activeElement?.tagName ?? null,
        }
      })
      const tableTitle = await page.title()
      await ensureForeground(tableTitle.includes('OAS-UI') ? tableTitle : 'OAS-UI')
      const tableEditFocus = await command('reportCurrentFocus', 800)
      const tableEditEsc = await page.evaluate(async () => {
        const t = document.getElementById('table-edit')
        const editor = t?.shadowRoot?.querySelector('td[data-editing="true"] input.cell-editor')
        if (!(editor instanceof HTMLElement)) return { ready: false }
        editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
        await new Promise((r) => setTimeout(r, 500))
        const shadowActive = t.shadowRoot?.activeElement
        return {
          ready: true,
          editingGone: (t.shadowRoot?.querySelector('td[data-editing="true"]') ?? null) === null,
          backOnCell: shadowActive instanceof HTMLElement && shadowActive.classList.contains('editable-cell'),
          active: document.activeElement?.tagName ?? null,
        }
      })
      record(
        'table：双击进单元格编辑（编辑器聚焦 + 名称播报），Esc 退出焦点回单元格',
        tableEdit.found === true &&
          tableEdit.editing === true &&
          tableEdit.editorFocused === true &&
          (tableEdit.editorLabel ?? '').includes('Name') &&
          tableEdit.active === 'OAS-TABLE' &&
          /edit|编辑|編輯/i.test(tableEditFocus) &&
          tableEditEsc.ready === true &&
          tableEditEsc.editingGone === true &&
          tableEditEsc.backOnCell === true &&
          tableEditEsc.active === 'OAS-TABLE',
        `编辑态 td=${tableEdit.editing}、编辑器聚焦=${tableEdit.editorFocused}、aria-label「${tableEdit.editorLabel}」，` +
          `播报「${tableEditFocus}」；Esc 后编辑态清除=${tableEditEsc.editingGone}、焦点回单元格=${tableEditEsc.backOnCell}` +
          `（activeElement=${tableEditEsc.active}）`,
      )

      // ⑲ pagination：翻页。#pagination-demo（total=85/page-size=10/current=1）点下一页——
      // DOM 先证 aria-current 与 aria-label 页码差分（update() 重建按钮，必须重新查询再聚焦），
      // 播报再证新页码被读（aria-label「Page 2」/「第 2 页」）
    }
    if (SCENARIO('pagination')) {
      await open('/en/components/pagination.html')
      const pgBefore = await page.evaluate(async () => {
        const pg = document.getElementById('pagination-demo')
        const cur = pg?.shadowRoot?.querySelector('[part="page"][aria-current="true"]')
        if (!(pg instanceof HTMLElement) || !(cur instanceof HTMLElement)) return { found: false }
        return {
          found: true,
          current: pg.getAttribute('current'),
          currentText: cur.textContent?.trim() ?? '',
          currentLabel: cur.getAttribute('aria-label') ?? '',
        }
      })
      const pgAfter = await page.evaluate(async () => {
        const pg = document.getElementById('pagination-demo')
        const next = pg?.shadowRoot?.querySelector('[part="next"]')
        if (!(pg instanceof HTMLElement) || !(next instanceof HTMLElement)) return { clicked: false }
        next.click()
        await new Promise((r) => setTimeout(r, 600))
        // update() 重建页码按钮：aria-current 与焦点目标都重新查询（旧引用已脱离 DOM）
        const cur = pg.shadowRoot?.querySelector('[part="page"][aria-current="true"]')
        if (cur instanceof HTMLElement) cur.focus()
        await new Promise((r) => setTimeout(r, 300))
        return {
          clicked: true,
          current: pg.getAttribute('current'),
          currentText: cur?.textContent?.trim() ?? '',
          currentLabel: cur?.getAttribute('aria-label') ?? '',
          focused: document.activeElement?.tagName ?? null,
          infoText: document.getElementById('pagination-demo-info')?.textContent?.trim() ?? '',
        }
      })
      const pgTitle = await page.title()
      await ensureForeground(pgTitle.includes('OAS-UI') ? pgTitle : 'OAS-UI')
      const pgFocus = await command('reportCurrentFocus', 800)
      record(
        'pagination：翻页（aria-current 页码差分 + 新页码播报）',
        pgBefore.found === true &&
          pgBefore.current === '1' &&
          pgBefore.currentText === '1' &&
          (pgBefore.currentLabel ?? '').includes('1') &&
          pgAfter.clicked === true &&
          pgAfter.current === '2' &&
          pgAfter.currentText === '2' &&
          (pgAfter.currentLabel ?? '').includes('2') &&
          pgAfter.focused === 'OAS-PAGINATION' &&
          /page|页|頁/i.test(pgFocus) &&
          pgFocus.includes('2'),
        `aria-current 页 ${pgBefore.currentText}→${pgAfter.currentText}（current 属性 ${pgBefore.current}→${pgAfter.current}），` +
          `aria-label「${pgBefore.currentLabel}」→「${pgAfter.currentLabel}」，demo 反馈「${pgAfter.infoText}」，` +
          `聚焦=${pgAfter.focused}，播报「${pgFocus}」`,
      )

      // ⑳ popover：焦点与关闭归还。用 initial-focus demo（focus-on-open + initial-focus=
      // "#pop-focus-name"）：打开后焦点必须进入面板内容（oas-input 内层输入框），播报读到
      // 输入框角色/名称即证焦点落在 popover 内容里；Esc（文档级合成 keydown，同 ⑭ 链路）
      // 关闭后焦点必须回触发元素（dialog 焦点返回契约）
    }
    if (SCENARIO('popover')) {
      await open('/en/components/popover.html')
      const popSetup = await page.evaluate(async () => {
        const input = document.getElementById('pop-focus-name')
        const pop = input?.closest('oas-popover')
        const btn = pop?.querySelector('oas-button')?.shadowRoot?.querySelector('button')
        if (!(pop instanceof HTMLElement) || !(btn instanceof HTMLElement)) return { found: false }
        pop.setAttribute('data-nvda-pop', '')
        btn.focus()
        await new Promise((r) => setTimeout(r, 300))
        return { found: true, focused: document.activeElement?.tagName ?? null }
      })
      const popTriggerFocus = await command('reportCurrentFocus', 700)
      const popOpen = await page.evaluate(async () => {
        const pop = document.querySelector('oas-popover[data-nvda-pop]')
        const btn = pop?.querySelector('oas-button')?.shadowRoot?.querySelector('button')
        if (!(pop instanceof HTMLElement) || !(btn instanceof HTMLElement)) return { clicked: false }
        btn.click()
        await new Promise((r) => setTimeout(r, 900))
        // 面板搬进 portal 宿主 shadow——去宿主里查（portal="off" 时组件 shadow 命中）
        const panel = window.__oasPortal.queryPanel(pop, 'popover', '.panel')
        return {
          clicked: true,
          open: pop.hasAttribute('open'),
          ariaHidden: panel?.getAttribute('aria-hidden') ?? null,
          role: panel?.getAttribute('role') ?? null,
          title: panel?.querySelector('.title-text')?.textContent?.trim() ?? '',
          active: document.activeElement?.tagName ?? null,
          activeId: document.activeElement?.id ?? null,
        }
      })
      const popOpenFocus = await command('reportCurrentFocus', 800)
      const popClosed = await page.evaluate(async () => {
        const pop = document.querySelector('oas-popover[data-nvda-pop]')
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
        await new Promise((r) => setTimeout(r, 800))
        // Esc 关闭后面板归还组件 shadow（关闭动画期仍可能在 portal 宿主内）——两处兜底查询
        const panel = window.__oasPortal.queryPanel(pop, 'popover', '.panel')
        const active = document.activeElement
        return {
          open: pop?.hasAttribute('open') ?? null,
          ariaHidden: panel?.getAttribute('aria-hidden') ?? null,
          active: active?.tagName ?? null,
          activeIsTrigger: active?.tagName === 'OAS-BUTTON' && (pop?.contains(active) ?? false),
        }
      })
      record(
        'popover：initial-focus 焦点入面板内容，Esc 关闭焦点回触发元素',
        popSetup.found === true &&
          popSetup.focused === 'OAS-BUTTON' &&
          /按钮|button/i.test(popTriggerFocus) &&
          popOpen.clicked === true &&
          popOpen.open === true &&
          popOpen.ariaHidden === 'false' &&
          popOpen.role === 'dialog' &&
          popOpen.title.includes('Initial focus') &&
          popOpen.active === 'OAS-INPUT' &&
          popOpen.activeId === 'pop-focus-name' &&
          /edit|编辑|編輯|输入|輸入/i.test(popOpenFocus) &&
          popClosed.open === false &&
          popClosed.ariaHidden === 'true' &&
          popClosed.activeIsTrigger === true,
        `触发器播报「${popTriggerFocus}」；打开后 open=${popOpen.open}、aria-hidden=${popOpen.ariaHidden}、` +
          `role=${popOpen.role}、标题「${popOpen.title}」、activeElement=${popOpen.active}#${popOpen.activeId}，` +
          `播报「${popOpenFocus}」；Esc 后 open=${popClosed.open}、aria-hidden=${popClosed.ariaHidden}、` +
          `activeElement=${popClosed.active}（回触发器=${popClosed.activeIsTrigger}）`,
      )

      // ㉑ date-picker：打开面板（手势展开 → bootPanel(focusNow) 焦点落 roving 日格），DOM 先证
      // grid/gridcell role 与 roving tabindex 落位，播报再证日格长日期 aria-label 被读；
      // ArrowRight 走组件 grid keydown 监听链（合成分发同 ⑪ 口径）——注意 renderPanel 每次重建
      // panel.innerHTML，dispatch 前必须重新查询 grid（旧引用已脱离 DOM）
    }
    if (SCENARIO('date-picker')) {
      await open('/en/components/date-picker.html')
      const dpOpen = await page.evaluate(async () => {
        const P = window.__oasPortal
        const dp = document.querySelector('oas-date-picker')
        const trigger = dp?.shadowRoot?.querySelector('input.trigger')
        if (!(dp instanceof HTMLElement) || !(trigger instanceof HTMLElement)) return { found: false }
        const expandedBefore = trigger.getAttribute('aria-expanded') ?? null
        trigger.click()
        await new Promise((r) => setTimeout(r, 800))
        // 面板搬进 portal 宿主 shadow——grid 去宿主里查
        const grid = P.queryPanel(dp, 'date-picker', '[part="grid"]')
        const roving = grid?.querySelector('.day[tabindex="0"]')
        return {
          found: true,
          expandedBefore,
          expanded: trigger.getAttribute('aria-expanded') ?? null,
          gridRole: grid?.getAttribute('role') ?? null,
          rovingDate: roving?.getAttribute('data-date') ?? null,
          rovingRole: roving?.getAttribute('role') ?? null,
          rovingLabel: roving?.getAttribute('aria-label') ?? '',
          active: document.activeElement?.tagName ?? null,
          // 焦点圈闭：深活动元素落在 date-picker 子树/portal 宿主内
          focusInside: P.isFocusWithin(dp, 'date-picker'),
        }
      })
      const dpTitle = await page.title()
      await ensureForeground(dpTitle.includes('OAS-UI') ? dpTitle : 'OAS-UI')
      const dpDayFocus = await command('reportCurrentFocus', 800)
      const dpMoved = await page.evaluate(async () => {
        const P = window.__oasPortal
        const dp = document.querySelector('oas-date-picker')
        // renderPanel 每次重建 panel：dispatch 前重新查询 grid（旧引用脱离 DOM 不带监听器）
        const grid = P.queryPanel(dp, 'date-picker', '[part="grid"]')
        if (!(grid instanceof HTMLElement)) return { dispatched: false }
        grid.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }))
        await new Promise((r) => setTimeout(r, 600))
        // 读 roving 同样必须现查——handleGridKey 可能触发面板重建，dispatch 前
        // 拿到的 grid 引用读到的还是旧树里的 2026-08-09（首轮实跑抓出的假差分）
        const freshGrid = P.queryPanel(dp, 'date-picker', '[part="grid"]')
        const roving = freshGrid?.querySelector('.day[tabindex="0"]')
        // 面板重建后焦点可能回落宿主：显式聚焦新 roving 格再读播报
        if (roving instanceof HTMLElement) roving.focus()
        return {
          dispatched: true,
          rovingDate: roving?.getAttribute('data-date') ?? null,
          rovingLabel: roving?.getAttribute('aria-label') ?? '',
          active: document.activeElement?.tagName ?? null,
          focusInside: P.isFocusWithin(dp, 'date-picker'),
        }
      })
      await page.waitForTimeout(400)
      const dpMovedFocus = await command('reportCurrentFocus', 800)
      record(
        'date-picker：面板 grid 焦点 + ArrowRight 键盘移动日期（长日期 aria-label 播报）',
        dpOpen.found === true &&
          dpOpen.expandedBefore === 'false' &&
          dpOpen.expanded === 'true' &&
          dpOpen.gridRole === 'grid' &&
          dpOpen.rovingRole === 'gridcell' &&
          // 随 en demo 数据：demo 指定 value="2026-08-09"（demo 改值须同步）
          dpOpen.rovingDate === '2026-08-09' &&
          dpOpen.rovingLabel !== '' &&
          dpOpen.focusInside === true &&
          dpDayFocus.toLowerCase().includes(dpOpen.rovingLabel.toLowerCase()) &&
          /grid|网格|单元格|cell/i.test(dpDayFocus) &&
          dpMoved.dispatched === true &&
          dpMoved.rovingDate === '2026-08-10' &&
          dpMoved.focusInside === true &&
          dpMovedFocus !== dpDayFocus &&
          dpMovedFocus.toLowerCase().includes(dpMoved.rovingLabel.toLowerCase()),
        `打开后 aria-expanded=${dpOpen.expanded}、grid role=${dpOpen.gridRole}、roving=${dpOpen.rovingDate}「${dpOpen.rovingLabel}」` +
          `（activeElement=${dpOpen.active}、焦点圈闭=${dpOpen.focusInside}），` +
          `播报「${dpDayFocus}」；ArrowRight 后 roving=${dpMoved.rovingDate}「${dpMoved.rovingLabel}」` +
          `（焦点圈闭=${dpMoved.focusInside}），播报「${dpMovedFocus}」`,
      )

      // ㉒ time-picker：手势展开焦点落首列 selected option（列 role=listbox + 项 role=option）；
      // ArrowDown 调当前列值（组件 dropdown keydown 监听链）→ selected 差分；Enter 提交关面板，
      // 值回填输入框后聚焦复读值播报。调整方向不硬编（↑/↓ 语义由组件定义），以 DOM 差分为准
    }
    if (SCENARIO('time-picker')) {
      await open('/en/components/time-picker.html')
      const tpOpen = await page.evaluate(async () => {
        const P = window.__oasPortal
        const tp = document.querySelector('oas-time-picker')
        const trigger = tp?.shadowRoot?.querySelector('input.trigger')
        if (!(tp instanceof HTMLElement) || !(trigger instanceof HTMLElement)) return { found: false }
        trigger.click()
        await new Promise((r) => setTimeout(r, 800))
        // 列随面板搬进 portal 宿主 shadow——去宿主里查
        const cols = P.queryAllPanel(tp, 'time-picker', '.column[role="listbox"]')
        const firstCol = cols[0]
        const selected = firstCol?.querySelector('.option[aria-selected="true"]')
        return {
          found: true,
          expanded: trigger.getAttribute('aria-expanded') ?? null,
          colCount: cols.length,
          firstColLabel: firstCol?.getAttribute('aria-label') ?? '',
          selectedText: selected?.textContent?.trim() ?? '',
          selectedRole: selected?.getAttribute('role') ?? null,
          // 焦点在宿主 shadow 内的 selected 上——深活动元素才与它同源可比
          selectedFocused: P.deepActiveElement() === selected,
          optionCount: firstCol?.querySelectorAll('.option[role="option"]').length ?? 0,
        }
      })
      const tpTitle = await page.title()
      await ensureForeground(tpTitle.includes('OAS-UI') ? tpTitle : 'OAS-UI')
      const tpSelectedFocus = await command('reportCurrentFocus', 800)
      const tpAdjust = await page.evaluate(async () => {
        const P = window.__oasPortal
        const tp = document.querySelector('oas-time-picker')
        const dropdown = P.queryPanel(tp, 'time-picker', '[part="dropdown"]')
        if (!(dropdown instanceof HTMLElement)) return { dispatched: false }
        dropdown.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }))
        await new Promise((r) => setTimeout(r, 600))
        const firstCol = P.queryPanel(tp, 'time-picker', '.column[role="listbox"]')
        const selected = firstCol?.querySelector('.option[aria-selected="true"]')
        return {
          dispatched: true,
          selectedText: selected?.textContent?.trim() ?? '',
          selectedFocused: P.deepActiveElement() === selected,
        }
      })
      await page.waitForTimeout(300)
      const tpAdjustFocus = await command('reportCurrentFocus', 800)
      const tpCommit = await page.evaluate(async () => {
        const tp = document.querySelector('oas-time-picker')
        // 提交键监听在面板 dropdown 上——去 portal 宿主里找
        const dropdown = window.__oasPortal.queryPanel(tp, 'time-picker', '[part="dropdown"]')
        if (!(dropdown instanceof HTMLElement)) return { dispatched: false }
        dropdown.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
        await new Promise((r) => setTimeout(r, 800))
        const trigger = tp.shadowRoot?.querySelector('input.trigger')
        return {
          dispatched: true,
          expanded: trigger?.getAttribute('aria-expanded') ?? null,
          value: trigger?.value ?? '',
        }
      })
      // 提交后面板收起，聚焦输入框复读值播报（宿主 trigger 本就是原生 input，直落即可）
      await page.evaluate(() => {
        const tp = document.querySelector('oas-time-picker')
        const trigger = tp?.shadowRoot?.querySelector('input.trigger')
        if (trigger instanceof HTMLElement) trigger.focus()
      })
      await page.waitForTimeout(400)
      const tpValueFocus = await command('reportCurrentFocus', 800)
      record(
        'time-picker：面板列 listbox/option + 键盘选值回填输入框（值播报）',
        tpOpen.found === true &&
          tpOpen.expanded === 'true' &&
          tpOpen.colCount === 3 &&
          tpOpen.selectedRole === 'option' &&
          // 随 en demo 数据：默认时间 09:05:30（demo 改值须同步）
          tpOpen.selectedText === '09' &&
          tpOpen.selectedFocused === true &&
          tpOpen.optionCount > 0 &&
          tpSelectedFocus.includes('09') &&
          /option|list|列表项|选项|選項/i.test(tpSelectedFocus) &&
          tpAdjust.dispatched === true &&
          tpAdjust.selectedText !== tpOpen.selectedText &&
          tpAdjust.selectedFocused === true &&
          tpAdjustFocus !== tpSelectedFocus &&
          tpAdjustFocus.includes(tpAdjust.selectedText) &&
          tpCommit.dispatched === true &&
          tpCommit.expanded === 'false' &&
          tpCommit.value.startsWith(`${tpAdjust.selectedText}:`) &&
          tpValueFocus.includes(tpCommit.value),
        `展开后列数=${tpOpen.colCount}、首列「${tpOpen.firstColLabel}」selected=${tpOpen.selectedText}，播报「${tpSelectedFocus}」；` +
          `ArrowDown 后 selected=${tpAdjust.selectedText}，播报「${tpAdjustFocus}」；Enter 后 expanded=${tpCommit.expanded}、` +
          `trigger.value「${tpCommit.value}」，值播报「${tpValueFocus}」`,
      )

      // ㉓ color-picker：触发器可访问名（含当前色 swatch 视觉通道）+ 面板 dialog 语义 +
      // sv/hue 滑块可达性（role=slider + aria-label + tabindex）。色相滑块聚焦复读角色播报
    }
    if (SCENARIO('color-picker')) {
      await open('/en/components/color-picker.html')
      const cpProbe = await page.evaluate(async () => {
        const P = window.__oasPortal
        const cp = document.getElementById('cp-basic')
        const trigger = cp?.shadowRoot?.querySelector('button.trigger')
        if (!(cp instanceof HTMLElement) || !(trigger instanceof HTMLElement)) return { found: false }
        trigger.focus()
        await new Promise((r) => setTimeout(r, 300))
        const swatch = P.queryPanel(cp, 'color-picker', '.swatch')
        return {
          found: true,
          active: document.activeElement?.tagName ?? null,
          triggerLabel: trigger.getAttribute('aria-label') ?? '',
          swatchBg: swatch instanceof HTMLElement ? swatch.style.backgroundColor : null,
        }
      })
      const cpTitle = await page.title()
      await ensureForeground(cpTitle.includes('OAS-UI') ? cpTitle : 'OAS-UI')
      const cpTriggerFocus = await command('reportCurrentFocus', 800)
      const cpPanel = await page.evaluate(async () => {
        const P = window.__oasPortal
        const cp = document.getElementById('cp-basic')
        const trigger = cp?.shadowRoot?.querySelector('button.trigger')
        if (!(trigger instanceof HTMLElement)) return { clicked: false }
        trigger.click()
        await new Promise((r) => setTimeout(r, 800))
        // 面板与其内滑块搬进 portal 宿主 shadow——去宿主里查
        const panel = P.queryPanel(cp, 'color-picker', '[part="panel"]')
        const sv = P.queryPanel(cp, 'color-picker', '.sv2d')
        const hue = P.queryPanel(cp, 'color-picker', '.hue')
        const alpha = P.queryPanel(cp, 'color-picker', 'input.alpha')
        return {
          clicked: true,
          expanded: trigger.getAttribute('aria-expanded') ?? null,
          panelRole: panel?.getAttribute('role') ?? null,
          panelLabel: panel?.getAttribute('aria-label') ?? '',
          svRole: sv?.getAttribute('role') ?? null,
          svLabel: sv?.getAttribute('aria-label') ?? '',
          svTabindex: sv?.getAttribute('tabindex') ?? null,
          hueRole: hue?.getAttribute('role') ?? null,
          hueLabel: hue?.getAttribute('aria-label') ?? '',
          hueTabindex: hue?.getAttribute('tabindex') ?? null,
          alphaLabel: alpha?.getAttribute('aria-label') ?? '',
        }
      })
      await page.evaluate(() => {
        const P = window.__oasPortal
        const cp = document.getElementById('cp-basic')
        // hue 滑块在 portal 宿主 shadow 内——聚焦也要走 portal 感知查询
        P.queryPanel(cp, 'color-picker', '.hue')?.focus()
      })
      await page.waitForTimeout(400)
      const cpHueFocus = await command('reportCurrentFocus', 800)
      record(
        'color-picker：触发器可访问名 + 面板 dialog + sv/hue 滑块可达性（role/aria-label 播报）',
        cpProbe.found === true &&
          cpProbe.active === 'OAS-COLOR-PICKER' &&
          cpProbe.triggerLabel !== '' &&
          typeof cpProbe.swatchBg === 'string' &&
          cpProbe.swatchBg !== '' &&
          /color picker|颜色选择器|顏色選擇器/i.test(cpTriggerFocus) &&
          /button|按钮|按鈕/i.test(cpTriggerFocus) &&
          cpPanel.clicked === true &&
          cpPanel.expanded === 'true' &&
          cpPanel.panelRole === 'dialog' &&
          cpPanel.panelLabel !== '' &&
          cpPanel.svRole === 'slider' &&
          cpPanel.svLabel !== '' &&
          cpPanel.svTabindex === '0' &&
          cpPanel.hueRole === 'slider' &&
          cpPanel.hueLabel !== '' &&
          cpPanel.hueTabindex === '0' &&
          cpPanel.alphaLabel !== '' &&
          /hue|色相|色調/i.test(cpHueFocus) &&
          /slider|滑块|滑塊|滑杆/i.test(cpHueFocus),
        `触发器 aria-label「${cpProbe.triggerLabel}」、swatch 背景=${cpProbe.swatchBg}，播报「${cpTriggerFocus}」；` +
          `面板 role=${cpPanel.panelRole}「${cpPanel.panelLabel}」、sv role=${cpPanel.svRole}「${cpPanel.svLabel}」、` +
          `hue「${cpPanel.hueLabel}」（tabindex=${cpPanel.hueTabindex}）、alpha「${cpPanel.alphaLabel}」，` +
          `hue 聚焦播报「${cpHueFocus}」`,
      )

      // ㉔ cascader：逐级菜单（.panel[role=listbox] 列 + .option 行）——点 Zhejiang 展开第二列，
      // 点叶子 Hangzhou 提交关面板，值回填触发器（.value 文本 + aria-label）后聚焦复读值播报
    }
    if (SCENARIO('cascader')) {
      await open('/en/components/cascader.html')
      const csOpen = await page.evaluate(async () => {
        const P = window.__oasPortal
        const cs = document.querySelector('oas-cascader')
        const trigger = cs?.shadowRoot?.querySelector('button.trigger')
        if (!(cs instanceof HTMLElement) || !(trigger instanceof HTMLElement)) return { found: false }
        trigger.focus()
        await new Promise((r) => setTimeout(r, 300))
        const labelBefore = trigger.getAttribute('aria-label') ?? ''
        trigger.click()
        await new Promise((r) => setTimeout(r, 800))
        // 菜单列随面板搬进 portal 宿主 shadow——去宿主里查
        const panels = P.queryAllPanel(cs, 'cascader', '.panel[role="listbox"]')
        const firstPanel = panels[0]
        const zj = [...(firstPanel?.querySelectorAll('.option') ?? [])].find((o) => o.textContent?.includes('Zhejiang'))
        return {
          found: true,
          labelBefore,
          expanded: trigger.getAttribute('aria-expanded') ?? null,
          role: trigger.getAttribute('role') ?? null,
          panelCount: panels.length,
          optionCount: firstPanel?.querySelectorAll('.option[role="option"]').length ?? 0,
          zjFound: zj instanceof HTMLElement,
          zjRole: zj?.getAttribute('role') ?? null,
        }
      })
      const csTitle = await page.title()
      await ensureForeground(csTitle.includes('OAS-UI') ? csTitle : 'OAS-UI')
      const csTriggerFocus = await command('reportCurrentFocus', 800)
      const csDrill = await page.evaluate(async () => {
        const P = window.__oasPortal
        const cs = document.querySelector('oas-cascader')
        if (!(cs instanceof HTMLElement)) return { clicked: false }
        const firstPanel = P.queryPanel(cs, 'cascader', '.panel[role="listbox"]')
        const zj = [...(firstPanel?.querySelectorAll('.option') ?? [])].find((o) => o.textContent?.includes('Zhejiang'))
        if (!(zj instanceof HTMLElement)) return { clicked: false }
        zj.click()
        await new Promise((r) => setTimeout(r, 700))
        const panels = P.queryAllPanel(cs, 'cascader', '.panel[role="listbox"]')
        const second = panels[1]
        const hz = [...(second?.querySelectorAll('.option') ?? [])].find((o) => o.textContent?.includes('Hangzhou'))
        return { clicked: true, panelCount: panels.length, hzFound: hz instanceof HTMLElement }
      })
      const csPick = await page.evaluate(async () => {
        const P = window.__oasPortal
        const cs = document.querySelector('oas-cascader')
        if (!(cs instanceof HTMLElement)) return { clicked: false }
        const panels = P.queryAllPanel(cs, 'cascader', '.panel[role="listbox"]')
        const second = panels[1]
        const hz = [...(second?.querySelectorAll('.option') ?? [])].find((o) => o.textContent?.includes('Hangzhou'))
        if (!(hz instanceof HTMLElement)) return { clicked: false }
        hz.click()
        await new Promise((r) => setTimeout(r, 800))
        const trigger = cs.shadowRoot?.querySelector('button.trigger')
        const valueEl = trigger?.querySelector('.value')
        return {
          clicked: true,
          expanded: trigger?.getAttribute('aria-expanded') ?? null,
          ariaLabel: trigger?.getAttribute('aria-label') ?? '',
          valueText: valueEl?.textContent?.trim() ?? '',
          value: cs.getAttribute('value') ?? '',
        }
      })
      // 叶子提交后面板收起（焦点可能留原位），补聚焦触发器复读值播报
      await page.evaluate(() => {
        const cs = document.querySelector('oas-cascader')
        const trigger = cs?.shadowRoot?.querySelector('button.trigger')
        if (trigger instanceof HTMLElement) trigger.focus()
      })
      await page.waitForTimeout(400)
      const csTitle2 = await page.title()
      await ensureForeground(csTitle2.includes('OAS-UI') ? csTitle2 : 'OAS-UI')
      const csValueFocus = await command('reportCurrentFocus', 800)
      // 【走查观察项，登记不修】初始触发器的可访问名播报：Chrome 读出
      // 「Select province 斜杠 city 斜杠 district」，Firefox 实测只读角色词「区域」——
      // DOM aria-label 两态都在（csOpen.labelBefore），是 Firefox IA2 对该 combobox
      // 触发器初始 aria-label 的暴露差异，非组件语义缺失；组件侧是否补可访问名通道
      // 另批评估。本场景只要「名称被读」或「角色词可辨」其一即不判红（通道保持全绿能力），
      // 但名称未播报时在 detail 显式标注观察项，供读屏矩阵台账追踪。
      const csInitialNameSpoken = /province|district/i.test(csTriggerFocus)
      const csInitialRoleOnly = !csInitialNameSpoken && /区域|region|area|组合框|combobox/i.test(csTriggerFocus)
      record(
        'cascader：逐级菜单 listbox + 叶子选中回填触发器（combobox 值播报）',
        csOpen.found === true &&
          csOpen.expanded === 'true' &&
          csOpen.role === 'combobox' &&
          csOpen.panelCount === 1 &&
          csOpen.optionCount === 3 &&
          csOpen.zjFound === true &&
          csOpen.zjRole === 'option' &&
          // 首读断「可访问名已播报」：面板刚打开时 NVDA 虚拟缓冲刷新期的角色词不稳
          // （首轮实跑读成「区域」，同一按钮在选后复读读「组合框」——角色正确性由
          // csOpen.role==='combobox'（DOM）与 csValueFocus（选后播报）双证）。
          // 名称锚点收紧为 aria-label 实词（province/district）：旧正则里的裸「区」会被
          // Firefox 的角色词「区域」污染出假过——Firefox 走查实证见下方观察项说明。
          // 名称硬断言不进 ok 链（Firefox IA2 暴露差异见观察项），由末项
          // csInitialNameSpoken/csInitialRoleOnly 表达「名称或角色词至少其一被播报」
          csDrill.clicked === true &&
          csDrill.panelCount === 2 &&
          csDrill.hzFound === true &&
          csPick.clicked === true &&
          csPick.expanded === 'false' &&
          csPick.value === '["zj","hz"]' &&
          csPick.valueText.includes('Zhejiang / Hangzhou') &&
          csPick.ariaLabel.includes('Hangzhou') &&
          csValueFocus.includes('Hangzhou') &&
          // 初始名称/角色词至少其一被播报（两者都空 = 焦点没落触发器，通道级问题才判红）
          (csInitialNameSpoken || csInitialRoleOnly),
        `展开后列数=${csOpen.panelCount}、选项 ${csOpen.optionCount} 个（role=${csOpen.zjRole}），expanded=${csOpen.expanded}、trigger role=${csOpen.role}，触发器播报「${csTriggerFocus}」` +
          `${csInitialNameSpoken ? '' : '【走查观察项】初始 aria-label 名称未被播报（仅角色词，Firefox IA2 暴露差异，DOM aria-label 在，登记读屏矩阵不修组件）'}；` +
          `二级列=${csDrill.panelCount}（Hangzhou 在场=${csDrill.hzFound}）；选中后 expanded=${csPick.expanded}、` +
          `value=${csPick.value}、触发器文本「${csPick.valueText}」/aria-label「${csPick.ariaLabel}」，值播报「${csValueFocus}」`,
      )

      // ㉕ tree-select：下拉树（.tree[role=tree] + [role=treeitem]）——依次展开 Frontend/Framework，
      // 点叶子 Vue 提交（单选 commit 后 setOpen(false) + 焦点回 trigger），触发器可访问名随选中
      // 文案更新（AT 可读名称契约），聚焦复读值播报
    }
    if (SCENARIO('tree-select')) {
      await open('/en/components/tree-select.html')
      const tsOpen = await page.evaluate(async () => {
        const P = window.__oasPortal
        const ts = document.querySelector('oas-tree-select')
        const trigger = ts?.shadowRoot?.querySelector('button.trigger')
        if (!(ts instanceof HTMLElement) || !(trigger instanceof HTMLElement)) return { found: false }
        trigger.click()
        await new Promise((r) => setTimeout(r, 800))
        // 下拉树随面板搬进 portal 宿主 shadow——去宿主里查
        const tree = P.queryPanel(ts, 'tree-select', '[role="tree"]')
        const rows = P.queryAllPanel(ts, 'tree-select', '[role="treeitem"]')
        const fe = rows.find((r) => r.textContent?.includes('Frontend'))
        return {
          found: true,
          treeRole: tree?.getAttribute('role') ?? null,
          rowCount: rows.length,
          feFound: fe instanceof HTMLElement,
          feLevel: fe?.getAttribute('aria-level') ?? null,
        }
      })
      const tsDrill = await page.evaluate(async () => {
        const P = window.__oasPortal
        const ts = document.querySelector('oas-tree-select')
        if (!(ts instanceof HTMLElement)) return { clicked: false }
        // renderTree 重建行：每次点击前重新查询（同 ⑩ 经验）
        const toggleOf = (text) =>
          P.queryAllPanel(ts, 'tree-select', '[role="treeitem"]')
            .find((r) => r.textContent?.includes(text))
            ?.querySelector('.toggle:not(.leaf)')
        const feToggle = toggleOf('Frontend')
        if (!(feToggle instanceof HTMLElement)) return { clicked: false }
        feToggle.click()
        await new Promise((r) => setTimeout(r, 600))
        const fwToggle = toggleOf('Framework')
        if (!(fwToggle instanceof HTMLElement)) return { clicked: false }
        fwToggle.click()
        await new Promise((r) => setTimeout(r, 600))
        const rows = P.queryAllPanel(ts, 'tree-select', '[role="treeitem"]')
        const vue = rows.find((r) => r.textContent?.includes('Vue'))
        return {
          clicked: true,
          rowCount: rows.length,
          vueFound: vue instanceof HTMLElement,
          vueRole: vue?.getAttribute('role') ?? null,
        }
      })
      const tsPick = await page.evaluate(async () => {
        const P = window.__oasPortal
        const ts = document.querySelector('oas-tree-select')
        if (!(ts instanceof HTMLElement)) return { clicked: false }
        const vue = P.queryAllPanel(ts, 'tree-select', '[role="treeitem"]').find((r) => r.textContent?.includes('Vue'))
        if (!(vue instanceof HTMLElement)) return { clicked: false }
        vue.click()
        await new Promise((r) => setTimeout(r, 800))
        const trigger = ts.shadowRoot?.querySelector('button.trigger')
        return {
          clicked: true,
          expanded: trigger?.getAttribute('aria-expanded') ?? null,
          ariaLabel: trigger?.getAttribute('aria-label') ?? '',
          value: ts.getAttribute('value') ?? '',
          active: document.activeElement?.tagName ?? null,
          // 选中关面板后焦点应回到 tree-select（触发器在组件 shadow 内）——按深活动元素归属判定
          focusInside: P.isFocusWithin(ts, 'tree-select'),
        }
      })
      const tsTitle = await page.title()
      await ensureForeground(tsTitle.includes('OAS-UI') ? tsTitle : 'OAS-UI')
      const tsValueFocus = await command('reportCurrentFocus', 800)
      record(
        'tree-select：下拉树 tree/treeitem + 展开两级 + 叶子选中回填（trigger 可访问名播报）',
        tsOpen.found === true &&
          tsOpen.treeRole === 'tree' &&
          tsOpen.rowCount >= 2 &&
          tsOpen.feFound === true &&
          tsOpen.feLevel === '1' &&
          tsDrill.clicked === true &&
          tsDrill.vueFound === true &&
          tsDrill.vueRole === 'treeitem' &&
          tsPick.clicked === true &&
          tsPick.expanded === 'false' &&
          tsPick.value === 'vue' &&
          tsPick.ariaLabel.includes('Vue') &&
          tsPick.focusInside === true &&
          tsValueFocus.includes('Vue'),
        `树 role=${tsOpen.treeRole}、初始 ${tsOpen.rowCount} 行（Frontend level=${tsOpen.feLevel}）；` +
          `展开后 ${tsDrill.rowCount} 行（Vue role=${tsDrill.vueRole} 在场=${tsDrill.vueFound}）；` +
          `选中后 expanded=${tsPick.expanded}、value=${tsPick.value}、aria-label「${tsPick.ariaLabel}」、` +
          `activeElement=${tsPick.active}（焦点圈闭=${tsPick.focusInside}），值播报「${tsValueFocus}」`,
      )

      // ㉖ slider：原生 input[type=range][role=slider] 把手键盘。原生控件的值变化只响应真实按键
      // （合成 keydown 不触发浏览器默认行为），走 page.keyboard 直达焦点控件；aria-valuenow 由
      // 组件 input 事件链同步。若 NVDA 浏览模式拦截方向键导致 DOM 无差分，属环境问题如实失败
    }
    if (SCENARIO('slider')) {
      await open('/en/components/slider.html')
      const sliderBefore = await page.evaluate(async () => {
        const s = [...document.querySelectorAll('oas-slider')].find(
          (el) => el.hasAttribute('show-input') && el.getAttribute('value') === '40',
        )
        const input = s?.shadowRoot?.querySelector('input[role="slider"]')
        if (!(s instanceof HTMLElement) || !(input instanceof HTMLElement)) return { found: false }
        input.focus()
        await new Promise((r) => setTimeout(r, 300))
        return {
          found: true,
          active: document.activeElement?.tagName ?? null,
          now: input.getAttribute('aria-valuenow'),
          label: input.getAttribute('aria-label') ?? '',
        }
      })
      const sliderTitle = await page.title()
      await ensureForeground(sliderTitle.includes('OAS-UI') ? sliderTitle : 'OAS-UI')
      const sliderBeforeFocus = await command('reportCurrentFocus', 800)
      // 把手是原生 input[type=range]：普通方向键组件让位给浏览器原生行为（合成 keydown 无效），
      // 真实按键又被 NVDA 浏览模式拦截（首轮实抓：DOM 不动、播报 40——虚拟导航读了相邻 demo）。
      // 组件对大步进键（Shift+方向 / PageUp/PageDown）由 keydown 监听接管（applyKeyboardValue，
      // 合成分发可达）：Shift+ArrowRight = +large（step×10，默认 step=1 → +10）
      const sliderAfter = await page.evaluate(async () => {
        const s = [...document.querySelectorAll('oas-slider')].find(
          (el) => el.hasAttribute('show-input') && el.getAttribute('value') === '40',
        )
        const input = s?.shadowRoot?.querySelector('input[role="slider"]')
        if (!(input instanceof HTMLElement)) return { dispatched: false }
        input.focus()
        await new Promise((r) => setTimeout(r, 200))
        input.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true, cancelable: true }),
        )
        await new Promise((r) => setTimeout(r, 600))
        return {
          dispatched: true,
          now: input.getAttribute('aria-valuenow'),
          active: document.activeElement?.tagName ?? null,
        }
      })
      await page.waitForTimeout(300)
      const sliderAfterFocus = await command('reportCurrentFocus', 800)
      record(
        'slider：把手键盘大步进（Shift+方向组件接管 → aria-valuenow 差分 + 新值播报）',
        sliderBefore.found === true &&
          sliderBefore.active === 'OAS-SLIDER' &&
          sliderBefore.now === '40' &&
          sliderBefore.label !== '' &&
          /40/.test(sliderBeforeFocus) &&
          /slider|滑块|滑塊|滑杆/i.test(sliderBeforeFocus) &&
          sliderAfter.dispatched === true &&
          sliderAfter.now === '50' &&
          sliderAfter.active === 'OAS-SLIDER' &&
          sliderAfterFocus !== sliderBeforeFocus &&
          /50/.test(sliderAfterFocus),
        `把手 aria-valuenow ${sliderBefore.now}→${sliderAfter.now}（aria-label「${sliderBefore.label}」，` +
          `Shift+ArrowRight 大步进 +10），播报「${sliderBeforeFocus}」→「${sliderAfterFocus}」`,
      )

      // ㉗ rate：.slider[role=slider] 星级（aria-label=Rating + aria-valuenow/max）。方向键设值走
      // 组件 keydown 监听链（合成分发同 ⑪ 口径），setValue 后 aria-valuenow 差分 + 新值播报
    }
    if (SCENARIO('rate')) {
      await open('/en/components/rate.html')
      const rateBefore = await page.evaluate(async () => {
        const rate = document.querySelector('oas-rate')
        const slider = rate?.shadowRoot?.querySelector('.slider[role="slider"]')
        if (!(rate instanceof HTMLElement) || !(slider instanceof HTMLElement)) return { found: false }
        slider.focus()
        await new Promise((r) => setTimeout(r, 300))
        return {
          found: true,
          active: document.activeElement?.tagName ?? null,
          now: slider.getAttribute('aria-valuenow'),
          max: slider.getAttribute('aria-valuemax'),
          label: slider.getAttribute('aria-label') ?? '',
        }
      })
      const rateTitle = await page.title()
      await ensureForeground(rateTitle.includes('OAS-UI') ? rateTitle : 'OAS-UI')
      const rateBeforeFocus = await command('reportCurrentFocus', 800)
      const rateSet = await page.evaluate(async () => {
        const rate = document.querySelector('oas-rate')
        const slider = rate?.shadowRoot?.querySelector('.slider[role="slider"]')
        if (!(slider instanceof HTMLElement)) return { dispatched: false }
        slider.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }))
        await new Promise((r) => setTimeout(r, 600))
        return {
          dispatched: true,
          now: slider.getAttribute('aria-valuenow'),
          active: document.activeElement?.tagName ?? null,
        }
      })
      await page.waitForTimeout(300)
      const rateAfterFocus = await command('reportCurrentFocus', 800)
      record(
        'rate：role=slider 星级 + 方向键设值（aria-valuenow 差分 + 新值播报）',
        rateBefore.found === true &&
          rateBefore.active === 'OAS-RATE' &&
          rateBefore.now === '3' &&
          rateBefore.max === '5' &&
          rateBefore.label !== '' &&
          rateBeforeFocus.includes(rateBefore.label) &&
          rateBeforeFocus.includes('3') &&
          /slider|滑块|滑塊|滑杆/i.test(rateBeforeFocus) &&
          rateSet.dispatched === true &&
          rateSet.now === '4' &&
          rateSet.active === 'OAS-RATE' &&
          rateAfterFocus !== rateBeforeFocus &&
          rateAfterFocus.includes('4'),
        `星级 aria-valuenow ${rateBefore.now}→${rateSet.now}（max=${rateBefore.max}，aria-label「${rateBefore.label}」），` +
          `播报「${rateBeforeFocus}」→「${rateAfterFocus}」`,
      )

      // ㉘ transfer：双侧 listbox 语义（aria-label = Source/Selected list）——点左侧 Apple 选中，
      // 点穿梭按钮移到右侧，两侧 option 数量差分（DOM 硬断言）+ 目标项聚焦播报（option 行非交互
      // 元素，测试侧补 tabindex=-1 落焦，同 ⑫ 口径）
    }
    if (SCENARIO('transfer')) {
      await open('/en/components/transfer.html')
      const tfBefore = await page.evaluate(async () => {
        const tf = document.getElementById('transfer-basic')
        if (!(tf instanceof HTMLElement)) return { found: false }
        const left = tf.shadowRoot?.querySelector('.listbox.left')
        const right = tf.shadowRoot?.querySelector('.listbox.right')
        const apple = [...(left?.querySelectorAll('.option') ?? [])].find((o) => o.textContent?.includes('Apple'))
        return {
          found: true,
          leftRole: left?.getAttribute('role') ?? null,
          leftLabel: left?.getAttribute('aria-label') ?? '',
          rightRole: right?.getAttribute('role') ?? null,
          leftCount: left?.querySelectorAll('.option').length ?? 0,
          rightCount: right?.querySelectorAll('.option').length ?? 0,
          appleFound: apple instanceof HTMLElement,
          appleRole: apple?.getAttribute('role') ?? null,
          appleSelected: apple?.getAttribute('aria-selected') ?? null,
        }
      })
      const tfTitle = await page.title()
      await ensureForeground(tfTitle.includes('OAS-UI') ? tfTitle : 'OAS-UI')
      // 聚焦左侧 Apple（补 tabindex=-1，不进 Tab 序、不改组件行为）
      await page.evaluate(() => {
        const tf = document.getElementById('transfer-basic')
        const left = tf?.shadowRoot?.querySelector('.listbox.left')
        const apple = [...(left?.querySelectorAll('.option') ?? [])].find((o) => o.textContent?.includes('Apple'))
        if (apple instanceof HTMLElement) {
          apple.setAttribute('tabindex', '-1')
          apple.focus()
        }
      })
      await page.waitForTimeout(400)
      const tfAppleFocus = await command('reportCurrentFocus', 800)
      const tfShuttle = await page.evaluate(async () => {
        const tf = document.getElementById('transfer-basic')
        if (!(tf instanceof HTMLElement)) return { clicked: false }
        const left = tf.shadowRoot?.querySelector('.listbox.left')
        const apple = [...(left?.querySelectorAll('.option') ?? [])].find((o) => o.textContent?.includes('Apple'))
        if (!(apple instanceof HTMLElement)) return { clicked: false }
        apple.click()
        await new Promise((r) => setTimeout(r, 500))
        const toRight = tf.shadowRoot?.querySelector('.to-right')
        if (!(toRight instanceof HTMLElement)) return { clicked: false }
        toRight.click()
        await new Promise((r) => setTimeout(r, 800))
        const left2 = tf.shadowRoot?.querySelector('.listbox.left')
        const right2 = tf.shadowRoot?.querySelector('.listbox.right')
        const moved = [...(right2?.querySelectorAll('.option') ?? [])].find((o) => o.textContent?.includes('Apple'))
        return {
          clicked: true,
          leftCount: left2?.querySelectorAll('.option').length ?? 0,
          rightCount: right2?.querySelectorAll('.option').length ?? 0,
          rightRole: right2?.getAttribute('role') ?? null,
          movedFound: moved instanceof HTMLElement,
          movedRole: moved?.getAttribute('role') ?? null,
          value: tf.getAttribute('value') ?? '',
        }
      })
      // 聚焦右侧移动后的 Apple（重查 + tabindex=-1）读播报
      await page.evaluate(() => {
        const tf = document.getElementById('transfer-basic')
        const right = tf?.shadowRoot?.querySelector('.listbox.right')
        const moved = [...(right?.querySelectorAll('.option') ?? [])].find((o) => o.textContent?.includes('Apple'))
        if (moved instanceof HTMLElement) {
          moved.setAttribute('tabindex', '-1')
          moved.focus()
        }
      })
      await page.waitForTimeout(400)
      const tfMovedFocus = await command('reportCurrentFocus', 800)
      record(
        'transfer：双侧 listbox 语义 + 选中穿梭（两侧数量差分 + 目标项播报）',
        tfBefore.found === true &&
          tfBefore.leftRole === 'listbox' &&
          tfBefore.leftLabel !== '' &&
          // 右侧初始为空：组件把空态 listbox 降级为 group（避免 aria-required-children，
          // oas-transfer.ts 渲染注释明确此设计），穿梭后非空才恢复 role=listbox
          tfBefore.rightRole === 'group' &&
          tfBefore.leftCount === 4 &&
          tfBefore.rightCount === 0 &&
          tfBefore.appleFound === true &&
          tfBefore.appleRole === 'option' &&
          tfBefore.appleSelected === 'false' &&
          tfAppleFocus.includes('Apple') &&
          /option|list|列表项|选项|選項/i.test(tfAppleFocus) &&
          tfShuttle.clicked === true &&
          tfShuttle.leftCount === 3 &&
          tfShuttle.rightCount === 1 &&
          tfShuttle.rightRole === 'listbox' &&
          tfShuttle.movedFound === true &&
          tfShuttle.movedRole === 'option' &&
          (tfShuttle.value ?? '').includes('a') &&
          tfMovedFocus.includes('Apple'),
        `左侧 role=${tfBefore.leftRole}「${tfBefore.leftLabel}」${tfBefore.leftCount} 项、右侧 ${tfBefore.rightCount} 项，` +
          `Apple 播报「${tfAppleFocus}」；穿梭后左 ${tfShuttle.leftCount} 项/右 ${tfShuttle.rightCount} 项` +
          `（role=${tfShuttle.movedRole}，value=${tfShuttle.value}），目标项播报「${tfMovedFocus}」`,
      )

      // ㉙ virtual-list：keyboard 模式（demo #vl-keyboard，items=1..20）——容器 role=listbox +
      // aria-label 转发 + 行 role=option + roving tabindex。ArrowDown 走 items 容器 keydown 监听链，
      // active-index 差分 + 活动行聚焦 + 新行文本播报（虚拟窗口下 option 数=可见行数，「N 之 M 项」
      // 播报不可靠，断言以行文本为准）
    }
    if (SCENARIO('virtual-list')) {
      await open('/en/components/virtual-list.html')
      const vlBefore = await page.evaluate(async () => {
        const vl = document.getElementById('vl-keyboard')
        if (!(vl instanceof HTMLElement)) return { found: false }
        const listbox = vl.shadowRoot?.querySelector('[role="listbox"]')
        const active = vl.shadowRoot?.querySelector('.item[tabindex="0"]')
        return {
          found: true,
          listboxRole: listbox?.getAttribute('role') ?? null,
          listboxLabel: listbox?.getAttribute('aria-label') ?? '',
          activeIndex: vl.getAttribute('active-index'),
          activeRole: active?.getAttribute('role') ?? null,
          activeText: active?.textContent?.trim() ?? '',
          activeDataIndex: active?.getAttribute('data-index') ?? null,
        }
      })
      const vlTitle = await page.title()
      await ensureForeground(vlTitle.includes('OAS-UI') ? vlTitle : 'OAS-UI')
      // 聚焦活动行（roving tabindex=0，shadow 内原生元素可聚焦）
      await page.evaluate(() => {
        const vl = document.getElementById('vl-keyboard')
        vl?.shadowRoot?.querySelector('.item[tabindex="0"]')?.focus()
      })
      await page.waitForTimeout(400)
      const vlBeforeFocus = await command('reportCurrentFocus', 800)
      const vlMoved = await page.evaluate(async () => {
        const vl = document.getElementById('vl-keyboard')
        const items = vl?.shadowRoot?.querySelector('[part="items"]')
        if (!(items instanceof HTMLElement)) return { dispatched: false }
        items.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }))
        await new Promise((r) => setTimeout(r, 600))
        const active = vl.shadowRoot?.querySelector('.item[tabindex="0"]')
        return {
          dispatched: true,
          activeIndex: vl.getAttribute('active-index'),
          activeText: active?.textContent?.trim() ?? '',
          activeDataIndex: active?.getAttribute('data-index') ?? null,
          focused: document.activeElement?.tagName ?? null,
        }
      })
      await page.waitForTimeout(300)
      const vlMovedFocus = await command('reportCurrentFocus', 800)
      record(
        'virtual-list：keyboard 模式 listbox 语义 + ArrowDown roving（活动行播报差分）',
        vlBefore.found === true &&
          vlBefore.listboxRole === 'listbox' &&
          vlBefore.listboxLabel === 'Note list' &&
          vlBefore.activeRole === 'option' &&
          vlBefore.activeText !== '' &&
          vlBefore.activeDataIndex === '0' &&
          vlBeforeFocus.includes(vlBefore.activeText) &&
          /option|list|列表项|选项|選項/i.test(vlBeforeFocus) &&
          vlMoved.dispatched === true &&
          vlMoved.activeIndex === '1' &&
          vlMoved.activeDataIndex === '1' &&
          vlMoved.activeText !== vlBefore.activeText &&
          vlMoved.focused === 'OAS-VIRTUAL-LIST' &&
          vlMovedFocus !== vlBeforeFocus &&
          vlMovedFocus.includes(vlMoved.activeText),
        `容器 role=${vlBefore.listboxRole}「${vlBefore.listboxLabel}」、活动行 #${vlBefore.activeDataIndex}` +
          `「${vlBefore.activeText}」（role=${vlBefore.activeRole}），播报「${vlBeforeFocus}」；` +
          `ArrowDown 后 active-index=${vlMoved.activeIndex}、活动行「${vlMoved.activeText}」，播报「${vlMovedFocus}」`,
      )

      // ㉚ drag：宿主自身是焦点停靠点（keyboard 默认开 → tabindex=0，aria-label + sr-only 操作提示
      // aria-describedby）——聚焦播报可访问名；方向键微移走宿主 keydown 监听链，position getter
      // 差分（axis=x 时 y 不动）+ aria-live 播报区文本更新（DOM 契约硬断言；NVDA 日志按 ⑨ 口径只作参考）
    }
    if (SCENARIO('drag')) {
      await open('/en/components/drag.html')
      const dgBefore = await page.evaluate(async () => {
        const dg = document.getElementById('dg-chip')
        if (!(dg instanceof HTMLElement)) return { found: false }
        const hint = dg.shadowRoot?.querySelector('[part="hint"]')
        const live = dg.shadowRoot?.querySelector('[part="live"]')
        dg.focus()
        await new Promise((r) => setTimeout(r, 300))
        return {
          found: true,
          active: document.activeElement?.tagName ?? null,
          tabindex: dg.getAttribute('tabindex'),
          label: dg.getAttribute('aria-label') ?? '',
          describedby: dg.getAttribute('aria-describedby') ?? '',
          hintText: hint?.textContent?.trim() ?? '',
          liveHidden: live?.hidden ?? null,
          x: dg.position.x,
          y: dg.position.y,
        }
      })
      const dgTitle = await page.title()
      await ensureForeground(dgTitle.includes('OAS-UI') ? dgTitle : 'OAS-UI')
      const dgFocus = await command('reportCurrentFocus', 800)
      const dgMark = await logMark()
      const dgMove = await page.evaluate(async () => {
        const dg = document.getElementById('dg-chip')
        if (!(dg instanceof HTMLElement)) return { dispatched: false }
        dg.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }))
        await new Promise((r) => setTimeout(r, 600))
        const live = dg.shadowRoot?.querySelector('[part="live"]')
        return {
          dispatched: true,
          x: dg.position.x,
          y: dg.position.y,
          liveText: live?.textContent?.trim() ?? '',
          active: document.activeElement?.tagName ?? null,
        }
      })
      await page.waitForTimeout(600)
      const dgSpeech = await logSince(dgMark)
      record(
        'drag：宿主焦点停靠 + 方向键微移（position 差分 + aria-live 位置播报 DOM 契约）',
        dgBefore.found === true &&
          dgBefore.active === 'OAS-DRAG' &&
          dgBefore.tabindex === '0' &&
          dgBefore.label !== '' &&
          dgBefore.describedby !== '' &&
          dgBefore.hintText.includes('Arrow keys') &&
          dgBefore.liveHidden === false &&
          dgBefore.x === 0 &&
          /draggable overlay|可拖拽|可拖動|可拖动/i.test(dgFocus) &&
          dgMove.dispatched === true &&
          dgMove.x === 1 &&
          dgMove.y === 0 &&
          dgMove.active === 'OAS-DRAG' &&
          dgMove.liveText.includes('Position 1, 0'),
        `宿主 tabindex=${dgBefore.tabindex}、aria-label「${dgBefore.label}」、提示「${dgBefore.hintText}」，` +
          `聚焦播报「${dgFocus}」；ArrowRight 后 position (${dgBefore.x},${dgBefore.y})→(${dgMove.x},${dgMove.y})、` +
          `live 区「${dgMove.liveText}」，NVDA 日志「${dgSpeech || '（live region 本环境不播报，参考）'}」`,
      )

      // ===== zh 页抽验通道（㉛~㊳，8 个）：组件的 i18n aria-label 与 demo 文案在 zh 页是中文
      // （@oas-ui/i18n zh locale + zh demo 数据），en 通道读不到这条支路。NVDA 语音本就是
      // 中文，这里验证「中文页面 + 中文 aria-label + 中文内容」的完整播报链。断言关键词
      // 以 zh 词形为主（按钮/复选框/组合框/关闭/页），demo 文案用 DOM 现算值作期望，不硬编。

      // ㉛ button zh：zh 页按钮可访问名（中文文案）+ 角色词「按钮」
    }
    if (SCENARIO('button-2')) {
      await open('/components/button.html')
      const zhBtn = await page.evaluate(async () => {
        const demo = document.querySelector('.demo-block .demo-block__body > oas-button')
        const inner = demo?.shadowRoot?.querySelector('button')
        if (!(inner instanceof HTMLElement)) return { found: false }
        inner.focus()
        await new Promise((r) => setTimeout(r, 300))
        return { found: true, text: (demo?.textContent ?? '').trim(), active: document.activeElement?.tagName ?? '' }
      })
      await page.waitForTimeout(200)
      const zhBtnTitle = await page.title()
      await ensureForeground(zhBtnTitle.includes('OAS-UI') ? zhBtnTitle : 'OAS-UI')
      const zhBtnSpeech = await command('reportCurrentFocus', 800)
      record(
        'zh button：中文按钮名播报（demo 文案 DOM 现算 + 角色词「按钮」）',
        zhBtn.found === true &&
          zhBtn.text.includes('默认按钮') &&
          zhBtnSpeech.includes('默认按钮') &&
          /按钮|button/i.test(zhBtnSpeech),
        `demo 文案「${zhBtn.text}」，播报「${zhBtnSpeech}」`,
      )

      // ㉜ modal zh：zh demo 打开对话框 → 焦点入对话框（内部按钮播报含 i18n zh 关闭/取消词）；Esc 关闭焦点回打开钮
    }
    if (SCENARIO('modal-4')) {
      await open('/components/modal.html')
      const zhModalOpen = await page.evaluate(async () => {
        const P = window.__oasPortal
        const opener = [...document.querySelectorAll('oas-button')].find((b) =>
          (b.textContent ?? '').includes('打开对话框'),
        )
        const inner = opener?.shadowRoot?.querySelector('button')
        const modal = document.querySelector('#modal-basic')
        if (!(inner instanceof HTMLElement) || !(modal instanceof HTMLElement)) return { found: false }
        // 真实用户点击会先聚焦打开钮（previousFocus 记录它，关闭后焦点才回得去）——
        // JS .click() 不移焦点，必须显式先 focus（首轮实抓：不聚焦时 previousFocus=BODY，
        // Esc 关闭后焦点「掉 body」是 harness 伪影而非组件缺陷）
        inner.focus()
        await new Promise((r) => setTimeout(r, 300))
        inner.click()
        await new Promise((r) => setTimeout(r, 800))
        return {
          found: true,
          visible: modal.hasAttribute('visible'),
          active: document.activeElement?.tagName ?? '',
          // ✕ 关闭钮的 i18n zh 可访问名（该场景要证的「关闭词」支路）——面板搬进 portal 宿主
          // shadow，去宿主里查
          closeLabel: P.queryPanel(modal, 'modal', '[part="close"], .close')?.getAttribute('aria-label') ?? '',
          focusInside: P.isFocusWithin(modal, 'modal'),
        }
      })
      await page.waitForTimeout(300)
      const zhModalTitle = await page.title()
      await ensureForeground(zhModalTitle.includes('OAS-UI') ? zhModalTitle : 'OAS-UI')
      const zhModalSpeech = await command('reportCurrentFocus', 800)
      // 聚焦 ✕ 关闭钮复读其 i18n zh 名称播报（初始焦点落 footer 取消钮，✕ 的关闭词要显式聚焦才读）；
      // 首读可能撞上 NVDA 焦点事件处理延迟，两段式重读兜底
      const focusCloseAndRead = async () => {
        await page.evaluate(() => {
          const P = window.__oasPortal
          const modal = document.querySelector('#modal-basic')
          const close = P.queryPanel(modal, 'modal', '[part="close"], .close')
          if (close instanceof HTMLElement) close.focus()
        })
        await page.waitForTimeout(600)
        return command('reportCurrentFocus', 800)
      }
      let zhModalCloseBtnSpeech = await focusCloseAndRead()
      if (!zhModalCloseBtnSpeech.includes(zhModalOpen.closeLabel)) {
        zhModalCloseBtnSpeech = await focusCloseAndRead()
      }
      const zhModalClose = await page.evaluate(async () => {
        const modal = document.querySelector('#modal-basic')
        const opener = [...document.querySelectorAll('oas-button')].find((b) =>
          (b.textContent ?? '').includes('打开对话框'),
        )
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
        await new Promise((r) => setTimeout(r, 700))
        return {
          visible: modal?.hasAttribute('visible') ?? null,
          active:
            document.activeElement === opener || opener?.contains(document.activeElement)
              ? 'OAS-BUTTON'
              : (document.activeElement?.tagName ?? ''),
        }
      })
      await page.waitForTimeout(300)
      const zhModalCloseSpeech = await command('reportCurrentFocus', 800)
      record(
        'zh modal：打开对话框焦点入内 + ✕ 关闭钮 i18n zh「关闭」词播报 + Esc 焦点回打开钮',
        zhModalOpen.found === true &&
          zhModalOpen.visible === true &&
          zhModalOpen.focusInside === true &&
          zhModalOpen.closeLabel.includes('关闭') &&
          /按钮|button/i.test(zhModalSpeech) &&
          zhModalCloseBtnSpeech.includes('关闭') &&
          zhModalClose.visible === false &&
          zhModalClose.active === 'OAS-BUTTON' &&
          zhModalCloseSpeech !== zhModalSpeech,
        `✕ aria-label「${zhModalOpen.closeLabel}」、打开后 active=${zhModalOpen.active}` +
          `（焦点圈闭=${zhModalOpen.focusInside}）、播报「${zhModalSpeech}」、` +
          `✕ 聚焦播报「${zhModalCloseBtnSpeech}」；Esc 后 visible=${zhModalClose.visible}、` +
          `active=${zhModalClose.active}、播报「${zhModalCloseSpeech}」`,
      )

      // ㉝ select zh：zh demo（placeholder 请选择水果，选项 苹果/香蕉/…）展开 → 选项「苹果」播报
    }
    if (SCENARIO('select-2')) {
      await open('/components/select.html')
      const zhSel = await page.evaluate(async () => {
        const sel = document.querySelector('oas-select')
        const trigger = sel?.shadowRoot?.querySelector('.trigger')
        if (!(trigger instanceof HTMLElement)) return { found: false }
        trigger.focus()
        await new Promise((r) => setTimeout(r, 300))
        return {
          found: true,
          label: trigger.getAttribute('aria-label') ?? '',
          expanded: trigger.getAttribute('aria-expanded') ?? null,
        }
      })
      const zhSelTitle = await page.title()
      await ensureForeground(zhSelTitle.includes('OAS-UI') ? zhSelTitle : 'OAS-UI')
      const zhSelBefore = await command('reportCurrentFocus', 700)
      const zhSelOpen = await page.evaluate(async () => {
        const P = window.__oasPortal
        const sel = document.querySelector('oas-select')
        const trigger = sel?.shadowRoot?.querySelector('.trigger')
        if (!(trigger instanceof HTMLElement)) return { found: false }
        trigger.click()
        await new Promise((r) => setTimeout(r, 600))
        // 同 ⑥：portal 态不写 aria-activedescendant——活动项看宿主 shadow 内 .option.active，
        // 文本播报契约看组件 shadow 内 live region
        const activeRow = P.queryPanel(sel, 'select', '.option.active')
        const live = sel?.shadowRoot?.querySelector('.a11y-live') ?? null
        return {
          found: true,
          expanded: trigger?.getAttribute('aria-expanded') ?? null,
          activeRole: activeRow?.getAttribute('role') ?? null,
          activeText: activeRow?.textContent?.trim() ?? '',
          liveRole: live?.getAttribute('role') ?? null,
          liveText: live?.textContent?.trim() ?? '',
        }
      })
      await page.waitForTimeout(400)
      const zhSelSpeech = await command('reportCurrentFocus', 800)
      record(
        'zh select：中文占位触发器 + 选项「苹果」播报（zh demo 数据）',
        zhSel.found === true &&
          zhSel.label.includes('请选择') &&
          zhSel.expanded === 'false' &&
          zhSelOpen.expanded === 'true' &&
          zhSelOpen.activeRole === 'option' &&
          zhSelOpen.activeText.includes('苹果') &&
          zhSelOpen.liveRole === 'status' &&
          zhSelOpen.liveText.includes('苹果') &&
          zhSelSpeech !== zhSelBefore &&
          /已展开|expanded/i.test(zhSelSpeech),
        `触发器 aria-label「${zhSel.label}」、expanded ${zhSel.expanded}→${zhSelOpen.expanded}、` +
          `active=${zhSelOpen.activeRole}「${zhSelOpen.activeText}」，live region「${zhSelOpen.liveText}」；` +
          `播报「${zhSelBefore}」→「${zhSelSpeech}」`,
      )

      // ㉞ checkbox zh：勾选/取消播报含 DOM label 文本 +「复选框」+ 状态方向差分（同⑤口径 zh 版）
    }
    if (SCENARIO('checkbox-2')) {
      await open('/components/checkbox.html')
      const zhChk = await page.evaluate(async () => {
        const chk = document.querySelector('.demo-block .demo-block__body oas-checkbox')
        const inner = chk?.shadowRoot?.querySelector('input[type="checkbox"]')
        if (!(chk instanceof HTMLElement) || !(inner instanceof HTMLElement)) return { found: false }
        const label = (chk.textContent ?? '').trim()
        inner.click()
        await new Promise((r) => setTimeout(r, 500))
        // JS click 不移焦点（同㉜口径）：显式聚焦内层原生控件再读播报
        inner.focus()
        await new Promise((r) => setTimeout(r, 300))
        return { found: true, label, checked: inner.checked, active: document.activeElement?.tagName ?? '' }
      })
      await page.waitForTimeout(300)
      const zhChkTitle = await page.title()
      await ensureForeground(zhChkTitle.includes('OAS-UI') ? zhChkTitle : 'OAS-UI')
      const zhChkSpeech = await command('reportCurrentFocus', 800)
      record(
        'zh checkbox：中文勾选态播报（label 文本 DOM 现算 +「复选框」+ 状态方向差分）',
        zhChk.found === true &&
          zhChk.label !== '' &&
          // 首个 zh demo 是 <oas-checkbox checked>：点击后必为 false（状态方向钉死，不玩并集）
          zhChk.checked === false &&
          zhChkSpeech.toLowerCase().includes(zhChk.label.toLowerCase()) &&
          /复选框|复選框|checkbox/i.test(zhChkSpeech) &&
          /未选中|not checked|未勾选|unchecked/i.test(zhChkSpeech),
        `label「${zhChk.label}」、checked=${zhChk.checked}，播报「${zhChkSpeech}」`,
      )

      // ㉟ drawer zh：zh demo 顶部抽屉 → 焦点入抽屉，关闭钮 i18n zh label「关闭」播报；Esc 归还
    }
    if (SCENARIO('drawer-2')) {
      await open('/components/drawer.html')
      const zhDrawerOpen = await page.evaluate(async () => {
        const opener = [...document.querySelectorAll('oas-button')].find((b) =>
          (b.textContent ?? '').includes('顶部抽屉'),
        )
        const inner = opener?.shadowRoot?.querySelector('button')
        if (!(inner instanceof HTMLElement)) return { found: false }
        // 同㉜：真实点击先聚焦（drawer previousFocus 记录打开钮，Esc 关闭才回得去）
        inner.focus()
        await new Promise((r) => setTimeout(r, 300))
        inner.click()
        await new Promise((r) => setTimeout(r, 900))
        const drawer = [...document.querySelectorAll('oas-drawer')].find((d) => d.hasAttribute('visible'))
        // 关闭钮随面板搬进 portal 宿主 shadow——去宿主里查
        const close = window.__oasPortal.queryPanel(drawer, 'drawer', '[part="close"]')
        return {
          found: true,
          visible: !!drawer,
          closeLabel: close?.getAttribute('aria-label') ?? '',
          active: document.activeElement?.tagName ?? '',
        }
      })
      await page.waitForTimeout(300)
      const zhDrawerTitle = await page.title()
      await ensureForeground(zhDrawerTitle.includes('OAS-UI') ? zhDrawerTitle : 'OAS-UI')
      const zhDrawerSpeech = await command('reportCurrentFocus', 800)
      const zhDrawerClose = await page.evaluate(async () => {
        const opener = [...document.querySelectorAll('oas-button')].find((b) =>
          (b.textContent ?? '').includes('顶部抽屉'),
        )
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
        await new Promise((r) => setTimeout(r, 700))
        const anyVisible = [...document.querySelectorAll('oas-drawer')].some((d) => d.hasAttribute('visible'))
        return {
          visible: anyVisible,
          active:
            document.activeElement === opener || opener?.contains(document.activeElement)
              ? 'OAS-BUTTON'
              : (document.activeElement?.tagName ?? ''),
        }
      })
      record(
        'zh drawer：打开焦点入抽屉 + 关闭钮 i18n zh「关闭」播报 + Esc 归还焦点',
        zhDrawerOpen.found === true &&
          zhDrawerOpen.visible === true &&
          zhDrawerOpen.closeLabel.includes('关闭') &&
          zhDrawerSpeech.includes('关闭') &&
          /按钮|button/i.test(zhDrawerSpeech) &&
          zhDrawerClose.visible === false &&
          zhDrawerClose.active === 'OAS-BUTTON',
        `关闭钮 aria-label「${zhDrawerOpen.closeLabel}」、播报「${zhDrawerSpeech}」；Esc 后 visible=${zhDrawerClose.visible}、active=${zhDrawerClose.active}`,
      )

      // ㊱ pagination zh：点下一页 → aria-label zh「第 2 页」类播报（i18n zh 词形 + 数字差分）
    }
    if (SCENARIO('pagination-2')) {
      await open('/components/pagination.html')
      const zhPagBefore = await page.evaluate(async () => {
        const pag = document.querySelector('.demo-block .demo-block__body oas-pagination')
        const next = pag?.shadowRoot?.querySelector('[part="next"]')
        if (!(next instanceof HTMLElement)) return { found: false }
        next.click()
        await new Promise((r) => setTimeout(r, 600))
        const pag2 = document.querySelector('.demo-block .demo-block__body oas-pagination')
        const next2 = pag2?.shadowRoot?.querySelector('[part="next"]')
        // JS click 不移焦点（分页钮 roving 在 shadow 内）：显式聚焦新当前页钮再读播报
        const currentBtn = pag2?.shadowRoot?.querySelector('[part="page"][aria-current="true"]')
        if (currentBtn instanceof HTMLElement) currentBtn.focus()
        await new Promise((r) => setTimeout(r, 300))
        return {
          found: true,
          current: pag2?.getAttribute('current') ?? '',
          nextLabel: next2?.getAttribute('aria-label') ?? '',
          active: document.activeElement?.tagName ?? '',
        }
      })
      await page.waitForTimeout(300)
      const zhPagTitle = await page.title()
      await ensureForeground(zhPagTitle.includes('OAS-UI') ? zhPagTitle : 'OAS-UI')
      const zhPagSpeech = await command('reportCurrentFocus', 800)
      record(
        'zh pagination：翻页后 current 差分 + i18n zh 页码词播报（下一页/第 N 页）',
        zhPagBefore.found === true &&
          zhPagBefore.current === '2' &&
          zhPagBefore.nextLabel !== '' &&
          /页|page/i.test(zhPagBefore.nextLabel) &&
          zhPagSpeech !== '' &&
          /页|page/i.test(zhPagSpeech) &&
          /2/.test(zhPagSpeech),
        `current=${zhPagBefore.current}、下一页 aria-label「${zhPagBefore.nextLabel}」，播报「${zhPagSpeech}」`,
      )

      // ㊲ message zh：zh demo「成功」→ oas-message box role=status 文本「操作成功」+ announcer 同文本
      // （DOM 契约硬断言；本环境 NVDA 不播报 live region，logSince 仅参考——同⑨口径）
    }
    if (SCENARIO('message-2')) {
      await open('/components/message.html')
      const zhMsgMark = logMark()
      const zhMsg = await page.evaluate(async () => {
        const btn = [...document.querySelectorAll('oas-button')].find((b) => (b.textContent ?? '').trim() === '成功')
        const inner = btn?.shadowRoot?.querySelector('button')
        if (!(inner instanceof HTMLElement)) return { found: false }
        inner.click()
        await new Promise((r) => setTimeout(r, 900))
        const msg = [...document.querySelectorAll('oas-message')].at(-1)
        const box = msg?.shadowRoot?.querySelector('[part="box"]')
        // 常驻 announcer 与 ⑨ 同一选择器（div[role=status][aria-live=polite]，document.body 级）
        const announcer = document.body.querySelector('div[role="status"][aria-live="polite"]')
        return {
          found: true,
          boxRole: box?.getAttribute('role') ?? '',
          boxText: (box?.textContent ?? '').trim(),
          announcerText: (announcer?.textContent ?? '').trim(),
        }
      })
      await page.waitForTimeout(300)
      const zhMsgSpeech = await logSince(zhMsgMark)
      record(
        'zh message：中文消息 DOM 契约（role=status + 文本「操作成功」+ announcer 镜像）',
        zhMsg.found === true &&
          zhMsg.boxRole === 'status' &&
          zhMsg.boxText.includes('操作成功') &&
          zhMsg.announcerText.includes('操作成功'),
        `box role=${zhMsg.boxRole}、文本「${zhMsg.boxText}」、announcer「${zhMsg.announcerText}」，NVDA 日志「${zhMsgSpeech || '（本环境不播报 live region，参考）'}」`,
      )

      // ㊳ form zh：#form-validate 空提交（与 en ⑬ 同 demo 锚/同 submit 通道，zh 文案 DOM 现算）——
      // 首版用「第一个 demo 的 primary 按钮」点到了无校验规则的基础 demo（错误 0 条假失败）
    }
    if (SCENARIO('form-3')) {
      await open('/components/form.html')
      const zhFormSubmit = await page.evaluate(async () => {
        const form = document.getElementById('form-validate')
        if (!(form instanceof HTMLElement)) return { found: false }
        form.submit()
        await new Promise((r) => setTimeout(r, 1200))
        const errors = [...form.querySelectorAll('.error-text[role="alert"]')]
          .map((e) => (e.textContent ?? '').trim())
          .filter(Boolean)
        const invalids = [...form.querySelectorAll('oas-input')].map(
          (f) => f.shadowRoot?.querySelector('input')?.getAttribute('aria-invalid') ?? null,
        )
        return {
          found: true,
          errors,
          invalidCount: invalids.filter((v) => v === 'true').length,
          firstError: errors[0] ?? '',
        }
      })
      await page.waitForTimeout(1200)
      // 聚焦首个无效字段（status 通道转发 aria-invalid），读「无效的输入」类播报（同③口径）
      await page.evaluate(() => {
        const form = document.getElementById('form-validate')
        const field = [...(form?.querySelectorAll('oas-input') ?? [])].find(
          (f) => f.shadowRoot?.querySelector('input')?.getAttribute('aria-invalid') === 'true',
        )
        const inner = field?.shadowRoot?.querySelector('input')
        if (inner instanceof HTMLElement) inner.focus()
      })
      await page.waitForTimeout(400)
      const zhFormFocus = await command('reportCurrentFocus', 900)
      // aria-invalid 的读屏播报形态 =「字段 label, 编辑框, 已聚焦, 错误的输入」——播报的是
      // 字段 label + 无效状态词，不是错误文本（首轮实抓：播报「姓名, 编辑框, 已聚焦, 错误的输入」，
      // 而首条错误文本是「请输入姓名」——期望写成了后者导致假失败）
      record(
        'zh form：空提交中文错误播报（错误文本 DOM 现算 + aria-invalid 转发）',
        zhFormSubmit.found === true &&
          // #form-validate 恰两个必填字段（姓名/邮箱，demo 改字段须同步）
          zhFormSubmit.errors.length === 2 &&
          zhFormSubmit.invalidCount === 2 &&
          zhFormSubmit.firstError !== '' &&
          zhFormFocus.includes('姓名') &&
          /无效|错误|invalid/i.test(zhFormFocus),
        `错误 ${zhFormSubmit.errors.length} 条「${zhFormSubmit.errors.join(' / ').slice(0, 120)}」，aria-invalid=${zhFormSubmit.invalidCount}，播报「${zhFormFocus}」`,
      )

      // ㊴ select 虚拟模式（无文本输入）：焦点委托入 vlist 选项行——
      // 背景：activedescendant 指向 vlist shadow 内的真实 option，DOM 契约正确，但 NVDA 不解析
      // 跨 shadow 的 IDREF，播报停在触发器（虚拟列表读屏缺口）。修法：select 无打字需求，活动项变更时
      // 把**真实焦点**移入 vlist 选项行（跨 shadow roving focus）——AT 对焦点元素 100% 可读，
      // 不经 IDREF 解析。用非 searchable 的虚拟 demo（#select-height-virtual）。
    }
    if (SCENARIO('select-3')) {
      await open('/en/components/select.html')
      const vsOpen = await page.evaluate(async () => {
        const sel = document.getElementById('select-height-virtual')
        const trigger = sel?.shadowRoot?.querySelector('.trigger')
        if (!(sel instanceof HTMLElement) || !(trigger instanceof HTMLElement)) return { found: false }
        trigger.click()
        await new Promise((r) => setTimeout(r, 800))
        return { found: true, expanded: trigger.getAttribute('aria-expanded') ?? null }
      })
      const vsTitle = await page.title()
      await ensureForeground(vsTitle.includes('OAS-UI') ? vsTitle : 'OAS-UI')
      const vsMoved = await page.evaluate(async () => {
        const P = window.__oasPortal
        const sel = document.getElementById('select-height-virtual')
        const trigger = sel?.shadowRoot?.querySelector('.trigger')
        if (!(trigger instanceof HTMLElement)) return { moved: false }
        trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }))
        await new Promise((r) => setTimeout(r, 700))
        // 穿透 shadow 链取真实活动元素（面板在 portal 宿主 shadow 内、焦点在其内 vlist 的
        // shadow 里，document.activeElement 只到宿主）
        let active = document.activeElement
        while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement
        // vlist 随下拉面板搬进 portal 宿主 shadow——去宿主里查
        const vlist = P.queryPanel(sel, 'select', 'oas-virtual-list') ?? null
        // 行内 .check 勾选标记是 visibility:hidden（不进可访问树），播报比对必须取标签文本而非整行 textContent
        const label = active?.querySelector?.('.option-label')?.textContent?.trim() ?? ''
        return {
          moved: true,
          // portal 态组件有意不写 aria-activedescendant（IDREF 跨 shadow 是悬空引用）——
          // 活动项判据是真实焦点委托（inVlist：深活动元素 root 即 vlist shadow），IDREF 只作诊断
          activeId: trigger.getAttribute('aria-activedescendant') ?? '',
          activeRole: active?.getAttribute?.('role') ?? null,
          activeText: label,
          // 焦点必须落在 vlist 自己的 shadow 内（跨树 roving focus 成立的判据）
          inVlist: active != null && active.getRootNode() === vlist?.shadowRoot,
        }
      })
      await page.waitForTimeout(400)
      const vsSpeech = await command('reportCurrentFocus', 800)
      record(
        'select virtual：活动项焦点委托入选项行 + 播报含选项文本',
        vsOpen.found === true &&
          vsOpen.expanded === 'true' &&
          vsMoved.moved === true &&
          vsMoved.activeRole === 'option' &&
          vsMoved.activeText !== '' &&
          vsMoved.inVlist === true &&
          vsSpeech.includes(vsMoved.activeText),
        `展开后 ArrowDown：焦点落在 vlist shadow 内=${vsMoved.inVlist}（activedescendant=${vsMoved.activeId}）` +
          `（role=${vsMoved.activeRole}「${vsMoved.activeText}」），播报「${vsSpeech}」`,
      )

      // ㊴b select 虚拟模式 + searchable：焦点必须留在搜索框（打字语义），活动项改走 shadow 内
      // live region 播报。硬断言 DOM 契约（announcer 文案），NVDA 日志作参考（本环境不播报
      // live region，见 ⑨ 口径）
      const vsFgTitle = await page.title()
      await ensureForeground(vsFgTitle.includes('OAS-UI') ? vsFgTitle : 'OAS-UI')
      const vsLiveMark = await logMark()
      const vsLive = await page.evaluate(async () => {
        // searchable 虚拟 demo（#select-virtual）——焦点在搜索框，不抢进选项行
        const sel = document.getElementById('select-virtual')
        const trigger = sel?.shadowRoot?.querySelector('.trigger')
        const search = sel?.shadowRoot?.querySelector('.search-input')
        if (!(sel instanceof HTMLElement) || !(trigger instanceof HTMLElement) || !(search instanceof HTMLElement)) {
          return { found: false }
        }
        trigger.click()
        await new Promise((r) => setTimeout(r, 800))
        search.focus()
        const live = sel.shadowRoot?.querySelector('.a11y-live') ?? null
        const before = live?.textContent ?? ''
        search.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }))
        await new Promise((r) => setTimeout(r, 500))
        let active = document.activeElement
        while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement
        return {
          found: true,
          role: live?.getAttribute('role') ?? null,
          atomic: live?.getAttribute('aria-atomic') ?? null,
          before,
          after: live?.textContent?.trim() ?? '',
          focusStaysInSearch: active === search,
        }
      })
      const vsLiveSpeech = await logSince(vsLiveMark)
      record(
        'select virtual + searchable：live region 播报活动项（焦点留搜索框）',
        vsLive.found === true &&
          vsLive.role === 'status' &&
          vsLive.atomic === 'true' &&
          vsLive.before.includes('Option 0') &&
          vsLive.before.includes('1 of 10000') &&
          vsLive.after.includes('Option 1') &&
          vsLive.after.includes('2 of 10000') &&
          vsLive.focusStaysInSearch === true,
        `announcer role=${vsLive.role}/atomic=${vsLive.atomic} 展开「${vsLive.before}」→ ArrowDown「${vsLive.after}」，` +
          `焦点留搜索框=${vsLive.focusStaysInSearch}，NVDA 日志「${vsLiveSpeech || '（本环境不播报 live region）'}」`,
      )

      // ㊵ combobox 虚拟模式：活动项写 shadow 内 live region（焦点必须留在输入框）
    }
    if (SCENARIO('combobox')) {
      await open('/en/components/combobox.html')
      const cbTitle = await page.title()
      await ensureForeground(cbTitle.includes('OAS-UI') ? cbTitle : 'OAS-UI')
      const cbMark = await logMark()
      const cbLive = await page.evaluate(async () => {
        const box = document.getElementById('cb-virtual')
        const input = box?.shadowRoot?.querySelector('input')
        if (!(box instanceof HTMLElement) || !(input instanceof HTMLElement)) return { found: false }
        input.focus()
        input.dispatchEvent(new Event('input', { bubbles: true }))
        await new Promise((r) => setTimeout(r, 800))
        const live = box.shadowRoot?.querySelector('.a11y-live') ?? null
        const before = live?.textContent ?? ''
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }))
        await new Promise((r) => setTimeout(r, 500))
        let active = document.activeElement
        while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement
        return {
          found: true,
          expanded: input.getAttribute('aria-expanded') ?? null,
          role: live?.getAttribute('role') ?? null,
          polite: live?.getAttribute('aria-live') ?? null,
          atomic: live?.getAttribute('aria-atomic') ?? null,
          before,
          after: live?.textContent?.trim() ?? '',
          focusStaysInInput: active === input,
        }
      })
      await page.waitForTimeout(600)
      const cbSpeech = await logSince(cbMark)
      record(
        'combobox virtual：live region 播报活动项（role=status + 选项文本 + N of M）',
        cbLive.found === true &&
          cbLive.expanded === 'true' &&
          cbLive.role === 'status' &&
          cbLive.polite === 'polite' &&
          cbLive.atomic === 'true' &&
          cbLive.before.includes('Option 0') &&
          cbLive.before.includes('1 of 10000') &&
          cbLive.after.includes('Option 1') &&
          cbLive.after.includes('2 of 10000') &&
          cbLive.focusStaysInInput === true,
        `announcer role=${cbLive.role}/${cbLive.polite}/atomic=${cbLive.atomic} 展开「${cbLive.before}」→ ArrowDown「${cbLive.after}」，` +
          `焦点留输入框=${cbLive.focusStaysInInput}，NVDA 日志「${cbSpeech || '（本环境不播报 live region）'}」`,
      )

      // ㊶ citation：出处预览。触发器（shadow 内原生 button）带 aria-haspopup="dialog" +
      // aria-expanded 与含出处标题的可访问名；先派发 pointerdown 再聚焦（真实点击序列下指针
      // 聚焦不自动开卡），click() 才走开卡通道；卡片经 portal 宿主挂 body，卡内来源链接由
      // safeUrl 白名单保留 https href、可聚焦且聚焦后卡片不误关。en 页完整链 + zh 页双语抽查。
    }
    if (SCENARIO('citation')) {
      // NVDA 语音合成器会把连字符读成空格（OAS-UI → OAS UI），播报比对前归一化连字符与空白
      // （仅用于语音字符串，DOM 属性/文本硬断言保持原样）
      const normSpeech = (s) =>
        s
          .replace(/[-‐‑‒–—]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
      await open('/en/components/citation.html')
      const citeBefore = await page.evaluate(async () => {
        const cite = document.getElementById('citation-basic')
        const trigger = cite?.shadowRoot?.querySelector('[part="trigger"]')
        if (!(cite instanceof HTMLElement) || !(trigger instanceof HTMLButtonElement)) return { found: false }
        trigger.dispatchEvent(
          new PointerEvent('pointerdown', {
            bubbles: true,
            composed: true,
            pointerId: 5,
            button: 0,
            isPrimary: true,
          }),
        )
        trigger.focus()
        await new Promise((r) => setTimeout(r, 250))
        return {
          found: true,
          tag: trigger.tagName,
          disabled: trigger.disabled,
          haspopup: trigger.getAttribute('aria-haspopup'),
          expandedBefore: trigger.getAttribute('aria-expanded'),
          ariaLabel: trigger.getAttribute('aria-label') ?? '',
          focused: cite.shadowRoot?.activeElement === trigger,
          openBefore: cite.hasAttribute('open'),
          active: document.activeElement?.tagName ?? null,
        }
      })
      const citeTitle = await page.title()
      await ensureForeground(citeTitle.includes('OAS-UI') ? citeTitle : 'OAS-UI')
      const citeFocus = await command('reportCurrentFocus', 800)
      const citeOpen = await page.evaluate(async () => {
        const cite = document.getElementById('citation-basic')
        const trigger = cite?.shadowRoot?.querySelector('[part="trigger"]')
        if (!(cite instanceof HTMLElement) || !(trigger instanceof HTMLButtonElement)) return { clicked: false }
        trigger.click()
        await new Promise((r) => setTimeout(r, 600))
        const host = [...document.querySelectorAll('[data-oas-citation-portal]')].find(
          (h) => h.__overlayPortalOwner === cite,
        )
        const card = host?.shadowRoot?.querySelector('[part="card"]')
        const link = host?.shadowRoot?.querySelector('a[part="source-link"]')
        if (!(host instanceof HTMLElement) || !(link instanceof HTMLAnchorElement)) {
          return {
            clicked: true,
            open: cite.hasAttribute('open'),
            portal: !!host,
            cardFound: !!card,
            linkFound: false,
          }
        }
        link.focus()
        await new Promise((r) => setTimeout(r, 250))
        return {
          clicked: true,
          open: cite.hasAttribute('open'),
          expanded: trigger.getAttribute('aria-expanded'),
          portal: true,
          portalOnBody: host.parentNode === document.body,
          cardRole: card?.getAttribute('role') ?? null,
          cardHidden: card?.getAttribute('aria-hidden') ?? null,
          cardLabel: card?.getAttribute('aria-label') ?? '',
          linkFound: true,
          linkHref: link.getAttribute('href'),
          linkTarget: link.getAttribute('target'),
          linkText: (link.textContent ?? '').trim(),
          linkTabIndex: link.tabIndex,
          linkFocused: host.shadowRoot?.activeElement === link,
          stillOpen: cite.hasAttribute('open') && card?.getAttribute('aria-hidden') === 'false',
        }
      })
      await ensureForeground(citeTitle.includes('OAS-UI') ? citeTitle : 'OAS-UI')
      const citeLinkFocus = await command('reportCurrentFocus', 800)
      record(
        'citation：触发器可聚焦/展开语义 + 点击开卡 + 卡内来源链接可聚焦（safeUrl href 保留）',
        citeBefore.found === true &&
          citeBefore.tag === 'BUTTON' &&
          citeBefore.disabled === false &&
          citeBefore.haspopup === 'dialog' &&
          citeBefore.expandedBefore === 'false' &&
          citeBefore.ariaLabel.includes('OAS-UI engineering spec') &&
          citeBefore.focused === true &&
          citeBefore.openBefore === false &&
          /citation|引用/i.test(citeFocus) &&
          normSpeech(citeFocus).includes(normSpeech('OAS-UI engineering spec')) &&
          citeOpen.clicked === true &&
          citeOpen.open === true &&
          citeOpen.expanded === 'true' &&
          citeOpen.portal === true &&
          citeOpen.portalOnBody === true &&
          citeOpen.cardRole === 'dialog' &&
          citeOpen.cardHidden === 'false' &&
          citeOpen.cardLabel.includes('OAS-UI engineering spec') &&
          citeOpen.linkFound === true &&
          citeOpen.linkHref === 'https://example.com/spec' &&
          citeOpen.linkTarget === '_blank' &&
          citeOpen.linkText.includes('OAS-UI engineering spec') &&
          citeOpen.linkTabIndex >= 0 &&
          citeOpen.linkFocused === true &&
          citeOpen.stillOpen === true &&
          normSpeech(citeLinkFocus).includes(normSpeech('OAS-UI engineering spec')) &&
          /link|链接/i.test(citeLinkFocus),
        `触发器 tag=${citeBefore.tag}、aria-haspopup=${citeBefore.haspopup}、aria-expanded=${citeBefore.expandedBefore}、` +
          `aria-label「${citeBefore.ariaLabel}」、聚焦=${citeBefore.focused}，播报「${citeFocus}」；` +
          `点击后 open=${citeOpen.open}/expanded=${citeOpen.expanded}、portal 存在=${citeOpen.portal}（挂 body=${citeOpen.portalOnBody}）、` +
          `卡片 role=${citeOpen.cardRole}/aria-hidden=${citeOpen.cardHidden}/aria-label「${citeOpen.cardLabel}」、` +
          `链接 href=${citeOpen.linkHref}/target=${citeOpen.linkTarget}/tabIndex=${citeOpen.linkTabIndex}、` +
          `链接聚焦=${citeOpen.linkFocused}、卡片保持打开=${citeOpen.stillOpen}，链接播报「${citeLinkFocus}」`,
      )

      // zh 页双语抽查：中文页触发器可访问名（引用 + 中文出处标题）、开卡、链接播报（链接/link）
      await open('/components/citation.html')
      const zhCiteBefore = await page.evaluate(async () => {
        const cite = document.getElementById('citation-basic')
        const trigger = cite?.shadowRoot?.querySelector('[part="trigger"]')
        if (!(cite instanceof HTMLElement) || !(trigger instanceof HTMLButtonElement)) return { found: false }
        trigger.dispatchEvent(
          new PointerEvent('pointerdown', {
            bubbles: true,
            composed: true,
            pointerId: 6,
            button: 0,
            isPrimary: true,
          }),
        )
        trigger.focus()
        await new Promise((r) => setTimeout(r, 250))
        return {
          found: true,
          haspopup: trigger.getAttribute('aria-haspopup'),
          expandedBefore: trigger.getAttribute('aria-expanded'),
          ariaLabel: trigger.getAttribute('aria-label') ?? '',
          focused: cite.shadowRoot?.activeElement === trigger,
          openBefore: cite.hasAttribute('open'),
        }
      })
      const zhCiteTitle = await page.title()
      await ensureForeground(zhCiteTitle.includes('OAS-UI') ? zhCiteTitle : 'OAS-UI')
      const zhCiteFocus = await command('reportCurrentFocus', 800)
      const zhCiteOpen = await page.evaluate(async () => {
        const cite = document.getElementById('citation-basic')
        const trigger = cite?.shadowRoot?.querySelector('[part="trigger"]')
        if (!(cite instanceof HTMLElement) || !(trigger instanceof HTMLButtonElement)) return { clicked: false }
        trigger.click()
        await new Promise((r) => setTimeout(r, 600))
        const host = [...document.querySelectorAll('[data-oas-citation-portal]')].find(
          (h) => h.__overlayPortalOwner === cite,
        )
        const card = host?.shadowRoot?.querySelector('[part="card"]')
        const link = host?.shadowRoot?.querySelector('a[part="source-link"]')
        if (!(host instanceof HTMLElement) || !(link instanceof HTMLAnchorElement)) {
          return {
            clicked: true,
            open: cite.hasAttribute('open'),
            portal: !!host,
            linkFound: false,
          }
        }
        link.focus()
        await new Promise((r) => setTimeout(r, 250))
        return {
          clicked: true,
          open: cite.hasAttribute('open'),
          expanded: trigger.getAttribute('aria-expanded'),
          portal: true,
          cardHidden: card?.getAttribute('aria-hidden') ?? null,
          cardLabel: card?.getAttribute('aria-label') ?? '',
          linkFound: true,
          linkHref: link.getAttribute('href'),
          linkText: (link.textContent ?? '').trim(),
          linkFocused: host.shadowRoot?.activeElement === link,
          stillOpen: cite.hasAttribute('open') && card?.getAttribute('aria-hidden') === 'false',
        }
      })
      await ensureForeground(zhCiteTitle.includes('OAS-UI') ? zhCiteTitle : 'OAS-UI')
      const zhCiteLinkFocus = await command('reportCurrentFocus', 800)
      record(
        'citation zh：中文页触发器可访问名（引用）+ 开卡 + 链接播报（链接/link）',
        zhCiteBefore.found === true &&
          zhCiteBefore.haspopup === 'dialog' &&
          zhCiteBefore.expandedBefore === 'false' &&
          zhCiteBefore.ariaLabel.includes('引用') &&
          zhCiteBefore.ariaLabel.includes('OAS-UI 工程规范') &&
          zhCiteBefore.focused === true &&
          zhCiteBefore.openBefore === false &&
          normSpeech(zhCiteFocus).includes(normSpeech('OAS-UI 工程规范')) &&
          /引用|citation/i.test(zhCiteFocus) &&
          zhCiteOpen.clicked === true &&
          zhCiteOpen.open === true &&
          zhCiteOpen.expanded === 'true' &&
          zhCiteOpen.portal === true &&
          zhCiteOpen.cardHidden === 'false' &&
          zhCiteOpen.cardLabel.includes('OAS-UI 工程规范') &&
          zhCiteOpen.linkFound === true &&
          zhCiteOpen.linkHref === 'https://example.com/spec' &&
          zhCiteOpen.linkText.includes('OAS-UI 工程规范') &&
          zhCiteOpen.linkFocused === true &&
          zhCiteOpen.stillOpen === true &&
          normSpeech(zhCiteLinkFocus).includes(normSpeech('OAS-UI 工程规范')) &&
          /link|链接/i.test(zhCiteLinkFocus),
        `触发器 aria-label「${zhCiteBefore.ariaLabel}」、聚焦=${zhCiteBefore.focused}，播报「${zhCiteFocus}」；` +
          `点击后 open=${zhCiteOpen.open}/expanded=${zhCiteOpen.expanded}、卡片 aria-hidden=${zhCiteOpen.cardHidden}/` +
          `aria-label「${zhCiteOpen.cardLabel}」、链接 href=${zhCiteOpen.linkHref}、链接聚焦=${zhCiteOpen.linkFocused}、` +
          `卡片保持打开=${zhCiteOpen.stillOpen}，链接播报「${zhCiteLinkFocus}」`,
      )

      // ㊷ image-preview：预览浮层。打开后浮层整体 teleport 到 body 下 [data-oas-image-preview-portal]
      // 宿主（独立 open shadow），预览图 part="preview-image" 可达、关闭钮带 i18n 可访问名且
      // 自动聚焦（reportCurrentFocus 读 close + button）；再验 preview-image-action="close" demo：
      // 点大图即关、portal 回收、焦点归还打开前元素（触发源）。
    }
    if (SCENARIO('image-preview')) {
      await open('/en/components/image.html')
      const imgOpen = await page.evaluate(async () => {
        const img = document.getElementById('image-preview')
        const previewable = img?.shadowRoot?.querySelector('.previewable')
        if (!(img instanceof HTMLElement) || !(previewable instanceof HTMLElement)) return { found: false }
        previewable.click()
        await new Promise((r) => setTimeout(r, 600))
        const portal = document.querySelector('[data-oas-image-preview-portal]')
        const root = portal?.shadowRoot ?? null
        const previewImg = root?.querySelector('[part="preview-image"]')
        const closeBtn = root?.querySelector('[part="preview-close"]')
        const dialog = root?.querySelector('[part="preview-dialog"]')
        const mask = root?.querySelector('.preview-mask')
        if (closeBtn instanceof HTMLElement && root?.activeElement !== closeBtn) {
          closeBtn.focus()
          await new Promise((r) => setTimeout(r, 250))
        }
        return {
          found: true,
          previewAttr: img.hasAttribute('preview'),
          portal: portal instanceof HTMLElement,
          previewOpen: img.hasAttribute('preview-open'),
          previewImgHidden: previewImg?.hidden ?? null,
          previewImgSrc: previewImg?.getAttribute('src') ?? '',
          previewImgAlt: previewImg?.getAttribute('alt') ?? '',
          dialogRole: dialog?.getAttribute('role') ?? null,
          dialogLabel: dialog?.getAttribute('aria-label') ?? '',
          closeLabel: closeBtn?.getAttribute('aria-label') ?? '',
          closeText: (closeBtn?.textContent ?? '').trim(),
          closeFocused: closeBtn instanceof HTMLElement && root?.activeElement === closeBtn,
          maskHidden: mask?.hasAttribute('hidden') ?? null,
        }
      })
      const imgTitle = await page.title()
      await ensureForeground(imgTitle.includes('OAS-UI') ? imgTitle : 'OAS-UI')
      const imgCloseFocus = await command('reportCurrentFocus', 800)
      const imgActionClose = await page.evaluate(async () => {
        // 先收起上一段预览（✕ 关闭，portal 回收），再用页面现成的 preview-image-action="close" demo
        const firstClose = document
          .querySelector('[data-oas-image-preview-portal]')
          ?.shadowRoot?.querySelector('[part="preview-close"]')
        if (firstClose instanceof HTMLElement) firstClose.click()
        await new Promise((r) => setTimeout(r, 300))
        const img = document.getElementById('image-action-close')
        const previewable = img?.shadowRoot?.querySelector('.previewable')
        if (!(img instanceof HTMLElement) || !(previewable instanceof HTMLElement)) {
          return { found: false }
        }
        const action = img.getAttribute('preview-image-action')
        // 图像宿主默认不是焦点停靠点：临时 tabindex=-1 聚焦它作为「触发源」，
        // 打开时 previousFocus 记录该元素，关闭后焦点归还契约才可断言
        img.setAttribute('tabindex', '-1')
        img.focus()
        await new Promise((r) => setTimeout(r, 200))
        const focusedBefore = document.activeElement === img
        previewable.click()
        await new Promise((r) => setTimeout(r, 600))
        const portal = document.querySelector('[data-oas-image-preview-portal]')
        const previewImg = portal?.shadowRoot?.querySelector('[part="preview-image"]')
        const opened = portal instanceof HTMLElement && previewImg instanceof HTMLElement && !previewImg.hidden
        if (previewImg instanceof HTMLElement) previewImg.click()
        await new Promise((r) => setTimeout(r, 600))
        const portalAfter = document.querySelector('[data-oas-image-preview-portal]')
        const maskAfter = img.shadowRoot?.querySelector('.preview-mask')
        return {
          found: true,
          action,
          focusedBefore,
          opened,
          closed: portalAfter === null,
          previewOpenAfter: img.hasAttribute('preview-open'),
          maskHiddenAfter: maskAfter?.hasAttribute('hidden') ?? null,
          focusReturned: document.activeElement === img,
          activeAfter: document.activeElement?.tagName ?? '',
        }
      })
      record(
        'image-preview：预览浮层 portal/预览图/关闭钮可访问名播报 + 点图关闭归还焦点',
        imgOpen.found === true &&
          imgOpen.previewAttr === true &&
          imgOpen.portal === true &&
          imgOpen.previewOpen === true &&
          imgOpen.previewImgHidden === false &&
          imgOpen.previewImgSrc !== '' &&
          imgOpen.previewImgAlt !== '' &&
          imgOpen.dialogRole === 'dialog' &&
          imgOpen.dialogLabel !== '' &&
          /close|关闭/i.test(imgOpen.closeLabel) &&
          imgOpen.closeFocused === true &&
          imgOpen.maskHidden === false &&
          /close|关闭/i.test(imgCloseFocus) &&
          /button|按钮/i.test(imgCloseFocus) &&
          imgActionClose.found === true &&
          imgActionClose.action === 'close' &&
          imgActionClose.focusedBefore === true &&
          imgActionClose.opened === true &&
          imgActionClose.closed === true &&
          imgActionClose.previewOpenAfter === false &&
          imgActionClose.maskHiddenAfter === true &&
          imgActionClose.focusReturned === true,
        `portal 存在=${imgOpen.portal}、preview-open=${imgOpen.previewOpen}、预览图 hidden=${imgOpen.previewImgHidden}/src=${imgOpen.previewImgSrc}/` +
          `alt「${imgOpen.previewImgAlt}」、dialog role=${imgOpen.dialogRole}/aria-label「${imgOpen.dialogLabel}」、` +
          `关闭钮 aria-label「${imgOpen.closeLabel}」/文本「${imgOpen.closeText}」/聚焦=${imgOpen.closeFocused}，` +
          `播报「${imgCloseFocus}」；action=${imgActionClose.action}、打开=${imgActionClose.opened}、点大图后 portal 关闭=` +
          `${imgActionClose.closed}、preview-open=${imgActionClose.previewOpenAfter}、遮罩 hidden=${imgActionClose.maskHiddenAfter}、` +
          `焦点归还触发源=${imgActionClose.focusReturned}（activeElement=${imgActionClose.activeAfter}）`,
      )

      // ㊸ drag-inertia：惯性滑行（独立于 ㉚ 的键盘微移场景）。#dg-chip 为 axis="x" inertia
      // announce：先聚焦读宿主可访问名；页面内派发确定性合成 PointerEvent（pointerId=7、
      // button=0、isPrimary=true、timeStamp 显式 0/16/32ms）：down@0 → move(+45)@16 →
      // move(+90)@32 → up@32（松手速度 2.8125px/ms）。松手后 data-coasting 同步挂上并最终移除，
      // 终值 x > 105（跟手 90 + 惯性续行 > 15）、y === 0，live 区更新为终值坐标；
      // 滑行收尾后宿主仍聚焦、reportCurrentFocus 仍能读到可访问名。
    }
    if (SCENARIO('drag-inertia')) {
      // 先固定 reduced-motion 偏好不好，避免宿主机开启减弱动态效果时惯性降级为瞬停（组件按媒体查询取）
      await page.emulateMedia({ reducedMotion: 'no-preference' })
      await open('/en/components/drag.html')
      const diBefore = await page.evaluate(async () => {
        const dg = document.getElementById('dg-chip')
        if (!(dg instanceof HTMLElement)) return { found: false }
        dg.focus()
        await new Promise((r) => setTimeout(r, 300))
        const live = dg.shadowRoot?.querySelector('[part="live"]')
        return {
          found: true,
          active: document.activeElement?.tagName ?? null,
          tabindex: dg.getAttribute('tabindex'),
          label: dg.getAttribute('aria-label') ?? '',
          liveHidden: live?.hidden ?? null,
          ariaLive: live?.getAttribute('aria-live') ?? null,
          x: dg.position.x,
          y: dg.position.y,
        }
      })
      const diTitle = await page.title()
      await ensureForeground(diTitle.includes('OAS-UI') ? diTitle : 'OAS-UI')
      const diFocus = await command('reportCurrentFocus', 800)
      const diDrag = await page.evaluate(() => {
        const dg = document.getElementById('dg-chip')
        if (!(dg instanceof HTMLElement)) return { dispatched: false }
        const box = dg.getBoundingClientRect()
        const x0 = box.left + box.width / 2
        const y0 = box.top + box.height / 2
        const send = (type, x, y, t) => {
          const ev = new PointerEvent(type, {
            bubbles: true,
            cancelable: true,
            composed: true,
            pointerId: 7,
            button: 0,
            clientX: x,
            clientY: y,
            isPrimary: true,
          })
          // 实例属性遮蔽原型 timeStamp getter：速度采样时间输入完全确定
          Object.defineProperty(ev, 'timeStamp', { value: t })
          dg.dispatchEvent(ev)
        }
        send('pointerdown', x0, y0, 0)
        send('pointermove', x0 + 45, y0, 16)
        send('pointermove', x0 + 90, y0, 32)
        send('pointerup', x0 + 90, y0, 32)
        return {
          dispatched: true,
          coastingOnRelease: dg.hasAttribute('data-coasting'),
          releasedX: dg.position.x,
          releasedY: dg.position.y,
        }
      })
      const diAfter = await page.evaluate(async () => {
        const dg = document.getElementById('dg-chip')
        if (!(dg instanceof HTMLElement)) return { settled: false }
        // 等滑行收尾：data-coasting 移除且位置连续两轮采样一致
        const deadline = Date.now() + 4500
        let stableX = null
        while (Date.now() < deadline) {
          if (!dg.hasAttribute('data-coasting')) {
            const x = dg.position.x
            if (stableX === x) break
            stableX = x
            await new Promise((r) => setTimeout(r, 100))
          } else {
            await new Promise((r) => setTimeout(r, 50))
          }
        }
        const live = dg.shadowRoot?.querySelector('[part="live"]')
        return {
          settled: true,
          coasting: dg.hasAttribute('data-coasting'),
          x: dg.position.x,
          y: dg.position.y,
          liveText: (live?.textContent ?? '').trim(),
          liveHidden: live?.hidden ?? null,
          active: document.activeElement?.tagName ?? null,
        }
      })
      const diTitle2 = await page.title()
      await ensureForeground(diTitle2.includes('OAS-UI') ? diTitle2 : 'OAS-UI')
      const diFocusAfter = await command('reportCurrentFocus', 800)
      record(
        'drag inertia：惯性滑行（data-coasting 生命周期 + 终值/轴约束 + live 终值坐标 + 宿主名称播报）',
        diBefore.found === true &&
          diBefore.active === 'OAS-DRAG' &&
          diBefore.tabindex === '0' &&
          diBefore.label !== '' &&
          diBefore.liveHidden === false &&
          diBefore.ariaLive === 'polite' &&
          diBefore.x === 0 &&
          diBefore.y === 0 &&
          /draggable overlay|可拖拽|可拖動|可拖动/i.test(diFocus) &&
          diDrag.dispatched === true &&
          diDrag.coastingOnRelease === true &&
          diDrag.releasedX === 90 &&
          diDrag.releasedY === 0 &&
          diAfter.settled === true &&
          diAfter.coasting === false &&
          diAfter.x > 105 &&
          diAfter.y === 0 &&
          diAfter.liveText === `Position ${Math.round(diAfter.x)}, 0` &&
          diAfter.active === 'OAS-DRAG' &&
          /draggable overlay|可拖拽|可拖動|可拖动/i.test(diFocusAfter),
        `宿主 tabindex=${diBefore.tabindex}、aria-label「${diBefore.label}」、live aria-live=${diBefore.ariaLive}，` +
          `聚焦播报「${diFocus}」；松手 data-coasting=${diDrag.coastingOnRelease}、跟手 (${diDrag.releasedX},${diDrag.releasedY})，` +
          `收尾 data-coasting=${diAfter.coasting}、终值 (${diAfter.x},${diAfter.y})、live 区「${diAfter.liveText}」，` +
          `收尾后 activeElement=${diAfter.active}、播报「${diFocusAfter}」`,
      )
    }
  } finally {
    await browser.close()
    await nvda.stop()
  }

  const failed = results.filter((r) => !r.ok)
  console.log(`\n[a11y:nvda][${BROWSER}] ${results.length - failed.length}/${results.length} 通过`)
  if (failed.length > 0) {
    console.error(`失败场景：${failed.map((r) => r.name).join('、')}`)
    process.exit(1)
  }
}

main().catch((error) => {
  console.error('[a11y:nvda] 异常：', error)
  process.exit(1)
})
