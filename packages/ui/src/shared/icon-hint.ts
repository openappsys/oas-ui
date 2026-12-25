import { getIconLibrary, lookupIcon } from '@oas-ui/icons/runtime'
import { devWarn } from './dev-warn.js'

/**
 * 图标名未解析的 **dev-only** 提示（图标库 opt-in 迁移辅助）。
 *
 * 背景：按需引入组件时内置图名需 `import '@oas-ui/icons/register'`，否则静默空态；此提示帮助定位。
 *
 * 设计要点：
 * - **生产剔除**：与 shared/dev-warn 同一 `process.env.NODE_ENV === 'production'` 原形判定——打包器静态替换后
 *   整段告警与计时器一起被摇掉；裸 ESM / CDN 无 `process` 时 catch 兜底为 false（失败放行，不因此失明）；
 * - **宽限窗口**：异步 `import()` / `onMounted` 里晚 `registerIcon` / `registerIconLibrary` / 补挂 `iconfont-url`
 *   的合法注册常晚于首帧（dev 下全量 barrel 模块图拉取实测可达数百 ms），故推迟到窗口结束时再终查，
 *   不在首帧抢报；
 * - **多通道判定**：`lookupIcon` 只覆盖内联注册表（内置 + `registerIcon`），远程库（`library`）与
 *   iconfont 符号（`iconfont-url`）本就不在该表内——库已注册或具备 iconfont 来源时不得按 `lookupIcon` 报缺失；
 * - **每名一次**：`hinted` 保证真正告警后同名只报一次；并发同名实例各自排一次性窗口计时器，
 *   避免「A 实例在窗口内晚注册成功而吞掉同窗口内 B 真缺失实例的告警」的假阴性；
 * - 仅供**渲染位点**调用（`<oas-icon>` 及各组件图标渲染处）；**不要**放进 `lookupIcon` 本体——那里的
 *   「探测是否存在」是合法用法（如 `icon !== '' && lookupIcon(icon) !== undefined`），会产生误报。
 */
export const ICON_HINT_GRACE_MS = 1000

export interface IconHintOptions {
  /** 远程图标库名（`library` 通道）：已注册（getIconLibrary 命中）即视为走库解析，不按 lookupIcon 判缺失 */
  library?: string
  /** iconfont 项目脚本地址（`iconfont-url` 通道）：非空即视为走 iconfont 符号解析，不按 lookupIcon 判缺失 */
  iconfontUrl?: string
  /** 可选动态判定（如宽限期内组件被异步补挂来源属性时重读最新状态）；返回 true 视为已具备解析来源 */
  isResolved?: () => boolean
}

const IS_PROD: boolean = (() => {
  try {
    return process.env.NODE_ENV === 'production'
  } catch {
    return false
  }
})()

const hinted = new Set<string>()

function isResolvedNow(name: string, options?: IconHintOptions): boolean {
  if (lookupIcon(name) !== undefined) return true
  const libName = options?.library
  if (libName && getIconLibrary(libName) !== undefined) return true
  if (options?.iconfontUrl) return true
  try {
    return options?.isResolved?.() === true
  } catch {
    // 动态判定闭包异常不应中断空态渲染（失败放行告警流程）
    return false
  }
}

export function hintUnresolvedIcon(name: string, options?: IconHintOptions): void {
  if (IS_PROD || !name || hinted.has(name)) return
  if (isResolvedNow(name, options)) return

  setTimeout(() => {
    // 宽限窗口结束再重查：晚注册（registerIcon / registerIconLibrary / 补 iconfont-url）命中则不再提示
    if (hinted.has(name) || isResolvedNow(name, options)) return
    hinted.add(name)
    devWarn(
      `[oas] 图标名 "${name}" 未解析：按需引入使用内置图名需 import '@oas-ui/icons/register'；或先 registerIcon()/registerIconLibrary() 注册。`,
    )
  }, ICON_HINT_GRACE_MS)
}
