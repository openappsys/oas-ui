import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const srcRoot = resolve(here, '..')

/** 解析 import './xxx/.../index.js'（或 '../xxx/.../index.js'）返回相对路径清单（去掉 ./ 与 ../ 前缀与 /index.js 后缀） */
function parseComponentImports(text: string): string[] {
  const out: string[] = []
  for (const m of text.matchAll(/import '\.\.?\/([^']+?)\/index\.js'/g)) {
    const p = m[1]!
    // 跳过包级副作用（@oas-ui/i18n 不含 /index.js 前缀匹配，不会进来）
    if (p.startsWith('@')) continue
    out.push(p)
  }
  return out
}

/** 基座：框架级两件（config-provider/app，每族都 import，幂等守卫防重复注册） */
const BASE_MODULES = ['framework/config-provider', 'framework/app']
/** theme-editor 自按需收窄后仅 framework 族内联；其余族禁止内联（CDN 消费方经 framework 族或 @oas-ui/ui/framework/theme-editor 子路径显式引入） */
const FRAME_ONLY_MODULE = 'framework/theme-editor'

/** 族文件 → 源码顶层目录（源码目录 = 文档站语义组，单一权威） */
const FAMILY_DIR: Record<string, string> = {
  basic: 'basic',
  layout: 'layout',
  form: 'form',
  feedback: 'feedback',
  navigation: 'navigation',
  data: 'data',
  conversation: 'conversation',
  workbench: 'workbench',
  commerce: 'commerce',
  framework: 'framework',
  overlay: 'overlay',
}

const FAMILY_FILES = Object.keys(FAMILY_DIR)

describe('CDN 按需打包：全族注册文件覆盖全量注册表', () => {
  // 全量注册表 = src/index.ts 的组件 import 清单（每个组件目录一个 index.js 入口）
  const indexText = readFileSync(resolve(srcRoot, 'index.ts'), 'utf8')
  const all = parseComponentImports(indexText)

  it('src/index.ts 全量清单可解析且按顶层目录对齐各族', () => {
    // 187 = 164 已有组件 + commerce 族九件（price / submit-bar / goods-action / coupon / sku /
    //       address / invoice / ecard / category）+ form 族四件（number-keyboard / code-button /
    //       image-picker / image-cropper）+ 移动端与工具组件批 8 件（layout 2 / feedback 2 / data 2 / overlay 2）
    //       + schema-form（form 族）+ 问卷填写端两件（matrix / rank，form 族）
    // 189 = 187 + time-select（commerce 族）+ drag（overlay 族），电商可捞件批
    // 190 = 189 + array-table（form 族，schema-form V2 批 1 行内编辑表格容器）
    // 193 = 190 + cart / order-card / product-card（commerce 族，交易链路批）
    // 194 = 193 + filter（commerce 族，电商扩容首波）
    // 195 = 194 + goods-list（commerce 族，电商扩容首波）
    // 199 = 195 + search-bar / logistics / order-list / member-card（commerce 族，电商扩容二波轻量四件）
    // 200 = 199 + citation（conversation 族，引用标注）
    // 201 = 200 + map（data 族，数据地图 choropleth）
    // 202 = 201 + sidenav（navigation 族，站点导航链接树）
    expect(all.length, '全量注册表组件数').toBe(202)
    const tops = new Set(all.map((p) => p.split('/')[0]))
    expect(tops).toEqual(new Set(Object.values(FAMILY_DIR)))
    // 每个顶层目录的全部组件都在 index.ts 全量清单里
    for (const dir of Object.values(FAMILY_DIR)) {
      const dirComps = all.filter((p) => p.startsWith(`${dir}/`))
      const EXPECTED_PER_DIR: Record<string, number> = {
        basic: 12,
        layout: 11,
        workbench: 5,
        // form 45 = 44 + array-table（schema-form V2 批 1）
        form: 45,
        feedback: 26,
        // navigation 24 = 23 + sidenav（站点导航链接树）
        navigation: 24,
        // data 44 = 42 + rolling-text / barrage（移动端与工具组件批）
        // data 45 = 44 + map（数据地图 choropleth）
        data: 45,
        // 9 = 8 + citation（引用标注）
        conversation: 9,
        // commerce 15 = 14 + goods-list（电商扩容首波）；19 = 15 + 二波轻量四件
        commerce: 19,
        framework: 3,
        overlay: 3,
      }
      expect(dirComps.length, `${dir} 族注册组件数`).toBe(EXPECTED_PER_DIR[dir])
      // 无空目录；framework 目录 = 基座两件 + theme-editor（族内唯一），其余目录不含基座
      if (dir === 'framework') {
        expect(BASE_MODULES.every((b) => dirComps.includes(b))).toBe(true)
        expect(dirComps.includes(FRAME_ONLY_MODULE)).toBe(true)
      } else {
        expect(BASE_MODULES.some((b) => b.startsWith(`${dir}/`))).toBe(false)
        expect(dirComps.includes(FRAME_ONLY_MODULE)).toBe(false)
      }
    }
  })

  it('每个族文件 import 的组件与其源码顶层目录一一对应（framework 族 = 基座两件 + theme-editor）', () => {
    for (const fam of FAMILY_FILES) {
      const dir = FAMILY_DIR[fam]!
      const text = readFileSync(resolve(here, `${fam}.ts`), 'utf8')
      const comps = parseComponentImports(text)

      // 族文件只 import 自己目录的组件 + 基座两件 + theme-editor（仅 framework 族）
      for (const p of comps) {
        const inOwnDir = p.startsWith(`${dir}/`)
        const isBase = BASE_MODULES.includes(p)
        const isFrameOnly = fam === 'framework' && p === FRAME_ONLY_MODULE
        expect(inOwnDir || isBase || isFrameOnly, `${fam}.ts 误 import ${p}`).toBe(true)
      }
      // 该目录全量组件都在族文件里（framework 目录的三件 = 基座两件 + theme-editor，均为自身族内容）
      const allComps = parseComponentImports(readFileSync(resolve(srcRoot, 'index.ts'), 'utf8'))
      const dirComps = allComps.filter((p) => p.startsWith(`${dir}/`))
      for (const c of dirComps) {
        expect(comps.includes(c), `${fam}.ts 缺少 ${c}`).toBe(true)
      }
      // 族文件不 import 别的目录组件（基座两件除外；framework/theme-editor 属 framework 目录不算目录外）
      const extra = comps.filter((p) => !p.startsWith(`${dir}/`) && !BASE_MODULES.includes(p))
      expect(extra, `${fam}.ts import 了目录外组件`).toEqual([])
    }
  })

  it('基座两件在每族都 import（多族并用靠幂等守卫防重注册）', () => {
    for (const fam of FAMILY_FILES) {
      const text = readFileSync(resolve(here, `${fam}.ts`), 'utf8')
      const comps = parseComponentImports(text)
      for (const b of BASE_MODULES) {
        expect(comps.includes(b), `${fam}.ts 缺少基座 ${b}`).toBe(true)
      }
      // @oas-ui/i18n registry 注入（translator）也应存在；默认文案由各组件入口按家族切片注册
      expect(text).toContain("import '@oas-ui/i18n/registry'")
    }
  })

  it('theme-editor 按需收窄：仅 framework 族内联，其余族一律不得内联', () => {
    for (const fam of FAMILY_FILES) {
      const text = readFileSync(resolve(here, `${fam}.ts`), 'utf8')
      if (fam === 'framework') {
        expect(parseComponentImports(text).includes(FRAME_ONLY_MODULE), 'framework.ts 应内联 theme-editor').toBe(true)
      } else {
        expect(
          parseComponentImports(text).includes(FRAME_ONLY_MODULE),
          `${fam}.ts 不得内联 theme-editor（按需，经 framework 族或子路径显式引入）`,
        ).toBe(false)
      }
    }
  })

  it('每个族入口与全量入口都静态注册内置图标集（CDN 开箱即用；防被 treeshake 摇掉）', () => {
    // 全量入口
    expect(readFileSync(resolve(srcRoot, 'index.ts'), 'utf8')).toContain("import '@oas-ui/icons/register'")
    // 每个族入口（CDN 族包内置图标同样开箱即用）
    for (const fam of FAMILY_FILES) {
      const text = readFileSync(resolve(here, `${fam}.ts`), 'utf8')
      expect(text, `${fam}.ts 应 import '@oas-ui/icons/register'`).toContain("import '@oas-ui/icons/register'")
    }
  })

  it('全族并集 = 全量注册表，无重复无遗漏', () => {
    const union = new Map<string, number>()
    for (const fam of FAMILY_FILES) {
      const text = readFileSync(resolve(here, `${fam}.ts`), 'utf8')
      for (const p of parseComponentImports(text)) {
        union.set(p, (union.get(p) ?? 0) + 1)
      }
    }
    // 每个组件（非基座）恰好出现在一个族文件；基座两件每族各出现一次，theme-editor 仅 framework 族 1 次
    for (const c of all) {
      const count = union.get(c) ?? 0
      if (BASE_MODULES.includes(c)) {
        expect(count, `${c} 基座应每族都 import`).toBe(FAMILY_FILES.length)
      } else {
        expect(count, `${c} 应恰好在一个族文件`).toBe(1)
      }
    }
    // 无遗漏：族文件 import 集合 == index.ts 全量集合（并集不超全集）
    expect(new Set(union.keys())).toEqual(new Set(all))
  })
})
