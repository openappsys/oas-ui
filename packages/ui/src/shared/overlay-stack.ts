/**
 * 共享浮层设施（内部模块，不经公开入口导出）。
 *
 * 背景：modal / drawer / tour / dropdown / context-menu / sidebar 曾各自监听 document keydown
 * 处理 Esc、各自维护 body 滚动锁计数。后果：
 * - 多层浮层同开时一次 Esc 同时关闭多层（每个组件都看到同一个事件）；
 * - modal 与 drawer 两套独立计数锁互相覆盖原值 → 某些关闭顺序下 body 永久锁死；
 * - tour 直接写 `body.style.overflow = ''` 抹掉宿主已有的 inline 值。
 *
 * 本模块是唯一收口点：
 * - Esc 层栈：后进先出，最上层消费后 preventDefault + stopImmediatePropagation；
 *   `handle()` 返回 false 表示「本层不处理」交给下一层；`active()` 为 false 时整层跳过
 *   （抽屉在可见模态之下时不抢 Esc）；`promoteEscapeLayer()` 让非模态族把已压栈的层提到栈顶
 *   （Esc 顺序跟随视觉置前，而非打开先后）。
 *   通道判据（何时进 `pushEscapeLayer`、何时本地消费 Esc、何时可用 document capture，
 *   详见 REUSE-INVENTORY §4c 既有约定）：
 *   1) 打开中的浮层一律随开态 `pushEscapeLayer`（关态与断连释放），不自挂 document
 *      keydown——层栈是唯一文档级 Esc 收口点，自挂会绕开 LIFO 顺序（modal 内打开的
 *      浮层收不到 Esc，或一次 Esc 关错层）；
 *   2) focus 落在组件内（trigger/面板/输入框）的 Esc 由组件本地 keydown 分支处理：
 *      「真实执行关闭」时 `preventDefault()` + `stopPropagation()` 消费本次 Esc（事件
 *      不再传给底层 modal/drawer）。veto（取消路径被拦）口径按通道区分：
 *      - 已入层栈的组件在栈顶被 veto（oas-before-close 拦截 / no-esc-close 决定不关）时
 *        同样消费防穿透——Esc 已归属本层，决定不关不连带关底层（drawer/popover 先例）；
 *      - 未入层栈的本地编辑取消路径（gantt/table-edit 等编辑语义、input-number 空脏值等）
 *        未实际处理时不消费，已关闭/无可退状态时也不消费不拦（Esc 继续传给底层模态层）；
 *   3) document capture 仅用于「编辑态优先取消」类兜底（gantt/table-edit 等编辑语义，
 *      或 WebKit 点击不聚焦时补听），须与层栈二选一，不得双通道同挂（同一次 Esc 处理两次）。
 * - body 滚动锁：跨组件引用计数，最后一个释放时精确恢复宿主 inline 原值
 *   （overflow + padding-right 滚动条补偿）。
 */
import { isImeKeyEvent } from '@oas-ui/core/ime'

/** Esc 层：由打开中的浮层压栈/退栈 */
export interface OverlayEscapeLayer {
  /** 调试标识（不参与逻辑） */
  name?: string
  /** 处理 Esc；返回 false 表示不消费、交给下一层（其余返回值均视为已消费） */
  handle: () => boolean | void
  /** 动态活性判断：返回 false 时本次 Esc 跳过该层（不调用 handle） */
  active?: () => boolean
}

const escapeLayers: OverlayEscapeLayer[] = []
let escapeListenerBound = false

/** 唯一的文档级 Esc 监听：从栈顶向下寻找第一个可处理层，消费后阻断其余监听 */
function onDocumentKeydown(e: KeyboardEvent): void {
  // 输入法组合中的 Esc 用于取消组合，不关闭浮层
  if (e.key !== 'Escape' || isImeKeyEvent(e)) return
  // 内层控件/弹层已消费的 Esc 不再向下关模态层：本地 Esc 分支「真实执行关闭」时
  // preventDefault（+ stopPropagation），事件仍冒泡到 document 时带 defaultPrevented 标记
  // ——视为本次 Esc 已被消费，栈内模态层不再重复响应（防一次 Esc 连关多层）
  if (e.defaultPrevented) return
  for (let i = escapeLayers.length - 1; i >= 0; i--) {
    const layer = escapeLayers[i]!
    if (layer.active && !layer.active()) continue
    const consumed = layer.handle()
    if (consumed === false) continue
    e.preventDefault()
    // 同一节点上后注册的 document 监听（宿主/其他组件）不再收到本次 Esc
    e.stopImmediatePropagation()
    return
  }
}

/**
 * 压入 Esc 层，返回释放函数（幂等）。
 * 释放函数必须在浮层关闭/断开连接时调用，否则会残留「幽灵层」吞掉后续 Esc。
 */
export function pushEscapeLayer(layer: OverlayEscapeLayer): () => void {
  escapeLayers.push(layer)
  if (!escapeListenerBound && typeof document !== 'undefined') {
    document.addEventListener('keydown', onDocumentKeydown)
    escapeListenerBound = true
  }
  let released = false
  return () => {
    if (released) return
    released = true
    const idx = escapeLayers.indexOf(layer)
    if (idx >= 0) escapeLayers.splice(idx, 1)
    if (escapeLayers.length === 0 && escapeListenerBound && typeof document !== 'undefined') {
      document.removeEventListener('keydown', onDocumentKeydown)
      escapeListenerBound = false
    }
  }
}

/**
 * 把已压栈的 Esc 层移到栈顶（幂等）。
 *
 * 适用场景：同一族多个非模态面板按「打开先后」压层，但用户点 A 把它置前后，视觉最前的是 A，
 * 一次 Esc 应当关 A 而不是后开的 B——Esc 顺序必须跟随激活顺序，不能停留在打开顺序。
 * 未压栈（已释放）时返回 false，不会凭空复活幽灵层。
 */
export function promoteEscapeLayer(layer: OverlayEscapeLayer): boolean {
  const idx = escapeLayers.indexOf(layer)
  if (idx < 0) return false
  if (idx !== escapeLayers.length - 1) {
    escapeLayers.splice(idx, 1)
    escapeLayers.push(layer)
  }
  return true
}

/**
 * 当前是否存在「活跃可消费 Esc」的浮层层。
 *
 * 用途：供非模态通知类组件（snackbar 等常驻通知）判断当前是否有模态/弹层需要优先消费
 * 无归属 Esc——有活跃层时通知分支应零消费放行（Esc 交给层栈逐层关闭弹层/modal）；
 * 否则通知的 document 冒泡监听若抢先 preventDefault，onDocumentKeydown 会因
 * defaultPrevented 早退，整页浮层（含 modal 内打开的弹层）收不到 Esc。
 * 无 active 判据的层视为活跃；全部层 active() 为 false 时返回 false。
 */
export function hasActiveEscapeLayer(): boolean {
  return escapeLayers.some((l) => !l.active || l.active())
}

/** 引用计数状态 */
let scrollLockDepth = 0
let originalOverflow = ''
let originalPaddingRight = ''

/** 滚动条宽度：视口宽 - 文档宽（桌面端约 8-17px，移动端 0） */
function scrollbarWidth(): number {
  if (typeof window === 'undefined' || typeof document.documentElement === 'undefined') return 0
  const w = window.innerWidth - document.documentElement.clientWidth
  return w > 0 ? w : 0
}

/**
 * 锁定 body 滚动（跨组件共享引用计数），返回释放函数（幂等）。
 * 首层持锁时记录宿主 inline 原值并补偿滚动条宽度；最后一层释放时精确还原原值。
 */
export function lockBodyScroll(): () => void {
  if (typeof document === 'undefined') return () => {}
  if (scrollLockDepth === 0) {
    originalOverflow = document.body.style.overflow
    originalPaddingRight = document.body.style.paddingRight
    document.body.style.overflow = 'hidden'
    const gap = scrollbarWidth()
    document.body.style.paddingRight =
      gap > 0 ? `calc(${originalPaddingRight || '0px'} + ${gap}px)` : originalPaddingRight
  }
  scrollLockDepth++
  let released = false
  return () => {
    if (released) return
    released = true
    scrollLockDepth = Math.max(0, scrollLockDepth - 1)
    if (scrollLockDepth === 0) {
      document.body.style.overflow = originalOverflow
      document.body.style.paddingRight = originalPaddingRight
    }
  }
}
