import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { componentSidebar, enComponentSidebar } from './docs/.vitepress/sidebar.js'
import type { DefaultTheme } from 'vitepress'

/** 组件查找口径：统一用 URL slug（英文组件名），不随中文 label 改写 */
function slug(item: DefaultTheme.SidebarItem): string {
  const link = item.link ?? ''
  const match = link.match(/\/components\/([^/#?]+)/)
  if (!match) throw new Error(`组件 sidebar 缺少 /components/<slug> 链接: ${link}`)
  return match[1]!
}

describe('docs 组件导航排序', () => {
  it('中文 sidebar 保留分组，且每组内按组件 slug 字母排序', () => {
    expect(componentSidebar.length).toBeGreaterThan(1)
    for (const group of componentSidebar) {
      const slugs = (group.items ?? []).map(slug)
      expect(slugs, `分组「${group.text}」应组内字母排序`).toEqual([...slugs].sort((a, b) => a.localeCompare(b, 'en')))
    }
  })

  it('英文 sidebar 与中文 sidebar 保持同一组件顺序', () => {
    expect(enComponentSidebar.map((g) => (g.items ?? []).map(slug))).toEqual(
      componentSidebar.map((g) => (g.items ?? []).map(slug)),
    )
  })

  it('中文总览页每个分组与 sidebar 完整同源同序（含 FormItem/FormList 锚点补充）', () => {
    const content = readFileSync(resolve(import.meta.dirname, './docs/components/index.md'), 'utf8')
    const sections = content.split(/^## .+$/m).slice(1)
    expect(sections.length).toBe(componentSidebar.length)
    const formExtras = ['/components/form#栅格表单布局', '/components/form#动态字段组-form-list']
    const omitted = new Set(['/components/message-actions', '/components/prompt-input', '/components/tool-call'])
    sections.forEach((section, index) => {
      const actual = [...section.matchAll(/\]\((\/components\/[^)\s]+)\)/g)].map((m) => m[1])
      const expected = (componentSidebar[index]!.items ?? [])
        .filter((item) => !omitted.has(item.link!))
        .flatMap((item) => (item.link === '/components/form' ? [item.link!, ...formExtras] : [item.link!]))
      expect(actual, `中文总览「${componentSidebar[index]!.text}」应与 sidebar 完整同源同序`).toEqual(expected)
    })
  })

  it('英文总览页每个分组与英文 sidebar 完整同源同序（含 FormItem/FormList 锚点补充）', () => {
    const content = readFileSync(resolve(import.meta.dirname, './docs/en/components/index.md'), 'utf8')
    const sections = content.split(/^## .+$/m).slice(1)
    expect(sections.length).toBe(enComponentSidebar.length)
    const formExtras = ['/en/components/form#grid-form-layout', '/en/components/form#dynamic-field-group-form-list']
    const omitted = new Set([
      '/en/components/message-actions',
      '/en/components/prompt-input',
      '/en/components/tool-call',
    ])
    sections.forEach((section, index) => {
      const actual = [...section.matchAll(/\]\((\/en\/components\/[^)\s]+)\)/g)].map((m) => m[1])
      const expected = (enComponentSidebar[index]!.items ?? [])
        .filter((item) => !omitted.has(item.link!))
        .flatMap((item) => (item.link === '/en/components/form' ? [item.link!, ...formExtras] : [item.link!]))
      expect(actual, `英文总览「${enComponentSidebar[index]!.text}」应与 sidebar 完整同源同序`).toEqual(expected)
    })
  })

  it('llms.txt 组件分组与 sidebar 精确同序（防止生成器解析源码字面量产生漂移）', () => {
    const content = readFileSync(resolve(import.meta.dirname, './docs/public/llms.txt'), 'utf8')
    const sections = new Map(
      content
        .split(/^## /m)
        .slice(1)
        .map((section) => [section.split('\n', 1)[0]!, section]),
    )
    for (const group of componentSidebar) {
      const section = sections.get(group.text!)
      if (!section) throw new Error(`llms.txt 缺少组件分组「${group.text}」`)
      const actual = [...section.matchAll(/\]\(https:\/\/oas-ui\.dev(\/components\/[^)\s]+)\)/g)].map((m) => m[1])
      const expected = (group.items ?? []).map((item) => item.link!)
      expect(actual, `llms.txt「${group.text}」应与 sidebar 精确同序`).toEqual(expected)
    }
  })
})

describe('文档导航分组（心智分组）', () => {
  it('每个组件页恰好出现在一个分组里（纯归位：不重复、不遗漏）', () => {
    const pages = readdirSync(resolve(import.meta.dirname, './docs/components'))
      .filter((f) => f.endsWith('.md') && f !== 'index.md')
      .map((f) => `/components/${f.replace(/\.md$/, '')}`)
      .sort()
    const links = componentSidebar.flatMap((group) => (group.items ?? []).map((item) => item.link!))
    expect(new Set(links).size, '同一组件不得同时出现在两个分组').toBe(links.length)
    expect([...links].sort()).toEqual(pages)
  })

  it('浮层原语收拢在「浮层组件」，反馈 / 导航不再重复持有', () => {
    const byGroup = new Map(componentSidebar.map((g) => [g.text, (g.items ?? []).map((i) => i.link!)]))
    const overlayPrimitives = [
      '/components/context-menu',
      '/components/dropdown',
      '/components/hover-card',
      '/components/popconfirm',
      '/components/popover',
      '/components/tooltip',
    ]
    expect(byGroup.get('浮层组件')).toEqual(overlayPrimitives)
    for (const group of ['反馈组件', '导航组件']) {
      for (const link of overlayPrimitives) {
        expect(byGroup.get(group), `「${group}」不应再含 ${link}`).not.toContain(link)
      }
    }
  })

  it('表单三段拆分：录入 / 选中与调节 / 表单编排之间无遗漏（并集 = 原表单组）', () => {
    const formGroups = ['录入组件', '选中与调节', '表单编排']
    const byGroup = new Map(componentSidebar.map((g) => [g.text, (g.items ?? []).map((i) => i.link!)]))
    const union = formGroups.flatMap((g) => byGroup.get(g) ?? [])
    expect(new Set(union).size).toBe(union.length)
    expect(union).toContain('/components/input')
    expect(union).toContain('/components/switch')
    expect(union).toContain('/components/form')
    // 旧「表单组件」组已不存在
    expect(byGroup.has('表单组件')).toBe(false)
  })

  it('动效入口是独立指南页：指南区链接 /guide/motion，tokens 页只留索引', () => {
    // 侧栏入口：指南区与「设计 Token」并列（config.ts 的指南条目是唯一来源）
    const cfg = readFileSync(resolve(import.meta.dirname, './docs/.vitepress/config.ts'), 'utf8')
    expect(cfg).toMatch(/text:\s*'动效',\s*link:\s*'\/guide\/motion'/)
    expect(cfg).toMatch(/text:\s*'Motion',\s*link:\s*'\/en\/guide\/motion'/)
    // 组件分组只装组件（资源入口不得混进来）
    for (const group of componentSidebar) {
      for (const item of group.items ?? []) expect(item.link).toMatch(/^\/components\//)
    }
    // 专题页存在且承载四个 token + 减弱动效约定
    const zh = readFileSync(resolve(import.meta.dirname, './docs/guide/motion.md'), 'utf8')
    const en = readFileSync(resolve(import.meta.dirname, './docs/en/guide/motion.md'), 'utf8')
    expect(zh).toMatch(/^## 减弱动效$/m)
    expect(en).toMatch(/^## Reduced motion$/m)
    for (const token of ['--oas-transition-fast', '--oas-transition-base', '--oas-ease-out', '--oas-ease-in-out']) {
      expect(zh, `zh 动效页缺 ${token}`).toContain(token)
      expect(en, `en 动效页缺 ${token}`).toContain(token)
    }
    // tokens 页回到索引形态：不再重复动效专题节，但索引行与页脚指向指南页
    const tokensZh = readFileSync(resolve(import.meta.dirname, './docs/guide/tokens.md'), 'utf8')
    const tokensEn = readFileSync(resolve(import.meta.dirname, './docs/en/guide/tokens.md'), 'utf8')
    expect(tokensZh).not.toMatch(/^## 动效$/m)
    expect(tokensEn).not.toMatch(/^## Motion$/m)
    expect(tokensZh).toContain('/guide/motion')
    expect(tokensEn).toContain('/en/guide/motion')
  })

  it('英文侧栏显示名唯一（同文撞名必须显式区分）', () => {
    const labels = enComponentSidebar.flatMap((group) => (group.items ?? []).map((item) => item.text as string))
    const dup = labels.filter((label, i) => labels.indexOf(label) !== i)
    expect(dup, `英文侧栏出现同文条目：${[...new Set(dup)].join(' / ')}`).toEqual([])
    // 已知撞名对：status-bar（移动端顶部占位）与 statusbar（桌面底栏）都派生为 "StatusBar"
    const byHref = new Map(
      enComponentSidebar.flatMap((g) => (g.items ?? []).map((i) => [i.link as string, i.text as string])),
    )
    expect(byHref.get('/en/components/status-bar')).toBe('StatusBar (Mobile)')
    expect(byHref.get('/en/components/statusbar')).toBe('StatusBar')
  })

  it('顶栏只放一级分类：不含动效专题入口（动效仅在指南区侧栏）', () => {
    const cfg = readFileSync(resolve(import.meta.dirname, './docs/.vitepress/config.ts'), 'utf8')
    // 指南区侧栏入口保留且唯一（专题页的正确位置）
    const zhCount = (cfg.match(/text:\s*'动效',\s*link:\s*'\/guide\/motion'/g) ?? []).length
    const enCount = (cfg.match(/text:\s*'Motion',\s*link:\s*'\/en\/guide\/motion'/g) ?? []).length
    expect(zhCount, '中文动效入口应只出现在指南区侧栏').toBe(1)
    expect(enCount, '英文动效入口应只出现在指南区侧栏').toBe(1)
    // 顶栏 nav（zh 顶层 + en locale 各一）：只放一级分类与外部链接，不放专题页
    const navs = [...cfg.matchAll(/nav:\s*\[([\s\S]*?)\n\s*\],/g)].map((m) => m[1]!)
    expect(navs.length, '应能解析出 zh/en 两个 nav 块').toBe(2)
    const [zhNav, enNav] = navs
    expect(zhNav, '中文顶栏不应含动效专题入口').not.toContain('/guide/motion')
    expect(enNav, '英文顶栏不应含动效专题入口').not.toContain('/en/guide/motion')
    // 一级分类入口仍在（撤销动效项不连带误删）
    for (const text of ["text: '指南'", "text: '设计 Token'"]) expect(zhNav).toContain(text)
    for (const text of ["text: 'Guide'", "text: 'Tokens'"]) expect(enNav).toContain(text)
  })
})
