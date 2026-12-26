/**
 * type 列默认渲染纯函数叶子（文本形态 typeCellText 与节点构建 buildTypeCellNode）。
 *
 * 从 oas-table.ts 尾部逐字抽离（核文件行数 ratchet 降压，远离 8336 行上限），内部纯辅助函数保持模块私有。
 * 对宿主核心零运行时依赖：TableColumn / TableSelectOption 仅 import type（编译期擦除），
 * 复用共享叶子 isTruthyCell 与共享 timezone-date 的 datePartInTimezone（单一口径，不复制实现）。
 */
import { datePartInTimezone, type CellFormatContext } from '../../shared/timezone-date.js'
import { isTruthyCell } from './oas-table-interactive.js'
import type { TableColumn, TableSelectOption } from './oas-table.js'

// ==================== 列字段类型（type）默认渲染辅助（纯函数） ====================

/** 数值类列的展示文本：千分位（number/currency 共用，按生效 locale）；非有限数字返回 null（调用方回落原样文本） */
function numericCellText(raw: unknown, locale: string): string | null {
  if (raw === null || raw === undefined || raw === '') return null
  const n = Number(raw)
  if (!Number.isFinite(n)) return null
  return n.toLocaleString(locale)
}

/** date 列展示文本：时间戳/ISO 串 → YYYY-MM-DD（timezone 显性化，缺省本地时区）；无法解析回落原样文本 */
function dateCellText(raw: unknown, timezone: string | null): string {
  if (raw === null || raw === undefined || raw === '') return String(raw ?? '')
  // date-only 零补位 ISO 串直接返回：字符串序即时间序；new Date() 会按 UTC 午夜解析、
  // 本地 getters 在负偏移时区偏一天（实测 2026-03-05 → 2026-03-04）。任意 timezone 下同样直通
  if (typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw
  const d = raw instanceof Date ? raw : new Date(raw as string | number)
  if (Number.isNaN(d.getTime())) return String(raw)
  return datePartInTimezone(d, timezone)
}

/** 0-100 夹取（progress 展示/提交共用） */
function clampPercent(n: number): number {
  return Math.min(100, Math.max(0, n))
}

/** 0-5 夹取（rate 展示/提交共用） */
function clampRate(n: number): number {
  return Math.min(5, Math.max(0, n))
}

/** type 列的文本形态（导出 CSV/Excel 与 ellipsis title 用，与展示文案一致） */
export function typeCellText(col: TableColumn, raw: unknown, fmt: CellFormatContext): string {
  switch (col.type) {
    case 'number':
      return numericCellText(raw, fmt.locale) ?? String(raw ?? '')
    case 'currency': {
      if (raw === null || raw === undefined || raw === '') return ''
      const text = numericCellText(raw, fmt.locale)
      return text ? `${col.currency ?? '¥'}${text}` : String(raw)
    }
    case 'select':
      return selectOptionOf(col, raw)?.label ?? String(raw ?? '')
    case 'multi-select':
      return Array.isArray(raw)
        ? raw.map((v) => selectOptionOf(col, v)?.label ?? String(v ?? '')).join(',')
        : String(raw ?? '')
    case 'date':
      return dateCellText(raw, fmt.timezone)
    case 'checkbox':
      return isTruthyCell(raw) ? '✓' : '—'
    case 'link':
    case 'progress':
    case 'rate':
    default:
      return String(raw ?? '')
  }
}

/** select/multi-select 选项查找（找不到返回 undefined → 调用方回落原值文本） */
function selectOptionOf(col: TableColumn, raw: unknown): TableSelectOption | undefined {
  return (col.options ?? []).find((o) => String(o.value) === String(raw ?? ''))
}

/** type 列的默认渲染节点（badge/进度条/星级/链接/勾选态等；无类型专属节点返回 null → 调用方回落纯文本） */
export function buildTypeCellNode(col: TableColumn, raw: unknown, fmt: CellFormatContext): Node | null {
  switch (col.type) {
    case 'number': {
      const text = numericCellText(raw, fmt.locale)
      return text === null ? document.createTextNode(String(raw ?? '')) : document.createTextNode(text)
    }
    case 'currency': {
      const text = numericCellText(raw, fmt.locale)
      return text === null
        ? document.createTextNode(String(raw ?? ''))
        : document.createTextNode(`${col.currency ?? '¥'}${text}`)
    }
    case 'select': {
      if (raw === null || raw === undefined || raw === '') return document.createTextNode('')
      const opt = selectOptionOf(col, raw)
      if (!opt) return document.createTextNode(String(raw))
      return buildBadgeNode(opt.label, opt.color)
    }
    case 'multi-select': {
      if (!Array.isArray(raw)) return document.createTextNode(String(raw ?? ''))
      if (raw.length === 0) return document.createTextNode('')
      const group = document.createElement('span')
      group.className = 'type-badge-group'
      for (const v of raw) {
        const opt = selectOptionOf(col, v)
        group.appendChild(buildBadgeNode(opt ? opt.label : String(v ?? ''), opt?.color))
      }
      return group
    }
    case 'date': {
      // 包裹 span 防连字符处折行（YYYY-MM-DD 在窄列下断成两行视觉碎裂）
      const span = document.createElement('span')
      span.className = 'type-date'
      span.textContent = dateCellText(raw, fmt.timezone)
      return span
    }
    case 'checkbox': {
      const mark = document.createElement('span')
      mark.className = isTruthyCell(raw) ? 'type-check-on' : 'type-check-off'
      mark.textContent = isTruthyCell(raw) ? '✓' : '—'
      return mark
    }
    case 'link': {
      const href = String(raw ?? '')
      if (!href) return document.createTextNode('')
      // 协议白名单（防数据驱动的 javascript: XSS——renderCard 防注入先例的同口径）：
      // 仅放行 http(s): / mailto: / 相对路径，其余回落纯文本展示
      if (!/^(https?:|mailto:|\/|\.|#)/i.test(href)) return document.createTextNode(href)
      const a = document.createElement('a')
      a.className = 'type-link'
      a.href = href
      a.target = '_blank'
      a.rel = 'noopener noreferrer'
      a.textContent = href
      return a
    }
    case 'progress': {
      const n = Number(raw)
      if (raw === null || raw === undefined || raw === '' || !Number.isFinite(n)) {
        return document.createTextNode(String(raw ?? ''))
      }
      const pct = clampPercent(n)
      const track = document.createElement('div')
      track.className = 'type-progress'
      track.setAttribute('role', 'progressbar')
      track.setAttribute('aria-valuemin', '0')
      track.setAttribute('aria-valuemax', '100')
      track.setAttribute('aria-valuenow', String(pct))
      // axe aria-progressbar-name：role=progressbar 必须有可访问名称（列名缺省/空串回退 key）
      track.setAttribute('aria-label', `${col.title || col.key} ${pct}%`)
      const fill = document.createElement('div')
      fill.className = 'type-progress-fill'
      fill.style.width = `${pct}%`
      track.appendChild(fill)
      return track
    }
    case 'rate': {
      const n = Number(raw)
      if (raw === null || raw === undefined || raw === '' || !Number.isFinite(n)) {
        return document.createTextNode(String(raw ?? ''))
      }
      const filled = Math.floor(clampRate(n))
      const span = document.createElement('span')
      span.className = 'type-rate'
      span.setAttribute('aria-label', `${filled}/5`)
      const on = document.createElement('span')
      on.className = 'type-rate-on'
      on.textContent = '★'.repeat(filled)
      const off = document.createElement('span')
      off.className = 'type-rate-off'
      off.textContent = '☆'.repeat(5 - filled)
      span.append(on, off)
      return span
    }
    default:
      return null
  }
}

/** 徽章节点：color 注入 CSS 变量（--_badge-color 主色 / --_badge-bg 同色低透明底），缺省走 token 默认色 */
function buildBadgeNode(label: string, color?: string): HTMLElement {
  const badge = document.createElement('span')
  badge.className = 'type-badge'
  badge.textContent = label
  if (color) {
    // 文字色不可直接用主色（主色 on 12% 浅底对比度不达标——a11y 感知门禁实抓 50.66<60）：
    // 混入主题主文字色（light 混近黑加深 / dark 混近白提亮），双主题自适应（tag 的 *-text 变体同款思路）。
    // 注意 token 名是 --oas-color-text-primary（裸 --oas-color-text 不存在——var 未命中会静默走 fallback）
    badge.style.setProperty('--_badge-fg', `color-mix(in srgb, ${color} 72%, var(--oas-color-text-primary))`)
    badge.style.setProperty('--_badge-bg', `color-mix(in srgb, ${color} 12%, transparent)`)
    badge.style.setProperty('--_badge-border', `color-mix(in srgb, ${color} 40%, transparent)`)
  }
  return badge
}
