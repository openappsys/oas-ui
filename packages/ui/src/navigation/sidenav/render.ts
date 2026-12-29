/**
 * oas-sidenav 纯渲染内核（SSR / CSR 共用同一份模板与样式）。
 *
 * 本模块必须保持「纯 Node 安全」：顶层不引用 window / document / HTMLElement /
 * customElements，只做字符串拼装与图标查表。两类消费方：
 * - Node 构建期 / 服务端：`renderSidenavHtml` 直出 `<oas-sidenav>` 内部子树 +
 *   `renderSidenavStyleTag` 直出样式（无 JS 时链接全部可见可点）；
 * - 浏览器端组件（`oas-sidenav.ts`）：CSR 空标签首次连接时调用同一函数渲染初版 DOM，
 *   SSR 场景则原位接管已有子树（节点身份不变）。
 *
 * DOM 结构契约（SSR 与 CSR 完全一致，组件升级逻辑依赖它）：
 * - `nav.oas-sidenav-nav[aria-label]` > `ul.oas-sidenav-list` > 分组 `li.oas-sidenav-group` /
 *   叶子 `li.oas-sidenav-item`；
 * - 分组按钮与面板是**相邻兄弟**（`button + div.oas-sidenav-panel`），折叠动画走相邻选择器；
 * - 全部 id 由 `idPrefix` + 0 起索引路径派生（如 `0`、`1-0`），不拼接用户文本，杜绝特殊字符；
 * - 服务端**不写 `inert`**（无 JS 面板可见可点）；`inert` 由组件升级（`.is-enhanced`）后按
 *   展开集合增量同步。
 */
import { escapeAttr } from '@oas-ui/core/escape'
import { chevronDownPath } from '@oas-ui/icons/icons/chevron-down'
import { lookupIcon, registerIcon } from '@oas-ui/icons/runtime'
import { safeUrl } from '../../shared/safe-url.js'
import { stableHash36 } from '../../shared/stable-id.js'
import { SIDENAV_STYLE } from './sidenav-style.js'

// 按需内置箭头兜底：仅当运行时未提供 chevron-down 时注册单个内置图标（不覆盖宿主已有自定义图标，
// 也不再经 icons/register 拖入整套图标集——条目 item.icon 仍按运行时查表，未注册则不渲染图标位）。
// 纯 Map 写入、无 DOM，Node SSR 安全；宿主此后 registerIcon 同名仍可覆盖（Map.set 同 key 覆盖）。
if (lookupIcon('chevron-down') === undefined) registerIcon('chevron-down', chevronDownPath)

// 样式常量从本模块 re-export（消费方契约不变）：renderSidenavStyleTag / 组件 ensureStyle 共用
export { SIDENAV_STYLE }

/** 导航条目（分组 = 带 children 的条目；叶子 = 链接条目） */
export interface SidenavItem {
  /** 纯文本显示名（渲染时转义，不解析 HTML） */
  label: string
  /** 条目值：叶子作为当前页匹配键（缺省回落 href）；分组作为稳定分组键（缺省回落 group-<索引路径>） */
  value?: string
  /** 链接地址（叶子）；非法协议（javascript: 等）由 safeUrl 拦截后不输出 href */
  href?: string
  /** 链接 target（仅非空字符串时输出） */
  target?: string
  /** 链接 rel（仅非空字符串时输出；外链建议 "noopener noreferrer"） */
  rel?: string
  /** 图标名（查图标运行时；未注册的图标名不渲染图标位） */
  icon?: string
  /** 图标固定色（显式时替换内置 path 的 currentColor；缺省随文字着色） */
  iconColor?: string
  /** 禁用：叶子输出 aria-disabled 且 tabindex=-1（不进 Tab 序），拦截激活 click（保留 href；中/右键走 auxclick/contextmenu 不劫持）；分组按钮禁用用户开合 */
  disabled?: boolean
  /** 子条目（非空数组即视为分组） */
  children?: SidenavItem[]
}

export interface RenderSidenavOptions {
  items: SidenavItem[]
  /** 当前页路由/当前值；空串 = 无高亮。叶子匹配值 = item.value ?? item.href */
  value?: string
  /** 展开的分组 key 集合；分组 key = item.value ?? `group-<索引路径>` */
  expanded?: string[]
  /** nav 的 aria-label；缺省 'Site navigation'（避免英文站读出中文） */
  label?: string
  /** id 前缀（同文档多实例必须唯一）：CSR 取宿主 id，宿主无 id 时组件内部生成 */
  idPrefix: string
}

/** 默认 aria-label（内置兜底，避免硬编码中文造成英文站读屏中文） */
export const DEFAULT_LABEL = 'Site navigation'

/**
 * 输入容错归一化：只保留「非 null 的对象」条目（数组项也被过滤），其他一律回落 []。
 * SSR 与组件解析共用同一函数，保证同一数据两侧签名一致；绝不因脏数据抛异常。
 */
export function normalizeSidenavItems(input: unknown): SidenavItem[] {
  if (!Array.isArray(input)) return []
  return input.filter(
    (v): v is SidenavItem => v !== null && typeof v === 'object' && !Array.isArray(v),
  ) as SidenavItem[]
}

/**
 * 数据签名：只由 idPrefix 与归一化后的 items 计算（stableHash36 逐字节确定）。
 * 组件连接/属性变更时用它做「SSR 子树是否仍属当前数据」的确定性判定：
 * value / expanded / label 走原地增量同步、不参与签名（改它们不得触发重建）。
 */
export function sidenavItemsSignature(items: SidenavItem[], idPrefix: string): string {
  return stableHash36(JSON.stringify([idPrefix, normalizeSidenavItems(items)]))
}

/** 图标 SVG 片段：查表失败返回 null（调用方不渲染图标位）；iconColor 显式时固定色 */
function iconSvg(name: string, size: number, iconColor?: string): string | null {
  let content = lookupIcon(name)
  if (!content) return null
  const stroke = iconColor ? escapeAttr(iconColor) : 'currentColor'
  // 函数替换：替换串里的 $& / $' 等模式元字符按字面输出（不经 String.replace 展开）
  if (iconColor) content = content.replace(/stroke="currentColor"/g, () => `stroke="${stroke}"`)
  return `<svg viewBox="0 0 16 16" width="${size}" height="${size}" fill="none" stroke="${stroke}" focusable="false">${content}</svg>`
}

/** 叶子图标槽位：仅有效图标名时输出（无图标/未知图标不渲染，避免空槽撑出过深缩进） */
function itemIconSpan(item: SidenavItem, className: string): string {
  if (typeof item.icon !== 'string' || item.icon === '') return ''
  const svg = iconSvg(item.icon, 16, item.iconColor)
  if (!svg) return ''
  return `<span class="${className}" aria-hidden="true">${svg}</span>`
}

/** 分组图标槽位：仅有效图标名时输出（与叶子图标同口径，无图标不占位，纯文字组名更紧凑） */
function groupIconSpan(item: SidenavItem): string {
  if (typeof item.icon !== 'string' || item.icon === '') return ''
  const svg = iconSvg(item.icon, 16, item.iconColor)
  if (!svg) return ''
  return `<span class="oas-sidenav-group-icon" aria-hidden="true">${svg}</span>`
}

/** 分组 chevron（内置 V 形路径，几何唯一来源是图标包 chevron-down） */
function chevronSpan(): string {
  const svg = iconSvg('chevron-down', 14)
  if (!svg) return ''
  return `<span class="oas-sidenav-chevron" aria-hidden="true">${svg}</span>`
}

/** 叶子匹配值：item.value ?? item.href（当前页高亮判定） */
function leafValue(item: SidenavItem): string {
  return item.value ?? item.href ?? ''
}

interface WalkContext {
  idPrefix: string
  value: string
  expanded: ReadonlySet<string>
  /** aria-current="page" 是否已授予文档序首个命中叶子（至多一个） */
  activeTaken: boolean
}

/**
 * 分组 key：item.value 优先，缺省回落 `group-<索引路径>`（如 group-0、group-1-0）。
 * 索引路径 = 0 起索引逐级以 `-` 连接，同一份 items 内稳定（数据未变则 key 不变）。
 */
export function groupKeyOf(item: SidenavItem, path: string): string {
  return item.value ?? `group-${path}`
}

/**
 * 计算命中 `value` 的叶子全部祖先分组 key（组件初始化「expanded 属性缺席」时播种用）：
 * 无命中返回 []（全部面板收起——升级态收拢、无 JS 态本就全展开，两种形态都正确）。
 * 多个叶子同名命中时只取**文档序首个**命中叶子的祖先（与 aria-current="page" 的首个
 * 命中口径一致）。
 */
export function expandedKeysForValue(items: SidenavItem[], value: string): string[] {
  if (value === '') return []
  const out: string[] = []
  let found = false
  const walk = (list: SidenavItem[], path: string, ancestors: string[]): void => {
    if (found) return
    for (let i = 0; i < list.length; i++) {
      if (found) return
      const item = list[i]!
      const children = Array.isArray(item.children) ? item.children : []
      if (children.length === 0) {
        if ((item.value ?? item.href ?? '') === value) {
          out.push(...ancestors)
          found = true
        }
        continue
      }
      const key = groupKeyOf(item, path === '' ? String(i) : `${path}-${i}`)
      walk(children, path === '' ? String(i) : `${path}-${i}`, [...ancestors, key])
    }
  }
  walk(normalizeSidenavItems(items), '', [])
  return [...new Set(out)]
}

/** 收集 items 全部合法分组 key（与 groupKeyOf 公式一致；组件重建后裁剪陈旧 expanded key 用） */
export function collectGroupKeys(items: SidenavItem[]): string[] {
  const out: string[] = []
  const walk = (list: SidenavItem[], path: string): void => {
    normalizeSidenavItems(list).forEach((item, i) => {
      const childPath = path === '' ? String(i) : `${path}-${i}`
      const children = Array.isArray(item.children) ? item.children : []
      if (children.length > 0) {
        out.push(groupKeyOf(item, childPath))
        walk(children, childPath)
      }
    })
  }
  walk(items, '')
  return out
}

/** 递归渲染一条目（分组带 children 时渲染按钮 + 面板，否则渲染链接行） */
function renderItem(item: SidenavItem, path: string, ctx: WalkContext): string {
  const label = escapeAttr(item.label ?? '')
  const children = Array.isArray(item.children) ? item.children : []
  if (children.length > 0) {
    const groupKey = groupKeyOf(item, path)
    const disabled = item.disabled === true ? ' disabled' : ''
    const icon = groupIconSpan(item)
    const inner = children.map((child, i) => renderItem(child, `${path}-${i}`, ctx)).join('')
    return (
      `<li class="oas-sidenav-group" data-group-key="${escapeAttr(groupKey)}">` +
      `<button type="button" class="oas-sidenav-group-btn" id="${escapeAttr(ctx.idPrefix)}-btn-${escapeAttr(path)}"` +
      // 无 JS 契约：SSR 串按钮统一 aria-expanded="true"（与「全部面板可见」的真实状态一致），
      // 不随 expanded 集合写 false（精确值由组件升级后 syncExpanded() 原地改写，无闪烁）
      ` aria-expanded="true" aria-controls="${escapeAttr(ctx.idPrefix)}-panel-${escapeAttr(path)}"` +
      ` data-group-key="${escapeAttr(groupKey)}"${disabled}>` +
      icon +
      `<span class="oas-sidenav-group-label">${label}</span>` +
      chevronSpan() +
      `</button>` +
      // SSR 不写 inert（无 JS 面板可见可点）；inert 由组件升级后按 expanded 集合增量同步
      `<div class="oas-sidenav-panel" id="${escapeAttr(ctx.idPrefix)}-panel-${escapeAttr(path)}">` +
      `<ul class="oas-sidenav-sublist">${inner}</ul>` +
      `</div>` +
      `</li>`
    )
  }
  const url = safeUrl(item.href)
  const hrefAttr = url ? ` href="${escapeAttr(url)}"` : ''
  const targetAttr = typeof item.target === 'string' && item.target !== '' ? ` target="${escapeAttr(item.target)}"` : ''
  const relAttr = typeof item.rel === 'string' && item.rel !== '' ? ` rel="${escapeAttr(item.rel)}"` : ''
  // 至多一个 aria-current="page"：只授予文档序首个命中叶子
  const active = !ctx.activeTaken && ctx.value !== '' && leafValue(item) === ctx.value
  if (active) ctx.activeTaken = true
  const activeAttr = active ? ' aria-current="page"' : ''
  const disabledAttr = item.disabled === true ? ' aria-disabled="true" tabindex="-1"' : ''
  const icon = itemIconSpan(item, 'oas-sidenav-link-icon')
  // data-value：组件内部数据通道（value 增量同步按它匹配叶子，不重建节点；HTML 规范保留名，
  // 不进公开 API 面）
  const dataValue = ` data-value="${escapeAttr(leafValue(item))}"`
  return (
    `<li class="oas-sidenav-item">` +
    `<a class="oas-sidenav-link"${hrefAttr}${targetAttr}${relAttr}${activeAttr}${disabledAttr}${dataValue}>` +
    icon +
    `<span class="oas-sidenav-link-label">${label}</span>` +
    `</a>` +
    `</li>`
  )
}

/**
 * 渲染 `<oas-sidenav>` 的**内部 HTML**（不含宿主标签本身）。
 *
 * SSR 用法：`<oas-sidenav items='…' value='…' expanded='…'>${renderSidenavHtml(...)}</oas-sidenav>`
 * 同一份字符串 + `renderSidenavStyleTag()` 一起输出即可获得无 JS 可用的导航；
 * 浏览器端组件加载后原位接管（不重建 DOM、节点身份不变）。
 */
export function renderSidenavHtml(options: RenderSidenavOptions): string {
  const label = typeof options.label === 'string' && options.label !== '' ? options.label : DEFAULT_LABEL
  const value = typeof options.value === 'string' ? options.value : ''
  // 输入容错：脏数据（undefined/null/含 null 项）归一化，绝不抛异常
  const items = normalizeSidenavItems(options.items)
  // expanded 缺省时默认展开 value 祖先组（与组件 connectedCallback 播种口径一致）；
  // SSR 串按钮 aria-expanded 恒真（无 JS 契约），expanded 语义由升级后组件同步
  const expanded =
    options.expanded === undefined ? new Set(expandedKeysForValue(items, value)) : new Set(options.expanded)
  const ctx: WalkContext = { idPrefix: options.idPrefix, value, expanded, activeTaken: false }
  const inner = items.map((item, i) => renderItem(item, String(i), ctx)).join('')
  const sig = sidenavItemsSignature(items, options.idPrefix)
  return `<nav class="oas-sidenav-nav" aria-label="${escapeAttr(label)}" data-id-prefix="${escapeAttr(options.idPrefix)}" data-items-sig="${sig}"><ul class="oas-sidenav-list">${inner}</ul></nav>`
}

/** 样式注入片段（SSR 页 head 输出一次；组件升级时检测 data-oas-sidenav-style 去重） */
export function renderSidenavStyleTag(): string {
  return `<style data-oas-sidenav-style>${SIDENAV_STYLE}</style>`
}
