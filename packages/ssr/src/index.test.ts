import { describe, it, expect, beforeEach, vi } from 'vitest'
import { setLocale } from '@oas-ui/i18n'
import { renderToString, SSR_SNAPSHOT_VERSION, WHITELIST } from './index.js'
import { NOT_SSR } from './not-ssr.js'
import { ensureShim } from './shim.js'

/**
 * ensureTag 失败重试用例的模块级开关：首次动态装载 `@oas-ui/ui/feedback/empty`（oas-empty
 * 目录入口）时模拟失败（factory throw → import reject），随后恢复走 importActual 真实模块。
 * 默认 false 时 factory 与真实模块行为完全一致，不影响本文件其他用例。
 */
const emptyModuleState = vi.hoisted(() => ({ failFirst: false }))

vi.mock('@oas-ui/ui/feedback/empty', async () => {
  if (emptyModuleState.failFirst) {
    throw new Error('[oas-ui/ssr test] simulated component module load failure')
  }
  return await vi.importActual('@oas-ui/ui/feedback/empty')
})

/**
 * @oas-ui/ssr 渲染器单测。
 *
 * 说明：renderToString 为 async——首次调用时先装 happy-dom DOM shim，再按 tag 动态 import
 * 对应组件目录（`@oas-ui/ui/<目录>`，define 副作用注册到 shim 的 customElements）。
 * 所有断言针对产出的 DSD 静态快照字符串，happy-dom 环境本身不解析 `<template shadowrootmode>`，
 * 验证对象是输出结构而非浏览器 upgrade 行为（后者由 e2e 验收）。
 *
 * 注意：性能用例（首次冷装载 < 3000ms）必须保持在本文件首位，保证其 tag 的目录
 * import 是冷加载（vitest 按声明顺序执行，同文件内此前未装载过该模块）。
 */
describe('@oas-ui/ssr renderToString', () => {
  beforeEach(() => {
    // 保证用例间 locale 全局态不串（渲染器未传 opts.locale 时沿用当前 locale）
    setLocale('zh-CN')
  })

  it('性能：白名单组件首次冷装载 + 渲染 < 3000ms，二次渲染为毫秒级且远快于首次', async () => {
    // 保持本用例在文件首位：oas-divider 目录此前未被装载，首次渲染即冷装载
    const t0 = performance.now()
    const html = await renderToString('oas-divider', { dashed: 'dashed' }, '分割线')
    const firstMs = performance.now() - t0
    expect(html).toContain('<template shadowrootmode="open">')
    // 全量桶基线 1.8~3.5s vs 按需首载常态 <300ms；3000ms 宽天花板仅作环境兜底，
    // 拦截全量桶回归的真闸门是同文件「按需装载」等白名单功能用例；
    // Windows 多 worker CPU 争抢下的动态 import/编译调度抖动由下方相对断言兜底
    expect(firstMs).toBeLessThan(3000)

    // 热渲染取 min-of-5：取「理想运行时间」估计，滤掉单次 GC / 调度长尾
    // （共享 runner 高并发下单次热渲染曾抖动到 18.6ms 而冷装载仅 68.7ms）；
    // 首次冷装载语义不变——本用例仍在文件首位，首次调用前 oas-divider 目录未被装载。
    const warmSamples: number[] = []
    for (let i = 0; i < 5; i++) {
      const t1 = performance.now()
      await renderToString('oas-divider', { dashed: 'dashed' }, '分割线')
      warmSamples.push(performance.now() - t1)
    }
    const warmMin = Math.min(...warmSamples)
    expect(warmMin).toBeLessThan(100)
    // 快机冷载可能仅 2~5ms：绝对下限 2ms 防相对阈值 <1ms 抖动误红；
    // 相对阈值对 warmMin 判定：热渲染应远快于冷装载（重复冷装载/全量桶回归时 warm ≈ firstMs 必红）
    expect(
      warmMin,
      `热渲染 min-of-5 ${warmMin.toFixed(2)}ms（样本 ${warmSamples.map((s) => s.toFixed(2)).join('/')}ms）应远小于冷装载 ${firstMs.toFixed(2)}ms 的 1/5`,
    ).toBeLessThan(Math.max(2, firstMs / 5))
  })

  it('按需装载：渲染白名单组件后只注册白名单，不装载全量 @oas-ui/ui', async () => {
    const { customElements } = ensureShim()
    await renderToString('oas-button', { type: 'primary' }, '确定')
    // 白名单组件已注册
    expect(customElements.get('oas-button')).toBeDefined()
    // 非白名单组件未被装载（若误走全量 @oas-ui/ui 入口此处会失败）
    expect(customElements.get('oas-input')).toBeUndefined()
    expect(customElements.get('oas-modal')).toBeUndefined()
  })

  it('ensureTag 动态装载失败不缓存 rejected promise：失败后可重试', async () => {
    // 回归锁定：tagLoaded 缓存的装载 Promise 失败时必须清理（对齐 ensureI18nReady /
    // ensureLocalePack 的失败重置口径）——否则首次装载失败后，同进程后续对该 tag 的
    // 所有渲染都直接命中 rejected promise、永久失败，进程只能整体报废。
    emptyModuleState.failFirst = true
    // 清空模块注册表缓存，让下一次动态 import 重新求值 mock factory（触发模拟失败）
    vi.resetModules()
    // vitest 会把 mock factory 的 throw 包装为「There was an error when mocking a module」，
    // 故只断言 rejects 不匹配具体文案
    await expect(renderToString('oas-empty', {}, '')).rejects.toThrow(/mocking a module|simulated component/)
    // 恢复真实模块重试：修复后 tagLoaded 不残留 rejected promise，重新装载成功；
    // 缺陷形态下 cached rejected promise 被直接返回，本行 rejects 导致用例红
    emptyModuleState.failFirst = false
    const html = await renderToString('oas-empty', {}, '')
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('<meta data-oas-ssr="oas-empty" data-oas-ssr-v="1">')
  })

  it('oas-button：DSD 快照 + light DOM slot 文本 + 宿主属性', async () => {
    const html = await renderToString('oas-button', { type: 'primary', size: 'large' }, '提交')
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('<style>')
    // 属性落在宿主标签上
    expect(html).toContain('<oas-button type="primary" size="large">')
    // slot 文本在 template 之外的 light DOM：DSD 模板在最前，文本随后
    expect(html).toContain('</template>提交</oas-button>')
  })

  it('oas-collapsible：DSD 快照 + header 渲染 + slot 文本（白名单一致性回归）', async () => {
    const html = await renderToString('oas-collapsible', { header: '折叠标题' }, '<p>内容</p>')
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('<oas-collapsible header="折叠标题">')
    // header 属性在 shadow 内渲染（非仅回显宿主属性）
    expect(html).toContain('折叠标题</')
    expect(html).toContain('<p>内容</p>')
  })

  it('真水合指纹：快照 shadow 内容最前面（style 之前）嵌入 data-oas-ssr meta，值为对应 tag', async () => {
    const btn = await renderToString('oas-button', {}, '确定')
    // 指纹紧随 template 开头；shadow 内容可能以空白文本节点起始，故 meta 与 style 之间允许有空白
    expect(btn).toContain('<template shadowrootmode="open"><meta data-oas-ssr="oas-button" data-oas-ssr-v="1">')
    // 指纹在 style 之前
    expect(btn.indexOf('<meta data-oas-ssr="oas-button" data-oas-ssr-v="1">')).toBeLessThan(btn.indexOf('<style>'))
    const tag = await renderToString('oas-tag', {}, '标签')
    expect(tag).toContain('<meta data-oas-ssr="oas-tag" data-oas-ssr-v="1">')
    const empty = await renderToString('oas-empty', {}, '')
    expect(empty).toContain('<meta data-oas-ssr="oas-empty" data-oas-ssr-v="1">')
  })

  it('快照版本三方相等：ssr 导出 ≡ core 主入口 ≡ core/ssr-version（单一真相源不得漂移）', async () => {
    // 版本常量单一真相源在 @oas-ui/core/ssr-version（零 DOM 依赖纯常量模块）：
    // core 主入口（hydration 版本闸门）与 @oas-ui/ssr（服务端指纹）都从它 re-export。
    // 三方相等断言兜底防「绕过单源硬编码字面量」回归；同时用真实快照锁定内嵌指纹值。
    // 动态 import：core 主入口求值 class extends HTMLElement 需要 shim 全局
    // （happy-dom 环境已就绪，renderToString 之前也装过 shim）；core/ssr-version 子路径
    // 本身零 DOM 依赖，裸 Node 亦可求值（见 locale-bootstrap-before.test.ts）。
    const { SSR_SNAPSHOT_VERSION: coreVersion } = await import('@oas-ui/core')
    const { SSR_SNAPSHOT_VERSION: subpathVersion } = await import('@oas-ui/core/ssr-version')
    expect(coreVersion).toBe('1')
    expect(subpathVersion).toBe(coreVersion)
    // 公开导出：@oas-ui/ssr 导出与单一真相源严格相等，宿主构造缓存键直接引用
    // 该导出（免硬编码字面量），升级工具升库不会漏改
    expect(SSR_SNAPSHOT_VERSION).toBe(subpathVersion)
    // 快照内嵌指纹紧跟首个 template 开标签，值即公开导出常量
    const snap = await renderToString('oas-button', {}, 'x')
    expect(snap).toContain(
      `<template shadowrootmode="open"><meta data-oas-ssr="oas-button" data-oas-ssr-v="${SSR_SNAPSHOT_VERSION}">`,
    )
  })

  it('oas-tag：关闭按钮 aria-label 走 locale', async () => {
    const html = await renderToString('oas-tag', { type: 'success', closable: 'true' }, '新功能')
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('<style>')
    expect(html).toContain('<oas-tag type="success" closable="true">')
    expect(html).toContain('</template>新功能</oas-tag>')
    expect(html).toContain('aria-label="关闭"')
  })

  it('oas-tag-group：组容器快照含 role/aria-label（i18n 默认）与子签', async () => {
    const html = await renderToString(
      'oas-tag-group',
      { value: 'a' },
      '<oas-tag checkable value="a">选项 A</oas-tag><oas-tag checkable value="b">选项 B</oas-tag>',
    )
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('role="group"')
    expect(html).toContain('aria-label="标签组"')
    // 子签递归序列化 + checked 同步（value=a → 子签 A 选中；属性序列化为 key="" 形式）
    expect(html).toContain('<oas-tag checkable="" value="a"')
    expect(html).toContain('checked=""')
  })

  it('oas-compact：紧凑容器快照含 group role 与子控件', async () => {
    const html = await renderToString(
      'oas-compact',
      {},
      '<oas-input placeholder="关键词"></oas-input><oas-button type="primary">搜索</oas-button>',
    )
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('role="group"')
    expect(html).toContain('<oas-input')
    expect(html).toContain('<oas-button')
  })

  it('oas-empty：默认文案走 locale registry（zh-CN 暂无数据）', async () => {
    const html = await renderToString('oas-empty', {}, '', { locale: 'zh-CN' })
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('<style>')
    expect(html).toContain('暂无数据')
    expect(html).not.toContain('No data')
  })

  it('oas-divider：属性与分隔文本', async () => {
    const html = await renderToString('oas-divider', { dashed: 'dashed' }, '分割线')
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('<style>')
    expect(html).toContain('<oas-divider dashed="dashed">')
    expect(html).toContain('</template>分割线</oas-divider>')
  })

  it('typography 三兄弟：oas-text / oas-title / oas-paragraph', async () => {
    const text = await renderToString('oas-text', { type: 'secondary' }, '正文')
    expect(text).toContain('<template shadowrootmode="open">')
    expect(text).toContain('<oas-text type="secondary">')
    expect(text).toContain('</template>正文</oas-text>')
    // 结构含 wrap/content/suffix/actions（v2.1 补齐后模板）
    expect(text).toContain('class="wrap"')
    expect(text).toContain('class="actions"')
    expect(text).toContain('class="content"')
    expect(text).toContain('class="suffix"')

    const title = await renderToString('oas-title', { level: '2' }, '标题')
    expect(title).toContain('<oas-title level="2">')
    expect(title).toContain('</template>标题</oas-title>')

    const para = await renderToString('oas-paragraph', {}, '段落')
    expect(para).toContain('<oas-paragraph>')
    expect(para).toContain('</template>段落</oas-paragraph>')
  })

  it('locale：empty 文案 zh-CN=暂无数据 / en=No data', async () => {
    const zh = await renderToString('oas-empty', {}, '', { locale: 'zh-CN' })
    expect(zh).toContain('暂无数据')
    expect(zh).not.toContain('No data')

    const enHtml = await renderToString('oas-empty', {}, '', { locale: 'en' })
    expect(enHtml).toContain('No data')
    expect(enHtml).not.toContain('暂无数据')
  })

  it('locale：内置 ar（RTL 语言包）可按名直接渲染，不需要宿主预注册', async () => {
    const ar = (await import('@oas-ui/i18n/ar')).default
    const html = await renderToString('oas-empty', {}, '', { locale: 'ar' })
    expect(html).toContain(ar.messages['empty.noData'])
    expect(html).not.toContain('暂无数据')
    expect(html).not.toContain('No data')
  })

  it('locale：别名与地区变体按 BCP 47 归一（zh-TW → zh-Hant、pt → pt-BR、en_US → en）', async () => {
    const tw = await renderToString('oas-empty', {}, '', { locale: 'zh-TW' })
    expect(tw).toContain('暫無資料')
    const br = await renderToString('oas-empty', {}, '', { locale: 'pt' })
    expect(br).toContain('Sem dados')
    const us = await renderToString('oas-empty', {}, '', { locale: 'en_US' })
    expect(us).toContain('No data')
  })

  it('locale：希伯来语（RTL）可按别名 he-IL 渲染', async () => {
    const he = (await import('@oas-ui/i18n/he')).default
    const html = await renderToString('oas-empty', {}, '', { locale: 'he-IL' })
    expect(html).toContain(he.messages['empty.noData'])
    expect(html).not.toContain('No data')
  })

  it('locale：宿主注册的别名自定义包优先于内置包（registered-first，不被 SSR 装载覆盖）', async () => {
    const es = (await import('@oas-ui/i18n/es')).default
    // 先渲染一次安装 shim + registry，再按文档注册自定义别名包
    await renderToString('oas-empty', {}, '', { locale: 'en' })
    const { registerLocale } = await import('@oas-ui/i18n')
    registerLocale({ name: 'es-419', messages: { ...es.messages, 'empty.noData': 'CUSTOM-ES' } })
    const html = await renderToString('oas-empty', {}, '', { locale: 'es-419' })
    expect(html).toContain('CUSTOM-ES')
    expect(html).not.toContain('Sin datos')
    // 恢复内置 es，避免影响后续用例
    registerLocale(es)
  })

  it('locale：未注册 locale 显式 devWarn 一次并回退内置 en（不静默借用全局 locale）', async () => {
    const warnings: unknown[][] = []
    const spy = vi.spyOn(console, 'warn').mockImplementation((...args: unknown[]) => {
      warnings.push(args)
    })
    try {
      const html = await renderToString('oas-empty', {}, '', { locale: 'xx-XX' })
      // 回退到确定的内置 en（不是当前全局 zh-CN，也不是 raw key）
      expect(html).toContain('No data')
      expect(html).not.toContain('暂无数据')
      expect(html).not.toContain('empty.noData')
      expect(warnings).toHaveLength(1)
      expect(String(warnings[0]?.[0])).toContain('xx-XX')
      expect(String(warnings[0]?.[0])).toContain('en')
      // 同一未知 locale 只告警一次，避免逐请求刷屏
      await renderToString('oas-empty', {}, '', { locale: 'xx-XX' })
      expect(warnings).toHaveLength(1)
    } finally {
      spy.mockRestore()
    }
  })

  it('locale：宿主 registerLocale 注册的自定义 locale 仍按名生效（不被回退逻辑吞掉）', async () => {
    const { registerLocale } = await import('@oas-ui/i18n')
    const en = (await import('@oas-ui/i18n/en')).default
    registerLocale({ ...en, name: 'xx-custom' })
    const html = await renderToString('oas-empty', {}, '', { locale: 'xx-custom' })
    expect(html).toContain('No data')
    expect(html).not.toContain('暂无数据')
  })

  it('oas-table：JSON attribute 声明式通道产出表头与数据行快照', async () => {
    const html = await renderToString(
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
    )
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('<style>')
    // 宿主属性保留 columns/data JSON（attribute 通道可被浏览器 upgrade 后重新解析）
    expect(html).toContain('<oas-table columns=')
    expect(html).toContain('data=')
    // 快照含表头标题与数据单元格文本（非虚拟模式同步渲染，无 rAF/测量依赖）
    expect(html).toContain('<th')
    expect(html).toContain('>Name<')
    expect(html).toContain('>Age<')
    expect(html).toContain('Alice')
    expect(html).toContain('Bob')
    // 快照含数据行部件
    expect(html).toContain('part="row"')
  })

  it('oas-table：JSON 非法时容错为空态快照，不抛错', async () => {
    const html = await renderToString('oas-table', { columns: 'not-json', data: '[{bad' }, '', {
      locale: 'zh-CN',
    })
    expect(html).toContain('<template shadowrootmode="open">')
    // 空态占位（zh-CN 默认文案）
    expect(html).toContain('暂无数据')
    // 无数据行
    expect(html).not.toContain('part="row"')
  })

  // —— oas-map：JSON attribute 声明式通道（geojson/values/insets 可序列化 JSON 数据） ——
  const MAP_FC = JSON.stringify({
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

  it('oas-map：geojson/values attribute 通道直出分区着色快照（中文区域名 + 数值 title）', async () => {
    const html = await renderToString(
      'oas-map',
      {
        geojson: MAP_FC,
        values: JSON.stringify({ 示例区域甲: 1200, 示例区域乙: 3600 }),
        bins: '3',
        'region-key': 'name',
      },
      '',
      { locale: 'zh-CN' },
    )
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('<style>')
    // 宿主属性保留 JSON 原文（attribute 通道可被浏览器 upgrade 后重新解析）
    expect(html).toContain('<oas-map geojson=')
    expect(html).toContain('values=')
    // 区域 path 就位：data-key 用 region-key 字段值，data-has-value 标记数值命中
    expect(html).toContain('class="region"')
    expect(html).toContain('data-key="示例区域甲"')
    expect(html).toContain('data-key="示例区域乙"')
    expect(html).toMatch(/data-has-value="" data-key="示例区域甲"/)
    // title 承载区域名 + 数值（zh-CN 千分位）
    expect(html).toContain('<title>示例区域甲 1,200</title>')
    // bins 图例：3 档色块 + 区间标签
    expect(html).toContain('part="legend"')
    expect(html).toMatch(/legend-swatch/)
    // 默认 520 渲染帧（happy-dom 无布局回退口径），svg 尺寸属性直出
    expect(html).toMatch(/<svg class="map" part="map" [^>]*width="520"/)
  })

  it('oas-map：无数据（values 空）区域走中性底色 title 含「无数据」，legend 隐藏', async () => {
    const html = await renderToString('oas-map', { geojson: MAP_FC, values: '{}' }, '', { locale: 'zh-CN' })
    expect(html).not.toContain('data-has-value=""')
    expect(html).toContain('<title>示例区域甲 暂无数据</title>')
    // 图例容器隐藏且无内容（模板常驻节点，hidden 属性即关闭语义）
    expect(html).toMatch(/<div class="legend" part="legend" hidden/)
  })

  it('oas-map：legend="false" 关闭图例；insets attribute 通道直出小窗与主图指示框', async () => {
    const html = await renderToString(
      'oas-map',
      {
        geojson: MAP_FC,
        values: JSON.stringify({ 示例区域甲: 5, 示例区域乙: 90 }),
        legend: 'false',
        insets: JSON.stringify([
          { region: { lonMin: 100.5, latMin: 30.5, lonMax: 103.5, latMax: 33.5 }, label: '示例插图' },
        ]),
      },
      '',
      { locale: 'zh-CN' },
    )
    // 图例关闭：常驻容器带 hidden 且内容为空
    expect(html).toMatch(/<div class="legend" part="legend" hidden=""><\/div>/)
    // 小窗直出（独立投影帧 + 中文标签）+ 区域归属标记 + 主图虚线指示框
    expect(html).toContain('class="inset pos-bottom-right"')
    expect(html).toContain('示例插图')
    expect(html).toMatch(/data-inset="0"/)
    expect(html).toContain('class="inset-indicator"')
  })

  it('oas-map：geojson 非法 JSON 容错为空态快照（不抛错），宿主属性保留原文', async () => {
    const html = await renderToString('oas-map', { geojson: 'not-json' }, '', { locale: 'zh-CN' })
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('暂无数据')
    expect(html).not.toContain('class="region"')
    expect(html).toContain('geojson="not-json"')
  })

  it('oas-map：确定性——同 geojson/values/insets 两次 renderToString 逐字节一致（含 legend 与 inset 窗）', async () => {
    const attrs = {
      geojson: MAP_FC,
      values: JSON.stringify({ 示例区域甲: 12.5, 示例区域乙: 88.25 }),
      bins: '4',
      insets: JSON.stringify([{ region: { lonMin: 100.5, latMin: 30.5, lonMax: 103.5, latMax: 33.5 }, label: '窗' }]),
    }
    const first = await renderToString('oas-map', attrs, '', { locale: 'zh-CN' })
    const second = await renderToString('oas-map', attrs, '', { locale: 'zh-CN' })
    expect(second).toBe(first)
    // 该形态必须真实触发数据路径（图例 + 小窗都在场），否则断言空转
    expect(first).toContain('legend-swatch')
    expect(first).toContain('class="inset pos-bottom-right"')
  })

  it('oas-affix：测量组件快照为未校正态（SSR 端不做吸顶预判，快照恒非吸），浏览器端 rAF 按真实布局校正', async () => {
    const html = await renderToString('oas-affix', { offset: '100' }, '吸顶导航')
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('<style>')
    expect(html).toContain('<oas-affix offset="100">')
    // 快照语义：SSR 端无法得知真实布局（rect 恒 0），不做吸顶预判 → 快照恒非吸（未校正态）；
    // 浏览器端水合后 rAF 校正时「脱流与占位同帧」，后续元素布局稳定不闪动
    expect(html).toContain('class="placeholder"')
    expect(html).toContain('class="wrap"')
    expect(html).not.toContain('class="wrap fixed"')
    // 骨架与 slot 内容同步完整
    expect(html).toContain('</template>吸顶导航</oas-affix>')
  })

  it('oas-ellipsis：文本同步入快照，省略形态类已写入、测量态（溢出/tooltip）不进快照属预期', async () => {
    const text = '这是一段很长的文本用于验证省略组件在 SSR 快照中的文本同步渲染行为'
    const html = await renderToString('oas-ellipsis', { text, rows: '2' }, '')
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('<style>')
    expect(html).toContain(`text="${text}"`)
    // 文本内容同步写入（快照可见骨架+文本）
    expect(html).toContain(`>${text}</div>`)
    // 行数形态（.multi + line-clamp）在 SSR 即写入（由 rows 决定，非测量依赖）；
    // clamp 效果由 shadow 样式表规则 `-webkit-line-clamp: var(--oas-ellipsis-lines, N)` 驱动、
    // 行数值走内联自定义属性——两者都在快照里，故禁 JS 首帧即截断。
    // （happy-dom ≥20.14.5 会丢弃内联 `-webkit-line-clamp` 属性；自定义属性与样式表文本原样保留。）
    expect(html).toContain('class="text multi"')
    expect(html).toContain('--oas-ellipsis-lines: 2')
    expect(html).toContain('-webkit-line-clamp: var(--oas-ellipsis-lines')
    // 测量态（溢出判定）happy-dom 全 0 → 无溢出 → toggle 保持 hidden、不挂 tooltip
    expect(html).toContain('class="toggle" part="toggle" hidden=""')
    expect(html).not.toContain('oas-tooltip')
  })

  it('oas-scroll-area：骨架 + slot 内容同步，视口尺寸写入、溢出态不进快照属预期', async () => {
    const html = await renderToString('oas-scroll-area', { height: '200' }, '<p>滚动内容</p>')
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('<style>')
    expect(html).toContain('<oas-scroll-area height="200">')
    expect(html).toContain('</template><p>滚动内容</p></oas-scroll-area>')
    // 视口尺寸（非测量态）同步写入
    expect(html).toContain('class="viewport"')
    // happy-dom 溢出测量全 0 → 轨道无 visible/peek（快照=未校正态，浏览器 rAF 校正）
    expect(html).toContain('class="track track-v"')
    expect(html).not.toContain('track-v visible')
  })

  it('oas-tree：JSON data 声明式通道产出节点行快照（含展开子节点）', async () => {
    const html = await renderToString(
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
    )
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('<style>')
    // 宿主属性保留 data JSON（attribute 通道可被浏览器 upgrade 后重新解析）
    expect(html).toContain('<oas-tree data=')
    // 快照含树行骨架与节点文本
    expect(html).toContain('role="treeitem"')
    expect(html).toContain('节点 A')
    expect(html).toContain('子节点 1')
    // 展开按钮 aria-expanded 同步
    expect(html).toContain('aria-expanded="true"')
  })

  it('oas-select：JSON options 声明式通道产出触发器与下拉选项快照', async () => {
    const html = await renderToString(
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
    )
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('<style>')
    expect(html).toContain('<oas-select options=')
    expect(html).toContain('value="banana"')
    // 触发器 combobox 角色 + 已选值 label
    expect(html).toContain('role="combobox"')
    expect(html).toContain('香蕉')
    // 下拉选项行（关闭态快照，浏览器 upgrade 后交互展开）
    expect(html).toContain('role="option"')
    expect(html).toContain('苹果')
    expect(html).toContain('橙子')
    // 选中项 aria-selected 同步
    expect(html).toContain('aria-selected="true"')
  })

  it('oas-tree/oas-select：data/options JSON 非法时容错为空态快照，不抛错', async () => {
    const tree = await renderToString('oas-tree', { data: '[{bad', expanded: '["a"]' }, '', {
      locale: 'zh-CN',
    })
    expect(tree).toContain('<template shadowrootmode="open">')
    expect(tree).not.toContain('role="treeitem"')

    const select = await renderToString('oas-select', { options: 'not-json' }, '', {
      locale: 'zh-CN',
    })
    expect(select).toContain('<template shadowrootmode="open">')
    expect(select).not.toContain('role="option"')
    // 空态：placeholder 兜底（合法 JSON 数组空态）
    expect(select).toContain('请选择')
  })

  it('非白名单 tag 抛错并列出白名单', async () => {
    // 命令式组件（无初始 DOM）不在白名单：message/toast/notification 等动态创建，SSR 无意义
    await expect(renderToString('oas-message')).rejects.toThrow(/非白名单 tag「oas-message」/)
    await expect(renderToString('oas-toast')).rejects.toThrow(/oas-button/)
    await expect(renderToString('oas-notification')).rejects.toThrow(/oas-empty/)
    // theme-editor 为开发工具组件，评估后排除（无 SSR 意义）
    await expect(renderToString('oas-theme-editor')).rejects.toThrow(/oas-message|非白名单/)
    // 报错文案不得把「非 renderToString 白名单」笼统说成「其余组件仍为客户端渲染」——oas-sidenav 支持 Light DOM SSR
    await expect(renderToString('oas-sidenav')).rejects.toThrow(/renderSidenavHtml/)
    await expect(renderToString('oas-sidenav')).rejects.not.toThrow(/其余组件仍为客户端渲染/)
  })

  it('attrs 值含引号/尖括号时正确转义', async () => {
    const html = await renderToString('oas-button', { title: 'a"b<c>&d' }, 'x')
    expect(html).toContain('title="a&quot;b&lt;c&gt;&amp;d"')
  })

  it('重复调用幂等：两次渲染结果一致（body 无累积）', async () => {
    const a = await renderToString('oas-button', { type: 'primary' }, '确定', { locale: 'zh-CN' })
    const b = await renderToString('oas-button', { type: 'primary' }, '确定', { locale: 'zh-CN' })
    expect(b).toBe(a)
  })

  // ---- DSD 批次 1：表单组件白名单化（template/bind/hydrate 拆分 + 数据组件 JSON 通道） ----

  it('oas-input：骨架 + value/placeholder 宿主属性同步', async () => {
    const html = await renderToString('oas-input', { value: 'hello', placeholder: '请输入' }, '')
    expect(html).toContain('<template shadowrootmode="open">')
    // size/variant 恒反射 data-* 属性（能力收尾批起），宿主开标签含 data-size/data-variant
    expect(html).toContain('<oas-input value="hello" placeholder="请输入" data-size="medium" data-variant="outlined">')
    expect(html).toContain('<input part="input"')
  })

  it('oas-textarea：骨架 + value 同步', async () => {
    const html = await renderToString('oas-textarea', { value: '多行文本', rows: '4' }, '')
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('<oas-textarea value="多行文本" rows="4" data-size="medium" data-variant="outlined">')
    expect(html).toContain('<textarea part="textarea"')
  })

  it('oas-checkbox / oas-radio：选中态同步', async () => {
    const cb = await renderToString('oas-checkbox', { checked: '' }, '记住我')
    expect(cb).toContain('<oas-checkbox checked="" data-size="medium" data-variant="default">')
    expect(cb).toContain('<input part="checkbox"')
    expect(cb).toContain('aria-checked="true"')
    expect(cb).toContain('</template>记住我</oas-checkbox>')

    const rd = await renderToString('oas-radio', { checked: '', value: 'a' }, 'A')
    expect(rd).toContain('<oas-radio checked="" value="a" data-size="medium" data-variant="default">')
    expect(rd).toContain('<input part="radio"')
    expect(rd).toContain('aria-checked="true"')
  })

  it('oas-checkbox-group / oas-radio-group：fieldset 骨架 + light DOM 子项保留（子组件嵌套 DSD 序列化）', async () => {
    const children = '<oas-checkbox value="a">A</oas-checkbox><oas-checkbox value="b">B</oas-checkbox>'
    const cg = await renderToString('oas-checkbox-group', { value: '["a"]' }, children)
    expect(cg).toContain('<template shadowrootmode="open">')
    expect(cg).toContain('<fieldset part="group">')
    expect(cg).toContain('</template>')
    // 子项原样保留 + 每个已 upgrade 的子组件被包成嵌套 DSD（含子组件指纹）；
    // checked 由 checkbox-group 对 light DOM 同步写入（处理后的 el.innerHTML）；
    // 序列化属性序：value → data-size → data-variant → checked（能力收尾批起镜像 data-*）
    expect(cg).toContain(
      '<oas-checkbox value="a" data-size="medium" data-variant="default" checked=""><template shadowrootmode="open">',
    )
    expect(cg).toContain('<meta data-oas-ssr="oas-checkbox" data-oas-ssr-v="1">')
    expect(cg).toContain(
      '<oas-checkbox value="b" data-size="medium" data-variant="default"><template shadowrootmode="open">',
    )
    expect(cg).toContain('A</oas-checkbox>')
    expect(cg).toContain('B</oas-checkbox>')

    const rg = await renderToString('oas-radio-group', { value: 'a' }, '<oas-radio value="a">A</oas-radio>')
    expect(rg).toContain('<oas-radio-group value="a" data-direction="vertical">')
    // radio-group 的 fieldset 带 role="radiogroup"（键盘组模式改造加的正确语义）
    expect(rg).toContain('<fieldset part="group" role="radiogroup">')
    // 互斥 name 不进快照（维护批 fix round：groupName 为运行时自增唯一值，写进快照会让
    // 同属性两次渲染不可复现）——SSR 段跳过 name 写入，水合后恢复互斥
    expect(rg).toContain('<oas-radio value="a" data-size="medium" data-variant="default" checked="">')
    expect(rg).not.toContain('name="oas-radio-group-')
    expect(rg).toContain('<template shadowrootmode="open">')
    expect(rg).toContain('<meta data-oas-ssr="oas-radio" data-oas-ssr-v="1">')
  })

  it('oas-switch：checked 同步 aria-checked', async () => {
    const html = await renderToString('oas-switch', { checked: '', size: 'small' }, '')
    expect(html).toContain('<oas-switch')
    expect(html).toContain('checked=""')
    expect(html).toContain('size="small"')
    expect(html).toContain('<button part="switch" role="switch"')
    expect(html).toContain('aria-checked="true"')
  })

  it('oas-slider：range 骨架 + value/min/max 同步', async () => {
    const html = await renderToString('oas-slider', { value: '60', min: '0', max: '100' }, '')
    // size / thumb-shape / tooltip-position 恒反射 data-*
    expect(html).toContain('<oas-slider value="60" min="0" max="100" data-size="md"')
    expect(html).toContain('data-thumb-shape="round"')
    expect(html).toContain('data-tooltip-pos="top">')
    // N 把手泛化后模板属性序为 type 在前（part 在后）——按新序断言
    expect(html).toContain('<input type="range" part="track"')
  })

  it('oas-input-number：数字输入骨架 + value 同步', async () => {
    const html = await renderToString('oas-input-number', { value: '12', min: '0', max: '100' }, '')
    expect(html).toContain('<oas-input-number value="12" min="0" max="100">')
    // 能力收尾批起内层换 input[type=text] + inputmode=decimal（formatter/解析语义），手动补 spinbutton aria
    expect(html).toContain('<input part="input" type="text"')
    expect(html).toContain('part="up"')
    expect(html).toContain('part="down"')
  })

  it('oas-input-number：显式 locale=de-DE 确定性直出 1.234,50（与服务端宿主默认 locale 无关）', async () => {
    // aria-valuetext 承载格式化回显文本（update → syncAriaValue setAttribute），
    // 是 DSD 快照中格式化输出的可观测面；旧实现 Intl.NumberFormat(undefined) 用
    // 服务端进程默认 locale，de-DE 场景输出按宿主默认（如 en-US 的 1,234.50）→ 水合漂移
    const html = await renderToString(
      'oas-input-number',
      { value: '1234.5', precision: '2', grouping: 'true', locale: 'de-DE' },
      '',
    )
    expect(html).toContain('aria-valuetext="1.234,50"')
    expect(html).not.toContain('1,234.50')
  })

  it('oas-input-number：config-provider 注入 locale 上下文亦生效（de-DE 子树）', async () => {
    const html = await renderToString(
      'oas-config-provider',
      { locale: 'de-DE' },
      '<oas-input-number value="1234.5" precision="2" grouping="true"></oas-input-number>',
    )
    expect(html).toContain('aria-valuetext="1.234,50"')
  })

  it('oas-input-number：同进程连续 de-DE → en-US → de-DE 渲染各自确定（零跨请求缓存污染）', async () => {
    const base = { value: '1234.5', precision: '2', grouping: 'true' }
    const de1 = await renderToString('oas-input-number', { ...base, locale: 'de-DE' }, '')
    const en = await renderToString('oas-input-number', { ...base, locale: 'en-US' }, '')
    const de2 = await renderToString('oas-input-number', { ...base, locale: 'de-DE' }, '')
    expect(de1).toContain('aria-valuetext="1.234,50"')
    expect(en).toContain('aria-valuetext="1,234.50"')
    expect(de2).toContain('aria-valuetext="1.234,50"')
    // en 渲染后 de 分隔符不得滞留旧缓存（旧进程级单值缓存缺陷形态：de2 出现 1,234.50）
    expect(de2).not.toContain('1,234.50')
  })

  it('oas-rate：评分骨架 + aria-valuenow 同步 + 星形部件', async () => {
    const html = await renderToString('oas-rate', { value: '4' }, '')
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('role="slider"')
    expect(html).toContain('aria-valuenow="4"')
    expect(html).toContain('part="star"')
  })

  it('oas-auto-complete：options JSON 通道保留 + 输入骨架', async () => {
    const options = JSON.stringify([
      { label: '苹果', value: 'apple' },
      { label: '香蕉', value: 'banana' },
    ])
    const html = await renderToString('oas-auto-complete', { options, value: 'apple' }, '')
    expect(html).toContain('<oas-auto-complete options=')
    expect(html).toContain('value="apple"')
    expect(html).toContain('<input part="input" role="combobox"')
    // 下拉关闭态：不含选项行（浏览器 upgrade 后输入才展开）
    expect(html).not.toContain('role="option"')
  })

  it('oas-combobox：options JSON 通道 + 已选值 label 回填输入框', async () => {
    const options = JSON.stringify([
      { label: '苹果', value: 'apple' },
      { label: '香蕉', value: 'banana' },
    ])
    const html = await renderToString('oas-combobox', { options, value: 'banana' }, '')
    expect(html).toContain('<oas-combobox options=')
    expect(html).toContain('value="banana"')
    expect(html).toContain('role="combobox"')
    // 受控 value 回填 label（触发文案）
    expect(html).toContain('香蕉')
    // 下拉关闭态
    expect(html).not.toContain('role="option"')
  })

  it('oas-cascader：options JSON 通道 + 已选路径 label 展示', async () => {
    const options = JSON.stringify([
      { label: '节点 A', value: 'a', children: [{ label: '子节点 1', value: 'a-1' }] },
      { label: '节点 B', value: 'b' },
    ])
    const html = await renderToString('oas-cascader', { options, value: '["a","a-1"]' }, '')
    expect(html).toContain('<oas-cascader options=')
    expect(html).toContain('节点 A / 子节点 1')
    expect(html).toContain('part="trigger"')
    // 下拉关闭态
    expect(html).not.toContain('part="panel"')
  })

  it('oas-tree-select：options JSON 通道 + 已选节点 label 展示', async () => {
    const options = JSON.stringify([{ label: '节点 A', value: 'a', children: [{ label: '子节点 1', value: 'a-1' }] }])
    const html = await renderToString('oas-tree-select', { options, value: 'a' }, '')
    expect(html).toContain('<oas-tree-select options=')
    expect(html).toContain('value="a"')
    expect(html).toContain('节点 A')
    expect(html).toContain('part="trigger"')
    // 下拉关闭态
    expect(html).not.toContain('role="treeitem"')
  })

  it('oas-mentions：options JSON 通道 + textarea 骨架 + value 同步', async () => {
    const options = JSON.stringify([
      { label: '张三', value: 'zhangsan' },
      { label: '李四', value: 'lisi' },
    ])
    const html = await renderToString('oas-mentions', { options, value: '你好 @张' }, '')
    expect(html).toContain('<oas-mentions options=')
    expect(html).toContain('<textarea part="textarea"')
    // 提及面板关闭态
    expect(html).not.toContain('part="option"')
  })

  it('oas-date-picker：触发器 value 格式化同步，面板关闭态不进快照', async () => {
    const html = await renderToString('oas-date-picker', { value: '2024-01-15' }, '', {
      locale: 'zh-CN',
    })
    // data-size 为 size 镜像属性（与 oas-input 同契约）
    expect(html).toContain('<oas-date-picker value="2024-01-15" data-size="medium">')
    expect(html).toContain('part="trigger"')
    expect(html).toContain('2024-01-15')
    // 面板关闭态：不含日历网格
    expect(html).not.toContain('role="grid"')
  })

  it('oas-time-picker：触发器 value 格式化同步，面板关闭态不进快照', async () => {
    const html = await renderToString('oas-time-picker', { value: '12:30:00' }, '', {
      locale: 'zh-CN',
    })
    // data-size 为 size 镜像属性（与 oas-input 同契约）
    expect(html).toContain('<oas-time-picker value="12:30:00" data-size="medium">')
    expect(html).toContain('part="trigger"')
    expect(html).toContain('12:30:00')
    // 面板关闭态：不含选项行（列容器骨架在模板中，属预期）
    expect(html).not.toContain('role="option"')
  })

  it('oas-calendar：月网格同步入快照（选中日 + 周表头）', async () => {
    const html = await renderToString('oas-calendar', { value: '2024-02-10' }, '', {
      locale: 'zh-CN',
    })
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('part="grid"')
    expect(html).toContain('role="grid"')
    expect(html).toContain('part="today"')
  })

  it('oas-upload：空态骨架（无文件时占位文案走 locale）', async () => {
    const html = await renderToString('oas-upload', {}, '', { locale: 'zh-CN' })
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('part="zone"')
    expect(html).toContain('暂无文件')
  })

  it('oas-transfer：data JSON 通道产出左侧面板数据行', async () => {
    const html = await renderToString(
      'oas-transfer',
      {
        data: JSON.stringify([
          { key: 'a', label: '苹果' },
          { key: 'b', label: '香蕉' },
        ]),
      },
      '',
      { locale: 'zh-CN' },
    )
    expect(html).toContain('<oas-transfer data=')
    expect(html).toContain('part="option"')
    expect(html).toContain('苹果')
    expect(html).toContain('香蕉')
  })

  it('oas-transfer：data 非法 JSON 容错为空态，不抛错', async () => {
    const html = await renderToString('oas-transfer', { data: '[{bad' }, '', { locale: 'zh-CN' })
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).not.toContain('part="option"')
  })

  it('oas-color-picker：触发器色块与 hex 文本同步', async () => {
    const html = await renderToString('oas-color-picker', { value: '#0b6cff' }, '', {
      locale: 'zh-CN',
    })
    expect(html).toContain('<oas-color-picker value="#0b6cff">')
    expect(html).toContain('part="trigger"')
    expect(html).toContain('#0b6cff')
    // 预设色板由 update 同步渲染（确定性），面板本体 display:none 属关闭态
    expect(html).toContain('part="preset"')
  })

  it('oas-toggle-button：pressed 同步 aria-pressed', async () => {
    const html = await renderToString('oas-toggle-button', { pressed: '', value: 'a' }, '白天')
    expect(html).toContain('<oas-toggle-button pressed="" value="a" data-size="medium" data-variant="solid">')
    expect(html).toContain('aria-pressed="true"')
    expect(html).toContain('</template>白天</oas-toggle-button>')
  })

  it('oas-toggle-group：items JSON 通道产出按钮组 + 选中态同步', async () => {
    const items = JSON.stringify([
      { label: '日', value: 'day' },
      { label: '周', value: 'week' },
    ])
    const html = await renderToString('oas-toggle-group', { items, value: 'week' }, '')
    expect(html).toContain('<oas-toggle-group items=')
    expect(html).toContain('value="week"')
    expect(html).toContain('part="item"')
    expect(html).toContain('>日<')
    expect(html).toContain('>周<')
    expect(html).toContain('aria-checked="true"')
  })

  it('oas-pin-input：value 拆格同步到每格输入框', async () => {
    const html = await renderToString('oas-pin-input', { value: '123', length: '4' }, '')
    expect(html).toContain('<oas-pin-input value="123" length="4">')
    expect(html).toContain('part="container"')
    expect(html).toContain('part="cell"')
    // 4 格且值拆到各格
    const cells = html.match(/part="cell"/g)
    expect(cells?.length).toBe(4)
  })

  it('oas-dynamic-input：model-value JSON 通道产出行骨架（内嵌 oas-input）', async () => {
    const html = await renderToString('oas-dynamic-input', { 'model-value': '["a","b"]' }, '')
    expect(html).toContain('<oas-dynamic-input model-value="[&quot;a&quot;,&quot;b&quot;]" data-size="medium">')
    expect(html).toContain('part="rows"')
    expect(html).toContain('part="row-input"')
    expect(html).toContain('<oas-input')
    expect(html).toContain('part="add"')
  })

  it('oas-dynamic-tags：model-value JSON 通道产出标签行', async () => {
    const html = await renderToString('oas-dynamic-tags', { 'model-value': '["标签1"]' }, '')
    expect(html).toContain('<oas-dynamic-tags model-value="[&quot;标签1&quot;]" data-size="medium">')
    expect(html).toContain('part="tags"')
    expect(html).toContain('part="tag"')
    expect(html).toContain('标签1')
    expect(html).toContain('part="input"')
  })

  it('oas-editable：展示态快照（value 文本同步，编辑态默认隐藏）', async () => {
    const html = await renderToString('oas-editable', { value: '可编辑文本' }, '')
    expect(html).toContain('<oas-editable value="可编辑文本" data-size="medium" data-trigger="text">')
    expect(html).toContain('part="display"')
    expect(html).toContain('可编辑文本')
    // 编辑态容器默认隐藏
    expect(html).toContain('part="edit" hidden')
  })

  it('oas-form：form 骨架 + rules JSON 通道保留（嵌套 form-item DSD 序列化）', async () => {
    const rules = JSON.stringify({ name: [{ required: true }] })
    const html = await renderToString('oas-form', { rules }, '<oas-form-item label="姓名"></oas-form-item>')
    expect(html).toContain('<oas-form rules=')
    expect(html).toContain('<form part="form"')
    // form-item 嵌套 DSD：组件对 light DOM 的同步（data-form-label-align）也保留
    expect(html).toContain(
      '</template><oas-form-item label="姓名" data-form-label-align="top"><template shadowrootmode="open">',
    )
    expect(html).toContain('<meta data-oas-ssr="oas-form-item" data-oas-ssr-v="1">')
    expect(html).toContain('</oas-form-item></oas-form>')
  })

  it('oas-form-item：label 文本同步入快照（嵌套 oas-input DSD 序列化）', async () => {
    const html = await renderToString('oas-form-item', { label: '姓名', required: '' }, '<oas-input></oas-input>')
    expect(html).toContain('<oas-form-item')
    expect(html).toContain('label="姓名"')
    expect(html).toContain('required=""')
    expect(html).toContain('part="label"')
    expect(html).toContain('姓名')
    // 必填星号可见（required 属性时 hidden 移除）
    expect(html).toContain('part="required"')
    expect(html).toContain('>')
    // 嵌套 input 现恒反射 data-size/data-variant（能力收尾批起）
    expect(html).toContain(
      '</template><oas-input data-size="medium" data-variant="outlined"><template shadowrootmode="open">',
    )
    expect(html).toContain('<meta data-oas-ssr="oas-input" data-oas-ssr-v="1">')
    expect(html).toContain('</oas-input></oas-form-item>')
  })

  it('数据组件非法 JSON 容错：auto-complete / toggle-group / dynamic-tags 空态快照', async () => {
    const ac = await renderToString('oas-auto-complete', { options: 'not-json' }, '')
    expect(ac).toContain('<template shadowrootmode="open">')

    const tg = await renderToString('oas-toggle-group', { items: 'not-json' }, '')
    expect(tg).toContain('<template shadowrootmode="open">')
    expect(tg).not.toContain('part="item"')

    const dt = await renderToString('oas-dynamic-tags', { 'model-value': 'not-json' }, '')
    expect(dt).toContain('<template shadowrootmode="open">')
    expect(dt).not.toContain('part="tag"')
  })

  // ---- DSD 批次 2：反馈组件白名单化（可见态直出快照；命令式组件无初始 DOM 不纳入） ----

  it('oas-alert：box 骨架 + type/title 同步 + closeable 关闭按钮', async () => {
    const html = await renderToString(
      'oas-alert',
      { type: 'warning', title: '提示标题', closeable: '' },
      '这是提示内容',
      { locale: 'zh-CN' },
    )
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('<oas-alert type="warning" closeable="">')
    expect(html).toContain('part="box"')
    expect(html).toContain('part="close"')
    // title 吸收：宿主不残留原生 title 属性（title 渲染进快照标题区，无原生悬浮提示）
    expect(html).not.toContain('title="提示标题"')
    // update 增量同步：data-type + title 文本 + 关闭按钮 aria-label（locale）
    expect(html).toContain('data-type="warning"')
    expect(html).toContain('提示标题')
    expect(html).toContain('aria-label="关闭"')
    expect(html).toContain('</template>这是提示内容</oas-alert>')
  })

  it('oas-progress：line 进度条 width + aria-valuenow 同步；circle 圆环几何同步', async () => {
    const line = await renderToString('oas-progress', { percent: '60' }, '')
    expect(line).toContain('<template shadowrootmode="open">')
    expect(line).toContain('<oas-progress percent="60">')
    expect(line).toContain('part="bar"')
    expect(line).toContain('style="width: 60%;"')
    expect(line).toContain('aria-valuenow="60"')
    expect(line).toContain('<span class="text-value">60%</span>')

    const circle = await renderToString('oas-progress', { type: 'circle', percent: '50', size: '72' }, '')
    expect(circle).toContain('<oas-progress type="circle" percent="50" size="72">')
    expect(circle).toContain('part="circle"')
    expect(circle).toContain('viewBox="0 0 72 72"')
  })

  it('oas-spin：wrap/mask/indicator 骨架 + data-size 同步', async () => {
    const html = await renderToString('oas-spin', { size: 'large' }, '<div>加载中</div>')
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('<oas-spin size="large"')
    expect(html).toContain('part="wrap"')
    expect(html).toContain('part="indicator"')
    expect(html).toContain('data-size="large"')
    expect(html).toContain('</template><div>加载中</div></oas-spin>')
  })

  it('oas-spin：百分比尺寸 SSR 快照带 data-fluid + aspect-ratio（与客户端同一 applySize）', async () => {
    const html = await renderToString('oas-spin', { size: 'calc(100% - 8px)' }, '')
    expect(html).toContain('data-fluid=""')
    expect(html).toContain('aspect-ratio: 1 / 1')
    expect(html).toContain('data-size="custom"')
  })

  it('oas-skeleton：行/头像/标题部件按属性直出（rows/title/avatar）', async () => {
    const html = await renderToString('oas-skeleton', { rows: '4', title: 'title', avatar: 'avatar' }, '')
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('<oas-skeleton rows="4" avatar="avatar">')
    expect(html).toContain('part="block"')
    expect(html).toContain('part="avatar"')
    expect(html).toContain('part="title"')
    expect(html.match(/part="line"/g)?.length).toBe(4)
    // title 吸收：宿主不残留原生 title 属性（title 只决定骨架块存在性）
    expect(html).not.toContain('title="title"')
  })

  it('oas-result：icon 字形 + title/description 文本同步入快照', async () => {
    const html = await renderToString(
      'oas-result',
      { status: 'success', title: '操作成功', description: '你的请求已处理完成' },
      '',
    )
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('<oas-result status="success" description="你的请求已处理完成">')
    expect(html).toContain('part="icon"')
    expect(html).toContain('data-status="success"')
    expect(html).toContain('操作成功')
    expect(html).toContain('你的请求已处理完成')
    // title 吸收：宿主不残留原生 title 属性（title 渲染进快照标题区）
    expect(html).not.toContain('title="操作成功"')
  })

  it('oas-backdrop：open 直出可见遮罩（mask 部件），透明/模糊属性透传到宿主', async () => {
    const html = await renderToString('oas-backdrop', { open: '', transparent: '' }, '')
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('<oas-backdrop open="" transparent="">')
    expect(html).toContain('part="mask"')
    // 快照 style 含 transparent/blur 选择器（宿主属性命中样式）
    expect(html).toContain(':host([transparent]) .mask')
  })

  it('oas-modal：默认关闭态为宿主骨架（dialog/header/body/footer 完整，aria-hidden=true）；visible 直出可见弹窗', async () => {
    const closed = await renderToString('oas-modal', { title: '弹窗标题' }, '', { locale: 'zh-CN' })
    expect(closed).toContain('<template shadowrootmode="open">')
    expect(closed).toContain('<oas-modal>')
    expect(closed).toContain('part="dialog"')
    expect(closed).toContain('part="title"')
    expect(closed).toContain('part="cancel"')
    expect(closed).toContain('part="ok"')
    expect(closed).toContain('aria-hidden="true"')
    // title 吸收：宿主不残留原生 title 属性（title 渲染进快照标题区）
    expect(closed).not.toContain('title="弹窗标题"')
    // 按钮文案走 locale（zh-CN）
    expect(closed).toContain('确定')
    expect(closed).toContain('取消')

    const visible = await renderToString('oas-modal', { visible: '', title: '可见弹窗' }, '', {
      locale: 'zh-CN',
    })
    expect(visible).toContain('<oas-modal visible="">')
    expect(visible).toContain('aria-hidden="false"')
    expect(visible).toContain('可见弹窗')
    expect(visible).not.toContain('title="可见弹窗"')
  })

  it('oas-drawer：panel 骨架 + title/placement 同步', async () => {
    const html = await renderToString('oas-drawer', { visible: '', title: '筛选', placement: 'left' }, '', {
      locale: 'zh-CN',
    })
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('<oas-drawer visible="" placement="left">')
    expect(html).toContain('part="panel"')
    expect(html).toContain('data-placement="left"')
    expect(html).toContain('筛选')
    expect(html).toContain('aria-hidden="false"')
    // title 吸收：宿主不残留原生 title 属性（title 渲染进快照标题区）
    expect(html).not.toContain('title="筛选"')
  })

  it('oas-popconfirm：触发 slot 原样保留 + 气泡骨架（默认关闭态 aria-hidden=true）', async () => {
    const html = await renderToString('oas-popconfirm', { title: '确认删除？' }, '<button>删除</button>', {
      locale: 'zh-CN',
    })
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('<oas-popconfirm>')
    expect(html).toContain('part="popover"')
    expect(html).toContain('aria-hidden="true"')
    expect(html).toContain('part="ok"')
    expect(html).toContain('确认删除？')
    // title 吸收：宿主不残留原生 title 属性（title 渲染进快照气泡标题区）
    expect(html).not.toContain('title="确认删除？"')
    // 操作按钮文案走 locale（zh-CN）
    expect(html).toContain('确定')
    expect(html).toContain('取消')
    // 焦点管理：trigger 带 aria-haspopup/aria-expanded/aria-controls 关联（id 哈希派生，只断前缀与结尾）
    expect(html).toContain(
      '</template><button aria-haspopup="dialog" aria-expanded="false" aria-controls="oas-popconfirm-pop-',
    )
    expect(html).toContain('>删除</button></oas-popconfirm>')
  })

  it('命令式反馈组件无初始 DOM 不 SSR：message/toast/notification/snackbar/loading-bar/confirm 均不在白名单', async () => {
    for (const tag of ['oas-message', 'oas-toast', 'oas-notification', 'oas-snackbar', 'oas-loading-bar']) {
      await expect(renderToString(tag)).rejects.toThrow(/非白名单 tag/)
    }
    // confirm 无独立 tag（命令式 API 动态创建 oas-modal），oas-modal 在白名单
    const modal = await renderToString('oas-modal', {}, '')
    expect(modal).toContain('<template shadowrootmode="open">')
  })

  // ---- DSD 批次 3：数据展示组件白名单化（纯展示直出快照；动态组件初始帧；virtual-list 首屏窗口） ----

  it('oas-card：title 同步入快照 + 宿主属性保留', async () => {
    const html = await renderToString('oas-card', { title: '卡片标题', hoverable: '' }, '卡片内容')
    expect(html).toContain('<template shadowrootmode="open">')
    // title 吸收契约：宿主原生 title 被组件移除（消除悬浮 tooltip），标题文本照常渲染进标题区
    expect(html).toContain('<oas-card hoverable="">')
    expect(html).not.toContain('<oas-card title=')
    expect(html).toContain('part="card"')
    expect(html).toContain('卡片标题')
    expect(html).toContain('</template>卡片内容</oas-card>')
  })

  it('oas-avatar：src 模式直出 img 骨架，size 落到宿主 inline 样式', async () => {
    const html = await renderToString('oas-avatar', { src: '/a.png', size: '48' }, '')
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('<oas-avatar src="/a.png" size="48"')
    expect(html).toContain('<img part="image"')
    expect(html).toContain('style="width: 48px; height: 48px;')
    // 无 src 时文本占位分支
    const text = await renderToString('oas-avatar', { size: '32' }, '张')
    expect(text).toContain('part="text"')
  })

  it('oas-qrcode：纯计算 SVG path 直出（viewBox 含默认静区 margin=4，width/height 同步）', async () => {
    const html = await renderToString('oas-qrcode', { value: 'HELLO', size: '128' }, '')
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('<svg')
    // v1 矩阵 21 + 静区 2×4 = 29；白底矩形铺底（dark 可扫性）
    expect(html).toContain('viewBox="0 0 29 29"')
    expect(html).toContain('width="128"')
    expect(html).toContain('<path d="M')
    expect(html).toContain('<rect width="29" height="29"')
  })

  it('oas-watermark：文字水印 data-uri SVG 直出（textTileDataUri 确定性）', async () => {
    const html = await renderToString('oas-watermark', { text: '内部资料' }, '正文内容')
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('part="watermark"')
    expect(html).toContain('data:image/svg+xml')
    expect(html).toContain('内部资料')
    expect(html).toContain('</template>正文内容</oas-watermark>')
  })

  it('oas-collapse：group 骨架 + light DOM 面板保留（嵌套 collapse-item DSD 序列化，open 态同步）', async () => {
    const items = '<oas-collapse-item name="a" header="面板一">内容一</oas-collapse-item>'
    const html = await renderToString('oas-collapse', { active: 'a' }, items)
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('part="group"')
    // 宿主 active 属性保留（浏览器 upgrade 后据此展开面板）
    expect(html).toContain('<oas-collapse active="a">')
    // light DOM 面板保留 + 嵌套 DSD（含子组件指纹）+ open 态由组件 update 同步写入
    expect(html).toContain('<oas-collapse-item name="a" header="面板一" open=""><template shadowrootmode="open">')
    expect(html).toContain('<meta data-oas-ssr="oas-collapse-item" data-oas-ssr-v="1">')
    expect(html).toContain('内容一</oas-collapse-item></oas-collapse>')
  })

  it('oas-collapse-item：header 文本同步入快照', async () => {
    const html = await renderToString('oas-collapse-item', { header: '面板一', open: '' }, '内容一')
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('part="head"')
    expect(html).toContain('面板一')
    expect(html).toContain('</template>内容一</oas-collapse-item>')
  })

  it('oas-descriptions / oas-descriptions-item：title/label 文本同步入快照', async () => {
    const desc = await renderToString('oas-descriptions', { title: '基本信息' }, '')
    expect(desc).toContain('<template shadowrootmode="open">')
    // title 吸收契约：宿主原生 title 被组件移除（消除悬浮 tooltip），标题文本照常渲染进标题区
    expect(desc).not.toContain('<oas-descriptions title=')
    expect(desc).toContain('part="items"')
    expect(desc).toContain('基本信息')

    const item = await renderToString('oas-descriptions-item', { label: '姓名' }, '张三')
    expect(item).toContain('part="label"')
    expect(item).toContain('姓名')
    expect(item).toContain('</template>张三</oas-descriptions-item>')
  })

  it('oas-timeline：light DOM 面板克隆为时间线行快照', async () => {
    const html = await renderToString(
      'oas-timeline',
      {},
      '<oas-timeline-item time="2024-01-01"><p>事件一</p></oas-timeline-item>',
    )
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('part="timeline"')
    // 新自包含行架构：item 是独立 oas-timeline-item 元素（宿主 data-direction/data-mode 下发 + 嵌套 DSD），不再有克隆的 part="item" 行
    expect(html).toContain('<oas-timeline-item time="2024-01-01" data-direction="vertical" data-mode="left">')
    expect(html).toContain('<meta data-oas-ssr="oas-timeline-item" data-oas-ssr-v="1">')
    expect(html).toContain('2024-01-01')
    expect(html).toContain('事件一')
  })

  it('oas-list：list 骨架 + 属性 data-bordered/split 同步（无 bordered 时默认 split）', async () => {
    const html = await renderToString('oas-list', { bordered: '' }, '')
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('part="list"')
    expect(html).toContain('data-bordered="true"')
    // bordered 存在且未显式 split → split=false
    expect(html).toContain('data-split="false"')

    const split = await renderToString('oas-list', {}, '')
    expect(split).toContain('data-split="true"')
  })

  it('oas-carousel：初始帧快照（transform 按 index 同步 + 指示器行）', async () => {
    const slides = '<div>一</div><div>二</div>'
    const html = await renderToString('oas-carousel', { index: '1' }, slides)
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('part="track"')
    expect(html).toContain('style="transform: translateX(-100%);"')
    expect(html).toContain('part="dot"')
    // 指示器 aria-current 同步
    expect(html).toContain('aria-current="false"')
    expect(html).toContain('aria-current="true"')
  })

  it('oas-statistic：value 按 locale 格式化入快照 + prefix/suffix 文本', async () => {
    const html = await renderToString('oas-statistic', { value: '12345', prefix: '¥', suffix: '元' }, '', {
      locale: 'zh-CN',
    })
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('part="value"')
    expect(html).toContain('12,345')
    expect(html).toContain('¥')
    expect(html).toContain('元')
  })

  it('oas-countdown：初始值直出（value 单位为毫秒，formatDuration 确定性）', async () => {
    const html = await renderToString('oas-countdown', { value: '3600000', format: 'HH:mm:ss' }, '')
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('part="display"')
    expect(html).toContain('01:00:00')
  })

  it('oas-relative-time：相对时间与 datetime 直出、locale 走请求局部 provider、非法值安全空态', async () => {
    const target = Date.now() - 3 * 60_000
    const iso = new Date(target).toISOString()
    const html = await renderToString('oas-relative-time', { value: String(target) }, '', { locale: 'zh-CN' })
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('part="time"')
    expect(html).toContain('3分钟前')
    expect(html).toContain(`datetime="${iso}"`)

    const en = await renderToString('oas-relative-time', { value: String(target) }, '', { locale: 'en' })
    expect(en).toContain('3 minutes ago')

    const empty = await renderToString('oas-relative-time', { value: 'not-a-date' }, '', { locale: 'zh-CN' })
    expect(empty).toContain('part="time"')
    expect(empty).toContain('hidden=""')
    expect(empty).not.toContain('datetime=')
    // 空态不渲染 raw key / NaN / Invalid Date（宿主 value 原文仍应保留）
    expect(empty).not.toMatch(/NaN|Invalid Date/)
    expect(empty).not.toContain('>not-a-date<')
  })

  it('oas-chart：data JSON 通道产出 SVG 图形快照（同步确定性渲染，非 canvas）', async () => {
    const data = JSON.stringify([
      { label: '一月', value: 120 },
      { label: '二月', value: 200 },
    ])
    const html = await renderToString('oas-chart', { type: 'bar', data }, '')
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('<svg')
    expect(html).toContain('part="chart"')
    expect(html).toContain('<rect class="bar')
  })

  // Task 8A：小数刻度与科学计数在 SSR 快照中必须同步直出（Node Intl 纯计算，同客户端模板）。
  it('oas-chart：小数量程与科学计数刻度 SSR 直出（0.0025 档 / 2.5E8 档）', async () => {
    const decimal = await renderToString(
      'oas-chart',
      {
        type: 'line',
        data: JSON.stringify([
          { label: 'a', value: 0.0025 },
          { label: 'b', value: 0.01 },
        ]),
      },
      '',
      { locale: 'zh-CN' },
    )
    expect(decimal).toContain('<template shadowrootmode="open">')
    expect(decimal).toContain('>0.0025<')
    expect(decimal).toContain('>0.0075<')
    expect(decimal, '旧整步刻度 0/1/2/3/4 不再出现').not.toContain('>4<')

    const large = await renderToString(
      'oas-chart',
      {
        type: 'bar',
        data: JSON.stringify([
          { label: 'a', value: 2.5e8 },
          { label: 'b', value: 1e9 },
        ]),
      },
      '',
      { locale: 'zh-CN' },
    )
    expect(large).toContain('>2.5E8<')
    expect(large).toContain('>1E9<')

    // locale 可区分性：SSR 的 RenderLocale 仍只有 zh-CN/en，这里用 provider 子树注入
    // de-DE（真实 config-provider 通道），断言小数分隔符为逗号而非默认点号。
    const deData = JSON.stringify([{ label: 'a', value: 0.2 }])
    const de = await renderToString(
      'oas-config-provider',
      { locale: 'de-DE' },
      `<oas-chart type="bar" data='${deData}'></oas-chart>`,
    )
    expect(de).toContain('>0,05<')
    expect(de).not.toContain('>0.05<')
  })

  it('oas-code：正则高亮同步直出（token span + 行号），copyable 默认显示复制按钮', async () => {
    const html = await renderToString('oas-code', { code: 'const a = 1', language: 'js', 'show-line-number': '' }, '', {
      locale: 'zh-CN',
    })
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('part="block"')
    expect(html).toContain('<span class="line"')
    expect(html).toContain('<span class="tok-keyword">const</span>')
    expect(html).toContain('part="copy"')
    expect(html).toContain('复制')
  })

  it('oas-equation：LaTeX 子集同步渲染为 HTML（sup/sub/frac 结构）', async () => {
    const html = await renderToString('oas-equation', { code: 'x^2 + \\frac{1}{2}' }, '')
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('part="equation"')
    expect(html).toContain('class="sup"')
    expect(html).toContain('class="frac"')
  })

  it('oas-log：lines JSON 通道产出日志行快照 + 空态默认文案走 locale', async () => {
    const html = await renderToString('oas-log', { lines: '["第一行","第二行"]', 'line-number': '' }, '', {
      locale: 'zh-CN',
    })
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('part="row"')
    expect(html).toContain('第一行')
    expect(html).toContain('第二行')
    // 行号栏开启
    expect(html).toContain('data-line-number="true"')

    const empty = await renderToString('oas-log', {}, '', { locale: 'zh-CN' })
    expect(empty).toContain('暂无日志')
  })

  it('oas-log：ansi 属性与含 SGR 的行可服务端渲染（保留属性、不抛错）', async () => {
    const html = await renderToString(
      'oas-log',
      { lines: JSON.stringify(['\u001b[31mERROR\u001b[0m ok']), ansi: '', 'line-number': '' },
      '',
      { locale: 'zh-CN' },
    )
    expect(html).toContain('ansi')
    expect(html).toContain('ERROR')
    expect(html).toContain('ok')
  })

  it('oas-masonry：columns/gap 落到内联样式（column-count/column-gap）', async () => {
    const html = await renderToString('oas-masonry', { columns: '3', gap: '12' }, '<div>卡一</div>')
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('part="masonry"')
    expect(html).toContain('column-count: 3')
    expect(html).toContain('column-gap: 12px')
  })

  it('oas-comment：命名插槽有内容时对应区块可见（hidden 移除）', async () => {
    const html = await renderToString(
      'oas-comment',
      {},
      '<span slot="author">张三</span><div slot="content">评论内容</div>',
    )
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('part="comment"')
    // author/content 区块可见、avatar/time 区块隐藏
    expect(html).toContain('<div class="avatar" part="avatar" hidden')
    expect(html).not.toContain('part="author" hidden')
    expect(html).toContain('part="content"')
  })

  it('oas-marquee：内容克隆组直出（无缝循环双组结构）', async () => {
    const html = await renderToString('oas-marquee', { speed: '10' }, '<span>公告内容</span>')
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('part="track"')
    expect(html).toContain('class="group clone"')
    expect(html).toContain('公告内容')
  })

  it('oas-number-animation：duration=0 直出目标值（无动画）', async () => {
    const html = await renderToString('oas-number-animation', { value: '9527', duration: '0' }, '')
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('part="value"')
    expect(html).toContain('9527')
  })

  it('oas-gradient-text：渐变 JSON 白名单校验后写内联样式', async () => {
    const html = await renderToString('oas-gradient-text', { gradient: '["#ff0000","#0000ff"]' }, '渐变文字')
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('linear-gradient(to right, #ff0000, #0000ff)')
    expect(html).toContain('</template>渐变文字</oas-gradient-text>')
  })

  it('oas-highlight：命中片段 mark 直出（禁 JS 首帧即高亮）+ 空态零 mark', async () => {
    const html = await renderToString('oas-highlight', { text: 'The quick brown fox', highlight: 'quick fox' }, '')
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('data-oas-ssr="oas-highlight"')
    // 命中片段以 <mark part="highlight"> 直出，原文保持
    expect(html).toContain('<mark part="highlight">quick</mark>')
    expect(html).toContain('<mark part="highlight">fox</mark>')
    expect(html).toContain('brown')
    // token 配色进快照样式表
    expect(html).toContain('--oas-preset-gold')

    // 空态：无 highlight → 原样渲染零 mark
    const plain = await renderToString('oas-highlight', { text: 'no keywords here' }, '')
    expect(plain).not.toContain('<mark')
    expect(plain).toContain('no keywords here')
  })

  it('oas-aspect-ratio：ratio 归一化写入宿主 aspect-ratio', async () => {
    const html = await renderToString('oas-aspect-ratio', { ratio: '16/9' }, '<img src="/a.png">')
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('part="content"')
    expect(html).toContain('aspect-ratio: 16 / 9')
  })

  it('oas-virtual-list：items JSON 通道产出首屏窗口行 + padding 占位（scrollTop=0 窗口）', async () => {
    const items = JSON.stringify(Array.from({ length: 100 }, (_, i) => `项${i}`))
    const html = await renderToString('oas-virtual-list', { height: '100', 'item-height': '20', items }, '')
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('part="viewport"')
    // 窗口 = ceil(100/20)+buffer4 = 9 项（可见 5 + 上下各 4）
    expect(html.match(/part="item"/g)?.length).toBe(9)
    expect(html).toContain('项0')
    expect(html).toContain('项8')
    // 底部 padding 撑满剩余高度（(100-9)*20=1820px）
    expect(html).toContain('height: 1820px')
    // 首屏窗口不含越界项（无 data-index=9 及以上）
    expect(html).not.toContain('data-index="9"')
  })

  it('oas-json-viewer：自定义展开/收起模板进入 DSD 快照', async () => {
    const html = await renderToString(
      'oas-json-viewer',
      { text: '{"name":"Ada","nested":{"ok":true}}', 'default-expand-depth': '0' },
      '<template slot="toggle-collapsed"><span class="boxed-plus" part="toggle-icon">+</span></template><template slot="toggle-expanded"><span class="boxed-minus" part="toggle-icon">−</span></template>',
    )
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('class="boxed-plus"')
    expect(html).toContain('data-custom="true"')
    expect(html).toContain('slot="toggle-collapsed"')
    expect(html).toContain('slot="toggle-expanded"')
  })

  it('数据展示组件非法 JSON 容错：chart/log/virtual-list 空态快照', async () => {
    const chart = await renderToString('oas-chart', { data: '[{bad json' }, '', { locale: 'zh-CN' })
    expect(chart).toContain('<template shadowrootmode="open">')
    expect(chart).toContain('暂无数据')

    const log = await renderToString('oas-log', { lines: 'not-json' }, '', { locale: 'zh-CN' })
    expect(log).toContain('暂无日志')

    const vl = await renderToString('oas-virtual-list', { items: 'not-json' }, '')
    expect(vl).toContain('<template shadowrootmode="open">')
    expect(vl).not.toContain('part="item"')
  })

  // Task 8B：Splitter 持久化在 SSR 端不访问存储，快照与显式属性一致。
  it('oas-splitter：storage-key 在 SSR 零存储访问，快照确定', async () => {
    const { window: win } = ensureShim()
    const get = vi.spyOn(win.localStorage, 'getItem')
    const set = vi.spyOn(win.localStorage, 'setItem')
    try {
      win.localStorage.setItem('oas-splitter-ssr', JSON.stringify({ v: 1, mode: 'legacy', percent: 70 }))
      get.mockClear()
      set.mockClear()
      const html = await renderToString(
        'oas-splitter',
        { percent: '40', 'storage-key': 'oas-splitter-ssr' },
        '<div slot="left">左</div><div slot="right">右</div>',
      )
      expect(html).toContain('<template shadowrootmode="open">')
      expect(html).toContain('storage-key="oas-splitter-ssr"')
      expect(html).toContain('percent="40"')
      // 快照为属性态（不因存储 70 改写宿主/布局；happy-dom 序列化 flex 长写）
      expect(html).toContain('flex-basis: 40%')
      expect(get, 'SSR 渲染不得读取存储').not.toHaveBeenCalled()
      expect(set, 'SSR 渲染不得写入存储').not.toHaveBeenCalled()
    } finally {
      get.mockRestore()
      set.mockRestore()
      win.localStorage.clear()
    }
  })

  // ---- 嵌套递归序列化（子活 1）：light DOM 子组件 shadow 内容递归包成嵌套 DSD ----

  it('嵌套序列化：descriptions > descriptions-item（label 文本禁 JS 可见 + 子组件指纹）', async () => {
    const html = await renderToString(
      'oas-descriptions',
      { title: '基本信息' },
      '<oas-descriptions-item label="姓名">张三</oas-descriptions-item>',
    )
    expect(html).toContain('<template shadowrootmode="open">')
    // 子组件嵌套 DSD：template + 指纹 + shadow 内容（label 文本）插到 item 内容最前
    expect(html).toContain(
      '<template shadowrootmode="open"><meta data-oas-ssr="oas-descriptions-item" data-oas-ssr-v="1">',
    )
    expect(html).toContain('>姓名<')
    // slot 内容保留在嵌套 template 之后
    const itemIdx = html.indexOf('oas-descriptions-item')
    const tplIdx = html.indexOf('<template shadowrootmode="open">', itemIdx)
    expect(tplIdx).toBeGreaterThan(itemIdx)
    expect(html.indexOf('>张三<', tplIdx)).toBeGreaterThan(tplIdx)
  })

  it('嵌套序列化：form > form-item > oas-input 多层递归（每层独立 DSD + 指纹）', async () => {
    const html = await renderToString(
      'oas-form',
      {},
      '<oas-form-item label="邮箱"><oas-input value="a@b.c"></oas-input></oas-form-item>',
    )
    expect(html).toContain('<meta data-oas-ssr="oas-form-item" data-oas-ssr-v="1">')
    expect(html).toContain('<meta data-oas-ssr="oas-input" data-oas-ssr-v="1">')
    // 内层 oas-input 的嵌套 template 出现在外层 form-item 之后（深度优先内层先处理）
    expect(html.indexOf('data-oas-ssr="oas-input"')).toBeGreaterThan(html.indexOf('data-oas-ssr="oas-form-item"'))
    // 子组件 shadow 内容入快照：form-item label 文本 + input 骨架
    expect(html).toContain('>邮箱<')
    expect(html).toContain('<input part="input"')
  })

  it('嵌套序列化：tabs > tab-panel（非激活面板 hidden 同步 + 每个面板嵌套 DSD）', async () => {
    const html = await renderToString(
      'oas-tabs',
      { active: 'a' },
      '<oas-tab-panel label="A" value="a">面板A内容</oas-tab-panel><oas-tab-panel label="B" value="b">面板B内容</oas-tab-panel>',
    )
    // 两个面板都被序列化（含子组件指纹）
    const count = (html.match(/data-oas-ssr="oas-tab-panel"/g) ?? []).length
    expect(count).toBe(2)
    // 组件对 light DOM 的同步（非激活面板 hidden）保留在处理后的 el.innerHTML 中
    expect(
      html.toLowerCase().includes('<oas-tab-panel label="b" value="b" hidden=""><template shadowrootmode="open">'),
    ).toBe(true)
    expect(html).toContain('面板B内容')
    expect(html).toContain('面板A内容')
  })

  it('嵌套序列化：timeline > timeline-item（时间文本同步 + item 嵌套 DSD）', async () => {
    const html = await renderToString(
      'oas-timeline',
      {},
      '<oas-timeline-item time="2024-01-01"><p>事件一</p></oas-timeline-item>',
    )
    expect(html).toContain('<meta data-oas-ssr="oas-timeline-item" data-oas-ssr-v="1">')
    expect(html).toContain('2024-01-01')
    expect(html).toContain('事件一')
  })

  it('嵌套序列化：stepper > stepper-panel（current 联动 hidden 同步 + 步骤头直出 + 嵌套 DSD）', async () => {
    const html = await renderToString(
      'oas-stepper',
      {
        steps: '[{"title":"填写信息"},{"title":"确认订单"},{"title":"完成支付"}]',
        current: '1',
      },
      '<oas-stepper-panel value="0">第一步内容</oas-stepper-panel><oas-stepper-panel value="1">第二步内容</oas-stepper-panel>',
    )
    expect(html).toContain('<meta data-oas-ssr="oas-stepper" data-oas-ssr-v="1">')
    // 两个面板都被序列化（含子组件指纹）
    const count = (html.match(/data-oas-ssr="oas-stepper-panel"/g) ?? []).length
    expect(count).toBe(2)
    // 非激活面板（value=0 ≠ current=1）hidden 同步保留（同 tabs 契约）；激活面板不带 hidden
    // （断言与属性顺序无关——不同 DOM 实现的序列化顺序不同）
    const panel0 = html.match(/<oas-stepper-panel[^>]*value="0"[^>]*>/)![0]
    const panel1 = html.match(/<oas-stepper-panel[^>]*value="1"[^>]*>/)![0]
    expect(panel0).toContain('hidden')
    expect(panel1).not.toContain('hidden')
    // 面板内容与步骤头标题直出
    expect(html).toContain('第一步内容')
    expect(html).toContain('第二步内容')
    expect(html).toContain('填写信息')
    expect(html).toContain('确认订单')
  })

  it('嵌套序列化：layout > sider/header/content/footer（layout 多 tag 组件，各子 tag 独立 DSD）', async () => {
    const html = await renderToString(
      'oas-layout',
      {},
      '<oas-header>顶栏</oas-header><oas-sider>侧栏</oas-sider><oas-content>内容</oas-content><oas-footer>底栏</oas-footer>',
    )
    for (const tag of ['oas-header', 'oas-sider', 'oas-content', 'oas-footer']) {
      expect(html).toContain(`<meta data-oas-ssr="${tag}" data-oas-ssr-v="1">`)
    }
    expect(html).toContain('顶栏')
    expect(html).toContain('侧栏')
    expect(html).toContain('内容')
    expect(html).toContain('底栏')
  })

  it('嵌套序列化：grid > grid-item（轻量子组件 DSD）', async () => {
    const html = await renderToString(
      'oas-grid',
      { cols: '2' },
      '<oas-grid-item span="12">左</oas-grid-item><oas-grid-item span="12">右</oas-grid-item>',
    )
    const count = (html.match(/data-oas-ssr="oas-grid-item"/g) ?? []).length
    expect(count).toBe(2)
    expect(html).toContain('>左<')
    expect(html).toContain('>右<')
  })

  it('嵌套序列化：非白名单子组件不装载、按原始标记输出（不抛错）', async () => {
    const html = await renderToString('oas-button', {}, '<custom-widget>x</custom-widget>')
    expect(html).toContain('<custom-widget>x</custom-widget>')
    expect(html).not.toContain('data-oas-ssr="custom-widget"')
  })

  it('嵌套序列化：slotHTML 无子组件时行为与批次 3 一致（无额外嵌套 template）', async () => {
    const html = await renderToString('oas-button', { type: 'primary' }, '提交')
    expect(html).toContain('<template shadowrootmode="open"><meta data-oas-ssr="oas-button"')
    expect(html).toContain('</template>提交</oas-button>')
  })

  // ---- DSD 批次 5：白名单收尾（基础纯展示 + 浮层触发 + 框架级容器） ----

  it('oas-badge：徽标 value/max 同步 + light DOM slot 文本', async () => {
    const html = await renderToString('oas-badge', { value: '5' }, '消息')
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('<style>')
    expect(html).toContain('<oas-badge value="5">')
    // update 增量同步：hidden 移除 + 文本写入；size 恒输出全称档 class（默认 medium，与基类视觉等价）
    expect(html).toContain('class="badge medium" part="badge"')
    expect(html).toContain('>5</sup>')
    expect(html).toContain('</template>消息</oas-badge>')

    const capped = await renderToString('oas-badge', { value: '120', max: '99' }, '')
    expect(capped).toContain('>99+</sup>')

    const dot = await renderToString('oas-badge', { value: '5', dot: '' }, '')
    // 无 slot 内容 → 回落 standalone 独立徽标（静态行内定位）；medium 为恒写默认档 class
    expect(dot).toContain('class="badge standalone medium dot"')
  })

  it('oas-button-group：组骨架 + 嵌套 oas-button DSD + 选中态 aria-pressed 同步', async () => {
    const html = await renderToString(
      'oas-button-group',
      { value: 'a' },
      '<oas-button value="a">A</oas-button><oas-button value="b">B</oas-button>',
    )
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('<style>')
    expect(html).toContain('<oas-button-group value="a">')
    // 组容器骨架 + role（aria-label 走 i18n，未传 locale 时回退 key 本身）
    expect(html).toContain('<div part="group" role="group" aria-label=')
    // 选中同步写入 light DOM（组件对 light DOM 的同步保留在处理后的 el.innerHTML）
    expect(html).toContain('<oas-button value="a" aria-pressed="true">')
    expect(html).toContain('<oas-button value="b" aria-pressed="false">')
    // 子按钮被递归包成嵌套 DSD（含子组件指纹）
    expect(html).toContain('<meta data-oas-ssr="oas-button" data-oas-ssr-v="1">')
    expect(html).toContain('A</oas-button>')
    expect(html).toContain('B</oas-button>')
  })

  it('oas-icon：name 图标 SVG 直出 + 宿主 aria-hidden 同步', async () => {
    const html = await renderToString('oas-icon', { name: 'check', size: '16' }, '')
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('<svg part="icon"')
    expect(html).toContain('viewBox="0 0 16 16"')
    expect(html).toContain('width="16"')
    expect(html).toContain('height="16"')
    // update 在宿主同步 aria-hidden（装饰性图标对读屏隐藏）
    expect(html).toContain('<oas-icon name="check" size="16" aria-hidden="true">')
  })

  it('oas-kbd：keys 拆分渲染键帽块（slot 为空时）', async () => {
    const html = await renderToString('oas-kbd', { keys: 'Ctrl C' }, '')
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('<kbd part="kbd" role="text">')
    expect(html).toContain('part="keys"')
    // 两个键帽 + 加号分隔
    expect(html.match(/part="key"/g)?.length).toBe(2)
    // 语义键名 Ctrl → 符号 + abbr title 全称（读屏可命名）；未命中按字面值渲染
    expect(html).toContain('<abbr title="Control">⌃</abbr>')
    expect(html).toContain('>C<')
    expect(html).toContain('aria-hidden="true"')
  })

  it('oas-label：label 骨架 + required 星号可见 + light DOM 文本', async () => {
    const html = await renderToString('oas-label', { required: '' }, '姓名')
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('<style>')
    expect(html).toContain('<label part="label"')
    // required 时星号 visible（hidden 移除）
    expect(html).toContain('part="required" class="required" aria-hidden="true">')
    expect(html).not.toContain('part="required" class="required" aria-hidden="true" hidden')
    expect(html).toContain('</template>姓名</oas-label>')
  })

  it('oas-link：a 骨架 + href/type class 同步 + light DOM 文本', async () => {
    const html = await renderToString('oas-link', { href: '/detail', type: 'primary' }, '详情')
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('<style>')
    expect(html).toContain('<a part="link" href="/detail" class="primary hover" aria-disabled=')
    expect(html).toContain('</template>详情</oas-link>')
  })

  it('oas-space：布局写宿主内联样式（方向/间距/flex-wrap 确定性子串）+ light DOM 原样', async () => {
    const html = await renderToString(
      'oas-space',
      { size: 'small', direction: 'vertical' },
      '<span>一</span><span>二</span>',
    )
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('style=')
    expect(html).toContain('flex-direction: column;')
    expect(html).toContain('gap: var(--oas-space-2);')
    expect(html).toContain('</template><span>一</span><span>二</span></oas-space>')
  })

  it('oas-visually-hidden：纯 slot 透传 + 样式快照 + light DOM 原样', async () => {
    const html = await renderToString('oas-visually-hidden', {}, '读屏文本')
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('<style>')
    expect(html).toContain('clip-path: inset(50%)')
    expect(html).toContain('</template>读屏文本</oas-visually-hidden>')
  })

  it('oas-tooltip：触发 slot 原样保留 + 关闭态气泡骨架（aria-hidden=true + content 同步 + 箭头骨架）', async () => {
    const html = await renderToString('oas-tooltip', { content: '提示', placement: 'bottom' }, '<button>悬停</button>')
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('<style>')
    expect(html).toContain('<oas-tooltip content="提示" placement="bottom">')
    expect(html).toContain('class="tip" part="tip" role="tooltip" aria-hidden="true"')
    // content 文本由 update 同步写入（关闭态也写文本，定位在触发时才算）
    expect(html).toContain('>提示</span>')
    // 箭头骨架随 SSR 快照序列化，水合后 update 不会被 textContent 覆盖清除
    expect(html).toContain('data-popper-arrow')
    expect(html).toContain('</template><button>悬停</button></oas-tooltip>')
  })

  it('oas-popover：触发 slot 原样保留 + 关闭态面板骨架（title/content 同步）', async () => {
    const html = await renderToString('oas-popover', { title: '标题', content: '内容' }, '<button>点击</button>')
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('<style>')
    expect(html).toContain('<oas-popover content="内容">')
    expect(html).toContain('class="panel" part="panel" role="dialog" aria-hidden="true"')
    expect(html).toContain('>标题<')
    expect(html).toContain('>内容<')
    // title 吸收：宿主不残留原生 title 属性（title 渲染进快照面板标题区）
    expect(html).not.toContain('title="标题"')
    // 箭头骨架随 SSR 快照序列化
    expect(html).toContain('data-popper-arrow')
    expect(html).toContain('</template><button>点击</button></oas-popover>')
  })

  it('oas-config-provider：子树原样 + data-theme/属性就位（上下文注入容器）', async () => {
    const html = await renderToString(
      'oas-config-provider',
      { theme: 'dark', size: 'small' },
      '<oas-button>确定</oas-button>',
    )
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('<style>')
    expect(html).toContain('<oas-config-provider theme="dark" size="small" data-theme="dark">')
    // 嵌套子组件由嵌套递归序列化覆盖
    expect(html).toContain('<meta data-oas-ssr="oas-button" data-oas-ssr-v="1">')
    expect(html).toContain('确定</oas-button>')
  })

  it('oas-config-provider theme=system：SSR 确定性 light 且 storage/MQL 零访问', async () => {
    const { window } = ensureShim()
    const get = vi.spyOn(window.localStorage, 'getItem')
    const set = vi.spyOn(window.localStorage, 'setItem')
    const media = vi.spyOn(window, 'matchMedia')
    try {
      const attrs = { theme: 'system', 'theme-storage-key': 'ssr-theme' }
      const first = await renderToString('oas-config-provider', attrs, '<span>系统主题</span>')
      const second = await renderToString('oas-config-provider', attrs, '<span>系统主题</span>')

      expect(first).toBe(second)
      expect(first).toContain('<oas-config-provider theme="system" theme-storage-key="ssr-theme" data-theme="light">')
      expect(get).not.toHaveBeenCalled()
      expect(set).not.toHaveBeenCalled()
      expect(media).not.toHaveBeenCalled()
    } finally {
      get.mockRestore()
      set.mockRestore()
      media.mockRestore()
    }
  })

  it('oas-app：消息上下文容器子树原样 + 宿主注册无副作用', async () => {
    const html = await renderToString('oas-app', {}, '<span>app 内容</span>')
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('<style>')
    expect(html).toContain('<oas-app>')
    expect(html).toContain('</template><span>app 内容</span></oas-app>')
  })

  it('oas-app-bar：应用栏可见结构直出（role=banner + 标题写入 + 汉堡钮展开）', async () => {
    const html = await renderToString('oas-app-bar', { heading: '控制台', 'menu-open': '' }, '')
    expect(html).toContain('<template shadowrootmode="open">')
    expect(html).toContain('<style>')
    expect(html).toMatch(/<oas-app-bar [^>]*heading="控制台"/)
    expect(html).toMatch(/<oas-app-bar [^>]*menu-open=""/)
    expect(html).toContain('role="banner"')
    // 标题双通道：属性通道文本写入 .title
    expect(html).toContain('控制台')
    // 汉堡钮随 menu-open 展开可见
    expect(html).toContain('aria-label=')
  })

  it('theme-editor 排除：开发工具组件 SSR 意义低，不在白名单', async () => {
    await expect(renderToString('oas-theme-editor')).rejects.toThrow(/非白名单 tag「oas-theme-editor」/)
  })

  it('oas-notice-bar scrollable：SSR 不物化内嵌 marquee，正文只出现一次（禁 JS 快照不翻倍）', async () => {
    // 渲染器只序列化宿主 light DOM（shadow 内嵌套元素不会被递归包成 DSD）：若 SSR 段把宿主内容
    // 物化进 oas-marquee，快照里的「源份 + marquee 克隆份」会被浏览器当普通内容渲染成两行。
    const html = await renderToString('oas-notice-bar', { scrollable: '' }, '滚动通告正文')
    expect(html.match(/滚动通告正文/g)?.length, '正文在快照里只出现一次').toBe(1)
    // 单份正文由 probe 的默认 slot 投影承载（probe 不得 hidden），marquee 保持隐藏且不物化
    expect(html).toContain('<div class="probe"><slot></slot></div>')
    expect(html).toContain('part="marquee" hidden=""')
    expect(html).not.toContain('滚动通告正文<div data-oas-marquee-copy')

    // items 模式不受影响：正文走 item-text（probe 隐藏、marquee 隐藏），不物化 marquee
    const items = await renderToString('oas-notice-bar', { items: '["单条通告"]' }, '')
    expect(items).toContain('<span class="item-text">单条通告</span>')
    expect(items).toContain('class="probe" hidden=""')
    // marquee 在此模式下隐藏；其空克隆包裹节点（marquee 自身首帧产物）不得带正文
    expect(items).not.toContain(
      '<div data-oas-marquee-copy="" slot="oas-marquee-copy" aria-hidden="true" inert="">单条通告',
    )
  })

  // 维护批：快照 id 确定性（index-bar / picker 曾依赖模块级自增 uid → 同属性两次渲染 id 不同；
  // 扩为表驱动：所有含 id 输出的 SSR 白名单组件，同属性两次渲染逐字节一致）
  it('含 id 输出的白名单组件快照逐字节确定（表驱动）', async () => {
    const cases: Array<{ name: string; tag: string; attrs: Record<string, string>; slot?: string }> = [
      {
        name: 'index-bar sections',
        tag: 'oas-index-bar',
        attrs: { sections: '[{"title":"A","items":[{"label":"a1"}]},{"title":"B","items":[{"label":"b1"}]}]' },
      },
      {
        name: 'picker 单列',
        tag: 'oas-picker',
        attrs: { columns: JSON.stringify([{ items: [{ label: 'a' }, { label: 'b' }] }]) },
      },
      {
        name: 'picker 多列（含禁用项）',
        tag: 'oas-picker',
        attrs: {
          columns: JSON.stringify([
            { items: [{ label: 'a' }, { label: 'b' }] },
            { items: [{ label: 'x' }, { label: 'y', disabled: true }, { label: 'z' }] },
          ]),
        },
      },
      {
        name: 'picker 级联树',
        tag: 'oas-picker',
        attrs: {
          options: JSON.stringify([
            { label: '浙江', children: [{ label: '杭州' }, { label: '宁波' }] },
            { label: '江苏', children: [{ label: '南京' }] },
          ]),
        },
      },
      {
        name: 'floating-panel 富标题',
        tag: 'oas-floating-panel',
        attrs: { open: '', 'panel-title': '图层', movable: '', rect: '0,0,320,180' },
      },
      {
        name: 'popconfirm 触发钮 + 气泡',
        tag: 'oas-popconfirm',
        attrs: { title: '确认删除？', description: '删除后不可恢复' },
        slot: '<button>删除</button>',
      },
      {
        name: 'avatar-group 头像溢出面板',
        tag: 'oas-avatar-group',
        attrs: {},
        slot: '<oas-avatar>甲</oas-avatar><oas-avatar>乙</oas-avatar><oas-avatar>丙</oas-avatar><oas-avatar>丁</oas-avatar>',
      },
      {
        name: 'stepper 步骤头 + 面板关联',
        tag: 'oas-stepper',
        attrs: { steps: '[{"title":"填写信息"},{"title":"确认订单"}]', current: '1' },
        slot: '<oas-stepper-panel value="0">第一步内容</oas-stepper-panel><oas-stepper-panel value="1">第二步内容</oas-stepper-panel>',
      },
      {
        name: 'chart 面积渐变（gradient id）',
        tag: 'oas-chart',
        attrs: {
          type: 'area',
          options: '{"gradient":true}',
          data: JSON.stringify({
            labels: ['周一', '周二', '周三'],
            series: [
              { name: '访问量', data: [320, 302, 341] },
              { name: '下载量', data: [120, 132, 101] },
            ],
          }),
        },
      },
      {
        name: 'tooltip tip id',
        tag: 'oas-tooltip',
        attrs: { content: '提示文案', placement: 'bottom' },
        slot: '<button>悬停</button>',
      },
      {
        name: 'menu 菜单项 id',
        tag: 'oas-menu',
        attrs: { items: '[{"label":"首页"},{"label":"产品"},{"label":"关于"}]' },
      },
      {
        name: 'switch 内部关联 id',
        tag: 'oas-switch',
        attrs: { checked: '', 'checked-text': '开', 'unchecked-text': '关' },
      },
      {
        name: 'checkbox 内部关联 id',
        tag: 'oas-checkbox',
        attrs: { value: 'agree' },
      },
      {
        name: 'radio 内部关联 id',
        tag: 'oas-radio',
        attrs: { value: 'a', name: 'grp' },
      },
      {
        name: 'radio-group 子项生成',
        tag: 'oas-radio-group',
        attrs: {
          options: JSON.stringify([
            { label: '甲', value: '1' },
            { label: '乙', value: '2' },
          ]),
          value: '1',
        },
      },
      {
        name: 'command listbox id',
        tag: 'oas-command',
        attrs: { items: JSON.stringify([{ label: '复制', hotkey: 'Ctrl+C' }, { label: '粘贴' }]) },
      },
      {
        name: 'navigation-menu viewport/子面板 id',
        tag: 'oas-navigation-menu',
        attrs: {
          items: JSON.stringify([
            { label: '产品', value: 'products', children: [{ label: '组件', value: 'components', href: '/c' }] },
            { label: '定价', value: 'pricing', href: '/p' },
          ]),
          'keep-mounted': '',
        },
      },
      {
        name: 'popover 面板 id',
        tag: 'oas-popover',
        attrs: { title: '标题', content: '正文内容' },
      },
      {
        name: 'tabs tab/panel 关联 id',
        tag: 'oas-tabs',
        attrs: { active: 'a' },
        slot: '<oas-tab-panel label="A" value="a">面板A内容</oas-tab-panel><oas-tab-panel label="B" value="b">面板B内容</oas-tab-panel>',
      },
    ]
    for (const { name, tag, attrs, slot } of cases) {
      const first = await renderToString(tag, attrs, slot ?? '')
      const second = await renderToString(tag, attrs, slot ?? '')
      expect(second, `${tag}（${name}）同属性两次渲染应逐字节一致`).toBe(first)
    }

    // 反向断言：不同属性 → 不同 id（防止未来种子退化成常量时「同→同」断言假绿）
    const avA = await renderToString('oas-avatar-group', {}, '<oas-avatar>甲</oas-avatar><oas-avatar>乙</oas-avatar>')
    const avB = await renderToString('oas-avatar-group', {}, '<oas-avatar>甲</oas-avatar><oas-avatar>丙</oas-avatar>')
    const idOf = (html: string): string | undefined => html.match(/id="(oas-avatar-group-overflow-[0-9a-z]+)"/)?.[1]
    expect(idOf(avA), '不同头像内容 → 不同面板 id').not.toBe(idOf(avB))

    const tipA = await renderToString('oas-tooltip', { content: '提示 A' }, '<button>x</button>')
    const tipB = await renderToString('oas-tooltip', { content: '提示 B' }, '<button>x</button>')
    const tipIdOf = (html: string): string | undefined => html.match(/id="(oas-tooltip-tip-[0-9a-z]+)"/)?.[1]
    expect(tipIdOf(tipA), '不同 content → 不同 tip id').not.toBe(tipIdOf(tipB))
  })
})

describe('commerce 12 件 + layout 占位 2 件 SSR 白名单快照', () => {
  const NEW_TAGS = [
    'oas-price',
    'oas-submit-bar',
    'oas-product-card',
    'oas-member-card',
    'oas-safe-area',
    'oas-status-bar',
    'oas-cart',
    'oas-goods-list',
    'oas-order-list',
    'oas-order-card',
    'oas-category',
    'oas-ecard',
    'oas-logistics',
    'oas-goods-action',
  ] as const

  beforeEach(() => {
    setLocale('zh-CN')
  })

  it('14 件全部进入 WHITELIST，非白名单报错解除，指纹 meta 位于 shadow 首节点', async () => {
    for (const tag of NEW_TAGS) {
      const html = await renderToString(tag, { 'data-probe': 'a"&<>' }, '', { locale: 'zh-CN' })
      expect(html.startsWith(`<${tag} `), tag).toBe(true)
      expect(html, tag).toContain(`data-probe="a&quot;&amp;&lt;&gt;"`)
      expect(html, tag).toContain(`<template shadowrootmode="open"><meta data-oas-ssr="${tag}" data-oas-ssr-v="1">`)
      expect(html.endsWith(`</${tag}>`), tag).toBe(true)
    }
  })

  it('oas-price：单值 + 划线价 + 趋势、区间价与空态形态，含中文读屏前缀与确定性', async () => {
    const attrs = {
      value: '1234.5',
      currency: 'CNY',
      original: '1999',
      locale: 'zh-CN',
      size: 'lg',
      trend: 'up',
      'trend-value': '5.2',
    }
    const html = await renderToString('oas-price', attrs, '', { locale: 'zh-CN' })
    expect(html).toContain('data-size="lg"')
    expect(html).toContain('<span class="symbol" part="symbol">¥</span>')
    expect(html).toContain('<span class="integer" part="amount">1,234</span>')
    expect(html).toContain('<span class="decimal" part="decimal">.50</span>')
    expect(html).toContain('<s class="original" part="original">')
    expect(html).toContain('原价')
    expect(html).toContain('part="trend"')
    expect(html).toContain('data-trend="up"')
    expect(html).toContain('+5.2%')
    expect(html).not.toContain('trend-value"></span>')

    const range = await renderToString('oas-price', { min: '10', max: '20', currency: 'CNY', locale: 'zh-CN' }, '', {
      locale: 'zh-CN',
    })
    expect(range).toContain('part="separator"')
    expect(range).toContain('>~</span>')
    expect(range).toContain('>10</span>')
    expect(range).toContain('>20</span>')

    const empty = await renderToString('oas-price', {}, '', { locale: 'zh-CN' })
    expect(empty).toContain('<span class="price"></span>')
    expect(empty).toContain('<s class="original" part="original" hidden="">')
    expect(empty).toBe(await renderToString('oas-price', {}, '', { locale: 'zh-CN' }))
  })

  it('oas-submit-bar：内嵌 oas-price 包成嵌套 DSD（无 JS 合计金额可读）+ tip / loading / 插槽', async () => {
    const attrs = {
      total: '256',
      label: '合计',
      'action-text': '立即结算',
      tip: '满199元包邮',
      currency: 'CNY',
      locale: 'zh-CN',
    }
    const slot = '<span>含运费</span>'
    const html = await renderToString('oas-submit-bar', attrs, slot, { locale: 'zh-CN' })
    // 外层 submit-bar DSD + 内嵌 oas-price 嵌套 DSD 两层 template
    expect(html.split('shadowrootmode="open"')).toHaveLength(3)
    expect(html).toContain('<template shadowrootmode="open"><meta data-oas-ssr="oas-price"')
    expect(html).toContain('data-oas-ssr="oas-price"')
    expect(html).toContain('立即结算')
    expect(html).toContain('满199元包邮')
    expect(html).toContain('>256</span>')
    // 默认插槽内容保留在宿主 light DOM（template 之后），由 shadow 内 <slot> 投影
    expect(html).toContain('</template><span>含运费</span></oas-submit-bar>')
    expect(html).not.toMatch(/class="extra"[^>]*hidden/)
    expect(html).toBe(await renderToString('oas-submit-bar', attrs, slot, { locale: 'zh-CN' }))

    const loading = await renderToString('oas-submit-bar', { total: '88', 'action-text': '提交中', loading: '' }, '', {
      locale: 'zh-CN',
    })
    expect(loading).toContain('aria-busy="true"')
    expect(loading).toContain('disabled=""')
    expect(loading).toContain('class="spinner" part="spinner" aria-hidden="true"')

    const empty = await renderToString('oas-submit-bar', {}, '', { locale: 'zh-CN' })
    expect(empty).toContain('合计')
    expect(empty).toMatch(/<button class="action"[^>]*hidden=""[^>]*>/)
  })

  it('oas-product-card：标题 / 价格内嵌 DSD / 比例样式 / 标签插槽与缺图空态', async () => {
    const attrs = {
      image: 'https://example.com/kbd.png',
      title: '无线机械键盘',
      price: '299',
      'original-price': '399',
      'image-ratio': '16:9',
      currency: 'CNY',
      locale: 'zh-CN',
    }
    const slot = '<span slot="tags">自营</span><span slot="promo">满减</span>'
    const html = await renderToString('oas-product-card', attrs, slot, { locale: 'zh-CN' })
    expect(html).toContain('aria-label="无线机械键盘"')
    expect(html).toContain('title="无线机械键盘"')
    expect(html).toContain('aspect-ratio: 16 / 9')
    expect(html).toContain('data-empty="false"')
    expect(html).toContain('value="299"')
    expect(html).toContain('original="399"')
    expect(html).toContain('<template shadowrootmode="open"><meta data-oas-ssr="oas-price"')
    expect(html.split('shadowrootmode="open"')).toHaveLength(3)
    expect(html).toContain('slot="tags"')
    expect(html).toContain('自营')
    expect(html).toBe(await renderToString('oas-product-card', attrs, slot, { locale: 'zh-CN' }))

    const empty = await renderToString('oas-product-card', {}, '', { locale: 'zh-CN' })
    expect(empty).toContain('data-empty="true"')
    expect(empty).toContain('aria-label="暂无图片"')
    expect(empty).toBe(await renderToString('oas-product-card', {}, '', { locale: 'zh-CN' }))
  })

  it('oas-member-card：等级徽章 / 渐变底色反射 / 有效期 / 权益与操作插槽及空态', async () => {
    const attrs = { grade: '黄金会员', variant: 'gradient', expire: '2027-12-31' }
    const slot = '<span slot="perks">免费配送</span><button slot="actions" type="button">续费</button>'
    const html = await renderToString('oas-member-card', attrs, slot, { locale: 'zh-CN' })
    expect(html.startsWith('<oas-member-card')).toBe(true)
    expect(html).toContain('data-variant="gradient"')
    expect(html).toContain('role="group"')
    expect(html).toContain('aria-label="会员卡：黄金会员"')
    expect(html).toContain('黄金会员')
    expect(html).toContain('会员等级')
    expect(html).toContain('有效期：')
    expect(html).toContain('2027-12-31')
    expect(html).toContain('免费配送')
    expect(html).toContain('续费')
    expect(html).not.toMatch(/class="perks"[^>]*hidden/)
    expect(html).toBe(await renderToString('oas-member-card', attrs, slot, { locale: 'zh-CN' }))

    const empty = await renderToString('oas-member-card', {}, '', { locale: 'zh-CN' })
    expect(empty).toContain('data-variant="solid"')
    expect(empty).toContain('aria-label="会员卡"')
    expect(empty).toMatch(/class="grade"[^>]*hidden/)
    expect(empty).toMatch(/class="perks"[^>]*hidden/)
    expect(empty).toBe(await renderToString('oas-member-card', {}, '', { locale: 'zh-CN' }))
  })

  it('oas-safe-area / oas-status-bar：CSS 变量注入宿主 style，属性与插槽透传', async () => {
    const safe = await renderToString('oas-safe-area', { position: 'bottom', size: '24' }, '', { locale: 'zh-CN' })
    expect(safe).toContain('position="bottom"')
    expect(safe).toContain('--oas-safe-area-size: 24px')
    expect(safe).toContain('<div class="area" part="area"><slot></slot></div>')
    expect(safe).toBe(
      await renderToString('oas-safe-area', { position: 'bottom', size: '24' }, '', { locale: 'zh-CN' }),
    )
    const safeEmpty = await renderToString('oas-safe-area', {}, '', { locale: 'zh-CN' })
    // 宿主开标签不写内联覆盖变量（shadow 内 <style> 的 var(--oas-safe-area-size,…) 引用不受影响）
    expect(safeEmpty.startsWith('<oas-safe-area><template')).toBe(true)

    const status = await renderToString('oas-status-bar', { height: '44', color: 'blue' }, '<span>9:41</span>', {
      locale: 'zh-CN',
    })
    expect(status).toContain('--oas-status-bar-height: 44px')
    expect(status).toContain('--oas-status-bar-color: var(--oas-preset-blue-text)')
    expect(status).toContain('</template><span>9:41</span></oas-status-bar>')
    expect(status).toBe(
      await renderToString('oas-status-bar', { height: '44', color: 'blue' }, '<span>9:41</span>', { locale: 'zh-CN' }),
    )
  })

  it('oas-cart：选中勾选 checked 属性 / 数量 value 属性 / 行与合计 oas-price 嵌套 DSD / 空态', async () => {
    const items = JSON.stringify([
      { id: 'i1', title: '咖啡豆', spec: '深烘 200g', price: 68, quantity: 2, selected: true, maxQuantity: 5 },
      { id: 'i2', title: '滤纸', price: 20, quantity: 1 },
    ])
    const attrs = { items, currency: 'CNY', locale: 'zh-CN' }
    const html = await renderToString('oas-cart', attrs, '<button slot="actions" type="button">去结算</button>', {
      locale: 'zh-CN',
    })
    expect(html).toContain('data-id="i1"')
    expect(html).toContain('data-id="i2"')
    expect(html).toContain('咖啡豆')
    expect(html).toContain('深烘 200g')
    expect(html).toContain('max="5"')
    // 选中行 checkbox 带原生 checked 属性（无 JS 快照也呈选中态）
    expect(html).toMatch(/<input class="check"[^>]*checked=""[^>]*>/)
    expect(html).toMatch(/<input class="qty"[^>]*value="2"[^>]*>/)
    // 2 行单价 + 1 合计价 = 3 个内嵌 oas-price DSD，加外层 cart 共 4 个 shadowrootmode template
    expect(html.split('shadowrootmode="open"')).toHaveLength(5)
    expect(html).toContain('去结算')
    // 选中合计 68*2 = 136（subtotal oas-price 的 value=136）
    expect(html).toContain('value="136"')
    expect(html).toBe(
      await renderToString('oas-cart', attrs, '<button slot="actions" type="button">去结算</button>', {
        locale: 'zh-CN',
      }),
    )

    const empty = await renderToString('oas-cart', { items: '[]' }, '', { locale: 'zh-CN' })
    expect(empty).toContain('购物车还是空的')
    expect(empty).toMatch(/<ul class="list"[^>]*hidden/)
    expect(empty).toMatch(/<div class="summary"[^>]*hidden/)
    expect(empty).toBe(await renderToString('oas-cart', { items: '[]' }, '', { locale: 'zh-CN' }))
  })

  it('oas-goods-list：固定列数 items 内建卡 + 价格嵌套 DSD + list 单列 / 到底 / 空态', async () => {
    const items = JSON.stringify([
      { title: '商品甲', price: 59, originalPrice: 79, tags: ['包邮'] },
      { title: '商品乙', price: 39 },
      { title: '商品丙', price: 19 },
      { title: '商品丁', price: 29 },
    ])
    const attrs = { items, columns: '2', layout: 'waterfall', 'no-more': '' }
    const html = await renderToString('oas-goods-list', attrs, '', { locale: 'zh-CN' })
    expect(html).toContain('part="grid"')
    expect(html).toContain('aria-label="商品列表"')
    expect(html.split('part="col"')).toHaveLength(3)
    for (const t of ['商品甲', '商品乙', '商品丙', '商品丁']) expect(html).toContain(t)
    expect(html).toContain('没有更多了')
    // 4 张内建卡各含 1 个 oas-price DSD + 外层 goods-list = 5 个 template
    expect(html.split('shadowrootmode="open"')).toHaveLength(6)
    expect(html).toBe(await renderToString('oas-goods-list', attrs, '', { locale: 'zh-CN' }))

    const listMode = await renderToString('oas-goods-list', { items, layout: 'list' }, '', { locale: 'zh-CN' })
    expect(listMode).toContain('layout="list"')
    expect(listMode.split('part="col"')).toHaveLength(2)

    const empty = await renderToString('oas-goods-list', { items: '[]' }, '', { locale: 'zh-CN' })
    expect(empty).toContain('暂无商品')
    expect(empty).toBe(await renderToString('oas-goods-list', { items: '[]' }, '', { locale: 'zh-CN' }))
  })

  it('oas-order-list：tabs JSON 页签 + roving tabindex + active 选中 + light DOM 订单卡嵌套 DSD + 空态', async () => {
    const tabs = JSON.stringify([
      { key: 'all', label: '全部', count: 3 },
      { key: 'pay', label: '待付款', count: 1 },
    ])
    const attrs = { tabs, active: 'pay', 'no-more': '' }
    const slot =
      '<oas-order-card order-id="ORD-1" status="待付款" items=\'[{"title":"保温杯","quantity":1}]\' payable="89" locale="zh-CN"></oas-order-card>'
    const html = await renderToString('oas-order-list', attrs, slot, { locale: 'zh-CN' })
    expect(html).toContain('role="tablist"')
    expect(html).toContain('aria-label="订单状态"')
    expect(html).toContain('aria-selected="true"')
    expect(html).toContain('待付款')
    expect(html).toContain('ol-panel-')
    // light DOM 的 order-card 被嵌套递归序列化为 DSD，内部 oas-price 亦为嵌套 DSD
    expect(html).toContain('data-oas-ssr="oas-order-card"')
    expect(html).toContain('保温杯')
    expect(html).toBe(await renderToString('oas-order-list', attrs, slot, { locale: 'zh-CN' }))

    const empty = await renderToString('oas-order-list', { tabs: '[]' }, '', { locale: 'zh-CN' })
    expect(empty).toContain('暂无订单')
    expect(empty).toMatch(/class="tabs"[^>]*hidden/)
    expect(empty).toBe(await renderToString('oas-order-list', { tabs: '[]' }, '', { locale: 'zh-CN' }))
  })

  it('oas-order-card：状态映射徽标 / 条目 / 价格嵌套 DSD / expandable details id 确定性 / 空态', async () => {
    const attrs = {
      'order-id': 'ORD20261225001',
      status: 'paid',
      'status-map': JSON.stringify({ paid: { label: '已付款', tone: 'success' } }),
      items: JSON.stringify([{ title: '保温杯', spec: '白色', quantity: 2 }]),
      payable: '89',
      original: '99',
      discount: '10',
      expandable: '',
      locale: 'zh-CN',
    }
    const slot = '<div slot="details">物流单号 SF123</div><button slot="actions" type="button">再来一单</button>'
    const html = await renderToString('oas-order-card', attrs, slot, { locale: 'zh-CN' })
    expect(html).toContain('aria-label="ORD20261225001"')
    expect(html).toContain('data-tone="success"')
    expect(html).toContain('已付款')
    expect(html).toContain('保温杯')
    expect(html).toContain('×2')
    expect(html).toContain('value="89"')
    expect(html).toContain('value="10"')
    expect(html).toContain('已优惠')
    expect(html).toContain('实付')
    // 2 个 oas-price（优惠 + 实付）+ 外层 order-card = 3 个 template
    expect(html.split('shadowrootmode="open"')).toHaveLength(4)
    expect(html).toMatch(/aria-controls="oas-order-card-[0-9a-z]+-details"/)
    expect(html).toContain('id="oas-order-card-')
    expect(html).toContain('物流单号 SF123')
    expect(html).toBe(await renderToString('oas-order-card', attrs, slot, { locale: 'zh-CN' }))

    // details 为空时不显示 toggle、不写 details id，空 items 直出空态文案
    const noDetails = await renderToString('oas-order-card', { expandable: '' }, '', { locale: 'zh-CN' })
    expect(noDetails).toContain('暂无商品')
    expect(noDetails).not.toContain('-details')
    expect(noDetails).toBe(await renderToString('oas-order-card', { expandable: '' }, '', { locale: 'zh-CN' }))
  })

  it('oas-category：树节点 aria-expanded / aria-selected + 面板商品格 + 空态', async () => {
    const categories = JSON.stringify([
      {
        key: 'c1',
        label: '数码',
        children: [{ key: 'c1-1', label: '耳机' }],
        items: [{ key: 'g1', label: '降噪耳机', meta: '热卖' }],
      },
      { key: 'c2', label: '家居' },
    ])
    const attrs = { categories, 'active-key': 'c1' }
    const html = await renderToString('oas-category', attrs, '', { locale: 'zh-CN' })
    expect(html).toContain('role="tree"')
    expect(html).toContain('aria-label="商品分类"')
    expect(html).toContain('aria-selected="true"')
    expect(html).toContain('aria-expanded="true"')
    expect(html).toContain('耳机')
    expect(html).toContain('降噪耳机')
    expect(html).toContain('panel-title')
    expect(html).toContain('热卖')
    expect(html).toBe(await renderToString('oas-category', attrs, '', { locale: 'zh-CN' }))

    const empty = await renderToString('oas-category', {}, '', { locale: 'zh-CN' })
    expect(empty).toContain('暂无分类')
    expect(empty).toBe(await renderToString('oas-category', {}, '', { locale: 'zh-CN' }))
  })

  it('oas-ecard：radio 互斥 name 不进 SSR 快照（两次渲染逐字节一致）+ checked 选中态 / 自定义面额 / 空态', async () => {
    const cards = JSON.stringify([
      { id: 'c1', name: '百元年卡', value: 100, faceValue: '100元', price: '95元' },
      { id: 'c2', name: '年卡尊享', value: 200, faceValue: '200元' },
    ])
    const attrs = { cards, 'selected-id': 'c1', agreed: '', currency: '¥' }
    const first = await renderToString('oas-ecard', attrs, '', { locale: 'zh-CN' })
    const second = await renderToString('oas-ecard', attrs, '', { locale: 'zh-CN' })
    expect(first).toBe(second)
    expect(first).not.toMatch(/name="oas-ecard-\d+"/)
    expect(first).toContain('选择卡种')
    expect(first).toContain('百元年卡')
    expect(first).toContain('面值 100元')
    expect(first).toContain('售价 95元')
    expect(first).toContain('data-id="c1" data-selected=""')
    expect(first).toMatch(
      /<input type="radio" value="c1"[^>]*checked=""[^>]*>|<input type="radio"[^>]*checked=""[^>]*value="c1"/,
    )
    expect(first).toContain('我已阅读并同意《电子卡使用协议》')
    expect(first).toContain('确认购买')

    const custom = await renderToString('oas-ecard', { cards, 'selected-id': 'custom', amount: '88' }, '', {
      locale: 'zh-CN',
    })
    expect(custom).toMatch(/class="amount-input"[^>]*value="88"/)
    expect(custom).not.toMatch(/class="custom-amount"[^>]*hidden/)

    const empty = await renderToString('oas-ecard', { cards: '[]' }, '', { locale: 'zh-CN' })
    expect(empty).toContain('暂无可用卡种')
    expect(empty).toBe(await renderToString('oas-ecard', { cards: '[]' }, '', { locale: 'zh-CN' }))
  })

  it('oas-logistics：折叠截取 / 状态推导 aria-current / 带时区时间 datetime 确定性 / 空态', async () => {
    const steps = JSON.stringify([
      { title: '派送中', time: '2026-12-24T10:00:00+08:00', desc: '快递员配送中', state: 'current' },
      { title: '已发货', time: '2026-12-23T20:00:00+08:00', state: 'done' },
      { title: '已下单', time: '2026-12-23T12:00:00+08:00', state: 'done' },
    ])
    const attrs = { steps, collapsed: '' }
    const html = await renderToString(
      'oas-logistics',
      attrs,
      '<button slot="actions" type="button">复制单号</button>',
      {
        locale: 'zh-CN',
      },
    )
    // 折叠只直出前 2 条 li
    expect(html.split('part="item"')).toHaveLength(3)
    expect(html).toContain('aria-current="step"')
    expect(html).toContain('datetime="2026-12-24T02:00:00.000Z"')
    expect(html).toContain('datetime="2026-12-23T12:00:00.000Z"')
    expect(html).toContain('展开全部 3 条')
    expect(html).toContain('复制单号')
    expect(html).toBe(
      await renderToString('oas-logistics', attrs, '<button slot="actions" type="button">复制单号</button>', {
        locale: 'zh-CN',
      }),
    )

    const reverse = await renderToString('oas-logistics', { steps, reverse: '' }, '', { locale: 'zh-CN' })
    // 在 shadow <template> 内比对渲染序（宿主 steps 属性也含标题原文，不能拿整串 indexOf）
    const reverseShadow = reverse.slice(reverse.indexOf('<template'))
    expect(reverseShadow.indexOf('已下单')).toBeLessThan(reverseShadow.indexOf('派送中'))

    const empty = await renderToString('oas-logistics', { steps: '[]' }, '', { locale: 'zh-CN' })
    expect(empty).toContain('暂无物流信息')
    expect(empty).toBe(await renderToString('oas-logistics', { steps: '[]' }, '', { locale: 'zh-CN' }))
  })

  it('oas-goods-action：icon 项角标收敛 99+ / 开关态 / 主按钮档位 / loading / 空态', async () => {
    const items = JSON.stringify([
      { key: 'favorite', active: true, badge: 3 },
      { key: 'cart', label: '购物车', badge: 120 },
    ])
    const actions = JSON.stringify([
      { key: 'add', text: '加入购物车' },
      { key: 'buy', text: '立即购买', type: 'primary' },
      { key: 'sub', text: '加载中', loading: true },
    ])
    const attrs = { items, actions, label: '商品底部操作' }
    const html = await renderToString('oas-goods-action', attrs, '', { locale: 'zh-CN' })
    expect(html).toContain('aria-label="商品底部操作"')
    expect(html).toContain('aria-pressed="true"')
    expect(html).toContain('data-active="true"')
    expect(html).toContain('>99+</span>')
    expect(html).toContain('加入购物车')
    expect(html).toContain('data-type="primary"')
    expect(html).toContain('aria-busy="true"')
    expect(html).toContain('disabled=""')
    expect(html).toBe(await renderToString('oas-goods-action', attrs, '', { locale: 'zh-CN' }))

    const empty = await renderToString('oas-goods-action', { items: '[]', actions: '[]' }, '', { locale: 'zh-CN' })
    expect(empty).toContain('aria-label="商品操作"')
    expect(empty).not.toContain('data-key=')
    expect(empty).toBe(
      await renderToString('oas-goods-action', { items: '[]', actions: '[]' }, '', { locale: 'zh-CN' }),
    )
  })
})

describe('表单与交易收尾 12 件 SSR 白名单快照', () => {
  const NEXT_TAGS = [
    'oas-coupon',
    'oas-sku',
    'oas-filter',
    'oas-address',
    'oas-invoice',
    'oas-time-select',
    'oas-matrix',
    'oas-rank',
    'oas-chips-input',
    'oas-code-button',
    'oas-search-bar',
    'oas-rolling-text',
  ] as const

  beforeEach(() => {
    setLocale('zh-CN')
  })

  it('12 件全部进入 WHITELIST，指纹 meta 位于 shadow 首节点，宿主属性完整转义', async () => {
    for (const tag of NEXT_TAGS) {
      const attrs: Record<string, string> =
        tag === 'oas-coupon'
          ? { amount: '10', 'data-probe': 'a"&<>' }
          : tag === 'oas-sku'
            ? { layout: 'embedded', 'data-probe': 'a"&<>' }
            : { 'data-probe': 'a"&<>' }
      const html = await renderToString(tag, attrs, '', { locale: 'zh-CN' })
      expect(html.startsWith(`<${tag} `), tag).toBe(true)
      expect(html, tag).toContain('data-probe="a&quot;&amp;&lt;&gt;"')
      expect(html, tag).toContain(`<template shadowrootmode="open"><meta data-oas-ssr="${tag}" data-oas-ssr-v="1">`)
      expect(html.endsWith(`</${tag}>`), tag).toBe(true)
    }
  })

  it('oas-coupon：券面卡片与列表关闭态直出（弹层骨架 hidden）+ 空券列表 / 确定性', async () => {
    const cardAttrs = {
      amount: '50',
      threshold: '199',
      validity: '长期有效',
      status: 'available',
      currency: 'CNY',
      locale: 'zh-CN',
    }
    const card = await renderToString('oas-coupon', cardAttrs, '', { locale: 'zh-CN' })
    expect(card).toContain('part="amount"')
    expect(card).toContain('>¥50</span>')
    expect(card).toContain('满 ¥199 可用')
    expect(card).toContain('长期有效')
    expect(card).toContain('data-status="available"')
    expect(card).toContain('<div class="list-mode" part="list-mode" hidden="">')
    expect(card).toBe(await renderToString('oas-coupon', cardAttrs, '', { locale: 'zh-CN' }))

    const listAttrs = {
      list: JSON.stringify([
        { code: 'c10', amount: 10, threshold: 50, validity: '本月有效' },
        { code: 'c20', amount: 20, validity: '长期有效', status: 'used' },
      ]),
      currency: 'CNY',
      locale: 'zh-CN',
    }
    const closed = await renderToString('oas-coupon', listAttrs, '', { locale: 'zh-CN' })
    // 关闭态承诺：触发按钮可见、overlay 骨架 hidden、不搬移 portal、无自增 name
    expect(closed).toContain('aria-haspopup="dialog"')
    expect(closed).toContain('aria-expanded="false"')
    expect(closed).toMatch(/<div class="overlay"[^>]*hidden/)
    expect(closed).toContain('part="trigger-text"')
    expect(closed).toContain('选择优惠券')
    expect(closed).toBe(await renderToString('oas-coupon', listAttrs, '', { locale: 'zh-CN' }))
  })

  it('oas-sku：layout="embedded" 内嵌规格直出（规格 radio checked、数量 value、内嵌价格嵌套 DSD）与无规格空态', async () => {
    const attrs = {
      layout: 'embedded',
      specs: JSON.stringify([
        {
          key: 'color',
          label: '颜色',
          values: [
            { value: 'black', label: '曜石黑' },
            { value: 'white', label: '云朵白' },
          ],
        },
      ]),
      skus: JSON.stringify([
        { id: 's1', specs: { color: 'black' }, price: 199, stock: 10 },
        { id: 's2', specs: { color: 'white' }, price: 209, stock: 0 },
      ]),
      value: '{"color":"black"}',
      quantity: '2',
      currency: 'CNY',
      locale: 'zh-CN',
    }
    const html = await renderToString('oas-sku', attrs, '', { locale: 'zh-CN' })
    expect(html).toContain('layout="embedded"')
    expect(html).toContain('曜石黑')
    expect(html).toContain('云朵白')
    expect(html).toContain('缺货')
    expect(html).toMatch(/<input[^>]*class="option-input"[^>]*checked=""[^>]*>/)
    expect(html).toMatch(/<input[^>]*class="qty-input"[^>]*value="2"[^>]*>/)
    // 内嵌价格 oas-price 带嵌套 DSD（外层 sku + 内嵌 oas-price = 2 个 template）
    expect(html.split('shadowrootmode="open"')).toHaveLength(3)
    expect(html).toContain('<template shadowrootmode="open"><meta data-oas-ssr="oas-price"')
    // 内嵌形态 bottom-sheet 恒 hidden、面板留在 panel-host 内（不搬进 bottom-sheet）
    expect(html).toContain('<oas-bottom-sheet part="sheet" hidden="">')
    expect(html).toBe(await renderToString('oas-sku', attrs, '', { locale: 'zh-CN' }))

    const empty = await renderToString('oas-sku', { layout: 'embedded', specs: '[]' }, '', { locale: 'zh-CN' })
    expect(empty).toBe(await renderToString('oas-sku', { layout: 'embedded', specs: '[]' }, '', { locale: 'zh-CN' }))
    expect(empty).not.toContain('part="group"')
  })

  it('oas-filter：关闭态直出排序栏 / 已选徽标 / chips 回显，面板骨架 hidden 与空组回落缺省排序', async () => {
    const attrs = {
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
      conditions: '{"sort":"price","order":"desc","groups":{"color":["red"]}}',
    }
    const html = await renderToString('oas-filter', attrs, '', { locale: 'zh-CN' })
    expect(html).toContain('aria-expanded="false"')
    expect(html).toMatch(/<div class="panel"[^>]*hidden/)
    expect(html).toContain('aria-checked="true"')
    expect(html).toContain('价格，降序')
    expect(html).toContain('>1</span>')
    expect(html).toContain('颜色：红色')
    expect(html).toContain('重置')
    expect(html).toBe(await renderToString('oas-filter', attrs, '', { locale: 'zh-CN' }))

    const def = await renderToString('oas-filter', { groups: '[]' }, '', { locale: 'zh-CN' })
    expect(def).toContain('综合')
    expect(def).toContain('销量')
    expect(def).toBe(await renderToString('oas-filter', { groups: '[]' }, '', { locale: 'zh-CN' }))
  })

  it('oas-address：edit 表单初值（value/selected/textarea 文本）与 list 地址卡 radio 初值、多实例确定性', async () => {
    const regions = JSON.stringify([{ name: '示例省', children: [{ name: '示例市', children: [{ name: '示例区' }] }] }])
    const editAttrs = {
      mode: 'edit',
      value: JSON.stringify({
        name: '张三',
        phone: '13800000000',
        regionPath: ['示例省', '示例市', '示例区'],
        detail: '示例路 1 号',
        isDefault: true,
      }),
      regions,
    }
    const editHtml = await renderToString('oas-address', editAttrs, '', { locale: 'zh-CN' })
    expect(editHtml).toContain('value="张三"')
    expect(editHtml).toContain('value="13800000000"')
    expect(editHtml).toContain('>示例路 1 号</textarea>')
    expect(editHtml).toContain('<option value="示例区" selected="">示例区</option>')
    expect(editHtml).toContain('data-mode="edit"')
    // uid 改为 shadow 作用域固定标识：不同实例 shadow HTML 逐字节一致（同 shadow 内 id/for 各自隔离）
    expect(editHtml).toBe(await renderToString('oas-address', editAttrs, '', { locale: 'zh-CN' }))

    const listAttrs = {
      mode: 'list',
      items: JSON.stringify([
        {
          id: 'a1',
          name: '张三',
          phone: '13800000000',
          province: '示例省',
          city: '示例市',
          district: '示例区',
          detail: '路 1 号',
          isDefault: true,
        },
        {
          id: 'a2',
          name: '李四',
          phone: '13900000000',
          province: '示例省',
          city: '示例市',
          district: '示例区',
          detail: '路 2 号',
        },
      ]),
      'selected-id': 'a2',
      'show-delete': '',
    }
    const listHtml = await renderToString('oas-address', listAttrs, '', { locale: 'zh-CN' })
    expect(listHtml).toContain('data-mode="list"')
    expect(listHtml).toContain('张三')
    expect(listHtml).toContain('李四')
    expect(listHtml).toContain('data-selected=""')
    expect(listHtml).toMatch(
      /<input type="radio"[^>]*value="a2"[^>]*checked=""[^>]*>|<input type="radio"[^>]*checked=""[^>]*value="a2"/,
    )
    expect(listHtml).toContain('删除')
    expect(listHtml).toBe(await renderToString('oas-address', listAttrs, '', { locale: 'zh-CN' }))

    const emptyList = await renderToString('oas-address', { mode: 'list', items: '[]' }, '', { locale: 'zh-CN' })
    expect(emptyList).toContain('暂无收货地址')
    expect(emptyList).toBe(await renderToString('oas-address', { mode: 'list', items: '[]' }, '', { locale: 'zh-CN' }))
  })

  it('oas-invoice：company 类型字段初值 / 发票内容下拉初值 / 保存抬头关闭态入口 / 多实例确定性', async () => {
    const attrs = {
      type: 'company',
      title: '示例科技有限公司',
      'tax-id': '91330000TEST12345X',
      content: 'service',
      contents: JSON.stringify([
        { value: 'goods', label: '商品明细' },
        { value: 'service', label: '服务费用' },
      ]),
      'save-titles': JSON.stringify([{ id: 't1', title: '示例科技（旧抬头）', taxId: '91330000OLD12345X' }]),
    }
    const html = await renderToString('oas-invoice', attrs, '', { locale: 'zh-CN' })
    expect(html).toContain('data-type="company"')
    expect(html).toContain('value="示例科技有限公司"')
    expect(html).toContain('value="91330000TEST12345X"')
    expect(html).toContain('<option value="service" selected="">服务费用</option>')
    expect(html).toContain('<option value="goods">商品明细</option>')
    expect(html).toContain('aria-checked="true"')
    expect(html).toMatch(/class="picker"[^>]*hidden/)
    expect(html).toMatch(/class="saved"[^>]*part="saved"(?! hidden)/)
    expect(html).toBe(await renderToString('oas-invoice', attrs, '', { locale: 'zh-CN' }))
    // 不同实例同输入在 SSR 快照内逐字节一致（id 在各自 shadow 内隔离）
    expect(html).toBe(await renderToString('oas-invoice', attrs, '', { locale: 'zh-CN' }))

    const empty = await renderToString('oas-invoice', { type: 'personal', contents: '[]', 'save-titles': '[]' }, '', {
      locale: 'zh-CN',
    })
    expect(empty).toBe(
      await renderToString('oas-invoice', { type: 'personal', contents: '[]', 'save-titles': '[]' }, '', {
        locale: 'zh-CN',
      }),
    )
    expect(empty).toContain('data-type="personal"')
  })

  it('oas-time-select：固定 start-date 锚点 schedule 日期与时段直出 / express 概览 / 空时段态 / 缺省 start-date 同进程两次一致', async () => {
    const slots = JSON.stringify([
      { key: 'am', label: '09:00-12:00' },
      { key: 'pm', label: '14:00-18:00', full: true },
      { key: 'night', label: '18:00-21:00', disabled: true },
    ])
    const attrs = {
      'start-date': '2027-03-15',
      days: '3',
      mode: 'schedule',
      slots,
      value: '{"date":"2027-03-15","slot":"am"}',
    }
    const html = await renderToString('oas-time-select', attrs, '', { locale: 'zh-CN' })
    expect(html.split('part="date"')).toHaveLength(4)
    expect(html).toContain('09:00-12:00')
    expect(html).toContain('已满约')
    expect(html).toContain('休息')
    expect(html).toContain('data-state="full"')
    expect(html).toContain('aria-selected="true"')
    expect(html).toContain('aria-checked="true"')
    expect(html).toBe(await renderToString('oas-time-select', attrs, '', { locale: 'zh-CN' }))

    const express = await renderToString('oas-time-select', { ...attrs, mode: 'express' }, '', { locale: 'zh-CN' })
    expect(express).toContain('尽快送达')
    expect(express).toMatch(/class="picker"[^>]*hidden/)

    const empty = await renderToString(
      'oas-time-select',
      { 'start-date': '2027-03-15', mode: 'schedule', slots: '[]' },
      '',
      { locale: 'zh-CN' },
    )
    expect(empty).toContain('暂无可选时段')
    expect(empty).toBe(
      await renderToString('oas-time-select', { 'start-date': '2027-03-15', mode: 'schedule', slots: '[]' }, '', {
        locale: 'zh-CN',
      }),
    )

    // 未传 start-date：按服务端本地当天日期出快照（文档口径），同进程同日两次渲染逐字节一致
    const defaultStart = { mode: 'express', slots }
    expect(await renderToString('oas-time-select', defaultStart, '', { locale: 'zh-CN' })).toBe(
      await renderToString('oas-time-select', defaultStart, '', { locale: 'zh-CN' }),
    )
  })

  it('oas-matrix：行列与 radio/checkbox 勾选初值（checked 属性）与确定性 id / 空态', async () => {
    const attrs = {
      rows: JSON.stringify([
        { key: 'q1', label: '质量' },
        { key: 'q2', label: '物流' },
      ]),
      columns: JSON.stringify([
        { key: 'good', label: '好' },
        { key: 'mid', label: '中' },
      ]),
      mode: 'radio',
      value: '{"q1":"good","q2":"mid"}',
      label: '满意度矩阵',
    }
    const html = await renderToString('oas-matrix', attrs, '', { locale: 'zh-CN' })
    expect(html).toContain('满意度矩阵')
    expect(html).toContain('质量')
    expect(html).toContain('物流')
    expect(html).toContain('type="radio"')
    expect(html).toContain('value="good"')
    expect(html).toMatch(/<input[^>]*type="radio"[^>]*value="good"[^>]*checked=""[^>]*>/)
    expect(html).toMatch(/<input[^>]*value="mid"(?![^>]*\schecked=)[^>]*>/)
    expect(html).toContain('data-checked=""')
    expect(html).toBe(await renderToString('oas-matrix', attrs, '', { locale: 'zh-CN' }))

    const cb = await renderToString('oas-matrix', { ...attrs, mode: 'checkbox', value: '{"q1":["good","mid"]}' }, '', {
      locale: 'zh-CN',
    })
    expect(cb).toContain('type="checkbox"')
    expect(cb).toBe(
      await renderToString('oas-matrix', { ...attrs, mode: 'checkbox', value: '{"q1":["good","mid"]}' }, '', {
        locale: 'zh-CN',
      }),
    )

    const empty = await renderToString('oas-matrix', { rows: '[]', columns: '[]' }, '', { locale: 'zh-CN' })
    expect(empty).toContain('暂无数据')
    expect(empty).toBe(await renderToString('oas-matrix', { rows: '[]', columns: '[]' }, '', { locale: 'zh-CN' }))
  })

  it('oas-rank：已排名次列表 + 未选候选区 + 计数提示 / 空态与确定性', async () => {
    const attrs = {
      options: JSON.stringify([
        { key: 'a', label: '选项甲' },
        { key: 'b', label: '选项乙' },
        { key: 'c', label: '选项丙' },
      ]),
      value: '["b","a"]',
      'min-ranks': '2',
      label: '偏好排序',
    }
    const html = await renderToString('oas-rank', attrs, '', { locale: 'zh-CN' })
    expect(html).toContain('偏好排序')
    expect(html.split('part="ranked-item"')).toHaveLength(3)
    expect(html).toContain('data-action="add"')
    expect(html).toContain('选项丙')
    expect(html).toContain('已排序 2 项，至少 2 项')
    expect(html).toBe(await renderToString('oas-rank', attrs, '', { locale: 'zh-CN' }))

    const empty = await renderToString('oas-rank', { options: '[]' }, '', { locale: 'zh-CN' })
    expect(empty).toContain('暂无数据')
    expect(empty).toBe(await renderToString('oas-rank', { options: '[]' }, '', { locale: 'zh-CN' }))
  })

  it('oas-chips-input：value JSON 双通道 chip 列表直出与空态 / 确定性', async () => {
    const attrs = { value: '["a@example.com","b@example.com"]', placeholder: '输入邮箱地址' }
    const html = await renderToString('oas-chips-input', attrs, '', { locale: 'zh-CN' })
    expect(html).toContain('a@example.com')
    expect(html).toContain('b@example.com')
    expect(html.split('part="chip"')).toHaveLength(3)
    expect(html).toContain('placeholder="输入邮箱地址"')
    expect(html).toContain('data-size="medium"')
    expect(html).toBe(await renderToString('oas-chips-input', attrs, '', { locale: 'zh-CN' }))

    const empty = await renderToString('oas-chips-input', { value: '[]' }, '', { locale: 'zh-CN' })
    expect(empty).not.toContain('part="chip"')
    expect(empty).toBe(await renderToString('oas-chips-input', { value: '[]' }, '', { locale: 'zh-CN' }))
  })

  it('oas-code-button：初始未冷却文案 / loading / disabled 态与两次渲染一致（SSR 段不启计时器）', async () => {
    const idle = await renderToString('oas-code-button', { cooldown: '30' }, '', { locale: 'zh-CN' })
    expect(idle).toContain('获取验证码')
    // 在 </style> 之后的结构标记上断言（<style> 内本就有 [data-counting] CSS 选择器文本）
    expect(idle.slice(idle.indexOf('</style>'))).not.toContain('data-counting')
    expect(idle).toBe(await renderToString('oas-code-button', { cooldown: '30' }, '', { locale: 'zh-CN' }))

    const loading = await renderToString('oas-code-button', { loading: '' }, '', { locale: 'zh-CN' })
    expect(loading).toContain('aria-busy="true"')
    expect(loading).toContain('disabled=""')
    expect(loading).toBe(await renderToString('oas-code-button', { loading: '' }, '', { locale: 'zh-CN' }))

    const slotted = await renderToString('oas-code-button', {}, '<span>发送短信</span>', { locale: 'zh-CN' })
    expect(slotted).toContain('发送短信')
    expect(slotted).toMatch(/class="fallback"[^>]*hidden/)
  })

  it('oas-search-bar：input value 属性初值 / 清除钮显隐 / 面板默认收起与 slot 历史词 light DOM 保留', async () => {
    const attrs = { value: '机械键盘', placeholder: '搜索商品名称' }
    const slot = '<span slot="history">键盘</span><span slot="hot">鼠标</span>'
    const html = await renderToString('oas-search-bar', attrs, slot, { locale: 'zh-CN' })
    expect(html).toMatch(/<input[^>]*type="search"[^>]*value="机械键盘"/)
    expect(html).toContain('placeholder="搜索商品名称"')
    expect(html).toMatch(/class="btn clear"[^>]*part="clear"[^>]*(?! hidden)/)
    expect(html).toMatch(/<div class="panel"[^>]*hidden/)
    expect(html).toContain('slot="history"')
    expect(html).toContain('键盘')
    expect(html).toContain('鼠标')
    expect(html).toBe(await renderToString('oas-search-bar', attrs, slot, { locale: 'zh-CN' }))

    const empty = await renderToString('oas-search-bar', {}, '', { locale: 'zh-CN' })
    expect(empty).toMatch(/class="lead-icon"[^>]*(?! hidden)/)
    expect(empty).toBe(await renderToString('oas-search-bar', {}, '', { locale: 'zh-CN' }))
  })

  it('oas-rolling-text：初始静止数字帧（--n 落目标档位、sr 完整文本、无翻滚计时器）与确定性', async () => {
    const attrs = { value: '123.45', precision: '2', 'prefix-text': '¥', 'suffix-text': '元' }
    const html = await renderToString('oas-rolling-text', attrs, '', { locale: 'zh-CN' })
    // 5 个数字列 + 1 个小数点字符列
    expect(html.split('part="digit"')).toHaveLength(6)
    expect(html.split('part="char"')).toHaveLength(2)
    expect(html).toContain('--n: 1')
    expect(html).toContain('<span class="sr-only" part="sr" aria-live="off">¥123.45元</span>')
    expect(html.startsWith('<oas-rolling-text value="123.45"')).toBe(true)
    expect(html.slice(html.indexOf('</style>'))).not.toContain('flipping')
    expect(html).toBe(await renderToString('oas-rolling-text', attrs, '', { locale: 'zh-CN' }))

    const plain = await renderToString('oas-rolling-text', { value: '007' }, '', { locale: 'zh-CN' })
    expect(plain).toContain('part="sr"')
    expect(plain).toContain('>007</span>')
    expect(plain).toBe(await renderToString('oas-rolling-text', { value: '007' }, '', { locale: 'zh-CN' }))
  })
})

describe('条件 B 类收口 2 件 SSR 白名单快照', () => {
  beforeEach(() => {
    setLocale('zh-CN')
  })

  it('2 件进入 WHITELIST 且移出 NOT_SSR，指纹 meta 位于 shadow 首节点、宿主属性完整转义、可按需入口装载', async () => {
    for (const tag of ['oas-number-keyboard', 'oas-page-loading'] as const) {
      expect(WHITELIST.includes(tag)).toBe(true)
      expect(NOT_SSR.some((entry) => entry.tag === tag)).toBe(false)
      const html = await renderToString(tag, { 'data-probe': 'a"&<>' }, '', { locale: 'zh-CN' })
      expect(html.startsWith(`<${tag} `)).toBe(true)
      expect(html).toContain('data-probe="a&quot;&amp;&lt;&gt;"')
      expect(html).toContain(`<template shadowrootmode="open"><meta data-oas-ssr="${tag}" data-oas-ssr-v="1">`)
      expect(html.endsWith(`</${tag}>`)).toBe(true)
    }
  })

  it('oas-number-keyboard：random 开态 SSR 跳过洗牌直出 1-9-0 自然序，三次渲染逐字节一致', async () => {
    const attrs = { random: '', locale: 'zh-CN' }
    const first = await renderToString('oas-number-keyboard', attrs, '', { locale: 'zh-CN' })
    const second = await renderToString('oas-number-keyboard', attrs, '', { locale: 'zh-CN' })
    const third = await renderToString('oas-number-keyboard', attrs, '', { locale: 'zh-CN' })
    const bodyHtml = first.slice(first.indexOf('</style>'))
    const dataKeys = [...bodyHtml.matchAll(/<button[^>]*\bdata-key="([^"]+)"/g)].map((m) => m[1]!)
    expect(dataKeys).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'])
    expect(first).toBe(second)
    expect(second).toBe(third)
  })

  it('oas-number-keyboard：缺省非 random 同为自然序；extra-key / disabled / plate 形态直出', async () => {
    const plain = await renderToString('oas-number-keyboard', {}, '', { locale: 'zh-CN' })
    const plainKeys = [...plain.slice(plain.indexOf('</style>')).matchAll(/<button[^>]*\bdata-key="([^"]+)"/g)].map(
      (m) => m[1]!,
    )
    expect(plainKeys).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'])

    const extra = await renderToString('oas-number-keyboard', { 'extra-key': 'X', disabled: '' }, '', {
      locale: 'zh-CN',
    })
    expect(extra).toContain('data-extra-count="1"')
    expect(extra).toContain('data-extra="X"')
    expect(extra).toContain('disabled=""')
    expect(extra).toContain('data-layout="number"')

    const plate = await renderToString('oas-number-keyboard', { layout: 'plate' }, '', { locale: 'zh-CN' })
    expect(plate).toContain('data-action="province"')
    expect(plate).toContain('data-layout="plate"')
    expect(plate).toBe(await renderToString('oas-number-keyboard', { layout: 'plate' }, '', { locale: 'zh-CN' }))
  })

  it('oas-page-loading：open 态按 portal=off 语义原位直出（默认 portal 与显式 off 均原位、不挂 portal 宿主）且确定', async () => {
    const attrs = { open: '', text: '数据加载中' }
    const html = await renderToString('oas-page-loading', attrs, '', { locale: 'zh-CN' })
    const openTag = html.slice(0, html.indexOf('>'))
    expect(/\bopen=""/.test(openTag)).toBe(true)
    expect(html).toContain('<template shadowrootmode="open"><meta data-oas-ssr="oas-page-loading"')
    expect(html).toContain('<div class="mask" part="mask">')
    expect(html).toContain('part="panel" role="status" aria-live="polite" aria-busy="true"')
    expect(html).toContain('data-mode="spinner"')
    expect(html).toContain('<span class="label" part="label">数据加载中</span>')
    expect(html.includes('data-oas-page-loading-portal')).toBe(false)
    expect(html).toBe(await renderToString('oas-page-loading', attrs, '', { locale: 'zh-CN' }))

    const explicitOff = await renderToString('oas-page-loading', { ...attrs, portal: 'off' }, '', { locale: 'zh-CN' })
    expect(explicitOff).toContain('<div class="mask" part="mask">')
    expect(explicitOff).toContain('<span class="label" part="label">数据加载中</span>')
    expect(explicitOff.includes('data-oas-page-loading-portal')).toBe(false)
  })

  it('oas-page-loading：open 下 progress / skeleton 主内容直出，关闭态 aria-busy=false 且宿主无 open 属性', async () => {
    const progress = await renderToString('oas-page-loading', { open: '', mode: 'progress', value: '64' }, '', {
      locale: 'zh-CN',
    })
    expect(progress).toContain('data-mode="progress"')
    expect(progress).toContain('role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="64"')
    expect(progress).toContain('>64%</span>')

    const skeleton = await renderToString('oas-page-loading', { open: '', mode: 'skeleton', rows: '3' }, '', {
      locale: 'zh-CN',
    })
    expect(skeleton).toContain('data-mode="skeleton"')
    expect(skeleton.match(/class="row(?: short)?"/g) ?? []).toHaveLength(3)

    const closed = await renderToString('oas-page-loading', { mode: 'spinner', text: '数据加载中' }, '', {
      locale: 'zh-CN',
    })
    const closedOpenTag = closed.slice(0, closed.indexOf('>'))
    expect(/\bopen=/.test(closedOpenTag)).toBe(false)
    expect(closed).toContain('part="panel" role="status" aria-live="polite" aria-busy="false"')
  })
})
