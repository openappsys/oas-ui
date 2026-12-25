import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { OASSidenav } from './index.js'
import { renderSidenavHtml, sidenavItemsSignature, type SidenavItem } from './render.js'

const ITEMS: SidenavItem[] = [
  {
    label: '指南',
    children: [
      { label: '安装', value: 'install', href: '#install' },
      { label: '主题', value: 'tokens', href: '#tokens', disabled: true },
    ],
  },
  {
    label: '组件',
    value: 'group-components',
    children: [
      {
        label: '数据',
        children: [{ label: '表格', value: 'table', href: '#table' }],
      },
      { label: '按钮', value: 'button', href: '#button' },
    ],
  },
]

function csr(attrs: Record<string, string> = {}): OASSidenav {
  const el = new OASSidenav()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  document.body.appendChild(el)
  return el
}

/** 模拟 SSR 直出：宿主带属性（items/value/expanded 与直出子树一致）+ renderSidenavHtml 产物作子树。
 *  不 append——「升级前后节点同一性」断言必须抓 append 前的引用（appendChild 同步触发升级）。 */
function ssrEl(attrs: Record<string, string> = {}): OASSidenav {
  const el = new OASSidenav()
  const hostAttrs: Record<string, string> = { items: JSON.stringify(ITEMS), ...attrs }
  for (const [k, v] of Object.entries(hostAttrs)) el.setAttribute(k, v)
  el.innerHTML = renderSidenavHtml({
    items: ITEMS,
    value: attrs.value ?? '',
    expanded: attrs.expanded ? (JSON.parse(attrs.expanded) as string[]) : undefined,
    idPrefix: attrs.id ?? 'oas-sidenav',
  })
  return el
}

const groupBtns = (el: OASSidenav) => [...el.querySelectorAll<HTMLButtonElement>('button.oas-sidenav-group-btn')]
const panels = (el: OASSidenav) => [...el.querySelectorAll<HTMLElement>('div.oas-sidenav-panel')]
const links = (el: OASSidenav) => [...el.querySelectorAll<HTMLAnchorElement>('a.oas-sidenav-link')]

describe('OASSidenav（Light-DOM 增强型）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    document.head.querySelectorAll('style[data-oas-sidenav-style]').forEach((s) => s.remove())
  })

  afterEach(() => {
    document.body.innerHTML = ''
    document.head.querySelectorAll('style[data-oas-sidenav-style]').forEach((s) => s.remove())
  })

  it('自定义元素注册（index.ts 副作用）', () => {
    expect(customElements.get('oas-sidenav')).toBe(OASSidenav)
  })

  describe('SSR 原位增强', () => {
    it('接管已有 DOM：节点身份不变、不重建（引用在 appendChild 之前抓取）', () => {
      const el = ssrEl({ id: 'ssr-a', value: 'table', expanded: '["group-components","group-1-0"]' })
      const beforeNav = el.querySelector('nav.oas-sidenav-nav')
      const beforeLink = el.querySelector('a.oas-sidenav-link')
      const beforeBtn = el.querySelector('button.oas-sidenav-group-btn')
      expect(beforeNav, '预置 SSR 子树存在').not.toBeNull()
      document.body.appendChild(el) // connectedCallback 在 appendChild 时同步执行（升级完成点）
      expect(el.querySelector('nav.oas-sidenav-nav')).toBe(beforeNav)
      expect(el.querySelector('a.oas-sidenav-link')).toBe(beforeLink)
      expect(el.querySelector('button.oas-sidenav-group-btn')).toBe(beforeBtn)
      expect(el.classList.contains('is-enhanced')).toBe(true)
    })

    it('样式全局只注入一份；无 JS 直出态没有 inert，升级后收起面板才补 inert', () => {
      const el = ssrEl({ id: 'ssr-b', value: 'table', expanded: '["group-components","group-1-0"]' })
      document.body.appendChild(el)
      const styles = document.querySelectorAll('style[data-oas-sidenav-style]')
      expect(styles.length).toBe(1)
      expect(styles[0]!.getAttribute('data-oas-sidenav-style')).toBe('')
      // 直出 HTML 无 inert；升级后：收起面板（group-0 指南）补 inert
      expect(panels(el).some((p) => p.hasAttribute('inert'))).toBe(true)
      const guidePanel = guideBtnPanel(guideBtns(el)[0]!)
      expect(guidePanel.hasAttribute('inert')).toBe(true)
    })

    it('无宿主 id：SSR 子树带 data-id-prefix → 按该前缀算签名，原位接管且重建后前缀不漂移', () => {
      const el = new OASSidenav()
      el.setAttribute('items', JSON.stringify(ITEMS))
      el.setAttribute('value', 'install')
      el.setAttribute('expanded', '["group-0"]')
      el.innerHTML = renderSidenavHtml({
        items: ITEMS,
        value: 'install',
        expanded: ['group-0'],
        idPrefix: 'custom-ssr-prefix',
      })
      const beforeNav = el.querySelector('nav.oas-sidenav-nav')
      const beforeLink = el.querySelector('a.oas-sidenav-link')
      const beforeBtn = el.querySelector('button.oas-sidenav-group-btn')
      expect(el.hasAttribute('id')).toBe(false)
      expect(beforeBtn!.id.startsWith('custom-ssr-prefix-')).toBe(true)
      document.body.appendChild(el)
      expect(el.querySelector('nav.oas-sidenav-nav')).toBe(beforeNav)
      expect(el.querySelector('a.oas-sidenav-link')).toBe(beforeLink)
      expect(el.querySelector('button.oas-sidenav-group-btn')).toBe(beforeBtn)
      // items 更新重建后前缀仍沿用 SSR 声明值（不漂移到内部 uid）
      el.setAttribute(
        'items',
        JSON.stringify([{ label: '新组', value: 'ng', children: [{ label: '页', value: 'p', href: '#p' }] }]),
      )
      expect(groupBtns(el)[0]!.id.startsWith('custom-ssr-prefix-')).toBe(true)
      expect(el.querySelector('nav.oas-sidenav-nav')!.getAttribute('data-id-prefix')).toBe('custom-ssr-prefix')
    })

    it('expanded 属性缺席：按当前 value 命中叶子的祖先分组播种并回写属性', () => {
      const el = ssrEl({ id: 'ssr-c', value: 'table' })
      document.body.appendChild(el)
      const parsed = JSON.parse(el.getAttribute('expanded') ?? 'null') as string[]
      expect(parsed).toEqual(['group-components', 'group-1-0'])
      // 播种路径的面板展开（无 inert），未命中路径收起（inert）
      const compsPanel = panels(el).find((p) => p.id === 'ssr-c-panel-1')!
      expect(compsPanel.hasAttribute('inert')).toBe(false)
    })
  })

  describe('SSR 数据签名接管（data-items-sig）', () => {
    it('append 前把 items 属性改成 B：签名不符 → 连接时自动重建为 B 的链接', () => {
      const el = ssrEl({ id: 'sig-a' })
      const itemsB = [{ label: '新数据', value: 'new', href: '#new' }]
      el.setAttribute('items', JSON.stringify(itemsB))
      document.body.appendChild(el)
      const rendered = links(el)
      expect(rendered.length).toBe(1)
      expect(rendered[0]!.textContent).toBe('新数据')
      expect(el.querySelector('nav.oas-sidenav-nav')!.getAttribute('data-items-sig')).toBe(
        sidenavItemsSignature(itemsB, 'sig-a'),
      )
    })

    it('断连期间改 items 为 B → 重连按签名重建为 B', () => {
      const el = ssrEl({ id: 'sig-b' })
      document.body.appendChild(el)
      const navA = el.querySelector('nav.oas-sidenav-nav')
      el.remove()
      const itemsB = [{ label: '重连数据', value: 're', href: '#re' }]
      el.setAttribute('items', JSON.stringify(itemsB))
      document.body.appendChild(el)
      expect(el.querySelector('nav.oas-sidenav-nav')).not.toBe(navA)
      expect(el.querySelector('a.oas-sidenav-link')!.textContent).toBe('重连数据')
    })

    it('SSR HTML 生成后 value 不同（items 相同）：保留节点身份，仅 aria-current 原地同步', () => {
      // SSR 串按 value=install 直出；append 前宿主 value 改为 button（值漂移不改数据归属）
      const el = ssrEl({ id: 'sig-c' })
      el.innerHTML = renderSidenavHtml({ items: ITEMS, value: 'install', expanded: ['group-0'], idPrefix: 'sig-c' })
      const nav = el.querySelector('nav.oas-sidenav-nav')!
      const linkInstall = el.querySelector('a[data-value="install"]')!
      const linkButton = el.querySelector('a[data-value="button"]')!
      expect(linkInstall.hasAttribute('aria-current')).toBe(true)
      el.setAttribute('value', 'button')
      document.body.appendChild(el)
      expect(el.querySelector('nav.oas-sidenav-nav')).toBe(nav)
      expect(linkInstall.hasAttribute('aria-current')).toBe(false)
      expect(linkButton.hasAttribute('aria-current')).toBe(true)
    })

    it('同值重写 items attribute：签名一致 → 不重建（节点身份保持）', () => {
      const el = csr({ items: JSON.stringify(ITEMS), id: 'sig-d', expanded: '[]' })
      const nav = el.querySelector('nav.oas-sidenav-nav')!
      const link = el.querySelector('a.oas-sidenav-link')!
      el.setAttribute('items', JSON.stringify(ITEMS))
      expect(el.querySelector('nav.oas-sidenav-nav')).toBe(nav)
      expect(el.querySelector('a.oas-sidenav-link')).toBe(link)
    })
  })

  describe('CSR 空标签', () => {
    it('首次连接自动渲染初版 DOM（与 renderSidenavHtml 同构）', () => {
      const el = csr({ items: JSON.stringify(ITEMS), value: 'button' })
      expect(el.querySelector('nav.oas-sidenav-nav')?.getAttribute('aria-label')).toBe('Site navigation')
      expect(links(el).length).toBe(4)
      const active = el.querySelector('a[aria-current="page"]')!
      expect(active.getAttribute('data-value')).toBe('button')
      // CSR 也注入样式且只一份
      expect(document.querySelectorAll('style[data-oas-sidenav-style]').length).toBe(1)
    })

    it('aria-label 落到 nav（label 属性优先，aria-label 兜底）', () => {
      const el = csr({ items: JSON.stringify(ITEMS), label: '文档导航' })
      expect(el.querySelector('nav.oas-sidenav-nav')!.getAttribute('aria-label')).toBe('文档导航')
      const el2 = csr({ items: JSON.stringify(ITEMS), 'aria-label': '辅助名称' })
      expect(el2.querySelector('nav.oas-sidenav-nav')!.getAttribute('aria-label')).toBe('辅助名称')
    })

    it('多实例 id 不冲突：宿主 id 优先，无 id 时内部唯一前缀兜底', () => {
      const a = csr({ items: JSON.stringify(ITEMS) })
      const b = csr({ items: JSON.stringify(ITEMS) })
      const ida = groupBtns(a)[0]!.id
      const idb = groupBtns(b)[0]!.id
      expect(ida).not.toBe(idb)
      // 各实例 aria-controls 均可解析到自身子树内的面板
      for (const inst of [a, b]) {
        for (const btn of groupBtns(inst)) {
          const panel = inst.querySelector(`#${btn.getAttribute('aria-controls')}`)
          expect(panel?.classList.contains('oas-sidenav-panel'), 'aria-controls 解析到自身面板').toBe(true)
        }
      }
      const named = csr({ items: JSON.stringify(ITEMS), id: 'side-nav-x' })
      expect(groupBtns(named)[0]!.id).toBe('side-nav-x-btn-0')
    })
  })

  describe('分组开合交互', () => {
    it('点击切换 aria-expanded / inert / 回写 expanded 属性 / 派发一次 oas-expand-change', () => {
      const el = csr({ items: JSON.stringify(ITEMS), expanded: '[]' })
      const events: CustomEvent[] = []
      el.addEventListener('oas-expand-change', (e) => events.push(e as CustomEvent))
      const btn = groupBtns(el)[0]!
      expect(btn.getAttribute('aria-expanded')).toBe('false')
      expect(btn.nextElementSibling!.hasAttribute('inert')).toBe(true)
      btn.click()
      expect(btn.getAttribute('aria-expanded')).toBe('true')
      expect(btn.nextElementSibling!.hasAttribute('inert')).toBe(false)
      expect(JSON.parse(el.getAttribute('expanded') ?? '[]')).toEqual(['group-0'])
      expect(events.length).toBe(1)
      expect(events[0]!.detail).toEqual({ expanded: ['group-0'] })
      expect(events[0]!.bubbles).toBe(true)
      expect(events[0]!.composed).toBe(true)
      // 再点一次收起
      btn.click()
      expect(btn.getAttribute('aria-expanded')).toBe('false')
      expect(JSON.parse(el.getAttribute('expanded') ?? '[]')).toEqual([])
      expect(events.length).toBe(2)
      expect(events[1]!.detail).toEqual({ expanded: [] })
    })

    it('禁用分组按钮不切换、不派发事件', () => {
      const items: SidenavItem[] = [{ label: '锁定组', disabled: true, children: [{ label: '页', href: '#x' }] }]
      const el = csr({ items: JSON.stringify(items), expanded: '[]' })
      const events: CustomEvent[] = []
      el.addEventListener('oas-expand-change', (e) => events.push(e as CustomEvent))
      const btn = groupBtns(el)[0]!
      expect(btn.hasAttribute('disabled')).toBe(true)
      btn.click()
      expect(btn.getAttribute('aria-expanded')).toBe('false')
      expect(events.length).toBe(0)
    })

    it('嵌套分组独立开合（group-1-0），父组 key 稳定', () => {
      const el = csr({ items: JSON.stringify(ITEMS), expanded: '["group-components"]' })
      const nested = el.querySelector<HTMLButtonElement>('button[data-group-key="group-1-0"]')!
      nested.click()
      expect(JSON.parse(el.getAttribute('expanded') ?? '[]')).toEqual(['group-components', 'group-1-0'])
    })
  })

  describe('属性增量同步', () => {
    it('程序化 setAttribute("expanded")：原地更新不重建节点、不派发事件', () => {
      const el = csr({ items: JSON.stringify(ITEMS), expanded: '[]' })
      const events: CustomEvent[] = []
      el.addEventListener('oas-expand-change', (e) => events.push(e as CustomEvent))
      const btn = groupBtns(el)[0]!
      const panel = btn.nextElementSibling!
      el.setAttribute('expanded', JSON.stringify(['group-0']))
      expect(btn.getAttribute('aria-expanded')).toBe('true')
      expect(panel.hasAttribute('inert')).toBe(false)
      expect(btn.nextElementSibling).toBe(panel)
      expect(events.length).toBe(0)
      // 移除属性 = 空集合
      el.removeAttribute('expanded')
      expect(btn.getAttribute('aria-expanded')).toBe('false')
    })

    it('value 变化只移动 aria-current（节点身份不变、展开集合不受影响）', () => {
      const el = csr({ items: JSON.stringify(ITEMS), value: 'button', expanded: '["group-components"]' })
      const btn = el.querySelector<HTMLButtonElement>('button[data-group-key="group-components"]')!
      const prevActive = el.querySelector('a[aria-current="page"]')!
      const allLinks = links(el)
      const target = links(el).find((a) => a.getAttribute('data-value') === 'table')!
      el.setAttribute('value', 'table')
      expect(el.querySelector('a[aria-current="page"]')).toBe(target)
      expect(el.querySelector('a[aria-current="page"]')).not.toBe(prevActive)
      expect(prevActive.hasAttribute('aria-current')).toBe(false)
      expect(links(el)).toEqual(allLinks)
      // 展开集合不受 value 影响
      expect(btn.getAttribute('aria-expanded')).toBe('true')
      // 不匹配任何叶子：全部移除
      el.setAttribute('value', 'no-such')
      expect(el.querySelector('a[aria-current="page"]')).toBeNull()
      el.setAttribute('value', '')
      expect(el.querySelector('a[aria-current="page"]')).toBeNull()
    })

    it('items 更新重建内部 DOM（宿主 id 作 idPrefix 保持引用一致）', () => {
      const el = csr({ items: JSON.stringify(ITEMS), id: 'rebuild-1', value: 'button' })
      const firstBtn = groupBtns(el)[0]!
      expect(firstBtn.id).toBe('rebuild-1-btn-0')
      el.setAttribute('items', JSON.stringify([{ label: '唯一项', value: 'solo', href: '#solo' }]))
      expect(el.querySelectorAll('a.oas-sidenav-link').length).toBe(1)
      const newLink = el.querySelector('a.oas-sidenav-link')!
      expect(newLink.getAttribute('data-value')).toBe('solo')
      // 旧 value 不再命中 → 无高亮；改 value 后原地命中新链接
      expect(el.querySelector('a[aria-current="page"]')).toBeNull()
      el.setAttribute('value', 'solo')
      expect(el.querySelector('a[aria-current="page"]')).toBe(newLink)
      expect(groupBtns(el).length).toBe(0)
    })

    it('items 非法 JSON 容错：空数组不抛错', () => {
      const el = csr({ items: '{bad json', value: '' })
      expect(el.querySelector('nav.oas-sidenav-nav')?.getAttribute('aria-label')).toBe('Site navigation')
      expect(links(el).length).toBe(0)
    })

    it('items 含 null 项：容错渲染有效项，is-enhanced 与事件监听正常', () => {
      const el = csr({ items: '[null,{"label":"ok","href":"/a"}]', expanded: '[]' })
      expect(el.classList.contains('is-enhanced')).toBe(true)
      const rendered = links(el)
      expect(rendered.length).toBe(1)
      expect(rendered[0]!.getAttribute('href')).toBe('/a')
      // 事件链路正常：换成分组数据后点按钮派发一次
      el.setAttribute('items', JSON.stringify([{ label: '组', children: [{ label: '页', href: '#p' }] }]))
      const events: CustomEvent[] = []
      el.addEventListener('oas-expand-change', (e) => events.push(e as CustomEvent))
      groupBtns(el)[0]!.click()
      expect(events.length).toBe(1)
    })

    it('两个叶子同 value：aria-current 恰好 1 个且为文档序首个（CSR 属性更新路径）', () => {
      const dup: SidenavItem[] = [
        { label: 'G1', children: [{ label: 'x1', value: 'same', href: '#x1' }] },
        { label: 'G2', children: [{ label: 'x2', value: 'same', href: '#x2' }] },
      ]
      const el = csr({ items: JSON.stringify(dup), expanded: '["group-0","group-1"]' })
      const sameLinks = el.querySelectorAll('a[data-value="same"]')
      expect(sameLinks.length).toBe(2)
      el.setAttribute('value', 'same')
      const currents = el.querySelectorAll('a[aria-current="page"]')
      expect(currents.length).toBe(1)
      expect(currents[0]).toBe(sameLinks[0])
      // 同名叶子的 SSR 字符串路径：升级后仍只有首个命中
      const el2 = ssrEl({ id: 'dup-ssr', value: 'same', expanded: '["group-0","group-1"]' })
      el2.setAttribute('items', JSON.stringify(dup))
      el2.innerHTML = renderSidenavHtml({
        items: dup,
        value: 'same',
        expanded: ['group-0', 'group-1'],
        idPrefix: 'dup-ssr',
      })
      document.body.appendChild(el2)
      expect(el2.querySelectorAll('a[aria-current="page"]').length).toBe(1)
      expect(el2.querySelector('a[aria-current="page"]')).toBe(el2.querySelectorAll('a[data-value="same"]')[0])
    })

    it('items 重建裁剪陈旧 expanded key：仅保留新数据合法分组 key，静默回写不派发', () => {
      const el = csr({ items: JSON.stringify(ITEMS), expanded: '["group-0","group-components"]' })
      const events: CustomEvent[] = []
      el.addEventListener('oas-expand-change', (e) => events.push(e as CustomEvent))
      // 换成只含 group-components 的数据：group-0 失效被裁剪
      el.setAttribute(
        'items',
        JSON.stringify([
          { label: '组件', value: 'group-components', children: [{ label: '按钮', value: 'button', href: '#button' }] },
        ]),
      )
      expect(JSON.parse(el.getAttribute('expanded') ?? '[]')).toEqual(['group-components'])
      expect(events.length).toBe(0)
      const btn = el.querySelector('button[data-group-key="group-components"]')!
      expect(btn.getAttribute('aria-expanded')).toBe('true')
    })

    it('items 重建保留键盘焦点：同 href 新数组 → 焦点落回同 href 链接', () => {
      const el = csr({ items: JSON.stringify(ITEMS), expanded: '["group-0","group-components"]' })
      const link = links(el).find((a) => a.getAttribute('data-value') === 'install')!
      link.focus()
      expect(document.activeElement).toBe(link)
      const items2: SidenavItem[] = [
        {
          label: '指南',
          children: [
            { label: '安装', value: 'install', href: '#install' },
            { label: '主题', value: 'tokens', href: '#tokens', disabled: true },
            { label: '新增', value: 'new', href: '#new' },
          ],
        },
      ]
      el.setAttribute('items', JSON.stringify(items2))
      const restored = links(el).find((a) => a.getAttribute('href') === '#install')!
      expect(restored).not.toBe(link)
      expect(document.activeElement).toBe(restored)
    })

    it('items 重建保留分组按钮焦点（同 data-group-key 落回新按钮）', () => {
      const el = csr({ items: JSON.stringify(ITEMS), expanded: '["group-components"]' })
      const btn = el.querySelector<HTMLButtonElement>('button[data-group-key="group-components"]')!
      btn.focus()
      expect(document.activeElement).toBe(btn)
      const items2: SidenavItem[] = [
        {
          label: '组件',
          value: 'group-components',
          children: [
            { label: '按钮', value: 'button', href: '#button' },
            { label: '链接', value: 'link', href: '#link' },
          ],
        },
      ]
      el.setAttribute('items', JSON.stringify(items2))
      const restored = el.querySelector<HTMLButtonElement>('button[data-group-key="group-components"]')!
      expect(restored).not.toBe(btn)
      expect(document.activeElement).toBe(restored)
    })
  })

  describe('实例归属隔离（嵌套 oas-sidenav）', () => {
    it('外层 syncExpanded 不越界内层；点击内层按钮不改外层状态，冒泡事件 target 为内层实例', () => {
      const outer = csr({ items: JSON.stringify(ITEMS), expanded: '["group-0"]' })
      const inner = new OASSidenav()
      inner.setAttribute(
        'items',
        JSON.stringify([{ label: '内层组', children: [{ label: '内页', value: 'in', href: '#in' }] }]),
      )
      inner.setAttribute('expanded', '[]')
      const wrap = document.createElement('div')
      wrap.appendChild(inner)
      outer.appendChild(wrap)
      expect(inner.classList.contains('is-enhanced')).toBe(true)
      const innerBtn = inner.querySelector<HTMLButtonElement>('button.oas-sidenav-group-btn')!
      const outerBtn = outer.querySelector<HTMLButtonElement>('button.oas-sidenav-group-btn')!
      const outerEvents: CustomEvent[] = []
      const outerTargets: EventTarget[] = []
      outer.addEventListener('oas-expand-change', (e) => {
        outerEvents.push(e as CustomEvent)
        outerTargets.push(e.target!)
      })
      // 外层程序化改 expanded：内层按钮状态不被改写
      outer.setAttribute('expanded', '["group-components"]')
      expect(innerBtn.getAttribute('aria-expanded')).toBe('false')
      // 点内层按钮：内层切换一次；外层 expanded 属性不动
      innerBtn.click()
      expect(innerBtn.getAttribute('aria-expanded')).toBe('true')
      expect(JSON.parse(outer.getAttribute('expanded') ?? '[]')).toEqual(['group-components'])
      // 内层事件冒泡穿过外层宿主属正常，但 target 必须是内层实例（外层不重复处理/不重复派发）
      expect(outerEvents.length).toBe(1)
      expect(outerTargets[0]).toBe(inner)
      // 点外层按钮：外层切换；内层不受影响
      outerBtn.click()
      expect(JSON.parse(outer.getAttribute('expanded') ?? '[]')).toEqual(['group-components', 'group-0'])
      expect(innerBtn.getAttribute('aria-expanded')).toBe('true')
    })
  })

  describe('label 可读名称（observedAttributes 动态同步）', () => {
    it('label 属性在 observedAttributes 中；连接后动态更新/移除', () => {
      expect(OASSidenav.observedAttributes).toContain('label')
      const el = csr({ items: JSON.stringify(ITEMS) })
      const nav = el.querySelector('nav.oas-sidenav-nav')!
      expect(nav.getAttribute('aria-label')).toBe('Site navigation')
      el.setAttribute('label', '文档导航')
      expect(nav.getAttribute('aria-label')).toBe('文档导航')
      // 移除 label 且无宿主 aria-label：保留当前名称（不回落重写默认值）
      el.removeAttribute('label')
      expect(nav.getAttribute('aria-label')).toBe('文档导航')
    })

    it('label 非空优先于宿主 aria-label；宿主 aria-label 兜底', () => {
      const el = csr({ items: JSON.stringify(ITEMS), 'aria-label': '宿主名' })
      const nav = el.querySelector('nav.oas-sidenav-nav')!
      expect(nav.getAttribute('aria-label')).toBe('宿主名')
      el.setAttribute('label', '属性名')
      expect(nav.getAttribute('aria-label')).toBe('属性名')
      el.removeAttribute('label')
      expect(nav.getAttribute('aria-label')).toBe('宿主名')
    })
  })

  describe('生命周期', () => {
    it('disconnect 后重连：监听不叠加（点击只触发一次事件）、DOM 不重建', () => {
      const el = csr({ items: JSON.stringify(ITEMS), expanded: '[]' })
      const navBefore = el.querySelector('nav.oas-sidenav-nav')
      el.remove()
      document.body.appendChild(el)
      expect(el.querySelector('nav.oas-sidenav-nav')).toBe(navBefore)
      const events: CustomEvent[] = []
      el.addEventListener('oas-expand-change', (e) => events.push(e as CustomEvent))
      groupBtns(el)[0]!.click()
      expect(events.length).toBe(1)
      expect(JSON.parse(el.getAttribute('expanded') ?? '[]')).toEqual(['group-0'])
    })
  })

  describe('叶子链接与安全', () => {
    it('disabled 叶子：aria-disabled + tabindex=-1，点击 preventDefault 不导航', () => {
      const el = csr({ items: JSON.stringify(ITEMS), expanded: '["group-0"]' })
      const disabled = links(el).find((a) => a.getAttribute('data-value') === 'tokens')!
      expect(disabled.getAttribute('aria-disabled')).toBe('true')
      expect(disabled.getAttribute('tabindex')).toBe('-1')
      const evt = new MouseEvent('click', { bubbles: true, cancelable: true })
      disabled.dispatchEvent(evt)
      expect(evt.defaultPrevented).toBe(true)
    })

    it('启用叶子不拦截 click（原生 <a> 行为保留）', () => {
      const el = csr({ items: JSON.stringify(ITEMS), expanded: '["group-0"]' })
      const enabled = links(el).find((a) => a.getAttribute('data-value') === 'install')!
      expect(enabled.getAttribute('aria-disabled')).toBeNull()
      expect(enabled.getAttribute('tabindex')).toBeNull()
      const evt = new MouseEvent('click', { bubbles: true, cancelable: true })
      enabled.dispatchEvent(evt)
      expect(evt.defaultPrevented).toBe(false)
    })

    it('javascript: 协议不输出 href；全文无 role="menu"/menuitem 语义', () => {
      const el = csr({
        items: JSON.stringify([{ label: '坏链', href: 'javascript:alert(1)' }, ...ITEMS]),
      })
      const bad = links(el).find((a) => a.textContent === '坏链')!
      expect(bad.hasAttribute('href')).toBe(false)
      expect(el.querySelector('[role="menu"]')).toBeNull()
      expect(el.querySelector('[role="menuitem"]')).toBeNull()
      expect(el.querySelector('[aria-haspopup]')).toBeNull()
      // 自定义 tabindex 只允许出现在 disabled 叶子上
      for (const link of links(el)) {
        if (link.getAttribute('tabindex') !== null) {
          expect(link.getAttribute('aria-disabled')).toBe('true')
          expect(link.getAttribute('tabindex')).toBe('-1')
        }
      }
    })

    it('XSS：恶意 label 不产生元素注入', () => {
      const el = csr({
        items: JSON.stringify([{ label: '<img src=x onerror=alert(1)>', href: '/x' }]),
      })
      expect(el.querySelector('img')).toBeNull()
      expect(links(el)[0]!.textContent).toBe('<img src=x onerror=alert(1)>')
    })
  })

  describe('property 双通道', () => {
    it('items property 数组直赋 → attribute 镜像 + 渲染；JSON 字符串容错', () => {
      const el = new OASSidenav()
      el.items = ITEMS
      expect(JSON.parse(el.getAttribute('items') ?? 'null')).toEqual(ITEMS)
      document.body.appendChild(el)
      expect(links(el).length).toBe(4)
      el.items = JSON.stringify([{ label: '字符串通道', href: '#s' }])
      expect(links(el).length).toBe(1)
      expect(el.items).toEqual([{ label: '字符串通道', href: '#s' }])
    })

    it('treeLines property 与 tree-lines attribute 双向反映；切换不重建节点', () => {
      expect(OASSidenav.observedAttributes).toContain('tree-lines')
      const el = csr({ items: JSON.stringify(ITEMS), expanded: '["group-0"]' })
      const linksBefore = links(el)
      const navBefore = el.querySelector('nav.oas-sidenav-nav')
      expect(el.treeLines, '默认关闭').toBe(false)
      el.treeLines = true
      expect(el.hasAttribute('tree-lines')).toBe(true)
      expect(el.treeLines).toBe(true)
      expect(el.querySelector('nav.oas-sidenav-nav')).toBe(navBefore)
      expect(links(el)).toEqual(linksBefore)
      el.removeAttribute('tree-lines')
      expect(el.treeLines).toBe(false)
      el.setAttribute('tree-lines', '')
      expect(el.treeLines).toBe(true)
      el.treeLines = false
      expect(el.hasAttribute('tree-lines')).toBe(false)
      // 属性往返后链接节点身份不变（纯样式开关不重建 DOM）
      expect(links(el)).toEqual(linksBefore)
    })

    it('expanded property 数组直赋 → attribute 镜像（不派发事件）', () => {
      const el = new OASSidenav()
      el.setAttribute('items', JSON.stringify(ITEMS))
      document.body.appendChild(el)
      const events: CustomEvent[] = []
      el.addEventListener('oas-expand-change', (e) => events.push(e as CustomEvent))
      el.expanded = ['group-components']
      expect(el.expanded).toEqual(['group-components'])
      expect(events.length).toBe(0)
      el.value = 'button'
      expect(el.querySelector('a[aria-current="page"]')?.getAttribute('data-value')).toBe('button')
    })
  })
})

/** 按钮的相邻兄弟面板（结构契约） */
function guideBtnPanel(btn: HTMLButtonElement): HTMLElement {
  const panel = btn.nextElementSibling
  if (!panel || !panel.classList.contains('oas-sidenav-panel')) throw new Error('面板不是按钮的相邻兄弟')
  return panel as HTMLElement
}

function guideBtns(el: OASSidenav): HTMLButtonElement[] {
  return [...el.querySelectorAll<HTMLButtonElement>('button.oas-sidenav-group-btn')]
}
