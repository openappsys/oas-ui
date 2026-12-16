/**
 * 软键盘（虚拟键盘）可见性与几何变化的共享检测层。
 *
 * `dvh` 跟随的是**浏览器工具栏**，键盘弹出时不变；「输入聚焦后被键盘遮住」「吸底栏被键盘盖住」
 * 这类问题只能从 `visualViewport` 拿可见高度。本模块把「键盘是否可见 / 推起了多少」收敛成
 * 一份实现：组件与宿主配方都读这里，不自写 `visualViewport` 监听。
 *
 * ## 双平台口径（内插估计为什么是 `innerHeight - offsetTop - vv.height`）
 *
 * - **iOS（offset 型）**：键盘弹出不改变布局视口（`innerHeight` 不动），只有可视视口
 *   （`visualViewport.height`）缩小，还常把可视带在布局视口内推上去（`offsetTop` > 0）→
 *   真实被键盘遮住的是布局视口底部 `innerHeight - (offsetTop + height)` 段，是需要主动让位的
 *   「内插」。不扣 `offsetTop` 会把已被推出布局顶的部分也错算成遮挡（内插高估）。
 * - **Android（resize 型）**：键盘弹出时布局视口被系统同步压缩（`innerHeight` 与
 *   `vv.height` 一起变小）→ 差值为 0，浏览器布局本身已经让位，此时「无额外内插」是
 *   正确语义（再把 0 当键盘高度去顶内容反而会二次偏移）。
 *
 * ## 启发式边界（不是精确测量）
 *
 * - 阈值默认为**120px**：地址栏 / 底部工具栏的伸缩量级约 60-100px，低于阈值不判为键盘，
 *   避免工具栏收起时误触发让位。
 * - 捏合缩放同样会缩小 `vv.height`，因此极低缩放比例（<190px 剩余可见高度对应的缩放）
 *   可能被误判为键盘——这是 `visualViewport` 单通道无法区分的边界，接受该误判
 *   （宁可在缩放时多收一次高度上限，也不在键盘弹出时漏让位）。
 * - Firefox 移动版对 `visualViewport` 的支持按版本而异：无该对象时一律按「无键盘」处理，
 *   退化为纯 `dvh` 行为，不抛错、不告警。
 *
 * SSR 安全：模块顶层不触碰 `window`，所有函数在无 `window` 环境返回安全默认值。
 */

/** 默认键盘可见阈值（px）：工具栏伸缩量级（~60-100px）以下不判为键盘 */
const DEFAULT_MIN_INSET = 120

/** 键盘可见判定选项 */
export interface SoftKeyboardOptions {
  /** 判为键盘可见的最小内插（px），默认 120 */
  minInset?: number
}

/** 解析目标 window：显式传入优先，否则取全局；无全局（SSR）返回 null */
function resolveWindow(win?: Window): Window | null {
  if (win) return win
  return typeof window === 'undefined' ? null : window
}

/**
 * 键盘内插（px，0 = 无额外让位需求）。
 *
 * 语义见文件头：iOS offset 型 = 键盘高度（按可视带底部被遮挡段计，扣除 `offsetTop` 推移量）；
 * Android resize 型 = 0（布局已避让）。
 * 无 `visualViewport`（SSR / 桌面 / 老引擎）或可视高度异常（≤0）一律返回 0。
 */
export function getKeyboardInset(win?: Window): number {
  const target = resolveWindow(win)
  const viewport = target?.visualViewport
  if (!target || !viewport || !(viewport.height > 0)) return 0
  return Math.max(0, target.innerHeight - (viewport.offsetTop || 0) - viewport.height)
}

/**
 * 键盘是否可见（内插 ≥ `minInset`，默认 120）。
 *
 * 启发式判定，不是精确测量：阈值取工具栏伸缩量级之上，避免地址栏收起时误判。
 * 判定额外要求**存在真实内插**（`inset > 0`）：`minInset: 0` 时 `inset >= 0` 恒真，
 * 桌面（无 `visualViewport`）也会被判成键盘可见；0 内插的语义是「无额外让位需求」，
 * 不是键盘高度为零的键盘。
 */
export function isSoftKeyboardVisible(win?: Window, options: SoftKeyboardOptions = {}): boolean {
  const minInset = options.minInset ?? DEFAULT_MIN_INSET
  const inset = getKeyboardInset(win)
  return inset > 0 && inset >= minInset
}

/**
 * 订阅键盘内插变化：`visualViewport` 的 `resize` + `scroll` 双监听。
 *
 * 为什么两个都要：键盘弹出除了改高度（`resize`），还会把可视视口在布局视口内推上去
 * （iOS 的 `scroll`），只监听 `resize` 会漏掉一部分键盘出现路径。内插口径含 `offsetTop`
 * （见 `getKeyboardInset`），推起量的变化会体现为内插变化，经下方去重后照常回调。
 *
 * 行为约定：
 * - **订阅即回调一次**当前内插（打开弹层时键盘已在的场景也能立刻同步）；
 * - **去重**：内插值未变不回调（`resize` 与 `scroll` 常常成对触发同一值）；
 * - 回调第二参数 `visible` 与 `isSoftKeyboardVisible` 同源同阈值（默认 120），
 *   调用方不必自己再读一次 `visualViewport`；
 * - 返回清理函数，**摘除全部监听**；无 `visualViewport`（SSR / 桌面）返回空清理函数。
 *
 * 回调顺序为「回调优先、window 可选末位」，与 `shared/mobile-sheet` 的
 * `watchMobileSheetMode(onChange, win)` 一致。
 */
export function subscribeSoftKeyboard(onChange: (inset: number, visible: boolean) => void, win?: Window): () => void {
  const target = resolveWindow(win)
  const viewport = target?.visualViewport
  if (!target || !viewport) return () => {}

  let last: number | null = null
  const handler = (): void => {
    const inset = getKeyboardInset(target)
    if (inset === last) return
    last = inset
    onChange(inset, inset >= DEFAULT_MIN_INSET)
  }
  viewport.addEventListener('resize', handler)
  viewport.addEventListener('scroll', handler)
  handler()
  return () => {
    viewport.removeEventListener('resize', handler)
    viewport.removeEventListener('scroll', handler)
  }
}
