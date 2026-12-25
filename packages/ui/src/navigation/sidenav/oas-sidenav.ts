/**
 * oas-sidenav —— Light-DOM 增强型站点导航链接树（HTML Web Component）。
 *
 * **终态架构：Light-DOM 增强型自定义元素**——直接 `extends HTMLElement`（不继承
 * OASElement：基类构造函数强制 attachShadow，本组件 DOM 活在 light DOM 里、无 shadow）。
 * 支持两种使用方式，SSR 与 CSR 共用 `render.ts` 的同一份模板：
 * 1. SSR / 渐进增强（主路径）：服务端用 `renderSidenavHtml(options)` 直出 `<nav>` 子树放进
 *    `<oas-sidenav>` 标签输出（样式由 `renderSidenavStyleTag()` 提供），无 JS 时所有链接
 *    可见可点；浏览器加载组件后**原位接管已有 DOM**（不 innerHTML 重建、保留原节点身份），
 *    挂载行为与样式激活类（`.is-enhanced`，启用折叠动画与 chevron 旋转）。
 * 2. 纯 CSR：空标签 + `items` 属性（或 property）时，首次连接在客户端调用同一渲染函数
 *    生成初版 DOM 后接管。
 *
 * 增量同步纪律（不许每次属性变就 innerHTML 重建）：
 * - `value` 变化只遍历 `.oas-sidenav-link` 原地移动 `aria-current="page"`（至多一个、文档序
 *   首个），不重建任何节点、不改展开集合；
 * - `expanded` 变化只同步组按钮 `aria-expanded` 与面板 `inert`，不重建节点、不派发事件；
 * - `items` 变化按 `data-items-sig` 数据签名比对：仅签名真变才重建内部 DOM（并保留键盘焦点、
 *   裁剪陈旧 expanded key），同值重写不动作。
 *
 * SSR 接管纪律：connectedCallback 用「当前应有签名」与既有 `<nav data-items-sig>` 比对——
 * 签名一致原位保留 SSR 节点（禁止 innerHTML 重写），不一致（append 前/断连期间数据被改）
 * 才重建；`value`/`expanded`/`label` 变化走原地同步，均不触发重建。
 *
 * `label` 属性：内部 `<nav>` 的可读名称（aria-label）。非空 `label` 优先；缺省回落宿主
 * `aria-label`；两者都未给时保留 SSR 已渲染名称（仍缺失才写内置英文兜底）。连接后动态
 * 更新（observedAttributes 含 `label`）。
 *
 * `tree-lines` 属性（属性 + property 双通道，布尔 presence 语义）：分组竖向连接线开关，
 * 默认关闭为纯缩进。外观完全由 `oas-sidenav[tree-lines] .oas-sidenav-sublist` 属性选择器
 * 驱动（CSS 自动响应），attributeChangedCallback 走空分支——不重建 DOM、不重算高亮/开合。
 *
 * 实例归属：事件与同步循环全部经 `owns()` 过滤（`node.closest('oas-sidenav') === this`），
 * 嵌套的子实例（挂在本实例子树内）不被外层改写状态、不触发外层事件处理。
 *
 * 无障碍：内部不使用 role="menu"/menuitem 语义（导航链接树不是菜单），链接天然在 Tab 序里；
 * 收起面板以 `inert` 收敛焦点（原生语义）；全部 id 由 idPrefix 派生保证同文档唯一。
 * 叶子链接的 click 不拦截（原生 `<a>` 行为完全保留，宿主 router 接管）。
 */
import { parseJsonArray } from '../../shared/json-array.js'
import { stableHash36 } from '../../shared/stable-id.js'
// 样式直接从样式模块引入（同目录 *-style.ts 约定：api:scan 源闭包按它收割公开 cssVars）
import { SIDENAV_STYLE } from './sidenav-style.js'
import {
  DEFAULT_LABEL,
  collectGroupKeys,
  expandedKeysForValue,
  normalizeSidenavItems,
  renderSidenavHtml,
  sidenavItemsSignature,
  type SidenavItem,
} from './render.js'

/** CSR 回退 id 的种子计数（模块级自增仅用于运行时去重，SSR 路径要求宿主显式传 idPrefix） */
let uidSeed = 0

export class OASSidenav extends HTMLElement {
  static get observedAttributes(): string[] {
    return ['items', 'value', 'expanded', 'label', 'tree-lines']
  }

  /** 展开的分组 key 集合（单一内部状态源；attribute 是它的声明式镜像） */
  private expandedSet: Set<string> = new Set()

  /** 连接标志：attributeChangedCallback 用它屏蔽 constructor/upgrade 期副作用 */
  private connected = false

  /** 组件自写 expanded attribute 的抑制标记（防 attributeChangedCallback 回环） */
  private writingExpanded = false

  /** CSR 回退 id 前缀（宿主无 id 时生成一次，重连复用） */
  private uid = ''

  /** SSR 子树声明的 id 前缀（从已有 nav[data-id-prefix] 读取后缓存，重建沿用防漂移） */
  private ssrPrefix = ''

  /** 事件委托（实例箭头函数字段：引用稳定，disconnectedCallback 按同一引用摘除） */
  private onClick = (event: Event): void => {
    const target = event.target
    if (!(target instanceof Element)) return
    // 实例归属：内层嵌套实例的节点冒泡到本宿主时不处理（内层自己的监听已处理）
    const link = target.closest('a.oas-sidenav-link')
    if (link) {
      if (!this.owns(link)) return
      // 禁用叶子：拦截默认行为（href 仍在场时浏览器会导航），不切换分组
      if (link.getAttribute('aria-disabled') === 'true') event.preventDefault()
      // 启用叶子：不拦截，原生 <a> 行为完全保留（宿主 router 接管）
      return
    }
    const btn = target.closest('.oas-sidenav-group-btn')
    if (!btn || !this.owns(btn) || btn.hasAttribute('disabled')) return
    const key = btn.getAttribute('data-group-key')
    if (!key) return
    if (this.expandedSet.has(key)) this.expandedSet.delete(key)
    else this.expandedSet.add(key)
    this.writeExpandedAttribute()
    this.syncExpanded()
    // 仅用户交互触发分组开合时派发；程序化 setAttribute('expanded') 不派发
    this.dispatchEvent(
      new CustomEvent('oas-expand-change', {
        detail: { expanded: [...this.expandedSet] },
        bubbles: true,
        composed: true,
      }),
    )
  }

  /** 实例归属判定：节点是否属于本实例子树（嵌套子实例的节点不属于外层） */
  private owns(node: Element): boolean {
    return node.closest('oas-sidenav') === this
  }

  connectedCallback(): void {
    // 1. 样式就位（文档/ShadowRoot 去重注入，SSR 页已有 <style> 则跳过）
    this.ensureStyle()
    // 2. 初始化展开集合：有 expanded 属性用之；否则按当前 value 命中叶子的祖先分组播种
    if (this.hasAttribute('expanded')) {
      this.expandedSet = new Set(parseJsonArray<string>(this.getAttribute('expanded')))
    } else {
      const derived = expandedKeysForValue(this.parseItems(), this.getAttribute('value') ?? '')
      this.expandedSet = new Set(derived)
      this.writeExpandedAttribute()
    }
    // 3. DOM 接管（数据签名判定，取代 dirty flag 猜测）：
    //    - 无 nav（CSR 空标签）→ 渲染初版；
    //    - 有 nav 且 data-items-sig 与当前应有签名一致 → 原位保留 SSR 节点（禁止重写）；
    //    - 签名不符（append 前/断连期间 items 或 idPrefix 被改）→ 重建出带新签名的 DOM。
    //    append 前改 items、断连期间改 items 重连两种情况在此天然覆盖，无需 dirty 标记。
    const nav = this.querySelector(':scope > nav.oas-sidenav-nav')
    const sig = sidenavItemsSignature(this.parseItems(), this.resolveIdPrefix())
    if (!nav || nav.getAttribute('data-items-sig') !== sig) {
      this.innerHTML = this.buildHtml()
    }
    // 4. 同步状态 + 升级类（折叠动画 / chevron 旋转的启用开关）
    this.syncLabel()
    this.syncActive()
    this.syncExpanded()
    this.classList.add('is-enhanced')
    // 5. 事件委托（重连不叠监听：先按同一引用摘除再挂）
    this.removeEventListener('click', this.onClick)
    this.addEventListener('click', this.onClick)
    this.connected = true
  }

  disconnectedCallback(): void {
    this.connected = false
    this.removeEventListener('click', this.onClick)
  }

  attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null): void {
    // 同值早退 + 未连接（constructor/upgrade 期）交给 connectedCallback 全量初始化
    if (oldValue === newValue || !this.connected) return
    if (name === 'items') {
      // 数据签名比对：仅签名真变才重建（同值重写不动作，节点身份保持）
      const nav = this.querySelector(':scope > nav.oas-sidenav-nav')
      const sig = sidenavItemsSignature(this.parseItems(), this.resolveIdPrefix())
      if (!nav || nav.getAttribute('data-items-sig') === sig) return
      // 重建前记录键盘焦点（同 key/href 落回新 DOM，找不到不强行聚焦）
      const focus = this.captureFocus()
      this.innerHTML = this.buildHtml()
      // 裁剪陈旧 expanded key（旧 items 的 key 在新数据里已不存在）：静默回写不派发
      const valid = new Set(collectGroupKeys(this.parseItems()))
      let pruned = false
      for (const key of [...this.expandedSet]) {
        if (!valid.has(key)) {
          this.expandedSet.delete(key)
          pruned = true
        }
      }
      if (pruned) this.writeExpandedAttribute()
      this.syncLabel()
      this.syncActive()
      this.syncExpanded()
      this.restoreFocus(focus)
      return
    }
    if (name === 'value') {
      // 原地增量更新：只移动 aria-current，不重建节点、不改展开集合
      this.syncActive()
      return
    }
    if (name === 'expanded') {
      // 组件自写（播种/点击回写）时的镜像同步已由调用方完成，这里跳过防回环
      if (this.writingExpanded) return
      this.expandedSet = new Set(parseJsonArray<string>(newValue))
      this.syncExpanded()
      return
    }
    if (name === 'label' || name === 'aria-label') {
      // 可读名称原地同步（不重建 DOM）
      this.syncLabel()
    }
    // tree-lines：纯样式开关，属性选择器由 CSS 自动响应（无 JS 时同样生效），
    // 不重建 DOM、不同步高亮/开合，此处显式空分支。
  }

  /** 重建前记录本实例内的键盘焦点（组按钮记 key、链接记 href 优先/无 href 记 data-value） */
  private captureFocus():
    | { kind: 'btn'; key: string }
    | { kind: 'link'; href: string }
    | { kind: 'value'; value: string }
    | null {
    const root = this.getRootNode() as { activeElement?: Element | null } | null
    const active = root?.activeElement ?? null
    if (!(active instanceof Element) || !this.owns(active)) return null
    if (active.classList.contains('oas-sidenav-group-btn')) {
      return { kind: 'btn', key: active.getAttribute('data-group-key') ?? '' }
    }
    if (active.classList.contains('oas-sidenav-link')) {
      const href = active.getAttribute('href')
      if (href) return { kind: 'link', href }
      return { kind: 'value', value: active.getAttribute('data-value') ?? '' }
    }
    return null
  }

  /** 重建后按记录落回焦点（仅当对应元素仍存在；preventScroll 防页面跳动） */
  private restoreFocus(
    focus: { kind: 'btn'; key: string } | { kind: 'link'; href: string } | { kind: 'value'; value: string } | null,
  ): void {
    if (!focus) return
    let target: Element | null = null
    if (focus.kind === 'btn') {
      for (const btn of this.querySelectorAll('button.oas-sidenav-group-btn')) {
        if (this.owns(btn) && btn.getAttribute('data-group-key') === focus.key) {
          target = btn
          break
        }
      }
    } else {
      for (const link of this.querySelectorAll('a.oas-sidenav-link')) {
        if (!this.owns(link)) continue
        const hit =
          focus.kind === 'link'
            ? link.getAttribute('href') === focus.href
            : link.getAttribute('data-value') === focus.value
        if (hit) {
          target = link
          break
        }
      }
    }
    if (target instanceof HTMLElement) target.focus({ preventScroll: true })
  }

  /**
   * 当前页路由/当前值；空串 = 无高亮（attribute + property 双通道）。
   * @apiProperty 赋值回写 value 属性并原地同步高亮；null 移除属性
   */
  get value(): string {
    return this.getAttribute('value') ?? ''
  }

  set value(v: string | null) {
    if (v == null) this.removeAttribute('value')
    else this.setAttribute('value', v)
  }

  /**
   * 展开的分组 key 集合（property 通道：数组直赋 / JSON 字符串容错，均回写 attribute）。
   * @apiProperty 赋值回写 expanded 属性并同步开合；null 移除属性（= 全部收起）
   */
  get expanded(): string[] {
    return [...this.expandedSet]
  }

  set expanded(v: string[] | string | null) {
    if (v == null) {
      this.removeAttribute('expanded')
      return
    }
    this.setAttribute('expanded', typeof v === 'string' ? v : JSON.stringify(v))
  }

  /**
   * 条目数据（attribute + property 双通道；运行时容忍 JSON 字符串，非法回落空数组）。
   * @apiProperty 赋值回写 items 属性并重建内部 DOM（宿主 id 作 id 前缀）；null 移除属性（渲染空导航）
   */
  get items(): SidenavItem[] {
    return this.parseItems()
  }

  set items(v: SidenavItem[] | string | null) {
    if (v == null) {
      this.removeAttribute('items')
      return
    }
    this.setAttribute('items', typeof v === 'string' ? v : JSON.stringify(v))
  }

  /**
   * 分组竖向连接线开关（attribute + property 双通道，布尔 presence 语义）：默认关闭为纯缩进。
   * @apiProperty 赋值回写 tree-lines 属性（Boolean 归一）；纯样式属性选择器驱动外观，切换不重建 DOM
   */
  get treeLines(): boolean {
    return this.hasAttribute('tree-lines')
  }

  set treeLines(v: boolean) {
    this.toggleAttribute('tree-lines', Boolean(v))
  }

  /** 解析 items（attribute JSON 通道统一入口；非法 JSON/非数组/脏项容错回落，不抛异常） */
  private parseItems(): SidenavItem[] {
    return normalizeSidenavItems(parseJsonArray<SidenavItem>(this.getAttribute('items')))
  }

  /**
   * id 前缀解析：SSR 子树声明的 data-id-prefix 优先（与直出签名同源，无宿主 id 也能原位接管）；
   * 其次宿主 id（CSR 重建前后引用一致）；CSR 无 id 时内部唯一 id 兜底。
   * 读到的 SSR 前缀缓存到 ssrPrefix，后续 items 重建沿用同一前缀不漂移。
   */
  private resolveIdPrefix(): string {
    const nav = this.querySelector(':scope > nav.oas-sidenav-nav')
    const ssr = nav?.getAttribute('data-id-prefix')
    if (ssr) this.ssrPrefix = ssr
    if (this.ssrPrefix) return this.ssrPrefix
    const id = this.getAttribute('id')
    if (id) return id
    if (!this.uid) this.uid = `oas-sidenav-${stableHash36(`sidenav:${++uidSeed}`)}`
    return this.uid
  }

  /** 可读名称解析：非空 label 优先 → 非空宿主 aria-label → undefined（保留 nav 现值） */
  private resolveLabel(): string | undefined {
    const label = this.getAttribute('label')
    if (label !== null && label !== '') return label
    const aria = this.getAttribute('aria-label')
    if (aria !== null && aria !== '') return aria
    return undefined
  }

  /** 当前模板输出（SSR 与 CSR 共用 render.ts 同一函数，结构/签名完全一致） */
  private buildHtml(): string {
    return renderSidenavHtml({
      items: this.parseItems(),
      value: this.getAttribute('value') ?? '',
      expanded: [...this.expandedSet],
      label: this.resolveLabel(),
      idPrefix: this.resolveIdPrefix(),
    })
  }

  /** 自写 expanded attribute（抑制 attributeChangedCallback 回环） */
  private writeExpandedAttribute(): void {
    this.writingExpanded = true
    this.setAttribute('expanded', JSON.stringify([...this.expandedSet]))
    this.writingExpanded = false
  }

  /** 当前页高亮：遍历链接原地移动 aria-current="page"（至多一个、文档序首个；不匹配全移除） */
  private syncActive(): void {
    const value = this.getAttribute('value') ?? ''
    let taken = false
    for (const link of this.querySelectorAll<HTMLAnchorElement>('a.oas-sidenav-link')) {
      if (!this.owns(link)) continue
      const match = !taken && value !== '' && link.getAttribute('data-value') === value
      if (match) {
        taken = true
        link.setAttribute('aria-current', 'page')
      } else {
        link.removeAttribute('aria-current')
      }
    }
  }

  /** 展开集合 → DOM：组按钮 aria-expanded + 相邻兄弟面板 inert（收起面板不可聚焦） */
  private syncExpanded(): void {
    for (const btn of this.querySelectorAll<HTMLButtonElement>('button.oas-sidenav-group-btn')) {
      if (!this.owns(btn)) continue
      const key = btn.getAttribute('data-group-key') ?? ''
      const open = key !== '' && this.expandedSet.has(key)
      btn.setAttribute('aria-expanded', open ? 'true' : 'false')
      // 结构契约：按钮后紧跟面板（render.ts 相邻兄弟输出），直接取 nextElementSibling
      const panel = btn.nextElementSibling
      if (panel && panel.classList.contains('oas-sidenav-panel')) {
        panel.toggleAttribute('inert', !open)
      }
    }
  }

  /** 可读名称原地同步：label 非空优先 → 宿主 aria-label 兜底 → 缺失才写默认兜底 */
  private syncLabel(): void {
    const nav = this.querySelector(':scope > nav.oas-sidenav-nav')
    if (!nav) return
    const resolved = this.resolveLabel()
    if (resolved !== undefined) {
      if (nav.getAttribute('aria-label') !== resolved) nav.setAttribute('aria-label', resolved)
      return
    }
    // 两者都未给：保留 SSR 已渲染名称；仅 nav 缺失 aria-label 时才写内置兜底
    if (!nav.hasAttribute('aria-label')) nav.setAttribute('aria-label', DEFAULT_LABEL)
  }

  /** 样式注入：文档（含 SSR 页）/所在 ShadowRoot 去重追加，绝不重复 */
  private ensureStyle(): void {
    const root = this.getRootNode() as Node | null
    // nodeType 9 = Document、11 = DocumentFragment（ShadowRoot 同为 11，以 host 属性区分）。
    // 不用 instanceof：happy-dom / DOM shim 环境的全局类绑定与实例可能来自不同 Window
    const nodeType = root?.nodeType
    const scope =
      nodeType === 9
        ? (root as unknown as Document)
        : nodeType === 11 && root !== null && 'host' in root
          ? (root as unknown as ShadowRoot)
          : null
    if (!scope) return
    if (scope.querySelector('style[data-oas-sidenav-style]')) return
    const style = document.createElement('style')
    style.setAttribute('data-oas-sidenav-style', '')
    style.textContent = SIDENAV_STYLE
    if (nodeType === 9) (scope as Document).head.appendChild(style)
    else scope.appendChild(style)
  }
}

// 全局 HTMLElementTagNameMap 增强由 scripts/ide/generate.mjs 产出的 dist/types/tag-names.d.ts
// 统一提供（单一来源；src 侧重复 declare 会与 dist 类型发生 TS2717 冲突）
