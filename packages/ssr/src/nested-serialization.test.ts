import { describe, it, expect, beforeEach, vi } from 'vitest'
import { setLocale } from '@oas-ui/i18n'
import { renderToString } from './index.js'
import { ensureShim } from './shim.js'

/**
 * 嵌套 DSD 序列化：零重解析、单遍零重复读、热路径线性扩展护栏、输出结构兼容基线、共享 document 零残留。
 *
 * 背景：嵌套场景（如 oas-space 内 20 个 oas-tag）的 light DOM 序列化采用**单遍字符串直拼**——
 * 每个子组件的 shadowRoot.innerHTML 只序列化一次并直接拼进输出，不再走
 * 「shadowRoot.innerHTML → 临时 <template> innerHTML 重解析 → 外层 innerHTML 再序列化」
 * 的三段式处理。本文件锁定四件事：
 *
 * 1. 嵌套序列化阶段零 `document.createElement('template')` 与零 `cloneNode`（确定性断言，旧三段式
 *    实现与克隆版实现必红）；
 * 2. 单遍零重复读：一次嵌套渲染期间 `ShadowRoot.prototype.innerHTML` getter 恰好被读取 21 次
 *    （外层宿主 1 次 + 20 个嵌套子组件各 1 次；重复读回归如恢复三段式往返或预扫描双读必红）；
 * 3. 嵌套热路径线性扩展护栏：4 tag 与 20 tag 同窗口交替采样各 5 次，min20 < 8×min4（线性主判据）
 *    + min20 < 200ms（灾难兜底）。不用小阈值绝对墙钟——自托管共享 runner 多 job 并发 + cgroup
 *    节流下，空闲开发机 min ≈ 5ms 的负载实测可抖到 38~76ms，小阈值必然周期性误红；交替采样使
 *    两组样本暴露于同样的 CPU 抢占/节流窗口，抢占/节流为加性延迟只会压低比值不会放大
 *    （线性实现实测空闲 ≈ 4.6×、高负载超卖 ≈ 5.3×）。实现版本的确定性拦截由用例 1/2 兜底；
 * 4. 输出结构与旧实现逐字节兼容的语义基线（嵌套 DSD、指纹位置、void 元素、SVG、注释、
 *    特殊字符转义、`<template>` 内容不下钻注入）——这些是行为兼容锁定，新旧实现都必须通过。
 *
 * 与 index.test.ts 的分工：那边覆盖各组件快照语义；本文件专注嵌套序列化的实现方式与性能。
 */

/** 20 个嵌套子 tag（外层 space 1 个 DSD + 内层 tag 各 1 个 DSD = 共 21 个嵌套 DSD） */
const nested20 = Array.from({ length: 20 }, (_, i) => `<oas-tag color="blue">标签${i}</oas-tag>`).join('')

describe('@oas-ui/ssr 嵌套 DSD 单遍序列化', () => {
  beforeEach(() => {
    // 未传 opts.locale 的渲染沿用调用时全局 locale，用例间复位
    setLocale('zh-CN')
    const { document } = ensureShim()
    if (document.body && document.body.childElementCount > 0) {
      throw new Error(`[test] shim document.body 存在前置残留节点：${document.body.innerHTML.slice(0, 200)}`)
    }
  })

  it('嵌套序列化零重解析：单遍直拼，不创建任何 <template> 元素（21 个嵌套 DSD 全部字符串直出）', async () => {
    // 预热：确保 oas-space 与 oas-tag 模块已装载（排除首载 import 对 spy 的干扰）
    await renderToString('oas-space', {}, '<oas-tag color="blue">标签</oas-tag>')
    const { document } = ensureShim()
    const spy = vi.spyOn(document, 'createElement')
    let html = ''
    // 必须在 mockRestore() 之前捕获计数（mockRestore 会清空 mock.calls 历史，restore 后断言会空转假绿）
    let templateCallCount = -1
    try {
      html = await renderToString('oas-space', {}, nested20)
      templateCallCount = spy.mock.calls.filter(([name]) => name === 'template').length
    } finally {
      spy.mockRestore()
    }
    // 输出结构完整：外层 space 1 个 + 内层 tag 20 个 = 21 个嵌套 DSD
    const tplCount = html.match(/<template shadowrootmode="open">/g)?.length ?? 0
    expect(tplCount, '嵌套 DSD 总数应为 21（1 个 space + 20 个 tag）').toBe(21)
    expect(html).toContain('<meta data-oas-ssr="oas-tag" data-oas-ssr-v="1">')
    // 零重解析：旧实现逐子组件 createElement('template') 并 tpl.innerHTML 重解析；
    // 单遍直拼实现嵌套序列化阶段创建 <template> 的次数必须为 0
    expect(templateCallCount, `嵌套序列化不应创建 <template> 元素，实际 ${templateCallCount} 次`).toBe(0)
  })

  it('嵌套序列化零克隆：不调用 cloneNode（免实例化组件构造器）', async () => {
    // 回归锁定：开标签序列化由 el 自身属性表直拼（serializeOpenTag），不经 cloneNode——
    // 依赖克隆的实现会在每次嵌套序列化时对已 upgrade 的子组件 new 一个带 shadowRoot 的
    // 废弃实例（自定义元素构造器被执行），引入潜在的构造器全局副作用隐患。
    // cloneNode 定义在 Node.prototype，直接 spy 本体以覆盖 HTML / SVG / MathML 全部节点类型。
    await renderToString('oas-space', {}, '<oas-tag color="blue">标签</oas-tag>')
    const spy = vi.spyOn(Node.prototype, 'cloneNode')
    let cloneCallCount = -1
    try {
      await renderToString('oas-space', {}, nested20)
      cloneCallCount = spy.mock.calls.length
    } finally {
      spy.mockRestore()
    }
    expect(cloneCallCount, `嵌套序列化不应克隆节点（避免实例化组件构造器），实际 ${cloneCallCount} 次`).toBe(0)
  })

  it('嵌套序列化单遍零重复读：一次渲染内 shadowRoot.innerHTML 恰好读取 21 次（宿主 1 + 子组件 20）', async () => {
    // 确定性拦截「重复读」回归：单遍直拼实现中每个 shadow 内容只经 innerHTML getter 提取一次——
    // 外层宿主 1 次（主流程）+ 20 个嵌套子组件各 1 次（serializeLightDom 递归）= 21，不多读、不少读。
    // 任何多余读取（如恢复「shadowRoot.innerHTML → 临时 template 重解析」往返、或序列化前预扫描
    // 双读）都会使计数翻倍（如 41 次）而必红。计数须在 mockRestore() 之前捕获（restore 会清空
    // mock.calls 历史，restore 后断言会空转假绿）。
    // 预热：确保组件模块与 DOM shim 已就绪，排除首次装载对 spy 计数的干扰
    await renderToString('oas-space', {}, '<oas-tag color="blue">标签</oas-tag>')
    const descriptor = Object.getOwnPropertyDescriptor(ShadowRoot.prototype, 'innerHTML')
    expect(
      typeof descriptor?.get === 'function' && descriptor.configurable,
      '前置条件：ShadowRoot.prototype 应自有可配置的 innerHTML getter（DOM shim 实现契约）',
    ).toBe(true)
    const spy = vi.spyOn(ShadowRoot.prototype, 'innerHTML', 'get')
    let readCount = -1
    try {
      await renderToString('oas-space', {}, nested20)
      readCount = spy.mock.calls.length
    } finally {
      spy.mockRestore()
    }
    expect(
      readCount,
      `单遍序列化期间 shadowRoot.innerHTML 应恰好读取 21 次（外层宿主 1 + 20 个子组件各 1），实际 ${readCount} 次`,
    ).toBe(21)
  })

  it('包裹元素属性序列化：仅转义 & 与 "，< > 与 NBSP 原样保留（与原生 innerHTML 一致）', async () => {
    // light DOM 元素属性序列化口径 = HTML 序列化规范：属性值只转义 & 与 "，
    // < / > 与 NBSP 原样保留（根宿主开标签仍用 4 字符完整转义防属性逃逸，口径不同属有意设计）
    const html = await renderToString('oas-space', {}, `<div title='a>b"c&d\u00A0e'><oas-tag>子</oas-tag></div>`)
    expect(html).toContain('<div title="a>b&quot;c&amp;d\u00A0e">')
    expect(html).toContain('子</oas-tag></div>')
  })

  it('嵌套热路径线性扩展护栏：4 tag 与 20 tag 交替采样，min20 < 8×min4 且 min20 < 200ms', async () => {
    // 为什么不用小阈值绝对墙钟：自托管共享 runner 多 job 并发 + cgroup 节流下，空闲开发机
    // min ≈ 5ms 的负载实测可抖到 38~76ms，min-of-5 < 30ms 这类小阈值必然周期性误红。
    // 环境噪声由「同窗口交替采样」吸收：每轮先测 4 tag 再测 20 tag，两组样本暴露于同样的
    // CPU 抢占/节流条件——抢占/节流为加性延迟，只会压小 min20/min4 比值、不会放大
    // （线性扩展实测空闲 ≈ 4.6×、高负载超卖 ≈ 5.3×）。实现版本的确定性拦截由
    // 「createElement('template')=0 + cloneNode=0 + shadowRoot.innerHTML 读取=21 次」三个用例兜底，
    // 本用例只拦截数量级灾难（如恢复 O(N²) 逐子组件解析往返，实测比值 ≥ 8.2× 必红）。
    const nested4 = Array.from({ length: 4 }, (_, i) => `<oas-tag color="blue">标签${i}</oas-tag>`).join('')
    // 预热各 2 次（模块已装载，此处只为稳定 JIT/缓存）
    await renderToString('oas-space', {}, nested4)
    await renderToString('oas-space', {}, nested4)
    await renderToString('oas-space', {}, nested20)
    await renderToString('oas-space', {}, nested20)
    // 交替采样 5 轮：每轮先测 1 次 4-tag 再测 1 次 20-tag（同窗口共享 CPU 抢占/节流环境）
    const samples4: number[] = []
    const samples20: number[] = []
    for (let round = 0; round < 5; round++) {
      const t0 = performance.now()
      await renderToString('oas-space', {}, nested4)
      samples4.push(performance.now() - t0)
      const t1 = performance.now()
      await renderToString('oas-space', {}, nested20)
      samples20.push(performance.now() - t1)
    }
    const min4 = Math.min(...samples4)
    const min20 = Math.min(...samples20)
    const ratio = min20 / min4
    const detail = `samples4=[${samples4.map((s) => s.toFixed(2)).join('/')}ms] samples20=[${samples20
      .map((s) => s.toFixed(2))
      .join('/')}ms] min20/min4=${ratio.toFixed(2)}×`
    // 线性扩展主判据：20/4 = 5× 数据量，线性实现加固定调用开销实测 ≈ 4.6~5.3×；
    // 8× 上限留足余量，O(N²) 退化必红
    expect(min20, `嵌套序列化应保持线性扩展（20 tag vs 4 tag），${detail}；min20 应 < 8×min4`).toBeLessThan(8 * min4)
    // 灾难性退化兜底：只拦截全量桶装载/事件循环阻塞级灾难。宽天花板对齐 index.test.ts
    // 单组件 100ms 口径（21 组件树 ×2 留余量）；共享 runner 高负载下最差单样本实测 76ms，
    // min-of-5 仍有 >2.5× 余量，不因绝对墙钟周期性误红
    expect(min20, `嵌套序列化灾难兜底：min20=${min20.toFixed(2)}ms 应 < 200ms，${detail}`).toBeLessThan(200)
  })

  it('三层嵌套：layout 多 tag 与 empty 的 DSD 结构完整、指纹位于各子组件 shadow 内容最前', async () => {
    const layoutSlot = [
      '<oas-header>页头</oas-header>',
      '<oas-layout><oas-sider>侧栏</oas-sider><oas-content><oas-empty description="空数据"></oas-empty></oas-content></oas-layout>',
      '<oas-footer>页脚</oas-footer>',
    ].join('')
    const html = await renderToString('oas-layout', {}, layoutSlot)
    // 嵌套 DSD 总数：外层 layout + header + 内层 layout + sider + content + empty + footer = 7
    const tplCount = html.match(/<template shadowrootmode="open">/g)?.length ?? 0
    expect(tplCount, '三层嵌套 DSD 总数应为 7').toBe(7)
    // 每个子组件：宿主开标签后紧跟嵌套 DSD，指纹 meta 位于该子组件 shadow 内容最前
    expect(html).toContain(
      '<oas-header><template shadowrootmode="open"><meta data-oas-ssr="oas-header" data-oas-ssr-v="1">',
    )
    expect(html).toContain(
      '<oas-sider><template shadowrootmode="open"><meta data-oas-ssr="oas-sider" data-oas-ssr-v="1">',
    )
    expect(html).toContain(
      '<oas-content><template shadowrootmode="open"><meta data-oas-ssr="oas-content" data-oas-ssr-v="1">',
    )
    expect(html).toContain(
      '<oas-empty description="空数据"><template shadowrootmode="open"><meta data-oas-ssr="oas-empty" data-oas-ssr-v="1">',
    )
    expect(html).toContain(
      '<oas-footer><template shadowrootmode="open"><meta data-oas-ssr="oas-footer" data-oas-ssr-v="1">',
    )
    // 三层结构与 light DOM 文本完整
    expect(html).toContain('页头</oas-header>')
    expect(html).toContain('侧栏</oas-sider><oas-content>')
    expect(html).toContain('空数据')
    expect(html).toContain('</oas-content></oas-layout><oas-footer>')
    expect(html).toContain('页脚</oas-footer></oas-layout>')
  })

  it('表单嵌套：form > form-item > input 递归 DSD（指纹逐层就位、属性同步保留）', async () => {
    const html = await renderToString(
      'oas-form',
      {},
      '<oas-form-item label="姓名"><oas-input value="张三"></oas-input></oas-form-item>',
    )
    const tplCount = html.match(/<template shadowrootmode="open">/g)?.length ?? 0
    expect(tplCount, 'form/form-item/input 各 1 个 DSD，共 3').toBe(3)
    expect(html).toContain(
      '<oas-form-item label="姓名" data-form-label-align="top"><template shadowrootmode="open"><meta data-oas-ssr="oas-form-item" data-oas-ssr-v="1">',
    )
    expect(html).toContain(
      '<oas-input value="张三" data-size="medium" data-variant="outlined"><template shadowrootmode="open"><meta data-oas-ssr="oas-input" data-oas-ssr-v="1">',
    )
    expect(html).toContain('</oas-input></oas-form-item></oas-form>')
  })

  it('混合 light DOM：特殊文本、注释、void 元素、SVG、div 包裹子组件与 <template> 内不展开', async () => {
    const mixedSlot = [
      'a & b < c > d 特殊文本',
      '<!-- 注释 -->',
      '<input disabled value="a<b&\'c\'">',
      '<svg viewBox="0 0 10 10"><path d="M0 0L10 10"/></svg>',
      '<div><oas-tag closable>带关闭</oas-tag></div>',
      '<template><oas-tag>不展开</oas-tag></template>',
    ].join('')
    const html = await renderToString('oas-space', {}, mixedSlot)
    // DSD 总数：外层 space 1 个 + div 内被 upgrade 的 oas-tag 1 个 = 2
    // （svg/input/文本/注释/模板内 tag 均无 shadow，不产生 DSD）
    const tplCount = html.match(/<template shadowrootmode="open">/g)?.length ?? 0
    expect(tplCount, '混合 light DOM 的 DSD 总数应为 2').toBe(2)
    // 文本节点转义：& < > 逐一转义
    expect(html).toContain('a &amp; b &lt; c &gt; d 特殊文本')
    // HTML 注释原样保留
    expect(html).toContain('<!-- 注释 -->')
    // void 元素序列化：无闭合标签；属性值 & 转义、' 不转义（HTML 序列化语义）
    expect(html).toContain('<input disabled="" value="a<b&amp;\'c\'">')
    expect(html).not.toContain('</input>')
    // 内联 SVG 保留（path 以显式闭合标签序列化）
    expect(html).toContain('<svg viewBox="0 0 10 10"><path d="M0 0L10 10"></path></svg>')
    // div 包裹的白名单子组件递归注入嵌套 DSD，指纹位于其 shadow 内容最前
    expect(html).toContain(
      '<div><oas-tag closable=""><template shadowrootmode="open"><meta data-oas-ssr="oas-tag" data-oas-ssr-v="1">',
    )
    expect(html).toContain('带关闭</oas-tag></div>')
    // light DOM <template> 的 .content 不下钻注入（querySelectorAll('*') 同语义）：
    // 内部 oas-tag 原样保留、不出现嵌套 DSD
    expect(html).toContain('<template><oas-tag>不展开</oas-tag></template>')
  })

  it('SVG 驼峰元素嵌套：foreignObject / linearGradient 的子节点不被排到闭合标签之外', async () => {
    // 回归锁定（单遍序列化实现缺陷）：SVG 驼峰元素（foreignObject / linearGradient）的
    // tagName 保留原大小写，闭合标签匹配必须用 localName（HTML 元素恒小写、与 outerHTML
    // 严格一致）；用小写化 tagName 匹配会失配落入「无闭合标签」兜底，把子节点排到
    // </foreignObject> 之外破坏结构。旧实现 el.innerHTML 路径天然正确，本用例以旧实现
    // 输出为兼容基线。
    // 注：DOM shim 是否升级 SVG 命名空间内的自定义元素属 shim 版本行为，不锁定——
    // 故不断言具体 DSD 总数（当前 shim 下 foreignObject 内的 oas-tag 无 shadowRoot，
    // 仅外层 space 1 个 DSD；浏览器端由解析器正常升级水合）。本用例锁定的是
    // SVG 驼峰元素的包裹结构，与 DSD 数量解耦。
    const svgSlot =
      '<svg viewBox="0 0 100 100"><foreignObject width="100" height="50"><div><oas-tag color="red">悬浮</oas-tag></div></foreignObject><defs><linearGradient id="g"><stop offset="0"/></linearGradient></defs></svg>'
    const html = await renderToString('oas-space', {}, svgSlot)
    // 外层 space 自身的 DSD 必存在
    const tplCount = html.match(/<template shadowrootmode="open">/g)?.length ?? 0
    expect(tplCount, '外层 space 至少 1 个 DSD').toBeGreaterThanOrEqual(1)
    // foreignObject 开标签后紧跟子节点 div（缺陷形态是先出现 </foreignObject>）
    expect(html).toContain('<foreignObject width="100" height="50"><div><oas-tag color="red">')
    // 子内容完整包裹在 </foreignObject> 之内（缺陷形态是 </div> 后直接跟 <defs>）
    expect(html).toContain('悬浮</oas-tag></div></foreignObject>')
    // 驼峰元素 linearGradient 同理：stop 子元素留在其闭合标签之内
    expect(html).toContain('<linearGradient id="g"><stop offset="0"></stop></linearGradient>')
    // svg 整体闭合完整
    expect(html).toContain('</defs></svg>')
  })

  it('无嵌套宿主分支基线：oas-button 快照格式与既有契约一致', async () => {
    const html = await renderToString('oas-button', { type: 'primary' }, '提交')
    expect(html.startsWith('<oas-button type="primary">')).toBe(true)
    expect(html).toContain('<template shadowrootmode="open"><meta data-oas-ssr="oas-button" data-oas-ssr-v="1">')
    expect(html).toContain('<style>')
    expect(html.endsWith('</template>提交</oas-button>')).toBe(true)
  })

  it('共享 document 零残留 + 并发隔离：串行与 Promise.all 并发后 body 回到基线、语言不串', async () => {
    const { document } = ensureShim()
    const body = document.body!
    const baseline = body.childNodes.length
    // 串行渲染零残留
    await renderToString('oas-space', {}, '<oas-tag color="blue">串行一</oas-tag>')
    await renderToString('oas-space', {}, '<oas-tag color="blue">串行二</oas-tag>')
    expect(body.childNodes.length).toBe(baseline)
    // 并发渲染：显式 locale 与默认全局 locale 混跑，嵌套子组件随各自请求语言
    const results = await Promise.all([
      renderToString('oas-space', {}, '<oas-tag closable>并行中文一</oas-tag>', { locale: 'zh-CN' }),
      renderToString('oas-space', {}, '<oas-tag closable>并行中文二</oas-tag>', { locale: 'zh-CN' }),
      renderToString('oas-space', {}, '<oas-tag closable>parallel one</oas-tag>', { locale: 'en' }),
      renderToString('oas-space', {}, '<oas-tag closable>parallel two</oas-tag>', { locale: 'en' }),
      renderToString('oas-space', {}, '<oas-tag color="blue">默认语言</oas-tag>'),
    ])
    expect(results).toHaveLength(5)
    // 并发不串语言（嵌套 oas-tag 的关闭按钮 aria-label 走各自 locale）
    expect(results[0]).toContain('aria-label="关闭"')
    expect(results[1]).toContain('aria-label="关闭"')
    expect(results[2]).toContain('aria-label="Close"')
    expect(results[3]).toContain('aria-label="Close"')
    expect(results[2]).not.toContain('aria-label="关闭"')
    expect(results[0]).not.toContain('aria-label="Close"')
    // 全部渲染结束后 body 回到基线，无残留 template[shadowrootmode] / oas-config-provider
    expect(body.childNodes.length).toBe(baseline)
    expect(body.querySelectorAll('template[shadowrootmode]').length).toBe(0)
    expect(body.querySelectorAll('oas-config-provider').length).toBe(0)
  })
})
