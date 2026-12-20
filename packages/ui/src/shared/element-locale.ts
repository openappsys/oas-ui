/**
 * element-locale —— 组件生效 locale 解析的共享纯函数。
 *
 * 候选链顺序（与全库组件一致）：组件自身 `locale` 属性（非空）优先 →
 * 最近 `<oas-config-provider>` 的 `locale` 属性 → 全局 i18n locale（getLocaleName）。
 *
 * 每级候选三段校验后返回，任一段不过即跳到下一级候选（最终兜底 fallback，缺省 `en-US`）：
 * 1. `normalizeLocaleTag`（core/locale-tag，零 DOM）：下划线历史写法归一为连字符
 *    （`de_DE` → `de-DE`），与 i18n 文案 locale 口径一致——`getCanonicalLocales` 对
 *    下划线写法抛 RangeError，直接透传会把合法写法误弃；
 * 2. `Intl.getCanonicalLocales`：结构合法性（catch → null）；
 * 3. 支持度探针（`isSupported` 参数，可按消费者注入）：判定规范化标签是否被目标 Intl
 *    能力支持。默认探针为 `Intl.NumberFormat.supportedLocalesOf`（table / rate / chart
 *    等数值格式化消费者）；relative-time 注入 `RelativeTimeFormat` 探针、calendar 系注入
 *    `DateTimeFormat` 探针——不同 Intl 能力的支持集存在差异（如 `lag` / `lkt` / `mgo` /
 *    `za` / `zha` / `zyb` 仅 RTF/DTF 支持），探针错用会把消费者本可用的 locale 误弃，
 *    放行不支持的标签则会让构造器静默回落宿主默认 locale（跨宿主漂移），故必须与
 *    消费者构造器同源。
 * 合法标签返回规范化形态（如 `zh-hans-cn` → `zh-Hans-CN`）。
 */
import { findConfigProvider } from '@oas-ui/core/config-context'
import { normalizeLocaleTag } from '@oas-ui/core/locale-tag'
import { getLocaleName } from '@oas-ui/i18n/registry'

/** 支持度探针：入参为规范化后的标签，返回该消费者 Intl 能力是否支持（决定候选取舍） */
export type LocaleSupportProbe = (tag: string) => boolean

/** 默认探针：`Intl.NumberFormat` 支持度（数值格式化消费者的同源口径） */
const defaultNumberFormatProbe: LocaleSupportProbe = (tag) => Intl.NumberFormat.supportedLocalesOf([tag]).length > 0

/** 单个 locale 标签的合法性 + 消费者支持度；任一不过返回 null（不抛错、不误收） */
function canonicalLocaleTag(tag: string, isSupported: LocaleSupportProbe): string | null {
  const normalized = normalizeLocaleTag(tag)
  try {
    const [canonical] = Intl.getCanonicalLocales(normalized)
    if (!canonical) return null
    return isSupported(canonical) ? canonical : null
  } catch {
    return null
  }
}

/**
 * 从候选链取第一个合法且受支持的 locale（下划线归一 + BCP 47 规范化 + 支持度校验），
 * 全非法回落 fallback。纯函数（无元素参与）——`resolveElementLocale` 与
 * relative-time 的 `resolveRelativeLocale` 共用同一实现，保证全库 locale 口径一致；
 * 支持度校验按消费者经 `isSupported` 注入（缺省 NumberFormat 探针）。
 */
export function resolveLocaleCandidates(
  candidates: ReadonlyArray<string | null | undefined>,
  fallback = 'en-US',
  isSupported: LocaleSupportProbe = defaultNumberFormatProbe,
): string {
  for (const candidate of candidates) {
    if (typeof candidate !== 'string') continue
    const trimmed = candidate.trim()
    if (!trimmed) continue
    const canonical = canonicalLocaleTag(trimmed, isSupported)
    if (canonical) return canonical
  }
  return fallback
}

/**
 * 组件生效 locale：候选链（自身属性 → config-provider → 全局）取第一个合法且受支持的
 * 标签，规范化返回；全部非法回落 `en-US`。`ownLocale` 为组件自身 `locale` 属性原始值
 * （可空）；`isSupported` 支持度探针按消费者注入（可空 → 缺省 NumberFormat 探针）。
 */
export function resolveElementLocale(el: Element, ownLocale?: string | null, isSupported?: LocaleSupportProbe): string {
  return resolveLocaleCandidates(
    [ownLocale, findConfigProvider(el)?.getAttribute('locale'), getLocaleName()],
    'en-US',
    isSupported ?? defaultNumberFormatProbe,
  )
}
