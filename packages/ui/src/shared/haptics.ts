/**
 * 触觉反馈（Vibration API 共享封装）。
 *
 * 定位：移动端「确认感」的轻量通道——按键、手势落定、刷新触发这类**离散事件**才震，
 * 拖拽过程不震（连续震动是干扰而非反馈）。
 *
 * 降级矩阵（全部静默，不抛错、不告警、不改变任何交互结果）：
 * - 无 `navigator.vibrate`（iOS Safari、桌面浏览器）→ no-op；
 * - SSR / 无 `window` → no-op（模块导入不触碰 window/navigator，可在服务端直接 import）；
 * - 全局开关关闭（宿主调用 `setHapticsEnabled(false)`）→ no-op；
 * - `prefers-reduced-motion: reduce` → no-op；
 * - 细指针设备（桌面鼠标）→ 默认 no-op，只有显式 `force`（组件 `haptics="on"`）才绕过。
 *
 * 门控优先级（从高到低）：全局开关 → reduced-motion → 设备门控（可被 force 绕过）。
 * 「全局开关」与「reduced-motion」是用户/系统级意愿，`force` 不得越过；`force` 只表达
 * 「本次显式要求震动，不必按指针粗细分流」。
 *
 * 档位与模式（ms；数组 = 振动/停顿时长交替）：
 * - `tap`：单脉冲 10ms——轻点确认（最克制）
 * - `success`：两短脉冲 [12, 60, 12]——操作完成
 * - `warning`：两长脉冲 [24, 80, 24]——需要留意
 * - `error`：三连脉冲 [24, 60, 24, 60, 24]——失败 / 阻断
 * 总时长递增，档位语义靠「脉冲数量 + 单脉冲时长」区分，不依赖设备振幅能力（Vibration API
 * 本来也不给振幅控制）。
 */

/** 触觉档位 */
export type HapticsLevel = 'tap' | 'success' | 'warning' | 'error'

/** 组件 `haptics` 属性的三态：auto 跟随设备门控 / on 强制 / off 关闭 */
export type HapticsMode = 'auto' | 'on' | 'off'

/** 各档位振动模式 */
const PATTERNS: Record<HapticsLevel, number | number[]> = {
  tap: 10,
  success: [12, 60, 12],
  warning: [24, 80, 24],
  error: [24, 60, 24, 60, 24],
}

/** 底层 vibrate 调用形态（返回是否被引擎接受） */
type VibrateFn = (pattern: number | number[]) => boolean

/** 全局开关（默认开；宿主可配，用户可关） */
let enabled = true

/** 测试注入点：非 null 时替代 navigator.vibrate（默认 null = 走真实 API） */
let vibrateImpl: VibrateFn | null = null

/** 全局开关：宿主（如「我的」页偏好设置）统一关掉本页所有触觉反馈 */
export function setHapticsEnabled(value: boolean): void {
  enabled = value
}

/** 全局开关当前值（组件与宿主可读） */
export function isHapticsEnabled(): boolean {
  return enabled
}

/**
 * 测试注入点：替换底层 vibrate 调用（传 null 恢复真实 API）。
 * 只给单测用——组件测试可改走「桩 navigator.vibrate」的真实路径，不必依赖本钩子。
 */
export function setHapticsVibrateForTests(fn: VibrateFn | null): void {
  vibrateImpl = fn
}

/** `haptics` 属性值归一：off / on 精确匹配，其余（含空、非法值）一律 auto */
export function resolveHapticsMode(raw: string): HapticsMode {
  const value = raw.trim().toLowerCase()
  if (value === 'off') return 'off'
  if (value === 'on') return 'on'
  return 'auto'
}

/** 粗指针设备（触屏）：matchMedia 缺失环境（SSR / happy-dom 未桩）返回 false */
function isCoarsePointer(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(pointer: coarse)').matches === true
}

/**
 * reduced-motion 现查（不做 change 监听）：调用点都是离散落定事件（频率以「次/手势」计），
 * 现查零监听、零清理负担，且系统偏好切换后下一次调用即刻生效——不需要缓存一致性。
 */
function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches === true
}

/** 默认调用点：能力探测 + 运行时异常兜底（部分嵌入环境 vibrate 会抛） */
function defaultVibrate(pattern: number | number[]): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return false
  try {
    return navigator.vibrate(pattern) === true
  } catch {
    return false
  }
}

/**
 * 触发一次触觉反馈。
 *
 * @param level 档位（缺省 tap）
 * @param options.force 绕过设备门控（组件 `haptics="on"`）；全局开关与 reduced-motion 仍生效
 * @returns 是否真的调用了底层 vibrate 且被引擎接受（false = 任一门控拦下 / 无 API）
 */
export function haptic(level: HapticsLevel = 'tap', options: { force?: boolean } = {}): boolean {
  if (!enabled) return false
  if (prefersReducedMotion()) return false
  if (options.force !== true && !isCoarsePointer()) return false
  const pattern = PATTERNS[level] ?? PATTERNS.tap
  return (vibrateImpl ?? defaultVibrate)(pattern)
}

/**
 * 按组件 `haptics` 属性三态触发（三组件统一口径）：
 * - `off`：永不触发；
 * - `on`：绕过设备门控（仍受全局开关与 reduced-motion 约束）；
 * - `auto`：跟随设备门控（只有粗指针设备震）。
 */
export function hapticByMode(mode: HapticsMode, level: HapticsLevel = 'tap'): boolean {
  if (mode === 'off') return false
  return haptic(level, { force: mode === 'on' })
}
