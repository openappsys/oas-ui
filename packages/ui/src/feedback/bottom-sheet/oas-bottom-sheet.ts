import { OASElement } from '@oas-ui/core/oas-element'
import {
  beginGesture,
  createVelocitySampler,
  DEFAULT_FLICK_VELOCITY,
  finishGesture,
  gestureMatches,
  type GestureSession,
  trackGesture,
} from '../../shared/gesture.js'
import { pushEscapeLayer } from '../../shared/overlay-stack.js'
import { resolveSheetMaxHeightPx } from '../../shared/sheet-max-height.js'
import { getKeyboardInset, isSoftKeyboardVisible, subscribeSoftKeyboard } from '../../shared/soft-keyboard.js'
import { mountOverlayPortal, type OverlayPortalSession } from '../../shared/overlay-portal.js'
import { isPortalBridgedEvent } from '../../shared/portal-event-origin.js'

/**
 * oas-bottom-sheet —— 移动端底部抽屉容器（浮层组件移动形态的统一承载件）。
 *
 * 职责：底部升起面板 + drag handle（下滑关闭）+ backdrop 点击关闭 + Esc 关闭 +
 * safe-area-inset 刘海屏手势区适配 + 焦点陷阱。浮层组件（select/date-picker/
 * cascader/tree-select 等）在移动形态下把 panel 内容放进默认 slot，由本组件
 * 统一承载容器/手势/安全区；关闭时派发 `oas-close`，宿主据此同步自身 openState。
 *
 * Esc 处理走 overlay-stack 共享层栈（文档级监听）：不依赖焦点路由——用户点面板空白
 * 焦点落 body 后按 Esc 也能关闭；多层浮层同开时后开者先关。每实例 open 才压栈、
 * 关闭/断开即退栈（active 守卫防幽灵层）。
 *
 * 属性（kebab-case）：
 * - `open`：受控显隐（在场=展开、移除=收起；宿主手势只派发 oas-close，由宿主决定开合）
 * - `max-height`：面板最大高度（vh 数值或 px，默认 85vh；CSS 侧基础规则给 vh、dvh 分支走
 *   `@supports (height: 100dvh)`；数字值属性走 JS 双写——移动浏览器工具栏伸缩时跟随动态视口，
 *   不支持 dvh 的引擎保留 vh）
 * - `passive`：被动透传模式（浮层组件 PC 形态的结构占位，无容器行为；移动端移除后
 *   变为底部抽屉容器——浮层组件模板恒包 bottom-sheet 保 SSR/客户端结构一致；进入 passive
 *   时拆除 portal 会话归位组件 shadow 原位，并清掉内联 `transform` / `max-height`（容器态残留
 *   不得外泄污染宿主布局；断开连接同样清理内联变换与键盘夹取上限））
 * - `detents`：多段档位（opt-in）——值含 `half` 时启用半开档位：拖到面板半高吸附停驻
 *   （`data-detent="half"`），再次下拉越过判定请求关闭，向上拖回全开。缺省不启用（单一全开态，
 *   零新行为）；非法值忽略。半开停驻位移按实测面板高度计算，视口 resize / 横竖屏切换后重算
 *   （拖拽进行中不抢手势，落定后再按新高度吸附）。
 * - `keyboard-aware`：软键盘感知开关（三态）——**缺省开启**，仅显式 `"off"`（大小写不敏感）
 *   关闭，其余值（含非法值）一律回落到开启。开启且非 `passive` 时：面板展开期间订阅软键盘
 *   内插（`shared/soft-keyboard`），键盘可见时面板 `max-height` 有效值收紧到
 *   `min(既有上限, 可见视口高 - 上下各 8px 安全余量)`，同时把底部让位写入 `--oas-keyboard-inset`
 *   （`bottom: var(--oas-keyboard-inset, 0px)`，与拖拽 `transform: translateY(...)` 正交合成——
 *   iOS offset 型视口下把贴底面板抬回可视带底），键盘收起/关闭即恢复归零；面板内 `focusin`
 *   （含 slot 内容，composed 冒泡）落在文本输入上时滚入面板可见区。关闭 = 完全不订阅、零行为。
 *
 * 软键盘内插的双平台口径（见 `shared/soft-keyboard`）：iOS 键盘弹出不改变布局视口，内插 =
 * 键盘高度；Android 键盘弹出会同步压缩布局视口，内插为 0（布局本身已让位，无需二次收紧）。
 *
 * 下滑手势判定（`oas-close` reason=drag）：
 * - **速度优先**：快速下滑（速度 ≥ 0.5px/ms，`shared/gesture` 采样器）无视位移即请求关闭；
 *   快速上推回全开。速度窗口 dt 低于 8ms（合成事件同刻连发）回退位移判定。
 * - **单指会话**：拖拽进行中忽略新的 pointerdown（重入守卫），move/up/cancel 一律按
 *   `pointerId` 过滤——第二指不重置起点、不驱动偏移、也不终结拖拽，第一指松手才落定。
 * - **慢速位移**：未启用 detents 时滑过面板高度一半（无布局环境兜底 80px）即请求关闭；
 *   启用 detents 时吸附到最近档位（全开 / 半开 / 关闭）。
 *
 * 事件（bubbles + composed）：
 * - `oas-close`：请求关闭（下滑手势判定通过 / 点 backdrop / Esc），detail `{ reason }`
 *   （reason: 'drag' | 'backdrop' | 'esc'）；宿主监听后移除 open 属性关闭
 *
 * a11y：启用 detents 且面板展开时拖拽把手升级为「档位切换」控件（`role="button"` +
 * `aria-expanded` 全开为 true / 半开为 false，Enter / Space 切换全开与半开——手势的键盘
 * 等价路径，同时排进 Tab 焦点陷阱序列的首位）；档位变化经面板内 `role="status"` 纯视觉
 * 隐藏区播报（文案走 i18n）。未启用 detents 或面板关闭时，把手维持 `aria-hidden`
 * 装饰语义（不可聚焦、不进陷阱序列），零行为变化。
 */

/** 速度判定阈值（px/ms）：与 swipe-cell 对齐——快速下滑无视位移即请求关闭 */
const FLICK = DEFAULT_FLICK_VELOCITY

/**
 * 无布局环境（未排版 / 单测）下的面板高度兜底：160 令慢速阈值保持历史口径 80px。
 * 真实浏览器一律按实测面板高度（一半）判定。
 */
const FALLBACK_SHEET_HEIGHT = 160

/**
 * 键盘可见时面板上限在可见视口上下各留的安全余量（px）。
 * 取值与浮层碰撞避让（`collisionPadding`）同量级：面板带圆角与上投影，贴边会吃掉视觉留白；
 * 上下各留一份，故有效上限 = 可见视口高 - 2 × 余量。
 */
const KEYBOARD_SAFE_MARGIN = 8

/** 会唤起软键盘的 input 类型：其余类型（checkbox/radio/range/color/file 等）不产生键盘，无需滚入 */
const TEXT_INPUT_TYPES = new Set(['text', 'search', 'email', 'tel', 'url', 'password', 'number'])

/**
 * `max-height` 属性的纯数值形态（vh 百分比语义，含小数）：基础态双写 vh→dvh 与键盘态换算
 * 共用同一份口径——两处各写一条正则时小数会在一边被当数值、另一边被当带单位原样输出，
 * 导致基础态写入引擎丢弃的裸数值、键盘态却当真参与夹取。
 */
const NUMERIC_CAP_HEIGHT = /^\d+(\.\d+)?$/

/** 档位状态（仅 `detents` 启用时有意义；缺省全开） */
type Detent = 'full' | 'half'

/** 单次下滑手势：会话 + 起始偏移 + 面板高度快照 */
interface DragState {
  session: GestureSession
  startOffset: number
  height: number
}

const STYLE = `
:host {
  display: contents;
  font-family: inherit;
}
:host([hidden]) {
  display: none;
}
/* passive 被动透传模式：浮层组件 PC 形态下，bottom-sheet 仅作结构占位（SSR/客户端
   结构严格一致防水合不一致），无任何容器行为——backdrop/handle 隐藏、sheet 静态透明，
   slot 内容（组件面板）按组件自身定位呈现（PC 下拉）。移动端移除 passive 后本组件
   变为底部抽屉容器。 */
:host([passive]) {
  display: contents;
}
:host([passive]) .backdrop,
:host([passive]) .handle {
  display: none;
}
:host([passive]) .sheet {
  position: static;
  transform: none;
  max-height: none;
  background: transparent;
  box-shadow: none;
  border-top: 0;
  border-radius: 0;
  padding-bottom: 0;
  z-index: auto;
}
:host([passive]) .content {
  overflow: visible;
  padding: 0;
}
.backdrop {
  position: fixed;
  inset: 0;
  background: var(--oas-color-overlay);
  opacity: 0;
  pointer-events: none;
  transition: opacity var(--oas-transition-base) var(--oas-ease-out);
  z-index: calc(var(--oas-z-index-base, 0) + var(--oas-z-modal, 1300));
}
:host([open]) .backdrop {
  opacity: 1;
  pointer-events: auto;
}
.sheet {
  position: fixed;
  left: 0;
  right: 0;
  /* 软键盘底部让位：与拖拽的 transform 正交合成（iOS offset 型视口下把贴底面板抬回可视带底） */
  bottom: var(--oas-keyboard-inset, 0px);
  z-index: calc(var(--oas-z-index-base, 0) + var(--oas-z-modal, 1300) + 1);
  /* 顶缘描边计入高度：内联/CSS max-height 封顶时外高精确不膨胀 1px */
  box-sizing: border-box;
  background: var(--oas-color-bg);
  /* 顶缘结构描边：暗色下底色与遮罩压暗背景接近、向上投影不可见，靠 token 描边保持面板辨识度；
     仅顶缘外露（左右/底边贴视口不加边），passive 透传占位在上方规则重置为 0 */
  border-top: 1px solid var(--oas-color-border);
  /* 磨砂玻璃接线（容器级 surface）：变量缺省时零影响 */
  -webkit-backdrop-filter: var(--oas-glass-blur, none);
  backdrop-filter: var(--oas-glass-blur, none);
  outline: 1px solid var(--oas-glass-ring, transparent);
  outline-offset: -1px;
  border-radius: var(--oas-radius-lg) var(--oas-radius-lg) 0 0;
  box-shadow: 0 -4px 24px color-mix(in srgb, var(--oas-color-overlay) 24%, transparent);
  transform: translateY(100%);
  transition: transform var(--oas-transition-base) var(--oas-ease-out);
  display: flex;
  flex-direction: column;
  max-height: var(--oas-bottom-sheet-max-height, 85vh);
  /* 刘海屏底部手势区：safe-area-inset-bottom 留足 */
  padding-bottom: env(safe-area-inset-bottom, 0px);
}
/* dvh 支持时跟随动态视口（移动地址栏/工具栏伸缩）；不支持的环境不进入本块、保留上面的 vh 值。
   注意 var() 形式不能靠「双声明顺序」回退：变量替换后值非法是在 computed-value 阶段失效，
   属性会回到初始值而不是上一条声明，所以 dvh 必须放进 @supports 门控。 */
@supports (height: 100dvh) {
  .sheet {
    max-height: var(--oas-bottom-sheet-max-height, 85dvh);
  }
}
/* 上限精确为 0px 时同步收起顶缘描边：border-box 下 0 上限仍会画出 1px 边线，
   违背「0 高完全塌缩不可见」契约；恢复 >0 时移除标记即还原 */
.sheet[data-zero-cap] {
  border-top-width: 0;
}
:host([open]) .sheet {
  transform: translateY(0);
}
/* 焦点兜底容器（tabindex=-1 程序化聚焦）：outline 声明与基础态一致——
 * 不闪 UA 焦点环，也不破坏 glass-ring 接线 */
.sheet:focus {
  outline: 1px solid var(--oas-glass-ring, transparent);
}
.sheet.dragging {
  transition: none;
}
.handle {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--oas-space-3) 0 var(--oas-space-2);
  cursor: grab;
  touch-action: none;
  user-select: none;
}
.handle:active {
  cursor: grabbing;
}
.handle::before {
  content: '';
  width: 40px;
  height: 4px;
  border-radius: 2px;
  background: var(--oas-color-border);
}
/* 档位把手（detents 启用时解锁为 role="button"）：键盘等价路径的可见焦点环 */
.handle:focus-visible {
  box-shadow: var(--oas-focus-ring);
  outline: none;
  border-radius: var(--oas-radius-sm);
}
/* 档位播报区：纯视觉隐藏（读屏可见），档位变化时更新文案 */
.status {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
  border: 0;
}
/* 半开档位：面板下移自身高度一半（内联 px 优先，本规则兜底声明式/首帧状态） */
:host([open][data-detent='half']) .sheet {
  transform: translateY(50%);
}
.content {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
  padding: 0 var(--oas-space-3) var(--oas-space-3);
}
`

export class OASBottomSheet extends OASElement {
  static override get observedAttributes(): string[] {
    return ['open', 'max-height', 'passive', 'detents', 'keyboard-aware', 'portal']
  }

  private sheet: HTMLElement | null = null
  /** portal 搬运单元：backdrop + sheet 的公共包裹（两者一体移入 portal，防 backdrop 在捕获祖先下被包含块改写） */
  private overlayRoot: HTMLElement | null = null
  /** portal 会话：默认开启——sheet+backdrop 移入 body 级宿主，规避捕获祖先的 fixed 包含块改写；`portal="off"` 回退原位 */
  private portalSession: OverlayPortalSession | null = null
  private backdrop: HTMLElement | null = null
  private handle: HTMLElement | null = null
  private statusEl: HTMLElement | null = null
  /** 进行中的下滑手势（null = 无手势） */
  private drag: DragState | null = null
  /** 拖动中的面板偏移（px，0 = 全开） */
  private dragOffset = 0
  /** 手势速度采样（快速下滑关断用；每手势重置） */
  private velocity = createVelocitySampler()
  /** 当前档位（仅 detents 启用时离开 full） */
  private detent: Detent = 'full'
  /** 共享 Esc 层释放句柄（open 时压栈、关闭/passive/断开退栈；幂等） */
  private releaseEscapeLayer: (() => void) | null = null
  /** 聚焦兜底重试的 rAF 句柄（null = 未排程） */
  private focusRetryFrame: number | null = null
  /** 软键盘内插（px，0 = 键盘未生效）：>0 表示面板上限已被可见视口收紧 */
  private keyboardInset = 0
  /** 软键盘订阅清理句柄（open 且非 passive 且未 opt-out 时持有） */
  private releaseKeyboard: (() => void) | null = null
  /** 拖拽会话中进行过的几何变化（键盘/视口）：落定后补应用，避免跟手位移被打断跳变 */
  private geometryDirty = false

  // 事件监听用稳定引用：断开重连时 bind() 重入，addEventListener 同引用自动去重
  private onBackdropClick = (): void => {
    if (this.hasAttr('open')) this.requestClose('backdrop')
  }
  private onHandlePointerDown = (e: PointerEvent): void => this.startDrag(e)
  private onHandleKeydown = (e: Event): void => this.onHandleKey(e as KeyboardEvent)
  private onHostKeydown = (e: Event): void => this.onKey(e as KeyboardEvent)
  private onFocusIn = (e: Event): void => this.revealTextInput(e.target)
  /** portal 宿主侧包装：桥接子树事件由转发器截断并沿 owner 逻辑链回传处理，此处跳过防双跑 */
  private readonly onPortalHostKeydown = (e: Event): void => {
    const s = this.portalSession
    if (!s) return
    if (!isPortalBridgedEvent(s.host, e)) this.onHostKeydown(e)
  }
  private readonly onPortalHostFocusIn = (e: Event): void => {
    const s = this.portalSession
    if (!s) return
    if (!isPortalBridgedEvent(s.host, e)) this.onFocusIn(e)
  }
  private onKeyboardChange = (inset: number, visible: boolean): void => {
    const next = visible ? inset : 0
    if (next === this.keyboardInset) return
    this.keyboardInset = next
    // 拖拽会话进行中：跟手位移不得被上限/底边变化打断，几何让位延后到落定统一应用
    if (this.drag) {
      this.geometryDirty = true
      return
    }
    this.applyKeyboardGeometry(visible)
  }

  /**
   * 应用键盘几何：上限夹取 + 底部让位变量 + 半开位移重算（拖拽落定/视口变化共用）。
   * 上限收紧/恢复都会改变面板实测高度：半开档位的内联位移必须跟着重算，否则旧的
   * `translateY(旧面板高 / 2)` 会把整面板推出可见区（键盘态面板更矮，旧偏移可能超过新高度）。
   * syncDetentOffset 自带拖动守卫且幂等，弹出与收起两条路径共用。
   */
  private applyKeyboardGeometry(reveal = false): void {
    this.syncMaxHeight()
    this.syncKeyboardOffset()
    this.syncDetentOffset()
    // 键盘占位后焦点所在的文本输入可能已被盖住：聚焦时键盘还没撑开，此处补一次滚入
    if (reveal && this.keyboardInset > 0) this.revealTextInput(null)
  }

  /** 视口尺寸变化（窗口 resize / 横竖屏切换）：按新面板高重算半开停驻位移与键盘几何 */
  private onViewportResize = (): void => {
    // passive 无容器行为：内嵌 PC 形态下视口变化不得改写面板几何（不写半开位移/键盘几何）
    if (this.hasAttr('passive')) return
    if (this.drag) {
      // 拖拽中不抢手势、不跳变：落定后再按新几何吸附
      this.geometryDirty = true
      return
    }
    if (this.releaseKeyboard) {
      // 旋转/resize 同时改写布局视口与可视视口：内插值可能与上一帧相同（订阅按值去重不回调），
      // 这里按当前视口重算一次内插，保证上限与底部让位跟住新尺寸
      this.keyboardInset = isSoftKeyboardVisible() ? getKeyboardInset() : 0
      this.applyKeyboardGeometry(false)
      return
    }
    this.syncDetentOffset()
  }

  /** 纯函数：SSR 快照与客户端渲染共用同一份模板，保证两路径结构严格一致 */
  private template(): string {
    return `
      <style>${STYLE}</style>
      <div class="overlay-root">
        <div class="backdrop" part="backdrop" aria-hidden="true"></div>
        <div class="sheet" part="sheet" role="dialog" aria-modal="true" tabindex="-1">
          <div class="handle" part="handle" aria-hidden="true"></div>
          <span class="status" part="status" role="status" aria-live="polite"></span>
          <div class="content" part="content"><slot></slot></div>
        </div>
      </div>
    `
  }

  private bind(): void {
    this.overlayRoot = this.shadow.querySelector<HTMLElement>('.overlay-root')
    this.backdrop = this.shadow.querySelector<HTMLElement>('.backdrop')
    this.sheet = this.shadow.querySelector<HTMLElement>('.sheet')
    this.handle = this.shadow.querySelector<HTMLElement>('.handle')
    this.statusEl = this.shadow.querySelector<HTMLElement>('.status')
    const handle = this.handle
    this.backdrop?.addEventListener('click', this.onBackdropClick)
    handle?.addEventListener('pointerdown', this.onHandlePointerDown)
    handle?.addEventListener('keydown', this.onHandleKeydown)
    // 视口 resize（含横竖屏切换）：半开停驻 px 与键盘让位随新面板/视口尺寸重算
    window.addEventListener('resize', this.onViewportResize)
    // 键盘监听挂宿主而非 shadowRoot：面板控件是 light DOM slot 内容，其 keydown 冒泡
    // 路径不经过本组件 shadowRoot——挂 shadowRoot 会漏掉全部真实焦点场景（与 Esc 焦点
    // 路由缺陷同源）。Esc 已移交 overlay-stack 文档级层栈，这里只承载 Tab 焦点陷阱。
    this.addEventListener('keydown', this.onHostKeydown)
    // focusin（bubbles + composed）挂宿主：面板控件是 light DOM slot 内容，键盘唤起后
    // 需要把它们滚回可见区；关闭态与 passive 分支由 revealTextInput 自行守卫。
    this.addEventListener('focusin', this.onFocusIn)
    // 断开连接必须退 Esc 层 + 弃挂起的聚焦重试 + 退软键盘订阅（否则残留幽灵层吞掉后续 Esc、
    // 键盘回调打到已断开的实例）；重连走 onReconnect() → bind() 重新注册，打开态由 update() 重新压栈
    this.onCleanup(() => {
      this.cancelFocusRetry()
      this.releaseOverlay()
      this.releaseKeyboardAware()
      window.removeEventListener('resize', this.onViewportResize)
      handle?.removeEventListener('keydown', this.onHandleKeydown)
    })
    this.onCleanup(() => this.endDrag())
  }

  protected override render(): void {
    this.shadow.innerHTML = this.template()
    this.bind()
    this.update()
  }

  /** 断开重连：重绑交互 + 重新注册断开清理（disconnectedCallback 已清空 cleanup 列表） */
  protected override onReconnect(): void {
    this.bind()
  }

  /** 真水合：校验 SSR 快照结构（backdrop/sheet/content 存在）后直接接管，跳过 shadow 重建 */
  protected override hydrate(): boolean {
    if (!this.shadow.querySelector('.backdrop')) return false
    if (!this.shadow.querySelector('.sheet')) return false
    this.bind()
    return true
  }

  override disconnectedCallback(): void {
    // 断连清内联变换：半开/拖拽残留不得随宿主 DOM 外泄污染后续布局
    if (this.sheet) this.sheet.style.transform = ''
    // open 态断连回收 portal 会话（不留孤儿宿主）
    this.portalSession?.destroy()
    this.portalSession = null
    super.disconnectedCallback()
  }

  protected override update(): void {
    const sheet = this.sheet
    if (!sheet) return
    // detents 关闭（移除 / 非法值）时档位归全开：半开位移与镜像都不得残留
    if (!this.detentsEnabled()) this.detent = 'full'
    // passive 被动透传：不做任何容器行为（max-height/聚焦/Esc 层/键盘感知均跳过）
    if (this.hasAttr('passive')) {
      // passive 不持有 portal 会话：动态切 passive 时拆回组件 shadow 原位（否则面板仍驻留
      // body 级 portal 宿主并保持 fixed 定位，内嵌驱动布局被污染）
      this.syncPortalSession()
      this.releaseOverlay()
      this.cancelFocusRetry()
      this.releaseKeyboardAware()
      // 退出容器行为：中止进行中手势，清掉此前写入的内联变换（半开/拖拽兜底位移不残留）
      this.endDrag()
      sheet.style.transform = ''
      // passive 无容器上限：清掉此前写入的内联 max-height（键盘夹取 px / 非 passive 基础值），
      // 让 `:host([passive]) .sheet { max-height: none }` 生效；切回非 passive 时 update 重写
      sheet.style.maxHeight = ''
      this.syncDetentUi()
      return
    }
    // portal 会话同步先行：面板落位后才做聚焦/手势定位（跨 shadow 搬移会丢焦点）
    this.syncPortalSession()
    // 键盘订阅要在上限同步之前定态：关闭时退订会把内插清零，否则本节会按上一帧的键盘态收紧上限
    this.syncKeyboardAware()
    this.syncMaxHeight()
    this.syncKeyboardOffset()
    if (this.hasAttr('open')) {
      // open 才压 Esc 层（文档级监听，不依赖焦点路由）；关闭即退栈防幽灵层
      this.acquireOverlay()
      // 展开时聚焦面板首个可聚焦元素（焦点陷阱的可达性基础）；
      // 首帧尝试失败（WebKit 焦点时序）走 rAF 兜底重试，仍失败聚焦面板容器
      this.focusInitial()
    } else {
      this.releaseOverlay()
      this.cancelFocusRetry()
      // 关闭即复位档位（下次打开从全开开始）；清掉手势残留的内联位移，
      // 否则 data-detent/拖动写入的 translateY 会盖住收起动画
      this.detent = 'full'
      this.endDrag()
      sheet.style.transform = ''
      if (this.statusEl) this.statusEl.textContent = ''
    }
    this.syncDetentUi()
    this.syncDetentOffset()
  }

  /** 请求关闭：宿主监听 oas-close 后移除 open 属性（受控通道，组件不擅自改 open） */
  private requestClose(reason: 'drag' | 'backdrop' | 'esc'): void {
    this.emit('close', { reason })
  }

  // ---- 软键盘感知（shared/soft-keyboard）：键盘可见时收紧上限 + 输入聚焦滚入可见区 ----

  /**
   * 同步 max-height 有效值：先按属性 / CSS 缺省写基础值，键盘可见时再夹一层可见视口上限。
   *
   * 基础值：数字按 vh 语义双写 vh → dvh（不支持 dvh 的引擎忽略第二条赋值，自然回退 vh——
   * 顺序即回退链，勿调换）；带单位值（px/rem/dvh 等）原样使用。
   * 键盘夹取：`min(既有上限, 可见视口高 - 上下各 8px 安全余量)`，恢复时回到基础值。
   */
  private syncMaxHeight(): void {
    const sheet = this.sheet
    if (!sheet) return
    const raw = this.getAttr('max-height', '')
    if (raw) {
      const numeric = NUMERIC_CAP_HEIGHT.test(raw)
      sheet.style.maxHeight = numeric ? `${raw}vh` : raw
      sheet.style.maxHeight = numeric ? `${raw}dvh` : raw
    } else {
      sheet.style.maxHeight = ''
    }
    if (this.keyboardInset > 0) {
      const limit = Math.max(0, this.visibleHeight() - KEYBOARD_SAFE_MARGIN * 2)
      // 上面已把内联重置为属性基础值（无属性则清空），computed 此刻读到的即声明上限
      // （属性内联优先；无属性时读 CSS 规则与 --oas-bottom-sheet-max-height 覆盖）
      const declared = resolveSheetMaxHeightPx(sheet, '--oas-bottom-sheet-max-height', 0.85)
      sheet.style.maxHeight = `${Math.round(declared == null ? limit : Math.min(declared, limit))}px`
    }
    // 上限精确为 0px 时收起顶缘描边（内联 0px / 属性 0 / CSS 变量 0px / 键盘夹取到 0 单点覆盖）；
    // 此处内联已落定（纯 px 走快路径），>0 或 none（null）时移除标记恢复 1px 描边
    const capPx = resolveSheetMaxHeightPx(sheet, '--oas-bottom-sheet-max-height', 0.85)
    sheet.toggleAttribute('data-zero-cap', capPx === 0)
  }

  /** 可见视口高度（px）：优先 visualViewport（键盘/工具栏后的真实可见区），回退布局视口 */
  private visibleHeight(): number {
    const viewport = window.visualViewport
    if (viewport && viewport.height > 0) return viewport.height
    return window.innerHeight
  }

  /**
   * 键盘感知订阅定态（幂等）：open + 非 passive + 未 opt-out 才持有订阅。
   * 订阅即回调一次当前内插——打开时键盘已在（从输入框直接唤起抽屉）也能立刻收紧。
   */
  private syncKeyboardAware(): void {
    const should = this.hasAttr('open') && !this.hasAttr('passive') && this.keyboardAwareEnabled()
    if (!should) {
      this.releaseKeyboardAware()
      return
    }
    if (this.releaseKeyboard) return
    this.releaseKeyboard = subscribeSoftKeyboard(this.onKeyboardChange)
  }

  /** 退订并清内插（关闭 / passive / 断开 / opt-out 都走这里，幂等） */
  private releaseKeyboardAware(): void {
    this.releaseKeyboard?.()
    this.releaseKeyboard = null
    const clamped = this.keyboardInset > 0
    this.keyboardInset = 0
    this.geometryDirty = false
    this.syncKeyboardOffset()
    // 键盘夹取写入的内联 px 上限随退订清理：恢复属性声明的基础值（无属性则清内联），
    // 避免 passive 的 `max-height: none` / 断连后宿主布局仍被旧键盘像素值压住
    if (clamped) this.syncMaxHeight()
  }

  /**
   * 同步底部让位 CSS 变量（`--oas-keyboard-inset`，px）：键盘可见时写内插，
   * 不可见/关闭时移除内联变量（CSS 缺省 0px）。与拖拽 transform 正交合成，互不覆盖。
   */
  private syncKeyboardOffset(): void {
    const sheet = this.sheet
    if (!sheet) return
    if (this.keyboardInset > 0) {
      sheet.style.setProperty('--oas-keyboard-inset', `${Math.round(this.keyboardInset)}px`)
    } else {
      sheet.style.removeProperty('--oas-keyboard-inset')
    }
  }

  /** `keyboard-aware` 三态：缺省开启；`off`（大小写不敏感）关闭；非法值回落到开启 */
  private keyboardAwareEnabled(): boolean {
    return this.getAttr('keyboard-aware', 'on').trim().toLowerCase() !== 'off'
  }

  /**
   * 把聚焦中的文本输入滚入面板可见区（`block: 'nearest'`：已在可见区则不动）。
   * @param target `focusin` 的事件目标；`null` 表示读当前深层焦点（键盘占位后的二次滚入）
   */
  private revealTextInput(target: EventTarget | null): void {
    if (!this.hasAttr('open') || this.hasAttr('passive')) return
    const el = this.textInputElement(target)
    if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest' })
  }

  /**
   * 解出焦点位置上的文本输入。
   * `focusin` 目标在自定义元素边界会 retarget 到宿主（如 `oas-input`），所以逐层穿透 shadow
   * 取真正的控件；`scrollIntoView` 会沿 flat tree 逐级滚动祖先滚动容器（面板 `.content` 在内）。
   */
  private textInputElement(target: EventTarget | null): HTMLElement | null {
    let el: Element | null
    if (target instanceof Element) {
      el = target
    } else {
      const root = this.getRootNode()
      el = root instanceof ShadowRoot ? root.activeElement : document.activeElement
    }
    while (el instanceof HTMLElement && el.shadowRoot?.activeElement) {
      el = el.shadowRoot.activeElement
    }
    if (!(el instanceof HTMLElement)) return null
    if (el instanceof HTMLTextAreaElement) return el
    if (el instanceof HTMLInputElement) return TEXT_INPUT_TYPES.has((el.type || 'text').toLowerCase()) ? el : null
    if (el.isContentEditable === true) return el
    const editable = el.getAttribute('contenteditable')
    return editable != null && editable.toLowerCase() !== 'false' ? el : null
  }

  private onKey(e: KeyboardEvent): void {
    if (!this.hasAttr('open')) return
    // Esc 不在这里处理：移交 overlay-stack 文档级层栈（焦点落在任何位置都能关；
    // 多层浮层同开时后开者先关）。原 shadowRoot 监听依赖焦点路由，WebKit 下焦点
    // 掉 body 时按 Esc 关不掉弹层（用户可感知缺陷，已修）。
    if (e.key === 'Tab') this.trapFocus(e)
  }

  // ---- Esc 层栈（overlay-stack 协议，对齐 modal/coupon 先例） ----

  /** 压入共享 Esc 层（幂等）：文档级监听承接 Esc，焦点无论在哪都能触发关闭请求 */
  private acquireOverlay(): void {
    if (this.releaseEscapeLayer) return
    this.releaseEscapeLayer = pushEscapeLayer({
      name: 'bottom-sheet',
      // open 态守卫：已关闭/断开/passive 时跳过本层，不吞后续 Esc（防幽灵层）
      active: () => this.isConnected && this.hasAttr('open') && !this.hasAttr('passive'),
      handle: () => {
        this.requestClose('esc')
        return true
      },
    })
  }

  /** 退 Esc 层（幂等）：关闭、passive、断开连接都走这里 */
  private releaseOverlay(): void {
    this.releaseEscapeLayer?.()
    this.releaseEscapeLayer = null
  }

  // ---- 打开态聚焦（首帧同步尝试 + rAF 兜底重试，WebKit 焦点时序修复） ----

  /**
   * 同组件兄弟控件持有焦点：让位，不抢焦点。
   * 场景：本组件嵌在宿主组件 shadow 内（如 combobox 移动形态——输入框与底部抽屉是同辈）。
   * 宿主组件的输入框持焦时打开抽屉，抢焦点会触发输入框 blur → 宿主收起面板（回归实证）。
   * 抽屉自身成为最外层（root = document）时不触发让位，聚焦行为照旧。
   */
  private focusOwnedBySibling(): boolean {
    const root = this.getRootNode()
    if (!(root instanceof ShadowRoot)) return false
    const active = root.activeElement
    if (!active || active === this) return false
    // 焦点在本面板自身内容里 → 不算兄弟（由 isFocusInPanel 管）
    if (this.contains(active) || (this.sheet?.contains(active) ?? false)) return false
    // 焦点在同 shadow root 的其它控件上（Element.contains 不穿透 shadow，
    // 不能用 root.host.contains——宿主组件的输入框在宿主 shadow 内会恒判 false）
    return active.getRootNode() === root
  }

  /** 打开态聚焦：先试首个可聚焦控件（不含档位把手：首焦点落面板内容）；焦点未落面板则 rAF 兜底重试一次，仍失败聚焦面板容器（tabindex=-1） */
  private focusInitial(): void {
    if (this.focusOwnedBySibling()) {
      this.cancelFocusRetry()
      return
    }
    const first = this.getFocusables(false)[0]
    if (first instanceof HTMLElement) first.focus()
    if (this.isFocusInPanel()) {
      this.cancelFocusRetry()
      return
    }
    this.scheduleFocusRetry()
  }

  /** 焦点是否已落在面板内（轻 DOM slot 控件 / 面板容器；shadow 内聚焦时 document.activeElement retarget 到 host；
   *  portal 态面板在宿主 light DOM，按宿主 contains 判） */
  private isFocusInPanel(): boolean {
    const portal = this.portalSession?.host
    const root = this.getRootNode()
    let active: Element | null = root instanceof ShadowRoot ? root.activeElement : document.activeElement
    if (portal && active === portal) active = portal.shadowRoot?.activeElement ?? null
    if (!active) return false
    return (
      active === this.sheet ||
      (this.sheet?.contains(active) ?? false) ||
      this.contains(active) ||
      (portal != null && portal.contains(active))
    )
  }

  /** rAF 兜底重试（幂等排程）：首帧 focus 被浏览器焦点时序吞掉时二次尝试；仍失败则聚焦面板容器 */
  private scheduleFocusRetry(): void {
    if (this.focusRetryFrame != null) return
    this.focusRetryFrame = requestAnimationFrame(() => {
      this.focusRetryFrame = null
      // 排程期间已关闭/断开/passive：直接弃单，不得在关闭后还抢焦点
      if (!this.isConnected || !this.hasAttr('open') || this.hasAttr('passive')) return
      // 排程期间焦点已被宿主组件兄弟控件持有（如 combobox 输入框）：让位，不抢
      if (this.focusOwnedBySibling()) return
      if (this.isFocusInPanel()) return
      const first = this.getFocusables(false)[0]
      if (first instanceof HTMLElement) first.focus()
      if (this.isFocusInPanel()) return
      this.sheet?.focus()
    })
  }

  private cancelFocusRetry(): void {
    if (this.focusRetryFrame == null) return
    cancelAnimationFrame(this.focusRetryFrame)
    this.focusRetryFrame = null
  }

  // ---- 下滑手势：pointerdown 起步，move 跟手，up 按速度 / 档位判定 ----

  private startDrag(e: PointerEvent): void {
    if (!this.hasAttr('open')) return
    if (e.button !== 0 && e.pointerType !== 'touch') return
    // 重入守卫：拖拽进行中忽略新的 pointerdown——第二指落下不得重置起点/高度快照
    // （否则第一指的后续 move 会以第二指起点计算偏移，面板跳变；同 swipe-cell 口径）
    if (this.drag) return
    e.preventDefault()
    const height = this.panelHeight()
    const startOffset = this.detent === 'half' ? height / 2 : 0
    this.drag = { session: beginGesture(e), startOffset, height }
    this.dragOffset = startOffset
    this.velocity.reset()
    this.velocity.push(e.clientY, e.timeStamp)
    this.sheet?.classList.add('dragging')
    document.addEventListener('pointermove', this.onDragMove, { passive: false })
    // up/cancel 用**持久**监听（不带 once）：多指场景下第二指先松手时，once 监听会被
    // 提前摘除——第一指仍在拖、监听已没，拖拽卡死在 dragging 态。过滤器负责忽略非本会话
    // 的 up，真正的结束（第一指 up/cancel）才统一移除全部监听。
    document.addEventListener('pointerup', this.endDragGesture)
    document.addEventListener('pointercancel', this.endDragGesture)
  }

  private onDragMove = (e: PointerEvent): void => {
    const drag = this.drag
    if (!drag || !this.sheet) return
    // 多指过滤：只有发起会话的那根手指驱动偏移与速度（第二指的 move 一律忽略，
    // preventDefault 也一并让位——不能替第二指吞掉默认行为）
    if (!gestureMatches(drag.session, e)) return
    if (e.cancelable) e.preventDefault()
    trackGesture(drag.session, e)
    // 只跟下滑（上推钳到 0，半开态上推可回到全开），下沿钳到面板高度
    const offset = Math.max(0, Math.min(drag.height, drag.startOffset + drag.session.dy))
    this.dragOffset = offset
    this.sheet.style.transform = `translateY(${offset}px)`
    this.velocity.push(e.clientY, e.timeStamp)
  }

  private endDragGesture = (e: PointerEvent): void => {
    const drag = this.drag
    if (!drag) return
    // 多指过滤：第二指的 up/cancel 不终结拖拽（第一指松手才落定）
    if (!gestureMatches(drag.session, e)) return
    this.drag = null
    finishGesture(drag.session, e.type === 'pointercancel' ? 'cancel' : 'up')
    this.sheet?.classList.remove('dragging')
    document.removeEventListener('pointermove', this.onDragMove)
    document.removeEventListener('pointerup', this.endDragGesture)
    document.removeEventListener('pointercancel', this.endDragGesture)
    this.settleDrag(drag)
    // 拖拽期间被延后的键盘/视口几何变化：落定后补应用（含半开位移按新面板高重算）
    if (this.geometryDirty) {
      this.geometryDirty = false
      this.applyKeyboardGeometry(this.keyboardInset > 0)
    }
  }

  /**
   * 落定判定：速度优先（快速下滑即关、快速上推回全开），否则吸附最近档位。
   * 档位集合：未启用 detents = [全开 0, 关闭 height]（最近即「过面板一半关」）；
   * 启用 detents = [全开 0, 半开 height/2, 关闭 height]。
   */
  private settleDrag(drag: DragState): void {
    const offset = this.dragOffset
    const velocity = this.velocity.velocity()
    const detents = this.detentsEnabled()
    let target: number
    if (velocity >= FLICK) {
      target = drag.height
    } else if (velocity <= -FLICK) {
      target = 0
    } else {
      const stops = detents ? [0, drag.height / 2, drag.height] : [0, drag.height]
      target = 0
      let best = Infinity
      for (const stop of stops) {
        const distance = Math.abs(offset - stop)
        // 等距时先出现者优先（全开优先于关闭，与历史「严格大于阈值才关」一致）
        if (distance < best) {
          best = distance
          target = stop
        }
      }
    }
    this.velocity.reset()
    if (target >= drag.height) {
      if (this.sheet) this.sheet.style.transform = ''
      this.requestClose('drag')
    } else if (target > 0) {
      this.setDetent('half')
    } else {
      this.setDetent('full')
    }
  }

  /** 面板高度（px）：未排版环境（happy-dom / 首帧）回落兜底值，保持历史慢速阈值 80px */
  /** portal 开关：缺省开启；`portal="off"`（大小写不敏感）回退原位。passive 模式不 portal。
   *  内嵌承载件不 portal：sheet 位于其他组件 shadow root 内（date-picker/time-picker/
   *  select/cascader/tree-select/combobox 的移动抽屉承载容器）时，搬移 + slot 桥接会把
   *  消费方的面板物理搬出其 shadow（样式全丢）——内嵌容器是内部实现件，恒原位。
   *  独立使用（宿主根 = document）才启用 portal。 */
  private portalOn(): boolean {
    if (this.hasAttr('passive')) return false
    if (this.getRootNode() !== document) return false
    return this.getAttr('portal', 'on').trim().toLowerCase() !== 'off'
  }

  /** portal 会话同步（open 且非 passive 非 off → sheet 移入宿主；收起/off/passive → 拆会话还原） */
  private syncPortalSession(): void {
    const want = this.hasAttr('open') && !this.hasAttr('passive') && this.portalOn()
    if (!want) {
      this.portalSession?.destroy()
      this.portalSession = null
      return
    }
    const moved = this.overlayRoot ?? this.sheet
    if (!moved) return
    if (this.portalSession) {
      if (this.portalSession.host.shadowRoot?.contains(moved)) {
        this.portalSession.forwardVars()
        // open 期间宿主侧新增的插槽内容补桥接（幂等：已桥接节点原地不动）
        this.portalSession.bridgeSlots()
        return
      }
      this.portalSession.destroy()
      this.portalSession = null
    }
    const session = mountOverlayPortal({
      component: 'bottom-sheet',
      style: STYLE,
      panel: moved,
      owner: this,
      zIndex: 'calc(var(--oas-z-index-base, 0) + var(--oas-z-overlay, 1040))',
      // open/hidden/passive 镜像：STYLE 的 `:host([open]) .sheet` / `:host([hidden])` /
      // `:host([passive]) .sheet` 规则在 portal shadow 以宿主 div 为 :host——无镜像则抽屉显隐/
      // 被动态失明（正常 passive 切换在 update 中同步拆会话，镜像兜底属性变更时序）
      mirrorHostAttrs: ['data-detent', 'dir', 'open', 'hidden', 'passive'],
      // 默认 slot 桥接：面板搬移后 slot 投影宿主 light 内容（不桥接则内容黑洞）
      slotSelector: ':scope > *',
      inheritContext: true,
    })
    if (!session) return
    this.portalSession = session
    // keydown 通道扩 portal 宿主：组件元素上的监听在面板搬移后收不到键盘事件（宿主侧经
    // 包装守卫跳过已转发原事件，owner 路径为唯一有效处理）
    session.host.addEventListener('keydown', this.onPortalHostKeydown)
    // focusin 同理扩 portal 宿主：软键盘感知的输入滚入依赖组件元素上的 focusin
    session.host.addEventListener('focusin', this.onPortalHostFocusIn)
  }

  /** 面板内后代查询（双位置） */
  private panelQuery<T extends Element = Element>(selector: string): T | null {
    return (
      this.shadow.querySelector<T>(selector) ?? this.portalSession?.host.shadowRoot?.querySelector<T>(selector) ?? null
    )
  }

  private panelHeight(): number {
    const height = this.sheet?.getBoundingClientRect().height ?? 0
    return Number.isFinite(height) && height > 0 ? height : FALLBACK_SHEET_HEIGHT
  }

  /** 是否启用半开档位（`detents` 值含 half） */
  private detentsEnabled(): boolean {
    return this.getAttr('detents', '')
      .split(/[\s,]+/)
      .some((token) => token === 'half')
  }

  /** 写入档位（全开 / 半开）并同步视觉、aria 与读屏播报 */
  private setDetent(next: Detent): void {
    const changed = next !== this.detent
    this.detent = next
    this.syncDetentUi()
    this.syncDetentOffset()
    // 只在档位真正变化时播报（回弹到原档位不重复打扰）
    if (changed) this.announceDetent()
  }

  /** 档位状态镜像：`data-detent` 供 CSS/宿主消费；面板展开时把手解锁为档位切换控件 */
  private syncDetentUi(): void {
    const enabled = this.detentsEnabled() && !this.hasAttr('passive')
    const open = this.hasAttr('open')
    if (enabled && open) this.setAttribute('data-detent', this.detent)
    else this.removeAttribute('data-detent')
    const handle = this.handle
    if (!handle) return
    // 把手只在「detents 启用 + 面板展开」时是控件：关闭态面板不可交互（translated 出视口），
    // 控件语义若留着，读屏会把隐藏面板里的档位按钮报出来、Tab 序列也会多一个不可达停靠点。
    // 关闭态一律回落 aria-hidden 装饰语义。
    if (enabled && open) {
      handle.removeAttribute('aria-hidden')
      handle.setAttribute('role', 'button')
      handle.setAttribute('tabindex', '0')
      handle.setAttribute('aria-label', this.t('bottomSheet.detentLabel'))
      handle.setAttribute('aria-expanded', this.detent === 'full' ? 'true' : 'false')
    } else {
      handle.setAttribute('aria-hidden', 'true')
      handle.removeAttribute('role')
      handle.removeAttribute('tabindex')
      handle.removeAttribute('aria-label')
      handle.removeAttribute('aria-expanded')
    }
  }

  /** 半开档位的位移（内联 px，与拖动同一单位保证过渡可插值）；拖动中不干预 */
  private syncDetentOffset(): void {
    const sheet = this.sheet
    if (!sheet || this.drag) return
    if (!this.hasAttr('open') || this.hasAttr('passive') || this.detent !== 'half') {
      sheet.style.transform = ''
      return
    }
    sheet.style.transform = `translateY(${this.panelHeight() / 2}px)`
  }

  /** 读屏播报档位变化（detents 启用时；纯视觉隐藏的 status 区） */
  private announceDetent(): void {
    if (!this.statusEl || !this.hasAttr('open') || !this.detentsEnabled()) return
    this.statusEl.textContent = this.t(this.detent === 'half' ? 'bottomSheet.detentHalf' : 'bottomSheet.detentFull')
  }

  /** 把手的键盘等价路径：Enter / Space 在半开与全开之间切换 */
  private onHandleKey(e: KeyboardEvent): void {
    if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Spacebar') return
    // passive 无容器行为（把手也回落装饰语义）：焦点滞留时不得切档位/写内联位移
    if (!this.hasAttr('open') || this.hasAttr('passive') || !this.detentsEnabled()) return
    if (e.cancelable) e.preventDefault()
    this.setDetent(this.detent === 'full' ? 'half' : 'full')
  }

  private endDrag(): void {
    document.removeEventListener('pointermove', this.onDragMove)
    document.removeEventListener('pointerup', this.endDragGesture)
    document.removeEventListener('pointercancel', this.endDragGesture)
    this.sheet?.classList.remove('dragging')
    this.drag = null
    this.dragOffset = 0
    this.geometryDirty = false
    this.velocity.reset()
  }

  // ---- 焦点陷阱（Tab 圈内循环，参照 drawer 先例） ----

  /**
   * 可聚焦元素序列。
   * @param includeHandle 是否把 shadow 内的档位把手并入（陷阱序列为首位——flat tree 顺序里
   *   把手先于 slot 内容）。打开态初始聚焦传 `false`：首焦点仍落面板内容，档位把手是辅助
   *   控件，不抢内容焦点；陷阱用 `true`，让 Tab 在「把手 ↔ slot 内容」之间闭环。
   */
  private getFocusables(includeHandle = true): HTMLElement[] {
    const sel =
      'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'
    const out: HTMLElement[] = []
    // 状态判定（不读 aria 属性）：update() 里 focusInitial 早于 syncDetentUi，属性可能滞后一帧
    const handle = this.handle
    if (includeHandle && handle && this.detentsEnabled() && this.hasAttr('open') && !this.hasAttr('passive')) {
      out.push(handle)
    }
    for (const el of this.querySelectorAll<HTMLElement>(sel)) out.push(el)
    // portal 态：slot 内容已桥接进宿主 light DOM，自身 light 查询为空——补宿主侧
    const portal = this.portalSession?.host
    if (portal) for (const el of portal.querySelectorAll<HTMLElement>(sel)) out.push(el)
    return out
  }

  /** 当前焦点元素（解开本组件 shadow 一层：焦点在把手时 document.activeElement retarget 到宿主；
   *  portal 态焦点在宿主 shadow 内或宿主 light DOM，同样解一层） */
  private activeElementDeep(): HTMLElement | null {
    const root = this.getRootNode()
    let active: Element | null = root instanceof ShadowRoot ? root.activeElement : document.activeElement
    if (active === this) active = this.shadow?.activeElement ?? null
    // portal 态：焦点落在宿主 shadow 内时 document.activeElement retarget 到宿主 div
    const portal = this.portalSession?.host
    if (portal && active === portal) active = portal.shadowRoot?.activeElement ?? null
    return active instanceof HTMLElement ? active : null
  }

  private trapFocus(e: KeyboardEvent): void {
    // 陷阱序列含 shadow 把手（detents 启用 + open）：末元素 Tab 回把手、把手 Shift+Tab 回末元素。
    // 中间的「把手 → 首个 slot 控件」「首个 slot 控件 → 把手」由浏览器原生 flat-tree 顺序完成。
    const focusables = this.getFocusables()
    if (focusables.length === 0) return
    const first = focusables[0]!
    const last = focusables[focusables.length - 1]!
    const active = this.activeElementDeep()
    if (e.shiftKey && active === first) {
      e.preventDefault()
      last.focus()
      return
    }
    if (!e.shiftKey && active === last) {
      e.preventDefault()
      first.focus()
    }
  }
}
