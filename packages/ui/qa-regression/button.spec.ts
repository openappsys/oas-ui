// 复核回归：button——历史缺陷固化断言。

import { test, expect } from '@playwright/test'
import { up, realClick } from './helpers'

test('button color 自定义色：无 type 也按 variant 着色，文字色按底色亮度自适应', async ({ page }) => {
  // 曾现 bug：--btn-color 只在 type 类上定义、solid 规则只认 primary——无 type 的 color
  // 按钮全部渲染成灰色（自定义颜色 demo 肉眼可见失效）。修复：base 兜底 --btn-color +
  // has-color 实心规则 + 文字色按底色亮度取黑/白（暗色主题下中间调底色配深字不可读）。
  await page.goto('/components/button.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-button[color]')
  const read = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('oas-button[color]')].map((el) => {
        const cs = getComputedStyle(el.shadowRoot!.querySelector('button')!)
        return {
          bg: cs.backgroundColor,
          border: cs.borderColor,
          color: cs.color,
        }
      }),
    )
  const light = await read()
  expect(light[0]!.bg, '紫色实底').toBe('rgb(124, 58, 237)')
  expect(light[0]!.color, '紫底白字').toBe('rgb(255, 255, 255)')
  expect(light[1]!.border, '绿色描边').toBe('rgb(4, 120, 87)')
  expect(light[2]!.bg, '粉色浅底（12% tint）').toContain('0.12')
  await page.evaluate(() => document.documentElement.classList.add('dark'))
  // dark[0] 两断言的取值在明暗主题下相同（无过渡插值风险），类切换同步进级联，读取即新值
  const dark = await read()
  expect(dark[0]!.bg).toBe('rgb(124, 58, 237)')
  expect(dark[0]!.color, '暗色下紫底仍是白字（亮度自适应）').toBe('rgb(255, 255, 255)')
})

test('button wrap：默认 nowrap 不换行，显式 wrap 才换行增高，icon-only 保持正方形', async ({ page }) => {
  // 用户定夺：默认不换行（正常使用即正常表现）；只有显式 wrap 属性才让长文本换行、
  // 盒随内容长高（min-height 兜底单行高度）；icon-only/circle 固定尺寸保形。
  await page.goto('/components/button.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-button[wrap]')
  const r = await page.evaluate(() => {
    const wrapBtn = document.querySelector('oas-button[wrap]')!.shadowRoot!.querySelector('button')!
    const plain = [...document.querySelectorAll('oas-button')].find((b) => b.textContent?.trim() === '普通按钮')!
    const plainBtn = plain.shadowRoot!.querySelector('button')!
    const iconOnly = document.querySelector('oas-button[icon]')!
    const iconBtn = iconOnly.shadowRoot!.querySelector('button')!
    const wb = wrapBtn.getBoundingClientRect()
    const pb = plainBtn.getBoundingClientRect()
    const ib = iconBtn.getBoundingClientRect()
    return {
      wrapHeight: wb.height,
      plainHeight: pb.height,
      plainNowrap: getComputedStyle(plainBtn).whiteSpace,
      iconSquare: Math.abs(ib.width - ib.height) <= 1,
    }
  })
  expect(r.plainNowrap, '默认按钮必须 nowrap').toBe('nowrap')
  expect(r.plainHeight, '默认按钮单行 32px').toBe(32)
  expect(r.wrapHeight, 'wrap 按钮受限宽换行增高（>32px）').toBeGreaterThan(32)
  expect(r.iconSquare, 'icon-only 保持正方形').toBe(true)
})

test('button href anchor 变体：静止态不永久显示选中色（a 镜像规则的 :host 前缀回归）', async ({ page }) => {
  // 曾现 bug：选中态的 a[part='button'] 镜像规则丢了 :host([aria-pressed='true']) 前缀，
  // 带 href 的 primary/text 按钮静止时永久渲染选中色（primary-active 深底）。
  await page.goto('/components/button.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-button[href]')
  const r = await page.evaluate(() => {
    const pick = (cls: string) => {
      const el = [...document.querySelectorAll('oas-button[href]')].find((e) =>
        e.shadowRoot!.querySelector(`a[part=button].${cls}`),
      )!
      const a = el.shadowRoot!.querySelector('a[part=button]')!
      const cs = getComputedStyle(a)
      return {
        pressed: el.getAttribute('aria-pressed'),
        bg: cs.backgroundColor,
        filter: cs.filter,
      }
    }
    return { primary: pick('primary'), default: pick('default') }
  })
  expect(r.primary.pressed).toBeNull()
  expect(r.primary.bg, 'href primary 静止应为默认 primary 色，非选中深色').toBe('rgb(11, 108, 255)')
  expect(r.primary.filter).toBe('none')
  expect(r.default.bg, 'href 默认链接静止应为白底').toBe('rgb(255, 255, 255)')
})

test('button 语义色状态方向统一：success hover 变暗（0.94）、选中更深（0.85）', async ({ page }) => {
  // 曾现不一致：primary hover 变暗（color-mix 85% black），success/warning/danger hover
  // 却用 brightness(1.08) 变亮——同库 hover 明暗方向相反。统一为变暗递进：hover 0.94、
  // 选中 0.85（与 primary 的 85%/75% 两档比例对齐）。
  await page.goto('/components/button-group.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, 'oas-button-group[type="primary"] oas-button')
  // 页面无 success 组 demo，注入一个验证语义色规则（type 由组透传子按钮）
  await page.evaluate(() => {
    const g = document.querySelector('oas-button-group[type="primary"]')!
    const clone = g.cloneNode(true) as HTMLElement
    clone.setAttribute('type', 'success')
    clone.removeAttribute('value')
    g.parentElement!.appendChild(clone)
  })
  const sg = page.locator('oas-button-group[type="success"]').last()
  const mid = sg.locator('oas-button', { hasText: '中' })
  const readFilter = () =>
    page.evaluate(() => {
      const gs = [...document.querySelectorAll('oas-button-group[type="success"]')]
      const b = [...gs[gs.length - 1]!.querySelectorAll('oas-button')][1]!
      return getComputedStyle(b.shadowRoot!.querySelector('button')!).filter
    })
  expect(await readFilter()).toBe('none')
  await mid.hover()
  // hover 过渡完成的真实信号：filter 到达 brightness(0.94)（即断言条件本身）
  await expect.poll(readFilter, 'success hover 应变暗（brightness < 1）').toBe('brightness(0.94)')
  // 选中比 hover 更深
  await mid.click()
  await page.mouse.move(0, 0)
  // 选中态过渡完成的真实信号：filter 到达 brightness(0.85)
  await expect.poll(readFilter, 'success 选中应比 hover 更深').toBe('brightness(0.85)')
})

test('button-group 禁用 × 选中：选中态颜色保留可读（有意设计——禁用只灭交互与装饰变形，不抹状态）', async ({ page }) => {
  // 通行做法：禁用组的当前选中项保持主色描边/淡底（经 opacity 柔化），用户能读到当前状态；
  // 全灰会丢失状态信息。此处锁定「禁用不反超选中态颜色」（曾被怀疑是缺陷，实为有意）。
  await page.goto('/components/button-group.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, 'oas-button-group')
  // group 的 shadow 就绪不等于 light-DOM 子按钮已升级；Firefox 慢加载下曾读到 null shadowRoot
  await up(page, 'oas-button-group oas-button')
  // 全部组的子按钮升级完成的真实信号（evaluate 用到的可能不是 up() 命中的那一组）
  await expect
    .poll(() =>
      page.evaluate(() =>
        [...document.querySelectorAll('oas-button-group')].every((g) =>
          [...g.querySelectorAll('oas-button')].every((b) => b.shadowRoot != null),
        ),
      ),
    )
    .toBe(true)
  const r = await page.evaluate(() => {
    const g = document.querySelector('oas-button-group[value]') ?? document.querySelector('oas-button-group')!
    g.setAttribute('disabled', '')
    const pressed = g.querySelector('oas-button[aria-pressed="true"]') ?? g.querySelector('oas-button')!
    pressed.setAttribute('aria-pressed', 'true')
    const btn = pressed.shadowRoot!.querySelector('button')!
    const cs = getComputedStyle(btn)
    return {
      borderColor: cs.borderColor,
      pressedOnlyBorder: (() => {
        const g2 = g.cloneNode(true) as HTMLElement
        g2.removeAttribute('disabled')
        g.parentElement!.appendChild(g2)
        const b2 = (g2.querySelector('oas-button[aria-pressed="true"]') ?? g2.querySelector('oas-button'))!
        b2.setAttribute('aria-pressed', 'true')
        const c = getComputedStyle(b2.shadowRoot!.querySelector('button')!).borderColor
        g2.remove()
        return c
      })(),
      opacity: cs.opacity,
    }
  })
  expect(r.borderColor, '禁用 × 选中应保留主色描边（选中态可读）').toBe(r.pressedOnlyBorder)
  expect(r.opacity, '禁用柔化仍在（opacity < 1）').toBe('0.6')
})

test('button primary（solid）：hover/选中背景不被自定义底色兜底规则压死', async ({ page }) => {
  // 曾现 bug：--oas-button-bg 覆盖规则的选择器带 :not() 链（权重 (0,6,1)），压死
  // button.primary:hover / :active / :host([aria-pressed]) 的 background (0,2,1)——
  // solid primary 按钮 hover 不加深、按钮组选中态无视觉反馈（只剩 1px 边框变色）。
  // 修复：:not() 链包 :where() 归零权重。此处锁定「hover 与选中背景必须真实变化」。
  await page.goto('/components/button.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-button[type="primary"]')
  const btn = page.locator('oas-button[type="primary"]').first()
  const readBg = () =>
    page.evaluate(() => {
      const el = document.querySelector('oas-button[type="primary"]')!
      return getComputedStyle(el.shadowRoot!.querySelector('button')!).backgroundColor
    })
  const normal = await readBg()
  await btn.hover()
  // hover 过渡完成的真实信号：背景已偏离静止色（即断言条件本身）
  await expect.poll(readBg, 'solid primary hover 背景应变深').not.toBe(normal)

  // 按钮组选中态：点击后 aria-pressed=true 且底色与未选项可区分（primary-active）
  await page.goto('/components/button-group.html', {
    waitUntil: 'domcontentloaded',
  })
  await up(page, 'oas-button-group[type="primary"] oas-button')
  const group = page.locator('oas-button-group[type="primary"]').first()
  await group.locator('oas-button', { hasText: '中' }).click()
  await page.mouse.move(0, 0) // 移开鼠标，排除 hover 色干扰，看纯选中态
  // 选中态过渡完成的真实信号：选中底色已与未选项可区分（即断言条件本身）
  await expect
    .poll(() =>
      page.evaluate(() => {
        const g = document.querySelector('oas-button-group[type="primary"]')!
        const btns = [...g.querySelectorAll('oas-button')]
        const bg = (b: Element) => getComputedStyle(b.shadowRoot!.querySelector('button')!).backgroundColor
        return bg(btns[1]!) !== bg(btns[0]!)
      }),
    )
    .toBe(true)
  const r = await page.evaluate(() => {
    const g = document.querySelector('oas-button-group[type="primary"]')!
    const btns = [...g.querySelectorAll('oas-button')]
    const bg = (b: Element) => getComputedStyle(b.shadowRoot!.querySelector('button')!).backgroundColor
    return {
      pressed: btns[1]!.getAttribute('aria-pressed'),
      selected: bg(btns[1]!),
      rest: bg(btns[0]!),
    }
  })
  expect(r.pressed).toBe('true')
  expect(r.selected, '选中项底色应与未选项可区分').not.toBe(r.rest)
})

test.describe('button 移动端触控目标（coarse pointer 抬升）', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 3,
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 15_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.0 Mobile/15E148 Safari/604.1',
  })

  test('coarse 下按钮渲染高度 ≥44px（含 xs 档与 icon-only），PC 下默认档仍 32px', async ({ page }) => {
    await page.goto('/components/button.html', {
      waitUntil: 'domcontentloaded',
    })
    await up(page, 'oas-button')
    const r = await page.evaluate(() => {
      const buttons = [...document.querySelectorAll('oas-button')]
      const heights = buttons
        .map((el) => {
          const inner = el.shadowRoot!.querySelector<HTMLElement>('button, a[part="button"]')!
          return inner.getBoundingClientRect().height
        })
        .filter((h) => h > 0)
      const iconEl = document.querySelector('oas-button[icon]')!
      const ib = iconEl.shadowRoot!.querySelector('button')!.getBoundingClientRect()
      const xsEl = document.querySelector('oas-button[size="xs"]')!
      const xsH = xsEl.shadowRoot!.querySelector('button')!.getBoundingClientRect().height
      return {
        heights,
        total: buttons.length,
        iconW: ib.width,
        iconH: ib.height,
        xsH,
      }
    })
    expect(r.heights.length, '页面全部按钮都渲染出非零高度（filter 不丢按钮）').toBe(r.total)
    for (const h of r.heights) {
      expect(h, `触屏下按钮高度 ${h}px 应 ≥44px`).toBeGreaterThanOrEqual(44)
    }
    expect(r.xsH, 'xs 档触屏下抬到 44px').toBeGreaterThanOrEqual(44)
    expect(Math.abs(r.iconW - r.iconH), 'icon-only 保持正方形（aspect-ratio 随高度同步放宽）').toBeLessThanOrEqual(1)
  })
})

test('PC fine pointer 下 button 零抬升：默认档 32px、xs 档 20px', async ({ page }) => {
  // 锁定 coarse 规则不泄漏到桌面（PC 布局密度完全不变）
  await page.goto('/components/button.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-button')
  const r = await page.evaluate(() => {
    const h = (sel: string) =>
      document.querySelector(sel)!.shadowRoot!.querySelector('button')!.getBoundingClientRect().height
    return {
      md: h('oas-button[size="medium"]'),
      xs: h('oas-button[size="xs"]'),
    }
  })
  expect(r.md, 'PC 下默认档仍 32px').toBe(32)
  expect(r.xs, 'PC 下 xs 档仍 20px').toBe(20)
})

test('button html-type 原生表单提交：submit 输出 FormData、reset 恢复输入、免校验提交可用', async ({ page }) => {
  await page.goto('/components/button.html', { waitUntil: 'domcontentloaded' })
  await up(page, '#btn-native-form oas-button')
  const readOut = () => page.evaluate(() => document.getElementById('btn-form-out')!.textContent)
  // submit：点击 → 原生 submit 桥接 → demo 输出 FormData 字段（用户可见反馈；preventDefault 未导航）
  await page.evaluate(() => {
    const btn = document.querySelector('#btn-native-form oas-button[html-type="submit"]')!
    ;(btn.shadowRoot!.querySelector('button') as HTMLElement).click()
  })
  await page.waitForFunction(
    () => (document.getElementById('btn-form-out')?.textContent ?? '').includes('submit'),
    null,
    { timeout: 5000 },
  )
  expect(await readOut(), '提交后应显示 FormData 字段').toContain('username=OAS-UI')
  expect(await readOut()).toContain('email=')
  // 页面未导航（url 不变）
  expect(page.url()).not.toContain('username=')
  // formnovalidate + formaction/formmethod 的免校验提交按钮同样可触发 submit
  await page.evaluate(() => {
    const btn = document.querySelector('#btn-native-form oas-button[formnovalidate]')!
    ;(btn.shadowRoot!.querySelector('button') as HTMLElement).click()
  })
  await page.waitForFunction(
    () => (document.getElementById('btn-form-out')?.textContent ?? '').split('submit').length > 1,
    null,
    { timeout: 5000 },
  )
  // reset：清空输入 → 点击 → reset 反馈 + 输入恢复初始值
  await page.evaluate(() => {
    const oasInput = document.querySelector('#btn-native-form oas-input[name="username"]')!
    const native = oasInput.shadowRoot!.querySelector('input') as HTMLInputElement
    native.value = ''
    native.dispatchEvent(new Event('input', { bubbles: true, composed: true }))
    const btn = document.querySelector('#btn-native-form oas-button[html-type="reset"]')!
    ;(btn.shadowRoot!.querySelector('button') as HTMLElement).click()
  })
  await page.waitForFunction(
    () => (document.getElementById('btn-form-out')?.textContent ?? '').includes('reset'),
    null,
    { timeout: 5000 },
  )
  expect(await readOut(), '重置后应显示 reset 反馈').toContain('reset')
  const restored = await page.evaluate(
    () =>
      (
        document
          .querySelector('#btn-native-form oas-input[name="username"]')!
          .shadowRoot!.querySelector('input') as HTMLInputElement
      ).value,
  )
  expect(restored, 'reset 后输入恢复初始值').toBe('OAS-UI')
})

test('button compound 双行变体：副文本行落在按钮框内（高度自适应不锁死尺寸档）', async ({ page }) => {
  // 曾现缺陷（浏览器截图实抓）：按钮高度锁死尺寸档 32px，双行内容第二行溢出按钮框外。
  // 修法：data-compound 态 height:auto + min-height 保档（与 wrap 同机制）。
  await page.goto('/components/button.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-button')
  const blk = page.locator('.demo-block').filter({ hasText: '双行按钮' }).first()
  await blk.scrollIntoViewIfNeeded()
  const r = await page.evaluate(() => {
    const blk2 = [...document.querySelectorAll('.demo-block')].find((b) => (b.textContent || '').includes('双行按钮'))!
    const btn = blk2.querySelector('.demo-block__body oas-button')!
    const sb = btn.shadowRoot!.querySelector('button')!
    const desc = sb.querySelector<HTMLElement>('[part="description"]')!
    const sbR = sb.getBoundingClientRect()
    const dR = desc.getBoundingClientRect()
    return {
      compound: btn.hasAttribute('data-compound'),
      btnH: Math.round(sbR.height),
      descInBounds: dR.bottom <= sbR.bottom + 1 && dR.top > sbR.top,
      wrap: getComputedStyle(sb).flexWrap,
      descHidden: desc.hidden,
    }
  })
  expect(r.compound).toBe(true)
  expect(r.wrap, 'compound 态 flex-wrap 开启').toBe('wrap')
  expect(r.descHidden, 'description 部件有内容不隐藏').toBe(false)
  expect(r.btnH, '双行按钮高度应大于单行档（32px）').toBeGreaterThan(32)
  expect(r.descInBounds, '副文本行完整落在按钮框内').toBe(true)
})

test('button active/active-tint：选中视觉与 button-group 同挂点（aria-pressed），active-tint 覆盖选中色（含暗色）', async ({
  page,
}) => {
  // 新能力回归：active 受控选中（宿主回写，组件不自切）复用 :host([aria-pressed]) 既有选中
  // 视觉挂点；active-tint 按属性注入 --oas-button-active-tint*（预设名 → -text 档 token，
  // 字面色原样 + 亮度自适应文字），未注入时回落 primary 系 token（零回归）。
  await page.goto('/components/button.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-button[active]')
  const readSelected = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('oas-button[active]')].map((el) => {
        const inner = el.shadowRoot!.querySelector('button, a[part="button"]')!
        const cs = getComputedStyle(inner)
        return {
          pressed: el.getAttribute('aria-pressed'),
          bg: cs.backgroundColor,
          color: cs.color,
        }
      }),
    )
  const light = await readSelected()
  // 机制：active 在场 → host aria-pressed="true"（button-group 同挂点）
  for (const [i, r] of light.entries()) {
    expect(r.pressed, `第 ${i + 1} 个 active 按钮 aria-pressed 应为 true`).toBe('true')
  }
  // 视觉机制：默认按钮选中淡底（12% tint mix）；与未选中按钮可区分
  const restBg = await page.evaluate(() => {
    const plain = [...document.querySelectorAll('oas-button')].find((b) => b.textContent?.trim() === '默认按钮')!
    return getComputedStyle(plain.shadowRoot!.querySelector('button')!).backgroundColor
  })
  expect(light[0]!.bg, '默认按钮选中淡底应带 12% 透明度').toContain('0.12')
  expect(light[0]!.bg, '选中底色应与未选中可区分').not.toBe(restBg)
  // primary 实底选中 + 自定义 tint：整底为 tint 全色
  expect(light[4]!.bg, 'primary 实底选中应为自定义 tint 全色（#047857）').toBe('rgb(4, 120, 87)')
  // 预设名（purple）：解析为 -text 档 token，暗色走 dark 变体（与 light 可区分）
  const presetLight = light[5]!.bg
  await page.evaluate(() => document.documentElement.classList.add('dark'))
  // dark token 解析完成的真实信号：预设 tint 底色已偏离 light 值（可能有过渡，读终态）
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          getComputedStyle(
            document.querySelector('oas-button[active-tint="purple"]')!.shadowRoot!.querySelector('button')!,
          ).backgroundColor,
      ),
    )
    .not.toBe(presetLight)
  const presetDark = await page.evaluate(
    () =>
      getComputedStyle(document.querySelector('oas-button[active-tint="purple"]')!.shadowRoot!.querySelector('button')!)
        .backgroundColor,
  )
  expect(presetDark, '预设 tint 暗色应解析 dark token（与 light 可区分）').not.toBe(presetLight)
  await page.evaluate(() => document.documentElement.classList.remove('dark'))
  // 后续断言只要求「点击后选中淡底 ≠ 静止 restBg」，对主题回归的过渡中间态不敏感，无需固定等待
  // 受控回写 demo 真点：aria-pressed 与选中视觉随点击翻转（可见反馈，非仅 console）
  await realClick(page, '#btn-active-toggle', null)
  const after = await page.evaluate(() => {
    const el = document.getElementById('btn-active-toggle')!
    return {
      pressed: el.getAttribute('aria-pressed'),
      bg: getComputedStyle(el.shadowRoot!.querySelector('button')!).backgroundColor,
      out: document.getElementById('btn-active-out')!.textContent,
    }
  })
  expect(after.pressed, '点击后受控回写 active → aria-pressed=true').toBe('true')
  expect(after.bg, '点击后选中视觉变化（淡底出现）').not.toBe(restBg)
  expect(after.out, 'demo 反馈文本显示 active: true').toContain('true')
})

// 回归：loading spinner 旋转时不得整体位移。
// 曾现 bug：spinner 用 transform: translate(-50%,-50%) 绝对居中，而旋转 keyframes 只写
// transform: rotate(360deg)，动画覆盖掉 translate，圆环每 0.8s 从居中斜移到左上再回位。
test('button loading spinner：旋转动画期间中心位置稳定（不斜移）', async ({ page }) => {
  await page.goto('/components/button.html', { waitUntil: 'domcontentloaded' })
  await up(page, 'oas-button[loading]')
  const r = await page.evaluate(async () => {
    const btn = [...document.querySelectorAll('oas-button')].find((el) => el.textContent.includes('内置 spinner'))
    if (!btn) return null
    btn.scrollIntoView({ block: 'center' })
    const spinner = btn.shadowRoot!.querySelector<HTMLElement>('.spinner')!
    const samples: Array<{ cx: number; cy: number }> = []
    for (let i = 0; i < 8; i++) {
      const b = spinner.getBoundingClientRect()
      samples.push({ cx: b.x + b.width / 2, cy: b.y + b.height / 2 })
      await new Promise((resolve) => setTimeout(resolve, 120))
    }
    return {
      samples,
      translate: getComputedStyle(spinner).translate,
      animation: getComputedStyle(spinner).animationName,
    }
  })
  if (!r) throw new Error('页面应存在内置 spinner 的 loading 按钮（evaluate 未返回采样）')
  // 采样循环恒 8 次（测试自有常数，samples.length 恒等——不必断言精确值）；
  // 语义下界：漂移断言（max-min）至少需要 2 个样本才非空洞
  expect(r.samples.length, '旋转采样数足以支撑漂移断言（≥2）').toBeGreaterThan(1)
  expect(r.animation, '内置 spinner 应仍在旋转').not.toBe('none')
  expect(r.translate, '居中用独立 translate 属性，不参与旋转动画').not.toBe('none')
  const xs = r.samples.map((s) => s.cx)
  const ys = r.samples.map((s) => s.cy)
  expect(Math.max(...xs) - Math.min(...xs), 'spinner 水平中心漂移应 < 1px').toBeLessThan(1)
  expect(Math.max(...ys) - Math.min(...ys), 'spinner 垂直中心漂移应 < 1px').toBeLessThan(1)
})
