/**
 * 信用卡号纯表现层工具（`formatter="credit-card"` 预设的内核）。
 *
 * 边界：**纯函数、无副作用、无持久化、无网络**——只做「输入文本 → 显示文本 / 数字序列」的
 * 格式与识别，不缓存、不落盘、不上报任何卡号。合规免责见组件文档（不使你 PCI 合规，
 * 真实收款走支付 SDK，永不记录完整卡号）。
 *
 * 品牌识别只用**前缀规则 + 通用图形标识**，不含任何品牌官方 logo（图标由
 * `@oas-ui/icons` 注册表提供通用卡形，宿主可 `registerIcon` 覆盖）。
 */

/** 可识别的卡品牌（联合类型，宿主可做穷举判断） */
export type CardBrand = 'visa' | 'mastercard' | 'amex' | 'unionpay' | 'jcb' | 'diners'

/** 全部品牌（稳定顺序：文档表格 / 测试 / 宿主遍历用） */
export const CARD_BRANDS: readonly CardBrand[] = ['visa', 'mastercard', 'amex', 'unionpay', 'jcb', 'diners']

/**
 * 各品牌最大数字位数（分组显示的上限依据，同时决定内层 `maxlength`）。
 * `unknown` 为尚未识别出品牌时的默认档：按通用 16 位（4-4-4-4）处理。
 */
const MAX_DIGITS: Record<CardBrand | 'unknown', number> = {
  visa: 16,
  mastercard: 16,
  amex: 15,
  unionpay: 19,
  jcb: 19,
  diners: 14,
  unknown: 16,
}

/** 数字字符判定（不用正则字面量，避免全角/其它 Unicode 数字混入） */
function isDigit(ch: string | undefined): boolean {
  return ch !== undefined && ch >= '0' && ch <= '9'
}

/**
 * 全角数字归一：`０-９`（U+FF10–U+FF19）→ `0-9`。
 * 中文输入法下粘贴常带全角数字，不归一会让整段卡号被当成非法字符丢掉。
 */
function normalizeDigits(text: string): string {
  let out = ''
  for (const ch of text) {
    const code = ch.charCodeAt(0)
    out += code >= 0xff10 && code <= 0xff19 ? String.fromCharCode(code - 0xff10 + 48) : ch
  }
  return out
}

/** 文本清洗：全角数字归一后只保留 ASCII 数字（空格 / 连字符 / 点号 / 其它字符一律剔除） */
export function stripCardDigits(text: string): string {
  let out = ''
  for (const ch of normalizeDigits(text)) if (isDigit(ch)) out += ch
  return out
}

/**
 * 品牌前缀表（公开契约）：
 * `4` visa / `51-55` mastercard / `34`·`37` amex / `62` unionpay / `35` jcb / `30`·`36`·`38` diners。
 * 前缀位数不足（如只输入 `3`）无法判定 → `null`（UI 侧不显示品牌标识）。
 */
export function detectCardBrand(text: string): CardBrand | null {
  const digits = stripCardDigits(text)
  if (digits.length === 0) return null
  if (digits[0] === '4') return 'visa'
  if (digits[0] === '5' && digits.length >= 2 && digits[1]! >= '1' && digits[1]! <= '5') return 'mastercard'
  if (digits[0] === '3') {
    if (digits.length < 2) return null
    const second = digits[1]!
    if (second === '4' || second === '7') return 'amex'
    if (second === '5') return 'jcb'
    if (second === '0' || second === '6' || second === '8') return 'diners'
    return null
  }
  if (digits[0] === '6' && digits.length >= 2 && digits[1] === '2') return 'unionpay'
  return null
}

/** 品牌（或 `null` = 未识别）对应的最大数字位数 */
export function cardMaxDigits(brand: CardBrand | null): number {
  return MAX_DIGITS[brand ?? 'unknown']
}

/** 按品牌取分组模板：Amex 4-6-5，其余一律 4-4-4-4...（末组可不足 4 位） */
function groupSizes(brand: CardBrand | null): number[] | null {
  return brand === 'amex' ? [4, 6, 5] : null
}

/** 数字序列按分组模板切段并插入空格（不产生首尾空格） */
function groupDigits(digits: string, brand: CardBrand | null): string {
  const sizes = groupSizes(brand)
  const parts: string[] = []
  let i = 0
  while (i < digits.length) {
    const size = sizes === null ? 4 : (sizes[parts.length] ?? 4)
    parts.push(digits.slice(i, i + size))
    i += size
  }
  return parts.join(' ')
}

/**
 * 清洗 + 按品牌上限裁剪（组件内部使用：原始值语义）。
 * 每次都重新识别品牌，因此 `4` 开头的 16 位卡切到 `4` 开头之外的前缀时会重新按新品牌裁剪。
 */
export function toCardDigits(text: string): string {
  const digits = stripCardDigits(text)
  return digits.slice(0, cardMaxDigits(detectCardBrand(digits)))
}

/** 卡号显示格式化：清洗 → 识别品牌 → 分组。幂等（对已格式化的显示值再次调用结果不变） */
export function formatCardNumber(text: string): string {
  const digits = toCardDigits(text)
  return groupDigits(digits, detectCardBrand(digits))
}

/** 某品牌满额显示长度（含分组空格）：Amex 15 位 → 17，通用 16 位 → 19，19 位卡 → 23 */
export function cardDisplayMax(brand: CardBrand | null): number {
  const max = cardMaxDigits(brand)
  return groupDigits('0'.repeat(max), brand).length
}

/**
 * Luhn（模 10）校验：入参可带空格/连字符/全角数字（先清洗）。
 *
 * 只验证校验位本身，**不判断长度与品牌**——因此 `0` / `0000000000000000` 这类
 * 数学上自洽的串会通过；真实场景请与位数、品牌规则组合（见组件文档示例）。
 * 空串或无非数字字符 → `false`（空值不是合法卡号）。
 */
export function luhnCheck(text: string): boolean {
  const digits = stripCardDigits(text)
  if (digits.length === 0) return false
  let sum = 0
  let double = false
  for (let i = digits.length - 1; i >= 0; i--) {
    let value = digits.charCodeAt(i) - 48
    if (double) {
      value *= 2
      if (value > 9) value -= 9
    }
    sum += value
    double = !double
  }
  return sum % 10 === 0
}

/** 显示文本中前 `count` 个数字之后的光标位置（供组件的光标保持逻辑使用） */
export function displayIndexForDigit(display: string, count: number): number {
  let seen = 0
  let pos = 0
  while (pos < display.length && seen < count) {
    if (isDigit(display[pos])) seen++
    pos++
  }
  return pos
}

/** 显示文本中前 `pos` 个字符里的数字个数（供组件的光标保持逻辑使用） */
export function countDigitsBefore(display: string, pos: number): number {
  let seen = 0
  const end = Math.min(pos, display.length)
  for (let i = 0; i < end; i++) if (isDigit(display[i])) seen++
  return seen
}

/** 是否分组分隔符（当前位置的字符不是数字但有内容 → 分隔符） */
export function isCardSeparator(ch: string | undefined): boolean {
  return ch !== undefined && ch !== '' && !isDigit(ch)
}
