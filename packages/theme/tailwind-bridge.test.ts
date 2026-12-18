import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Tailwind v4 `@theme reference inline` token 桥静态校验（零依赖，不引入 tailwindcss 编译器）：
 * - 映射值全部指向 `index.css` 中真实存在的 `--oas-*` token（含暗色/高对比变体）；
 * - 零硬编码色值：每个声明值都是单一 `var(--oas-*)` 引用；
 * - `@theme reference inline` 指令与声明块静态语法自洽（花括号配平、键唯一、命名空间合法）；
 * - 任务要求的高频语义槽（颜色 / 圆角 / 间距 / 字号）齐全；
 * - 包 `exports` 与 `files` 同步暴露 `./tailwind.css`（否则发布后子路径不可解析）。
 */
const themeCss = readFileSync(join(import.meta.dirname, 'index.css'), 'utf8')
const bridgeCss = readFileSync(join(import.meta.dirname, 'tailwind.css'), 'utf8')
const pkg = JSON.parse(readFileSync(join(import.meta.dirname, 'package.json'), 'utf8'))

/** 去掉块注释（保留换行便于定位） */
function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, ' '))
}

/** index.css 中定义的全部 `--oas-*` 变量名（light / dark / high-contrast 合并） */
function definedTokens(css: string): Set<string> {
  return new Set([...stripComments(css).matchAll(/(--oas-[a-z0-9_-]+)\s*:/g)].map((m) => m[1]!))
}

/** 取 `@theme ... {` 块的指令头与块体（不支持嵌套花括号，本文件无嵌套） */
function themeBlock(css: string): { head: string; body: string } {
  const clean = stripComments(css)
  const open = clean.indexOf('{')
  const close = clean.lastIndexOf('}')
  expect(open, '缺少 @theme 块起始花括号').toBeGreaterThan(-1)
  expect(close, '缺少 @theme 块结束花括号').toBeGreaterThan(open)
  return {
    head: clean.slice(0, open).trim(),
    body: clean.slice(open + 1, close),
  }
}

const tokens = definedTokens(themeCss)
const { head, body } = themeBlock(bridgeCss)

/** 块体里的声明行（逐行 `--key: value;`） */
function declarations(blockBody: string): { key: string; value: string; raw: string }[] {
  return blockBody
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .map((raw) => {
      const m = /^(--[a-z0-9-]+)\s*:\s*([^;]+);$/.exec(raw)
      expect(m, `声明行格式非法：${raw}`).not.toBeNull()
      return { key: m![1]!, value: m![2]!.trim(), raw }
    })
}

const decls = declarations(body)

describe('@oas-ui/theme/tailwind.css（Tailwind v4 token 桥）', () => {
  it('使用 @theme reference inline 指令且花括号配平', () => {
    expect(head).toBe('@theme reference inline')
    const clean = stripComments(bridgeCss)
    const opens = (clean.match(/\{/g) ?? []).length
    const closes = (clean.match(/\}/g) ?? []).length
    expect(opens).toBe(1)
    expect(closes).toBe(1)
    // 块外边只剩首尾空白（不夹带额外规则，避免与 reference 语义混杂）
    expect(clean.slice(0, clean.indexOf('{')).trim()).toBe('@theme reference inline')
    expect(clean.slice(clean.lastIndexOf('}') + 1).trim()).toBe('')
  })

  it('每个 var(--oas-*) 引用的 token 都在 index.css 中真实存在', () => {
    const refs = decls.flatMap((d) => [...d.value.matchAll(/var\((--oas-[a-z0-9_-]+)\)/g)].map((m) => m[1]!))
    expect(refs.length).toBe(decls.length)
    const missing = refs.filter((name) => !tokens.has(name))
    expect(missing, `引用了不存在的 token：${missing.join(', ')}`).toEqual([])
  })

  it('零硬编码色值：每个声明值恰为单一 var(--oas-*) 引用', () => {
    const clean = stripComments(bridgeCss)
    expect(clean).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
    expect(clean).not.toMatch(/\brgba?\(/)
    expect(clean).not.toMatch(/\bhsla?\(/)
    expect(clean).not.toMatch(/\b(?:oklch|oklab|lab|lch)\(/)
    for (const d of decls) {
      expect(d.value, `${d.key} 的值必须是单一 var(--oas-*) 引用：${d.value}`).toMatch(/^var\(--oas-[a-z0-9_-]+\)$/)
    }
  })

  it('键唯一且命名空间属于 Tailwind v4 主题命名空间', () => {
    const keys = decls.map((d) => d.key)
    expect(new Set(keys).size).toBe(keys.length)
    const allowed = /^--(?:color|radius|spacing|text)-[a-z0-9-]+$/
    const bad = keys.filter((k) => !allowed.test(k))
    expect(bad, `未知主题命名空间：${bad.join(', ')}`).toEqual([])
  })

  it('高频语义槽齐全（颜色 / 圆角 / 间距 / 字号）', () => {
    const keys = new Set(decls.map((d) => d.key))
    const required = [
      '--color-primary',
      '--color-primary-hover',
      '--color-on-primary',
      '--color-bg',
      '--color-surface',
      '--color-bg-hover',
      '--color-text-primary',
      '--color-text-secondary',
      '--color-text-disabled',
      '--color-border',
      '--color-success',
      '--color-warning',
      '--color-danger',
      '--color-info',
      '--radius-xs',
      '--radius-sm',
      '--radius-md',
      '--radius-lg',
      '--radius-xl',
      '--spacing-1',
      '--spacing-2',
      '--spacing-3',
      '--spacing-4',
      '--spacing-5',
      '--spacing-6',
      '--spacing-8',
      '--text-xs',
      '--text-sm',
      '--text-md',
      '--text-lg',
      '--text-xl',
    ]
    const missing = required.filter((k) => !keys.has(k))
    expect(missing, `缺少语义槽：${missing.join(', ')}`).toEqual([])
  })

  it('间距数值档像素严格对齐 Tailwind 标准（防同名后缀错位）', () => {
    // index.css 里的 --oas-space-* 像素字面量
    const spacePx = new Map<string, number>()
    for (const m of stripComments(themeCss).matchAll(/(--oas-space-[0-9]+(?:_[0-9]+)?)\s*:\s*([0-9.]+)px\s*;/g)) {
      if (!spacePx.has(m[1]!)) spacePx.set(m[1]!, Number(m[2]!))
    }
    expect(spacePx.size, 'index.css 应可解析出 --oas-space-* 像素档').toBeGreaterThan(0)

    // Tailwind 数值间距档 1..6 / 8 的标准像素
    const expected: Record<string, number> = { '1': 4, '2': 8, '3': 12, '4': 16, '5': 20, '6': 24, '8': 32 }
    const spacingDecls = decls.filter((d) => d.key.startsWith('--spacing-'))
    expect(spacingDecls.map((d) => d.key).sort()).toEqual(
      Object.keys(expected)
        .map((n) => `--spacing-${n}`)
        .sort(),
    )
    for (const d of spacingDecls) {
      const n = /^--spacing-(\d+)$/.exec(d.key)?.[1]
      expect(n, `间距键须为数值档：${d.key}`).toBeTruthy()
      const token = /^var\((--oas-space-[a-z0-9_]+)\)$/.exec(d.value)?.[1]
      expect(token, `${d.key} 必须引用 --oas-space-* token`).toBeTruthy()
      const px = spacePx.get(token!)
      expect(px, `${d.key} → ${token} 在 index.css 中无 px 字面量`).toBeTypeOf('number')
      expect(px, `${d.key} 解析为 ${px}px，Tailwind 标准应为 ${expected[n!]}px`).toBe(expected[n!])
    }
  })

  it('package.json 的 exports 与 files 同步暴露 tailwind.css', () => {
    expect(pkg.exports['./tailwind.css']).toBe('./tailwind.css')
    expect(pkg.files).toContain('tailwind.css')
  })
})
