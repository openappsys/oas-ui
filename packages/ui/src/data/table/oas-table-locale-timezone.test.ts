import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { setLocale, registerLocale } from '@oas-ui/i18n'
import '@oas-ui/i18n'
// de 语言包按文件显式引入（setLocale 传 Locale 对象自动注册），测试全局 locale 链路
import de from '@oas-ui/i18n/de'
import { OASTable } from './index.js'
// provider 运行时切换用例需「活」的 config-provider（attributeChangedCallback → notify 链），
// 未注册时 createElement 产出未升级元素、通知链天然断裂
import '../../framework/config-provider/index.js'

/** 按属性挂载表格（columns/data 缺省给一组通用单列）；parent 传入时挂进该祖先（config-provider 场景） */
function mount(attrs: Record<string, string> = {}, parent: HTMLElement | null = null): OASTable {
  const el = new OASTable()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  if (!attrs.columns) el.setAttribute('columns', JSON.stringify([{ key: 'name', title: '姓名' }]))
  if (!attrs.data) el.setAttribute('data', JSON.stringify([{ name: '张三' }]))
  // 遗留单测原位路径（浮层 portal 流由真浏览器 e2e 覆盖）
  el.setAttribute('portal', 'off')
  ;(parent ?? document.body).appendChild(el)
  return el
}

/** tbody 内按列 key 取第 row 行数据单元格 */
function cellOf(el: OASTable, key: string, row = 0): HTMLTableCellElement {
  const tds = [...el.shadowRoot!.querySelectorAll<HTMLTableCellElement>('tbody td[data-col]')]
  return tds.filter((td) => td.getAttribute('data-col') === key)[row]!
}

/** 宿主本地时区下的 YYYY-MM-DD（缺省 timezone 期望值） */
function localYMD(iso: string): string {
  const d = new Date(iso)
  const pad = (x: number): string => String(x).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** 固定鉴别时刻：UTC 16:30 —— 上海已跨日（03-06）、UTC/纽约仍 03-05 */
const TS = '2026-03-05T16:30:00.000Z'

/** 用例内钉宿主时区（Node 运行期改 process.env.TZ 立即生效，自设自还原不串扰，同既有 date 列鉴别先例）：
    保证「timezone 显式设置 vs 宿主本地」在任意机器都产生差异，用例不因开发机恰好东八区而恒绿 */
function withHostTZ<T>(tz: string, fn: () => T): T {
  const orig = process.env.TZ
  process.env.TZ = tz
  try {
    return fn()
  } finally {
    if (orig === undefined) delete process.env.TZ
    else process.env.TZ = orig
  }
}

const NUM_COLS = JSON.stringify([{ key: 'v', title: '数值', type: 'number' }])
const DATE_COL = JSON.stringify([{ key: 'd', title: '日期', type: 'date' }])

describe('OASTable 数值/日期格式化的有效 locale', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('config-provider locale=de-DE：number/currency 列按注入 locale 格式化', () => {
    const cp = document.createElement('oas-config-provider')
    cp.setAttribute('locale', 'de-DE')
    document.body.appendChild(cp)
    const el = mount(
      {
        columns: JSON.stringify([
          { key: 'v', title: '数值', type: 'number' },
          { key: 'c', title: '金额', type: 'currency' },
        ]),
        data: JSON.stringify([{ v: 1234.5, c: 9876.5 }]),
      },
      cp,
    )
    expect(cellOf(el, 'v').textContent).toBe('1.234,5')
    expect(cellOf(el, 'c').textContent).toBe('¥9.876,5')
  })

  it('自身 locale 属性优先于 config-provider', () => {
    const cp = document.createElement('oas-config-provider')
    cp.setAttribute('locale', 'de-DE')
    document.body.appendChild(cp)
    const el = mount({ locale: 'en-US', columns: NUM_COLS, data: JSON.stringify([{ v: 1234.5 }]) }, cp)
    expect(cellOf(el, 'v').textContent).toBe('1,234.5')
  })

  it('运行时切换 locale 属性即时刷新', () => {
    const el = mount({ locale: 'de-DE', columns: NUM_COLS, data: JSON.stringify([{ v: 1234.5 }]) })
    expect(cellOf(el, 'v').textContent).toBe('1.234,5')
    el.setAttribute('locale', 'en-US')
    expect(cellOf(el, 'v').textContent).toBe('1,234.5')
  })

  it('缺省（无 provider、无属性）跟随全局 setLocale', () => {
    setLocale(de)
    const el = mount({ columns: NUM_COLS, data: JSON.stringify([{ v: 1234.5 }]) })
    expect(cellOf(el, 'v').textContent).toBe('1.234,5')
  })

  it('非法 locale 标签安全回落全局 locale（不抛 RangeError）', () => {
    const el = mount({ locale: 'not_a_locale!', columns: NUM_COLS, data: JSON.stringify([{ v: 1234.5 }]) })
    // 非法自身标签被跳过 → 回落全局 zh-CN：千分位逗号 + 小数点
    expect(cellOf(el, 'v').textContent).toBe('1,234.5')
  })

  it('下划线历史写法（de_DE）归一生效，与 i18n 文案 locale 口径一致', () => {
    const el = mount({ locale: 'de_DE', columns: NUM_COLS, data: JSON.stringify([{ v: 1234.5 }]) })
    expect(cellOf(el, 'v').textContent).toBe('1.234,5')
  })

  it('结构合法但不支持的标签（und）被拒回落全局，不静默漂回宿主默认 locale', () => {
    // und 被 NumberFormat 静默回落宿主默认（无鉴别力）；
    // 配合 de-CH provider 鉴别：und 被拒 → 走 provider de-CH（1'234.5）
    const cp = document.createElement('oas-config-provider')
    cp.setAttribute('locale', 'de-CH')
    document.body.appendChild(cp)
    const el = mount({ locale: 'und', columns: NUM_COLS, data: JSON.stringify([{ v: 1234.5 }]) }, cp)
    // 瑞士千分位字符随 ICU/CLDR 版本在 ' / ’ / ʼ 间演进：对照平台同 locale 输出，并排除 de 与宿主默认
    const text = cellOf(el, 'v').textContent
    expect(text).toBe(new Intl.NumberFormat('de-CH').format(1234.5))
    expect(text).not.toBe('1.234,5')
    expect(text).not.toBe('1,234.5')
  })

  it('全局 locale 切换（译文相同）数字格式即时刷新（de → de-CH-1901）', () => {
    // de-CH-1901 为自定义注册语言包（messages 与 de 完全相同 → 环境文案签名零变化）；
    // i18n 别名表不收录该名（canonicalizeLocale 原样保留）→ getLocaleName 真实变化，
    // 数字格式 de（1.234,5）↔ de-CH 习惯（撇号千分位，字符随 CLDR 版本演进）不同——快路径若不含 locale 段则吞掉刷新。
    // （注：直接 setLocale('de-CH') 会被 i18n 别名表 'de-ch'→'de' 吞成语言级包，无法复现。）
    registerLocale({ name: 'de-CH-1901', messages: de.messages })
    setLocale('de')
    const el = mount({ columns: NUM_COLS, data: JSON.stringify([{ v: 1234.5 }]) })
    expect(cellOf(el, 'v').textContent).toBe('1.234,5')
    setLocale('de-CH-1901')
    const text = cellOf(el, 'v').textContent
    expect(text).toBe(new Intl.NumberFormat('de-CH-1901').format(1234.5))
    expect(text).not.toBe('1.234,5')
    expect(text).not.toBe('1,234.5')
  })

  it('provider locale 运行时切换（de → de-CH）数字格式即时刷新', () => {
    // provider locale 走 resolveElementLocale 原始属性值（不经 i18n 别名表），de-CH 直接生效
    const cp = document.createElement('oas-config-provider')
    cp.setAttribute('locale', 'de')
    document.body.appendChild(cp)
    const el = mount({ columns: NUM_COLS, data: JSON.stringify([{ v: 1234.5 }]) }, cp)
    expect(cellOf(el, 'v').textContent).toBe('1.234,5')
    cp.setAttribute('locale', 'de-CH')
    const text = cellOf(el, 'v').textContent
    expect(text).toBe(new Intl.NumberFormat('de-CH').format(1234.5))
    expect(text).not.toBe('1.234,5')
    expect(text).not.toBe('1,234.5')
  })
})

describe('OASTable date 列 timezone（时区显性化）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('缺省 timezone：保持宿主本地时区行为（零破坏）', () => {
    const el = mount({ columns: DATE_COL, data: JSON.stringify([{ d: TS }]) })
    expect(cellOf(el, 'd').textContent).toBe(localYMD(TS))
  })

  it('timezone=UTC：完整 ISO 串按 UTC 墙钟出 YYYY-MM-DD', () => {
    withHostTZ('Asia/Shanghai', () => {
      const el = mount({ timezone: 'UTC', columns: DATE_COL, data: JSON.stringify([{ d: TS }]) })
      expect(cellOf(el, 'd').textContent).toBe('2026-03-05')
    })
  })

  it('timezone=Asia/Shanghai：跨日输出 2026-03-06', () => {
    withHostTZ('America/New_York', () => {
      const el = mount({ timezone: 'Asia/Shanghai', columns: DATE_COL, data: JSON.stringify([{ d: TS }]) })
      expect(cellOf(el, 'd').textContent).toBe('2026-03-06')
    })
  })

  it('timezone=America/New_York：输出 2026-03-05', () => {
    withHostTZ('Asia/Shanghai', () => {
      const el = mount({ timezone: 'America/New_York', columns: DATE_COL, data: JSON.stringify([{ d: TS }]) })
      expect(cellOf(el, 'd').textContent).toBe('2026-03-05')
    })
  })

  it('时间戳数值同样按 timezone 输出', () => {
    const ms = Date.parse(TS)
    withHostTZ('America/New_York', () => {
      const el = mount({ timezone: 'Asia/Shanghai', columns: DATE_COL, data: JSON.stringify([{ d: ms }]) })
      expect(cellOf(el, 'd').textContent).toBe('2026-03-06')
    })
  })

  it('非法 timezone：不抛错回落本地时区 + devWarn 一次（实例级去重）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const el = mount({ timezone: 'Invalid/Zone', columns: DATE_COL, data: JSON.stringify([{ d: TS }]) })
      expect(cellOf(el, 'd').textContent).toBe(localYMD(TS))
      expect(String(warn.mock.calls[0]![0])).toContain('timezone')
      // 再次触发渲染（数据更新）仍只告警一次
      el.setAttribute('data', JSON.stringify([{ d: TS }]))
      expect(warn).toHaveBeenCalledTimes(1)
    } finally {
      warn.mockRestore()
    }
  })

  it('纯 YYYY-MM-DD 串在任何 timezone 下原样直通（无时刻语义，不做换算）', () => {
    withHostTZ('America/New_York', () => {
      const el = mount({
        timezone: 'Asia/Shanghai',
        columns: DATE_COL,
        data: JSON.stringify([{ d: '2026-03-05' }]),
      })
      expect(cellOf(el, 'd').textContent).toBe('2026-03-05')
    })
  })

  it('导出矩阵与 ellipsis title 与单元格文本一致（locale + timezone 同步生效）', () => {
    withHostTZ('America/New_York', () => {
      const el = mount({
        locale: 'de-DE',
        timezone: 'Asia/Shanghai',
        columns: JSON.stringify([
          { key: 'v', title: '数值', type: 'number', ellipsis: true },
          { key: 'd', title: '日期', type: 'date', ellipsis: true },
        ]),
        data: JSON.stringify([{ v: 1234.5, d: TS }]),
      })
      expect(cellOf(el, 'v').textContent).toBe('1.234,5')
      expect(cellOf(el, 'v').title).toBe('1.234,5')
      expect(cellOf(el, 'd').textContent).toBe('2026-03-06')
      expect(cellOf(el, 'd').title).toBe('2026-03-06')
      const { rows } = el.exportMatrix()
      expect(rows[0]).toEqual(['1.234,5', '2026-03-06'])
    })
  })

  it('运行时切换 timezone 即时刷新', () => {
    withHostTZ('America/New_York', () => {
      const el = mount({ timezone: 'UTC', columns: DATE_COL, data: JSON.stringify([{ d: TS }]) })
      expect(cellOf(el, 'd').textContent).toBe('2026-03-05')
      el.setAttribute('timezone', 'Asia/Shanghai')
      expect(cellOf(el, 'd').textContent).toBe('2026-03-06')
    })
  })
})
