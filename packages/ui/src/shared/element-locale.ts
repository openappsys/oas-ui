/**
 * element-locale —— 组件生效 locale 解析的共享纯函数。
 *
 * 候选链顺序与 calendar / relative-time 一致（本模块额外做下划线归一与 Intl 支持度强校验）：
 * 组件自身 `locale` 属性（非空）优先 →
 * 最近 `<oas-config-provider>` 的 `locale` 属性 → 全局 i18n locale（getLocaleName）。
 *
 * 每级候选三段校验后返回，任一段不过即跳到下一级候选（最终兜底 `en-US`）：
 * 1. `normalizeLocaleTag`（core/locale-tag，零 DOM）：下划线历史写法归一为连字符
 *    （`de_DE` → `de-DE`），与 i18n 文案 locale 口径一致——`getCanonicalLocales` 对
 *    下划线写法抛 RangeError，直接透传会把合法写法误弃；
 * 2. `Intl.getCanonicalLocales`：结构合法性（catch → null）；
 * 3. `Intl.NumberFormat.supportedLocalesOf`：支持性——`und` / `xx` 等结构合法但不被
 *    NumberFormat 支持的标签若被误收，构造器会静默回落宿主默认 locale，重新引入
 *    跨宿主漂移，故必须显式拒绝。
 * 合法标签返回规范化形态（如 `zh-hans-cn` → `zh-Hans-CN`）。
 */
import { findConfigProvider } from '@oas-ui/core/config-context'
import { normalizeLocaleTag } from '@oas-ui/core/locale-tag'
import { getLocaleName } from '@oas-ui/i18n/registry'

/** 单个 locale 标签的合法性 + NumberFormat 支持性；任一不过返回 null（不抛错、不误收） */
function canonicalLocaleTag(tag: string): string | null {
  const normalized = normalizeLocaleTag(tag)
  try {
    const [canonical] = Intl.getCanonicalLocales(normalized)
    if (!canonical) return null
    return Intl.NumberFormat.supportedLocalesOf([canonical]).length > 0 ? canonical : null
  } catch {
    return null
  }
}

/**
 * 组件生效 locale：候选链（自身属性 → config-provider → 全局）取第一个合法且受支持的
 * 标签，规范化返回；全部非法回落 `en-US`。`ownLocale` 为组件自身 `locale` 属性原始值（可空）。
 */
export function resolveElementLocale(el: Element, ownLocale?: string | null): string {
  const providerLocale = findConfigProvider(el)?.getAttribute('locale') ?? null
  const candidates: Array<string | null | undefined> = [ownLocale, providerLocale, getLocaleName()]
  for (const candidate of candidates) {
    if (typeof candidate !== 'string') continue
    const trimmed = candidate.trim()
    if (!trimmed) continue
    const canonical = canonicalLocaleTag(trimmed)
    if (canonical) return canonical
  }
  return 'en-US'
}
