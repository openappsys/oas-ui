import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { setLocale } from '@oas-ui/i18n'
import en from '@oas-ui/i18n/en'
import '@oas-ui/i18n'
import { OASTag } from './index.js'

import { readShadowStyleText } from '@oas-ui/core/styles'
function mount(attrs: Record<string, string> = {}, slot = '标签'): OASTag {
  const el = new OASTag()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  el.textContent = slot
  document.body.appendChild(el)
  return el
}

function root(el: OASTag): HTMLElement {
  return el.shadowRoot!.querySelector<HTMLElement>('.tag')!
}

describe('OASTag', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('默认渲染：type default、size medium、含 slot', async () => {
    const el = mount({}, '进行中')
    const r = root(el)
    await Promise.resolve()
    expect(r.classList.contains('default')).toBe(true)
    expect(r.classList.contains('medium')).toBe(true)
    expect(el.textContent).toContain('进行中')
    expect(r.querySelectorAll('slot').length).toBe(1)
  })

  it('type/size/round 属性映射到 class', () => {
    const el = mount({ type: 'success', size: 'small', round: '' })
    const r = root(el)
    expect(r.classList.contains('success')).toBe(true)
    expect(r.classList.contains('small')).toBe(true)
    expect(r.classList.contains('round')).toBe(true)
  })

  it('size 缩写别名互认：md/lg 等价 medium/large 且不告警（shared/size）', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const el = mount({ size: 'md' })
    expect(root(el).classList.contains('medium')).toBe(true)
    el.setAttribute('size', 'lg')
    expect(root(el).classList.contains('large')).toBe(true)
    expect(warn).not.toHaveBeenCalled()
    warn.mockRestore()
  })

  it('size 五档：xs/small/medium/large/xl 均反映到 class', () => {
    for (const s of ['xs', 'small', 'medium', 'large', 'xl'] as const) {
      const el = mount({ size: s })
      expect(root(el).classList.contains(s)).toBe(true)
      el.remove()
    }
  })

  it('size 非法值回落 medium 且 dev 下 console.warn 一次', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const el = mount({ size: 'huge' })
    expect(root(el).classList.contains('medium')).toBe(true)
    expect(root(el).classList.contains('huge')).toBe(false)
    el.setAttribute('size', 'huge')
    expect(warn).toHaveBeenCalledTimes(1)
    warn.mockRestore()
    el.remove()
  })

  it('默认关闭按钮 hidden（不可交互/不入 a11y 树）；closable 时显示', () => {
    const el = mount({})
    const btn = root(el).querySelector('button')
    expect(btn!.hidden).toBe(true)
    el.setAttribute('closable', '')
    expect(root(el).querySelector('button')!.hidden).toBe(false)
    expect(root(el).querySelector('button')!.getAttribute('aria-label')).toBe('关闭')
  })

  it('点关闭派发 oas-close（bubbles + composed + cancelable），组件自动移除', () => {
    const el = mount({ closable: '' })
    let detail: unknown
    let fired = 0
    el.addEventListener('oas-close', (e: Event) => {
      fired++
      detail = e
    })
    root(el).querySelector('button')!.click()
    expect(fired).toBe(1)
    expect((detail as CustomEvent).bubbles).toBe(true)
    expect((detail as CustomEvent).composed).toBe(true)
    expect((detail as CustomEvent).cancelable).toBe(true)
    expect(el.isConnected).toBe(false)
  })

  it('宿主 preventDefault 后组件不移除', () => {
    const el = mount({ closable: '' })
    el.addEventListener('oas-close', (e: Event) => e.preventDefault())
    root(el).querySelector('button')!.click()
    expect(el.isConnected).toBe(true)
  })

  it('属性变化增量更新：切换 type 不重建内部节点引用', () => {
    const el = mount({ type: 'primary' })
    const r = root(el)
    el.setAttribute('type', 'danger')
    el.setAttribute('round', '')
    expect(root(el)).toBe(r)
    expect(r.classList.contains('danger')).toBe(true)
    expect(r.classList.contains('round')).toBe(true)
  })

  it('locale：关闭按钮 aria-label 随 setLocale 切换', () => {
    const el = mount({ closable: '' })
    const btn = root(el).querySelector('button')!
    expect(btn.getAttribute('aria-label')).toBe('关闭')

    setLocale(en)
    expect(btn.getAttribute('aria-label')).toBe('Close')

    setLocale('zh-CN')
    expect(btn.getAttribute('aria-label')).toBe('关闭')
  })

  it('chip 布尔 → class 含 chip', () => {
    const el = mount({ chip: '' })
    expect(root(el).classList.contains('chip')).toBe(true)
  })

  it('clickable → 宿主 role=button + tabindex=0，可聚焦可点', () => {
    const el = mount({ clickable: '' })
    expect(root(el).classList.contains('clickable')).toBe(true)
    expect(el.getAttribute('role')).toBe('button')
    expect(el.getAttribute('tabindex')).toBe('0')
  })

  it('点击整签派发 oas-click（bubbles + composed）', () => {
    const el = mount({ clickable: '' })
    let fired = 0
    let detail: unknown
    el.addEventListener('oas-click', (e: Event) => {
      fired++
      detail = e
    })
    el.click()
    expect(fired).toBe(1)
    expect((detail as CustomEvent).bubbles).toBe(true)
    expect((detail as CustomEvent).composed).toBe(true)
  })

  it('clickable + Enter/Space 键盘触发 oas-click', () => {
    const el = mount({ clickable: '' })
    let fired = 0
    el.addEventListener('oas-click', () => fired++)
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(fired).toBe(1)
    fired = 0
    el.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }))
    expect(fired).toBe(1)
  })

  it('clickable + closable：点关闭只触发 oas-close，不触发 oas-click', () => {
    const el = mount({ clickable: '', closable: '' })
    let closeFired = 0
    let clickFired = 0
    el.addEventListener('oas-close', () => closeFired++)
    el.addEventListener('oas-click', () => clickFired++)
    root(el).querySelector('button')!.click()
    expect(closeFired).toBe(1)
    expect(clickFired).toBe(0)
  })

  it('disabled：不派发 oas-click、aria-disabled、去 tabindex、视觉禁用 class', () => {
    const el = mount({ clickable: '', disabled: '' })
    let fired = 0
    el.addEventListener('oas-click', () => fired++)
    el.click()
    expect(fired).toBe(0)
    expect(el.getAttribute('aria-disabled')).toBe('true')
    expect(el.hasAttribute('tabindex')).toBe(false)
    expect(root(el).classList.contains('disabled')).toBe(true)
  })

  it('disabled：点关闭不派发 oas-close、组件不移除、按钮 disabled', () => {
    const el = mount({ closable: '', disabled: '' })
    const btn = root(el).querySelector('button')!
    expect(btn.disabled).toBe(true)
    let fired = 0
    el.addEventListener('oas-close', () => fired++)
    btn.click()
    expect(fired).toBe(0)
    expect(el.isConnected).toBe(true)
  })

  it('chip + disabled 边界：不可点不可关', () => {
    const el = mount({ chip: '', clickable: '', closable: '', disabled: '' })
    let clickFired = 0
    let closeFired = 0
    el.addEventListener('oas-click', () => clickFired++)
    el.addEventListener('oas-close', () => closeFired++)
    el.click()
    root(el).querySelector('button')!.click()
    expect(clickFired).toBe(0)
    expect(closeFired).toBe(0)
    expect(el.isConnected).toBe(true)
  })

  describe('真水合（hydrate 接管 SSR 快照）', () => {
    /** 用组件自身 template() 产快照内容（保证与客户端渲染结构严格一致），前置指纹 meta */
    function snapshotWith(el: OASTag, fingerprintTag: string): string {
      const template = (el as unknown as { template(): string }).template()
      return `<meta data-oas-ssr="${fingerprintTag}" data-oas-ssr-v="1">${template}`
    }

    it('指纹匹配 + 结构完整：跳过重建、DOM 引用保持、事件已绑定（含 host 级 click/keydown）、指纹移除', () => {
      const el = new OASTag()
      el.setAttribute('clickable', '')
      el.setAttribute('closable', '')
      el.shadowRoot!.innerHTML = snapshotWith(el, 'oas-tag')
      const tagEl = el.shadowRoot!.querySelector('.tag')!
      const closeBtn = el.shadowRoot!.querySelector('button')!
      el.textContent = '标签'
      document.body.appendChild(el)

      // 真水合：.tag 与关闭按钮是同一对象（未重建）
      expect(el.shadowRoot!.querySelector('.tag')).toBe(tagEl)
      expect(el.shadowRoot!.querySelector('button')).toBe(closeBtn)
      expect(el.shadowRoot!.querySelector('meta[data-oas-ssr]')).toBeNull()

      // host 级 click 已绑定：整签点击派发 oas-click
      let clickFired = 0
      el.addEventListener('oas-click', () => clickFired++)
      el.click()
      expect(clickFired).toBe(1)

      // 关闭按钮事件已绑定：派发 oas-close 并自动移除
      let closeFired = 0
      el.addEventListener('oas-close', () => closeFired++)
      closeBtn.click()
      expect(closeFired).toBe(1)
      expect(el.isConnected).toBe(false)
    })

    it('指纹 tag 不匹配：回退 render() 重建', () => {
      const el = new OASTag()
      el.shadowRoot!.innerHTML = snapshotWith(el, 'oas-button')
      const pre = el.shadowRoot!.querySelector('.tag')
      document.body.appendChild(el)

      expect(el.shadowRoot!.querySelector('.tag')).not.toBe(pre)
      expect(el.shadowRoot!.querySelector('meta[data-oas-ssr]')).toBeNull()
      el.remove()
    })
  })

  describe('checkable / checked 可选中', () => {
    it('点击切换 checked 并派发 oas-change（detail { checked }），aria-pressed 同步', () => {
      const el = mount({ checkable: '' })
      let fired = 0
      let detail: unknown
      el.addEventListener('oas-change', (e: Event) => {
        fired++
        detail = (e as CustomEvent).detail
      })
      expect(el.getAttribute('role')).toBe('button')
      expect(el.getAttribute('tabindex')).toBe('0')
      expect(el.getAttribute('aria-pressed')).toBe('false')

      el.click()
      expect(fired).toBe(1)
      expect(detail).toEqual({ checked: true })
      expect(el.hasAttribute('checked')).toBe(true)
      expect(el.getAttribute('aria-pressed')).toBe('true')
      expect(root(el).classList.contains('checked')).toBe(true)

      el.click()
      expect(fired).toBe(2)
      expect(detail).toEqual({ checked: false })
      expect(el.hasAttribute('checked')).toBe(false)
      expect(el.getAttribute('aria-pressed')).toBe('false')
      expect(root(el).classList.contains('checked')).toBe(false)
    })

    it('Enter / Space 键盘切换 checked（同点击流程）', () => {
      const el = mount({ checkable: '' })
      let fired = 0
      let detail: unknown
      el.addEventListener('oas-change', (e: Event) => {
        fired++
        detail = (e as CustomEvent).detail
      })
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      expect(fired).toBe(1)
      expect(detail).toEqual({ checked: true })
      el.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }))
      expect(fired).toBe(2)
      expect(detail).toEqual({ checked: false })
    })

    it('disabled：不可切换、不派发 oas-change、去 tabindex、aria-pressed 同步 false', () => {
      const el = mount({ checkable: '', disabled: '', checked: '' })
      let fired = 0
      el.addEventListener('oas-change', () => fired++)
      el.click()
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      expect(fired).toBe(0)
      expect(el.hasAttribute('checked')).toBe(true)
      expect(el.hasAttribute('tabindex')).toBe(false)
      expect(el.getAttribute('aria-pressed')).toBe('true')
      expect(el.getAttribute('aria-disabled')).toBe('true')
    })

    it('非 checkable：不残留 role/tabindex/aria-pressed；移除 checkable 后清理', () => {
      const el = mount({ checkable: '', checked: '' })
      expect(el.getAttribute('aria-pressed')).toBe('true')
      el.removeAttribute('checkable')
      expect(el.hasAttribute('role')).toBe(false)
      expect(el.hasAttribute('tabindex')).toBe(false)
      expect(el.hasAttribute('aria-pressed')).toBe(false)
      expect(root(el).classList.contains('checked')).toBe(false)
    })

    it('checkable 与 closable 互斥：checkable 时关闭按钮隐藏、不派发 oas-close', () => {
      const el = mount({ checkable: '', closable: '' })
      const btn = root(el).querySelector('button')!
      expect(btn.hidden).toBe(true)
      let closeFired = 0
      el.addEventListener('oas-close', () => closeFired++)
      btn.click()
      expect(closeFired).toBe(0)
      expect(el.isConnected).toBe(true)
    })

    it('checkable 接管整签点击：同时不再派发 oas-click', () => {
      const el = mount({ checkable: '', clickable: '' })
      let clickFired = 0
      let changeFired = 0
      el.addEventListener('oas-click', () => clickFired++)
      el.addEventListener('oas-change', () => changeFired++)
      el.click()
      expect(clickFired).toBe(0)
      expect(changeFired).toBe(1)
    })
  })

  describe('variant 形态 / color 自定义色', () => {
    it('variant 三种形态 class：outlined / filled / solid（与 type class 并存）', () => {
      for (const v of ['outlined', 'filled', 'solid'] as const) {
        const el = mount({ variant: v, type: 'success' })
        const r = root(el)
        expect(r.classList.contains(v), `variant=${v} 应有 ${v} class`).toBe(true)
        expect(r.classList.contains('success')).toBe(true)
        el.remove()
      }
    })

    it('variant 非法值缺省兼容：不加形态 class、保持类型默认渲染', () => {
      const el = mount({ variant: 'bogus', type: 'success' })
      const r = root(el)
      expect(r.classList.contains('outlined')).toBe(false)
      expect(r.classList.contains('filled')).toBe(false)
      expect(r.classList.contains('solid')).toBe(false)
      expect(r.classList.contains('success')).toBe(true)
    })

    it('color 注入 --oas-tag-color（含 filled 深色文字变体），缺省 variant 按 filled 渲染', () => {
      const el = mount({ color: '#7c3aed', type: 'primary' })
      const r = root(el)
      expect(r.style.getPropertyValue('--oas-tag-color')).toBe('#7c3aed')
      // hex 自定义色 deep 档：主题感知混合（light fallback 72% 掺黑压深；dark 由主题 token 提亮）
      expect(r.style.getPropertyValue('--oas-tag-color-deep')).toBe(
        'color-mix(in srgb, #7c3aed var(--oas-deep-mix, 72%), var(--oas-deep-sink, black))',
      )
      expect(r.classList.contains('filled')).toBe(true)
      expect(r.classList.contains('primary')).toBe(true)
    })

    it('显式 variant 优先于 color 的缺省 filled 推断', () => {
      const el = mount({ color: '#7c3aed', variant: 'solid' })
      const r = root(el)
      expect(r.style.getPropertyValue('--oas-tag-color')).toBe('#7c3aed')
      expect(r.classList.contains('solid')).toBe(true)
      expect(r.classList.contains('filled')).toBe(false)
    })

    it('移除 color 后清理内联变量', () => {
      const el = mount({ color: '#7c3aed' })
      const r = root(el)
      expect(r.style.getPropertyValue('--oas-tag-color')).toBe('#7c3aed')
      el.removeAttribute('color')
      expect(r.style.getPropertyValue('--oas-tag-color')).toBe('')
      expect(r.classList.contains('filled')).toBe(false)
    })

    it('variant 底色/文字走文字安全档（感知对比度回归）：solid 底色、filled/outlined 文字优先 deep 档', () => {
      const el = mount({})
      const css = readShadowStyleText(el.shadowRoot!)
      // solid 实底：底色优先 --oas-tag-color-deep（预设名 = -text 档 / hex = 72% 掺黑），白字才达标
      const solid = css.match(/\.tag\.solid\s*{[^}]*}/)![0]!
      expect(solid).toContain('background: var(--oas-tag-color-deep, var(--tag-color-deep,')
      expect(solid).toContain('color: var(--oas-color-text-on-primary)')
      // filled 浅底：文字优先 deep 档（type 规则的 --tag-color-deep 即 -text token）
      const filled = css.match(/\.tag\.filled\s*{[^}]*}/)![0]!
      expect(filled).toContain('color: var(--oas-tag-color-deep, var(--tag-color-deep,')
      // outlined 描边：文字（非边框）优先 deep 档
      const outlined = css.match(/\.tag\.outlined\s*{[^}]*}/)![0]!
      expect(outlined).toContain('color: var(--oas-tag-color-deep, var(--tag-color-deep,')
    })
  })

  describe('icon / href / max-width', () => {
    /** 与「真水合」describe 同构的快照构建器（本 describe 内自用） */
    function snapshotWith(el: OASTag, fingerprintTag: string): string {
      const template = (el as unknown as { template(): string }).template()
      return `<meta data-oas-ssr="${fingerprintTag}" data-oas-ssr-v="1">${template}`
    }

    it('icon 属性：默认插槽前渲染 <oas-icon name>，非法图标名隐藏', () => {
      const el = mount({ icon: 'star' }, '精选')
      const iconSpan = root(el).querySelector<HTMLElement>('.icon')
      expect(iconSpan!.hidden).toBe(false)
      const oasIcon = iconSpan!.querySelector('oas-icon')
      expect(oasIcon!.getAttribute('name')).toBe('star')
      el.remove()

      const bad = mount({ icon: 'no-such-icon' }, 'x')
      expect(root(bad).querySelector<HTMLElement>('.icon')!.hidden).toBe(true)
      expect(root(bad).querySelector('.icon')!.querySelector('oas-icon')).toBeNull()
      bad.remove()
    })

    it('icon 名称变化时更新 oas-icon name', () => {
      const el = mount({ icon: 'star' }, 'x')
      el.setAttribute('icon', 'check')
      const oasIcon = root(el).querySelector<HTMLElement>('.icon oas-icon')
      expect(oasIcon!.getAttribute('name')).toBe('check')
    })

    it('href：渲染 <a class="tag"> 替代 span，href/target 透传', () => {
      const el = mount({ href: '/guide', target: '_blank' }, '链接')
      const r = root(el)
      expect(r.tagName).toBe('A')
      expect(r.getAttribute('href')).toBe('/guide')
      expect(r.getAttribute('target')).toBe('_blank')
      expect(r.querySelectorAll('slot').length).toBe(1)
    })

    it('href 增删触发 shadow 重建：span ↔ a 切换，节点引用更新', () => {
      const el = mount({ href: '/guide' }, '链接')
      const a = root(el)
      expect(a.tagName).toBe('A')
      el.removeAttribute('href')
      const span = root(el)
      expect(span.tagName).toBe('SPAN')
      expect(span).not.toBe(a)
      el.setAttribute('href', '/x')
      expect(root(el).tagName).toBe('A')
    })

    it('href 形态真水合：a.tag 快照直接接管（不重建），target 透传', () => {
      const el = new OASTag()
      el.setAttribute('href', '/x')
      el.setAttribute('target', '_blank')
      el.shadowRoot!.innerHTML = snapshotWith(el, 'oas-tag')
      const a = el.shadowRoot!.querySelector('a.tag')!
      document.body.appendChild(el)
      expect(el.shadowRoot!.querySelector('a.tag')).toBe(a)
      expect(el.shadowRoot!.querySelector('meta[data-oas-ssr]')).toBeNull()
      expect(el.shadowRoot!.querySelector('a.tag')!.getAttribute('href')).toBe('/x')
      expect(el.shadowRoot!.querySelector('a.tag')!.getAttribute('target')).toBe('_blank')
      el.remove()
    })

    it('href + disabled：a 上 aria-disabled、点击拦截原生跳转', () => {
      const el = mount({ href: '/guide', disabled: '' }, '链接')
      const r = root(el)
      expect(r.getAttribute('aria-disabled')).toBe('true')
      const ev = new MouseEvent('click', { bubbles: true, cancelable: true, composed: true })
      r.dispatchEvent(ev)
      // 事件冒泡到宿主：disabled + 链接形态时 preventDefault 拦截原生跳转
      expect(ev.defaultPrevented).toBe(true)
    })

    it('max-width：应用到 .content（truncate class + inline max-width），缺省不启用省略', () => {
      const el = mount({ 'max-width': '120px' }, '超长文本')
      const content = root(el).querySelector<HTMLElement>('.content')
      expect(content!.style.maxWidth).toBe('120px')
      expect(content!.classList.contains('truncate')).toBe(true)
      el.remove()

      const plain = mount({}, '普通')
      const c2 = root(plain).querySelector<HTMLElement>('.content')
      expect(c2!.style.maxWidth).toBe('')
      expect(c2!.classList.contains('truncate')).toBe(false)
    })
  })

  describe('dot / processing 状态点', () => {
    it('dot：渲染 .dot 圆点且可见，移除后隐藏', () => {
      const el = mount({ dot: '' })
      const dot = root(el).querySelector<HTMLElement>('.dot')
      expect(dot!.hidden).toBe(false)
      expect(dot!.getAttribute('aria-hidden')).toBe('true')
      el.removeAttribute('dot')
      expect(root(el).querySelector<HTMLElement>('.dot')!.hidden).toBe(true)
    })

    it('processing：隐含 dot（无 dot 属性也显示），.tag 带 processing class', () => {
      const el = mount({ processing: '' })
      const r = root(el)
      expect(r.classList.contains('processing')).toBe(true)
      expect(r.querySelector<HTMLElement>('.dot')!.hidden).toBe(false)
    })

    it('processing 动画 CSS：@keyframes 脉冲 + prefers-reduced-motion 停用', () => {
      const el = mount({ processing: '' })
      const css = readShadowStyleText(el.shadowRoot!)
      expect(css).toContain('@keyframes oas-tag-pulse')
      expect(css).toContain('animation')
      expect(css).toContain('prefers-reduced-motion')
      el.remove()
    })

    it('dot/processing 进入 observedAttributes', () => {
      expect(OASTag.observedAttributes).toContain('dot')
      expect(OASTag.observedAttributes).toContain('processing')
    })
  })

  describe('hit / strong / multiline', () => {
    it('hit/strong 映射 class', () => {
      const el = mount({ hit: '', strong: '' })
      const r = root(el)
      expect(r.classList.contains('hit')).toBe(true)
      expect(r.classList.contains('strong')).toBe(true)
      expect(OASTag.observedAttributes).toContain('hit')
      expect(OASTag.observedAttributes).toContain('strong')
      el.remove()
    })

    it('multiline：class 生效且 .content 不截断（无 truncate、无 inline max-width）', () => {
      const el = mount({ multiline: '' })
      const r = root(el)
      const content = r.querySelector<HTMLElement>('.content')
      expect(r.classList.contains('multiline')).toBe(true)
      expect(content!.classList.contains('truncate')).toBe(false)
      expect(content!.style.maxWidth).toBe('')
    })

    it('multiline 与 max-width 同设：不省略但 max-width 仍约束盒宽（换行真实发生）', () => {
      const el = mount({ multiline: '', 'max-width': '100px' })
      const content = root(el).querySelector<HTMLElement>('.content')
      expect(content!.classList.contains('truncate')).toBe(false)
      expect(content!.style.maxWidth).toBe('100px')
    })

    it('移除 multiline 后恢复 max-width 省略行为', () => {
      const el = mount({ multiline: '', 'max-width': '100px' })
      el.removeAttribute('multiline')
      const content = root(el).querySelector<HTMLElement>('.content')
      expect(content!.classList.contains('truncate')).toBe(true)
      expect(content!.style.maxWidth).toBe('100px')
    })

    it('multiline 进入 observedAttributes', () => {
      expect(OASTag.observedAttributes).toContain('multiline')
    })
  })

  describe('color 预设名', () => {
    it('color="magenta" 解析为 --oas-preset-magenta 变量（deep 走 -text 文字安全档），缺省按 filled 渲染', () => {
      const el = mount({ color: 'magenta' })
      const r = root(el)
      expect(r.style.getPropertyValue('--oas-tag-color')).toBe('var(--oas-preset-magenta)')
      expect(r.style.getPropertyValue('--oas-tag-color-deep')).toBe('var(--oas-preset-magenta-text)')
      expect(r.classList.contains('filled')).toBe(true)
    })

    it('全部预设名均可解析到对应 token', () => {
      const presets = [
        'magenta',
        'red',
        'volcano',
        'orange',
        'gold',
        'lime',
        'green',
        'cyan',
        'blue',
        'geekblue',
        'purple',
      ]
      for (const name of presets) {
        const el = mount({ color: name })
        expect(root(el).style.getPropertyValue('--oas-tag-color'), `preset=${name}`).toBe(`var(--oas-preset-${name})`)
        el.remove()
      }
    })

    it('非法预设名按普通 CSS 色值处理（现状逻辑不变）', () => {
      const el = mount({ color: '#7c3aed' })
      expect(root(el).style.getPropertyValue('--oas-tag-color')).toBe('#7c3aed')
      el.remove()
    })

    it('显式 variant 优先于预设名缺省 filled 推断', () => {
      const el = mount({ color: 'blue', variant: 'solid' })
      const r = root(el)
      expect(r.style.getPropertyValue('--oas-tag-color')).toBe('var(--oas-preset-blue)')
      expect(r.classList.contains('solid')).toBe(true)
      expect(r.classList.contains('filled')).toBe(false)
    })
  })

  describe('键盘删除（a11y）', () => {
    it('closable 时 Backspace/Delete 触发 oas-close 并自动移除（与点 × 相同流程）', () => {
      for (const key of ['Backspace', 'Delete']) {
        const el = mount({ closable: '' })
        let fired = 0
        let cancelable = false
        el.addEventListener('oas-close', (e: Event) => {
          fired++
          cancelable = (e as CustomEvent).cancelable
        })
        el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
        expect(fired, `key=${key}`).toBe(1)
        expect(cancelable).toBe(true)
        expect(el.isConnected).toBe(false)
      }
    })

    it('Backspace preventDefault 可阻止移除（cancelable）', () => {
      const el = mount({ closable: '' })
      el.addEventListener('oas-close', (e: Event) => e.preventDefault())
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true }))
      expect(el.isConnected).toBe(true)
    })

    it('非 closable 或 disabled 时 Backspace 不触发关闭', () => {
      const plain = mount({})
      let fired = 0
      plain.addEventListener('oas-close', () => fired++)
      plain.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true }))
      expect(fired).toBe(0)
      plain.remove()

      const disabled = mount({ closable: '', disabled: '' })
      disabled.addEventListener('oas-close', () => fired++)
      disabled.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }))
      expect(fired).toBe(0)
      expect(disabled.isConnected).toBe(true)
    })
  })

  describe('close-icon / close-label 自定义关闭', () => {
    it('close-label 覆盖关闭按钮 aria-label；移除后回退 locale「关闭」', () => {
      const el = mount({ closable: '' })
      const btn = root(el).querySelector('button')!
      expect(btn.getAttribute('aria-label')).toBe('关闭')
      el.setAttribute('close-label', '移除标签「测试」')
      expect(btn.getAttribute('aria-label')).toBe('移除标签「测试」')
      el.removeAttribute('close-label')
      expect(btn.getAttribute('aria-label')).toBe('关闭')
    })

    it('close-icon 替换默认 × svg 为 oas-icon（名称跟随变化）；移除后还原默认 svg', () => {
      const el = mount({ closable: '' })
      const btn = root(el).querySelector('button')!
      const iconWrap = btn.querySelector<HTMLElement>('.close-icon')
      expect(iconWrap!.querySelectorAll('svg').length).toBe(1)
      el.setAttribute('close-icon', 'trash')
      expect(iconWrap!.querySelector('svg')).toBeNull()
      expect(iconWrap!.querySelector('oas-icon')!.getAttribute('name')).toBe('trash')
      el.setAttribute('close-icon', 'minus')
      expect(iconWrap!.querySelector('oas-icon')!.getAttribute('name')).toBe('minus')
      el.removeAttribute('close-icon')
      expect(iconWrap!.querySelector('oas-icon')).toBeNull()
      expect(iconWrap!.querySelectorAll('svg').length).toBe(1)
    })

    it('close-icon 非法图标名：保持默认 svg', () => {
      const el = mount({ closable: '', 'close-icon': 'no-such-icon' })
      const iconWrap = root(el).querySelector('button')!.querySelector<HTMLElement>('.close-icon')!
      expect(iconWrap.querySelectorAll('svg').length).toBe(1)
      expect(iconWrap.querySelector('oas-icon')).toBeNull()
    })

    it('close-icon / close-label 进入 observedAttributes', () => {
      expect(OASTag.observedAttributes).toContain('close-icon')
      expect(OASTag.observedAttributes).toContain('close-label')
    })
  })

  describe('loading 异步关闭', () => {
    it('loading：关闭按钮显示 spinner、禁用、aria-busy、loading class；移除后恢复', () => {
      const el = mount({ closable: '' })
      const btn = root(el).querySelector('button')!
      const spinner = btn.querySelector<HTMLElement>('.spinner')
      expect(spinner!.hidden).toBe(true)
      expect(btn.disabled).toBe(false)
      el.setAttribute('loading', '')
      expect(spinner!.hidden).toBe(false)
      expect(btn.disabled).toBe(true)
      expect(btn.getAttribute('aria-busy')).toBe('true')
      expect(btn.classList.contains('loading')).toBe(true)
      el.removeAttribute('loading')
      expect(spinner!.hidden).toBe(true)
      expect(btn.disabled).toBe(false)
      expect(btn.hasAttribute('aria-busy')).toBe(false)
      expect(btn.classList.contains('loading')).toBe(false)
    })

    it('loading CSS：spinner 旋转动画 + 原关闭图标 visibility 隐藏（不并排）', () => {
      const el = mount({ closable: '', loading: '' })
      const css = readShadowStyleText(el.shadowRoot!)
      expect(css).toContain('@keyframes oas-tag-spin')
      expect(css).toContain('button.loading .close-icon')
      expect(css).toContain('visibility: hidden')
      expect(css).toContain('prefers-reduced-motion')
      el.remove()
    })

    it('loading 时点关闭不派发 oas-close、不移除', () => {
      const el = mount({ closable: '', loading: '' })
      let fired = 0
      el.addEventListener('oas-close', () => fired++)
      root(el).querySelector('button')!.click()
      expect(fired).toBe(0)
      expect(el.isConnected).toBe(true)
    })

    it('loading 时 Backspace/Delete 不触发关闭', () => {
      const el = mount({ closable: '', loading: '' })
      let fired = 0
      el.addEventListener('oas-close', () => fired++)
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }))
      expect(fired).toBe(0)
      expect(el.isConnected).toBe(true)
    })

    it('oas-close detail.done()：异步完成后退出 loading（配合 preventDefault 不自动移除）', () => {
      const el = mount({ closable: '' })
      let done: (() => void) | undefined
      el.addEventListener('oas-close', (e: Event) => {
        e.preventDefault()
        el.setAttribute('loading', '')
        done = (e as CustomEvent<{ done: () => void }>).detail.done
      })
      root(el).querySelector('button')!.click()
      expect(el.hasAttribute('loading')).toBe(true)
      // loading 期间再点被拦截
      root(el).querySelector('button')!.click()
      expect(el.isConnected).toBe(true)
      done!()
      expect(el.hasAttribute('loading')).toBe(false)
      el.remove()
    })

    it('done() 幂等：多次调用不抛错、不重复处理', () => {
      const el = mount({ closable: '' })
      let done: (() => void) | undefined
      el.addEventListener('oas-close', (e: Event) => {
        e.preventDefault()
        el.setAttribute('loading', '')
        done = (e as CustomEvent<{ done: () => void }>).detail.done
      })
      root(el).querySelector('button')!.click()
      done!()
      expect(() => {
        done!()
        done!()
      }).not.toThrow()
      expect(el.hasAttribute('loading')).toBe(false)
      el.remove()
    })

    it('无 preventDefault 时 done() 不影响默认移除（普通关闭路径不变）', () => {
      const el = mount({ closable: '' })
      el.addEventListener('oas-close', (e: Event) => {
        ;(e as CustomEvent<{ done: () => void }>).detail.done()
      })
      root(el).querySelector('button')!.click()
      expect(el.isConnected).toBe(false)
    })

    it('loading 进入 observedAttributes', () => {
      expect(OASTag.observedAttributes).toContain('loading')
    })
  })

  describe('checkable 选中勾选图标', () => {
    it('checkable + checked：文字前渲染 √（默认 check），未选中/取消后隐藏', () => {
      const el = mount({ checkable: '' })
      const checkEl = root(el).querySelector<HTMLElement>('.checked-icon')
      expect(checkEl!.hidden).toBe(true)
      el.click()
      expect(checkEl!.hidden).toBe(false)
      expect(checkEl!.querySelector('oas-icon')!.getAttribute('name')).toBe('check')
      el.click()
      expect(checkEl!.hidden).toBe(true)
    })

    it('checked-icon 自定义勾选图标名（如 star）', () => {
      const el = mount({ checkable: '', checked: '', 'checked-icon': 'star' })
      const oasIcon = root(el).querySelector<HTMLElement>('.checked-icon oas-icon')
      expect(oasIcon!.getAttribute('name')).toBe('star')
    })

    it('checked-icon 非法名：隐藏勾选图标', () => {
      const el = mount({ checkable: '', checked: '', 'checked-icon': 'no-such-icon' })
      expect(root(el).querySelector<HTMLElement>('.checked-icon')!.hidden).toBe(true)
      expect(root(el).querySelector('.checked-icon oas-icon')).toBeNull()
    })

    it('非 checkable：checked 存在也不渲染勾选图标', () => {
      const el = mount({ checked: '' })
      expect(root(el).querySelector<HTMLElement>('.checked-icon')!.hidden).toBe(true)
    })

    it('checked-icon 进入 observedAttributes', () => {
      expect(OASTag.observedAttributes).toContain('checked-icon')
    })
  })

  describe('icon-end 尾部图标', () => {
    it('默认隐藏；icon-end 属性渲染文字尾部 oas-icon；非法名隐藏', () => {
      const plain = mount({}, '标签')
      const plainEl = root(plain).querySelector<HTMLElement>('.icon-end')
      expect(plainEl!.hidden).toBe(true)
      plain.remove()

      const ok = mount({ 'icon-end': 'star' }, '标签')
      const wrap = root(ok).querySelector<HTMLElement>('.icon-end')!
      expect(wrap.hidden).toBe(false)
      const oasIcon = wrap.querySelector('oas-icon')
      expect(oasIcon!.getAttribute('name')).toBe('star')
      ok.remove()

      const bad = mount({ 'icon-end': 'no-such-icon' }, 'x')
      expect(root(bad).querySelector<HTMLElement>('.icon-end')!.hidden).toBe(true)
      expect(root(bad).querySelector('.icon-end oas-icon')).toBeNull()
      bad.remove()
    })

    it('icon-end 位于内容与关闭按钮之间（DOM 顺序：content → icon-end → button）', () => {
      const el = mount({ 'icon-end': 'star', closable: '' }, '标签')
      const content = root(el).querySelector<HTMLElement>('.content')!
      const tail = content.nextElementSibling!
      expect(tail.classList.contains('icon-end')).toBe(true)
      expect(tail.nextElementSibling!.tagName).toBe('BUTTON')
    })

    it('图标名变化更新 oas-icon name；移除属性后还原隐藏', () => {
      const el = mount({ 'icon-end': 'star' }, 'x')
      const wrap = root(el).querySelector<HTMLElement>('.icon-end')!
      el.setAttribute('icon-end', 'mail')
      expect(wrap.querySelector('oas-icon')!.getAttribute('name')).toBe('mail')
      el.removeAttribute('icon-end')
      expect(wrap.hidden).toBe(true)
      expect(wrap.querySelector('oas-icon')).toBeNull()
    })

    it('icon 与 icon-end 可并存：头部与尾部图标各自渲染', () => {
      const el = mount({ icon: 'star', 'icon-end': 'arrow-right' }, '标签')
      const head = root(el).querySelector<HTMLElement>('.icon oas-icon')
      const tail = root(el).querySelector<HTMLElement>('.icon-end oas-icon')
      expect(head!.getAttribute('name')).toBe('star')
      expect(tail!.getAttribute('name')).toBe('arrow-right')
    })

    it('icon-end 进入 observedAttributes', () => {
      expect(OASTag.observedAttributes).toContain('icon-end')
    })
  })
})

describe('OASTag 触控目标（coarse pointer 抬升）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('coarse 媒体查询进样式表：clickable/checkable 整签与关闭按钮命中区走 --oas-touch-target-min', () => {
    const el = mount({ clickable: '', checkable: '', closable: '' })
    const css = readShadowStyleText(el.shadowRoot!)
    expect(css).toContain('@media (pointer: coarse)')
    expect(css).toContain('var(--oas-touch-target-min, 44px)')
    // 关闭按钮扩展命中区（::before 伪元素，视觉 × 图标不变大）
    expect(css).toMatch(/button::before/)
    // clickable/checkable 整签最小高度抬升（含 multiline 组合，防多行档 min-height 压回小值）
    expect(css).toMatch(/\.tag\.multiline\.clickable/)
    expect(css).toMatch(/\.tag\.multiline\.checkable/)
  })

  it('触控规则只在 coarse 媒体查询内：fine pointer（PC）样式表零抬升', () => {
    const el = mount({ clickable: '', checkable: '', closable: '' })
    // 剥离注释后再扫（注释里也提到 token，不算样式规则）
    const css = readShadowStyleText(el.shadowRoot!).replace(/\/\*[\s\S]*?\*\//g, '')
    const mediaIdx = css.indexOf('@media (pointer: coarse)')
    expect(mediaIdx).toBeGreaterThan(-1)
    // coarse 块置于样式表末尾：所有触控 token 出现位置都在媒体查询之后（PC 不会命中）
    let idx = -1
    while ((idx = css.indexOf('--oas-touch-target-min', idx + 1)) !== -1) {
      expect(idx).toBeGreaterThan(mediaIdx)
    }
    // 基础 .tag 块仍由固定 height 控制（PC 24px 高度不变）
    expect(css).toMatch(/\.tag\s*\{[^}]*height: var\(--oas-control-height-sm\)/)
  })
})

describe('size 别名等价（tag 头像尺寸变量与主类）', () => {
  const normCss = (s: string): string => s.replace(/\s+/g, ' ').trim()
  const ruleBodyOf = (rawCss: string, target: string): string => {
    const css = rawCss.replace(/\/\*[\s\S]*?\*\//g, '')
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const sels = (m[1] ?? '').split(',').map(normCss)
      if (sels.includes(normCss(target))) return normCss(m[2] ?? '')
    }
    return ''
  }

  it('头像变量 CSS 规则体对 sm/small、lg/large 等价，主类档位一致', () => {
    const el = mount({ size: 'sm' })
    expect(root(el).className).toContain('small')
    const css = readShadowStyleText(el.shadowRoot!)
    const sFull = ruleBodyOf(css, ":host([size='small'])")
    expect(sFull).toContain('--oas-tag-avatar-size')
    expect(ruleBodyOf(css, ":host([size='sm'])")).toBe(sFull)
    const lFull = ruleBodyOf(css, ":host([size='large'])")
    expect(lFull).not.toBe('')
    expect(ruleBodyOf(css, ":host([size='lg'])")).toBe(lFull)
    el.remove()
  })
})
