import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { setLocale } from '@oas-ui/i18n'
import '@oas-ui/i18n'
import { OASTable } from './index.js'

/**
 * 列级自定义排序 sorter（T24-①）组件层单测：
 * 列定义 `sorter`（property 通道，整行签名 (a, b) => number）在场时完全接管该列比较，
 * 内建类型感知比较器不参与；multi-sort（multi-sort 属性 JSON）同样生效。
 * headless 模型层的纯函数面见 model-core.test.ts（columnSorterMap / compareRows）。
 */

function rowsOf(el: OASTable): string[] {
  return [...el.shadowRoot!.querySelectorAll('tr.row td[data-col="name"]')].map((td) => td.textContent ?? '')
}

function headersOf(el: OASTable): HTMLElement[] {
  return [...el.shadowRoot!.querySelectorAll('thead th[part="header"]')] as HTMLElement[]
}

describe('OASTable 列级 sorter', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  /** 姓名列按字符串长度排序（与码点序刻意不同，验证接管） */
  const byLength = (a: Record<string, unknown>, b: Record<string, unknown>): number =>
    String(a.name ?? '').length - String(b.name ?? '').length

  it('表头点击排序按列 sorter 排行（码点序会让长度序落空的用例）', () => {
    const el = new OASTable()
    el.setAttribute('row-key', 'name')
    el.setAttribute('data', JSON.stringify([{ name: '王五' }, { name: '张三丰' }, { name: '李四' }]))
    el.columns = [
      { key: 'name', title: '姓名', sortable: true, sorter: byLength },
      { key: 'age', title: '年龄' },
    ]
    document.body.appendChild(el)
    const th = headersOf(el)[0]!
    th.click()
    // 升序按长度：王五(2) 李四(2) 张三丰(3)——码点序（码点升序）会得到张三丰/李四/王五
    expect(rowsOf(el)).toEqual(['王五', '李四', '张三丰'])
    // 降序点击：严格反向（重渲染重建 th，须重查再点）
    headersOf(el)[0]!.click()
    expect(rowsOf(el)).toEqual(['张三丰', '王五', '李四'])
  })

  it('multi-sort 属性：主键 sorter + 次键内建数值序按序生效', () => {
    const el = new OASTable()
    el.setAttribute('row-key', 'name')
    el.setAttribute(
      'data',
      JSON.stringify([
        { name: 'bbb', age: 30 },
        { name: 'a', age: 20 },
        { name: 'ccc', age: 25 },
        { name: 'aa', age: 10 },
      ]),
    )
    el.columns = [
      { key: 'name', title: '姓名', sortable: true, sorter: byLength },
      { key: 'age', title: '年龄', sortable: true },
    ]
    el.setAttribute(
      'multi-sort',
      JSON.stringify([
        { key: 'name', order: 'asc' },
        { key: 'age', order: 'asc' },
      ]),
    )
    document.body.appendChild(el)
    // 主键 name 按长度升序：a(1) aa(2) bbb(3) ccc(3)；长度相等的 bbb/ccc 由次键 age 升序：ccc(25) < bbb(30)
    const got = [...el.shadowRoot!.querySelectorAll('tr.row')].map(
      (tr) => tr.querySelector('td[data-col="name"]')?.textContent ?? '',
    )
    expect(got).toEqual(['a', 'aa', 'ccc', 'bbb'])
  })

  it('I1 回归：多级表头子列的 sorter 生效（setter 含函数检测须递归 children）', () => {
    const el = new OASTable()
    el.setAttribute('row-key', 'name')
    el.setAttribute('data', JSON.stringify([{ name: '王五' }, { name: '张三丰' }, { name: '李四' }]))
    el.columns = [
      {
        key: 'base',
        title: '基础',
        children: [{ key: 'name', title: '姓名', sortable: true, sorter: byLength }],
      },
      { key: 'age', title: '年龄' },
    ]
    document.body.appendChild(el)
    // 修复前：setter 检测不进 children → 子列 sorter 被 JSON 化静默丢失（读回 undefined + 排序走码点序）
    const child = (el.columns[0] as { children?: Array<{ sorter?: unknown }> }).children?.[0]
    expect(typeof child?.sorter, '子列 sorter 函数存活（走内存通道）').toBe('function')
    // 点击子列表头排序：长度序（王五/李四在前），码点序会得到张三丰/李四/王五
    el.shadowRoot!.querySelector<HTMLElement>('th[data-key="name"]')!.click()
    expect(rowsOf(el)).toEqual(['王五', '李四', '张三丰'])
  })

  it('无 sorter 的列不受影响（内建码点序回归对照）', () => {
    const el = new OASTable()
    el.setAttribute('row-key', 'name')
    el.setAttribute('data', JSON.stringify([{ name: '王五' }, { name: '张三丰' }, { name: '李四' }]))
    el.columns = [
      { key: 'name', title: '姓名', sortable: true },
      { key: 'age', title: '年龄' },
    ]
    document.body.appendChild(el)
    headersOf(el)[0]!.click()
    // 码点升序：张(0x5F20) < 李(0x674E) < 王(0x738B)
    expect(rowsOf(el)).toEqual(['张三丰', '李四', '王五'])
  })
})
