// 复核回归：slider——历史缺陷固化断言。

import { test, expect } from '@playwright/test'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { up, defocus, captureConsole, expectConsoleClean, gotoFixture } from './helpers'
import { renderToString } from '../../ssr/src/index.js'

// —— SSR DSD 真水合回归的浏览器侧产物 ——
// packages/ui/dist/form/slider/index.js（watch 实时更新的 per-component 产物）打成自包含
// 单文件 ESM。不能直连 dist/cdn.js：它是独立全量构建产物、不在 dev watch 覆盖范围，
// 直连会把陈旧代码送进浏览器（假失败）。产物放系统临时目录不入仓库；spec 内联构建
// 一次（每 worker 进程各一次，slider 单入口约 0.2s）——ssr-dsd.spec.ts 同款模式。
const REPO_ROOT = resolve(import.meta.dirname, '..', '..', '..')
const BUNDLE_DIR = join(tmpdir(), 'opencode', 'oas-slider-dsd-e2e')

function buildSliderBundle(): string {
  const entry = join(REPO_ROOT, 'packages', 'ui', 'dist', 'form', 'slider', 'index.js')
  if (!existsSync(entry)) {
    throw new Error(`[slider-dsd] 缺少 ${entry}：请先执行 pnpm --filter @oas-ui/ui build 再跑 e2e`)
  }
  const viteCli = join(REPO_ROOT, 'node_modules', 'vite', 'bin', 'vite.js')
  if (!existsSync(viteCli)) throw new Error(`[slider-dsd] 未找到 vite CLI：${viteCli}`)
  mkdirSync(BUNDLE_DIR, { recursive: true })
  // 按 worker 进程隔离产物文件，规避并发写同名文件
  const bundlePath = join(BUNDLE_DIR, `slider-${process.pid}.js`)
  const cfgPath = join(BUNDLE_DIR, `vite.slider-${process.pid}.config.mjs`)
  const cfg = [
    'export default {',
    `  root: ${JSON.stringify(REPO_ROOT.replaceAll('\\', '/'))},`,
    '  configFile: false,',
    "  logLevel: 'silent',",
    '  build: {',
    `    lib: { entry: ${JSON.stringify(entry.replaceAll('\\', '/'))}, formats: ['es'], fileName: () => ${JSON.stringify(`slider-${process.pid}.js`)} },`,
    `    outDir: ${JSON.stringify(BUNDLE_DIR.replaceAll('\\', '/'))},`,
    '    emptyOutDir: false,',
    '    minify: false,',
    '    sourcemap: false,',
    '  },',
    '}',
  ].join('\n')
  writeFileSync(cfgPath, cfg, 'utf8')
  const r = spawnSync(process.execPath, [viteCli, 'build', '--config', cfgPath], { encoding: 'utf8' })
  if (r.status !== 0 || !existsSync(bundlePath)) {
    throw new Error(`[slider-dsd] vite 单文件 bundle 构建失败（status=${r.status}）：\n${r.stdout}\n${r.stderr}`)
  }
  return bundlePath
}

const sliderBundlePath = buildSliderBundle()

/**
 * SSR DSD 真水合回归：渲染器在测试侧预渲染 DSD 页面（page.route 直出）+ 实时产物 bundle 升级。
 * 验证两件事（对应水合收养与缺省值两个缺陷）：
 *   1. 升级后真水合收养 SSR 既有把手/气泡/兼容槽——不出现两份 role="slider" / 两份 .thumb-tip；
 *   2. 无 value 属性时缺省值 0（aria-valuenow='0'、气泡 '0'）——不是真实浏览器对
 *      input[type=range] 赋空串触发的 (min+max)/2 中点复位 50。
 */
async function gotoSsrPage(page: import('@playwright/test').Page, attrs: Record<string, string>) {
  const dsd = await renderToString('oas-slider', attrs, '')
  const html =
    `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width, initial-scale=1">` +
    `<style>html, body { margin: 0; padding: 0; }</style></head><body>${dsd}` +
    `<script type="module">import '/__oas_slider_bundle__/bundle.js'; window.__oasSliderReady = true</script></body></html>`
  await page.route('**/__oas_slider_ssr__', (route) =>
    route.fulfill({ contentType: 'text/html; charset=utf-8', body: html }),
  )
  await page.route('**/__oas_slider_bundle__/**', (route) =>
    route.fulfill({ path: sliderBundlePath, contentType: 'text/javascript; charset=utf-8' }),
  )
  await page.goto('/__oas_slider_ssr__', { waitUntil: 'domcontentloaded' })
  // 等 bundle 加载 + upgrade + 真水合完成（SSR 指纹被消费 = hydrate 接管或回退 render 均已完成）
  await page.waitForFunction(
    () => {
      const el = document.querySelector('oas-slider')
      return (
        (window as unknown as { __oasSliderReady?: boolean }).__oasSliderReady === true &&
        customElements.get('oas-slider') != null &&
        el?.shadowRoot != null &&
        el.shadowRoot.querySelector('meta[data-oas-ssr]') == null
      )
    },
    null,
    { timeout: 15000 },
  )
}

test('slider SSR DSD 水合：收养不重建 + 缺省值 0（非浏览器中点复位 50）+ 真实键盘可用', async ({ page }) => {
  captureConsole(page)
  await gotoSsrPage(page, {})
  const r = await page.evaluate(() => {
    const root = document.querySelector('oas-slider')!.shadowRoot!
    const tracks = [...root.querySelectorAll<HTMLInputElement>('input[part="track"]')]
    return {
      tracks: tracks.length,
      tips: [...root.querySelectorAll<HTMLElement>('.thumb-tip')].map((t) => t.textContent),
      ariaNow: tracks[0]?.getAttribute('aria-valuenow'),
      value: tracks[0]?.value,
      legacyRange: root.querySelectorAll('input[data-role="range"][aria-hidden="true"]').length,
      legacyNum: root.querySelectorAll('input[data-role="num"][aria-hidden="true"]').length,
      fillPct: root.querySelector<HTMLElement>('.fill')?.dataset.pct,
    }
  })
  expect(r.tracks, '水合后可聚焦把手恰 1 个（SSR 节点 + 重复创建 = 2 即缺陷）').toBe(1)
  expect(r.tips, '值气泡恰 1 个且文本为 0').toEqual(['0'])
  expect(r.ariaNow, 'aria-valuenow 缺省 0').toBe('0')
  expect(r.value, '把手 value 缺省 0（真实浏览器不能落中点 50）').toBe('0')
  expect(r.legacyRange, 'range 兼容槽恰 1 份').toBe(1)
  expect(r.legacyNum, 'num 兼容槽恰 1 份').toBe(1)
  expect(r.fillPct).toBe('0')

  // 真实键盘 ArrowRight（信任事件 → 原生步进 0→1 → input 事件 → 组件联动）：
  // 页面可见反馈 = aria-valuenow / value / 填充宽度 / 宿主 value 属性同步更新
  await page.evaluate(() => {
    const input = document
      .querySelector('oas-slider')!
      .shadowRoot!.querySelector<HTMLInputElement>('input[part="track"]')!
    input.focus()
  })
  await page.keyboard.press('ArrowRight')
  await page.waitForFunction(
    () =>
      document
        .querySelector('oas-slider')
        ?.shadowRoot?.querySelector<HTMLInputElement>('input[part="track"]')
        ?.getAttribute('aria-valuenow') === '1',
    null,
    { timeout: 5000 },
  )
  const after = await page.evaluate(() => {
    const el = document.querySelector('oas-slider')!
    const root = el.shadowRoot!
    return {
      value: root.querySelector<HTMLInputElement>('input[part="track"]')!.value,
      fillPct: root.querySelector<HTMLElement>('.fill')!.dataset.pct,
      hostAttr: el.getAttribute('value'),
    }
  })
  expect(after.value).toBe('1')
  expect(after.fillPct, '填充区随值推进（可见反馈）').toBe('1')
  expect(after.hostAttr, '宿主 value 属性同步').toBe('1')
  await expectConsoleClean(page)
})

test('slider SSR DSD 水合（value=30）：值保持 30、结构不重建、console 零告警', async ({ page }) => {
  captureConsole(page)
  await gotoSsrPage(page, { value: '30' })
  const r = await page.evaluate(() => {
    const root = document.querySelector('oas-slider')!.shadowRoot!
    const tracks = [...root.querySelectorAll<HTMLInputElement>('input[part="track"]')]
    return {
      tracks: tracks.length,
      tips: [...root.querySelectorAll<HTMLElement>('.thumb-tip')].map((t) => t.textContent),
      ariaNow: tracks[0]?.getAttribute('aria-valuenow'),
      value: tracks[0]?.value,
      fillPct: root.querySelector<HTMLElement>('.fill')?.dataset.pct,
    }
  })
  expect(r.tracks, '水合后把手恰 1 个').toBe(1)
  expect(r.tips, '值气泡恰 1 个且文本为 30').toEqual(['30'])
  expect(r.ariaNow).toBe('30')
  expect(r.value, '真实浏览器中 SSR 把手 value 被同步回 30（而非序列化丢失后的中点）').toBe('30')
  expect(r.fillPct).toBe('30')
  await expectConsoleClean(page)
})

test('slider show-input：拖动滑块实时更新输入框、输入数字防抖后驱动滑块', async ({ page }) => {
  await page.goto('/components/slider.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-slider[show-input]')
  const el = page.locator('oas-slider[show-input]').first()
  // 初始：输入框与滑块数值一致
  const r0 = await el.evaluate((node) => {
    const root = node.shadowRoot!
    const input = root.querySelector<HTMLInputElement>('[data-role="range"]')!
    const num = root.querySelector<HTMLInputElement>('[data-role="num"]')!
    return { range: Number(input.value), num: num.value }
  })
  expect(r0.num).toBe(String(r0.range))
  // 拖动滑块（派发 input）→ 输入框实时更新
  await el.evaluate((node) => {
    const root = node.shadowRoot!
    const input = root.querySelector<HTMLInputElement>('[data-role="range"]')!
    input.value = '77'
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  const r1 = await el.evaluate((node) => {
    const root = node.shadowRoot!
    return root.querySelector<HTMLInputElement>('[data-role="num"]')!.value
  })
  expect(r1).toBe('77')
  // 输入数字 → 防抖（300ms）后驱动滑块
  await el.evaluate((node) => {
    const root = node.shadowRoot!
    const num = root.querySelector<HTMLInputElement>('[data-role="num"]')!
    num.value = '35'
    num.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await page.waitForFunction(
    () => {
      const el = document.querySelector('oas-slider[show-input]')
      const input = el?.shadowRoot?.querySelector<HTMLInputElement>('[data-role="range"]')
      return input != null && Number(input.value) === 35
    },
    null,
    { timeout: 5000 },
  )
})

test('slider range：双滑块区间 + 双输入框联动且方向反向（reverse）生效', async ({ page }) => {
  await page.goto('/components/slider.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-slider[range][show-input]')
  const r = await page.evaluate(() => {
    const el = document.querySelector('oas-slider[range][show-input]')!
    const root = el.shadowRoot!
    const min = root.querySelector<HTMLInputElement>('[data-role="range-min"]')!
    const max = root.querySelector<HTMLInputElement>('[data-role="range-max"]')!
    const numMin = root.querySelector<HTMLInputElement>('[data-role="num-min"]')!
    const numMax = root.querySelector<HTMLInputElement>('[data-role="num-max"]')!
    const fill = root.querySelector<HTMLElement>('.fill')!
    const trackW = max.getBoundingClientRect().width
    const THUMB = 14
    // 填充边与原生 thumb 中心同公式对齐：pct×(长-直径)（px，见组件内注释）
    const expectedFillW = ((80 - 20) / 100) * (trackW - THUMB)
    return {
      min: Number(min.value),
      max: Number(max.value),
      numMin: numMin.value,
      numMax: numMax.value,
      fillWidthPx: parseFloat(fill.style.width),
      expectedFillW,
      fillUnit: fill.style.width.endsWith('px'),
      minAria: min.getAttribute('aria-label'),
      maxAria: max.getAttribute('aria-label'),
    }
  })
  expect(r.min).toBe(20)
  expect(r.max).toBe(80)
  expect(r.numMin).toBe('20')
  expect(r.numMax).toBe('80')
  expect(r.fillUnit, '有布局尺寸时 fill 应按像素定位（与 thumb 中心同公式）').toBe(true)
  expect(Math.abs(r.fillWidthPx - r.expectedFillW), 'fill 宽应等于双 thumb 中心距').toBeLessThanOrEqual(1.5)
  expect(r.minAria).toBe('最小值')
  expect(r.maxAria).toBe('最大值')

  // reverse demo：方向反转 + 填充区从右端起（值 60 → 镜像 40%，thumb 中心 = 0.4×(长-直径)+半径）
  await up(page, 'oas-slider[reverse]')
  const rev = await page.evaluate(() => {
    const el = document.querySelector('oas-slider[reverse]')!
    const root = el.shadowRoot!
    const input = root.querySelector<HTMLInputElement>('[data-role="range"]')!
    const fill = root.querySelector<HTMLElement>('.fill')!
    const trackW = input.getBoundingClientRect().width
    const THUMB = 14
    return {
      dir: input.getAttribute('dir'),
      fillLeft: fill.style.left,
      fillLeftExpected: 0.4 * (trackW - THUMB) + THUMB / 2,
      fillRight: fill.style.right,
      fillWidth: fill.style.width,
      ariaLabel: input.getAttribute('aria-label'),
      ariaNow: input.getAttribute('aria-valuenow'),
    }
  })
  expect(rev.dir).toBe('rtl')
  expect(parseFloat(rev.fillLeft), 'reverse 填充左边应与 thumb 中心同公式（px）').toBeCloseTo(rev.fillLeftExpected, 0)
  expect(rev.fillRight).toBe('')
  expect(parseFloat(rev.fillWidth)).toBe(190.6)
  expect(rev.ariaLabel).toBe('滑块')
  expect(rev.ariaNow).toBe('60')
})

test('slider custom-thumb：模板内容克隆进滑块、值气泡显示当前值、原生 thumb 隐藏', async ({ page }) => {
  await page.goto('/components/slider.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-slider[show-tooltip]')
  const r = await page.evaluate(() => {
    const el = document.querySelector('oas-slider[show-tooltip]')!
    const root = el.shadowRoot!
    const thumb = root.querySelector<HTMLElement>('.custom-thumb[data-thumb="value"]')!
    return {
      visible: !thumb.hidden,
      content: thumb.querySelector('.thumb-content')?.textContent ?? '',
      tip: thumb.querySelector('.thumb-tip')?.textContent ?? '',
      tipVisible: !thumb.querySelector('.thumb-tip')?.hasAttribute('hidden'),
      nativeHidden: el.hasAttribute('data-custom-thumb'),
      dataPct: thumb.getAttribute('data-pct'),
    }
  })
  expect(r.visible).toBe(true)
  expect(r.content).toContain('🎯')
  expect(r.tip).toBe('60')
  expect(r.tipVisible).toBe(true)
  expect(r.nativeHidden).toBe(true)
  expect(parseFloat(r.dataPct ?? '')).toBe(60)
})

test('slider 基础用法：自定义滑块/数值输入区 hidden 真实隐藏（默认与拖动后均无残留圆环）', async ({ page }) => {
  // 曾现 bug：.custom-thumb{display:flex} 压过 UA [hidden] 规则 → 三个自定义滑块恒可见：
  // 默认态全堆在 left:0（轨道起点多一个白圈，被误认为正常）；一拖动车 'value' 滑块被定位
  // 到值位置后松手 hidden=true 仍显示 → 原生蓝 thumb 旁残留白圈（双滑块假象）。
  // 同类根因：.inputs{display:flex} 在无 show-input 时同样压过 hidden（空容器白占 flex gap）。
  await page.goto('/components/slider.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-slider')
  const probe = () =>
    page.evaluate(() => {
      const el = document.querySelector('oas-slider')!
      const sr = el.shadowRoot!
      // N 把手泛化后自定义滑块按需懒创建（缺省不存在 = 无残留）；缺席与 none 同为「不可见」
      const disp = (sel: string) => {
        const n = sr.querySelector(sel)
        return n ? getComputedStyle(n).display : 'absent'
      }
      return {
        valueThumb: disp('.custom-thumb[data-thumb="value"]'),
        minThumb: disp('.custom-thumb[data-thumb="min"]'),
        maxThumb: disp('.custom-thumb[data-thumb="max"]'),
        inputs: disp('.inputs'),
      }
    })
  const before = await probe()
  expect(before.valueThumb, '默认态 value 自定义滑块应隐藏').toMatch(/^(absent|none)$/)
  expect(before.minThumb, '默认态 min 自定义滑块应隐藏').toMatch(/^(absent|none)$/)
  expect(before.maxThumb, '默认态 max 自定义滑块应隐藏').toMatch(/^(absent|none)$/)
  expect(before.inputs, '无 show-input 时数值输入区应隐藏').toBe('none')
  // 模拟拖动（input→change 全程），松手后不得残留任何自定义滑块
  await page.evaluate(() => {
    const input = document
      .querySelector('oas-slider')!
      .shadowRoot!.querySelector<HTMLInputElement>('input[data-role="range"]')!
    input.value = '70'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  const after = await probe()
  expect(after.valueThumb, '拖动后 value 自定义滑块不得残留').toMatch(/^(absent|none)$/)
  expect(after.minThumb, '拖动后 min 自定义滑块不得残留').toMatch(/^(absent|none)$/)
  expect(after.maxThumb, '拖动后 max 自定义滑块不得残留').toMatch(/^(absent|none)$/)
})

test('slider range：拖动中自定义滑块中心与原生 thumb 中心对齐（无半径跳变）', async ({ page }) => {
  // 曾现 bug：thumbLeft() 返回的是原生 thumb「左缘」公式 pct*(w-size)，但 .custom-thumb 以
  // translate(-50%,-50%) 把它当「中心」用 → 拖动中空心环偏左半个直径（7px），松手切回
  // 原生实心 thumb 瞬间右跳 7px（用户感知「空心的会移位」）。
  await page.goto('/components/slider.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-slider[range]')
  const r = await page.evaluate(() => {
    const el = document.querySelector('oas-slider[range]')!
    const sr = el.shadowRoot!
    const maxInput = sr.querySelector<HTMLInputElement>('input[data-role="range-max"]')!
    // 进入拖动态（dragging=true → overlay 启用，custom-thumb 显示）
    maxInput.value = '60'
    maxInput.dispatchEvent(new Event('input', { bubbles: true }))
    const rect = maxInput.getBoundingClientRect()
    const min = Number(maxInput.min)
    const max = Number(maxInput.max)
    const v = Number(maxInput.value)
    const THUMB = 14
    // 原生 thumb 中心公式：左缘 pct*(w-size) + 半径 size/2
    const nativeCx = rect.left + ((v - min) / (max - min)) * (rect.width - THUMB) + THUMB / 2
    const th = sr.querySelector<HTMLElement>('.custom-thumb[data-thumb="max"]')!
    const tr = th.getBoundingClientRect()
    return {
      visible: getComputedStyle(th).display !== 'none',
      delta: tr.left + tr.width / 2 - nativeCx,
    }
  })
  expect(r.visible, '拖动中自定义滑块应显示').toBe(true)
  expect(Math.abs(r.delta), '自定义滑块中心与原生 thumb 中心偏差不得超 1.5px').toBeLessThanOrEqual(1.5)
})

test('slider range：pointerdown 提升 input z-index 后蓝色填充仍可见（灰轨道不得盖住 fill）', async ({ page }) => {
  // 曾现 bug：range 模式 pointerdown 把目标 input 提 z-index 抢拖动权，但原生 input 的
  // 灰色轨道背景（::-webkit-slider-runnable-track）随之上浮盖住 .fill → 蓝色区间填充
  // 消失（dark 下 20-77 之间无蓝条）。修复：灰轨道下沉到 .track-wrap::before 底层，
  // 原生 track 背景透明，z-index 提升只影响 thumb 命中、不遮视觉。
  await page.goto('/components/slider.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-slider[range]')
  const r = await page.evaluate(() => {
    const el = document.querySelector('oas-slider[range]')!
    const sr = el.shadowRoot!
    const wrap = sr.querySelector<HTMLElement>('.track-wrap')!
    const maxInput = sr.querySelector<HTMLInputElement>('input[data-role="range-max"]')!
    const rect = wrap.getBoundingClientRect()
    // 等价真实按下：pointerdown 冒泡到 wrap，触发 z-index 提升逻辑
    maxInput.dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        clientX: rect.left + rect.width * 0.8,
        clientY: rect.top + rect.height / 2,
      }),
    )
    const fill = sr.querySelector<HTMLElement>('.fill')!
    const fr = fill.getBoundingClientRect()
    const fillCs = getComputedStyle(fill)
    // 期望填充宽的现算口径（与组件像素换算同源、与引擎无关）：填充区跨「值区间两端 thumb 中心」，
    // 即 值区间比例 × (轨道长 − thumb 直径)。轨道长取输入框 clientWidth（组件同源），
    // thumb 直径取 CSS 变量（各尺寸档与组件常量表成对维护）。
    const thumbSizeRaw = Number.parseFloat(getComputedStyle(el).getPropertyValue('--oas-slider-thumb-size'))
    const thumbSize = Number.isFinite(thumbSizeRaw) && thumbSizeRaw > 0 ? thumbSizeRaw : 14
    const rawValue = el.getAttribute('value') ?? ''
    // 值源同组件解析口径：JSON 数组（规范形态）或逗号分隔旧形态
    const rangeVal = (rawValue.trim().startsWith('[') ? JSON.parse(rawValue) : rawValue.split(',')) as number[]
    const lo = Number(rangeVal[0] ?? 0)
    const hi = Number(rangeVal[rangeVal.length - 1] ?? 0)
    const min = Number(el.getAttribute('min') ?? 0)
    const max = Number(el.getAttribute('max') ?? 100)
    const travel = Math.max(maxInput.clientWidth - thumbSize, 0)
    const expectedFillWidth = ((hi - lo) / (max - min || 1)) * travel
    // 伪元素按引擎取：Firefox 无 webkit 伪（返回空），取 ::-moz-range-track；组件双侧均已声明透明
    const webkitTrackBg = getComputedStyle(maxInput, '::-webkit-slider-runnable-track').backgroundColor
    const mozTrackBg = getComputedStyle(maxInput, '::-moz-range-track').backgroundColor
    const trackBg = webkitTrackBg || mozTrackBg
    // 兜底证据链：WebKit 对 UA 伪元素的 getComputedStyle 返回空声明（实测 style len=0），
    // 且 shadow root 的 styleSheets 在该引擎为空——改读组件注入的样式文本中轨道伪元素的声明
    // （同一契约的结构化证据：灰轨道下沉到底层伪元素后原生轨道必须声明 transparent）
    const styleText = (
      window as unknown as { __oasShadowStyleText: (root: ShadowRoot) => string }
    ).__oasShadowStyleText(sr)
    return {
      fillWidth: fr.width,
      expectedFillWidth,
      fillBg: fillCs.backgroundColor,
      fillVisible: fillCs.display !== 'none' && fillCs.visibility !== 'hidden',
      trackBg,
      styleText,
      raisedZ: maxInput.style.zIndex,
    }
  })
  // 语义不变量：fill 宽 = 值区间对应的 thumb 中心跨距（DOM 现算，非按引擎校准的常数）。
  // 容差理由：组件按像素换算，但各引擎对行内文本度量/亚像素取整的处理不同——WebKit Linux
  // 的 show-input 区域宽与 Chromium 差 ~1px，fill 宽随之差 ~0.6px；故比较「按值比例现算的
  // 跨距」并按 ±1%（不小于 2px）容差，既守住「填充确实按值铺满区间」的语义，又不锁死引擎像素。
  const fillTolerance = Math.max(r.expectedFillWidth * 0.01, 2)
  expect(
    Math.abs(r.fillWidth - r.expectedFillWidth),
    `fill 宽应等于值区间对应的 thumb 中心跨距（实得 ${r.fillWidth.toFixed(1)}px，按值现算 ${r.expectedFillWidth.toFixed(1)}px）`,
  ).toBeLessThanOrEqual(fillTolerance)
  expect(r.fillVisible, 'fill 应可见').toBe(true)
  expect(r.fillBg, 'fill 应为 primary 填充色').not.toMatch(/transparent|rgba\(0, 0, 0, 0\)/)
  expect(r.raisedZ, 'pointerdown 后 z-index 提升逻辑仍应生效').toBe('2')
  // 视觉遮挡根因锁定：原生轨道背景必须透明，否则 z-index 提升后灰轨道盖住 fill
  if (r.trackBg) {
    expect(r.trackBg, '原生轨道背景应透明（灰轨道由底层伪元素承担）').toMatch(/transparent|rgba\(0, 0, 0, 0\)/)
  } else {
    // 读不到伪元素 computed 样式的引擎（WebKit）：退化为「声明必须透明」的同一契约检查
    // （双伪元素分引擎书写，任一条命中即可；两侧都必须声明 transparent 才不遮挡）
    const declared = [...r.styleText.matchAll(/(-webkit-slider-runnable-track|-moz-range-track)\s*\{([^}]*)\}/g)]
    // 两侧伪元素都必须有透明声明（WebKit/Firefox 各一条；缺一条则该引擎的灰轨道会盖住 fill）
    expect(declared.map(([, selector]) => selector).sort(), '双引擎轨道伪元素声明齐全（否则断言空转）').toEqual([
      '-moz-range-track',
      '-webkit-slider-runnable-track',
    ])
    for (const [, selector, body] of declared) {
      expect(body, `${selector} 的背景必须声明 transparent`).toMatch(
        /background[^;]*:\s*(transparent|rgba\(0,\s*0,\s*0,\s*0\))/,
      )
    }
  }
})

test('slider vertical：data-vertical 镜像、orient/aria-orientation 同步、填充换 top 轴', async ({ page }) => {
  await page.goto('/components/slider.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-slider[vertical]')
  const r = await page.evaluate(() => {
    const el = document.querySelector('oas-slider[vertical]')!
    const root = el.shadowRoot!
    const input = root.querySelector<HTMLInputElement>('[data-role="range"]')!
    const fill = root.querySelector<HTMLElement>('.fill')!
    const trackH = input.getBoundingClientRect().height
    const THUMB = 14
    return {
      hostVertical: el.hasAttribute('data-vertical'),
      orient: input.getAttribute('orient'),
      ariaOrientation: input.getAttribute('aria-orientation'),
      fillTop: fill.style.top,
      // 垂直 min 在下：值 40 → 填充从底部（min 端）向上延伸到值 40 的 thumb 中心
      fillTopExpected: (1 - 40 / 100) * (trackH - THUMB) + THUMB / 2,
      // 新几何：填充从轨道底边贴边到值 thumb 中心（修掉起点灰缝后），高 = 轨长 - thumb 中心
      fillHeightExpected: trackH - ((1 - 40 / 100) * (trackH - THUMB) + THUMB / 2),
      fillHeight: fill.style.height,
      fillLeft: fill.style.left,
      trackH,
    }
  })
  expect(r.hostVertical).toBe(true)
  expect(r.orient).toBe('vertical')
  expect(r.ariaOrientation).toBe('vertical')
  // fill 上缘 = 值 40 的 thumb 中心（0.6×(轨长-直径)+半径），高 = 40% 行程
  expect(parseFloat(r.fillTop), '垂直 fill 上缘应等于值 thumb 中心（px，min 在下）').toBeCloseTo(r.fillTopExpected, 0)
  expect(Math.abs(parseFloat(r.fillHeight) - r.fillHeightExpected), '垂直 fill 高应为值占比行程').toBeLessThanOrEqual(
    1.5,
  )
  expect(r.fillLeft).toBe('')
})

test('slider tooltip 格式化双通道：format 模板串与 formatTooltip 函数同源进 aria-valuetext', async ({ page }) => {
  await page.goto('/components/slider.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-slider[format]')
  const tpl = await page.evaluate(() => {
    const el = document.querySelector('oas-slider[format]')!
    const root = el.shadowRoot!
    const thumb = root.querySelector<HTMLElement>('.custom-thumb[data-thumb="value"]')!
    return {
      tip: thumb.querySelector('.thumb-tip')?.textContent ?? '',
      valueText: root.querySelector<HTMLInputElement>('[data-role="range"]')!.getAttribute('aria-valuetext'),
    }
  })
  expect(tpl.tip).toBe('40%')
  expect(tpl.valueText).toBe('40%')
  // formatTooltip 函数通道（onMounted 赋值 Intl 货币格式化，tooltip-always 常显）
  const fn = await page.evaluate(() => {
    const el = document.getElementById('slider-fn-format') as (Element & { formatTooltip?: unknown }) | null
    if (!el || typeof el.formatTooltip !== 'function') return null
    const root = el.shadowRoot!
    const thumb = root.querySelector<HTMLElement>('.custom-thumb[data-thumb="value"]')!
    return {
      tip: thumb.querySelector('.thumb-tip')?.textContent ?? '',
      tipVisible: !thumb.querySelector('.thumb-tip')?.hasAttribute('hidden'),
    }
  })
  expect(fn!.tip).toContain('120')
  expect(fn!.tipVisible).toBe(true)
})

test('slider step="mark"：拖动值吸附最近刻度（marks 外连续值不可选）', async ({ page }) => {
  await page.goto('/components/slider.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-slider[step="mark"]')
  const r = await page.evaluate(() => {
    const el = document.querySelector('oas-slider[step="mark"]')!
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[data-role="range"]')!
    input.value = '45'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    return {
      value: Number(input.value),
      attr: el.getAttribute('value'),
      step: input.step,
    }
  })
  expect(r.value).toBe(30)
  expect(r.attr).toBe('30')
  expect(r.step).toBe('any')
})

test('slider show-stops：按 step 渲染刻度点且无标签节点', async ({ page }) => {
  await page.goto('/components/slider.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-slider[show-stops]')
  const r = await page.evaluate(() => {
    const el = document.querySelector('oas-slider[show-stops]')!
    const marks = el.shadowRoot!.querySelector<HTMLElement>('.marks')!
    return {
      hidden: marks.hidden,
      count: marks.querySelectorAll('.mark').length,
      // 现算期望源：值域按 step 等分（刻度点数 = (max-min)/step + 1）
      min: Number(el.getAttribute('min')),
      max: Number(el.getAttribute('max')),
      step: Number(el.getAttribute('step')),
      labels: marks.querySelectorAll('.mark-label').length,
    }
  })
  expect(r.hidden).toBe(false)
  expect(r.count, '刻度点数 = (max-min)/step + 1').toBe((r.max - r.min) / r.step + 1)
  expect(r.labels).toBe(0)
})

test('slider start-point：填充从中点起向值延伸（温度计）', async ({ page }) => {
  await page.goto('/components/slider.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-slider[start-point]')
  const r = await page.evaluate(() => {
    const el = document.querySelector('oas-slider[start-point]')!
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[data-role="range"]')!
    const fill = el.shadowRoot!.querySelector<HTMLElement>('.fill')!
    const trackW = input.getBoundingClientRect().width
    const THUMB = 14
    // min -50 / max 50 / start-point 0 / value 12：填充 [50%, 62%]（thumb 中心同公式，px）
    return {
      left: parseFloat(fill.style.left),
      leftExpected: 0.5 * (trackW - THUMB) + THUMB / 2,
      width: parseFloat(fill.style.width),
      widthExpected: 0.12 * (trackW - THUMB),
    }
  })
  expect(Math.abs(r.left - r.leftExpected), 'start-point 填充左边应在 50% thumb 中心').toBeLessThanOrEqual(1.5)
  expect(Math.abs(r.width - r.widthExpected), 'start-point 填充宽应覆盖 50%→62% 行程').toBeLessThanOrEqual(1.5)
})

test('slider readonly：pointerdown 被拦截且 input 不禁用、aria-readonly 同步', async ({ page }) => {
  await page.goto('/components/slider.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-slider[readonly]')
  const r = await page.evaluate(() => {
    const el = document.querySelector('oas-slider[readonly]')!
    const root = el.shadowRoot!
    const input = root.querySelector<HTMLInputElement>('[data-role="range"]')!
    const e = new Event('pointerdown', { cancelable: true })
    root.querySelector('.track-wrap')!.dispatchEvent(e)
    return {
      disabled: input.disabled,
      ariaReadonly: input.getAttribute('aria-readonly'),
      hostReadonly: el.hasAttribute('data-readonly'),
      prevented: e.defaultPrevented,
    }
  })
  expect(r.disabled).toBe(false)
  expect(r.ariaReadonly).toBe('true')
  expect(r.hostReadonly).toBe(true)
  expect(r.prevented).toBe(true)
})

test('slider 键盘大步进：PageUp 按默认 10×step 跳进并派发事件', async ({ page }) => {
  await page.goto('/components/slider.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-slider[large-step]')
  const r = await page.evaluate(() => {
    const el = document.querySelector('oas-slider[large-step]')!
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[data-role="range"]')!
    let inputEvents = 0
    let changeEvents = 0
    el.addEventListener('oas-input', () => inputEvents++)
    el.addEventListener('oas-change', () => changeEvents++)
    const e = new KeyboardEvent('keydown', {
      key: 'PageUp',
      bubbles: true,
      cancelable: true,
    })
    input.dispatchEvent(e)
    return {
      value: Number(input.value),
      attr: el.getAttribute('value'),
      prevented: e.defaultPrevented,
      inputEvents,
      changeEvents,
    }
  })
  expect(r.value).toBe(75)
  expect(r.attr).toBe('75')
  expect(r.prevented).toBe(true)
  expect(r.inputEvents).toBe(1)
  expect(r.changeEvents).toBe(1)
})

test('slider vertical：真实鼠标拖动可改值（pointer 接管）+ 输入框拉满轨道高度', async ({ page }) => {
  // 曾现 bug：垂直用 writing-mode 实现，Chromium 原生竖直拖拽 hit-test 失效拖不动
  // （value 40→40），且 input 未显式高度（默认 20px）导致原生轨道缩在顶部、
  // 填充/thumb/tooltip 全面错位。修复：input 拉满轨道高度 + 原生 thumb 隐藏 +
  // .custom-thumb 视觉 + pointer 事件接管拖动。
  await page.goto('/components/slider.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-slider[vertical]')
  const layout = await page.evaluate(() => {
    const el = document.querySelector('oas-slider[vertical]')!
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[data-role="range"]')!
    const thumb = el.shadowRoot!.querySelector<HTMLElement>('.custom-thumb[data-thumb="value"]')!
    const trackWrap = el.shadowRoot!.querySelector<HTMLElement>('.track-wrap')!
    return {
      inputH: input.getBoundingClientRect().height,
      wrapH: trackWrap.getBoundingClientRect().height,
      thumbVisible: getComputedStyle(thumb).display !== 'none',
    }
  })
  expect(layout.inputH, '垂直 input 应拉满轨道高度（不再是默认 20px）').toBe(layout.wrapH)
  expect(layout.thumbVisible, '垂直模式 custom-thumb 恒可见（承担默认拇指视觉）').toBe(true)

  // 真实鼠标拖动：min 在下，向上拖值变大
  const el = page.locator('oas-slider[vertical]').first()
  await el.scrollIntoViewIfNeeded()
  const box = await el.boundingBox()
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height * 0.7)
  await page.mouse.down()
  for (let i = 1; i <= 8; i++) {
    // 逐帧 CDP move 本身有序到达，值更新在 pointermove 处理器内同步完成，无需步进间隔
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height * 0.7 - i * 10)
  }
  await page.mouse.up()
  const after = await page.evaluate(() => document.querySelector('oas-slider[vertical]')!.getAttribute('value'))
  expect(Number(after), '垂直拖动应使值变化（向上拖 → 值变大）').toBeGreaterThan(40)
})

test('slider 水平拇指在填充末端保持完整圆（底色描边，不再「半圆融入」破相）', async ({ page }) => {
  // 曾现 bug：纯色 thumb 跨在蓝色填充末端时，与填充同色的半圆融入填充，
  // 视觉上像「错位半圆」。修复：thumb 加底色描边。Chromium getComputedStyle
  // 不支持 range 伪元素（回退返回元素自身样式），断言走像素：扫描 thumb 中心行，
  // 描边会把「填充+thumb」的连续蓝色断成两段。
  await page.goto('/components/slider.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-slider')
  // 自包含夹具：显式设非零值使拇指左侧存在填充段（缺省 value=0 时拇指贴最左端、左侧无填充，
  // 不能隐式依赖旧版空值被原生 range 复位为中点 50 的行为）
  await page.evaluate(() => document.querySelector('oas-slider')!.setAttribute('value', '50'))
  // .fill 带宽度过渡（--oas-transition-fast）：原生拇指即时到位而填充仍在动画途中时，
  // 截图会只扫到拇指 1 段蓝——先等填充右缘抵达拇指中心再截像素（锚定稳态，不靠 sleep）
  await expect
    .poll(
      async () =>
        page.evaluate(() => {
          const el = document.querySelector('oas-slider')!
          const fill = el.shadowRoot!.querySelector<HTMLElement>('.fill')!
          const input = el.shadowRoot!.querySelector<HTMLInputElement>('input[data-role="range"]')!
          const ir = input.getBoundingClientRect()
          const thumbCx = ir.left + 0.5 * (ir.width - 14) + 7
          return fill.getBoundingClientRect().right >= thumbCx - 1
        }),
      { timeout: 3000 },
    )
    .toBe(true)
  const clip = await page.evaluate(() => {
    const el = document.querySelector('oas-slider')!
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('input[data-role="range"]')!
    const ir = input.getBoundingClientRect()
    const min = Number(input.min || 0)
    const max = Number(input.max || 100)
    const v = Number(input.value || (min + max) / 2)
    const THUMB = 14
    const cx = ir.left + ((v - min) / (max - min)) * (ir.width - THUMB) + THUMB / 2
    const cy = ir.top + ir.height / 2
    return { x: cx - 60, y: cy - 12, width: 120, height: 24 }
  })
  const buf = await page.screenshot({ clip })
  const runs = await page.evaluate(async (b64) => {
    const img = new Image()
    img.src = 'data:image/png;base64,' + b64
    await img.decode()
    const c = document.createElement('canvas')
    c.width = img.width
    c.height = img.height
    const g = c.getContext('2d')!
    g.drawImage(img, 0, 0)
    const row = Math.floor(img.height / 2)
    const d = g.getImageData(0, row, img.width, 1).data
    const isBlue = (i: number) => (d[i + 2] ?? 0) > 150 && (d[i + 2] ?? 0) - (d[i] ?? 0) > 60 && (d[i + 1] ?? 0) < 190
    let runs = 0
    let inBlue = false
    for (let x = 0; x < img.width; x++) {
      const blue = isBlue(x * 4)
      if (blue && !inBlue) runs++
      inBlue = blue
    }
    return runs
  }, buf.toString('base64'))
  expect(runs, 'thumb 中心行应出现 ≥2 段蓝色（描边把填充与圆盘断开），无描边时融合为 1 段').toBeGreaterThanOrEqual(2)
})

test('slider 范围模式双拇指叠层对齐轨道中线 + 单值填充起点贴边（无拇指半径灰缝）', async ({ page }) => {
  // 缺陷固化（用户实测）：①range 模式 min/max 两个原生 input 是相对定位正常流上下堆叠，
  // max 拇指掉到轨道线下方；改 absolute inset:0 叠层（共享 track-wrap 同盒）。②单值无
  // start-point 时填充起点用 posPx(min)=拇指半径，起点留 size/2 灰缝；改贴轨道视觉起点边。
  await page.goto('/components/slider.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-slider')
  const r = await page.evaluate(() => {
    // range 双拇指（水平 range demo）
    const rs = [...document.querySelectorAll('oas-slider')].find(
      (s) => s.hasAttribute('range') && !s.hasAttribute('vertical'),
    )!
    const wrap = rs.shadowRoot!.querySelector('.track-wrap')!.getBoundingClientRect()
    const wrapCY = wrap.top + wrap.height / 2
    const inputs = [...rs.shadowRoot!.querySelectorAll('input[type="range"]:not([hidden])')]
    const offsets = inputs.map((i) => {
      const r = i.getBoundingClientRect()
      return Math.round((r.top + r.height / 2 - wrapCY) * 10) / 10
    })
    // 单值填充贴边（颜色 demo value=40 无 start-point）
    const single = [...document.querySelectorAll('oas-slider')].find(
      (s) =>
        !s.hasAttribute('range') &&
        !s.hasAttribute('vertical') &&
        !s.hasAttribute('start-point') &&
        s.getAttribute('value') === '40',
    )!
    const fill = single.shadowRoot!.querySelector('.fill')!.getBoundingClientRect()
    const wrap2 = single.shadowRoot!.querySelector('.track-wrap')!.getBoundingClientRect()
    const fillGap = Math.round((fill.left - wrap2.left) * 10) / 10
    return { offsets, fillGap }
  })
  for (const off of r.offsets) {
    expect(Math.abs(off), 'range 双拇指中线应与轨道中线对齐').toBeLessThanOrEqual(1)
  }
  expect(r.fillGap, '单值填充起点应贴轨道边缘（无灰缝）').toBeLessThanOrEqual(1)
})

test('slider 拇指视觉统一：无自定义内容时 custom-thumb 与原生同为实心圆点（空心环只属自定义内容）', async ({
  page,
}) => {
  // 设计固化：空心环（bg 底 + 彩边）是「自定义内容容器」样式（git 史 3540d7c 原始设计）；
  // range/tooltip/拖动等无自定义内容场景复用了该元素导致「圆点 vs 圆圈」不一致（用户实测）。
  // 修复：默认实心圆点+底色环（与原生像素级一致），仅 data-thumb-content 时回空心环。
  await page.goto('/components/slider.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-slider')
  const r = await page.evaluate(() => {
    // 垂直 demo 的 custom-thumb（无自定义内容，应实心）
    const v = [...document.querySelectorAll('oas-slider')].find(
      (s) => s.hasAttribute('vertical') && !s.hasAttribute('show-input'),
    )!
    const vth = v.shadowRoot!.querySelector('.custom-thumb:not([hidden])')!
    const vcs = getComputedStyle(vth)
    // 自定义内容 demo（🎯 slot）应空心环
    const c = [...document.querySelectorAll('oas-slider')].find((s) => s.querySelector('[slot="custom-thumb"]'))
    const cth = c?.shadowRoot!.querySelector('.custom-thumb:not([hidden])')
    const ccs = cth ? getComputedStyle(cth) : null
    return {
      verticalBg: vcs.backgroundColor,
      verticalBorder: vcs.borderLeftWidth,
      verticalShadow: vcs.boxShadow,
      customBg: ccs?.backgroundColor ?? null,
      customBorder: ccs?.borderLeftWidth ?? null,
    }
  })
  expect(r.verticalBorder, '无自定义内容的拇指应无彩边（实心点）').toBe('0px')
  expect(r.verticalShadow, '无自定义内容的拇指应带底色环').not.toMatch(/^(absent|none)$/)
  if (r.customBg !== null) {
    expect(r.customBorder, '有自定义内容的拇指应空心环（彩边）').toBe('2px')
  }
})

// 拇指 hover 放大：纵向自定义拇指的选择器曾用链式 :host(...):not(...)（Chromium 下整条不匹配、
// 规则从未生效）；修复为 :host(:hover:not([data-readonly])) 并加 (hover: hover) 守卫。
test('slider 纵向拇指 hover 放大：桌面生效、readonly 不放大、触屏（无 hover 能力）不放大', async ({
  page,
  browser,
}) => {
  await page.goto('/components/slider.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-slider[vertical]')
  const host = page.locator('oas-slider[vertical]').first()
  await host.scrollIntoViewIfNeeded()
  const scaleOf = () =>
    host.evaluate((el) => getComputedStyle(el.shadowRoot!.querySelector<HTMLElement>('.custom-thumb')!).transform)
  const hoverCapable = await page.evaluate(() => matchMedia('(hover: hover)').matches)
  expect(hoverCapable, '桌面默认应具备 hover 能力').toBe(true)

  // 未 readonly：hover 放大 1.15
  await page.mouse.move(5, 5)
  const base = await scaleOf()
  expect(base, '静止态无缩放').not.toContain('1.15')
  await host.hover()
  // hover 放大过渡完成的真实信号：transform 含 1.15（即断言条件本身）
  await expect.poll(scaleOf, '非 readonly 纵向拇指 hover 应放大 1.15').toContain('1.15')

  // readonly：不放大（:host(:hover:not([data-readonly])) 的排除分支）
  await host.evaluate((el) => el.setAttribute('readonly', ''))
  await page.mouse.move(5, 5)
  // 缩回过渡完成的真实信号：transform 回到静止基线（避免读到 1.15→1 的过渡中间帧作 roBase）
  await expect.poll(scaleOf).toBe(base)
  const roBase = await scaleOf()
  await host.hover()
  // audit-exception: 「readonly hover 不得放大」为否定断言，无正面信号可等；
  // 250ms ≥ thumb scale 过渡时长，若排除分支回归，偏离必发生在该窗口内
  await page.waitForTimeout(250)
  expect(await scaleOf(), 'readonly 纵向拇指 hover 不应放大').toBe(roBase)

  // 触屏仿真：无 hover 能力 → (hover: hover) 守卫使放大规则整体不生效
  const ctx = await browser.newContext({
    viewport: { width: 375, height: 667 },
    hasTouch: true,
    isMobile: true,
  })
  const p2 = await ctx.newPage()
  try {
    await p2.goto('/components/slider.html', { waitUntil: 'domcontentloaded' })
    await up(p2, 'oas-slider[vertical]')
    const h2 = p2.locator('oas-slider[vertical]').first()
    await h2.scrollIntoViewIfNeeded()
    const capable = await p2.evaluate(() => matchMedia('(hover: hover)').matches)
    expect(capable, '触屏仿真应无 hover 能力').toBe(false)
    const before = await h2.evaluate(
      (el) => getComputedStyle(el.shadowRoot!.querySelector<HTMLElement>('.custom-thumb')!).transform,
    )
    await h2.tap().catch(() => h2.click({ force: true }))
    // audit-exception: 「触屏 tap 后拇指不得保持放大」为否定断言（(hover:hover) 守卫使规则整体不生效，
    // 无任何状态变化可等）；250ms ≥ 过渡时长，若守卫回归，粘滞 :hover 的偏离必发生在该窗口内
    await p2.waitForTimeout(250)
    const after = await h2.evaluate(
      (el) => getComputedStyle(el.shadowRoot!.querySelector<HTMLElement>('.custom-thumb')!).transform,
    )
    expect(after, '触屏点按后拇指不应保持放大（:hover 粘滞防护）').toBe(before)
  } finally {
    await ctx.close()
  }
})

// ---- P2 批次：label 可访问名 ----

test('slider label：单值 aria-label=label、range 组合语义后缀；demo 按钮回显可见', async ({ page }) => {
  await page.goto('/components/slider.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-slider[label]')
  const r = await page.evaluate(() => {
    const single = document.querySelector('#slider-label-demo')!
    const range = [...document.querySelectorAll('oas-slider[label]')].at(-1)!
    return {
      single: (single.shadowRoot!.querySelector('input') as HTMLInputElement).getAttribute('aria-label'),
      rangeMin: (range.shadowRoot!.querySelector('[data-role="range-min"]') as HTMLInputElement).getAttribute(
        'aria-label',
      ),
      rangeMax: (range.shadowRoot!.querySelector('[data-role="range-max"]') as HTMLInputElement).getAttribute(
        'aria-label',
      ),
    }
  })
  expect(r.single).toBe('音量')
  expect(r.rangeMin).toBe('范围 最小值')
  expect(r.rangeMax).toBe('范围 最大值')
  // demo 可见反馈：点「查看 aria-label」按钮回显
  await page.locator('oas-button', { hasText: '查看 aria-label' }).click()
  const out = await page.evaluate(() => document.getElementById('slider-label-out')?.textContent)
  expect(out).toContain('aria-label = 音量')
})

// ---- ：多滑块泛化（value N 元数组 → N 把手） ----

test('slider 多滑块：N 元 value → N 把手、逐把手 aria-label、拖动写回数组', async ({ page }) => {
  await page.goto('/components/slider.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#slider-multi')
  const el = page.locator('#slider-multi')
  await el.scrollIntoViewIfNeeded()
  const r = await el.evaluate((node) => {
    const root = node.shadowRoot!
    const thumbs = [...root.querySelectorAll<HTMLInputElement>('[data-role^="thumb-"]')]
    return {
      multi: node.hasAttribute('data-multi'),
      count: thumbs.length,
      // 现算期望源：组件 value property（N 元数组 → N 把手）
      valueLen: (node as unknown as { value: number[] }).value.length,
      values: thumbs.map((t) => Number(t.value)),
      labels: thumbs.map((t) => t.getAttribute('aria-label')),
    }
  })
  expect(r.multi).toBe(true)
  expect(r.count, '把手数 = value 数组长度').toBe(r.valueLen)
  expect(r.values).toEqual([10, 30, 70])
  expect(r.labels).toEqual(['低', '中', '高'])
  // 拖动中间把手 → value 写回数组（form/宿主可 JSON.parse）
  await el.evaluate((node) => {
    const t = node.shadowRoot!.querySelector<HTMLInputElement>('[data-role="thumb-1"]')!
    t.value = '45'
    t.dispatchEvent(new Event('input', { bubbles: true }))
    t.dispatchEvent(new Event('change', { bubbles: true }))
  })
  expect(await el.getAttribute('value')).toBe('[10,45,70]')
})

test('slider 多滑块 show-input：3 个数值输入框 + 分隔符，提交驱动对应把手', async ({ page }) => {
  await page.goto('/components/slider.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#slider-multi-input')
  const el = page.locator('#slider-multi-input')
  await el.scrollIntoViewIfNeeded()
  const r = await el.evaluate((node) => {
    const root = node.shadowRoot!
    return {
      nums: root.querySelectorAll('[data-role^="num-"]').length,
      seps: root.querySelectorAll('.input-sep').length,
    }
  })
  expect(r.nums).toBe(3)
  expect(r.seps).toBe(2)
  await el.evaluate((node) => {
    const n = node.shadowRoot!.querySelector<HTMLInputElement>('[data-role="num-1"]')!
    n.value = '55'
    n.dispatchEvent(new Event('change', { bubbles: true }))
  })
  expect(await el.getAttribute('value')).toBe('[10,55,70]')
})

test('slider scrub：真拖读数框按 4px 计步（Shift 无关路径）+ 双击轨道复位到 reset-value', async ({ page }) => {
  await page.goto('/components/slider.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#slider-scrub')
  // 清除页面初始焦点滚动并把目标滚进视口中央，坐标读取与鼠标操作间布局静止
  await defocus(page)
  await page.locator('#slider-scrub').evaluate((node) => node.scrollIntoView({ block: 'center' }))
  const el = page.locator('#slider-scrub')
  const box = await el.evaluate((node) => {
    const num = node.shadowRoot!.querySelector<HTMLInputElement>('[data-role="num"]')!
    const r = num.getBoundingClientRect()
    return {
      x: r.left + r.width / 2,
      y: r.top + r.height / 2,
      v0: Number(node.getAttribute('value')),
    }
  })
  // 真拖 +16px = +4 步（step=1）
  await page.mouse.move(box.x, box.y)
  await page.mouse.down()
  await page.mouse.move(box.x + 16, box.y, { steps: 4 })
  await page.mouse.up()
  await expect
    .poll(() => el.evaluate((node) => Number(node.getAttribute('value'))), {
      timeout: 3000,
    })
    .toBe(box.v0 + 4)
  // 拖动反馈行有内容（oas-input/oas-change 可见反馈）
  await expect(page.locator('#slider-scrub-out')).toContainText(String(box.v0 + 4))
  // 双击轨道复位到 reset-value=50
  const track = await el.evaluate((node) => {
    const t = node.shadowRoot!.querySelector('[part="track-wrap"]')!
    const r = t.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  })
  await page.mouse.dblclick(track.x, track.y)
  await expect
    .poll(() => el.evaluate((node) => Number(node.getAttribute('value'))), {
      timeout: 3000,
    })
    .toBe(50)
})

test('slider scrub：step="mark" 真拖读数框值吸附最近刻度（value 属性无档位外脏值）', async ({ page }) => {
  // 缺陷固化：scrub 计步值曾直接写入 thumb/属性（吸附只发生在 update 链路的 thumb 上），
  // value 属性短暂携带档位外脏值（如 42），宿主 attribute 读/表单序列化与组件 getter 漂移。
  await page.goto('/components/slider.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#slider-mark-scrub')
  await defocus(page)
  await page.locator('#slider-mark-scrub').evaluate((node) => node.scrollIntoView({ block: 'center' }))
  const el = page.locator('#slider-mark-scrub')
  const box = await el.evaluate((node) => {
    const num = node.shadowRoot!.querySelector<HTMLInputElement>('[data-role="num"]')!
    const r = num.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  })
  // 真拖 +136px = +34 步（scrub 步长 1）→ 26+34=60：恰落最近档位（吸附语义），值真跳档 → oas-change
  await page.mouse.move(box.x, box.y)
  await page.mouse.down()
  await page.mouse.move(box.x + 136, box.y, { steps: 8 })
  await page.mouse.up()
  const v = await el.evaluate((node) => Number(node.getAttribute('value')))
  expect([0, 26, 60], `scrub 后 value 属性应落在刻度集合，实际 ${v}`).toContain(v)
  // demo 反馈行可见（值变化才提交——吸附回原值时不派发是既有契约）
  await expect(page.locator('#slider-mark-scrub-out')).toContainText(String(v))
})

test('slider scrub：小数步长（step=0.1）无 precision 真拖后值通道干净（无浮点尾巴）', async ({ page }) => {
  // 缺陷固化：scrub 步进合成（0.1×3 等）曾把二进制浮点误差（0.30000000000000004）直接
  // 写进 thumb/属性/事件 detail；修复后按 step/倍率有效小数位自动收敛到数学期望。
  await page.goto('/components/slider.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#slider-float-scrub')
  await defocus(page)
  await page.locator('#slider-float-scrub').evaluate((node) => node.scrollIntoView({ block: 'center' }))
  const el = page.locator('#slider-float-scrub')
  const box = await el.evaluate((node) => {
    const num = node.shadowRoot!.querySelector<HTMLInputElement>('[data-role="num"]')!
    const r = num.getBoundingClientRect()
    return {
      x: r.left + r.width / 2,
      y: r.top + r.height / 2,
      v0: Number(node.getAttribute('value')),
    }
  })
  // 真拖 +12px = +3 步 × 0.1 → 0.2 + 0.3 = 0.5（数学期望；脏实现会给 0.500000000000000x）
  await page.mouse.move(box.x, box.y)
  await page.mouse.down()
  await page.mouse.move(box.x + 12, box.y, { steps: 3 })
  await page.mouse.up()
  const attr = await el.evaluate((node) => String(node.getAttribute('value')))
  expect(attr, `value 属性应为干净步进值，实际 "${attr}"`).toMatch(/^0\.\d$/)
  expect(Number(attr)).toBeCloseTo(box.v0 + 0.3, 6)
})

test('slider show-track="false"：data-track 镜像 + 轨道条与填充真实退场（computed display none）', async ({ page }) => {
  await page.goto('/components/slider.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-slider[data-track="false"]')
  const r = await page.locator('oas-slider[data-track="false"]').evaluate((node) => {
    const root = node.shadowRoot!
    const trackBefore = getComputedStyle(root.querySelector<HTMLElement>('.track-wrap')!, '::before').display
    const fill = getComputedStyle(root.querySelector<HTMLElement>('.fill')!).display
    const thumb = root.querySelector<HTMLInputElement>('[data-role="range"]')!
    return { trackBefore, fill, disabled: thumb.disabled }
  })
  expect(r.trackBefore).toBe('none')
  expect(r.fill).toBe('none')
  expect(r.disabled).toBe(false) // 把手保留可交互
})

// ---- 增强批：thumb 两形态（pointer 细指针 / round 圆推子） ----

test('slider thumb=pointer：细指针形态真实渲染（薄条 + 原生拇指隐藏），round 为默认粗圆', async ({ page }) => {
  await page.goto('/components/slider.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-slider[thumb="pointer"]')
  const r = await page.evaluate(() => {
    const pointerEl = document.querySelector('oas-slider[thumb="pointer"]')!
    const roundEl = [...document.querySelectorAll('oas-slider')].find(
      (s) => s.getAttribute('thumb') !== 'pointer' && !s.hasAttribute('vertical'),
    )!
    const probe = (el: Element) => {
      const root = el.shadowRoot!
      const wrap = root.querySelector('.track-wrap')!.getBoundingClientRect()
      const th = root.querySelector<HTMLElement>('.custom-thumb:not([hidden])')
      if (!th) return null
      const tr = th.getBoundingClientRect()
      return {
        shape: el.getAttribute('data-thumb-shape'),
        width: Math.round(tr.width * 10) / 10,
        height: Math.round(tr.height * 10) / 10,
        centerY: tr.top + tr.height / 2 - (wrap.top + wrap.height / 2),
        customThumb: el.hasAttribute('data-custom-thumb'),
      }
    }
    return { pointer: probe(pointerEl), round: probe(roundEl) }
  })
  expect(r.pointer!.shape).toBe('pointer')
  expect(r.pointer!.customThumb, 'pointer 应隐藏原生拇指（走自定义视觉层）').toBe(true)
  // 指针为薄竖条：宽约 3px，明显窄于圆推子直径
  expect(r.pointer!.width, '指针应是薄条（宽 3px 左右）').toBeLessThanOrEqual(5)
  expect(r.pointer!.height, '指针高度应大于宽度（竖条）').toBeGreaterThan(r.pointer!.width)
  if (r.round) {
    expect(r.pointer!.width, '指针应明显窄于圆推子').toBeLessThan(r.round.width)
    expect(r.round.shape).toBe('round')
  }
  // 指针中心仍对齐轨道中线（translate -50%,-50% 不被形态改变破坏）
  expect(Math.abs(r.pointer!.centerY), '指针中心应与轨道中线对齐').toBeLessThanOrEqual(1)
})

// ---- 增强批：立体声电平表（levels {left,right}） ----

test('slider levels：圆推子下方双条电平按归一化值渲染（真实高度）+ aria-hidden 装饰性', async ({ page }) => {
  await page.goto('/components/slider.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-slider[levels]')
  const r = await page
    .locator('oas-slider[levels]')
    .first()
    .evaluate((node) => {
      const root = node.shadowRoot!
      const th = root.querySelector<HTMLElement>('.custom-thumb:not([hidden])')!
      const levels = th.querySelector<HTMLElement>('.levels')!
      const bars = [...levels.querySelectorAll<HTMLElement>('.level-bar')]
      const ratio = (bar: HTMLElement): number => {
        const fill = bar.querySelector<HTMLElement>('.level-fill')!
        const barH = bar.getBoundingClientRect().height
        const fillH = fill.getBoundingClientRect().height
        return barH ? fillH / barH : 0
      }
      const thumbRect = th.getBoundingClientRect()
      const levelsRect = levels.getBoundingClientRect()
      return {
        display: getComputedStyle(levels).display,
        ariaHidden: levels.getAttribute('aria-hidden'),
        left: ratio(bars[0]!),
        right: ratio(bars[1]!),
        // 电平表应位于推子下方（top 大于推子顶部；中心在推子中心之下）
        below: levelsRect.top > thumbRect.top,
      }
    })
  expect(r.display, '有 levels 时电平表应可见').not.toBe('none')
  expect(r.ariaHidden, '电平表为装饰性').toBe('true')
  expect(r.left, '左条高度应按 0.72 归一化').toBeCloseTo(0.72, 1)
  expect(r.right, '右条高度应按 0.4 归一化').toBeCloseTo(0.4, 1)
  expect(r.below, '电平表应位于圆推子下方').toBe(true)
})

// ---- 增强批：色轨（track = hue / saturation / luminance / gradient） ----

test('slider track：色轨真实渲染（伪元素 background-image 为渐变）+ 单色填充隐藏 + 方向随反转镜像', async ({
  page,
}) => {
  await page.goto('/components/slider.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-slider[track="hue"]')
  const r = await page.evaluate(() => {
    const rail = (sel: string) => {
      const el = document.querySelector(sel)!
      const root = el.shadowRoot!
      const before = getComputedStyle(root.querySelector<HTMLElement>('.track-wrap')!, '::before')
      const fill = getComputedStyle(root.querySelector<HTMLElement>('.fill')!)
      return {
        colorTrack: el.hasAttribute('data-color-track'),
        image: before.backgroundImage,
        fillDisplay: fill.display,
      }
    }
    return {
      hue: rail('oas-slider[track="hue"]'),
      sat: rail('oas-slider[track="saturation"]'),
    }
  })
  // 色轨激活：轨道伪元素渲染 CSS 渐变，单色填充退场
  expect(r.hue.colorTrack, 'hue 应镜像 data-color-track').toBe(true)
  expect(r.hue.image, 'hue 轨道伪元素背景应为渐变').toContain('linear-gradient')
  expect(r.hue.fillDisplay, '色轨激活时填充应隐藏').toBe('none')
  expect(r.sat.image, 'saturation 轨道伪元素背景应为渐变').toContain('linear-gradient')
  // 渐变方向应可被反向镜像验证（hue 无 reverse demo 时至少确认变量含方向词）
  const img = r.hue.image
  expect(img, 'hue 渐变应含方向（to right/left/top/bottom）').toMatch(/to (right|left|top|bottom)/)
})

// ---- 增强批：速度档统一（Shift 精调 ×0.2 / Alt 超精调 ×0.04，与 knob 一致，无 ×5 加速） ----

test('slider scrub：Shift 精调真拖比无修饰更细（同一像素位移值变化更小）', async ({ page }) => {
  await page.goto('/components/slider.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#slider-scrub')
  await defocus(page)
  await page.locator('#slider-scrub').evaluate((node) => node.scrollIntoView({ block: 'center' }))
  const el = page.locator('#slider-scrub')
  const box = await el.evaluate((node) => {
    const num = node.shadowRoot!.querySelector<HTMLInputElement>('[data-role="num"]')!
    const r = num.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  })
  const reset = async () => {
    const track = await el.evaluate((node) => {
      const t = node.shadowRoot!.querySelector('[part="track-wrap"]')!
      const r = t.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    })
    await page.mouse.dblclick(track.x, track.y)
    await expect
      .poll(() => el.evaluate((node) => Number(node.getAttribute('value'))), {
        timeout: 3000,
      })
      .toBe(50)
  }
  await reset()

  // 无修饰：+40px = 10 步（step=1）→ +10
  await page.mouse.move(box.x, box.y)
  await page.mouse.down()
  await page.mouse.move(box.x + 40, box.y, { steps: 8 })
  await page.mouse.up()
  const plain = await el.evaluate((node) => Number(node.getAttribute('value')))
  expect(plain).toBe(60)

  await reset()
  // Shift 精调：同 +40px = 10 步 × 0.2 = +2
  await page.keyboard.down('Shift')
  await page.mouse.move(box.x, box.y)
  await page.mouse.down()
  await page.mouse.move(box.x + 40, box.y, { steps: 8 })
  await page.mouse.up()
  await page.keyboard.up('Shift')
  const fine = await el.evaluate((node) => Number(node.getAttribute('value')))
  expect(fine).toBe(52)
  expect(fine - 50, 'Shift 精调值变化应小于无修饰（同一像素位移）').toBeLessThan(plain - 50)
})

// ---- 精细刻度（超 4 位小数 step）：刻度值与位置互不重叠（直连 ESM dist）----

test('slider 精细刻度：step=0.00005 show-stops 刻度值与位置互不重叠（不再被 4 位舍入吞并）', async ({ page }) => {
  captureConsole(page)
  const errors = await gotoFixture(page, {
    body: '<oas-slider id="s-fine" min="0" max="0.001" step="0.00005" value="0.0002" show-stops></oas-slider>',
    waitFor: ['oas-slider'],
  })
  await up(page, '#s-fine')
  const r = await page.evaluate(() => {
    const el = document.querySelector('#s-fine') as HTMLElement & { shadowRoot: ShadowRoot }
    const marks = [...el.shadowRoot.querySelectorAll<HTMLElement>('.mark')]
    return marks.map((m) => ({ value: Number(m.getAttribute('data-value')), left: parseFloat(m.style.left) }))
  })
  expect(r, '刻度点数 = (max-min)/step + 1 = 21').toHaveLength(21)
  const values = r.map((m) => m.value)
  expect(new Set(values).size, '刻度值互不重叠（历史缺陷：toFixed(4) 把相邻刻度舍入成同值）').toBe(values.length)
  const lefts = r.map((m) => m.left)
  expect(new Set(lefts).size, '刻度位置互不重叠（可见反馈）').toBe(lefts.length)
  for (let i = 1; i < values.length; i++) {
    expect(values[i]!, `第 ${i} 个刻度严格递增`).toBeGreaterThan(values[i - 1]!)
  }
  expect(values[1], '首个非零刻度精确').toBe(0.00005)
  expect(values[values.length - 1], '末端刻度精确落位').toBe(0.001)
  await expectConsoleClean(page)
  expect(errors, `console/pageerror 零告警：${errors.join(' | ')}`).toEqual([])
})
