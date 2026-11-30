#!/usr/bin/env node
/**
 * NVDA 屏幕阅读器实测通道（本地 opt-in，不进 CI——CI runner 没有读屏器）。
 *
 * 用法：
 *   1. 构建文档站并起静态服务：pnpm build && node scripts/e2e/serve-dist.mjs packages/docs/docs/.vitepress/dist 4204
 *   2. pnpm a11y:nvda（默认 http://localhost:4204，可用 --base 覆盖）
 *
 * 机制：Guidepup 驱动本机真实 NVDA（Windows 带 UI Access 的 guidepup 发行版），
 * Playwright 以有头模式打开页面并用 JS 制造焦点，Win32 SetForegroundWindow 把浏览器
 * 拉到 OS 前台（Playwright 的 bringToFront 在 Windows 上不保证前台），再用 NVDA 命令
 * （reportCurrentFocus / reportTitle / readActiveWindow）读取真实朗读文本并断言。
 *
 * 前置（一次性）：
 *   - npx @guidepup/setup install（下载 guidepup 的 NVDA 资产）
 *   - 首次运行会在 Windows 防火墙弹窗请求 NVDA 联网（guidepup 走本地 socket 通信）——
 *     必须点「允许访问」，否则 NVDA 只能读到系统对话框、读不到浏览器
 *   - 需要有头浏览器（NVDA 跟踪 OS 焦点事件）
 *
 * 断言口径：朗读文本用「包含」而非全等，且同时接受中英播报（NVDA 界面语言随系统）——
 * 关键语义必须在：角色（按钮/对话框/表格）、状态（已聚焦/Checked）、错误文案。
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
    'using System;',
    'using System.Runtime.InteropServices;',
    'using System.Text;',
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

/** 执行 NVDA 命令并返回朗读文本 */
async function command(name, settleMs = 500) {
  await nvda.perform(NVDAKeyCodeCommands[name])
  await new Promise((r) => setTimeout(r, settleMs))
  return (await nvda.lastSpokenPhrase()) ?? ''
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

  /** 打开页面并把浏览器拉到 OS 前台（每次场景切换后都要重拉，其他窗口随时可能抢焦点） */
  async function open(path) {
    await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(600)
    activateByTitle('OAS-UI')
    await page.waitForTimeout(600)
  }

  try {
    // ① button：名称 + 角色 + 聚焦状态（角色播报随 NVDA 界面语言：按钮 / button）
    await open('/en/components/button.html')
    await page.evaluate(() => {
      const btn = [...document.querySelectorAll('oas-button')].find((b) => b.getAttribute('type') === 'primary')
      btn?.focus()
    })
    await page.waitForTimeout(600)
    const buttonFocus = await command('reportCurrentFocus')
    record(
      'button：名称/角色/聚焦播报',
      /按钮|button/i.test(buttonFocus) && /focused|已聚焦/i.test(buttonFocus),
      `实际「${buttonFocus}」`,
    )

    // ② modal：置 open 后对话框角色播报 + 焦点入内（demo 触发器靠 oas-click，程序化点击不可靠，直接置属性更纯）
    await open('/en/components/modal.html')
    await page.evaluate(async () => {
      const modal = document.querySelector('oas-modal')
      modal?.setAttribute('open', '')
      await new Promise((r) => setTimeout(r, 800))
    })
    const modalFocus = await command('reportCurrentFocus', 800)
    record(
      'modal：对话框角色播报 + 焦点入内',
      /对话框|dialog/i.test(modalFocus) && /focused|已聚焦/i.test(modalFocus),
      `实际「${modalFocus}」`,
    )

    // ③ form：空提交后错误经 role=alert 断言性播报（本批修复项：错误位此前无 role/无关联）
    await open('/en/components/form.html')
    const formErr = await page.evaluate(async () => {
      const form = document.getElementById('form-phone-email')
      form?.submit()
      await new Promise((r) => setTimeout(r, 900))
      const errEl = form?.querySelector('.error-text, .warning-text')
      return {
        text: errEl?.textContent?.trim() ?? '',
        role: errEl?.getAttribute('role') ?? null,
        describedBy: form?.querySelector('oas-input')?.getAttribute('aria-describedby') ?? null,
      }
    })
    const formSpoken = await command('reportCurrentFocus', 400)
    const errSpoken = await nvda.lastSpokenPhrase()
    record(
      'form：校验错误断言性播报（role=alert）',
      formErr.role === 'alert' && formErr.text !== '' && String(formSpoken + ' ' + errSpoken).includes(formErr.text),
      `错误「${formErr.text}」（role=${formErr.role}, describedby=${formErr.describedBy}），播报「${formSpoken}」`,
    )

    // ④ table：表格容器聚焦后朗读表格角色（table 用原生语义 + 单停靠点容器，非 roving grid）
    await open('/en/components/table.html')
    await page.evaluate(() => {
      const scroll = document.querySelector('oas-table')?.shadowRoot?.querySelector('.table-scroll')
      if (scroll instanceof HTMLElement) scroll.focus()
    })
    const tableFocus = await command('reportCurrentFocus', 700)
    record('table：表格角色播报', /table|表格/i.test(tableFocus), `实际「${tableFocus}」`)

    // ⑤ checkbox：切换后状态朗读（checked / 已勾选）
    await open('/en/components/checkbox.html')
    await page.evaluate(async () => {
      const box = document.querySelector('oas-checkbox')
      const input = box?.shadowRoot?.querySelector('input')
      input?.focus()
      await new Promise((r) => setTimeout(r, 300))
      input?.click()
    })
    await page.waitForTimeout(400)
    const checkFocus = await command('reportCurrentFocus', 700)
    record('checkbox：勾选状态朗读', /checked|已勾选|勾选/i.test(checkFocus), `实际「${checkFocus}」`)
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
