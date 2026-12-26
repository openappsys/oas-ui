import { describe, it, expect } from 'vitest'
import { normalizeSize, normalizeSizeStrict, normalizeShortSize, ALL_SIZES, THREE_SIZES, type OasSize } from './size.js'

describe('shared/size normalizeSize：别名映射 + 档位校验 + 非法回落', () => {
  it('别名 sm/md/lg 自动映射全称，不告警语义（isValid=true）', () => {
    expect(normalizeSize('sm', ALL_SIZES, 'medium')).toBe('small')
    expect(normalizeSize('md', ALL_SIZES, 'medium')).toBe('medium')
    expect(normalizeSize('lg', ALL_SIZES, 'medium')).toBe('large')
    expect(normalizeSizeStrict('sm', THREE_SIZES, 'medium').isValid).toBe(true)
  })

  it('全称直通；输出恒为全称', () => {
    expect(normalizeSize('xs', ALL_SIZES, 'medium')).toBe('xs')
    expect(normalizeSize('small', ALL_SIZES, 'medium')).toBe('small')
    expect(normalizeSize('medium', ALL_SIZES, 'medium')).toBe('medium')
    expect(normalizeSize('large', ALL_SIZES, 'medium')).toBe('large')
    expect(normalizeSize('xl', ALL_SIZES, 'medium')).toBe('xl')
  })

  it('档位子集校验：allowed 之外的合法全称也回落', () => {
    // 三档组件不接受 xs/xl
    expect(normalizeSize('xs', THREE_SIZES, 'medium')).toBe('medium')
    expect(normalizeSize('xl', THREE_SIZES, 'medium')).toBe('medium')
    expect(normalizeSizeStrict('xs', THREE_SIZES, 'medium')).toEqual({ value: 'medium', isValid: false })
  })

  it('真非法值回落 fallback 且 isValid=false', () => {
    expect(normalizeSize('huge', ALL_SIZES, 'medium')).toBe('medium')
    expect(normalizeSize('', ALL_SIZES, 'medium')).toBe('medium')
    expect(normalizeSizeStrict('huge', ALL_SIZES, 'medium')).toEqual({ value: 'medium', isValid: false })
  })

  it('fallback 本身是合法输入（isValid=true，不告警）', () => {
    expect(normalizeSizeStrict('medium', THREE_SIZES, 'medium')).toEqual({ value: 'medium', isValid: true })
  })

  it('返回值恒为 allowed 子集成员（类型层面 T 保持收窄）', () => {
    const sizes: readonly OasSize[] = THREE_SIZES
    for (const s of sizes) {
      const v = normalizeSize(s, THREE_SIZES, 'medium')
      expect(THREE_SIZES).toContain(v)
    }
  })
})

describe('normalizeSize fallback 自定义回落词表（组级空串 / 混合词表原值）', () => {
  it('fallback 为空串：合法别名归全称，非法/空/越界值回落空串', () => {
    expect(normalizeSize('sm', THREE_SIZES, '')).toBe('small')
    expect(normalizeSize('md', THREE_SIZES, '')).toBe('medium')
    expect(normalizeSize('lg', THREE_SIZES, '')).toBe('large')
    expect(normalizeSize('huge', THREE_SIZES, '')).toBe('')
    expect(normalizeSize('', THREE_SIZES, '')).toBe('')
    expect(normalizeSize('xs', THREE_SIZES, '')).toBe('')
  })

  it('fallback 为任意字符串（如尺寸原值）：合法档位归全称，非档位原值原样返回', () => {
    expect(normalizeSize('sm', THREE_SIZES, '512px')).toBe('small')
    expect(normalizeSize('lg', THREE_SIZES, '40%')).toBe('large')
    expect(normalizeSize('512px', THREE_SIZES, '512px')).toBe('512px')
    expect(normalizeSize('40%', THREE_SIZES, '40%')).toBe('40%')
  })

  it('fallback 为 T 成员时返回类型仍收窄到 allowed 档位集', () => {
    const v: (typeof THREE_SIZES)[number] = normalizeSize('sm', THREE_SIZES, 'medium')
    expect(v).toBe('small')
  })
})

describe('normalizeShortSize：内部缩写词表归一', () => {
  it('sm/md/lg 与 small/medium/large 互认输出缩写键，其余回落 fallback', () => {
    expect(normalizeShortSize('sm', 'md')).toBe('sm')
    expect(normalizeShortSize('small', 'md')).toBe('sm')
    expect(normalizeShortSize('md', 'lg')).toBe('md')
    expect(normalizeShortSize('medium', 'lg')).toBe('md')
    expect(normalizeShortSize('lg', 'md')).toBe('lg')
    expect(normalizeShortSize('large', 'md')).toBe('lg')
    expect(normalizeShortSize('full', 'full')).toBe('full')
    expect(normalizeShortSize('huge', 'md')).toBe('md')
    expect(normalizeShortSize('', '')).toBe('')
  })
})
