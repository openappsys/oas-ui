import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { setLocale } from '@oas-ui/i18n'
import '@oas-ui/i18n'
import { readShadowStyleText } from '@oas-ui/core/styles'
import { OASTable, OASTableBase } from './index.js'
import type { TablePlugin, TablePluginHostApi } from './index.js'

/**
 * table 插件机制（`.plugins` 实例注入）回归。
 *
 * 覆盖 PRD/demand 契约：晚 set diff（移除 / 新增 / 顺序保持）、重名保留首个、
 * setup 抛错单插件隔离且不重试、cleanup 逆序与抛错吞掉、断开全量 cleanup + 重连重 setup、
 * 空数组零开销（api 懒构造）、仲裁（defaultPrevented / 与官方能力同名拒绝）、
 * 公开 API 面（on/off/emit/props/requestUpdate/rowKey/rowByKey/scrollToRow/getDisplaySnapshot/
 * translateText/setCapabilityOptions/onCleanup）、示范插件（视图状态持久化）真实用例、
 * SSR 结构保证（property 注入不产生 attribute，快照天然不含插件）。
 */

const COLUMNS = JSON.stringify([
  { key: 'name', title: '姓名', sortable: true },
  { key: 'age', title: '年龄' },
])
const DATA = JSON.stringify([
  { name: '张三', age: 30 },
  { name: '李四', age: 25 },
  { name: '王五', age: 35 },
])

function mount(attrs: Record<string, string> = {}): OASTable {
  const el = new OASTable()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  if (!attrs.columns) el.setAttribute('columns', COLUMNS)
  if (!attrs.data) el.setAttribute('data', DATA)
  document.body.appendChild(el)
  return el
}

function rows(el: OASTable): HTMLElement[] {
  return [...el.shadowRoot!.querySelectorAll('[part="row"]')] as HTMLElement[]
}

function headers(el: OASTable): HTMLElement[] {
  return [...el.shadowRoot!.querySelectorAll('[part="header"]')] as HTMLElement[]
}

/**
 * 示范插件：视图状态持久化（sort / filter → localStorage，挂载恢复）。
 * 与文档示例同构：只走公开 API（props 读写 + 事件订阅 + onCleanup）。
 */
function createViewStatePersistence(storageKey: string): TablePlugin {
  return {
    name: 'view-state-persistence',
    setup(api: TablePluginHostApi) {
      const read = (): Record<string, string> | null => {
        try {
          return JSON.parse(globalThis.localStorage?.getItem(storageKey) ?? 'null')
        } catch {
          return null
        }
      }
      const save = (): void => {
        const state = {
          sortKey: api.props.sortKey,
          sortOrder: api.props.sortOrder,
          multiSort: api.props.multiSort,
          filterValues: api.props.filterValues,
        }
        try {
          globalThis.localStorage?.setItem(storageKey, JSON.stringify(state))
        } catch {
          // 存储不可用（隐私模式 / 配额）：静默降级为不持久化
        }
      }
      const saved = read()
      if (saved) {
        if (saved.sortKey && !api.props.sortKey) api.props.sortKey = saved.sortKey
        if (saved.sortOrder && !api.props.sortOrder) api.props.sortOrder = saved.sortOrder
        if (saved.multiSort && !api.props.multiSort) api.props.multiSort = saved.multiSort
        if (saved.filterValues && !api.props.filterValues) api.props.filterValues = saved.filterValues
      }
      api.on('oas-sort-change', save)
      api.on('oas-filter-change', save)
      api.onCleanup(() => {
        api.off('oas-sort-change', save)
        api.off('oas-filter-change', save)
      })
    },
  }
}

describe('table .plugins 实例注入', () => {
  let warn: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
    globalThis.localStorage?.clear()
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
    warn.mockRestore()
    vi.restoreAllMocks()
  })

  it('未连接赋值：connected 首渲染前 setup（插件装饰进首帧）', () => {
    const el = new OASTable()
    el.setAttribute('data', DATA)
    el.setAttribute('columns', COLUMNS)
    let sawSnapshot: unknown = 'unset'
    el.plugins = [
      {
        name: 'first-frame',
        setup(api) {
          // 首渲染前：展示集快照尚不存在（update 未跑），但 props 写入已可用
          sawSnapshot = api.getDisplaySnapshot()
          api.props.columns = [{ key: 'name', title: '姓名', render: () => 'PLUGIN-CELL' }]
        },
      },
    ]
    document.body.appendChild(el)
    expect(sawSnapshot).toBeNull()
    expect(rows(el)[0]!.textContent).toContain('PLUGIN-CELL')
  })

  it('已连接晚 set：按 name diff（移除 → cleanup、新增 → setup、其余不重 setup）', () => {
    const calls: string[] = []
    const make = (name: string): TablePlugin => ({
      name,
      setup: () => {
        calls.push(`setup:${name}`)
        return () => calls.push(`cleanup:${name}`)
      },
    })
    const el = mount()
    el.plugins = [make('a'), make('b')]
    expect(calls).toEqual(['setup:a', 'setup:b'])
    calls.length = 0
    // b 保留（不重 setup）、a 移除（cleanup）、c 新增（setup）
    el.plugins = [make('b'), make('c')]
    expect(calls).toEqual(['cleanup:a', 'setup:c'])
    // 顺序保持：b 仍在册（记录顺序 a→b 中 a 已移除，b 在前）
    const records = (el as unknown as { pluginRecords: Array<{ name: string }> }).pluginRecords
    expect(records.map((record) => record.name)).toEqual(['b', 'c'])
  })

  it('重名：devWarn 一次并保留首个', () => {
    const setups: string[] = []
    const el = mount()
    el.plugins = [
      { name: 'dup', setup: () => void setups.push('first') },
      { name: 'dup', setup: () => void setups.push('second') },
    ]
    expect(setups).toEqual(['first'])
    expect(String(warn.mock.calls[0]?.[0])).toContain('重名')
  })

  it('setup 抛错：单插件隔离、其余继续、不重试', () => {
    const calls: string[] = []
    const el = mount()
    el.plugins = [
      {
        name: 'bad',
        setup() {
          calls.push('setup:bad')
          throw new Error('boom')
        },
      },
      { name: 'good', setup: () => void calls.push('setup:good') },
    ]
    expect(calls).toEqual(['setup:bad', 'setup:good'])
    expect(String(warn.mock.calls[0]?.[0])).toContain('setup 抛错')
    // 再次赋值（同一插件仍在列表）：失败插件不重试
    el.plugins = [
      { name: 'bad', setup: () => void calls.push('setup:bad-again') },
      { name: 'good', setup: () => void calls.push('setup:good-again') },
    ]
    expect(calls).toEqual(['setup:bad', 'setup:good'])
  })

  it('cleanup 逆序：插件逆序 + 插件内 onCleanup 后进先出 + setup 返回值最后', () => {
    const calls: string[] = []
    const el = mount()
    const make = (name: string, throwOnCleanup = false): TablePlugin => ({
      name,
      setup(api) {
        api.onCleanup(() => calls.push(`${name}:cleanup1`))
        api.onCleanup(() => calls.push(`${name}:cleanup2`))
        return () => {
          calls.push(`${name}:returned`)
          if (throwOnCleanup) throw new Error('cleanup-boom')
        }
      },
    })
    el.plugins = [make('a'), make('b', true)]
    document.body.removeChild(el)
    expect(calls).toEqual(['b:cleanup2', 'b:cleanup1', 'b:returned', 'a:cleanup2', 'a:cleanup1', 'a:returned'])
    // 抛错被吞掉并告警一次，其余插件照常清理
    expect(warn.mock.calls.some((call: unknown[]) => String(call[0]).includes('cleanup 抛错'))).toBe(true)
  })

  it('断开全量 cleanup、重连重新 setup', () => {
    const calls: string[] = []
    const plugin: TablePlugin = {
      name: 'lifecycle',
      setup: () => {
        calls.push('setup')
        return () => calls.push('cleanup')
      },
    }
    const el = mount()
    el.plugins = [plugin]
    expect(calls).toEqual(['setup'])
    document.body.removeChild(el)
    expect(calls).toEqual(['setup', 'cleanup'])
    document.body.appendChild(el)
    expect(calls).toEqual(['setup', 'cleanup', 'setup'])
  })

  it('空数组 / 未设置：运行时零开销（宿主 API 不构造）', () => {
    const apiSpy = vi.spyOn(OASTableBase.prototype as unknown as { buildPluginApi: () => unknown }, 'buildPluginApi')
    const el = mount()
    el.plugins = []
    expect(apiSpy).not.toHaveBeenCalled()
    expect((el as unknown as { pluginRecords: unknown[] }).pluginRecords.length).toBe(0)
    // 空数组赋值后组件行为与未设置完全一致
    expect(rows(el).length).toBe(3)
  })

  it('仲裁：事件 defaultPrevented 优先，emit 返回 false', () => {
    let prevented: boolean | null = null
    let unprevented: boolean | null = null
    let fullName: boolean | null = null
    const el = mount()
    el.plugins = [
      {
        name: 'veto-probe',
        setup(api) {
          // on/off 是原生 DOM 语义（组件事件用带前缀的完整名）；emit 是组件通道（短名自动补 oas-）
          const veto = (event: Event): void => event.preventDefault()
          api.on('oas-probe', veto)
          prevented = api.emit('probe', { ok: true }, { cancelable: true })
          unprevented = api.emit('probe', { ok: true })
          fullName = api.emit('oas-probe', { ok: true })
          api.onCleanup(() => api.off('oas-probe', veto))
        },
      },
    ]
    expect(prevented, '被 preventDefault 的 cancelable 事件返回 false').toBe(false)
    expect(unprevented, '非 cancelable 事件不可否决').toBe(true)
    expect(fullName, 'emit 接受已带 oas- 前缀的完整名').toBe(true)
  })

  it('仲裁：与官方能力同名的插件拒绝 setup', () => {
    const calls: string[] = []
    const el = mount()
    el.plugins = [
      { name: 'edit', setup: () => void calls.push('edit') },
      { name: 'structural-render', setup: () => void calls.push('structural') },
      { name: 'custom', setup: () => void calls.push('custom') },
    ]
    expect(calls).toEqual(['custom'])
    expect(warn.mock.calls.filter((call: unknown[]) => String(call[0]).includes('与官方能力同名')).length).toBe(2)
  })

  it('非法插件项被忽略并告警', () => {
    const el = mount()
    // 缺 setup / 缺 name 的项：过滤后不进入运行时
    el.plugins = [{ name: 'no-setup' }, { setup: () => {} }, null] as unknown as TablePlugin[]
    expect((el as unknown as { pluginRecords: unknown[] }).pluginRecords.length).toBe(0)
    expect(String(warn.mock.calls[0]?.[0])).toContain('非法项')
  })

  it('公开 API 面：on/off/emit/props/requestUpdate/rowKey/rowByKey/scrollToRow/snapshot/translateText/setCapabilityOptions', () => {
    const el = mount({ 'row-key': 'name', height: '320', 'row-height': '36' })
    let api!: TablePluginHostApi
    el.plugins = [{ name: 'api-probe', setup: (host) => void (api = host) }]

    expect(api.rowKey({ name: '张三' })).toBe('张三')
    expect(api.rowByKey('李四')?.age).toBe(25)
    expect(api.rowByKey('不存在')).toBeUndefined()
    expect(typeof api.scrollToRow('张三')).toBe('boolean')
    expect(api.getDisplaySnapshot()?.keysByIndex.length).toBe(3)
    expect(api.translateText('table.empty')).not.toBe('')

    // props：attribute 反射状态 + property 通道
    api.props.sortKey = 'age'
    api.props.sortOrder = 'asc'
    expect(el.getAttribute('sort-key')).toBe('age')
    expect(el.getAttribute('sort-order')).toBe('asc')
    expect(api.props.sortKey).toBe('age')

    // 能力选项：透传组件既有通道
    api.setCapabilityOptions('probe', { on: true })
    expect(el.getCapabilityOptions('probe')).toEqual({ on: true })

    // requestUpdate：插件自有状态变化后强制重渲染
    let label = 'A'
    api.props.columns = [{ key: 'name', title: '姓名', render: () => label }]
    expect(rows(el)[0]!.textContent).toContain('A')
    label = 'B'
    api.requestUpdate()
    expect(rows(el)[0]!.textContent).toContain('B')
  })

  it('示范插件：排序变化持久化 + 新实例挂载恢复', () => {
    const key = 'oas-table:view-state:test'
    const el = mount({ sortable: '' })
    el.plugins = [createViewStatePersistence(key)]
    // 真实交互：点击可排序表头 → 组件写 sort-key/sort-order → 插件持久化
    headers(el)[0]!.click()
    expect(el.getAttribute('sort-key')).toBe('name')
    expect(el.getAttribute('sort-order')).toBe('asc')
    const stored = JSON.parse(globalThis.localStorage!.getItem(key) ?? 'null')
    expect(stored.sortKey).toBe('name')
    expect(stored.sortOrder).toBe('asc')

    // 新实例（模拟刷新后重新挂载）：setup 阶段恢复视图状态
    const el2 = new OASTable()
    el2.setAttribute('columns', COLUMNS)
    el2.setAttribute('data', DATA)
    el2.plugins = [createViewStatePersistence(key)]
    document.body.appendChild(el2)
    expect(el2.getAttribute('sort-key')).toBe('name')
    expect(el2.getAttribute('sort-order')).toBe('asc')
    expect(rows(el2)[0]!.textContent).toContain('张三')
  })

  it('示范插件：过滤值恢复（挂载前已有持久值时不覆盖宿主初值）', () => {
    const key = 'oas-table:view-state:filter'
    globalThis.localStorage!.setItem(key, JSON.stringify({ filterValues: JSON.stringify({ name: '李四' }) }))
    const el = mount()
    el.plugins = [createViewStatePersistence(key)]
    expect(el.getAttribute('filter-values')).toBe(JSON.stringify({ name: '李四' }))
    expect(rows(el).length).toBe(1)
    expect(rows(el)[0]!.textContent).toContain('李四')
    // 宿主显式给出的初值不被插件覆盖
    const el2 = new OASTable()
    el2.setAttribute('columns', COLUMNS)
    el2.setAttribute('data', DATA)
    el2.setAttribute('sort-key', 'age')
    el2.plugins = [createViewStatePersistence(key)]
    document.body.appendChild(el2)
    expect(el2.getAttribute('sort-key'), '宿主初值优先').toBe('age')
  })

  it('SSR 结构保证：property 注入不产生 attribute，插件不进入 attribute-only 快照', () => {
    const el = mount()
    el.plugins = [{ name: 'ssr-probe', setup: (api) => void (api.props.columns = [{ key: 'name', title: 'N' }]) }]
    // 插件是 property 通道：不反射 attribute → 服务端属性-only 快照天然不含插件
    expect(el.hasAttribute('plugins')).toBe(false)
    expect(el.outerHTML).not.toContain('ssr-probe')
    // 只保留 attribute 的「快照重建」（模拟属性-only 序列化再解析）：插件效果消失、组件本体正常
    const snapshot = document.createElement('div')
    snapshot.innerHTML = '<oas-table columns="[]" data="[]"></oas-table>'
    const restored = snapshot.querySelector('oas-table') as OASTable
    document.body.appendChild(restored)
    expect(restored.hasAttribute('plugins')).toBe(false)
    expect(restored.plugins).toEqual([])
  })

  it('首渲染前写 property（未连接 / 插件 setup）不抛错，装饰进首帧', () => {
    const el = new OASTable()
    el.setAttribute('columns', COLUMNS)
    el.setAttribute('data', DATA)
    // 未连接写 property 通道（此前会撞上未绑定的核心节点引用而抛错）
    expect(() => {
      el.rowClass = () => 'early-row'
    }).not.toThrow()
    expect(() => {
      el.spanMethod = () => [1, 1]
    }).not.toThrow()
    document.body.appendChild(el)
    // rowClass 会把行 part 变成 `row <token>`，用 tbody tr 直接断言（part 选择器不再精确匹配）
    expect(el.shadowRoot!.querySelector('tbody tr')!.className).toContain('early-row')
  })

  it('升级前赋值兜底：expando 被迁回访问器并 setup（文档 caveat）', () => {
    const el = new OASTable()
    el.setAttribute('columns', COLUMNS)
    el.setAttribute('data', DATA)
    // 模拟「自定义元素定义前赋值」：实例自有属性遮蔽原型访问器
    const calls: string[] = []
    Object.defineProperty(el, 'plugins', {
      value: [{ name: 'early', setup: () => void calls.push('setup') }],
      configurable: true,
      writable: true,
      enumerable: true,
    })
    document.body.appendChild(el)
    expect(calls).toEqual(['setup'])
    // 迁移后自有属性已删除：读写恢复走访问器
    expect(Object.getOwnPropertyDescriptor(el, 'plugins')).toBeUndefined()
    expect(el.plugins.map((plugin) => plugin.name)).toEqual(['early'])
  })

  it('DSD 水合：快照属性不含插件；连接前的 property 注入在水合后仍生效（文档 caveat 的落地形态）', () => {
    const snap = new OASTable()
    snap.shadowRoot!.innerHTML = `
      <meta data-oas-ssr="oas-table" data-oas-ssr-v="1">
      <style>.probe-style { color: red; }</style>
      <div class="table-scroll" part="scroll" tabindex="0">
        <table part="table"><thead part="head"></thead><tbody part="body"></tbody></table>
      </div>`
    const wrapSnap = snap.shadowRoot!.querySelector('.table-scroll')!
    snap.setAttribute('columns', COLUMNS)
    snap.setAttribute('data', DATA)
    let setups = 0
    snap.plugins = [{ name: 'hydrate-probe', setup: () => void setups++ }]
    document.body.appendChild(snap)
    expect(setups).toBe(1)
    // 水合接管（shadow 未重建：静态 <style> 置换为共享 sheet，wrap 节点保持），插件装饰随随后的 update 落位
    expect(snap.shadowRoot!.querySelector('style')).toBeNull()
    expect(snap.shadowRoot!.adoptedStyleSheets.length).toBeGreaterThanOrEqual(1)
    expect(snap.shadowRoot!.querySelector('.table-scroll')).toBe(wrapSnap)
    expect(readShadowStyleText(snap.shadowRoot!)).toContain('.probe-style { color: red; }')
    expect(rows(snap).length).toBe(3)
  })
})
