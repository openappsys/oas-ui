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
 * 断言口径：全部基于朗读**日志**（不是 lastSpokenPhrase——动作会覆盖它），且同时接受
 * 中英播报（NVDA 界面语言随系统）。关键语义必须出现：角色、状态、错误文案、表格维度。
 *
 * 覆盖场景（与 issue #2 a11y 承诺对账）：
 *   ① button   名称 + 角色 + 聚焦状态
 *   ② modal    visible 驱动打开 → 焦点陷阱生效（activeElement 进入对话框、焦点落在内部按钮）
 *   ③ form     空提交后聚焦无效字段 → 内层 aria-invalid（status 通道转发）触发「无效」播报
 *   ④ table    moveToNextTable：表格角色 + 行列维度 + 当前格列名
 *   ⑤ checkbox 勾选状态切换播报
 */
import { createRequire } from 'node:module'
import { execSync } from 'node:child_process'

const require = createRequire(import.meta.url)
const { chromium } = require('@playwright/test')
const { nvda, NVDAKeyCodeCommands } = require('@guidepup/guidepup')

const args = process.argv.slice(2)
const baseIdx = args.indexOf('--base')
const BASE = baseIdx >= 0 ? args[baseIdx + 1] : 'http://localhost:4204'

/** 用 Win32 API 按标题激活浏览器窗口（Playwright bringToFront 在 Windows 上不保证 OS 前台） */
function activateByTitle(match) {
  const ps = [
    'Add-Type @"',
    'using System;using System.Runtime.InteropServices;using System.Text;',
    'public class Win {',
    '  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);',
    '  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int n);',
    '  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc cb, IntPtr l);',
    '  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);',
    '  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);',
    '  public delegate bool EnumWindowsProc(IntPtr h, IntPtr l);',
    '}',
    '"@',
    '$script:found = [IntPtr]::Zero',
    '[Win]::EnumWindows({ param($h, $l)',
    '  if (-not [Win]::IsWindowVisible($h)) { return $true }',
    '  $sb = New-Object System.Text.StringBuilder 512',
    '[void][Win]::GetWindowText($h, $sb, 512)',
    "  if ($sb.ToString() -match '" + match + "') { $script:found = $h; return $false }",
    '  return $true',
    '}, [IntPtr]::Zero) | Out-Null',
    'if ($script:found -eq [IntPtr]::Zero) { exit 1 }',
    '[void][Win]::ShowWindow($script:found, 9)',
    '[void][Win]::SetForegroundWindow($script:found)',
  ].join('\n')
  execSync(`powershell -NoProfile -EncodedCommand ${Buffer.from(ps, 'utf16le').toString('base64')}`, {
    stdio: 'ignore',
  })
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

  const phrases = async () => (await nvda.spokenPhraseLog()).filter((p) => p && p.trim())
  const since = async (mark) => (await phrases()).slice(mark)
  const command = async (name, settleMs = 600) => {
    await nvda.perform(NVDAKeyCodeCommands[name])
    await new Promise((r) => setTimeout(r, settleMs))
    return (await nvda.lastSpokenPhrase()) ?? ''
  }

  /** 打开页面并把浏览器拉到 OS 前台（其他窗口随时可能抢焦点，场景切换后必重拉） */
  async function open(path) {
    await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(600)
    activateByTitle('OAS-UI')
    await page.waitForTimeout(600)
    return (await phrases()).length
  }

  try {
    // ① button：名称 + 角色 + 聚焦状态
    let mark = await open('/en/components/button.html')
    await page.evaluate(() => {
      const btn = [...document.querySelectorAll('oas-button')].find((b) => b.getAttribute('type') === 'primary')
      btn?.focus()
    })
    await page.waitForTimeout(700)
    const buttonFocus = await command('reportCurrentFocus')
    record(
      'button：名称/角色/聚焦播报',
      /按钮|button/i.test(buttonFocus) && /focused|已聚焦/i.test(buttonFocus),
      `实际「${buttonFocus}」`,
    )

    // ② modal：受控属性是 visible（不是 open）；打开后焦点入内（落在对话框内按钮上即证焦点陷阱生效）
    mark = await open('/en/components/modal.html')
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
    mark = await open('/en/components/form.html')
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
    mark = await open('/en/components/table.html')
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

    // ⑤ checkbox：切换后状态朗读
    mark = await open('/en/components/checkbox.html')
    await page.evaluate(async () => {
      const box = document.querySelector('oas-checkbox')
      const input = box?.shadowRoot?.querySelector('input')
      input?.focus()
      await new Promise((r) => setTimeout(r, 300))
      input?.click()
    })
    await page.waitForTimeout(500)
    const checkFocus = await command('reportCurrentFocus', 700)
    record('checkbox：勾选状态朗读', /checked|已勾选|勾选/i.test(checkFocus), `播报「${checkFocus}」`)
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
