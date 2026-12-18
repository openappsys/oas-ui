import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it, expect } from 'vitest'
import { isImeKeyEvent, type ImeKeyEventLike } from './ime.js'

describe('@oas-ui/core ime', () => {
  it('isComposing: true 判定为组合态', () => {
    expect(isImeKeyEvent({ isComposing: true })).toBe(true)
  })

  it('isComposing: false 但 keyCode 229（旧引擎组合态标记）同样判定为组合态', () => {
    expect(isImeKeyEvent({ isComposing: false, keyCode: 229 })).toBe(true)
    expect(isImeKeyEvent({ keyCode: 229 })).toBe(true)
  })

  it('普通按键不判定为组合态', () => {
    expect(isImeKeyEvent({ isComposing: false, keyCode: 13 })).toBe(false)
    expect(isImeKeyEvent(new KeyboardEvent('keydown', { key: 'Enter' }))).toBe(false)
  })

  it('InputEvent 实例同样适用（组合态 / 普通输入）', () => {
    const composing = new InputEvent('input', { isComposing: true, bubbles: true })
    const plain = new InputEvent('input', { bubbles: true })
    expect(isImeKeyEvent(composing)).toBe(true)
    expect(isImeKeyEvent(plain)).toBe(false)
  })

  it('空字段对象 / undefined 字段安全返回 false', () => {
    expect(isImeKeyEvent({})).toBe(false)
    const empty: ImeKeyEventLike = { isComposing: undefined, keyCode: undefined }
    expect(isImeKeyEvent(empty)).toBe(false)
  })
})

const UI_SRC = resolve(dirname(fileURLToPath(import.meta.url)), '../../ui/src')

function collectProductionTs(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...collectProductionTs(full))
    else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts')) out.push(full)
  }
  return out
}

describe('@oas-ui/core ime 全仓归一守卫', () => {
  const files = collectProductionTs(UI_SRC)

  it('packages/ui/src 生产源码不得重复定义私有 function isComposing(', () => {
    const hits = files.flatMap((file) =>
      readFileSync(file, 'utf8')
        .split('\n')
        .flatMap((line, i) => (/\bfunction\s+isComposing\s*\(/.test(line) ? [`${file}:${i + 1}`] : [])),
    )
    expect(hits, 'IME 组合态判定统一走 @oas-ui/core 的 isImeKeyEvent').toEqual([])
  })

  it('packages/ui/src 生产源码不得散落 keyCode === 229 判定', () => {
    const hits = files.flatMap((file) =>
      readFileSync(file, 'utf8')
        .split('\n')
        .flatMap((line, i) => (/keyCode\s*===?\s*229\b/.test(line) ? [`${file}:${i + 1}`] : [])),
    )
    expect(hits, 'keyCode 229 兜底只允许存在于 @oas-ui/core 的 isImeKeyEvent').toEqual([])
  })

  it('packages/ui/src 生产源码经 @oas-ui/core/ime 导入 isImeKeyEvent', () => {
    const hits = files.filter((file) => readFileSync(file, 'utf8').includes("from '@oas-ui/core/ime'"))
    expect(hits.length, '至少应有生产组件统一从 @oas-ui/core/ime 导入').toBeGreaterThan(0)
  })
})
