// 复核回归：指针中断（pointercancel）幽灵拖拽与断连重连观察器生命周期的浏览器侧闭环。
//
// 固化点：
// 1. oas-modal：标题栏拖拽中 pointercancel 收尾移除 dragging，后续无按键移动不再幽灵跟随；
// 2. oas-drawer：底部下滑手势越过关闭阈值后被 pointercancel 中断——回弹取消、不派发 oas-close、不再跟随；
// 3. oas-splitter：拖拽中 pointercancel 按松手口径收尾（移除 dragging + 保留 percent + 立即落盘快照），
//    后续无按键移动不再修改比例；
// 4. oas-slider：断连重连后 thumbObserver / trackObserver 恢复且各自仅 1 个活跃实例，
//    自定义把手（slot="custom-thumb"）变更同步与真实键盘步进（值 / aria-valuenow / 值气泡）保持可用。
//
// 通道：gotoFixture 直连 dist ESM 产物（与 dev watch 同源，可在任意 preview 端口运行）。
// 每条用例均按「前置交互已生效 → 触发中断 → 无按键移动不再生效」做因果断言，杜绝恒真；
// 全程收集 pageerror 与非豁免 console error/warning，用例末尾断言为零。

import { expect, test } from '@playwright/test'
import { gotoFixture, up } from './helpers'

declare global {
  interface Window {
    __sliderObserverCount: (host: Element) => { mo: number; ro: number }
    __drawerCloseCount: number
    __sliderInputCount: number
  }
}

test('modal：拖拽中 pointercancel 收尾后，无按键移动不再幽灵跟随', async ({ page }) => {
  const errors = await gotoFixture(page, {
    waitFor: ['oas-modal'],
    body: `<oas-modal id="m" visible draggable portal="off" title="拖拽"><p>拖拽内容</p></oas-modal>`,
  })
  await up(page, '#m')
  // 等打开过渡归稳（透明度归 1、静息 transform 为 none），避免把入场过程误判为拖拽位移
  await page.waitForFunction(() => {
    const d = document.querySelector('#m')?.shadowRoot?.querySelector('[part="dialog"]')
    if (!d?.hasAttribute('data-open')) return false
    const cs = getComputedStyle(d)
    return cs.transform === 'none' && cs.opacity === '1'
  })

  const start = await page.evaluate(() => {
    const root = document.querySelector('#m')!.shadowRoot!
    const header = root.querySelector<HTMLElement>('.header')!
    const dialog = root.querySelector<HTMLElement>('.dialog')!
    const hr = header.getBoundingClientRect()
    const dr = dialog.getBoundingClientRect()
    return { x: hr.left + hr.width / 2, y: hr.top + hr.height / 2, left: dr.left, top: dr.top }
  })

  // 1. 标题栏 pointerdown 启动拖拽
  await page.evaluate(({ x, y }) => {
    document
      .querySelector('#m')!
      .shadowRoot!.querySelector<HTMLElement>('.header')!
      .dispatchEvent(
        new PointerEvent('pointerdown', {
          pointerId: 1,
          pointerType: 'touch',
          button: 0,
          buttons: 1,
          clientX: x,
          clientY: y,
          bubbles: true,
          cancelable: true,
        }),
      )
  }, start)
  expect(
    await page.locator('#m').evaluate((el) => el.hasAttribute('dragging')),
    '前置：pointerdown 后宿主进入 dragging 态',
  ).toBe(true)

  // 2. pointermove 位移 +40px：弹窗真实右移 >20px
  await page.evaluate(({ x, y }) => {
    document.dispatchEvent(
      new PointerEvent('pointermove', {
        pointerId: 1,
        pointerType: 'touch',
        button: 0,
        buttons: 1,
        clientX: x + 40,
        clientY: y,
        bubbles: true,
        cancelable: true,
      }),
    )
  }, start)
  const moved = await page.evaluate(() => {
    const r = document.querySelector('#m')!.shadowRoot!.querySelector('.dialog')!.getBoundingClientRect()
    return { left: r.left, top: r.top }
  })
  expect(moved.left - start.left, '前置：拖拽 +40px 已生效（弹窗右移 >20px）').toBeGreaterThan(20)

  // 3. pointercancel（系统抢占，buttons=0）：拖拽态清理
  await page.evaluate(({ x, y }) => {
    document.dispatchEvent(
      new PointerEvent('pointercancel', {
        pointerId: 1,
        pointerType: 'touch',
        button: 0,
        buttons: 0,
        clientX: x + 40,
        clientY: y,
        bubbles: true,
        cancelable: true,
      }),
    )
  }, start)
  expect(
    await page.locator('#m').evaluate((el) => el.hasAttribute('dragging')),
    'pointercancel 后 dragging 属性已移除',
  ).toBe(false)

  // 4. 无按键移动（相对起点 +300px / +120px）：目标位置仍在视口内，不会被边缘钳制掩盖；位置必须保持不变
  await page.evaluate(({ x, y }) => {
    document.dispatchEvent(
      new PointerEvent('pointermove', {
        pointerId: 1,
        pointerType: 'touch',
        button: 0,
        buttons: 0,
        clientX: x + 300,
        clientY: y + 120,
        bubbles: true,
        cancelable: true,
      }),
    )
  }, start)
  const after = await page.evaluate(() => {
    const r = document.querySelector('#m')!.shadowRoot!.querySelector('.dialog')!.getBoundingClientRect()
    return { left: r.left, top: r.top }
  })
  expect(Math.abs(after.left - moved.left), '幽灵拖拽：cancel 后无按键移动 left 不再变化').toBeLessThanOrEqual(1)
  expect(Math.abs(after.top - moved.top), '幽灵拖拽：cancel 后无按键移动 top 不再变化').toBeLessThanOrEqual(1)
  expect(errors, `console/pageerror 零告警：\n${errors.join('\n')}`).toEqual([])
})

test('drawer：底部下滑手势越过关闭阈值后 pointercancel 回弹取消，不误关且不再跟随', async ({ page }) => {
  const errors = await gotoFixture(page, {
    waitFor: ['oas-drawer'],
    body: `<oas-drawer id="d" visible swipeable placement="bottom" portal="off" height="320px" title="底部抽屉"><p>内容</p></oas-drawer>`,
  })
  await up(page, '#d')
  await page.evaluate(() => {
    window.__drawerCloseCount = 0
    document.querySelector('#d')!.addEventListener('oas-close', () => {
      window.__drawerCloseCount += 1
    })
  })
  // 等抽屉滑入归稳且把手可见
  await page.waitForFunction(() => {
    const root = document.querySelector('#d')?.shadowRoot
    const panel = root?.querySelector('[part="panel"]')
    const handle = root?.querySelector<HTMLElement>('[part="handle"]')
    return (
      !!panel?.hasAttribute('data-open') && !!handle && !handle.hidden && getComputedStyle(panel).transform === 'none'
    )
  })

  const start = await page.evaluate(() => {
    const handle = document.querySelector('#d')!.shadowRoot!.querySelector<HTMLElement>('[part="handle"]')!
    const r = handle.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  })

  // 1. 把手 pointerdown 启动下滑手势
  await page.evaluate(({ x, y }) => {
    document
      .querySelector('#d')!
      .shadowRoot!.querySelector<HTMLElement>('[part="handle"]')!
      .dispatchEvent(
        new PointerEvent('pointerdown', {
          pointerId: 1,
          pointerType: 'touch',
          button: 0,
          buttons: 1,
          clientX: x,
          clientY: y,
          bubbles: true,
          cancelable: true,
        }),
      )
  }, start)
  expect(
    await page.evaluate(() =>
      document.querySelector('#d')!.shadowRoot!.querySelector('[part="panel"]')!.hasAttribute('data-swiping'),
    ),
    '前置：pointerdown 后面板进入 data-swiping 手势态',
  ).toBe(true)

  // 2. 向下移动 +200px（超过 320px × 35% = 112px 关闭阈值；若按松手结算必触发 swipe 关闭）
  await page.evaluate(({ x, y }) => {
    document.dispatchEvent(
      new PointerEvent('pointermove', {
        pointerId: 1,
        pointerType: 'touch',
        button: 0,
        buttons: 1,
        clientX: x,
        clientY: y + 200,
        bubbles: true,
        cancelable: true,
      }),
    )
  }, start)
  expect(
    await page.evaluate(
      () => document.querySelector('#d')!.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!.style.transform,
    ),
    '前置：下滑位移已实时写入面板 transform',
  ).toBe('translateY(200px)')

  // 3. pointercancel：回弹取消（不做关闭阈值判定、不派发 oas-close、清空内联 transform）
  await page.evaluate(({ x, y }) => {
    document.dispatchEvent(
      new PointerEvent('pointercancel', {
        pointerId: 1,
        pointerType: 'touch',
        button: 0,
        buttons: 0,
        clientX: x,
        clientY: y + 200,
        bubbles: true,
        cancelable: true,
      }),
    )
  }, start)
  await expect(page.locator('#d'), 'pointercancel 后抽屉保持 visible 打开').toHaveAttribute('visible', '')
  expect(
    await page.evaluate(() => ({
      closeCount: window.__drawerCloseCount,
      swiping: document.querySelector('#d')!.shadowRoot!.querySelector('[part="panel"]')!.hasAttribute('data-swiping'),
      inlineTransform: document.querySelector('#d')!.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!.style
        .transform,
    })),
    'pointercancel 未派发 oas-close、清除手势态与内联位移',
  ).toEqual({ closeCount: 0, swiping: false, inlineTransform: '' })

  // 等回弹过渡归稳
  await page.waitForFunction(
    () =>
      getComputedStyle(document.querySelector('#d')!.shadowRoot!.querySelector('[part="panel"]')!).transform === 'none',
  )

  // 4. 无按键继续下移：面板不再产生位移、仍保持打开
  await page.evaluate(({ x, y }) => {
    document.dispatchEvent(
      new PointerEvent('pointermove', {
        pointerId: 1,
        pointerType: 'touch',
        button: 0,
        buttons: 0,
        clientX: x,
        clientY: y + 420,
        bubbles: true,
        cancelable: true,
      }),
    )
  }, start)
  expect(
    await page.evaluate(() => {
      const panel = document.querySelector('#d')!.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!
      return {
        closeCount: window.__drawerCloseCount,
        visible: document.querySelector('#d')!.hasAttribute('visible'),
        inlineTransform: panel.style.transform,
        computedTransform: getComputedStyle(panel).transform,
      }
    }),
    'pointercancel 后无按键移动不再位移、不误关',
  ).toEqual({ closeCount: 0, visible: true, inlineTransform: '', computedTransform: 'none' })
  expect(errors, `console/pageerror 零告警：\n${errors.join('\n')}`).toEqual([])
})

test('splitter：拖拽中 pointercancel 按松手口径收尾落盘，后续无按键移动不再改比例', async ({ page }) => {
  const errors = await gotoFixture(page, {
    waitFor: ['oas-splitter'],
    // slot="left" / slot="right" 走 legacy 两面板模式（percent 契约）
    body: `
      <oas-splitter id="sp" percent="50" storage-key="t82-splitter" style="width:600px;height:200px">
        <div slot="left">左面板</div>
        <div slot="right">右面板</div>
      </oas-splitter>`,
  })
  await up(page, '#sp')
  await page.waitForFunction(() => {
    const bar = document.querySelector('#sp')?.shadowRoot?.querySelector('[part="splitter"]')
    return !!bar && bar.getBoundingClientRect().width > 0
  })

  const start = await page.evaluate(() => {
    const bar = document.querySelector('#sp')!.shadowRoot!.querySelector<HTMLElement>('[part="splitter"]')!
    const r = bar.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  })

  // 1. 分隔条 pointerdown 启动拖拽
  await page.evaluate(({ x, y }) => {
    document
      .querySelector('#sp')!
      .shadowRoot!.querySelector<HTMLElement>('[part="splitter"]')!
      .dispatchEvent(
        new PointerEvent('pointerdown', {
          pointerId: 1,
          pointerType: 'touch',
          button: 0,
          buttons: 1,
          clientX: x,
          clientY: y,
          bubbles: true,
          cancelable: true,
        }),
      )
  }, start)
  expect(
    await page.locator('#sp').evaluate((el) => el.hasAttribute('dragging')),
    '前置：pointerdown 后宿主进入 dragging 态',
  ).toBe(true)

  // 2. 右移 +60px（容器宽 600px → percent 由 50 变为 60）
  await page.evaluate(({ x, y }) => {
    document.dispatchEvent(
      new PointerEvent('pointermove', {
        pointerId: 1,
        pointerType: 'touch',
        button: 0,
        buttons: 1,
        clientX: x + 60,
        clientY: y,
        bubbles: true,
        cancelable: true,
      }),
    )
  }, start)
  const draggedPercent = Number(await page.locator('#sp').getAttribute('percent'))
  expect(draggedPercent, '前置：拖拽右移已更新 percent 属性').toBeCloseTo(60, 1)

  // 3. pointercancel：拖拽态清理 + 保留当前比例 + 立即 flushPersist 落盘（不等合并写延迟窗口）
  await page.evaluate(({ x, y }) => {
    document.dispatchEvent(
      new PointerEvent('pointercancel', {
        pointerId: 1,
        pointerType: 'touch',
        button: 0,
        buttons: 0,
        clientX: x + 60,
        clientY: y,
        bubbles: true,
        cancelable: true,
      }),
    )
  }, start)
  const cancelled = await page.evaluate(() => {
    const raw = window.localStorage.getItem('t82-splitter')
    return {
      dragging: document.querySelector('#sp')!.hasAttribute('dragging'),
      percent: Number(document.querySelector('#sp')!.getAttribute('percent')),
      snapshot: raw ? (JSON.parse(raw) as { percent?: number }) : null,
    }
  })
  expect(cancelled.dragging, 'pointercancel 后 dragging 属性移除').toBe(false)
  expect(cancelled.percent, 'pointercancel 保留已拖到的比例').toBe(draggedPercent)
  expect(cancelled.snapshot?.percent, 'pointercancel 立即落盘 localStorage 快照').toBeCloseTo(draggedPercent, 5)

  // 4. 无按键继续右移 +180px（若监听泄漏比例会升至 ~80%）：percent 不再变化
  await page.evaluate(({ x, y }) => {
    document.dispatchEvent(
      new PointerEvent('pointermove', {
        pointerId: 1,
        pointerType: 'touch',
        button: 0,
        buttons: 0,
        clientX: x + 180,
        clientY: y,
        bubbles: true,
        cancelable: true,
      }),
    )
  }, start)
  const after = Number(await page.locator('#sp').getAttribute('percent'))
  expect(after, '幽灵拖拽：cancel 后无按键移动不再修改 percent').toBe(draggedPercent)
  expect(errors, `console/pageerror 零告警：\n${errors.join('\n')}`).toEqual([])
})

test('slider：断开重连后观察器恢复且不叠加，自定义把手与键盘步进/气泡同步正常', async ({ page }) => {
  // 先于页面脚本包装原生观察器（透明委托），按「观察目标 + 活跃状态」统计本组件实例数
  await page.addInitScript(() => {
    type TrackedRecord = { targets: Set<Node>; active: boolean }
    const moRecords: TrackedRecord[] = []
    const roRecords: TrackedRecord[] = []

    const NativeMO = window.MutationObserver
    window.MutationObserver = class extends NativeMO {
      private readonly __record: TrackedRecord

      constructor(callback: MutationCallback) {
        super(callback)
        this.__record = { targets: new Set(), active: false }
        moRecords.push(this.__record)
      }

      override observe(target: Node, options?: MutationObserverInit): void {
        this.__record.targets.add(target)
        this.__record.active = true
        super.observe(target, options)
      }

      override disconnect(): void {
        this.__record.active = false
        this.__record.targets.clear()
        super.disconnect()
      }
    }

    if (window.ResizeObserver) {
      const NativeRO = window.ResizeObserver
      window.ResizeObserver = class extends NativeRO {
        private readonly __record: TrackedRecord

        constructor(callback: ResizeObserverCallback) {
          super(callback)
          this.__record = { targets: new Set(), active: false }
          roRecords.push(this.__record)
        }

        override observe(target: Element, options?: ResizeObserverOptions): void {
          this.__record.targets.add(target)
          this.__record.active = true
          super.observe(target, options)
        }

        override unobserve(target: Element): void {
          this.__record.targets.delete(target)
          super.unobserve(target)
        }

        override disconnect(): void {
          this.__record.active = false
          this.__record.targets.clear()
          super.disconnect()
        }
      }
    }

    window.__sliderObserverCount = (host: Element) => {
      const wrap = host.shadowRoot?.querySelector('[part="track-wrap"]')
      return {
        mo: moRecords.filter((r) => r.active && r.targets.has(host)).length,
        ro: roRecords.filter((r) => r.active && !!wrap && r.targets.has(wrap)).length,
      }
    }
  })

  // 文档确认的自定义把手插槽名为 custom-thumb（与 show-tooltip 值气泡共存）
  const errors = await gotoFixture(page, {
    waitFor: ['oas-slider'],
    body: `<oas-slider id="sl" value="30" show-tooltip style="width:240px"><span slot="custom-thumb">自定义把手</span></oas-slider>`,
  })
  await up(page, '#sl')
  await page.waitForFunction(() => {
    const root = document.querySelector('#sl')?.shadowRoot
    return (
      !!root?.querySelector('input[part="track"]') &&
      !!root.querySelector('.custom-thumb[data-thumb="value"] .thumb-tip')
    )
  })
  await page.evaluate(() => {
    window.__sliderInputCount = 0
    document.querySelector('#sl')!.addEventListener('oas-input', () => {
      window.__sliderInputCount += 1
    })
  })

  const readState = () =>
    page.evaluate(() => {
      const host = document.querySelector('#sl')!
      const root = host.shadowRoot!
      const input = root.querySelector<HTMLInputElement>('input[part="track"]')!
      const thumb = root.querySelector<HTMLElement>('.custom-thumb[data-thumb="value"]')!
      const tip = thumb.querySelector<HTMLElement>('.thumb-tip')!
      return {
        observers: window.__sliderObserverCount(host),
        value: input.value,
        hostValue: host.getAttribute('value'),
        ariaNow: input.getAttribute('aria-valuenow'),
        tipText: tip.textContent,
        tipHidden: tip.hidden,
        thumbText: thumb.querySelector<HTMLElement>('.thumb-content')?.textContent ?? '',
        fillPct: root.querySelector<HTMLElement>('.fill')?.dataset.pct,
        trackCount: root.querySelectorAll('input[part="track"]').length,
        tipCount: root.querySelectorAll('.thumb-tip').length,
        inputCount: window.__sliderInputCount,
      }
    })

  // 前置：首连渲染就绪——初始值 30、自定义把手与值气泡就位、观察器各 1 个
  const initial = await readState()
  expect(initial.observers, '前置：首连后 thumbObserver / trackObserver 各 1 个活跃实例').toEqual({ mo: 1, ro: 1 })
  expect(initial.value).toBe('30')
  expect(initial.ariaNow).toBe('30')
  expect(initial.tipText).toBe('30')
  expect(initial.tipHidden).toBe(false)
  expect(initial.thumbText).toContain('自定义把手')

  // 两轮「移除 → rAF → 插回 → rAF」：断连期间观察器断开，重连后恢复且各自仍仅 1 个活跃实例
  for (let cycle = 1; cycle <= 2; cycle++) {
    const duringDetach = await page.evaluate(async () => {
      const el = document.querySelector('#sl')!
      const parent = el.parentNode!
      const next = el.nextSibling
      el.remove()
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
      const during = window.__sliderObserverCount(el)
      parent.insertBefore(el, next)
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
      return during
    })
    expect(duringDetach, `第 ${cycle} 轮断连后观察器已清理`).toEqual({ mo: 0, ro: 0 })
    const reconnected = await readState()
    expect(reconnected.observers, `第 ${cycle} 轮重连后观察器恢复且不叠加`).toEqual({ mo: 1, ro: 1 })
  }

  // 重连后修改 light DOM 自定义把手（直接子节点替换触发 childList）：thumbObserver 驱动内容重同步
  await page.evaluate(() => {
    const el = document.querySelector('#sl')!
    const next = document.createElement('span')
    next.slot = 'custom-thumb'
    next.textContent = '重连把手'
    el.querySelector('[slot="custom-thumb"]')!.replaceWith(next)
  })
  await page.waitForFunction(
    () =>
      document
        .querySelector('#sl')
        ?.shadowRoot?.querySelector('.custom-thumb[data-thumb="value"] .thumb-content')
        ?.textContent?.includes('重连把手') === true,
  )

  // 聚焦把手并真实按下 ArrowRight：值 30 → 31，aria-valuenow / 宿主 value / 填充 / 值气泡同步，事件不重复派发
  await page.evaluate(() => {
    document.querySelector('#sl')!.shadowRoot!.querySelector<HTMLInputElement>('input[part="track"]')!.focus()
  })
  await page.keyboard.press('ArrowRight')
  await page.waitForFunction(
    () =>
      document.querySelector('#sl')?.shadowRoot?.querySelector('input[part="track"]')?.getAttribute('aria-valuenow') ===
      '31',
  )
  const afterKey = await readState()
  expect(afterKey.value, '重连后键盘 ArrowRight 步进 +1').toBe('31')
  expect(afterKey.hostValue, '宿主 value 属性同步为 31').toBe('31')
  expect(afterKey.ariaNow, 'aria-valuenow 同步为 31').toBe('31')
  expect(afterKey.tipText, '值气泡文本同步为 31').toBe('31')
  expect(afterKey.tipHidden, '值气泡保持可见').toBe(false)
  expect(afterKey.thumbText, '自定义把手内容保留').toContain('重连把手')
  expect(afterKey.fillPct, '填充区随值推进').toBe('31')
  expect(afterKey.trackCount, '把手不重复创建').toBe(1)
  expect(afterKey.tipCount, '值气泡不重复创建').toBe(1)
  expect(afterKey.inputCount, '单次按键仅派发一次 oas-input（监听不叠加）').toBe(1)
  expect(afterKey.observers, '交互后观察器仍各 1 个活跃实例').toEqual({ mo: 1, ro: 1 })
  expect(errors, `console/pageerror 零告警：\n${errors.join('\n')}`).toEqual([])
})
