/**
 * 同源接线静态守卫（防复发）：
 *
 * ① 数据层零反向依赖：`model-core/**` 的 import specifier 白名单 = 仅同目录相对导入
 *   （`./xxx.js`）——任何组件层文件（`../oas-table*.js`）、裸包名、node 内置模块一旦出现
 *   即红灯。历史缺陷：group.ts / visible.ts 曾反向 import 组件目录的
 *   `oas-table-row-key.js`，与 architecture「数据层不反向 import 组件」口径相悖。
 * ② 组件壳层薄壳守卫：`oas-table.ts` 不得回流行模型变换实现（比较器 / 展平 / 可见集 /
 *   过滤匹配 / 行键回退缓存的函数级定义），且同源接线 import 必须在场。
 *
 * 扫描器自带正反例自测（防「守卫恒真」）：能抓合成反例、放过合法正例才有效。
 */
import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

const TABLE_DIR = resolve(__dirname, '..')
const MODEL_CORE_DIR = join(TABLE_DIR, 'model-core')
const OAS_TABLE = join(TABLE_DIR, 'oas-table.ts')

/** 提取一段 TS 源码里的全部 import specifier（静态 from / 副作用 import / 动态 import()）。
 * 先剥离注释（块注释 + 行注释）：文档注释里的用法示例代码不是真 import，不得误报。 */
function importSpecifiers(raw: string): string[] {
  const src = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')
  const out: string[] = []
  for (const m of src.matchAll(/from\s*['"]([^'"]+)['"]/g)) out.push(m[1]!)
  for (const m of src.matchAll(/import\s*\(\s*['"]([^'"]+)['"]\s*\)/g)) out.push(m[1]!)
  for (const m of src.matchAll(/import\s*['"]([^'"]+)['"]/g)) out.push(m[1]!)
  return out
}

/** 数据层白名单：仅同目录相对导入（`./xxx.js`） */
const MODEL_CORE_SPECIFIER_OK = /^\.\/[a-z][a-z0-9-]*\.js$/

/** 壳层行模型变换实现回流的负向模式（按薄壳后的实际形态设可判定模式，避免误报） */
const SHELL_IMPLEMENTATION_PATTERNS: Array<{ re: RegExp; why: string }> = [
  // 行模型变换/比较器的函数级定义（薄壳只 import 不定义；类方法包装委托不受影响）
  {
    re: /\bfunction\s+(compareRows|codePointCompare|buildFlat|visibleFlat|matchesFilters|resolveSorts|flattenLeaves)\b/,
    why: '行模型变换函数定义回流壳层',
  },
  {
    re: /\bconst\s+(compareRows|codePointCompare|buildFlat|visibleFlat|matchesFilters|resolveSorts|flattenLeaves)\s*=/,
    why: '行模型变换函数字面量回流壳层',
  },
  // 行键回退缓存实现（已迁 model-core/row-key.ts；壳层持 DOM 元素 WeakMap 合法，此模式按
  // 「object 键」精确匹配不会误伤 WeakMap<HTMLTableCellElement, string> 之类）
  { re: /\bfallbackKeys\b/, why: '行键回退缓存实现回流壳层' },
  { re: /new\s+WeakMap<object,\s*string>/, why: '行键回退缓存实现回流壳层' },
  // 内部分页切片公式（数据层 paginate 实现；壳层 windowed 路径不切片）
  { re: /\.slice\(\s*\(\s*current\s*-\s*1\s*\)\s*\*\s*pageSize/, why: '内部分页切片公式回流壳层' },
]

/** 壳层同源接线必须存在的 import 形态（单一真相源：变换全部走 model-core） */
const SHELL_WIRING = [
  /computeDisplayRoots\s+as\s+computeDisplayRootsModel/,
  /buildFlat\s+as\s+buildFlatModel/,
  /visibleFlat\s+as\s+visibleFlatModel/,
  /from\s*['"]\.\/model-core\/index\.js['"]/,
]

const OAS_TABLE_HOST_JS = OAS_TABLE.replace(/\.ts$/, '.js')

/**
 * 提取「值导入 / 值再导出」的 specifier（剥离 `import type` / `export type` 整句与
 * `{ type X }` 内联类型项；副作用 `import './x.js'` 与字面量动态 `import('./x.js')`
 * 属值加载/懒加载值引用）。`import type` 引用编译期擦除，不构成运行时依赖，不算值导入。
 */
function valueImportSpecifiers(raw: string): string[] {
  const src = raw
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '')
    .replace(/(^|[;\r\n])[ \t]*import\s+type\s[^'"\r\n]*?from\s*['"][^'"]*['"][ \t]*;?/g, '$1')
    .replace(/(^|[;\r\n])[ \t]*export\s+type\s[^'"\r\n]*?from\s*['"][^'"]*['"][ \t]*;?/g, '$1')
  const out: string[] = []
  for (const m of src.matchAll(/import\s*['"]([^'"]+)['"]/g)) out.push(m[1]!)
  // 字面量动态 import('...') 同样拉入模块图（size.mjs 静态链口径不跟动态 import，
  // 但运行时按需仍会加载宿主核心——依赖方向守卫对字面量动态导入一并拦截）
  for (const m of src.matchAll(/\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g)) out.push(m[1]!)
  const clauseRe = /\b(?:import|export)\s+((?:(?!\b(?:import|export)\b)[^'";])*?)\s+from\s*['"]([^'"]+)['"]/g
  for (const m of src.matchAll(clauseRe)) {
    const clause = m[1]!.trim()
    const spec = m[2]!
    if (clause.startsWith('type ')) continue
    const brace = /\{([^}]*)\}/.exec(clause)
    if (!brace) {
      // 默认导入或 * as 命名空间导入：必为值导入
      if (clause !== '') out.push(spec)
      continue
    }
    const nonType = brace[1]!
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s !== '' && !s.startsWith('type ') && s !== 'type')
    // 花括号外若另有默认导入前缀（`import X, { type Y }`）同样是值导入
    const beforeBrace = clause.slice(0, brace.index).replace(/,$/, '').trim()
    if (nonType.length > 0 || beforeBrace !== '') out.push(spec)
  }
  return out
}

describe('同源接线静态守卫（model-core 白名单 + oas-table 薄壳）', () => {
  it('① model-core/** 全部 import 仅同目录相对导入（数据层零反向依赖/零外部依赖）', () => {
    const files = readdirSync(MODEL_CORE_DIR).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
    // 文件数精确断言：新文件进入 model-core 时红灯提醒维护者过一遍本守卫
    // （2026-12-26 批③：computeRowModel 实现迁入纯叶子 pipeline.ts，桶 index.ts 只保留再导出，9 → 10 经审后登记）
    expect(files.length, '扫描面与 model-core 实际文件数一致').toBe(10)
    const bad: string[] = []
    for (const f of files) {
      const src = readFileSync(join(MODEL_CORE_DIR, f), 'utf8')
      for (const spec of importSpecifiers(src)) {
        if (!MODEL_CORE_SPECIFIER_OK.test(spec)) {
          bad.push(`model-core/${f} → '${spec}'（仅允许 ./xxx.js 同目录相对导入）`)
        }
      }
    }
    expect(bad, '数据层不得 import 组件层/外部包（依赖方向：组件 → 数据层单向）').toEqual([])
  })

  it('② oas-table.ts 无行模型变换实现回流（薄壳负向模式）', () => {
    const src = readFileSync(OAS_TABLE, 'utf8')
    const bad: string[] = []
    src.split('\n').forEach((line, i) => {
      for (const p of SHELL_IMPLEMENTATION_PATTERNS) {
        if (p.re.test(line)) bad.push(`oas-table.ts:${i + 1}（${p.why}）`)
      }
    })
    expect(bad, '行模型变换实现只允许居 model-core（单一真相源）').toEqual([])
  })

  it('③ oas-table.ts 同源接线 import 在场（变换走 model-core 同一份实现）', () => {
    const src = readFileSync(OAS_TABLE, 'utf8')
    for (const w of SHELL_WIRING) {
      expect(w.test(src), `接线缺失：${w}`).toBe(true)
    }
  })

  // —— 扫描器自测（防恒真守卫）：反例必抓、正例必放 ——
  it('扫描器自测：import 白名单反例（组件层反向 / 裸包 / node 内置）全命中', () => {
    const badSpecs = ['../oas-table-row-key.js', '../../shared/slot-template.js', '@oas-ui/core/oas-element', 'node:fs']
    for (const spec of badSpecs) {
      expect(MODEL_CORE_SPECIFIER_OK.test(spec), `反例必抓：${spec}`).toBe(false)
    }
  })

  it('扫描器自测：import 白名单正例（同目录相对）放行', () => {
    for (const spec of ['./types.js', './sort.js', './row-key.js']) {
      expect(MODEL_CORE_SPECIFIER_OK.test(spec), `正例必放：${spec}`).toBe(true)
    }
  })

  it('扫描器自测：壳层负向模式合成反例命中、壳层现状合法形态不误伤', () => {
    const hits = [
      'function compareRows(a, b, sorts, tm) { return 0 }',
      'const visibleFlat = (flat, expanded) => flat',
      'const fallbackKeys = new WeakMap<object, string>()',
      'pageRows = sorted.slice((current - 1) * pageSize, start + pageSize)',
    ]
    for (const line of hits) {
      expect(
        SHELL_IMPLEMENTATION_PATTERNS.some((p) => p.re.test(line)),
        `反例必抓：${line}`,
      ).toBe(true)
    }
    // 壳层现状合法形态（不误伤）：
    const legal = [
      'this.cellDecorators.sort((a, b) => (a.decorateOrder ?? 100) - (b.decorateOrder ?? 100))',
      'const MERGE_VALUE = new WeakMap<HTMLTableCellElement, string>()',
      'private matchesFilters(row, filterValues) { return matchesFilters(row, filterValues, this._columns) }',
    ]
    for (const line of legal) {
      expect(
        SHELL_IMPLEMENTATION_PATTERNS.some((p) => p.re.test(line)),
        `合法形态不误伤：${line}`,
      ).toBe(false)
    }
  })

  // ④ edit 能力包零值导入宿主核心（2026-12-26 减重批 D2）：
  // `oas-table-edit.ts` 曾因复用 `isTruthyCell` 从 `./oas-table.js` 做值导入，把 8337 行宿主核心
  // 连同样式/导出/行模型等 19 个独占文件（~54 KB gzip）拖进 `data/table/edit` L3 按需链。
  // 共享叶子（oas-table-interactive.ts）承载该纯函数后，edit 链对 oas-table.ts 只保留 `import type`。
  const EDIT_CAPABILITY_FILES = [
    'oas-table-edit.ts',
    'oas-table-interactive.ts',
    'oas-table-capability.ts',
    'edit/index.ts',
  ] as const

  it('④ edit 能力包/共享叶子对宿主核心 oas-table.js 零值导入（仅允许 import type）', () => {
    const bad: string[] = []
    for (const rel of EDIT_CAPABILITY_FILES) {
      const file = join(TABLE_DIR, rel)
      const src = readFileSync(file, 'utf8')
      for (const spec of valueImportSpecifiers(src)) {
        if (resolve(dirname(file), spec) === OAS_TABLE_HOST_JS) {
          bad.push(`${rel} → 值导入/再导出 '${spec}'（宿主核心不得进 edit L3 静态链）`)
        }
      }
    }
    expect(bad, 'edit 能力包对 oas-table.ts 只允许 import type（值导入会拖入整棵宿主核心子图）').toEqual([])
  })

  it('扫描器自测：值导入提取器抓值导入/副作用导入/动态字面量/混合命名，放行 import type / export type / 全 type 命名 / 变量动态导入', () => {
    const hostHitCases = [
      "import { isTruthyCell } from './oas-table.js'",
      "import './oas-table.js'",
      "import('./oas-table.js')",
      "import Table from './oas-table.js'",
      "import * as T from './oas-table.js'",
      "import { type TableColumn, isTruthyCell } from './oas-table.js'",
      "import Table, { type TableColumn } from './oas-table.js'",
      "export { isTruthyCell } from './oas-table.js'",
    ]
    for (const code of hostHitCases) {
      const specs = valueImportSpecifiers(code).map((s) => resolve(TABLE_DIR, s))
      expect(specs, `值导入反例必抓：${code}`).toContain(OAS_TABLE_HOST_JS)
    }

    const typeOnlyCases = [
      "import type { TableColumn } from './oas-table.js'",
      "export type { TableColumn, EditOption } from './oas-table.js'",
      "import { type TableColumn, type EditOption } from './oas-table.js'",
      "export { type TableColumn } from './oas-table.js'",
      "import { isTruthyCell } from './oas-table-interactive.js'",
      // 变量形态运行时才能判定，靠 e2e 模块加载断言兜底
      'import(spec)',
    ]
    for (const code of typeOnlyCases) {
      const specs = valueImportSpecifiers(code).map((s) => resolve(TABLE_DIR, s))
      expect(specs, `类型导入/叶子正例必放：${code}`).not.toContain(OAS_TABLE_HOST_JS)
    }
  })

  // ⑤ 定高窗口纯数学只走叶子 virtual-window.ts（D2 减重批② C1a）：
  // `computeVirtualWindow` 是不依赖 DOM/组件态的纯函数；`oas-table.ts` 若从 `oas-virtual-list.js`
  // 值导入它，preserveModules 会把整份 OASVirtualList 组件类与样式（连同 json-array.js）拖进默认 table 链。
  const VIRTUAL_LIST_COMPONENT_JS = resolve(dirname(TABLE_DIR), 'virtual-list', 'oas-virtual-list.js')
  const VIRTUAL_WINDOW_LEAF_JS = resolve(dirname(TABLE_DIR), 'virtual-list', 'virtual-window.js')

  it('⑤ oas-table.ts 对 oas-virtual-list.js 零值导入，定高窗口函数从 virtual-window.js 叶子消费', () => {
    const src = readFileSync(OAS_TABLE, 'utf8')
    const valueSpecs = valueImportSpecifiers(src).map((s) => resolve(dirname(OAS_TABLE), s))
    expect(valueSpecs, 'oas-table.ts 不得值导入 oas-virtual-list.js（应引纯叶子 virtual-window.js）').not.toContain(
      VIRTUAL_LIST_COMPONENT_JS,
    )
    expect(valueSpecs, 'oas-table.ts 应从 virtual-window.js 叶子值导入 computeVirtualWindow').toContain(
      VIRTUAL_WINDOW_LEAF_JS,
    )
  })

  it('扫描器自测：oas-table 对 oas-virtual-list 导入正反例（值导入/动态字面量必抓，import type 与叶子放行）', () => {
    const fromTableDir = (code: string): string[] => valueImportSpecifiers(code).map((s) => resolve(TABLE_DIR, s))
    for (const code of [
      "import { computeVirtualWindow } from '../virtual-list/oas-virtual-list.js'",
      "import('../virtual-list/oas-virtual-list.js')",
    ]) {
      expect(fromTableDir(code), `反例必抓：${code}`).toContain(VIRTUAL_LIST_COMPONENT_JS)
    }
    for (const code of [
      "import type { OASVirtualList } from '../virtual-list/oas-virtual-list.js'",
      "import { computeVirtualWindow } from '../virtual-list/virtual-window.js'",
    ]) {
      expect(fromTableDir(code), `正例必放：${code}`).not.toContain(VIRTUAL_LIST_COMPONENT_JS)
    }
  })

  // ⑥ model-core/index.ts 纯桶壳守卫（D2 减重批③ table/model 链）：
  // index.ts 既是 vite.config.ts collectEntries 收集的入口，若含本地函数实现（曾含 computeRowModel），
  // 则任何只为 computeRowModel 而来的消费者（data/table/model/index.js）都会把整份 index.js 桶的
  // 19 名 re-export 样板一并拉进链。实现抽至 pipeline.ts 后桶只留 import/export 再导出，rolldown 直达叶子。
  const BARE_BARREL_FORBIDDEN_PATTERNS: Array<{ re: RegExp; why: string }> = [
    { re: /\b(?:function|class)\s+[A-Za-z_$]/, why: '桶文件不得含本地 function/class 实现声明' },
    {
      re: /\bnew\s+(?:Set|Map|WeakMap|WeakSet)\s*(?:<[\w\s,|&.'"\[\]<>]+>)?\s*\(/,
      why: '桶文件不得含本地容器实例（Set/Map/WeakMap/WeakSet，含泛型形态）',
    },
    {
      // 纯再导出桶只允许 import / export / export type：任何 const/let 局部绑定（含箭头、function 表达式及带类型标注写法）均越界
      re: /\b(?:const|let)\s+[A-Za-z_$][\w$]*/,
      why: '桶文件不得含 const/let 局部声明（含局部箭头 / function 函数绑定）',
    },
  ]
  function localBarrelImplHits(raw: string): string[] {
    const src = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')
    const hits: string[] = []
    for (const p of BARE_BARREL_FORBIDDEN_PATTERNS) if (p.re.test(src)) hits.push(p.why)
    return hits
  }

  it('⑥ model-core/index.ts 纯再导出桶壳（零本地函数/类/容器态），computeRowModel 由 pipeline.ts 导出', () => {
    const barrelSrc = readFileSync(join(MODEL_CORE_DIR, 'index.ts'), 'utf8')
    expect(localBarrelImplHits(barrelSrc), 'model-core/index.ts 须保持纯再导出桶壳（实现外置叶子）').toEqual([])
    expect(barrelSrc.includes('computeRowModel'), '桶必须继续导出 computeRowModel').toBe(true)
    expect(valueImportSpecifiers(barrelSrc), '桶必须值导入 computeRowModel 自 ./pipeline.js').toContain('./pipeline.js')
    const pipeSrc = readFileSync(join(MODEL_CORE_DIR, 'pipeline.ts'), 'utf8')
    expect(/\bexport\s+function\s+computeRowModel\b/.test(pipeSrc), 'pipeline.ts 必须导出 computeRowModel').toBe(true)
  })

  it('扫描器自测：纯桶检测器抓 function/class/容器/const 函数回流反例（含泛型 new 与箭头/function 表达式），放行纯桶与类型导出', () => {
    const badCases = [
      'function computeRowModel(x) { return x }',
      'export function computeRowModel(x) { return x }',
      'class Pipeline {}',
      'const EMPTY_SET = new Set()',
      // 本轮加固新增：泛型容器构造（含嵌套泛型）与 WeakMap/WeakSet 补全
      'const s = new Set<string>()',
      'const m = new Map<string, Set<number>>()',
      'const wm = new WeakMap<object, string>()',
      'const ws = new WeakSet<object>()',
      // 本轮加固新增：const/let 局部函数（箭头与 function 表达式、带类型标注）
      'const f = () => {}',
      'const f = function() {}',
      'const fn: (x: unknown) => unknown = (x) => x',
      'let g = async (x: number) => x',
    ]
    for (const code of badCases) {
      expect(localBarrelImplHits(code), `桶回流反例必抓：${code}`).not.toEqual([])
    }
    const legalBarrel = [
      "import { computeRowModel } from './pipeline.js'\nexport { computeRowModel }",
      "export { buildFlat } from './group.js'\nexport type { RowModelInput } from './types.js'",
      "import type { RowModelInput, RowModelResult } from './types.js'\nexport type { RowModelInput, RowModelResult }",
    ]
    for (const code of legalBarrel) {
      expect(
        localBarrelImplHits(code),
        `纯桶正例必放（含真实桶 import/export/export type 形态）0 命中：${code}`,
      ).toEqual([])
    }
  })
})
