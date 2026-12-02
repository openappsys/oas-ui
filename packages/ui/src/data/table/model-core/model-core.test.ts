// @vitest-environment node
import { describe, it, expect, vi } from 'vitest'
import {
  computeRowModel,
  computeDisplayRoots,
  buildFlat,
  visibleFlat,
  parseFilterValues,
  matchesFilters,
  resolveSorts,
  compareRows,
  columnSorterMap,
  columnTypeMap,
  sortRows,
  normalizeExternalTotal,
  normalizePageSize,
  normalizeCurrent,
  pageCountOf,
  type DataColumn,
} from './index.js'
// 测试专用 reset 直取实现模块（不进公开 barrel——避免测试专用出口污染公共 API 面）
import { resetColumnSorterWarnDedup } from './sort.js'

/**
 * 行模型数据层纯函数单测（headless）。
 *
 * 运行环境 = node（`@vitest-environment node`）：零 DOM 依赖的机制验证——
 * 本模块一旦引用 DOM 全局（document / HTMLElement 等）即在此暴露。
 * 测试不 touch DOM：直接喂数据、断言输出。
 */

type Row = Record<string, unknown>

const PEOPLE: Row[] = [
  { name: '张三', age: 30, dept: '研发' },
  { name: '李四', age: 25, dept: '销售' },
  { name: '王五', age: 35, dept: '研发' },
  { name: '赵六', age: 28, dept: '销售' },
  { name: '钱七', age: 22, dept: '市场' },
]

describe('parseFilterValues（filter-values 解析）', () => {
  it('空串 / 缺省 = 无过滤', () => {
    expect(parseFilterValues('')).toEqual({})
    expect(parseFilterValues({})).toEqual({})
  })

  it('非法 JSON / 非对象 = 无过滤（不抛错）', () => {
    expect(parseFilterValues('{oops')).toEqual({})
    expect(parseFilterValues('null')).toEqual({})
    expect(parseFilterValues('42')).toEqual({})
    expect(parseFilterValues('"str"')).toEqual({})
  })

  it("空值跳过（'' / null / undefined），number 保留形态", () => {
    expect(parseFilterValues('{"a":"","b":null,"c":3,"d":"x"}')).toEqual({ c: 3, d: 'x' })
    expect(parseFilterValues({ a: '', b: 0, c: '1' })).toEqual({ b: 0, c: '1' })
  })

  it('其余值 String() 归一化', () => {
    expect(parseFilterValues('{"a":true,"b":[1,2]}')).toEqual({ a: 'true', b: '1,2' })
  })
})

describe('matchesFilters（行匹配）', () => {
  it('缺省匹配 = 字符串严格相等', () => {
    const cols = [{ key: 'name' }, { key: 'age' }]
    expect(matchesFilters({ name: '张三' }, { name: '张三' }, cols)).toBe(true)
    expect(matchesFilters({ name: '张三' }, { name: '张' }, cols)).toBe(false)
    // cell ?? '' 口径：undefined 命中空串过滤
    expect(matchesFilters({}, { name: '' }, cols)).toBe(true)
  })

  it('filterMatch 自定义匹配器生效', () => {
    const cols = [
      {
        key: 'age',
        filterMatch: (cell: unknown, fv: string | number) => Number(cell) >= Number(fv),
      },
    ]
    expect(matchesFilters({ age: 30 }, { age: 28 }, cols)).toBe(true)
    expect(matchesFilters({ age: 25 }, { age: 28 }, cols)).toBe(false)
  })

  it('未知过滤键（无对应叶子列）跳过；多条件全命中才通过', () => {
    const cols = [{ key: 'name' }]
    expect(matchesFilters({ name: '张三' }, { ghost: 'x', name: '张三' }, cols)).toBe(true)
    expect(matchesFilters({ name: '张三' }, { name: '张三', ghost: 'x' }, cols)).toBe(true)
    expect(matchesFilters({ name: '张三' }, { name: '张三', age: '30' }, [{ key: 'age' }])).toBe(false)
  })

  it('多级表头：过滤只作用于叶子列', () => {
    const cols = [{ key: 'grp', children: [{ key: 'name' }] }]
    expect(matchesFilters({ name: '张三' }, { name: '张三' }, cols)).toBe(true)
  })
})

describe('resolveSorts（排序状态解析）', () => {
  it('单列：sort-key + 合法 order', () => {
    expect(resolveSorts({ sortKey: 'age', sortOrder: 'asc', multiSort: '' })).toEqual([{ key: 'age', order: 'asc' }])
    expect(resolveSorts({ sortKey: 'age', sortOrder: 'desc', multiSort: '' })).toEqual([{ key: 'age', order: 'desc' }])
  })

  it('单列：order 非法 / key 缺失 = 无排序', () => {
    expect(resolveSorts({ sortKey: 'age', sortOrder: 'sideways', multiSort: '' })).toEqual([])
    expect(resolveSorts({ sortKey: '', sortOrder: 'asc', multiSort: '' })).toEqual([])
  })

  it('multi-sort 在场优先（合法项过滤，数组顺序 = 优先级）', () => {
    expect(
      resolveSorts({
        sortKey: 'age',
        sortOrder: 'asc',
        multiSort: '[{"key":"a","order":"desc"},{"key":"b","order":"asc"}]',
      }),
    ).toEqual([
      { key: 'a', order: 'desc' },
      { key: 'b', order: 'asc' },
    ])
  })

  it('multi-sort 非法项剔除（order 非法 / key 非字符串 / null 项）', () => {
    expect(
      resolveSorts({
        sortKey: 'age',
        sortOrder: 'asc',
        multiSort: '[{"key":"a","order":"x"},{"key":1},{"key":"b","order":"asc"},null]',
      }),
    ).toEqual([{ key: 'b', order: 'asc' }])
  })

  it('multi-sort 合法 JSON 但非数组 → 空排序（组件口径：不回落单列）', () => {
    expect(resolveSorts({ sortKey: 'age', sortOrder: 'desc', multiSort: '{"key":"a"}' })).toEqual([])
    expect(resolveSorts({ sortKey: 'age', sortOrder: 'desc', multiSort: '[1,2]' })).toEqual([])
  })

  it('multi-sort JSON 解析抛错 → 回落单列', () => {
    expect(resolveSorts({ sortKey: 'age', sortOrder: 'desc', multiSort: '{oops' })).toEqual([
      { key: 'age', order: 'desc' },
    ])
  })
})

describe('compareRows（类型感知比较器）', () => {
  const sorts = [{ key: 'v', order: 'asc' as const }]

  it('无类型：数字按数值、混合按码点', () => {
    const tm = new Map()
    expect(compareRows({ v: 2 }, { v: 10 }, sorts, tm)).toBeLessThan(0)
    expect(compareRows({ v: 'a' }, { v: 'b' }, sorts, tm)).toBeLessThan(0)
    expect(compareRows({ v: 'B' }, { v: 'a' }, sorts, tm)).toBeLessThan(0) // 码点序：大写在前
  })

  it('number 类型列：数字字符串按数值序；非数字回落码点', () => {
    const tm = new Map([['v', 'number' as const]])
    expect(compareRows({ v: '9' }, { v: '10' }, sorts, tm)).toBeLessThan(0)
    expect(compareRows({ v: 'x' }, { v: 'y' }, sorts, tm)).toBeLessThan(0)
    expect(compareRows({ v: null }, { v: 1 }, sorts, tm)).toBeLessThan(0) // NaN 回落码点：'' < '1'
  })

  it('date 类型列：ISO 串按时间序', () => {
    const tm = new Map([['v', 'date' as const]])
    expect(compareRows({ v: '2024-01-01' }, { v: '2024-06-01' }, sorts, tm)).toBeLessThan(0)
  })

  it('desc = 反向（与 asc 严格对称：desc(x,y) === -asc(x,y) 且 asc(x,y) < 0）', () => {
    const tm = new Map()
    const asc = compareRows({ v: 2 }, { v: 10 }, [{ key: 'v', order: 'asc' }], tm)
    expect(asc).toBeLessThan(0)
    // 精确对称恒等式（比较器数学契约）：desc 与 asc 幅度严格相等、符号严格相反
    expect(compareRows({ v: 2 }, { v: 10 }, [{ key: 'v', order: 'desc' }], tm)).toBe(-asc)
  })

  it('多键：先比较首个，相等再比较次个', () => {
    const tm = new Map()
    const multi = [
      { key: 'a', order: 'asc' as const },
      { key: 'b', order: 'desc' as const },
    ]
    // b 列 desc 生效：交换两行（a 保持相等）结果严格取反（反交换性精确断言）
    expect(compareRows({ a: 1, b: 2 }, { a: 1, b: 5 }, multi, tm)).toBe(
      -compareRows({ a: 1, b: 5 }, { a: 1, b: 2 }, multi, tm),
    )
    expect(compareRows({ a: 1, b: 2 }, { a: 1, b: 5 }, multi, tm)).not.toBe(0)
    // a 列优先：a 不相等时 b 不参与（a 决定符号）
    expect(compareRows({ a: 1, b: 5 }, { a: 2, b: 1 }, multi, tm)).toBeLessThan(0)
  })
})

describe('compareRows × 列级 sorter（自定义比较器）', () => {
  /** 整行数值倒序比较器（刻意与内建数值序相反，验证「完全接管」） */
  const numReverse = (a: Row, b: Row): number => Number(b.v) - Number(a.v)
  /** 整行字符串倒序比较器（读 v 字段） */
  const strReverse = (a: Row, b: Row): number => String(b.v).localeCompare(String(a.v))
  /** 整行字符串倒序比较器（读 a 字段） */
  const strReverseA = (a: Row, b: Row): number => String(b.a).localeCompare(String(a.a))
  /** 整行字符串倒序比较器（读 b 字段） */
  const strReverseB = (a: Row, b: Row): number => String(b.b).localeCompare(String(a.b))

  it('列 sorter 在场完全接管该列：内建类型感知比较器不参与（type=number 也按 sorter）', () => {
    const sm = columnSorterMap([{ key: 'v', type: 'number', sorter: numReverse }])
    const sorts = [{ key: 'v', order: 'asc' as const }]
    // 内建数值序判 2 < 10（负值）；numReverse 判 10 - 2 = 8（正值）→ 接管后结果相反
    expect(compareRows({ v: 2 }, { v: 10 }, sorts, new Map(), sm), 'numReverse 判 10-2=8（接管后正值）').toBe(8)
    expect(compareRows({ v: 10 }, { v: 2 }, sorts, new Map(), sm)).toBeLessThan(0)
    // 同一列不带 sorter 时仍是内建数值序（对照）
    expect(compareRows({ v: 2 }, { v: 10 }, sorts, new Map([['v', 'number' as const]]))).toBeLessThan(0)
  })

  it('sorter 只接管自己的列：其它列走内建（multi-sort 主键 sorter、次键内建共存）', () => {
    const sm = columnSorterMap([{ key: 'a', sorter: strReverseA }])
    const multi = [
      { key: 'a', order: 'asc' as const },
      { key: 'b', order: 'asc' as const },
    ]
    // 主键 a 由 sorter（倒序）接管：a='y' 排在 a='x' 之前
    expect(compareRows({ a: 'y', b: 1 }, { a: 'x', b: 9 }, multi, new Map(), sm)).toBeLessThan(0)
    // 主键相等（sorter 判等）→ 次键 b 走内建数值序
    const tie = [
      { key: 'a', order: 'asc' as const },
      { key: 'b', order: 'asc' as const },
    ]
    expect(compareRows({ a: 'x', b: 2 }, { a: 'x', b: 10 }, tie, new Map([['b', 'number' as const]]), sm)).toBeLessThan(
      0,
    )
  })

  it('sorter 作为 multi-sort 次级键同样接管', () => {
    const sm = columnSorterMap([{ key: 'b', sorter: strReverseB }])
    const multi = [
      { key: 'a', order: 'asc' as const },
      { key: 'b', order: 'asc' as const },
    ]
    // 主键 a 相等，次键 b 由 sorter（倒序）决定：b='q' 排在 b='p' 之前
    expect(compareRows({ a: 1, b: 'q' }, { a: 1, b: 'p' }, multi, new Map(), sm)).toBeLessThan(0)
  })

  it('desc 方向对 sorter 结果取反（方向语义与内建一致）', () => {
    const sm = columnSorterMap([{ key: 'v', sorter: strReverse }])
    const asc = compareRows({ v: 'a' }, { v: 'b' }, [{ key: 'v', order: 'asc' as const }], new Map(), sm)
    const desc = compareRows({ v: 'a' }, { v: 'b' }, [{ key: 'v', order: 'desc' as const }], new Map(), sm)
    expect(asc).not.toBe(0)
    expect(desc).toBe(-asc)
  })

  it('sorter 抛错不炸排序：该次比较回落码点（确定性行为，不产生 NaN）', () => {
    resetColumnSorterWarnDedup() // 模块级告警去重（M-9）：重置后断言不依赖执行顺序
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const sm = columnSorterMap([
      {
        key: 'v',
        sorter: () => {
          throw new Error('boom')
        },
      },
    ])
    const sorts = [{ key: 'v', order: 'asc' as const }]
    expect(compareRows({ v: 'a' }, { v: 'b' }, sorts, new Map(), sm)).toBeLessThan(0)
    expect(compareRows({ v: 'b' }, { v: 'a' }, sorts, new Map(), sm), '回落码点序 b>a 恒为 1').toBe(1)
    // 同列只告警一次（去重）
    expect(warnSpy.mock.calls.filter((c) => String(c[0]).includes('sorter')).length).toBe(1)
    warnSpy.mockRestore()
  })

  it('columnSorterMap：非函数 sorter / 缺列不进映射（脏数据防御）', () => {
    const sm = columnSorterMap([
      { key: 'v' },
      { key: 'w', sorter: undefined as unknown as (a: Row, b: Row) => number },
      { key: 'x', sorter: strReverse },
    ])
    expect(sm.size).toBe(1)
    expect(sm.has('x')).toBe(true)
    expect(sm.has('v')).toBe(false)
    expect(sm.has('w')).toBe(false)
  })

  it('columnTypeMap / columnSorterMap 互补：同一列二选一消费（type 被 sorter 屏蔽）', () => {
    const cols: DataColumn[] = [{ key: 'v', type: 'number', sorter: strReverse }]
    expect(columnTypeMap(cols).get('v')).toBe('number')
    expect(columnSorterMap(cols).has('v')).toBe(true)
  })

  it('computeRowModel 端到端：columns 带 sorter → 展平层按 sorter 排序（roots 无分页时不排序为既有口径）', () => {
    const rows: Row[] = [
      { v: 'banana', n: 2 },
      { v: 'apple', n: 1 },
      { v: 'cherry', n: 3 },
    ]
    const m = computeRowModel({
      data: rows,
      columns: [{ key: 'v', sorter: (a, b) => String(b.v).localeCompare(String(a.v)) }],
      sorters: [{ key: 'v', order: 'asc' }],
    })
    expect(m.flat.map((f) => f.row.v)).toEqual(['cherry', 'banana', 'apple'])
    expect(m.visible.map((f) => f.row.v)).toEqual(['cherry', 'banana', 'apple'])
  })

  it('分页场景 computeDisplayRoots 同样消费 sorter（外部/内部切片两形态）', () => {
    const sorter = (a: Row, b: Row): number => String(b.v).localeCompare(String(a.v))
    const inside = computeDisplayRoots({
      data: [
        { v: 'b', key: 'r1' },
        { v: 'a', key: 'r2' },
        { v: 'c', key: 'r3' },
      ],
      columns: [{ key: 'v', sorter }],
      sorts: [{ key: 'v', order: 'asc' }],
      pagination: { current: 1, pageSize: 2 },
    })
    // sorter 倒序（字典逆序）：c, b, a → 第 1 页 [c, b]
    expect(inside.pageRows.map((r) => r.v)).toEqual(['c', 'b'])
    const external = computeDisplayRoots({
      data: [
        { v: 'b', key: 'r1' },
        { v: 'a', key: 'r2' },
      ],
      columns: [{ key: 'v', sorter }],
      sorts: [{ key: 'v', order: 'asc' }],
      pagination: { current: 1, pageSize: 10, total: 2 },
    })
    expect(external.pageRows.map((r) => r.v)).toEqual(['b', 'a'])
  })

  it('树形子行同层独立排序消费 sorter（兄弟层 sorter、不破坏父子结构）', () => {
    const data: Row[] = [
      {
        key: 'p1',
        v: 'z',
        children: [
          { key: 'c1', v: 'b' },
          { key: 'c2', v: 'a' },
        ],
      },
      { key: 'p2', v: 'y' },
    ]
    const sorter = (a: Row, b: Row): number => String(b.v).localeCompare(String(a.v))
    const flat = buildFlat(data, [{ key: 'v', sorter }], {
      rowKey: 'key',
      sorts: [{ key: 'v', order: 'asc' }],
    })
    // 子行层（v: b, a）按 sorter 倒序 → b 在前
    expect(flat.map((f) => f.row.v)).toEqual(['z', 'b', 'a', 'y'])
  })

  it('I3 回归：sorter 抛错 → 整列降级内建比较器（传递性保持，产出确定性全序）', () => {
    // sorter 与码点序刻意相反（倒序比较器），异形行 'boom' 触发宿主比较器抛错：
    // 修复前逐次比较回落 → boom 参与的对回落码点、其余行走 sorter 反序 → 混合乱序
    // r4,r5,r1,r2,r3（既非码点序也非 sorter 序，传递性破坏——node 实证）
    // 修复后首次抛错即整列降级 → 全码点序（确定性）
    const data: Row[] = [
      { v: 'b', key: 'r1' },
      { v: 'a', key: 'r2' },
      { v: 'boom', key: 'r3' },
      { v: 'd', key: 'r4' },
      { v: 'c', key: 'r5' },
    ]
    const sorter = (a: Row, b: Row): number => {
      if (a.v === 'boom' || b.v === 'boom') throw new Error('host comparator exploded')
      return String(b.v).localeCompare(String(a.v)) // 与码点序相反的倒序
    }
    const m = computeRowModel({
      data,
      columns: [{ key: 'v', sorter }],
      sorters: [{ key: 'v', order: 'asc' }],
    })
    // 整列降级内建码点序：a(r2), b(r1), boom(r3), c(r5), d(r4)
    expect(m.flat.map((f) => f.row.key)).toEqual(['r2', 'r1', 'r3', 'r5', 'r4'])
  })

  it('I3：降级只影响本轮排序——新一轮排序（新 comparator）sorter 恢复参与', () => {
    const good: Row[] = [{ v: 'b' }, { v: 'a' }]
    const sorter = (a: Row, b: Row): number => String(a.v).localeCompare(String(b.v))
    const m1 = computeRowModel({ data: good, columns: [{ key: 'v', sorter }], sorters: [{ key: 'v', order: 'asc' }] })
    expect(m1.flat.map((f) => f.row.v)).toEqual(['a', 'b'])
    // 同一 sorter、新数据（无抛错）→ sorter 继续生效（poison 不跨轮残留）
    const m2 = computeRowModel({
      data: [{ v: 'd' }, { v: 'c' }],
      columns: [{ key: 'v', sorter }],
      sorters: [{ key: 'v', order: 'asc' }],
    })
    expect(m2.flat.map((f) => f.row.v)).toEqual(['c', 'd'])
  })

  it('I-2 回归：非 sorter 异常（内建比较遇脏数据）不被容错吞掉——原样外抛（与快速路径同口径）', () => {
    const dirty = {
      toString(): string {
        throw new Error('dirty cell')
      },
    }
    const data: Row[] = [
      { v: 'b', s: dirty },
      { v: 'a', s: 'x' },
    ]
    const sorts = [{ key: 's', order: 'asc' as const }]
    // 有 sorter 列在场（走容错路径）：内建比较列的异常必须外抛，不得静默返回半排序数组
    const sm = columnSorterMap([{ key: 'v', sorter: (a: Row, b: Row) => String(a.v).localeCompare(String(b.v)) }])
    expect(() => sortRows([...data], sorts, columnTypeMap([]), sm)).toThrow('dirty cell')
    // 无 sorter 列（快速路径）：同样外抛——行为不随无关列配置改变
    expect(() => sortRows([...data], sorts, columnTypeMap([]))).toThrow('dirty cell')
  })

  it('serverModel=true 时 sorter 随本地排序整体跳过（全有或全无）', () => {
    const m = computeRowModel({
      data: [{ v: 'b' }, { v: 'a' }],
      columns: [{ key: 'v', sorter: (a, b) => String(b.v).localeCompare(String(a.v)) }],
      sorters: [{ key: 'v', order: 'asc' }],
      serverModel: true,
    })
    // 服务端已排序：data 原样透传（sorter 不参与）
    expect(m.roots.map((r) => r.v)).toEqual(['b', 'a'])
  })
})

describe('computeDisplayRoots（过滤 + 排序 + 分页切片）', () => {
  it('未开分页：只过滤，不排序不切片', () => {
    const r = computeDisplayRoots({
      data: PEOPLE,
      columns: [{ key: 'dept' }],
      filterValues: { dept: '研发' },
    })
    expect(r.fullRoots.map((x) => x.name)).toEqual(['张三', '王五'])
    // 未开分页：pageRows = 全量（显式内容断言——同一引用自比较是恒真，等价于没断言）
    expect(r.pageRows.map((x) => x.name)).toEqual(['张三', '王五'])
    expect(r.total).toBe(2)
    expect(r.paginationOn).toBe(false)
    expect(r.pageCount).toBe(1)
    expect(r.clamped).toBe(false)
  })

  it('内部切片：全局排序后切片当前页', () => {
    const r = computeDisplayRoots({
      data: PEOPLE,
      columns: [{ key: 'age', type: 'number' }],
      sorts: [{ key: 'age', order: 'desc' }],
      pagination: { current: 2, pageSize: 2 },
    })
    // 排序后全量：35, 30, 28, 25, 22
    expect(r.roots.map((x) => x.age)).toEqual([35, 30, 28, 25, 22])
    expect(r.pageRows.map((x) => x.age)).toEqual([28, 25])
    expect(r.total).toBe(5)
    expect(r.pageCount).toBe(3)
    expect(r.clamped).toBe(false)
  })

  it('过滤在排序之前（分页页数反映过滤后数据）', () => {
    const r = computeDisplayRoots({
      data: PEOPLE,
      columns: [{ key: 'dept' }, { key: 'age', type: 'number' }],
      filterValues: { dept: '销售' },
      sorts: [{ key: 'age', order: 'asc' }],
      pagination: { current: 1, pageSize: 10 },
    })
    expect(r.total).toBe(2)
    expect(r.pageRows.map((x) => x.age)).toEqual([25, 28])
    expect(r.pageCount).toBe(1)
  })

  it('外部分页（total 在场）：只排序不切片，total 直通', () => {
    const slice = [PEOPLE[3]!, PEOPLE[1]!]
    const r = computeDisplayRoots({
      data: slice,
      columns: [{ key: 'age', type: 'number' }],
      sorts: [{ key: 'age', order: 'asc' }],
      pagination: { current: 1, pageSize: 2, total: 100 },
    })
    expect(r.pageRows.map((x) => x.age)).toEqual([25, 28])
    expect(r.total).toBe(100)
    expect(r.pageCount).toBe(50)
    // roots = 排序后的当前页切片副本（外部分页不切片）：显式内容断言，另证入参未被原地改写
    expect(r.roots.map((x) => x.name)).toEqual(['李四', '赵六'])
    expect(
      slice.map((x) => x.age),
      '纯函数：宿主切片的原始顺序不被改写',
    ).toEqual([28, 25])
  })

  it('server 行模型：过滤/排序整体跳过（data 原样透传）', () => {
    const r = computeDisplayRoots({
      data: PEOPLE,
      filterValues: { dept: '研发' },
      sorts: [{ key: 'age', order: 'asc' }],
      pagination: { current: 1, pageSize: 2, total: 5 },
      serverModel: true,
    })
    expect(r.pageRows.map((x) => x.name)).toEqual(['张三', '李四', '王五', '赵六', '钱七'])
    expect(r.total).toBe(5)
  })

  it('current 超页：只返回建议值（clamped），不写任何状态', () => {
    const input = {
      data: PEOPLE,
      pagination: { current: 99, pageSize: 2 },
    }
    const r = computeDisplayRoots(input)
    expect(r.clamped).toBe(true)
    expect(r.clampedCurrent).toBe(3)
    // 纯函数零副作用：入参原样
    expect(input.pagination!.current).toBe(99)
  })

  it('边界：空数据 / 单行', () => {
    expect(computeDisplayRoots({ data: [] })).toEqual({
      roots: [],
      fullRoots: [],
      pageRows: [],
      total: 0,
      pageSize: 10,
      pageCount: 1,
      clampedCurrent: 1,
      clamped: false,
      paginationOn: false,
    })
    const single = computeDisplayRoots({ data: [PEOPLE[0]!], pagination: { current: 5, pageSize: 10 } })
    expect(single.clamped).toBe(true)
    expect(single.clampedCurrent).toBe(1)
    expect(single.pageRows).toHaveLength(1)
  })

  it('脏入参归一化：pageSize 非法回落 10、current 非法回落 1', () => {
    const r = computeDisplayRoots({ data: PEOPLE, pagination: { current: NaN, pageSize: 0 } })
    expect(r.clampedCurrent).toBe(1)
    expect(r.pageCount).toBe(1)
    expect(normalizePageSize(undefined)).toBe(10)
    expect(normalizePageSize('abc')).toBe(10)
    expect(normalizeCurrent('3')).toBe(3)
    expect(normalizeCurrent(-2)).toBe(1)
  })
})

describe('normalizeExternalTotal（total 属性归一化）', () => {
  it('合法非负数字生效（截断取整）', () => {
    expect(normalizeExternalTotal('100')).toBe(100)
    expect(normalizeExternalTotal(' 42 ')).toBe(42)
    expect(normalizeExternalTotal('7.9')).toBe(7)
    expect(normalizeExternalTotal('0')).toBe(0)
  })
  it('空串 / 非数字 / 负数 / 无穷 = null（内部切片模式）', () => {
    expect(normalizeExternalTotal('')).toBe(null)
    expect(normalizeExternalTotal('abc')).toBe(null)
    expect(normalizeExternalTotal('-1')).toBe(null)
    expect(normalizeExternalTotal('Infinity')).toBe(null)
  })
})

describe('pageCountOf（总页数）', () => {
  it('至少 1 页', () => {
    expect(pageCountOf(0, 10)).toBe(1)
    expect(pageCountOf(1, 10)).toBe(1)
    expect(pageCountOf(11, 10)).toBe(2)
  })
})

describe('buildFlat（分组 + 展平）', () => {
  const TREE: Row[] = [
    {
      key: 'n1',
      name: 'A',
      children: [
        { key: 'n1-1', name: 'A-1' },
        { key: 'n1-2', name: 'A-2' },
      ],
    },
    { key: 'n2', name: 'B' },
  ]

  it('树形递归：子行随父行、depth/parent 正确', () => {
    const flat = buildFlat(TREE, undefined, { rowKey: 'key' })
    expect(flat.map((f) => f.kind)).toEqual(['data', 'data', 'data', 'data'])
    expect(flat.map((f) => f.row.name)).toEqual(['A', 'A-1', 'A-2', 'B'])
    expect(flat[1]).toMatchObject({ depth: 1, parent: 'n1', kind: 'data' })
    expect(flat[3]).toMatchObject({ depth: 0, kind: 'data' })
  })

  it('各层级兄弟间独立排序，不破坏父子结构', () => {
    const flat = buildFlat(TREE, undefined, {
      rowKey: 'key',
      sorts: [{ key: 'name', order: 'desc' }],
    })
    expect(flat.map((f) => f.row.name)).toEqual(['B', 'A', 'A-2', 'A-1'])
  })

  it('分组：分节头前置于组内行，组间按首次出现序，组内独立排序', () => {
    const flat = buildFlat(PEOPLE, [{ key: 'age', type: 'number' }], {
      rowKey: 'key',
      groupBy: 'dept',
      sorts: [{ key: 'age', order: 'asc' }],
    })
    const groups = flat.filter((f) => f.kind === 'group')
    expect(groups.map((g) => g.groupKey)).toEqual(['研发', '销售', '市场'])
    expect(groups.map((g) => g.groupCount)).toEqual([2, 2, 1])
    // 研发组内按 age 升序：张三(30) → 王五(35)
    const idx研发 = flat.findIndex((f) => f.kind === 'group')
    expect(flat[idx研发 + 1]!.row.name).toBe('张三')
    expect(flat[idx研发 + 2]!.row.name).toBe('王五')
  })

  it('空值归入空值组（groupKey=""，文案注入）', () => {
    const rows: Row[] = [{ v: 'x' }, { v: null }, { v: '  ' }, {}]
    const flat = buildFlat(rows, undefined, { rowKey: 'key', groupBy: 'v', groupEmptyLabel: '（空）' })
    const g = flat.find((f) => f.kind === 'group' && f.groupKey === '')
    expect(g).toMatchObject({ groupKey: '', groupLabel: '（空）', groupCount: 3 })
    // 'x' 组独立存在（首次出现序在前）
    expect(flat[0]).toMatchObject({ kind: 'group', groupKey: 'x', groupCount: 1 })
  })

  it('空数据 / 空组字段', () => {
    expect(buildFlat([], undefined, { rowKey: 'key' })).toEqual([])
    const rows: Row[] = [{}]
    const flat = buildFlat(rows, undefined, { rowKey: 'key', groupBy: 'ghost' })
    expect(flat).toHaveLength(2) // 1 个分节头 + 1 行
    expect(flat[0]).toMatchObject({ kind: 'group', groupKey: '', groupCount: 1 })
  })
})

describe('visibleFlat（可见集）', () => {
  const TREE: Row[] = [
    { key: 'n1', name: 'A', expand: '内容A', children: [{ key: 'n1-1', name: 'A-1' }] },
    { key: 'n2', name: 'B', expand: '内容B' },
  ]
  const flat = () => buildFlat(TREE, undefined, { rowKey: 'key' })

  it('全部折叠：只有顶层行', () => {
    expect(visibleFlat(flat(), new Set(), 'key').map((f) => f.row.name)).toEqual(['A', 'B'])
  })

  it('展开父行：子行可见', () => {
    const vis = visibleFlat(flat(), new Set(['n1']), 'key')
    expect(vis.map((f) => f.row.name)).toEqual(['A', 'A-1', 'B'])
  })

  it('有 children 的行展开时优先子树，不叠加 expand 内容行', () => {
    const vis = visibleFlat(flat(), new Set(['n1']), 'key')
    expect(vis.filter((f) => f.kind === 'expand')).toHaveLength(0)
  })

  it('无 children 的行展开时追加 expand 内容行（紧随数据行）', () => {
    // n1 有 children 且已展开 → 子行 A-1 可见；展开 n2 → expand 行紧随 B
    const vis = visibleFlat(flat(), new Set(['n1', 'n2']), 'key')
    expect(vis.map((f) => f.kind)).toEqual(['data', 'data', 'data', 'expand'])
    expect(vis[3]).toMatchObject({ kind: 'expand', expandContent: '内容B', row: TREE[1] })
    // 只展开 n2（n1 折叠：子行 A-1 隐藏）→ A, B, expand(B)
    const vis2 = visibleFlat(flat(), new Set(['n2']), 'key')
    expect(vis2.map((f) => f.kind)).toEqual(['data', 'data', 'expand'])
  })

  it('分组折叠：折叠组只保留分节头行', () => {
    const grouped = buildFlat(PEOPLE, undefined, { rowKey: 'key', groupBy: 'dept' })
    const vis = visibleFlat(grouped, new Set(), 'key', new Set(['销售']))
    const kinds = vis.map((f) => f.kind)
    expect(kinds.filter((k) => k === 'group')).toHaveLength(3)
    const 销售头 = vis.findIndex((f) => f.kind === 'group' && f.groupKey === '销售')
    expect(vis[销售头 + 1]).toMatchObject({ kind: 'group' }) // 折叠组紧随下一个分节头
    expect(vis.some((f) => f.kind === 'data' && f.row.dept === '销售')).toBe(false)
  })
})

describe('computeRowModel（管道入口）', () => {
  it('全管道：过滤 + 排序 + 分页 + 展开可见集一次算齐', () => {
    const data: Row[] = [
      { key: 'a', name: '张三', age: 30, children: [{ key: 'a1', name: '小张' }] },
      { key: 'b', name: '李四', age: 25 },
      { key: 'c', name: '王五', age: 35 },
    ]
    const m = computeRowModel({
      data,
      columns: [{ key: 'age', type: 'number' }],
      sorters: [{ key: 'age', order: 'asc' }],
      filters: { age: '25' },
      pagination: { current: 1, pageSize: 1 },
      rowKey: 'key',
      expanded: new Set(['b']),
    })
    expect(m.total).toBe(1)
    // 过滤 age='25' 后全量只剩 b（过滤先于排序/分页）
    expect(m.roots.map((x) => x.key)).toEqual(['b'])
    expect(m.pageRows.map((x) => x.key)).toEqual(['b'])
    expect(m.pageCount).toBe(1)
    expect(m.flat.map((f) => f.row.name)).toEqual(['李四'])
    // b 无 children 且无 expand 字段：展开不产生内容行
    expect(m.visible.map((f) => f.kind)).toEqual(['data'])
  })

  it('全管道：树形展开 + 分页切片', () => {
    const data: Row[] = [
      { key: 'a', name: '张三', age: 30, expand: '详情A' },
      { key: 'b', name: '李四', age: 25, expand: '详情B' },
      { key: 'c', name: '王五', age: 35 },
    ]
    const m = computeRowModel({
      data,
      columns: [{ key: 'age', type: 'number' }],
      sorters: [{ key: 'age', order: 'asc' }],
      pagination: { current: 1, pageSize: 2 },
      rowKey: 'key',
      expanded: new Set(['a']),
    })
    // asc 升序全量：b(25), a(30), c(35)；切片第 1 页 = 前 2 行：b, a
    expect(m.roots.map((x) => x.key)).toEqual(['b', 'a', 'c'])
    expect(m.pageRows.map((x) => x.key)).toEqual(['b', 'a'])
    // a 无 children 且已展开 → expand 行紧随 a（b 在前）
    expect(m.visible.map((f) => f.kind)).toEqual(['data', 'data', 'expand'])
  })

  it('未开分页：pageRows = roots，pageCount = 1', () => {
    const m = computeRowModel({ data: PEOPLE })
    // 未开分页：排序与切片整体跳过（显式内容断言——同一引用自比较是恒真，等价于没断言）
    expect(m.pageRows.map((x) => x.name)).toEqual(['张三', '李四', '王五', '赵六', '钱七'])
    expect(m.roots.map((x) => x.name)).toEqual(['张三', '李四', '王五', '赵六', '钱七'])
    expect(m.pageCount).toBe(1)
    expect(m.total).toBe(5)
    expect(m.visible.map((f) => f.kind)).toEqual(['data', 'data', 'data', 'data', 'data'])
  })

  it('返回值补全壳层消费字段：pageSize（归一化落值）与 fullRoots（合计 scope=all 输入基准）', () => {
    const m = computeRowModel({
      data: PEOPLE,
      columns: [{ key: 'age', type: 'number' }],
      sorters: [{ key: 'age', order: 'asc' }],
      pagination: { current: 1, pageSize: 2 },
    })
    expect(m.pageSize, '归一化落值原样透出').toBe(2)
    // fullRoots = 过滤后全量、排序前原序；roots = 排序后全量——两者顺序差异成立
    expect(m.fullRoots.map((x) => x.name)).toEqual(['张三', '李四', '王五', '赵六', '钱七'])
    expect(m.roots.map((x) => x.name)).toEqual(['钱七', '李四', '赵六', '张三', '王五'])
    // pageSize 非法回落 10（与组件读属性口径一致）
    const bad = computeRowModel({ data: PEOPLE, pagination: { current: 1, pageSize: 0 } })
    expect(bad.pageSize).toBe(10)
    // 过滤场景：fullRoots 是「过滤后」基准（合计 scope=all 不含被过滤行）
    const f = computeRowModel({ data: PEOPLE, columns: [{ key: 'dept' }], filters: { dept: '研发' } })
    expect(f.fullRoots.map((x) => x.name)).toEqual(['张三', '王五'])
    expect(f.total).toBe(2)
  })

  it('serverModel：过滤/排序输入作废，data 原样透传', () => {
    const m = computeRowModel({
      data: PEOPLE,
      filters: { dept: '研发' },
      sorters: [{ key: 'age', order: 'asc' }],
      pagination: { current: 1, pageSize: 10, total: 5 },
      serverModel: true,
    })
    expect(m.pageRows.map((x) => x.name)).toEqual(['张三', '李四', '王五', '赵六', '钱七'])
  })

  it('分组 + 折叠建议值不丢（collapsedGroups 透传 visible）', () => {
    const m = computeRowModel({
      data: PEOPLE,
      grouping: { by: 'dept' },
      collapsedGroups: new Set(['市场']),
    })
    expect(m.visible.filter((f) => f.kind === 'group')).toHaveLength(3)
    expect(m.visible.some((f) => f.kind === 'data' && f.row.dept === '市场')).toBe(false)
  })

  it('纯函数：不修改输入 data', () => {
    const data = [...PEOPLE]
    const snapshot = JSON.stringify(data)
    computeRowModel({
      data,
      columns: [{ key: 'age', type: 'number' }],
      sorters: [{ key: 'age', order: 'asc' }],
      pagination: { current: 1, pageSize: 2 },
    })
    expect(JSON.stringify(data)).toBe(snapshot)
  })
})
