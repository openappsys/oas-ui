import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const css = readFileSync(resolve(import.meta.dirname, 'fallback.css'), 'utf8')

describe('@oas-ui/theme/fallback.css（未升级态退化壳）', () => {
  it('只作用于未定义元素：所有选择器都必须带 :not(:defined)', () => {
    // 去掉注释后取选择器（到 { 为止）
    const body = css.replace(/\/\*[\s\S]*?\*\//g, '')
    const selectors = [...body.matchAll(/([^{}]+)\{/g)].map((m) => m[1]!.trim())
    expect(selectors.length).toBeGreaterThan(0)
    for (const selector of selectors) {
      expect(selector, `选择器「${selector}」必须限定 :not(:defined)，否则会污染升级后的组件`).toContain(
        ':not(:defined)',
      )
    }
  })

  it('颜色/圆角全部走语义 token，不出现硬编码色值', () => {
    const body = css.replace(/\/\*[\s\S]*?\*\//g, '')
    expect(body).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
    expect(body).not.toMatch(/\brgba?\(/)
    expect(body).not.toMatch(/\bhsl/)
    // 外壳关键 token 必须与组件 :host 同源
    for (const token of ['--oas-color-bg', '--oas-color-border', '--oas-radius-lg', '--oas-color-text-primary']) {
      expect(body, `外壳必须复用 ${token}（与 shadow 内 :host 同源，升级前后不跳变）`).toContain(`var(${token})`)
    }
  })

  it('补齐 hidden 与 borderless 两个属性态（否则 display:block 会盖掉 [hidden]）', () => {
    expect(css).toContain('oas-card:not(:defined)[hidden]')
    expect(css).toMatch(/oas-card:not\(:defined\)\[hidden\][^{]*\{[^}]*display:\s*none/)
    expect(css).toContain('oas-card:not(:defined)[variant="borderless"]')
  })

  it('oas-button 退化壳：默认外壳走 token 且补 hidden（DemoBlock/首页按钮首帧不裸奔）', () => {
    expect(css).toContain('oas-button:not(:defined)')
    expect(css).toMatch(/oas-button:not\(:defined\)\[hidden\][^{]*\{[^}]*display:\s*none/)
    const btnBlock = css.match(/oas-button:not\(:defined\)\s*\{([^}]*)\}/s)?.[1] ?? ''
    for (const token of ['--oas-color-bg', '--oas-color-border', '--oas-radius-md', '--oas-color-text-primary']) {
      expect(btnBlock, `oas-button 外壳必须复用 ${token}（与 shadow 内默认按钮同源）`).toContain(`var(${token})`)
    }
  })
})
