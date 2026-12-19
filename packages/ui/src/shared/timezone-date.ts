/**
 * timezone-date —— 表格 date 列时区显性化的纯函数（展示 / 导出 / ellipsis 共用）。
 *
 * 语义：`timeZone` 为 null/空 = 宿主本地时区（缺省行为零破坏）；显式 IANA 名 =
 * 该时区墙钟日期。实现走 `Intl.DateTimeFormat({ timeZone }).formatToParts` 取
 * year/month/day 拼装——禁止手算偏移（DST/历史偏移手算必然出错）。
 */
import { devWarn } from './dev-warn.js'
// resolver 依赖 locale 链解析（单向依赖：timezone-date → element-locale，反向会让 rate 等纯 locale 消费方拖入时区代码）
import { resolveElementLocale } from './element-locale.js'
import { findConfigProvider } from '@oas-ui/core/config-context'
import { getLocaleName } from '@oas-ui/i18n/registry'

/** IANA 时区名合法性（非法名构造 Intl.DateTimeFormat 抛 RangeError → false）；空串视为未设置 */
export function isSupportedTimezone(raw: string): boolean {
  const tz = raw.trim()
  if (!tz) return false
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz })
    return true
  } catch {
    return false
  }
}

/** Intl.DateTimeFormat 构造昂贵（微秒级）且大表逐格调用：按 timeZone 有界缓存（超出清空重建，防动态时区集合无界增长） */
const datetimeFormatters = new Map<string, Intl.DateTimeFormat>()
const DATETIME_FORMATTER_LIMIT = 16

function getDatetimeFormatter(timeZone: string): Intl.DateTimeFormat {
  const cached = datetimeFormatters.get(timeZone)
  if (cached) return cached
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
  if (datetimeFormatters.size >= DATETIME_FORMATTER_LIMIT) datetimeFormatters.clear()
  datetimeFormatters.set(timeZone, formatter)
  return formatter
}

/** 目标时区下绝对时刻的墙钟日期（YYYY-MM-DD）；`timeZone` 为 null/空 = 本地时区 getter */
export function datePartInTimezone(d: Date, timeZone: string | null): string {
  if (!timeZone) {
    const pad = (x: number): string => String(x).padStart(2, '0')
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  }
  const parts = getDatetimeFormatter(timeZone).formatToParts(d)
  const get = (type: string): string => parts.find((p) => p.type === type)?.value ?? ''
  return `${get('year')}-${get('month')}-${get('day')}`
}

/** type 列单元格格式化上下文：locale 决定数字千分位/小数点形态，timezone 决定 date 列墙钟日（展示/导出/ellipsis 三路共用） */
export interface CellFormatContext {
  locale: string
  /** null = 宿主本地时区（缺省行为） */
  timezone: string | null
}

/**
 * type 列格式化上下文解析器（宿主元素闭包；每实例创建一次，调用方逐格调用返回函数）：
 * - `locale`：自身 `locale` 属性 > config-provider locale > 全局 locale（resolveElementLocale 链）；
 * - `timezone`：`timezone` 属性（IANA 名）；缺省 '' = null（宿主本地时区，零破坏）；
 *   非法回落 null + devWarn 一次（闭包内去重）。
 * 按原始输入组签名 memo（自身 locale/timezone + provider + 全局 locale 四元组）：
 * locale/timezone 均在宿主 observedAttributes（值变化必经全量渲染），签名再纳入注入侧输入——
 * 渲染因注入变化重入时 memo 正确失效不滞留旧值；逐格调用路径上的 Intl 构造只发生一次。
 * `componentTag` 仅决定告警前缀（共享模块复用方传各自标签，缺省 oas-table）。
 */
export function createCellFormatResolver(host: Element, componentTag = 'oas-table'): () => CellFormatContext {
  let warned = false
  let memo: (CellFormatContext & { sig: string }) | null = null
  return (): CellFormatContext => {
    const ownLocale = host.getAttribute('locale') ?? ''
    const rawTimezone = (host.getAttribute('timezone') ?? '').trim()
    const providerLocale = findConfigProvider(host)?.getAttribute('locale') ?? ''
    const sig = `${ownLocale}\u0000${rawTimezone}\u0000${providerLocale}\u0000${getLocaleName()}`
    if (memo && memo.sig === sig) return memo
    let timezone: string | null = null
    if (rawTimezone !== '') {
      if (isSupportedTimezone(rawTimezone)) {
        timezone = rawTimezone
      } else if (!warned) {
        warned = true
        devWarn(`[${componentTag}] 非法 timezone "${rawTimezone}"，date 列已回落宿主本地时区`)
      }
    }
    const next = { sig, locale: resolveElementLocale(host, ownLocale), timezone }
    memo = next
    return next
  }
}
