#!/usr/bin/env node
/**
 * NVDA 屏幕阅读器实测通道（本地 opt-in，不进 CI——CI runner 没有读屏器）。
 *
 * 用法：
 *   1. 构建文档站并起静态服务：pnpm build && node scripts/e2e/serve-dist.mjs packages/docs/docs/.vitepress/dist 4204
 *   2. pnpm a11y:nvda（默认 http://localhost:4204，可用 --base 覆盖）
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
 */
import { createRequire } from 'node:module'
import { execSync } from 'node:child_process'

const require = createRequire(import.meta.url)
const { chromium } = require('@playwright/test')
const { nvda, NVDAKeyCodeCommands } = require('@guidepup/guidepup')

const args = process.argv.slice(2)
const baseIdx = args.indexOf('--base')
const BASE = baseIdx >= 0 ? args[baseIdx + 1] : 'http://localhost:4204'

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

  await nvda.start()
  const browser = await chromium.launch({ headless: false, args: ['--force-renderer-accessibility'] })
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage()

  const command = async (name, settleMs = 600) => {
    await nvda.perform(NVDAKeyCodeCommands[name])
    await new Promise((r) => setTimeout(r, settleMs))
    return (await nvda.lastSpokenPhrase()) ?? ''
  }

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
    await open('/en/components/button.html')
    await page.evaluate(() => {
      const btn = [...document.querySelectorAll('oas-button')].find((b) => b.getAttribute('type') === 'primary')
      btn?.focus()
    })
    await page.waitForTimeout(700)
    // 名称不能只靠 NVDA 的一句话：reportCurrentFocus 有时只报角色+状态。
    // 名称以浏览器可访问性树为准（ariaSnapshot 输出形如 `- button "Primary"`）。
    const snapshot = await page.locator('oas-button[type="primary"]').first().ariaSnapshot()
    const nameOk = /button\s+"([^"]+)"/.test(snapshot) && !/button\s+""/.test(snapshot)
    const buttonFocus = await command('reportCurrentFocus')
    record(
      'button：名称/角色/聚焦播报',
      nameOk && /按钮|button/i.test(buttonFocus) && /focused|已聚焦/i.test(buttonFocus),
      `可访问性树「${snapshot.replace(/\s+/g, ' ').trim()}」，NVDA「${buttonFocus}」`,
    )

    // ② modal：受控属性是 visible（不是 open）；打开后焦点入内（落在对话框内按钮上即证焦点陷阱生效）
    await open('/en/components/modal.html')
    const modalState = await page.evaluate(async () => {
      const modal = document.querySelector('oas-modal')
      modal?.setAttribute('visible', '')
      await new Promise((r) => setTimeout(r, 1200))
      return { active: document.activeElement?.tagName ?? null }
    })
    await page.waitForTimeout(500)
    const modalFocus = await command('reportCurrentFocus', 700)
    record(
      'modal：打开后焦点入内（对话框内控件聚焦）',
      modalState.active === 'OAS-MODAL' && /按钮|button/i.test(modalFocus) && !/文档|document/i.test(modalFocus),
      `activeElement=${modalState.active}，焦点播报「${modalFocus}」`,
    )

    // ③ form：空提交后聚焦无效字段——内层控件 aria-invalid 经 status 通道落地，NVDA 播报「无效」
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
    await page.waitForTimeout(500)
    const formFocus = await command('reportCurrentFocus', 800)
    record(
      'form：无效字段聚焦播报（aria-invalid 经 status 通道落到内层控件）',
      formErr.invalid === 'true' && /错误的输入|无效|invalid/i.test(formFocus),
      `错误「${formErr.errText}」（内层 aria-invalid=${formErr.invalid}），播报「${formFocus}」`,
    )

    // ④ table：moveToNextTable 朗读表格角色 + 行列维度 + 当前格列名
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
  } finally {
    await browser.close()
    await nvda.stop()
  }

  const failed = results.filter((r) => !r.ok)
  console.log(`\n[a11y:nvda] ${results.length - failed.length}/${results.length} 通过`)
  if (failed.length > 0) {
    console.error(`失败场景：${failed.map((r) => r.name).join('、')}`)
    process.exit(1)
  }
}

main().catch((error) => {
  console.error('[a11y:nvda] 异常：', error)
  process.exit(1)
})
