import { afterEach, describe, expect, it } from 'vitest'
import '../basic/button/index.js'
import '../basic/badge/index.js'
import '../basic/divider/index.js'
import '../basic/kbd/index.js'
import '../basic/label/index.js'
import '../basic/link/index.js'
import '../data/code/index.js'
import '../data/timeline/index.js'
import '../data/tree/index.js'
import '../feedback/spin/index.js'
import '../navigation/float-button/index.js'
import '../navigation/pagination/index.js'
import '../navigation/tabs/index.js'
import '../navigation/steps/index.js'
import '../navigation/stepper/index.js'
import '../form/pin-input/index.js'
import '../form/questionnaire/index.js'
import '../form/rate/index.js'
import '../form/swatch/index.js'
import '../form/switch/index.js'
import '../form/toggle-button/index.js'
import '../form/toggle-group/index.js'
import '../basic/space/index.js'

/** 已内建 normalizeSize / normalizeSizeStrict 的组件：锁定缩写与全称等价（防回归） */
describe('size 别名等价存量组件锁定（normalizeSize 系列已等价）', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  const mountTag = (tag: string, size: string): HTMLElement => {
    const el = document.createElement(tag)
    el.setAttribute('size', size)
    document.body.appendChild(el)
    return el
  }

  it('宿主 data-size 写归一全称的组件：sm/md/lg 与 small/medium/large 同值', () => {
    const tags = [
      'oas-tree',
      'oas-toggle-group',
      'oas-toggle-button',
      'oas-pagination',
      'oas-float-button',
      'oas-swatch',
      'oas-pin-input',
    ]
    // 注：oas-pin-input 写内层 .container，下面单独断言
    for (const tag of tags.filter((t) => t !== 'oas-pin-input')) {
      const sm = mountTag(tag, 'sm')
      const lg = mountTag(tag, 'lg')
      expect(sm.getAttribute('data-size'), tag + ' sm').toBe('small')
      expect(lg.getAttribute('data-size'), tag + ' lg').toBe('large')
      sm.remove()
      lg.remove()
    }
    const pin = mountTag('oas-pin-input', 'sm')
    expect(pin.shadowRoot!.querySelector('.container')!.getAttribute('data-size')).toBe('small')
    pin.remove()
  })

  it('内部按钮/部件 class 为归一全称的组件：class 等价', () => {
    const sw = mountTag('oas-switch', 'sm')
    expect(sw.shadowRoot!.querySelector('button')!.className).toBe('small')
    sw.remove()

    const btn = mountTag('oas-button', 'sm')
    expect(btn.shadowRoot!.querySelector('button')!.classList.contains('small')).toBe(true)
    btn.remove()

    const rate = mountTag('oas-rate', 'sm')
    expect(rate.getAttribute('data-size')).toBe('small')
    rate.remove()

    const spin = mountTag('oas-spin', 'sm')
    expect(spin.shadowRoot!.querySelector('.indicator')!.getAttribute('data-size')).toBe('small')
    spin.remove()

    for (const tag of ['oas-kbd', 'oas-label', 'oas-badge', 'oas-divider']) {
      const el = mountTag(tag, 'sm')
      expect(Boolean(el.shadowRoot!.querySelector('.small')), tag).toBe(true)
      el.remove()
    }

    const link = mountTag('oas-link', 'sm')
    expect(link.shadowRoot!.querySelector('a')!.className).toContain('small')
    link.remove()

    const code = document.createElement('oas-code')
    code.setAttribute('inline', '')
    code.setAttribute('size', 'sm')
    code.textContent = 'const a = 1'
    document.body.appendChild(code)
    expect(code.shadowRoot!.querySelector('.inline')!.className).toContain('small')
    code.remove()
  })

  it('oas-tabs / oas-steps / oas-stepper / oas-questionnaire 档位修饰类等价', () => {
    for (const [tag, prefix] of [
      ['oas-tabs', 'oas-tabs--small'],
      ['oas-steps', 'oas-steps--small'],
      ['oas-stepper', 'oas-stepper--small'],
      ['oas-questionnaire', 'oas-questionnaire--small'],
    ] as const) {
      const el = mountTag(tag, 'sm')
      expect(el.classList.contains(prefix), tag).toBe(true)
      el.remove()
    }
  })

  it('oas-space 与 oas-timeline 内联变量在别名与全称下取值一致', () => {
    const s1 = mountTag('oas-space', 'sm')
    const s2 = mountTag('oas-space', 'small')
    expect(s1.style.getPropertyValue('column-gap')).not.toBe('')
    expect(s1.style.getPropertyValue('column-gap')).toBe(s2.style.getPropertyValue('column-gap'))
    s1.remove()
    s2.remove()

    const t1 = mountTag('oas-timeline', 'sm')
    const t2 = mountTag('oas-timeline', 'small')
    expect(t1.style.getPropertyValue('--oas-timeline-dot-size')).not.toBe('')
    expect(t1.style.getPropertyValue('--oas-timeline-dot-size')).toBe(
      t2.style.getPropertyValue('--oas-timeline-dot-size'),
    )
    t1.remove()
    t2.remove()
  })
})
