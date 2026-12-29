// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { renderToString, type RenderToStringOptions } from './index.js'
import { ensureShim, enterShimScope, exitShimScope } from './shim.js'

/**
 * 裸 Node SSR 插槽 `<oas-button>` 触发器回归（v2.7.3 发布后实证缺陷）：
 * 根因是自建 shim 全局清单未含 `EventTarget` 且 `oas-button.patchEventListener` 从全局
 * `EventTarget.prototype` 捕获方法——裸 Node 下捕获到 Node 原生品牌校验方法，父组件给
 * happy-dom 插槽按钮挂监听时以非原生实例为 this 调用即抛 `Value of "this" must be of type EventTarget`。
 *
 * 契约：
 * 1. dropdown / popconfirm / popover / tooltip 内嵌 `<oas-button>` 触发器在裸 Node 直接渲染成功，
 *    含宿主与嵌套按钮 DSD，且同入参连续两次渲染逐字节一致；
 * 2. 渲染返回后 `globalThis.EventTarget` 等原生全局描述符精确恢复，原生 EventTarget 照常派发；
 * 3. 双保险：`patchEventListener` 从元素自身原型链取方法——即便在途全局 `EventTarget` 仍为 Node 原生
 *    （如宿主已有 EventTarget 的收养场景），按钮监听包装也不抛品牌校验错。
 */
interface TriggerCase {
  id: string
  tag: string
  attrs: Record<string, string>
  slotHTML: string
  opts: RenderToStringOptions
}

const TRIGGER_CASES: TriggerCase[] = [
  {
    id: 'dropdown+button',
    tag: 'oas-dropdown',
    attrs: { items: '[{"label":"A","value":"a"}]' },
    slotHTML: '<oas-button type="primary">Go</oas-button>',
    opts: {},
  },
  {
    id: 'dropdown+button+locale',
    tag: 'oas-dropdown',
    attrs: { items: '[{"label":"A","value":"a"}]' },
    slotHTML: '<oas-button type="primary">Go</oas-button>',
    opts: { locale: 'zh-CN' },
  },
  {
    id: 'popconfirm+button',
    tag: 'oas-popconfirm',
    attrs: { title: 'Confirm?' },
    slotHTML: '<oas-button>Delete</oas-button>',
    opts: {},
  },
  {
    id: 'popover+button',
    tag: 'oas-popover',
    attrs: { content: 'Body' },
    slotHTML: '<oas-button>Open</oas-button>',
    opts: {},
  },
  {
    id: 'tooltip+button',
    tag: 'oas-tooltip',
    attrs: { content: 'Tip' },
    slotHTML: '<oas-button>Hover</oas-button>',
    opts: {},
  },
]

describe('裸 Node SSR：非空 slotHTML 内嵌 oas-button 触发器（EventTarget 同域与原型链双保险）', () => {
  for (const c of TRIGGER_CASES) {
    it(`${c.id}：渲染成功含 DSD 与嵌套按钮快照、两次逐字节一致、渲染后原生 EventTarget 复原`, async () => {
      expect(Object.getOwnPropertyDescriptor(globalThis, 'window')).toBeUndefined()
      expect(Object.getOwnPropertyDescriptor(globalThis, 'document')).toBeUndefined()
      expect(Object.getOwnPropertyDescriptor(globalThis, 'HTMLElement')).toBeUndefined()
      const nativeEventTargetDesc = Object.getOwnPropertyDescriptor(globalThis, 'EventTarget')
      const nativeEventDesc = Object.getOwnPropertyDescriptor(globalThis, 'Event')

      const first = await renderToString(c.tag, c.attrs, c.slotHTML, c.opts)
      const second = await renderToString(c.tag, c.attrs, c.slotHTML, c.opts)

      expect(first).toBe(second)
      expect(first).toContain(`<${c.tag}`)
      expect(first).toContain('<template shadowrootmode="open"')
      expect(first).toContain('<oas-button')
      // 嵌套 oas-button 为白名单组件：预装载 upgrade 后应输出嵌套 DSD 指纹 meta
      expect(first).toContain('data-oas-ssr="oas-button"')
      // 触发器文本保留
      const text = c.slotHTML.replace(/<[^>]+>/g, '')
      expect(first).toContain(text)

      // 作用域退出后原生全局精确恢复
      expect(Object.getOwnPropertyDescriptor(globalThis, 'EventTarget')).toEqual(nativeEventTargetDesc)
      expect(Object.getOwnPropertyDescriptor(globalThis, 'Event')).toEqual(nativeEventDesc)
      expect(Object.getOwnPropertyDescriptor(globalThis, 'window')).toBeUndefined()
      expect(Object.getOwnPropertyDescriptor(globalThis, 'document')).toBeUndefined()
      expect(Object.getOwnPropertyDescriptor(globalThis, 'HTMLElement')).toBeUndefined()

      const target = new EventTarget()
      let seen = 0
      target.addEventListener('close', () => {
        seen++
      })
      target.dispatchEvent(new Event('close'))
      expect(seen).toBe(1)
    })
  }

  it('双保险：在途全局 EventTarget 仍为 Node 原生时，按钮监听包装仍按自身原型链原生方法工作', async () => {
    const nativeEventTarget = globalThis.EventTarget
    // 先预热确保组件已注册，之后每轮 createElement 都会执行 constructor → patchEventListener
    await renderToString('oas-button', {}, '预热')

    enterShimScope()
    try {
      const shim = ensureShim()
      // 人为模拟「全局 EventTarget 未与元素同域」（宿主已有原生 EventTarget 不被替换的极端场景）
      Object.defineProperty(globalThis, 'EventTarget', {
        value: nativeEventTarget,
        writable: true,
        configurable: true,
      })
      expect(globalThis.EventTarget).toBe(nativeEventTarget)

      const html = await renderToString(
        'oas-dropdown',
        { items: '[{"label":"A","value":"a"}]' },
        '<oas-button type="primary">Go</oas-button>',
      )
      expect(html).toContain('<oas-button')

      const btn = shim.document.createElement('oas-button')
      const shimEvent = (type: string) => new shim.window.Event(type) as unknown as Event
      let hits = 0
      const onPing = () => {
        hits++
      }
      btn.addEventListener('ping', onPing)
      btn.dispatchEvent(shimEvent('ping'))
      expect(hits).toBe(1)
      btn.removeEventListener('ping', onPing)
      btn.dispatchEvent(shimEvent('ping'))
      expect(hits).toBe(1)

      // oas-click 包装路径（loading="auto" Promise 收集通道）同样走原型链原生 addEventListener
      let oasHits = 0
      btn.addEventListener('oas-click', () => {
        oasHits++
      })
      btn.dispatchEvent(shimEvent('oas-click'))
      expect(oasHits).toBe(1)
    } finally {
      exitShimScope()
    }

    expect(globalThis.EventTarget).toBe(nativeEventTarget)
    expect(Object.getOwnPropertyDescriptor(globalThis, 'window')).toBeUndefined()
    expect(Object.getOwnPropertyDescriptor(globalThis, 'document')).toBeUndefined()
  })

  it('非白名单报错文案口径准确：oas-sidenav 指引可 SSR 的专用直出入口，不再笼统称「其余组件仍为客户端渲染」', async () => {
    let sidenavError = ''
    try {
      await renderToString('oas-sidenav')
    } catch (e) {
      sidenavError = e instanceof Error ? e.message : String(e)
    }
    expect(sidenavError).toContain('非白名单 tag「oas-sidenav」')
    expect(sidenavError).toContain('@oas-ui/ui/navigation/sidenav/render')
    expect(sidenavError).toContain('renderSidenavHtml')
    expect(sidenavError).not.toContain('其余组件仍为客户端渲染')

    await expect(renderToString('oas-message')).rejects.toThrow(/非白名单 tag「oas-message」/)
  })
})
