/**
 * data 家族域切片边界测试 —— 减重专项 #3 的回归锁。
 *
 * 与 scripts/i18n/gen-slices.mjs 的域划分映射**独立实现**（防双假绿）：
 * 生成器负责「漂移」（--check 逐字节比对，由 completeness.test.ts 覆盖）；本测试负责「边界」——
 * 1. 域切片并集 === data 聚合切片键集（拆分零丢键/零新增，值与 zh-CN 一致）；
 * 2. 域间键互斥（跨域键按映射唯一归属，不允许一个键写进两个域）；
 * 3. 前缀口径：每个键的首段前缀落在其域的映射前缀集内（gantt/table/chart/map/
 *    resource/scheduler/jsonViewer/diffViewer/kanban/image 域各自持具名前缀，
 *    table 域含 dynamicInput、image 域含 imageGroup；core = 其余全部小前缀——
 *    建域口径 ≥12 键且唯一消费组件，小前缀留 core）；
 * 4. 聚合片必须保留各域键（零破坏向后兼容：CDN 全量链与 @oas-ui/i18n 根入口依赖全集）；
 * 5. 运行时：全部域切片注册后其键全部可解析（t() 不回退 raw key）。
 */
import { describe, expect, it } from 'vitest'
import { zhCN } from '../locales/zh-CN.js'
// 从 registry（无副作用注册）导入 t/registerDefaultMessages：index.js 会副作用注册
// 全部切片，导致「运行时 t() 可解析」断言恒真（删注册行也不红）；registry 导入
// 让断言真生效——只有本文件显式注册的切片键才可解析。
import { registerDefaultMessages, t } from '../registry.js'
import { coreMessages } from './data/core.js'
import { chartMessages } from './data/chart.js'
import { mapMessages } from './data/map.js'
import { tableMessages } from './data/table.js'
import { ganttMessages } from './data/gantt.js'
import { resourceMessages } from './data/resource.js'
import { schedulerMessages } from './data/scheduler.js'
import { jsonViewerMessages } from './data/jsonViewer.js'
import { diffViewerMessages } from './data/diffViewer.js'
import { kanbanMessages } from './data/kanban.js'
import { imageMessages } from './data/image.js'
import { dataMessages } from './data.js'

/** 域 → 键首段前缀映射（独立实现，与生成器映射表互为对照；core = 其余全部前缀） */
const DOMAIN_PREFIXES: Record<string, readonly string[]> = {
  gantt: ['gantt'],
  table: ['table', 'dynamicInput'],
  chart: ['chart'],
  map: ['map'],
  resource: ['resource'],
  scheduler: ['scheduler'],
  jsonViewer: ['jsonViewer'],
  diffViewer: ['diffViewer'],
  kanban: ['kanban'],
  image: ['image', 'imageGroup'],
}
const DOMAIN_SLICES: Record<string, Record<string, string>> = {
  core: coreMessages,
  chart: chartMessages,
  map: mapMessages,
  table: tableMessages,
  gantt: ganttMessages,
  resource: resourceMessages,
  scheduler: schedulerMessages,
  jsonViewer: jsonViewerMessages,
  diffViewer: diffViewerMessages,
  kanban: kanbanMessages,
  image: imageMessages,
}

/** 键 → 域（首段前缀命中映射表；未命中一律 core） */
const domainOf = (key: string): string => {
  const prefix = key.slice(0, key.indexOf('.'))
  for (const [domain, prefixes] of Object.entries(DOMAIN_PREFIXES)) {
    if (prefixes.includes(prefix)) return domain
  }
  return 'core'
}

const zhTable: Record<string, string> = zhCN

describe('i18n data 域切片边界（减重专项 #3 回归锁）', () => {
  it('域切片并集 === data 聚合切片键集（零丢键/零新增），值与 zh-CN 一致', () => {
    const union = new Set<string>()
    for (const [domain, messages] of Object.entries(DOMAIN_SLICES)) {
      for (const [k, v] of Object.entries(messages)) {
        union.add(k)
        expect(v, `${domain} 域键 ${k} 的值应与 zh-CN 一致`).toBe(zhTable[k])
      }
    }
    const aggregateKeys = Object.keys(dataMessages)
    expect(union.size, '域切片并集键数应等于聚合切片键数').toBe(aggregateKeys.length)
    expect(
      [...union].filter((k) => !(k in dataMessages)),
      '域切片含聚合片之外的键',
    ).toEqual([])
    expect(
      aggregateKeys.filter((k) => !union.has(k)),
      '聚合片含域切片之外的键',
    ).toEqual([])
  })

  it('域间键互斥（跨域键唯一归属，不允许一个键写进两个域）', () => {
    const seen = new Map<string, string>()
    const dup: string[] = []
    for (const [domain, messages] of Object.entries(DOMAIN_SLICES)) {
      for (const k of Object.keys(messages)) {
        const prev = seen.get(k)
        if (prev) dup.push(`${k}（同时出现在 ${prev} 与 ${domain}）`)
        seen.set(k, domain)
      }
    }
    expect(dup).toEqual([])
  })

  it('前缀口径：每个键的首段前缀落在其域的映射前缀集内', () => {
    const violations: string[] = []
    for (const [domain, messages] of Object.entries(DOMAIN_SLICES)) {
      for (const k of Object.keys(messages)) {
        const expected = domainOf(k)
        if (expected !== domain) violations.push(`${k} 应归 ${expected} 域，实际在 ${domain} 域`)
      }
    }
    expect(violations).toEqual([])
  })

  it('core 域 = 其余前缀（不得混入具名域前缀）', () => {
    const named = new Set([
      'gantt',
      'table',
      'dynamicInput',
      'chart',
      'map',
      'resource',
      'scheduler',
      'jsonViewer',
      'diffViewer',
      'kanban',
      'image',
      'imageGroup',
    ])
    const bad = Object.keys(coreMessages).filter((k) => named.has(k.slice(0, k.indexOf('.'))))
    expect(bad, 'core 域混入具名域前缀的键').toEqual([])
  })

  it('聚合片保留全部域键（零破坏向后兼容：CDN 全量链与根入口依赖全集）', () => {
    for (const [domain, messages] of Object.entries(DOMAIN_SLICES)) {
      if (domain === 'core') continue // core 本身并入聚合片，无「域→聚合」对应断言意义
      for (const k of Object.keys(messages)) {
        expect(k in dataMessages, `聚合片丢失 ${domain} 域键 ${k}`).toBe(true)
      }
    }
    // 各域覆盖下限（新键会增长；当前实测 core 63 / gantt 30 / table 25 / chart 12 /
    // map 5 / resource 12 / scheduler 16 / jsonViewer 16 / diffViewer 12 / kanban 12 /
    // image 15；建域口径 ≥12 键且唯一消费组件，小前缀留 core）
    expect(Object.keys(coreMessages).length).toBeGreaterThanOrEqual(63)
    expect(Object.keys(ganttMessages).length).toBeGreaterThanOrEqual(30)
    expect(Object.keys(tableMessages).length).toBeGreaterThanOrEqual(25)
    expect(Object.keys(chartMessages).length).toBeGreaterThanOrEqual(12)
    expect(Object.keys(mapMessages).length).toBeGreaterThanOrEqual(5)
    expect(Object.keys(resourceMessages).length).toBeGreaterThanOrEqual(12)
    expect(Object.keys(schedulerMessages).length).toBeGreaterThanOrEqual(16)
    expect(Object.keys(jsonViewerMessages).length).toBeGreaterThanOrEqual(16)
    expect(Object.keys(diffViewerMessages).length).toBeGreaterThanOrEqual(12)
    expect(Object.keys(kanbanMessages).length).toBeGreaterThanOrEqual(12)
    expect(Object.keys(imageMessages).length).toBeGreaterThanOrEqual(15)
  })

  it('运行时：全部域切片注册后其全部键可解析（t() 不回退 raw key）', () => {
    for (const messages of Object.values(DOMAIN_SLICES)) {
      registerDefaultMessages(messages)
    }
    for (const [domain, messages] of Object.entries(DOMAIN_SLICES)) {
      for (const k of Object.keys(messages)) {
        expect(t(k as never), `${domain} 域键 ${k} 应解析为中文`).not.toBe(k)
      }
    }
  })
})
