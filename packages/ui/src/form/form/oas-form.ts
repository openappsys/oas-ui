import { OASElement } from '@oas-ui/core/oas-element'
import { devWarn } from '../../shared/dev-warn.js'

/** 表单控件读取器：返回该控件的表单值（字符串形态；复杂控件返回 JSON 字符串） */
type FormControlReader = (el: Element) => string

/** 表单控件写入器：把初始值/reset 值写回控件（与读取器同通道：value / model-value / checked） */
type FormControlWriter = (el: Element, value: string) => void

/**
 * 表单控件注册表：collectFields 收集这些 tag 下带 `name` 的元素，并用其读取器取值。
 * 内置常用控件 + 特殊通道（checkbox 用 value property 写入、switch 用 checked 态），可 registerFormControl 扩展。
 */
const FORM_CONTROLS = new Map<string, FormControlReader>()

const FORM_CONTROL_WRITERS = new Map<string, FormControlWriter>()

/** 控件值通道：value 属性为默认；model-value 通道用于复用该受控属性的复合控件（事件回写也必须走同一属性） */
type ValueChannel = 'value' | 'model-value'

const FORM_CONTROL_CHANNELS = new Map<string, ValueChannel>()

/**
 * 事件回写豁免控件：这些控件的 `oas-change detail.value` 是「由列表派生的只读汇总」，
 * 写回无意义且有害——
 * - upload：`value` 是 `[{ name, size, type }]` 元数据（无法还原 File），`value` 属性也不是它的
 *   受控通道。回写只会在宿主上留下失效快照；一旦将来组件侧监听 value 属性，还会经写通道把
 *   列表按「缺 url 的记录」清空（反噬文件列表）。故只派 `oas-values-change`，不回写。
 * 其余控件（input/select/transfer…）语义不变，仍走 `writeBackFieldValue` 的属性回写。
 */
const NO_WRITEBACK_CONTROLS = new Set(['oas-upload'])

/**
 * reset 时改走字段自身 form-associated 基线（`formResetCallback`）的控件。
 *
 * upload 的列表条目是 File 对象，文件体无法序列化进表单值 JSON（读取器只给
 * `[{name,size,type}]` 元数据）；reset 经 writer 通道回写时，「无 url 的元数据记录」
 * 会被 writer 过滤丢弃——挂载后用 `files` property 预置的列表因此被清空，而不是
 * 恢复基线（文件体在表单值里本就没有）。字段自身已维护 reset 基线（`initialFiles`：初始渲染/受控写入
 * 跟随刷新、用户交互置脏后冻结），委托即保留原始 File 引用，且与原生 reset 同语义。
 * 表单有显式 initial-values 覆盖时不走委托：表单级基线优先，且回显记录
 * （{name,url}）本就可 JSON 还原——两种形态各自恢复到正确形态。
 */
const RESET_VIA_FORM_CALLBACK = new Set(['oas-upload'])

/** 值安全归一：`[`/`{` 前缀（数组/对象 JSON）重新 stringify，保持合法 JSON */
function normalizeValue(raw: string): string {
  if (raw === '') return ''
  if (raw.startsWith('[') || raw.startsWith('{')) {
    try {
      return JSON.stringify(JSON.parse(raw))
    } catch {
      return raw
    }
  }
  return raw
}

const defaultReader: FormControlReader = (el) => normalizeValue(el.getAttribute('value') ?? '')

const defaultWriter: FormControlWriter = (el, value) => el.setAttribute('value', value)

/**
 * 复合控件空值归一：把「空容器 JSON」读作 `''`。
 *
 * 复合控件的清空/受控写入写出的是空容器而不是空串——`oas-matrix` 清空写 `{}`，
 * `oas-rank` / `oas-checkbox-group` 写 `[]`，`oas-time-picker` 范围模式受控写入空数组时
 * 得到 `[]` / `["",""]`。不归一则 `rules.required` 永远放行（`'{}' !== ''`），
 * 与 chips-input / upload 读取器的空值口径不一致。
 * 判据：空数组、全空串数组、无自有键的对象 = 空值；非法 JSON 原样返回（由 normalizeValue 兜底）。
 */
function normalizeEmptyContainer(raw: string): string {
  const normalized = normalizeValue(raw)
  if (normalized === '') return ''
  const head = normalized[0]
  if (head !== '[' && head !== '{') return normalized
  try {
    const parsed: unknown = JSON.parse(normalized)
    if (Array.isArray(parsed)) {
      const empty = parsed.every((item) => item === '' || item === null)
      return empty ? '' : normalized
    }
    if (parsed !== null && typeof parsed === 'object' && Object.keys(parsed).length === 0) return ''
  } catch {
    /* 非法 JSON：保持原串（与既有读值口径一致） */
  }
  return normalized
}

/** 数字路径段（数组下标） */
const INDEX_SEGMENT = /^\d+$/

/** 名称路径缓存：嵌套解析在提交/值同步高频路径上，避免重复解析 */
const NAME_PATH_CACHE = new Map<string, string[]>()

/**
 * 字段 name 路径解析（嵌套 values 语义，D10）：
 * `users.0.name` / `users[0].name` / `a[0][1].b` → 段数组；数字段即数组下标。
 * 不含路径语法的普通名解析为单段——组装结果与扁平结构一致，既有用法天然向后兼容。
 * 安全：保留键段（`__proto__`/`prototype`/`constructor`）整块拒绝（返回 null）——
 * 否则 `__proto__.x` 路径会把值写到 Object.prototype 上（原型污染，coder review 实测复现）。
 */
const FORBIDDEN_SEGMENT = new Set(['__proto__', 'prototype', 'constructor'])
export function parseNamePath(name: string): string[] | null {
  const cached = NAME_PATH_CACHE.get(name)
  if (cached) return cached.length > 0 ? cached : null
  const segments = name
    .replace(/\[(\d+)\]/g, '.$1')
    .split('.')
    .filter((s) => s !== '')
  if (segments.some((s) => FORBIDDEN_SEGMENT.has(s))) {
    NAME_PATH_CACHE.set(name, [])
    return null
  }
  const result = segments.length > 0 ? segments : [name]
  NAME_PATH_CACHE.set(name, result)
  return result
}

/**
 * 路径规范键：`parseNamePath` 的段数组按点号拼回（`users[0].name` / `users.0.name` 同为
 * `users.0.name`）。保留键段返回 null（与 parseNamePath 同判据）。
 * setErrors / clearErrors / 注入错误与字段匹配统一走该键。
 */
export function canonicalNamePath(name: string): string | null {
  const segments = parseNamePath(name)
  return segments === null ? null : segments.join('.')
}

/** 按路径段读取嵌套值（中途缺失返回 undefined） */
function readPath(source: Record<string, unknown> | undefined, segments: string[]): unknown {
  let current: unknown = source
  for (const segment of segments) {
    if (current === null || typeof current !== 'object') return undefined
    // 只读自有属性（原型链上的 toString 等继承成员不是数据——否则继承函数会被当字段值）
    if (!Object.hasOwn(current, segment)) return undefined
    current = (current as Record<string, unknown>)[segment]
  }
  return current
}

/** 按路径段写入嵌套值（中途结构缺失时按下一段类型自动创建数组/对象） */
function writePath(target: Record<string, unknown>, segments: string[], value: string): void {
  let cursor: unknown = target
  for (let i = 0; i < segments.length - 1; i++) {
    const segment = segments[i]!
    const childIsIndex = INDEX_SEGMENT.test(segments[i + 1]!)
    const container = cursor as Record<string, unknown>
    let next: unknown = container[segment]
    if (next === null || typeof next !== 'object') {
      next = childIsIndex ? [] : {}
      container[segment] = next
    }
    cursor = next
  }
  const last = segments[segments.length - 1]!
  ;(cursor as Record<string, unknown>)[last] = value
}

/** 普通对象判定（setValues patch 遍历用） */
function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/**
 * 把嵌套 patch 展开为 [路径段, 叶子值] 并逐个回调：数组按下标展开，对象按键递归；
 * 保留键段跳过（与 parseNamePath 同判据，防原型污染）；空对象/空数组不产生叶子。
 *
 * `stopAt` 命中即整值回调并停止下钻：字段名本身就是数组值容器时（array of enum →
 * `oas-checkbox-group` 单字段 `tags`），按下标展开会得到 `tags.0` 等不存在的字段名，
 * 值静默丢失。容器（如 `oas-form-list` 的 `users`）不在字段表内，照常下钻写行字段。
 */
function walkPatch(
  value: unknown,
  segments: string[],
  apply: (segments: string[], value: unknown) => void,
  stopAt?: { has(key: string): boolean },
): void {
  if (segments.length > 0 && stopAt?.has(segments.join('.'))) {
    apply(segments, value)
    return
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => walkPatch(item, [...segments, String(index)], apply, stopAt))
    return
  }
  if (isPlainObject(value)) {
    for (const key of Object.keys(value)) {
      if (FORBIDDEN_SEGMENT.has(key)) continue
      walkPatch(value[key], [...segments, key], apply, stopAt)
    }
    return
  }
  if (segments.length > 0) apply(segments, value)
}

function register(
  tags: string[],
  reader?: FormControlReader,
  writer?: FormControlWriter,
  channel: ValueChannel = 'value',
): void {
  for (const t of tags) {
    FORM_CONTROLS.set(t, reader ?? defaultReader)
    if (writer) FORM_CONTROL_WRITERS.set(t, writer)
    FORM_CONTROL_CHANNELS.set(t, channel)
  }
}

// 内置常用控件（默认读 value 属性；transfer 的受控值属性即 value，见 transfer.md）
register([
  'oas-input',
  'oas-textarea',
  'oas-select',
  'oas-auto-complete',
  'oas-cascader',
  'oas-tree-select',
  'oas-input-number',
  'oas-radio',
  'oas-radio-group',
  'oas-date-picker',
  'oas-slider',
  'oas-rate',
  'oas-pin-input',
  'oas-picker',
  'oas-transfer',
])
// 复合题型控件：受控通道即 `value` 属性（JSON 串），读值需把空容器归一为空串
//（matrix 清空写 `{}`、rank / checkbox-group 写 `[]`——否则 required 对「零作答」永远放行）。
// 写通道仍走默认 setAttribute('value')：initial-values / reset 基线与组件自身受控通道同源。
register(['oas-checkbox-group', 'oas-time-picker', 'oas-matrix', 'oas-rank'], (el) =>
  normalizeEmptyContainer(el.getAttribute('value') ?? ''),
)
// combobox：读 value property（无已选值时草稿文本即表单值，datalist 语义）；写仍走 value 属性通道。
// 未升级元素（真实 CDN 文档序升级：oas-form 先于子级 combobox 升级，模板 e2e 实抓）没有
// value property——undefined 不得进 normalizeValue（JSON.stringify(undefined) 得 undefined
// → raw.startsWith 崩溃，整表挂载失败），按空值处理。
register(
  ['oas-combobox'],
  (el) => {
    const v = (el as unknown as { value?: string | string[] }).value
    if (v === undefined) return ''
    return normalizeValue(typeof v === 'string' ? v : JSON.stringify(v))
  },
  (el, v) => el.setAttribute('value', v),
  'value',
)
// 特殊 model-value 通道（动态条目类复合控件只观察 model-value）
register(
  ['oas-dynamic-input'],
  (el) => normalizeValue(el.getAttribute('model-value') ?? ''),
  (el, v) => el.setAttribute('model-value', v),
  'model-value',
)
register(
  ['oas-dynamic-tags'],
  (el) => normalizeValue(el.getAttribute('model-value') ?? ''),
  (el, v) => el.setAttribute('model-value', v),
  'model-value',
)
// chips-input：value 通道（JSON 数组串，与 dynamic-tags 的 model-value 先例同型不同通道）。
// 空数组归一为 ''——否则用户删光 chip 后组件回写 value='[]'，required 永远放行
// （零 chip 也是空值语义，与 upload 读取器空列表归 '' 的口径一致）
register(
  ['oas-chips-input'],
  (el) => {
    const raw = el.getAttribute('value') ?? ''
    if (raw === '') return ''
    try {
      const parsed: unknown = JSON.parse(raw)
      if (Array.isArray(parsed) && parsed.length === 0) return ''
    } catch {
      /* 非法 JSON 走 normalizeValue 原样返回 */
    }
    return normalizeValue(raw)
  },
  (el, v) => el.setAttribute('value', v),
  'value',
)
register(['oas-checkbox'], undefined, (el, v) => {
  // 走 property setter：true-value/false-value 映射与布尔分发在 setter 内（setAttribute 会绕过，
  // initial-values/reset 无法驱动 checked 态——实抓）
  ;(el as unknown as { value: string }).value = v
})
register(
  ['oas-switch'],
  (el) => (el.hasAttribute('checked') ? 'true' : 'false'),
  (el, v) => el.toggleAttribute('checked', v === 'true'),
)
/**
 * upload：表单值 = 可提交文件的元数据 JSON（`[{ name, size, type }]`，空列表为 `''`）。
 * 依据组件 `value` 的既有语义（仅 File 条目可提交，`{name,url}` 回显记录无文件体不计入），
 * 因此 required 规则与原生 ElementInternals 的 valueMissing 判定完全一致；文件体走组件
 * 自身的原生 FormData 提交通道，不进 JSON 值。
 * 写通道（initial-values / reset 基线）接受回显记录 `[{ name, url, size? }]`：File 条目
 * 无法从 JSON 还原文件体，写回时按「清空 / 显示既有回显」处理。
 */
register(
  ['oas-upload'],
  (el) => {
    const files = (el as unknown as { files?: unknown }).files
    if (!Array.isArray(files)) return ''
    const meta: Array<{ name: string; size: number; type: string }> = []
    for (const entry of files) {
      if (entry instanceof File) {
        meta.push({ name: entry.webkitRelativePath || entry.name, size: entry.size, type: entry.type })
      }
    }
    return meta.length === 0 ? '' : JSON.stringify(meta)
  },
  (el, v) => {
    let records: Array<{ name: string; url: string; size?: number }> = []
    try {
      const parsed: unknown = JSON.parse(v === '' ? '[]' : v)
      if (Array.isArray(parsed)) {
        records = parsed.filter(
          (item): item is { name: string; url: string; size?: number } =>
            typeof item === 'object' &&
            item !== null &&
            typeof (item as { name?: unknown }).name === 'string' &&
            typeof (item as { url?: unknown }).url === 'string',
        )
      }
    } catch {
      records = []
    }
    ;(el as unknown as { files: unknown }).files = records
  },
)

/** 注册额外的表单控件（供自定义/未内置控件被 collectFields 收集）；返回注销函数 */
export function registerFormControl(
  tagName: string,
  reader?: (el: Element) => string | null,
  writer?: FormControlWriter,
): () => void {
  const tag = tagName.toLowerCase()
  FORM_CONTROLS.set(tag, reader ? (el) => reader(el) ?? '' : defaultReader)
  FORM_CONTROL_CHANNELS.set(tag, 'value')
  if (writer) FORM_CONTROL_WRITERS.set(tag, writer)
  else FORM_CONTROL_WRITERS.delete(tag)
  return () => {
    FORM_CONTROLS.delete(tag)
    FORM_CONTROL_WRITERS.delete(tag)
    FORM_CONTROL_CHANNELS.delete(tag)
  }
}

/**
 * 按控件的**已注册 writer** 写值（容器快照回填等外部写通道用）。
 *
 * 与表单自身的 initial-values / reset 回写走同一张 writer 注册表：复合控件（switch 的
 * checked 态、checkbox 的 property setter、`model-value` 通道的动态条目控件、宿主自定义
 * widget）只有经自己的 writer 才能落值，直接 `setAttribute('value')` 会被组件忽略——
 * 结构重建后用户编辑静默回退初始值。
 *
 * @returns true = 命中注册 writer 且已写入；false = 该 tag 未注册 writer（调用方自行回落 setAttribute）
 */
export function writeFormControlValue(element: Element, value: string): boolean {
  const writer = FORM_CONTROL_WRITERS.get(element.tagName.toLowerCase())
  if (!writer) return false
  writer(element, value)
  return true
}

/**
 * 按控件的**已注册 reader** 读值（与 `collectFields` 同一条读值通道）。
 *
 * 供行容器做「行复制 / 行交换」等不经过用户交互的值搬运：复合控件的值不在 `value` 属性上
 * （switch 是 checked 态、动态条目是 `model-value` 通道、自定义 widget 有自己 reader），
 * 直接读属性会静默错值。未注册 reader 的 tag 回落默认读值（`value` 属性）。
 */
export function readFormControlValue(element: Element): string {
  const reader = FORM_CONTROLS.get(element.tagName.toLowerCase()) ?? defaultReader
  return reader(element) ?? ''
}

/** 校验触发时机 */
export type ValidateTrigger = 'change' | 'blur' | 'input'
const TRIGGERS: ValidateTrigger[] = ['change', 'blur', 'input']

export interface Rule {
  required?: boolean
  message?: string
  minLength?: number
  maxLength?: number
  pattern?: string
  /** 内置手机号格式预设：中国大陆 11 位手机号段（1[3-9] 开头）；空值跳过（非 required 不拦截），与 pattern 空值语义一致 */
  phone?: boolean
  /** 内置邮箱格式预设：实用 RFC 子集（拒绝空白 / 多 @ / 缺段等明显非法，不过度严格）；空值跳过 */
  email?: boolean
  /** 自定义校验函数（property 通道；返回 true 通过 / string 为错误消息 / Promise 异步），在既有规则之后执行 */
  validator?: (value: string, values: Record<string, string>) => true | string | Promise<true | string>
  /** 字段级校验触发时机，覆盖表级 validate-trigger */
  validateTrigger?: ValidateTrigger
}

export type Rules = Record<string, Rule[]>

/** 错误严重档：error 阻断提交（role=alert），warning 仅提示（role=status，不置 aria-invalid、不阻断） */
export type ErrorSeverity = 'error' | 'warning'

/** 注入错误条目：path 为书写面路径（`users[0].name` / `users.0.name` 均可，内部归一为点号规范键） */
export interface FormError {
  path: string
  message: string
  severity?: ErrorSeverity
}

/**
 * 校验文案模板（validate-messages）：按规则类型覆盖 locale 默认文案。
 * 模板支持 `${min}` / `${max}` / `${value}` 占位插值；`default` 作为未命中具体 key 时的兜底。
 * property 通道为主（对象），字符串反射到 attribute（JSON）统一解析。
 */
export interface ValidateMessages {
  required?: string
  minLength?: string
  maxLength?: string
  pattern?: string
  /** 内置 phone 预设失败文案模板 */
  phone?: string
  /** 内置 email 预设失败文案模板 */
  email?: string
  /** 其余规则失败的兜底模板 */
  default?: string
}

/** 内置 phone 规则号段：中国大陆手机号（1[3-9] 开头共 11 位） */
const PHONE_PATTERN = /^1[3-9]\d{9}$/

/** 内置 email 规则：实用 RFC 子集——非空 local@非空 domain.非空 TLD，拒绝空白与多 @ 等明显非法 */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** 规则类型 → locale 默认文案 key（无专属文案的规则类型回落通用校验失败 form.validationFailed） */
const RULE_LOCALE_MESSAGE: Partial<Record<keyof ValidateMessages, string>> = {
  phone: 'form.invalidPhone',
  email: 'form.invalidEmail',
}

/** 表级 size 下发档位白名单（非法值不下发） */
const VALID_FORM_SIZES = ['small', 'medium', 'large'] as const

/** 模板插值：`${key}` 替换为 params[key]，未命中的占位原样保留（自有键判定，原型链成员不命中） */
function interpolate(tpl: string, params: Record<string, string | number>): string {
  return tpl.replace(/\$\{(\w+)\}/g, (m, k) => (Object.hasOwn(params, k) ? String(params[k]) : m))
}

const STYLE = `
:host {
  display: block;
  font-family: inherit;
}
:host([hidden]) {
  display: none;
}
form {
  display: block;
}
`

/** 表单实例自增号（错误位 id 的跨实例隔离） */
let formUid = 0

export class OASForm extends OASElement {
  /** 实例唯一后缀：错误位 id 的跨表单隔离（同页多表单同名字段不撞 id） */
  private readonly uid = `oas-form-${++formUid}`
  /** 本表单已向哪些字段组件转发过 status="error"（只清自己设的，不动宿主手设值） */
  private readonly statusForwarded = new WeakMap<Element, string | null>()
  static override get observedAttributes(): string[] {
    return [
      'rules',
      'layout',
      'gap',
      'label-align',
      'label-width',
      'inline',
      'disabled',
      'scroll-to-first-error',
      'validate-trigger',
      'initial-values',
      'size',
      'colon',
      'validate-messages',
    ]
  }

  private form: HTMLFormElement | null = null
  private _rules: Rules = {}
  /** rules property 通道（validator 等函数不可 JSON 序列化，仅存内存） */
  private _rulesProp: Rules | null = null
  private _rulesAttrRaw: string | null = null
  private _initialValues: Record<string, unknown> = {}
  private _initialProp: Record<string, unknown> | null = null
  private _initialAttrRaw: string | null = null
  /** 初始值写入标记：property 通道写入后强制下次 update 重放 */
  private _initialDirty = false
  /** 上次初始值写入的来源标记（attribute 原文；undefined 表示从未写入） */
  private _initialSource: string | null | undefined = undefined
  /** reset 基线：挂载时各字段初始值（initial-values 优先，否则取字段当前值） */
  private _initialSnapshot: Record<string, string> = {}
  private errors: Record<string, string> = Object.create(null)
  /**
   * 注入错误（宿主/上游容器经 setErrors 写入，如服务端校验返回、schema-form 数组级校验）。
   * 语义：**优先于规则错误直到该字段值再次变化**——值变即清该字段注入项，回落到规则错误。
   * 键为点号规范键（canonicalNamePath），同一键只保留最后一次注入。
   */
  private injectedErrors = new Map<string, { message: string; severity: ErrorSeverity }>()
  /** 当前生效的校验文案模板（attribute 解析或 property 通道，property 优先） */
  private _validateMessages: ValidateMessages = {}
  private _validateMessagesProp: ValidateMessages | null = null
  private _validateMessagesAttrRaw: string | null = null

  /** 单字段触发校验的序号令牌（异步 validator 竞态防护：只认最新一次结果） */
  private fieldValidateSeq = new Map<string, number>()

  /** Vue/React 会把 rules 识别为实例属性走 property 赋值；对象走 property 通道（支持 validator），字符串反射到 attribute */
  get rules(): Rules {
    return this._rules
  }
  set rules(value: Rules | string) {
    if (typeof value === 'string') {
      this.setAttribute('rules', value)
      return
    }
    this._rulesProp = value
    this._rulesAttrRaw = this.getAttribute('rules')
    if (this.hasRendered) this.update()
  }

  /** 表单初始值：JSON attribute + property 双通道，property 优先 */
  get initialValues(): Record<string, unknown> {
    return this._initialValues
  }
  set initialValues(value: Record<string, unknown> | string) {
    if (typeof value === 'string') {
      this.setAttribute('initial-values', value)
      return
    }
    this._initialProp = value
    this._initialAttrRaw = this.getAttribute('initial-values')
    this._initialDirty = true
    if (this.hasRendered) this.update()
  }

  /** 校验文案模板：property（对象，推荐）+ attribute（JSON 字符串）双通道，property 优先 */
  get validateMessages(): ValidateMessages {
    return this._validateMessages
  }
  set validateMessages(value: ValidateMessages | string) {
    if (typeof value === 'string') {
      this.setAttribute('validate-messages', value)
      return
    }
    this._validateMessagesProp = value
    this._validateMessagesAttrRaw = this.getAttribute('validate-messages')
    if (this.hasRendered) this.update()
  }

  /** 纯函数：SSR 快照与客户端渲染共用同一份模板，保证两路径结构严格一致 */
  private template(): string {
    return `
      <style>${STYLE}</style>
      <form part="form" novalidate>
        <slot></slot>
      </form>
    `
  }

  /** 缓存节点引用 + 绑定提交/字段值同步/校验触发事件（render 与水合路径共用） */
  private bind(): void {
    this.form = this.shadow.querySelector('form')
    this.form?.addEventListener('submit', (e: SubmitEvent) => {
      e.preventDefault()
      this.validateAndSubmit()
    })
    this.addEventListener('oas-input', ((e: CustomEvent<{ value: string; source?: string }>) => {
      const target = e.composedPath()[0]
      if (target instanceof Element && this.contains(target)) {
        // 搜索词事件（select/combobox/auto-complete 的过滤输入）不是字段值：
        // 写回会把已选值换成过滤词（C3 实抓），这里只承接真实输入
        if (e.detail?.source === 'search') return
        const written = String(e.detail.value)
        this.writeBackFieldValue(target, written)
        this.emitValuesChange(target.getAttribute('name'), written)
      }
    }) as EventListener)
    this.addEventListener('oas-change', ((e: CustomEvent) => {
      const target = e.composedPath()[0]
      if (!(target instanceof Element) || !this.contains(target)) return
      const detail = e.detail as Record<string, unknown> | null
      // detail 无 value 键的事件（如 calendar range 的 { start, end }）不参与值同步——
      // 读 undefined 会把字段刚写入的 value 抹成 ''（form × calendar range 交叉实抓）
      if (!detail || !('value' in detail)) return
      const v = detail.value
      // null（空值语义，如 input-number 未填）写空串而非 'null' 字符串
      const written = v === null || v === undefined ? '' : typeof v === 'string' ? v : JSON.stringify(v)
      this.writeBackFieldValue(target, written)
      this.emitValuesChange(target.getAttribute('name'), written)
    }) as EventListener)
    // 校验触发时机：事件与 effectiveTrigger 匹配的字段做单字段校验（注册在值同步之后，读到的是新值）
    // input 档把 oas-change 一并视为编辑事件：选择类控件（picker/select/slider/rate 等）
    // 只派 oas-change——文本系走 oas-input、选择系走 oas-change，同为「边编辑边校验」（I3 实抓：
    // picker 滚轮选值在默认 input 档永不触发字段校验）
    const triggerEvents: Array<[string, ValidateTrigger]> = [
      ['oas-change', 'change'],
      ['oas-blur', 'blur'],
      ['oas-input', 'input'],
      ['oas-change', 'input'],
    ]
    for (const [event, trigger] of triggerEvents) {
      this.addEventListener(event, ((e: CustomEvent) => {
        const target = e.composedPath()[0]
        if (!(target instanceof Element) || !this.contains(target)) return
        const name = target.getAttribute('name')
        if (!name) return
        if (this.effectiveTrigger(name) !== trigger) return
        this.validateFieldByTrigger(name, target)
      }) as EventListener)
    }
    // 实时清错：已显示错误的字段在输入时复校（改对即清），不改动 validate-trigger 语义。
    // 否则残留错误文案要等到用户点击按钮触发的 blur 才被移除，那一瞬的布局位移会把
    // 按钮从指针下顶走，click 落到最近公共祖先（form）而非按钮，吞掉这次提交。
    const clearOnEdit = ((e: CustomEvent) => {
      const target = e.composedPath()[0]
      if (!(target instanceof Element) || !this.contains(target)) return
      const name = target.getAttribute('name')
      if (!name) return
      const trig = this.effectiveTrigger(name)
      // 本事件已按该字段触发档走过一次校验（triggerEvents 循环）——不重复
      //（change/input 档的 oas-change 会同时命中两条监听，二轮 review 实抓重复校验）
      if (e.type === 'oas-input' && trig === 'input') return
      if (e.type === 'oas-change' && (trig === 'change' || trig === 'input')) return
      if (!Object.hasOwn(this.errors, name)) return
      this.validateFieldByTrigger(name, target)
    }) as EventListener
    this.addEventListener('oas-input', clearOnEdit)
    // 选择类控件同权清错（picker/select 等只派 oas-change）
    this.addEventListener('oas-change', clearOnEdit)
  }

  protected override render(): void {
    this.shadow.innerHTML = this.template()
    this.bind()
    this.update()
  }

  /** 真水合：校验 SSR 快照结构（form 元素存在）后直接接管，跳过 shadow 重建 */
  protected override hydrate(): boolean {
    if (!this.shadow.querySelector('form')) return false
    this.bind()
    return true
  }

  protected override update(): void {
    this.parseRules()
    this.parseInitialValues()
    this.parseValidateMessages()
    this.applyLayout()
    this.syncSizeToFields()
    this.maybeApplyInitialValues()
    this.syncDisabledToFields()
  }

  override disconnectedCallback(): void {
    // 对齐原生 fieldset 移除语义：离开表单即解除表单链路禁用（不自锁，重连后 update 重新同步）
    for (const { element } of this.collectFields()) {
      const field = element as { formDisabledCallback?: (d: boolean) => void }
      if (typeof field.formDisabledCallback === 'function') field.formDisabledCallback(false)
    }
    super.disconnectedCallback()
  }

  /**
   * 布局策略（优先级：inline > layout）：
   * - inline：form 元素为可换行 flex 行，项间距取 gap（默认 var(--oas-space-4)），
   *   标签强制左侧、label-width 自动（由 form-item 感知本属性自行适配）；
   * - layout="grid"：form 元素为 24 列 grid（gap 生效）；
   * - 其他值（含非法值）回退 vertical 块级。
   * 布局属性变化时通知各 form-item 重刷感知。
   */
  private applyLayout(): void {
    if (!this.form) return
    if (this.hasAttr('inline')) {
      this.form.style.display = 'flex'
      this.form.style.flexWrap = 'wrap'
      this.form.style.alignItems = 'flex-start'
      this.form.style.gap = this.getAttr('gap', 'var(--oas-space-4)')
      // 行内强制标签左侧；布局以 CSS 变量暴露，供消费者/主题层读取
      this.style.setProperty('--oas-form-layout', 'inline')
      this.style.setProperty('--oas-form-label-align', 'left')
    } else {
      this.style.removeProperty('--oas-form-layout')
      const layout = this.getAttr('layout', 'vertical')
      if (layout === 'grid') {
        this.form.style.display = 'grid'
        this.form.style.gridTemplateColumns = 'repeat(24, 1fr)'
        this.form.style.gap = this.getAttr('gap', '0')
        this.style.setProperty('--oas-form-layout', 'grid')
      } else {
        this.form.style.display = 'block'
        this.form.style.flexWrap = ''
        this.form.style.alignItems = ''
        this.form.style.gridTemplateColumns = ''
        this.form.style.gap = ''
        this.style.setProperty('--oas-form-layout', 'vertical')
      }
      // label-align 以 CSS 变量暴露（默认 top），供消费者/主题层读取；form-item 自身走 closest 读取
      const labelAlign = this.getAttr('label-align', 'top')
      if (labelAlign === 'left' || labelAlign === 'right' || labelAlign === 'top') {
        this.style.setProperty('--oas-form-label-align', labelAlign)
      } else {
        this.style.setProperty('--oas-form-label-align', 'top')
      }
    }
    for (const item of this.querySelectorAll('oas-form-item')) {
      ;(item as unknown as { refreshLayout?: () => void }).refreshLayout?.()
    }
  }

  private parseRules(): void {
    const raw = this.getAttribute('rules')
    if (this._rulesProp !== null && raw === this._rulesAttrRaw) {
      // property 通道保留引用语义（宿主原地改顶层键即时生效的既有契约；读点 Object.hasOwn 守卫已兜住原型链穿透）
      this._rules = this._rulesProp
      return
    }
    if (raw !== this._rulesAttrRaw) {
      this._rulesProp = null
      this._rulesAttrRaw = raw
    }
    try {
      const parsed = JSON.parse(raw ?? '{}') as Rules
      // 普通原型拷贝（getter 不暴露 null-proto 对象——宿主 hasOwnProperty/toString 可用）；
      // 继承成员穿透由两个读点的 Object.hasOwn 守卫兜底（null-proto 曾致 el.rules.hasOwnProperty 抛错）
      this._rules = parsed !== null && typeof parsed === 'object' ? Object.assign({}, parsed) : {}
    } catch {
      this._rules = {}
    }
  }

  private parseInitialValues(): void {
    const raw = this.getAttribute('initial-values')
    if (this._initialProp !== null && raw === this._initialAttrRaw) {
      this._initialValues = this._initialProp
      return
    }
    if (raw !== this._initialAttrRaw) {
      this._initialProp = null
      this._initialAttrRaw = raw
    }
    try {
      const parsed = JSON.parse(raw ?? '{}') as unknown
      this._initialValues =
        parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
          ? (parsed as Record<string, unknown>)
          : {}
    } catch {
      this._initialValues = {}
    }
  }

  /** 解析校验文案模板（attribute JSON / property 双通道，property 优先，非法 JSON 静默清空） */
  private parseValidateMessages(): void {
    const raw = this.getAttribute('validate-messages')
    if (this._validateMessagesProp !== null && raw === this._validateMessagesAttrRaw) {
      this._validateMessages = this._validateMessagesProp
      return
    }
    if (raw !== this._validateMessagesAttrRaw) {
      this._validateMessagesProp = null
      this._validateMessagesAttrRaw = raw
    }
    try {
      const parsed = JSON.parse(raw ?? '{}') as unknown
      this._validateMessages =
        parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as ValidateMessages) : {}
    } catch {
      this._validateMessages = {}
    }
  }

  /**
   * 表级 size 下发：给收集到的字段控件注入 data-form-size（通道属性，不回写字段自身 size）。
   * 字段自身显式 size 优先（跳过不下发）；form size 缺席/非法值时清除下发标记。
   * 字段消费链：自身 size > data-form-size > config-provider 注入 > 默认档。
   */
  private syncSizeToFields(): void {
    const raw = this.getAttribute('size')
    const valid =
      raw != null && raw !== '' && (VALID_FORM_SIZES as readonly string[]).includes(raw) ? (raw as string) : null
    // 尺寸下发面向全部注册控件（含无 name 的展示性控件——不参与值收集但视觉应随表级尺寸）
    const selector = [...FORM_CONTROLS.keys()].join(',')
    for (const element of this.querySelectorAll(selector)) {
      const own = element.getAttribute('size')
      const effective = valid !== null && (own == null || own === '') ? valid : null
      if (effective !== null) element.setAttribute('data-form-size', effective)
      else element.removeAttribute('data-form-size')
      // 动态下发通道：属性变化不触发字段重渲染（data-form-size 不在字段 observedAttributes），
      // form-associated 字段经 formSizeCallback 立即重渲染；其余注册控件兜底 requestUpdate
      const el = element as { formSizeCallback?: (s: string | null) => void; requestUpdate?: () => void }
      if (typeof el.formSizeCallback === 'function') el.formSizeCallback(effective)
      else if (typeof el.requestUpdate === 'function') el.requestUpdate()
    }
  }

  private collectFields(): Array<{ name: string; element: Element }> {
    const fields: Array<{ name: string; element: Element }> = []
    const selector = [...FORM_CONTROLS.keys()].join(',')
    for (const element of this.querySelectorAll(selector)) {
      const name = element.getAttribute('name')
      if (name) fields.push({ name, element })
    }
    return fields
  }

  private readValue(element: Element): string {
    const reader = FORM_CONTROLS.get(element.tagName.toLowerCase()) ?? defaultReader
    return reader(element)
  }

  private writeValue(element: Element, value: string): void {
    const writer = FORM_CONTROL_WRITERS.get(element.tagName.toLowerCase()) ?? defaultWriter
    writer(element, value)
  }

  /** 字段事件回写：model-value 通道控件写 model-value，其余写 value（写错属性会被组件忽略，值静默丢失） */
  private writeBackFieldValue(element: Element, written: string): void {
    const tag = element.tagName.toLowerCase()
    // 派生只读值控件（upload）跳过回写，只派 values-change（见 NO_WRITEBACK_CONTROLS 注释）
    if (NO_WRITEBACK_CONTROLS.has(tag)) return
    if (FORM_CONTROL_CHANNELS.get(tag) === 'model-value') {
      this.writeValue(element, written)
      return
    }
    element.setAttribute('value', written)
  }

  private snapshotValues(): Record<string, string> {
    const values: Record<string, string> = Object.create(null)
    for (const { name, element } of this.collectFields()) values[name] = this.readValue(element)
    return values
  }

  /** 扁平快照 → 嵌套结构（点路径语法组装；普通名保持原样）。叶子值维持字符串形态不变；
   *  含保留键段（__proto__ 等）的路径被 parseNamePath 拒绝（null）——跳过该字段（不污染原型） */
  private nestValues(flat: Record<string, string>): Record<string, unknown> {
    const out: Record<string, unknown> = {}
    for (const [name, value] of Object.entries(flat)) {
      const path = parseNamePath(name)
      if (path === null) continue
      writePath(out, path, value)
    }
    return out
  }

  private stringifyInitial(v: unknown): string {
    if (v === null || v === undefined) return ''
    return typeof v === 'string' ? v : JSON.stringify(v)
  }

  /** 挂载后写入初始值（来源变化或 property 通道写入时重放，平时不碰用户编辑值） */
  private maybeApplyInitialValues(): void {
    const raw = this.getAttribute('initial-values')
    if (!this._initialDirty && raw === this._initialSource) return
    this._initialSnapshot = Object.create(null)
    this.applyInitialToFields(true)
    this._initialSource = raw
    this._initialDirty = false
  }

  /**
   * 按路径读取 initial-values 并写入字段（forceAll=true 全量重建基线；
   * false 只处理基线中还没有的字段——供 oas-form-list 等动态字段容器在创建字段后补放）。
   */
  private applyInitialToFields(forceAll: boolean): void {
    const source = this._initialValues
    for (const { name, element } of this.collectFields()) {
      if (!forceAll && Object.hasOwn(this._initialSnapshot, name)) continue
      // 保留键段路径（__proto__ 等）parseNamePath 判 null——null 不得进 readPath
      // （空数组会让 readPath 返回整个 initial-values 对象，写进字段）
      const path = parseNamePath(name)
      if (path === null) continue
      const v = readPath(source, path)
      const initial = v === undefined ? this.readValue(element) : this.stringifyInitial(v)
      this._initialSnapshot[name] = initial
      if (v !== undefined) this.writeValue(element, initial)
    }
  }

  /**
   * 为「初始值基线建立后才出现的字段」补写 initial-values（oas-form-list 等动态字段容器
   * 在首次创建行后调用）。已有基线的字段不重写（保护用户已编辑值）；表级 disabled 在场时
   * 同步到新字段（行创建晚于表级 syncDisabled 的补位）。无新字段时为安全空操作。
   */
  reapplyInitialValues(): void {
    const disabled = this.hasAttr('disabled')
    for (const { name, element } of this.collectFields()) {
      if (Object.hasOwn(this._initialSnapshot, name)) continue
      const path = parseNamePath(name)
      if (path === null) continue
      const v = readPath(this._initialValues, path)
      const initial = v === undefined ? this.readValue(element) : this.stringifyInitial(v)
      this._initialSnapshot[name] = initial
      if (v !== undefined) this.writeValue(element, initial)
      if (disabled) {
        const field = element as { formDisabledCallback?: (d: boolean) => void }
        if (typeof field.formDisabledCallback === 'function') field.formDisabledCallback(true)
      }
    }
  }

  /** 表单级 disabled 同步到所有字段：经 OASFormElement.formDisabledCallback 通道（字段内部并入 injectDisabled 解析），不回写 disabled 属性防自锁 */
  private syncDisabledToFields(): void {
    const disabled = this.hasAttr('disabled')
    for (const { element } of this.collectFields()) {
      const field = element as { formDisabledCallback?: (d: boolean) => void }
      if (typeof field.formDisabledCallback === 'function') field.formDisabledCallback(disabled)
    }
  }

  /** 字段最终禁用态：form-associated 字段读其 injectDisabled 解析结果（自身 disabled > 表单链路 > provider 注入 > 豁免），未升级元素按属性回退 */
  private isFieldDisabled(element: Element): boolean {
    const field = element as { injectDisabled?: () => boolean }
    if (typeof field.injectDisabled === 'function') return field.injectDisabled()
    return element.hasAttribute('disabled') || this.hasAttr('disabled')
  }

  private effectiveTrigger(name: string): ValidateTrigger {
    for (const rule of (Object.hasOwn(this._rules, name) ? this._rules[name] : undefined) ?? []) {
      if (rule.validateTrigger !== undefined && TRIGGERS.includes(rule.validateTrigger)) return rule.validateTrigger
    }
    const level = this.getAttr('validate-trigger', 'input')
    return TRIGGERS.includes(level as ValidateTrigger) ? (level as ValidateTrigger) : 'input'
  }

  /**
   * 字段无效态：host aria-invalid + 向支持 `status` 通道的组件（oas-input / oas-select 等）转发。
   * 为什么必须转发：自定义元素把可聚焦控件放在 shadow 内，host 上的 aria-invalid 读屏器看不到；
   * 组件自身的 status="error" 会把 aria-invalid 落到内层控件（NVDA 实测：聚焦时播报「无效」）。
   * 归属追踪：记录**改动前的原值**（null = 此前没有该属性），解除时原样还原——
   * 宿主手工设的 status（如 warning）在表单转有效后必须回到原值，而不是被删掉。
   */
  private applyFieldInvalid(element: Element, invalid: boolean): void {
    const el = element as HTMLElement
    const ctor = element.constructor as { observedAttributes?: readonly string[] }
    const hasStatusChannel = Array.isArray(ctor.observedAttributes) ? ctor.observedAttributes.includes('status') : false
    if (invalid) {
      el.setAttribute('aria-invalid', 'true')
      if (hasStatusChannel) {
        if (!this.statusForwarded.has(el)) this.statusForwarded.set(el, el.getAttribute('status'))
        el.setAttribute('status', 'error')
      }
      return
    }
    el.removeAttribute('aria-invalid')
    const prior = this.statusForwarded.get(el)
    if (prior !== undefined) {
      this.statusForwarded.delete(el)
      if (prior === null) el.removeAttribute('status')
      else el.setAttribute('status', prior)
    }
  }

  /** 单字段校验（validate-trigger 触发）：只更新该字段错误态，不派发表级事件 */
  private validateFieldByTrigger(name: string, element: Element): void {
    if (this.isFieldDisabled(element)) return
    // 异步竞态防护：连续触发时只认最新一次的结果（慢的旧 Promise 后落地不得覆盖新状态）
    const seq = (this.fieldValidateSeq.get(name) ?? 0) + 1
    this.fieldValidateSeq.set(name, seq)
    const apply = (message: string | null): void => {
      if (message === null) {
        delete this.errors[name]
        this.applyFieldInvalid(element, false)
        this.syncErrorText(element, null)
        return
      }
      this.errors[name] = message
      this.applyFieldInvalid(element, true)
      this.syncErrorText(element, message)
    }
    const result = this.firstFieldError(name, this.snapshotValues())
    if (typeof result === 'string') apply(result)
    else if (result === null) apply(null)
    else
      void result.then((r) => {
        if (this.fieldValidateSeq.get(name) === seq) apply(r)
      })
  }

  /** 单字段首个错误：无 → null；同步 → string；含异步 validator → Promise */
  private firstFieldError(name: string, values: Record<string, string>): string | null | Promise<string | null> {
    const value = values[name] ?? ''
    for (const rule of (Object.hasOwn(this._rules, name) ? this._rules[name] : undefined) ?? []) {
      const result = this.evalRule(rule, value, values)
      if (result !== null) return result
    }
    return null
  }

  /** 单条 rule 求值：required/minLength/maxLength/pattern/phone/email 先行，validator 最后跑 */
  private evalRule(rule: Rule, value: string, values: Record<string, string>): string | null | Promise<string | null> {
    if (rule.required && value === '') return this.ruleMessage('required', { value }, rule)
    if (rule.minLength !== undefined && value.length < rule.minLength) {
      return this.ruleMessage('minLength', { value, min: rule.minLength }, rule)
    }
    if (rule.maxLength !== undefined && value.length > rule.maxLength) {
      return this.ruleMessage('maxLength', { value, max: rule.maxLength }, rule)
    }
    if (rule.pattern && value !== '') {
      try {
        if (!new RegExp(rule.pattern).test(value)) return this.ruleMessage('pattern', { value }, rule)
      } catch {
        // 非法正则视为通过（既有行为）
      }
    }
    // 内置格式预设与 pattern 同口径：空值跳过（非 required 时「未填」不是格式错误）
    if (rule.phone && value !== '' && !PHONE_PATTERN.test(value)) return this.ruleMessage('phone', { value }, rule)
    if (rule.email && value !== '' && !EMAIL_PATTERN.test(value)) return this.ruleMessage('email', { value }, rule)
    if (rule.validator) {
      // 传给宿主 validator 的 values 转普通原型（同 detail 判据）
      const result = rule.validator(value, { ...values })
      const failed = this.validatorFallback(rule)
      const normalize = (r: true | string): string | null => (r === true ? null : typeof r === 'string' ? r : failed)
      if (result instanceof Promise) return result.then(normalize)
      return normalize(result)
    }
    return null
  }

  /** 规则失败文案优先级：rule.message 显式消息 > validate-messages 模板（${min}/${max}/${value} 插值）> locale 默认（phone/email 有专属文案，其余规则落通用校验失败） */
  private ruleMessage(key: keyof ValidateMessages, params: Record<string, string | number>, rule: Rule): string {
    if (typeof rule.message === 'string' && rule.message !== '') return rule.message
    const tpl = this._validateMessages[key] ?? this._validateMessages.default
    if (typeof tpl === 'string' && tpl !== '') return interpolate(tpl, params)
    return this.t(RULE_LOCALE_MESSAGE[key] ?? 'form.validationFailed')
  }

  /** validator 未返回 string 时的失败文案：rule.message > default 模板 > locale 默认 */
  private validatorFallback(rule: Rule): string {
    if (typeof rule.message === 'string' && rule.message !== '') return rule.message
    const dflt = this._validateMessages.default
    if (typeof dflt === 'string' && dflt !== '') return interpolate(dflt, { value: '' })
    return this.t('form.validationFailed')
  }

  /** 收集同步错误（invalid）与异步校验 promise（asyncJobs），validateAndSubmit 与 validate 共用（DOM 序由 mergeAsyncErrors 重排） */
  private collectInvalid(
    fields: Array<{ name: string; element: Element }>,
    values: Record<string, string>,
  ): {
    invalid: Array<{ name: string; element: Element | null; message: string }>
    asyncJobs: Array<{ name: string; element: Element; promise: Promise<string | null> }>
  } {
    const invalid: Array<{ name: string; element: Element | null; message: string }> = []
    const asyncJobs: Array<{ name: string; element: Element; promise: Promise<string | null> }> = []
    for (const { name, element } of fields) {
      if (this.isFieldDisabled(element)) continue
      const result = this.firstFieldError(name, values)
      if (result === null) continue
      if (typeof result === 'string') invalid.push({ name, element, message: result })
      else asyncJobs.push({ name, element, promise: result })
    }
    return { invalid, asyncJobs }
  }

  /** 聚合异步校验结果并入 invalid 并按字段 DOM 序重排，validateAndSubmit 与 validate 共用 */
  private async mergeAsyncErrors(
    fields: Array<{ name: string; element: Element }>,
    invalid: Array<{ name: string; element: Element | null; message: string }>,
    asyncJobs: Array<{ name: string; element: Element; promise: Promise<string | null> }>,
  ): Promise<Array<{ name: string; element: Element | null; message: string }>> {
    const resolved = await Promise.all(asyncJobs.map((job) => job.promise.then((message) => ({ job, message }))))
    for (const { job, message } of resolved) {
      if (message === null) continue
      // 同名去重替换：同步错误/注入错误先入队时按名字改写，不追加第二条
      //（追加会让 errors 载荷里后者覆盖前者，两条同名字段的排序也无从确定）
      const existing = invalid.find((item) => item.name === job.name)
      if (existing) {
        existing.message = message
        existing.element ??= job.element
        continue
      }
      invalid.push({ name: job.name, element: job.element, message })
    }
    // 混合同步/异步 validator 时按字段 DOM 序重排——首错必须是文档序第一个错误字段（同步项先入队、异步 append 在后会错位）。
    // 无对应字段的注入错误（数组级路径）排在所有字段之后：它没有可聚焦落点，不得抢占 scroll-to-first
    const order = new Map(fields.map((f, i) => [f.name, i]))
    invalid.sort(
      (a, b) => (order.get(a.name) ?? Number.POSITIVE_INFINITY) - (order.get(b.name) ?? Number.POSITIVE_INFINITY),
    )
    return invalid
  }

  private validateAndSubmit(): void {
    const values = this.snapshotValues()
    this.errors = Object.create(null)
    const fields = this.collectFields()
    // 提交为最高优先级：作废所有在途的字段级异步校验。默认 input 档下每次击键都可能起一笔
    // 异步校验，若用户在它落地前提交，其延迟结果会在 finalize 之后写回，覆盖提交终态
    // （提交通过却仍标红 / 提交失败的错误被静默清掉）——实抓竞态。
    // 用 clear() 而非按 name 逐个 bump：可一并覆盖「在途期间被移除/改名、collectFields 收不到」的字段
    this.fieldValidateSeq.clear()
    const { invalid, asyncJobs } = this.collectInvalid(fields, values)

    if (asyncJobs.length === 0) {
      this.mergeInjectedErrors(invalid, fields)
      this.finalizeValidation(values, fields, invalid)
      return
    }
    // 与 validate() 同序：**先聚合异步结果、再并入注入错误**。反过来（先并入注入、后 append 异步）
    // 会让异步文案覆盖注入文案，违反「服务端错误优先」契约——两条路径必须同序。
    void this.mergeAsyncErrors(fields, invalid, asyncJobs).then((iv) => {
      this.mergeInjectedErrors(iv, fields)
      this.finalizeValidation(values, fields, iv)
    })
  }

  /** 校验收尾：aria/错误文案同步 → 派发事件 → scroll-to-first-error 定位 */
  private finalizeValidation(
    values: Record<string, string>,
    fields: Array<{ name: string; element: Element }>,
    invalid: Array<{ name: string; element: Element | null; message: string }>,
  ): void {
    this.errors = Object.create(null)
    for (const { name, message } of invalid) this.errors[name] = message
    for (const { name, element } of fields) {
      const bad = Object.hasOwn(this.errors, name)
      this.applyFieldInvalid(element, bad)
      this.syncErrorText(element, bad ? this.errors[name]! : null)
    }
    this.syncInjectedWarnings(fields)
    if (invalid.length === 0) {
      this.emit('submit', { values: this.nestValues(values) })
    } else {
      // 载荷出包转普通原型（宿主对 detail.errors 调 hasOwnProperty/toString 不应炸——与 el.rules getter 同判据）
      this.emit('validate-fail', { errors: { ...this.errors }, values: this.nestValues(values) })
      const first = invalid[0]!.element
      if (this.hasAttr('scroll-to-first-error') && first) this.revealField(first)
    }
  }

  /** 聚焦首个错误字段控件并滚动进视口；prefers-reduced-motion 时瞬跳 */
  private revealField(element: Element): void {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    ;(element as HTMLElement).focus?.({ preventScroll: true })
    element.scrollIntoView?.({ behavior: reduced ? 'auto' : 'smooth', block: 'center' })
  }

  /** 值变化统一出口：派发 oas-values-change（values 为全表当前值快照，嵌套结构） */
  private emitValuesChange(name: string | null, value: string): void {
    if (!name) return
    // 服务端错误优先期到此结束：该字段值已变，注入项清除并回落规则错误（PRD 契约）
    this.clearInjectedForField(name)
    const flat = this.snapshotValues()
    this.emit('values-change', { name, value, values: this.nestValues(flat) })
  }

  /**
   * 同步错误/警告提示。字段被 oas-form-item 包裹时写入 form-item 的错误位（shadow 内更新）；
   * 裸字段保持既有行为——在字段 host 后插入内联 token 样式 div（自动跟随暗色/高对比主题）。
   * warning 走 warning 文字安全档 token + role=status 语义（form-item 内），不置 aria-invalid。
   * 校验失败时插入/更新，通过时移除。
   */
  private syncErrorText(element: Element, message: string | null, severity: ErrorSeverity = 'error'): void {
    const item = element.closest('oas-form-item') as
      | (Element & { setError?: (m: string | null, s?: ErrorSeverity) => void })
      | null
    if (item?.setError) {
      item.setError(message, severity)
      return
    }
    const next = element.nextElementSibling
    const existing =
      next && (next.classList.contains('error-text') || next.classList.contains('warning-text'))
        ? (next as HTMLElement)
        : null
    const fieldName = element.getAttribute('name') ?? ''
    // 稳定 id：实例 uid + 字段名派生（同页多表单/同名字段不撞 id，仅作本表单内 describedby 目标）
    const errorId = `${this.uid}-error-${fieldName.replace(/[^A-Za-z0-9_-]/g, '-')}`
    const describedby = element.getAttribute('aria-describedby') ?? ''
    const linkedIds = describedby.split(/\s+/).filter((id) => id !== '' && id !== errorId)
    if (message === null) {
      existing?.remove()
      if (linkedIds.length > 0) element.setAttribute('aria-describedby', linkedIds.join(' '))
      else element.removeAttribute('aria-describedby')
      return
    }
    const el = existing ?? document.createElement('div')
    // live region 生效顺序：先让「带 role 的空区域」进入 DOM，再写内容——
    // 内容先于 role/挂载会被读屏当作初始内容跳过（NVDA 实测不播报）
    el.id = errorId
    el.setAttribute('role', severity === 'warning' ? 'status' : 'alert')
    if (!existing) {
      el.style.fontSize = 'var(--oas-font-size-sm)'
      el.style.marginTop = 'var(--oas-space-1)'
      element.insertAdjacentElement('afterend', el)
    }
    el.className = severity === 'warning' ? 'warning-text' : 'error-text'
    el.style.color = severity === 'warning' ? 'var(--oas-color-warning-text)' : 'var(--oas-color-danger)'
    el.textContent = message
    element.setAttribute('aria-describedby', [...linkedIds, errorId].join(' '))
  }

  getErrors(): Record<string, string> {
    return { ...this.errors }
  }

  /**
   * 注入错误（公开 API，向后兼容新增）：服务端校验结果 / 上游容器的数组级校验错误统一走本通道。
   *
   * - 路径经 `parseNamePath` 归一为点号规范键（`users[0].name` 与 `users.0.name` 命中同一字段），
   *   与 form-list 产出的 name 一致；保留键段（`__proto__` 等）整条拒绝。
   * - **服务端错误优先于规则错误，直到该字段值再次变化**：值变即清该字段注入项并回落规则错误。
   * - `severity: 'warning'` 只提示不阻断（不置 aria-invalid、不进 errors 载荷、不使 validate 失败）；
   *   同路径 error 在场时 warning 让位（error 独占显示）。
   * - 数组路径（如 `users`）没有字段元素时照样进 errors 载荷（validate/validate-fail 可见），
   *   视觉落点由上层容器自行渲染。
   */
  setErrors(list: FormError[]): void {
    if (!Array.isArray(list)) {
      devWarn('[oas-form] setErrors 需要数组，已忽略本次调用')
      return
    }
    const fields = this.fieldsByCanonical()
    for (const entry of list) {
      if (!entry || typeof entry.path !== 'string' || typeof entry.message !== 'string' || entry.message === '') {
        continue
      }
      const key = canonicalNamePath(entry.path)
      if (key === null) {
        devWarn(`[oas-form] setErrors 拒绝非法路径 "${entry.path}"（含保留键段或非路径语法）`)
        continue
      }
      const severity: ErrorSeverity = entry.severity === 'warning' ? 'warning' : 'error'
      this.injectedErrors.set(key, { message: entry.message, severity })
      const field = fields.get(key)
      if (severity === 'error') {
        this.errors[field?.name ?? key] = entry.message
        if (field) {
          this.applyFieldInvalid(field.element, true)
          this.syncErrorText(field.element, entry.message)
        }
      } else if (field && !Object.hasOwn(this.errors, field.name)) {
        this.syncErrorText(field.element, entry.message, 'warning')
      }
    }
  }

  /**
   * 清除注入错误（paths 省略 = 清全部）：清后该字段立即回落规则错误（有规则则重算，无则清空）。
   * 只影响注入通道，不触碰规则错误本身。
   */
  clearErrors(paths?: string[]): void {
    const fields = this.fieldsByCanonical()
    let keys: string[]
    if (paths == null) {
      keys = [...this.injectedErrors.keys()]
    } else if (!Array.isArray(paths)) {
      devWarn('[oas-form] clearErrors 需要路径数组或省略，已忽略本次调用')
      return
    } else {
      keys = []
      for (const path of paths) {
        if (typeof path !== 'string') continue
        const key = canonicalNamePath(path)
        if (key === null) {
          devWarn(`[oas-form] clearErrors 拒绝非法路径 "${path}"`)
          continue
        }
        keys.push(key)
      }
    }
    for (const key of keys) {
      if (!this.injectedErrors.delete(key)) continue
      const field = fields.get(key)
      const raw = field?.name ?? key
      delete this.errors[raw]
      if (!field) continue
      if (this.isFieldDisabled(field.element)) {
        field.element.removeAttribute('aria-invalid')
        this.syncErrorText(field.element, null)
        continue
      }
      // 回落规则错误：复用单字段校验链路（含异步 validator 竞态令牌）
      this.validateFieldByTrigger(field.name, field.element)
    }
  }

  /** 字段规范键 → 字段（同键多元素取文档序第一个，与 collectFields 一致） */
  private fieldsByCanonical(): Map<string, { name: string; element: Element }> {
    const map = new Map<string, { name: string; element: Element }>()
    for (const field of this.collectFields()) {
      const key = canonicalNamePath(field.name)
      if (key !== null && !map.has(key)) map.set(key, field)
    }
    return map
  }

  /** 值变即清该字段的注入错误（服务端错误优先期的终点），并回落规则错误 */
  private clearInjectedForField(rawName: string | null): void {
    if (!rawName) return
    const key = canonicalNamePath(rawName)
    if (key === null || !this.injectedErrors.delete(key)) return
    const field = this.fieldsByCanonical().get(key)
    if (!field) return
    delete this.errors[field.name]
    if (this.isFieldDisabled(field.element)) {
      field.element.removeAttribute('aria-invalid')
      this.syncErrorText(field.element, null)
      return
    }
    this.validateFieldByTrigger(field.name, field.element)
  }

  /**
   * 注入错误并入本次校验结果：同路径注入 error 覆盖规则文案（注入优先）；无对应字段的路径
   * 按规范键进入载荷（数组级错误），element 为 null。
   */
  private mergeInjectedErrors(
    invalid: Array<{ name: string; element: Element | null; message: string }>,
    fields: Array<{ name: string; element: Element }>,
  ): void {
    if (this.injectedErrors.size === 0) return
    const byKey = new Map<string, { name: string; element: Element }>()
    for (const field of fields) {
      const key = canonicalNamePath(field.name)
      if (key !== null && !byKey.has(key)) byKey.set(key, field)
    }
    for (const [key, entry] of this.injectedErrors) {
      if (entry.severity !== 'error') continue
      const field = byKey.get(key)
      const name = field?.name ?? key
      const existing = invalid.find((item) => item.name === name)
      if (existing) existing.message = entry.message
      else invalid.push({ name, element: field?.element ?? null, message: entry.message })
    }
  }

  /** 注入 warning 展示（error 在场时让位）：校验收尾后补齐，不进 errors 载荷、不影响通过判定 */
  private syncInjectedWarnings(fields: Array<{ name: string; element: Element }>): void {
    if (this.injectedErrors.size === 0) return
    for (const field of fields) {
      const key = canonicalNamePath(field.name)
      const entry = key === null ? undefined : this.injectedErrors.get(key)
      if (entry?.severity === 'warning' && !Object.hasOwn(this.errors, field.name)) {
        this.syncErrorText(field.element, entry.message, 'warning')
      }
    }
  }

  /**
   * 公开取值入口：全表当前值快照（嵌套结构），与 submit() 派发的 detail.values 同口径
   * （collectFields 收集 + nestValues 组装）——不做校验、不过滤禁用字段（校验语义走
   * validate() / submit()），零交互字段的 value 属性预填同样计入。
   * 供 oas-questionnaire 等外部容器跨步汇总实时读取。
   */
  getValues(): Record<string, unknown> {
    return this.nestValues(this.snapshotValues())
  }

  /**
   * 受控写通道（公开 API，向后兼容新增）：按嵌套路径写字段值，走控件 writer 注册表。
   *
   * - `patch` 可嵌套（对象 / 数组）；叶子按点号路径逐字段写入，`users[0].name` 与
   *   `users.0.name` 命中同一字段（经 `parseNamePath` 归一）；
   * - 路径**恰为已渲染字段名**时整值写入（含数组值：`{ tags: ['a', 'b'] }` 写进单字段
   *   `tags`，不按下标拆成 `tags.0` 假路径）；容器键（如 `oas-form-list` 的 `users`）不在
   *   字段表内，照常下钻写行字段；
   * - 只写**已渲染**的字段；未渲染路径（隐藏字段 / 数组新增行尚未建立）静默跳过——
   *   行数仍由容器（form-list）维护，不在此通道创建 DOM；
   * - 程序化写不派发 `oas-values-change`（与 initial-values 同口径：只有用户交互才派发），
   *   宿主据此做受控 diff 写不会形成回环；
   * - 不改变 reset 基线（reset 仍回 initial-values / 字段初始态）；
   * - 保留键段（`__proto__` 等）整块跳过（原型污染防护）。
   */
  setValues(patch: Record<string, unknown>): void {
    if (!isPlainObject(patch)) {
      devWarn('[oas-form] setValues 需要对象，已忽略本次调用')
      return
    }
    const fields = new Map<string, Element>()
    for (const { name, element } of this.collectFields()) {
      const key = canonicalNamePath(name)
      if (key !== null && !fields.has(key)) fields.set(key, element)
    }
    walkPatch(
      patch,
      [],
      (segments, value) => {
        const element = fields.get(segments.join('.'))
        if (!element) return
        this.writeValue(element, this.stringifyInitial(value))
      },
      fields,
    )
  }

  /**
   * 公开校验入口：校验全部字段并同步错误态（aria-invalid + 错误文案），返回是否全部通过。
   *
   * 与 submit() 的分工：本方法是**纯校验**——不派发 oas-submit / oas-validate-fail、
   * 不做 scroll-to-first-error 定位（错误展示语义与提交一致，供 oas-questionnaire 等
   * 分步容器在不触发提交副作用的前提下复用校验内核）。提交语义仍走 submit()（事件契约不变）。
   * 异步 validator 全部聚合等待；禁用字段跳过（对齐提交口径）；无 rules 默认放行。
   */
  async validate(): Promise<boolean> {
    const values = this.snapshotValues()
    this.errors = Object.create(null)
    const fields = this.collectFields()
    // 与提交/reset 同级：进入即作废全部在途字段级异步校验，防慢旧结果在校验终态后写回
    this.fieldValidateSeq.clear()
    const { invalid, asyncJobs } = this.collectInvalid(fields, values)
    if (asyncJobs.length > 0) await this.mergeAsyncErrors(fields, invalid, asyncJobs)
    this.mergeInjectedErrors(invalid, fields)
    this.errors = Object.create(null)
    for (const { name, message } of invalid) this.errors[name] = message
    for (const { name, element } of fields) {
      const bad = Object.hasOwn(this.errors, name)
      this.applyFieldInvalid(element, bad)
      this.syncErrorText(element, bad ? this.errors[name]! : null)
    }
    this.syncInjectedWarnings(fields)
    return invalid.length === 0
  }

  /**
   * 公开提交入口：委托内部 form 的 requestSubmit()。
   *
   * shadow 边界内包 `<form part="form">` 后，light DOM 的按钮（含 oas-button）不再具备原生
   * submit 语义；宿主请在按钮点击等时机调用本方法。走 requestSubmit 而非直接调
   * validateAndSubmit，以保留原生 submit 事件与 submitter 语义（内部 listener 统一在
   * `submit` 事件上做校验与派发 oas-submit / oas-validate-fail）。
   */
  submit(): void {
    this.form?.requestSubmit()
  }

  /** 重置回初始值（与 form-associated reset 基线语义一致：回初始值、清除校验错误态、不派发任何事件） */
  reset(): void {
    const fields = this.collectFields()
    // 同提交：作废在途字段级异步校验（clear 覆盖全部，含移除/改名字段），避免其延迟结果在重置后再写回（幽灵错误态）
    this.fieldValidateSeq.clear()
    for (const { name, element } of fields) {
      this.resetField(name, element)
    }
    // 重置 = 一次完整回基线：注入错误（服务端/上游）一并清空，不跨重置残留
    this.injectedErrors.clear()
    this.errors = Object.create(null)
    for (const { element } of fields) {
      element.removeAttribute('aria-invalid')
      this.syncErrorText(element, null)
    }
  }

  /**
   * 单字段恢复基线：
   * - 对象体控件（upload）且表单未显式给 initial-values 时，委托字段自身 form-associated
   *   基线（保留 File 引用，见 RESET_VIA_FORM_CALLBACK 注释）；
   * - 其余情况走 writer 通道回写基线字符串（字符串/JSON 均可还原）。
   */
  private resetField(name: string, element: Element): void {
    if (RESET_VIA_FORM_CALLBACK.has(element.tagName.toLowerCase()) && !this.hasExplicitInitial(name)) {
      const field = element as { formResetCallback?: () => void }
      if (typeof field.formResetCallback === 'function') {
        field.formResetCallback()
        return
      }
    }
    this.writeValue(element, this._initialSnapshot[name] ?? '')
  }

  /** 字段是否有显式 initial-values 覆盖（表单级基线优先于字段自身基线；保留键路径按无覆盖处理） */
  private hasExplicitInitial(name: string): boolean {
    const path = parseNamePath(name)
    if (path === null) return false
    return readPath(this._initialValues, path) !== undefined
  }
}
