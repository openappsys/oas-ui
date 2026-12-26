import { isImeKeyEvent } from '@oas-ui/core/ime'
import { OASElement } from '@oas-ui/core/oas-element'
import { resolveDirection } from '../../shared/direction.js'
import { addOutsideDismiss, removeOutsideDismiss } from '../../shared/outside-dismiss.js'
import { pushEscapeLayer } from '../../shared/overlay-stack.js'
import { computePosition, getViewportRect, type Placement, type Viewport } from '../../overlay/floating/index.js'
import { mountOverlayPortal, type OverlayPortalSession } from '../../shared/overlay-portal.js'
import { parseColor, formatColor, formatSwatch, type RGBA } from './color.js'
import { registeredColorPickerCapabilities, onColorPickerCapabilityRegistered } from './oas-color-picker-capability.js'
import { devWarn } from '../../shared/dev-warn.js'

/** placement 合法取值：12 向（四基向 × start/end 交叉轴对齐），默认 bottom（与 date-picker 同一枚举） */
const VALID_PLACEMENTS: readonly Placement[] = [
  'top',
  'top-start',
  'top-end',
  'bottom',
  'bottom-start',
  'bottom-end',
  'left',
  'left-start',
  'left-end',
  'right',
  'right-start',
  'right-end',
]

/** 预设色板默认值（与一期前视觉一致） */
const DEFAULT_PRESETS = [
  '#0b6cff',
  '#16a34a',
  '#d97706',
  '#dc2626',
  '#9333ea',
  '#0ea5e9',
  '#18181b',
  '#71717a',
  '#a1a1aa',
  '#e4e4e7',
  '#ffffff',
  '#f4f4f5',
]

/** 内部缺省色：value 为空/非法时面板通道的起始值（仅展示用，不写回 value） */
const DEFAULT_COLOR: RGBA = { r: 0, g: 102, b: 255, a: 1 }

/** 最近使用色条容量上限 */
const RECENT_MAX = 8

/** 视口夹取边距（与 date-picker 一致） */
const VIEWPORT_PADDING = 8 /** 面板与触发器的纵向间距（与一期前 top: calc(100% + 4px) 一致） */
const PANEL_GAP = 4

/** 预设项：字符串任意 CSS 颜色，或 { color, label }（label 供可访问名） */
type PresetEntry = string | { color: string; label?: string }

/**
 * color-picker 的设计器能力（2D 色域 + hue 竖条 + gradient 多 stop 编辑器）在
 * 宿主渲染/更新管线上的挂接点（能力包 controller 实现；与 table 的 TableEditCapability 同构）。
 *
 * 核心（OASColorPicker）不实现任何 2D/gradient 逻辑：能力包经能力注册表
 * （oas-color-picker-capability.js）注入后，模板按需输出设计器区域并把对应分支委托给
 * 本接口方法；未注入能力时设计器 UI 不渲染、mode=gradient 配置静默失效并在 dev 告警一次。
 */
export interface ColorPickerDesignerCapability {
  /** 同步渐变值：解析 value（linear-gradient/纯色/空）→ stops；非渐变 no-op */
  syncValue(): void
  /** 当前编辑色：渐变模式 = 活动 stop 色；否则 null（核心以单色兜底） */
  editingColor(): RGBA | null
  /** 编辑提交路由：渐变模式改写活动 stop 色并序列化提交；非渐变返回 false（核心走单色） */
  applyColor(color: RGBA): boolean
  /** 同步渐变编辑区（显隐 + stops 手柄/背景 + 移除可用态） */
  syncGradientControls(): void
  /** 渐变 trigger 展示（色块渐变背景 + 文本）——渐变模式下核心委托 */
  paintGradientTrigger(): void
  /** 2D 色域 + hue 竖条绘制（读当前编辑色） */
  paintSvHue(): void
}

/** 渐变模式是否请求（mode 属性意图；与能力是否已注入无关） */
const DESIGNER_CAPABILITY_HINT =
  '[oas-color-picker] 2D 色域/gradient 设计器能力未注入：检测到 mode=gradient 配置但能力缺失，相关配置已静默失效。主路径 @oas-ui/ui/form/color-picker 已默认内含该能力；仅纯核路径 form/color-picker/core 需要显式 import "@oas-ui/ui/form/color-picker/designer"（import 即注册）或改从主路径引入。'

/** 设计器能力告警去重（同值去重，同控件惯例） */
const warnedDesignerCapability = new Set<string>()

/** dev 告警：mode=gradient 配置但设计器能力未注入（页面级仅告警一次） */
function warnDesignerNotImported(): void {
  if (warnedDesignerCapability.has(DESIGNER_CAPABILITY_HINT)) return
  warnedDesignerCapability.add(DESIGNER_CAPABILITY_HINT)
  devWarn(DESIGNER_CAPABILITY_HINT)
}

const STYLE = `
:host {
  display: inline-block;
  font-family: inherit;
}
:host([hidden]) {
  display: none;
}
:host([inline]) {
  display: block;
}
.wrapper {
  position: relative;
  display: inline-block;
}
:host([inline]) .wrapper {
  display: block;
}
.trigger {
  appearance: none;
  box-sizing: border-box;
  min-height: var(--oas-control-height-md);
  display: inline-flex;
  align-items: center;
  gap: var(--oas-space-2);
  padding: 0 var(--oas-space-3);
  border: 1px solid var(--oas-color-border);
  border-radius: var(--oas-radius-md);
  background: var(--oas-color-bg);
  color: var(--oas-color-text-primary);
  font-size: var(--oas-font-size-md);
  font-family: inherit;
  cursor: pointer;
  transition: border-color var(--oas-transition-fast) var(--oas-ease-out),
    box-shadow var(--oas-transition-fast) var(--oas-ease-out);
}
:host([inline]) .trigger {
  display: none;
}
:host([size='large']) .trigger,
:host([size='lg']) .trigger {
  min-height: var(--oas-control-height-lg);
  font-size: var(--oas-font-size-lg);
}
:host([size='small']) .trigger,
:host([size='sm']) .trigger {
  min-height: var(--oas-control-height-sm);
  font-size: var(--oas-font-size-sm);
}
.trigger:hover {
  border-color: var(--oas-color-primary);
}
.trigger:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
.trigger[aria-expanded='true'] {
  border-color: var(--oas-color-primary);
}
.trigger[disabled] {
  cursor: not-allowed;
  background: var(--oas-color-bg-disabled);
  color: var(--oas-color-text-disabled);
}
:host([readonly]) .trigger {
  cursor: default;
}
.swatch {
  width: 18px;
  height: 18px;
  border-radius: var(--oas-radius-sm);
  border: 1px solid var(--oas-color-border);
  flex-shrink: 0;
}
/* 半透明色：棋盘格底（色板颜色作 background-color 叠在上层） */
.swatch.alpha-checker {
  background-image: repeating-conic-gradient(
    var(--oas-color-bg-hover) 0% 25%,
    var(--oas-color-bg) 0% 50%
  );
  background-size: 10px 10px;
}
.swatch.grad-swatch {
  background-size: 100% 100%;
}
.swatch[hidden] {
  display: none;
}
.hex-text {
  font-variant-numeric: tabular-nums;
  min-width: 52px;
  /* hex 色值内容 LTR 锁定（对齐代码块惯例） */
  direction: ltr;
  text-align: left;
  unicode-bidi: isolate;
}
.hex-text.placeholder {
  color: var(--oas-color-text-secondary);
}
.hex-text[hidden] {
  display: none;
}
/* fixed + computePosition 锚定 trigger：与 date-picker 同定位契约——
   逃出祖先 overflow 容器裁剪；右缘/底缘不足自动夹取或翻转，collisionPadding 兜底 */
.panel {
  position: fixed;
  z-index: calc(var(--oas-z-index-base, 0) + var(--oas-z-dropdown, 1000));
  background: var(--oas-color-bg);
  border: 1px solid var(--oas-color-border);
  border-radius: var(--oas-radius-md);
  box-shadow: var(--oas-shadow-md);
  /* 磨砂玻璃接线（容器级 surface）：变量缺省时零影响 */
  -webkit-backdrop-filter: var(--oas-glass-blur, none);
  backdrop-filter: var(--oas-glass-blur, none);
  outline: 1px solid var(--oas-glass-ring, transparent);
  outline-offset: -1px;
  padding: var(--oas-space-3);
  display: none;
  box-sizing: border-box;
  width: 224px;
}
.panel.open {
  display: block;
}
/* inline：面板就地渲染（host 自组弹层场景），无 popup 定位契约 */
:host([inline]) .panel {
  position: static;
  display: block;
  width: 100%;
  box-shadow: none;
  border-radius: var(--oas-radius-md);
}
.preset-title {
  font-size: var(--oas-font-size-xs);
  color: var(--oas-color-text-secondary);
  margin-bottom: var(--oas-space-2);
}
/* 最近使用色条（recent）：与预设区同视觉语言，置于面板最底部 */
.recent {
  margin-top: var(--oas-space-2);
  padding-top: var(--oas-space-2);
  border-top: 1px solid var(--oas-color-border);
}
.recent[hidden] {
  display: none;
}
.recent-title {
  font-size: var(--oas-font-size-xs);
  color: var(--oas-color-text-secondary);
  margin-bottom: var(--oas-space-2);
}
.recent-list {
  display: flex;
  flex-wrap: wrap;
  gap: var(--oas-space-1);
}
.recent-swatch {
  appearance: none;
  width: 20px;
  height: 20px;
  border-radius: var(--oas-radius-sm);
  border: 1px solid var(--oas-color-border);
  cursor: pointer;
  padding: 0;
  transition: transform var(--oas-transition-fast) var(--oas-ease-out);
}
.recent-swatch:hover {
  transform: scale(1.12);
}
.recent-swatch:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
.recent-swatch.alpha-checker {
  background-image: repeating-conic-gradient(
    var(--oas-color-bg-hover) 0% 25%,
    var(--oas-color-bg) 0% 50%
  );
  background-size: 8px 8px;
}
.presets {
  display: grid;
  grid-template-columns: repeat(var(--preset-cols, 8), 1fr);
  gap: var(--oas-space-1);
  margin-bottom: var(--oas-space-3);
}
.preset {
  width: 100%;
  aspect-ratio: 1;
  border-radius: var(--oas-radius-sm);
  border: 1px solid var(--oas-color-border);
  cursor: pointer;
  padding: 0;
  transition: transform var(--oas-transition-fast) var(--oas-ease-out);
}
.preset.alpha-checker {
  background-image: repeating-conic-gradient(
    var(--oas-color-bg-hover) 0% 25%,
    var(--oas-color-bg) 0% 50%
  );
  background-size: 8px 8px;
}
.preset:hover {
  transform: scale(1.12);
}
.preset:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
.preset[hidden] {
  display: none;
}
/* 渐变编辑区（仅 mode=gradient，designer 能力注入后模板输出） */
.grad {
  margin-bottom: var(--oas-space-3);
}
.grad[hidden] {
  display: none;
}
.grad-head {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: var(--oas-space-1);
  margin-bottom: var(--oas-space-1);
}
.grad-tools {
  display: inline-flex;
  gap: var(--oas-space-1);
}
.grad-track {
  position: relative;
  height: 18px;
  border-radius: var(--oas-radius-sm);
  border: 1px solid var(--oas-color-border);
  overflow: visible;
}
.grad-bg {
  position: absolute;
  inset: 0;
  border-radius: var(--oas-radius-sm);
}
.grad-stops {
  position: absolute;
  inset: 0;
}
.grad-stop {
  position: absolute;
  top: 50%;
  width: 16px;
  height: 16px;
  box-sizing: border-box;
  transform: translate(-50%, -50%);
  border-radius: 50%;
  border: 2px solid var(--oas-color-bg);
  box-shadow: 0 0 0 1px var(--oas-color-border);
  cursor: ew-resize;
  touch-action: none;
}
.grad-stop[data-active='true'] {
  border-color: var(--oas-color-primary);
  box-shadow: var(--oas-focus-ring);
  z-index: 2;
}
.grad-stop:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
/* 2D 色域行：saturation/brightness 平面 + 右侧 hue 竖条（designer 能力注入后模板输出） */
.sv-row {
  display: flex;
  gap: var(--oas-space-2);
  margin-bottom: var(--oas-space-2);
}
.sv2d {
  position: relative;
  flex: 1 1 auto;
  min-width: 0;
  height: 140px;
  border-radius: var(--oas-radius-sm);
  border: 1px solid var(--oas-color-border);
  cursor: crosshair;
  touch-action: none;
}
.sv2d:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
.sv2d-thumb,
.hue-thumb {
  position: absolute;
  box-sizing: border-box;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  border: 2px solid var(--oas-color-bg);
  box-shadow: 0 0 0 1px var(--oas-color-border);
  pointer-events: none;
}
.sv2d-thumb {
  transform: translate(-50%, -50%);
}
.hue {
  position: relative;
  flex: 0 0 16px;
  height: 140px;
  border-radius: var(--oas-radius-sm);
  border: 1px solid var(--oas-color-border);
  cursor: ns-resize;
  touch-action: none;
}
.hue:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
.hue-thumb {
  left: 50%;
  transform: translate(-50%, -50%);
}
.row {
  display: flex;
  align-items: center;
  gap: var(--oas-space-2);
  margin-bottom: var(--oas-space-2);
}
.row[hidden] {
  display: none;
}
.row label {
  font-size: var(--oas-font-size-xs);
  color: var(--oas-color-text-secondary);
  width: 32px;
  flex-shrink: 0;
}
.row input[type='range'] {
  flex: 1;
  accent-color: var(--oas-color-primary);
}
.row input[type='number'] {
  box-sizing: border-box;
  width: 56px;
  height: var(--oas-control-height-sm);
  border: 1px solid var(--oas-color-border);
  border-radius: var(--oas-radius-sm);
  font-size: var(--oas-font-size-xs);
  font-family: inherit;
  background: var(--oas-color-bg);
  color: var(--oas-color-text-primary);
  padding: 0 var(--oas-space-1);
}
.row input[type='number']:focus {
  outline: none;
  border-color: var(--oas-color-primary);
}
.footer {
  display: flex;
  align-items: center;
  gap: var(--oas-space-2);
  margin-top: var(--oas-space-2);
  padding-top: var(--oas-space-2);
  border-top: 1px solid var(--oas-color-border);
}
.hex-input {
  box-sizing: border-box;
  flex: 1;
  min-width: 0;
  height: var(--oas-control-height-sm);
  border: 1px solid var(--oas-color-border);
  border-radius: var(--oas-radius-sm);
  font-size: var(--oas-font-size-xs);
  font-variant-numeric: tabular-nums;
  font-family: inherit;
  background: var(--oas-color-bg);
  color: var(--oas-color-text-primary);
  padding: 0 var(--oas-space-2);
}
.hex-input:focus {
  outline: none;
  border-color: var(--oas-color-primary);
}
.hex-input.invalid,
.hex-input[aria-invalid='true'] {
  border-color: var(--oas-color-danger);
}
.footer-button {
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  height: var(--oas-control-height-sm);
  border: 1px solid var(--oas-color-border);
  border-radius: var(--oas-radius-sm);
  background: var(--oas-color-bg);
  color: var(--oas-color-text-secondary);
  font-size: var(--oas-font-size-xs);
  font-family: inherit;
  cursor: pointer;
  padding: 0 var(--oas-space-2);
  flex-shrink: 0;
  transition: color var(--oas-transition-fast) var(--oas-ease-out),
    border-color var(--oas-transition-fast) var(--oas-ease-out);
}
.footer-button:hover:not(:disabled) {
  color: var(--oas-color-primary);
  border-color: var(--oas-color-primary);
}
.footer-button:focus-visible {
  outline: none;
  box-shadow: var(--oas-focus-ring);
}
.footer-button:disabled {
  cursor: not-allowed;
  opacity: 0.45;
}
.footer-button[hidden] {
  display: none;
}
.clear {
  color: var(--oas-color-text-secondary);
}
.clear:hover {
  color: var(--oas-color-danger);
  border-color: var(--oas-color-danger);
}
.grad-add,
.grad-remove {
  padding: 0;
  width: 20px;
  height: 20px;
}

@media (forced-colors: active) {
  /* 强制色下 box-shadow 被 UA 弃用：焦点环回退系统色实线 outline（WCAG 2.4.7） */
  .trigger:focus-visible,
  .recent-swatch:focus-visible,
  .preset:focus-visible,
  .grad-stop:focus-visible,
  .sv2d:focus-visible,
  .hue:focus-visible,
  .footer-button:focus-visible {
    outline: 1px solid CanvasText;
    outline-offset: 1px;
    box-shadow: none;
  }
  /* 数值 / HEX 输入框原用边框换色标示焦点（强制色下描边色被系统接管） */
  .row input[type='number']:focus,
  .hex-input:focus {
    outline: 1px solid CanvasText;
    outline-offset: 1px;
    box-shadow: none;
  }
}
`

/** 图标为原始绘制（非字体图标/非位图），随 currentColor 换色 */
const EYEDROPPER_SVG = `
  <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
    <path d="M8 1.8c.1 0 4.6 4.7 4.6 7.4a4.6 4.6 0 0 1-9.2 0C3.4 6.5 7.9 1.8 8 1.8Z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>
    <circle cx="8" cy="9.2" r="1.5" fill="currentColor"/>
  </svg>
`

/** 渐变工具按钮图标（+ / − 原始绘制） */
const PLUS_SVG = `<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" focusable="false"><path d="M5 1v8M1 5h8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`
const MINUS_SVG = `<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" focusable="false"><path d="M1 5h8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`

/** EyeDropper 全局（Chromium；能力检测用宽松类型） */
interface EyeDropperCtor {
  new (): { open(): Promise<{ sRGBHex: string }> }
}

export class OASColorPicker extends OASElement {
  static override get observedAttributes(): string[] {
    return [
      'value',
      'preset',
      'disabled',
      'disabled-skip',
      'placement',
      'show-alpha',
      'disabled-alpha',
      'color-format',
      'clearable',
      'value-on-clear',
      'size',
      'show-text',
      'uppercase',
      'readonly',
      'open',
      'preset-columns',
      'preset-rows',
      'mode',
      'inline',
      'portal',
      'recent',
      'recent-key',
    ]
  }

  /**
   * @apiProperty 当前值：单色为颜色字符串（受控 `value` 属性原样）；渐变模式为设计器
   * 序列化字符串。与 oas-change detail / FormData 提交口径一致。
   */
  get value(): string {
    return this.getAttr('value', '')
  }

  /**
   * 程序性写值（受控赋值即生效语义）：写受控 `value` 属性并强制 update 解析为新色、
   * 重绘触发器色块与文本，不派发任何事件。同值 `setAttribute` 不触发
   * attributeChangedCallback，显式 update 保证生效。
   */
  set value(v: string) {
    this.setAttribute('value', v == null ? '' : String(v))
    // 未首渲染（React 19 在元素连接前写 property 的时序）不得直调 update()：
    // syncControls 等路径读未渲染内部件会抛 TypeError 中断宿主整树；属性已写，
    // 首渲染自然读新值（与基类 attributeChangedCallback 的 !hasRendered 早退同语义）
    if (this.hasRendered) this.update()
  }

  private triggerEl: HTMLButtonElement | null = null
  private panel: HTMLElement | null = null
  private presets: PresetEntry[] = DEFAULT_PRESETS
  private presetsSig = ''
  private color: RGBA = { ...DEFAULT_COLOR }
  private hasValue = false
  /** open 状态机当前值（open 属性经 locked 折算为准；inline 下镜像同一折算值，常驻显隐
      不经状态机；首帧不派发 oas-open-change） */
  private openSynced = false
  /** 本次 update 的 open 变化是否来自宿主直接写属性（宿主已知状态，不回派事件） */
  private openFromHost = false
  /** 组件内部正在写宿主 open 属性（attributeChangedCallback 据此不视作宿主写入） */
  private internalOpenWrite = false
  private booted = false
  private placementWarned = false
  /** designer 能力 controller（经能力注册表注入；无则模板不渲染 2D/渐变区、mode=gradient 静默失效） */
  private designerCap: ColorPickerDesignerCapability | null = null
  /** 已注入能力名（attachCapabilities 幂等去重） */
  private attachedCaps = new Set<string>()
  /** 能力晚加入订阅的退订函数（connected 期订阅、disconnected 退订防泄漏） */
  private unsubCaps: (() => void) | undefined = undefined
  /** 最近使用色（最新在前，去重、上限 RECENT_MAX；recent 属性启用时记录） */
  private recentColors: string[] = []
  /** 最近色区渲染签名（避免 value 同步时重建节点打断焦点） */
  private recentSig = ''
  /** 已完成的最近色载入标记 + 对应 key（key 变化时重新载入） */
  private recentLoaded = false
  private loadedRecentKey = ''
  /** portal 会话（open 态把面板搬入 body 级宿主，规避 transform/contain 祖先捕获 fixed 包含块） */
  private portalSession: OverlayPortalSession | null = null
  /** 共享 Esc 层释放句柄（开态压栈、关态与断连释放；幂等） */
  private releaseEscapeLayer: (() => void) | null = null
  /** 渐变 stop 拖动会话标记（designer 经 suspendPanelReposition 置位）：拖动中 value 持续写回
      使 trigger 渐变文本变宽，center 对齐自动重定位会让轨道在指针下方平移 → 落点系统性偏差。
      拖动期间冻结 update 管线的自动重定位（resize/scroll 视口夹取路径不受此标记影响），
      结束拖动恢复一次重定位 */
  private panelRepositionSuspended = false

  /**
   * 视口 resize / 祖先滚动重定位（类字段引用：addEventListener 规范去重 + onReconnect 幂等重挂）。
   * 仅非 inline 的展开态有意义（inline 常显无需跟随，locked 冻结时也不重定位）。
   */
  private repositionOnViewportChange = (): void => {
    if (!this.isInline() && this.hasAttr('open') && !this.isLocked()) this.positionPanel()
  }

  /**
   * WebKit 焦点兜底（焦点在 body 时 trigger/panel 的 keydown 通道全部收不到）：共享 Esc 层
   * 监听 document（bubble），焦点悬空在 body 的 keydown 天然冒泡可达——Esc 面板悬空不收的
   * 问题由层栈覆盖；只处理「非 inline 展开」（inline 常驻面板不压栈，active() 亦早退，
   * 防干扰页面其它组件的 Esc 语义）。closeByKeyboard 幂等（已关再按不重复派发 oas-open-change）。
   */
  private armEscapeLayer(): void {
    if (this.releaseEscapeLayer) return
    this.releaseEscapeLayer = pushEscapeLayer({
      name: 'color-picker',
      active: () => this.hasAttr('open') && !this.isInline() && !this.isLocked(),
      handle: () => {
        this.closeByKeyboard()
        return true
      },
    })
  }

  /** 释放共享 Esc 层（幂等；置空句柄以便断连重连后重新压栈） */
  private disarmEscapeLayer(): void {
    this.releaseEscapeLayer?.()
    this.releaseEscapeLayer = null
  }

  /** 断开重连重绑（core onReconnect 钩子）：window resize/scroll 监听 cleanup 摘除后恢复
      （类字段引用，重挂不叠）；展开态下缩放/滚动面板跟随重定位不失效。
      开态（locked 之外持有 open）同步重挂外点关闭与共享 Esc 层：断连 cleanup
      摘除后 openSynced 镜像保持不变，重连 update 的开合状态机走无迁移路径不再经过
      syncPanelOpen，不在此重挂则外点/Esc 关闭失效（两者按幂等守卫，与 update 路径
      重复挂接无副作用；inline 下挂接零副作用——外点 handler 有 isInline 早退、Esc 层
      active() 有 inline/locked 早退，切回非 inline 后即时生效） */
  protected override onReconnect(): void {
    // 基类每次断连执行并清空 cleanupFns：重连必须重新注册全局监听的摘除清理，
    // 否则第二次断开时 resize/scroll 与外点关闭监听永久滞留（闭包强引用组件泄漏）
    this.registerLifecycleCleanups()
    if (!this.isLocked() && this.hasAttr('open')) {
      addOutsideDismiss(this.handleOutsideClick)
      this.armEscapeLayer()
    }
  }

  // ---------- 构造：快照注入 + 生命周期订阅晚加入 ----------

  constructor() {
    super()
    this.attachCapabilities()
  }

  override connectedCallback(): void {
    // 订阅晚加入 + catch-up 必须置于 super 之前：2D 色域/渐变编辑区由 template() 在
    // 首渲染一次性输出——宿主在能力注册后才连接时，先 attach 再走基类 render 即首帧带 designer
    // 结构；已连接后再注册则 attach 后能力对象就绪（后续渲染管线委托其方法）
    this.unsubCaps = onColorPickerCapabilityRegistered(() => this.attachCapabilities())
    this.attachCapabilities()
    super.connectedCallback()
  }

  override disconnectedCallback(): void {
    // 先回收 portal 会话（面板归还 owner 子树原位、宿主移除不留孤儿），再走基类清理
    this.portalSession?.destroy()
    this.portalSession = null
    this.unsubCaps?.()
    this.unsubCaps = undefined
    super.disconnectedCallback()
  }

  /** 幂等注入：按 name 去重，已注入的能力不重复 addController */
  private attachCapabilities(): void {
    for (const { name, factory } of registeredColorPickerCapabilities()) {
      if (this.attachedCaps.has(name)) continue
      this.attachedCaps.add(name)
      const controller = factory(this)
      this.addController(controller)
      if (name === 'designer') {
        this.designerCap = controller as unknown as ColorPickerDesignerCapability
      }
    }
  }

  // ---------- 属性读取 ----------

  private alphaEnabled(): boolean {
    return this.hasAttr('show-alpha')
  }

  private currentFormat(): 'hex' | 'rgb' {
    return this.getAttr('color-format', 'hex') === 'rgb' ? 'rgb' : 'hex'
  }

  isLocked(): boolean {
    if (this.injectDisabled()) return true
    return this.hasAttr('readonly')
  }

  private isInline(): boolean {
    return this.hasAttr('inline')
  }

  /** portal 开关：缺省 on；`off` 大小写不敏感回退原位 */
  private portalOn(): boolean {
    return this.getAttr('portal', 'on').trim().toLowerCase() !== 'off'
  }

  /**
   * portal 会话同步（幂等）：want 命中才挂载/保活（复用会话刷新变量转发），否则拆会话还原原位。
   * want 收齐四个条件：开态 + 非 inline（内嵌承载件恒原位）+ portal 未关 + 已连接主文档
   * （SSR/未连接 mount 返回 null 静默原位——嵌在其它组件 shadow 内同样不搬出）。
   */
  private syncPortalSession(open: boolean): void {
    const want = open && !this.isInline() && this.portalOn() && this.isConnected && this.getRootNode() === document
    if (!want) {
      this.portalSession?.destroy()
      this.portalSession = null
      return
    }
    if (!this.panel) return
    if (this.portalSession) {
      if (this.portalSession.host.shadowRoot?.contains(this.panel)) {
        this.portalSession.forwardVars()
        return
      }
      this.portalSession.destroy()
      this.portalSession = null
    }
    this.portalSession = mountOverlayPortal({
      component: 'color-picker',
      style: STYLE,
      panel: this.panel,
      owner: this,
      zIndex: 'calc(var(--oas-z-index-base, 0) + var(--oas-z-dropdown, 1000))',
      inheritContext: true,
    })
  }

  /** 面板内后代双位置查询：原位走组件 shadow，portal 态走宿主 shadow（引用随节点搬移仍有效） */
  private panelQuery<T extends Element = Element>(selector: string): T | null {
    return (
      this.shadow.querySelector<T>(selector) ?? this.portalSession?.host.shadowRoot?.querySelector<T>(selector) ?? null
    )
  }

  /** 面板内元素是否持有焦点：原位比组件 shadow 与 document 的 activeElement（shadow 内聚焦时
      document 层 retarget 为宿主链顶层元素，只比 document 层会误判未聚焦而回写覆盖输入中内容）；
      portal 态下钻宿主 shadow 的 activeElement——嵌套其它组件 shadow 内 portalSession 为 null 时
      组件 shadow 判定同样命中（此时 document 层 retarget 到外层宿主，两层都不等于输入框） */
  private hexFocused(el: HTMLElement): boolean {
    if (document.activeElement === el) return true
    if (!this.portalSession) {
      try {
        return this.shadow.activeElement === el
      } catch {
        // 焦点落在其它组件 shadow 树内时的环境实现差异（部分实现越树遍历抛错，
        // 标准行为返回 null）：按未聚焦处理，回写覆盖路径与真实浏览器一致
        return false
      }
    }
    return this.portalSession.host.shadowRoot?.activeElement === el
  }

  /** designer 通道：面板当前所在 shadow 根（原位 = 组件 shadow；portal 态 = portal 宿主 shadow） */
  panelRoot(): ShadowRoot | null {
    const proot = this.portalSession?.host.shadowRoot
    if (proot && this.panel && proot.contains(this.panel)) return proot
    return this.shadow
  }

  /** mode 属性是否请求渐变模式（与 designer 能力是否注入无关） */
  private wantsGradient(): boolean {
    return this.getAttr('mode', 'single') === 'gradient'
  }

  /** 渐变模式是否生效（须已注入 designer 能力）：核心只在此时委托设计器分支 */
  private gradientDesign(): boolean {
    return this.wantsGradient() && this.designerCap != null
  }

  private outputOpts(): { format: 'hex' | 'rgb'; uppercase: boolean; alpha: boolean } {
    return {
      format: this.currentFormat(),
      uppercase: this.hasAttr('uppercase'),
      alpha: this.alphaEnabled(),
    }
  }

  /** 归一 alpha：show-alpha 关闭时强制 1（与一期单色通道一致） */
  private normalizeAlpha(rgba: RGBA): RGBA {
    return this.alphaEnabled() ? rgba : { ...rgba, a: 1 }
  }

  // ---------- 模板（纯函数：SSR 快照与客户端共用，结构严格一致） ----------

  private template(): string {
    return `
      <style>${STYLE}</style>
      <div class="wrapper" part="wrapper">
        <button class="trigger" part="trigger" type="button"
          aria-haspopup="dialog" aria-expanded="false" aria-label="${this.t('colorPicker.label')}">
          <slot name="trigger"><span class="swatch" part="swatch"></span></slot>
          <span class="hex-text" part="hex-text"></span>
        </button>
        <div class="panel" part="panel" role="dialog" aria-label="${this.t('colorPicker.label')}">
          <div class="preset-title">${this.t('colorPicker.preset')}</div>
          <div class="presets" part="presets"></div>
          ${this.designerCap ? this.designerTemplate() : ''}
          <div class="row alpha-row" hidden>
            <label for="cp-alpha">${this.t('colorPicker.alpha')}</label>
            <input id="cp-alpha" class="alpha" type="range" min="0" max="100" step="1" aria-label="${this.t('colorPicker.alpha')}" />
          </div>
          <div class="row">
            <label for="cp-r">${this.t('colorPicker.red')}</label>
            <input id="cp-r" class="r" type="number" min="0" max="255" aria-label="${this.t('colorPicker.red')}" />
          </div>
          <div class="row">
            <label for="cp-g">${this.t('colorPicker.green')}</label>
            <input id="cp-g" class="g" type="number" min="0" max="255" aria-label="${this.t('colorPicker.green')}" />
          </div>
          <div class="row">
            <label for="cp-b">${this.t('colorPicker.blue')}</label>
            <input id="cp-b" class="b" type="number" min="0" max="255" aria-label="${this.t('colorPicker.blue')}" />
          </div>
          <div class="footer">
            <input class="hex-input" part="hex-input" spellcheck="false" autocomplete="off"
              aria-label="${this.t('colorPicker.hexInput')}" />
            <button type="button" class="eyedropper footer-button" part="eyedropper"
              aria-label="${this.t('colorPicker.eyedropper')}">${EYEDROPPER_SVG}</button>
            <button type="button" class="clear footer-button" part="clear"></button>
          </div>
          <div class="recent" part="recent" hidden>
            <div class="recent-title">${this.t('command.recent')}</div>
            <div class="recent-list" part="recent-list"></div>
          </div>
        </div>
      </div>
    `
  }

  /** designer 区域模板：渐变编辑条 + 2D 色域行（仅能力注入后输出，DOM 事件/绘制由 designer controller 负责） */
  private designerTemplate(): string {
    return `
          <div class="grad" hidden>
            <div class="grad-head">
              <div class="grad-tools">
                <button type="button" class="grad-add footer-button" part="grad-add"
                  aria-label="${this.t('dynamicInput.add')}">${PLUS_SVG}</button>
                <button type="button" class="grad-remove footer-button" part="grad-remove"
                  aria-label="${this.t('dynamicInput.remove')}" disabled>${MINUS_SVG}</button>
              </div>
            </div>
            <div class="grad-track" part="grad-track">
              <div class="grad-bg" part="grad-bg"></div>
              <div class="grad-stops"></div>
            </div>
          </div>
          <div class="sv-row">
            <div class="sv2d" part="sv" role="slider" tabindex="0"
              aria-label="${this.t('colorPicker.saturation')} / ${this.t('colorPicker.brightness')}"
              aria-valuemin="0" aria-valuemax="100" aria-valuenow="100" aria-valuetext=""></div>
            <div class="hue" part="hue" role="slider" tabindex="0" aria-orientation="vertical"
              aria-label="${this.t('colorPicker.hue')}"
              aria-valuemin="0" aria-valuemax="360" aria-valuenow="0"></div>
          </div>
`
  }

  /**
   * 连接期全局监听清理注册（外点关闭摘除 + resize/scroll 重定位摘除）。
   *
   * 基类 disconnectedCallback 执行并清空 cleanupFns；重连（onReconnect）必须重新注册，
   * 否则第二次断开时 document 外点与 window resize/scroll 监听永久滞留（闭包强引用组件
   * 泄漏）。bind()（首连一次）与 onReconnect()（重连）同一连接周期只进其一，天然不叠注册。
   */
  private registerLifecycleCleanups(): void {
    this.onCleanup(() => removeOutsideDismiss(this.handleOutsideClick))
    this.onCleanup(() => this.disarmEscapeLayer())
    window.addEventListener('resize', this.repositionOnViewportChange)
    this.onCleanup(() => window.removeEventListener('resize', this.repositionOnViewportChange))
    window.addEventListener('scroll', this.repositionOnViewportChange, true)
    this.onCleanup(() => window.removeEventListener('scroll', this.repositionOnViewportChange, true))
    // visualViewport 双事件：软键盘/捏合缩放推移可视带（offsetTop/height 变）时窗口 scroll/resize 不触发，面板据此重定位
    window.visualViewport?.addEventListener('resize', this.repositionOnViewportChange)
    this.onCleanup(() => window.visualViewport?.removeEventListener('resize', this.repositionOnViewportChange))
    window.visualViewport?.addEventListener('scroll', this.repositionOnViewportChange)
    this.onCleanup(() => window.visualViewport?.removeEventListener('scroll', this.repositionOnViewportChange))
  }

  /** 缓存节点引用 + 绑定事件（render 与水合共用） */
  private bind(): void {
    this.triggerEl = this.shadow.querySelector('[part="trigger"]')
    this.panel = this.shadow.querySelector('[part="panel"]')

    this.triggerEl?.addEventListener('click', () => this.toggleOpen())
    this.triggerEl?.addEventListener('keydown', (e) => {
      const key = (e as KeyboardEvent).key
      if (key === 'Escape' && this.hasAttr('open')) {
        this.closeByKeyboard(e as KeyboardEvent)
        // 真实关闭才消费（preventDefault + stopPropagation：事件不再传给底层 modal/drawer）；
        // IME 组合/locked/inline 时 closeByKeyboard 幂等不动作，不消费（Esc 交还输入法/继续传递）
        if (!this.hasAttr('open')) {
          e.preventDefault()
          e.stopPropagation()
        }
      }
    })

    const num = (sel: string, key: 'r' | 'g' | 'b'): void => {
      this.shadow
        .querySelector<HTMLInputElement>(sel)
        ?.addEventListener('input', (e) => this.fromRgb((e.target as HTMLInputElement).value, key))
    }
    num('.r', 'r')
    num('.g', 'g')
    num('.b', 'b')

    const alpha = this.shadow.querySelector<HTMLInputElement>('.alpha')
    alpha?.addEventListener('input', (e) => this.fromAlpha((e.target as HTMLInputElement).value))

    const hex = this.shadow.querySelector<HTMLInputElement>('[part="hex-input"]')
    hex?.addEventListener('focus', (e) => (e.target as HTMLInputElement).select())
    hex?.addEventListener('input', (e) => this.validateHexInput(e.target as HTMLInputElement))
    hex?.addEventListener('change', (e) => this.commitHexInput(e.target as HTMLInputElement))

    const eye = this.shadow.querySelector<HTMLButtonElement>('[part="eyedropper"]')
    eye?.addEventListener('click', () => this.pickWithEyeDropper())
    this.shadow.querySelector<HTMLButtonElement>('[part="clear"]')?.addEventListener('click', () => this.clearValue())

    // 面板内 Esc 关闭（数字/hex 输入获得焦点后仍可 Esc）；组合态经 closeByKeyboard 入口拦截
    this.panel?.addEventListener('keydown', (e) => {
      if ((e as KeyboardEvent).key === 'Escape' && this.hasAttr('open')) {
        this.closeByKeyboard(e as KeyboardEvent)
        // 与 trigger 通道同口径：真实关闭才消费（不再传给底层 modal/drawer）
        if (!this.hasAttr('open')) {
          e.preventDefault()
          e.stopPropagation()
        }
      }
    })

    this.registerLifecycleCleanups()
  }

  protected override render(): void {
    this.shadow.innerHTML = this.template()
    this.bind()
    this.update()
  }

  /** 真水合：校验 SSR 快照结构（trigger/panel 存在）后接管，跳过 shadow 重建 */
  protected override hydrate(): boolean {
    if (!this.shadow.querySelector('[part="trigger"]')) return false
    if (!this.shadow.querySelector('[part="panel"]')) return false
    this.bind()
    return true
  }

  /**
   * 受控 open 回声抑制：宿主直接写属性吸收状态时不回派 oas-open-change（宿主已知，
   * 避免双向绑定回环）；组件内部交互（点击/键盘/触屏）仍照常派发。
   */
  override attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null): void {
    if (name === 'open' && oldValue !== newValue && this.hasRendered && !this.internalOpenWrite) {
      this.openFromHost = true
    }
    super.attributeChangedCallback(name, oldValue, newValue)
  }

  /** 组件内部写宿主 open 属性：标记内部写入，attributeChangedCallback 不视作宿主写入 */
  private writeOpenAttr(open: boolean): void {
    this.internalOpenWrite = true
    try {
      if (open) this.setAttribute('open', '')
      else this.removeAttribute('open')
    } finally {
      this.internalOpenWrite = false
    }
  }

  protected override update(): void {
    // 消费宿主写入标记（同步复位：属性写入无 open 迁移时也不留脏标志）
    const openFromHost = this.openFromHost
    this.openFromHost = false
    const locked = this.isLocked()
    const inline = this.isInline()
    const open = !locked && this.hasAttr('open')

    // inline：面板常显、无 popup 语义；否则走 open 状态机（首帧不派发事件）
    if (!inline) {
      // 会话同步先行（幂等）：open 变化与 portal/inline 属性开态动态切换都在这里搬移/还原
      this.syncPortalSession(open)
      if (this.openSynced !== open) {
        this.openSynced = open
        this.syncPanelOpen(open)
        // 宿主直接写属性吸收状态时不回派（宿主已知）；内部交互照常派发
        if (this.booted && this.isConnected && !openFromHost) this.emit('open-change', { open })
      } else if (open) {
        // 无迁移但展开：inline 期间宿主写 open 再切回非 inline 等路径不经 syncPanelOpen，
        // 幂等补挂展开态监听（外点关闭 + 共享 Esc 层压栈），防关闭通道整体失效；
        // 显隐（inline 常显残留的 .open 仍有效）与定位由下方既有管线兜住。
        // 断连态（attributeChangedCallback 同步跑 update）不补挂：不再重连则监听与组件
        // 引用永久泄漏；重连由 onReconnect + 紧随的 update 在连接态补挂
        if (this.isConnected) {
          addOutsideDismiss(this.handleOutsideClick)
          this.armEscapeLayer()
        }
      } else {
        // 无迁移且收起：inline 常显切回非 inline 的 .open/aria 残留在此幂等清除
        // （inline 显隐走 :host([inline]) 规则，切回后残留 .open 会让面板卡在展开）；
        // popup→inline→摘 open→切回路径滞留的展开态监听一并摘除，不留全局滞留
        this.panel?.classList.remove('open')
        this.triggerEl?.setAttribute('aria-expanded', 'false')
        removeOutsideDismiss(this.handleOutsideClick)
        this.disarmEscapeLayer()
      }
    } else {
      this.syncPortalSession(false)
      // 状态机镜像 open 属性实际值（readonly/locked 折算与非 inline 同口径）：inline 常驻
      // 显隐不等于「popup 已同步开态」，强置 true 会让切回非 inline 时按错误基线走增量
      // 路径（带 open 漏挂监听、无 open 多派一次幽灵 oas-open-change false）
      this.openSynced = open
      this.panel?.classList.add('open')
      this.triggerEl?.setAttribute('aria-expanded', 'true')
    }

    // 请求渐变模式但未 import designer 能力 → dev 告警（同值去重），并按单色静默处理
    if (this.wantsGradient() && !this.designerCap) warnDesignerNotImported()

    // value → 内部状态（单色 / 渐变委托 designer）
    this.syncValue()
    // trigger（文本/色块/禁用；渐变分支委托 designer）
    this.syncTrigger()
    // 预设网格
    this.renderPresets()
    // 最近使用色条（recent）
    this.ensureRecentLoaded()
    this.renderRecent()
    // 渐变编辑区显隐 + stops 同步（designer）
    this.designerCap?.syncGradientControls()
    // 面板控件状态（RGB/hex/clear/吸管）
    this.syncControls()
    // 2D 色域 + hue 竖条绘制（designer）
    this.designerCap?.paintSvHue()
    // 打开态定位（面板内容尺寸落定后；渐变 stop 拖动会话期间冻结，见 suspendPanelReposition）
    if (!inline && !locked && this.hasAttr('open') && !this.panelRepositionSuspended) this.positionPanel()
    this.booted = true
  }

  // ---------- 值同步 ----------

  /** 当前编辑色：渐变模式取活动 stop（designer），单色模式取整色 */
  private editColor(): RGBA {
    if (this.gradientDesign()) return this.designerCap?.editingColor() ?? this.color
    return this.color
  }

  private syncValue(): void {
    const raw = this.getAttr('value', '')
    this.hasValue = raw.trim() !== ''
    if (this.gradientDesign()) {
      this.designerCap!.syncValue()
      return
    }
    this.syncSingleValue(raw)
  }

  /** 单色（一期契约）：宽容解析 → 内部 RGBA；空值占位（内部色保持）；非法保留旧色 */
  private syncSingleValue(raw: string): void {
    if (!raw.trim()) return
    const parsed = parseColor(raw)
    if (parsed) this.color = this.normalizeAlpha(parsed)
  }

  private displayText(): string {
    if (!this.hasValue) return this.t('colorPicker.empty')
    return formatColor(this.color, this.outputOpts())
  }

  private syncTrigger(): void {
    const triggerEl = this.triggerEl
    if (!triggerEl) return
    triggerEl.disabled = this.injectDisabled()
    triggerEl.setAttribute('aria-label', this.t('colorPicker.label'))

    // 渐变模式：色块/文本由 designer 绘制（依赖 stops，需经其序列化）
    if (this.gradientDesign()) {
      this.designerCap?.paintGradientTrigger()
      return
    }

    const swatch = this.shadow.querySelector<HTMLElement>('.swatch')
    if (swatch) {
      const alphaChecker = this.alphaEnabled() && this.color.a < 1
      swatch.classList.toggle('alpha-checker', alphaChecker)
      swatch.classList.toggle('grad-swatch', false)
      if (this.hasValue) {
        swatch.style.backgroundImage = ''
        swatch.style.backgroundColor = formatSwatch(this.color)
        swatch.removeAttribute('hidden')
      } else {
        swatch.style.backgroundImage = ''
        swatch.style.backgroundColor = ''
        swatch.setAttribute('hidden', '')
      }
    }

    const text = this.shadow.querySelector<HTMLElement>('.hex-text')
    if (text) {
      const showText = this.getAttr('show-text', 'true') !== 'false'
      if (!showText) {
        text.setAttribute('hidden', '')
      } else {
        text.removeAttribute('hidden')
        text.classList.toggle('placeholder', !this.hasValue)
        text.textContent = this.displayText()
      }
    }
  }

  // ---------- 最近使用色（recent / recent-key） ----------

  /** 最近色区是否启用（recent 属性在场） */
  private recentEnabled(): boolean {
    return this.hasAttr('recent')
  }

  /** 持久化键（recent-key 属性；缺省不持久化，仅内存） */
  private recentStorageKey(): string {
    return this.hasAttr('recent') ? this.getAttr('recent-key', '') : ''
  }

  /** 懒载入最近色：recent-key 变化时重新从 localStorage 读取（无 key 则内存空表） */
  private ensureRecentLoaded(): void {
    const key = this.recentStorageKey()
    if (this.recentLoaded && key === this.loadedRecentKey) return
    this.recentLoaded = true
    this.loadedRecentKey = key
    this.recentColors = []
    if (!key) return
    try {
      const raw = localStorage.getItem(key)
      if (!raw) return
      const parsed: unknown = JSON.parse(raw)
      if (!Array.isArray(parsed)) return
      this.recentColors = parsed
        .filter((c): c is string => typeof c === 'string' && parseColor(c) != null)
        .slice(0, RECENT_MAX)
    } catch {
      /* localStorage 不可用/内容损坏：仅内存 */
    }
  }

  /** 入栈：规范化色值去重置顶，超上限淘汰最旧；recent-key 时写回流持久化 */
  private pushRecent(rgba: RGBA): void {
    if (!this.recentEnabled()) return
    const canonical = formatColor(rgba, { format: 'hex', alpha: this.alphaEnabled() })
    this.recentColors = [canonical, ...this.recentColors.filter((c) => c !== canonical)].slice(0, RECENT_MAX)
    const key = this.recentStorageKey()
    if (key) {
      try {
        localStorage.setItem(key, JSON.stringify(this.recentColors))
      } catch {
        /* 写入失败（隐私模式/配额）静默，内存态仍可用 */
      }
    }
    this.renderRecent()
  }

  /** 渲染最近色块：recent 未启用或空列表时整区隐藏；按签名增量重建 */
  private renderRecent(): void {
    const box = this.panelQuery<HTMLElement>('.recent')
    if (!box) return
    if (!this.recentEnabled() || this.recentColors.length === 0) {
      box.hidden = true
      return
    }
    box.hidden = false
    const sig = this.recentColors.join(',')
    const list = box.querySelector<HTMLElement>('.recent-list')
    if (!list) return
    if (sig === this.recentSig && list.childElementCount === this.recentColors.length) return
    this.recentSig = sig
    list.innerHTML = ''
    for (const value of this.recentColors) {
      const parsed = parseColor(value)
      if (!parsed) continue
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'recent-swatch'
      btn.setAttribute('part', 'recent-swatch')
      btn.style.backgroundColor = formatSwatch(parsed)
      if (parsed.a < 1) btn.classList.add('alpha-checker')
      btn.setAttribute('aria-label', value)
      btn.addEventListener('click', () => this.commit(parsed))
      list.appendChild(btn)
    }
  }

  // ---------- 预设 ----------

  private parsePresets(): void {
    const raw = this.getAttr('preset', '')
    if (!raw.trim()) {
      this.presets = DEFAULT_PRESETS
      return
    }
    try {
      const parsed: unknown = JSON.parse(raw)
      if (!Array.isArray(parsed)) {
        this.presets = DEFAULT_PRESETS
        return
      }
      const entries: PresetEntry[] = []
      for (const item of parsed) {
        if (typeof item === 'string') {
          if (parseColor(item)) entries.push(item)
        } else if (item && typeof item === 'object') {
          const o = item as { color?: unknown; label?: unknown }
          if (typeof o.color === 'string' && parseColor(o.color)) {
            entries.push({
              color: o.color,
              label: typeof o.label === 'string' ? o.label : undefined,
            })
          }
        }
      }
      this.presets = entries.length > 0 ? entries : DEFAULT_PRESETS
    } catch {
      this.presets = DEFAULT_PRESETS
    }
  }

  /** 面板可见预设数：列 × 行（preset-rows 缺省不设上限，兼容一期 12 项全显） */
  private presetLimit(): number {
    const cols = this.presetColumnsCount()
    const rows = Number.parseInt(this.getAttr('preset-rows', ''), 10)
    if (!Number.isFinite(rows) || rows <= 0) return Number.POSITIVE_INFINITY
    return cols * rows
  }

  private presetColumnsCount(): number {
    const cols = Number.parseInt(this.getAttr('preset-columns', '8'), 10)
    return Number.isFinite(cols) && cols > 0 ? cols : 8
  }

  /** 预设只在内容签名变化时重建（避免每次 value 同步清空按钮、打断预设区焦点） */
  private renderPresets(): void {
    const sig = `${this.getAttr('preset', '')}|${this.getAttr('preset-columns', '')}|${this.getAttr('preset-rows', '')}`
    const box = this.panelQuery<HTMLElement>('.presets')
    if (!box) return
    if (sig === this.presetsSig && box.childElementCount > 0) return
    this.presetsSig = sig
    this.parsePresets()
    box.style.setProperty('--preset-cols', String(this.presetColumnsCount()))
    box.innerHTML = ''
    const limit = this.presetLimit()
    const max = Number.isFinite(limit) ? Math.min(this.presets.length, limit) : this.presets.length
    for (let i = 0; i < max; i++) {
      const entry = this.presets[i]!
      const item = typeof entry === 'string' ? { color: entry, label: entry } : entry
      const parsed = parseColor(item.color)
      if (!parsed) continue
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'preset'
      btn.setAttribute('part', 'preset')
      btn.style.backgroundColor = formatSwatch(parsed)
      if (parsed.a < 1) btn.classList.add('alpha-checker')
      btn.setAttribute('aria-label', item.label ?? item.color)
      btn.addEventListener('click', () => this.commit(parsed))
      box.appendChild(btn)
    }
  }

  // ---------- 开关 ----------

  private toggleOpen(): void {
    if (this.isLocked() || this.isInline()) return
    this.writeOpenAttr(!this.hasAttr('open'))
  }

  /**
   * 键盘关闭（Esc）。可选事件用于目标通道统一拦截：IME 组合期的 Esc 由输入法消费
   * （取消组词），不收面板——document capture 兜底已自行早退，但组合态 Esc 在 capture
   * 早退后仍会继续传播到 trigger/panel 目标通道，统一在入口拦截 isComposing（对齐
   * combobox「IME 组合期全键交还输入法」口径）；外点关闭等非键盘路径不传事件不受影响。
   */
  private closeByKeyboard(e?: KeyboardEvent): void {
    if (e && isImeKeyEvent(e)) return
    if (this.isLocked() || this.isInline()) return
    this.writeOpenAttr(false)
  }

  private syncPanelOpen(open: boolean): void {
    if (!this.panel || !this.triggerEl) return
    // 时序契约：先搬移（portal 会话）→ 再切显隐 → 开态后定位（display:none 面板测量全 0，
    // 定位必须在显隐之后；定位在搬移之后才能量到面板最终位置）
    this.syncPortalSession(open)
    this.panel.classList.toggle('open', open)
    this.triggerEl.setAttribute('aria-expanded', String(open))
    if (open) {
      this.positionPanel()
      // 断连态（attributeChangedCallback 同步跑 update）不挂全局监听：不再重连则监听
      // 与组件引用永久泄漏；重连由 onReconnect + update 按开态补挂（与 syncPortalSession
      // 的 isConnected 守卫同口径）。收起分支的摘除无需守卫（未挂时摘除为幂等 no-op）
      if (this.isConnected) {
        addOutsideDismiss(this.handleOutsideClick)
        this.armEscapeLayer()
      }
    } else {
      removeOutsideDismiss(this.handleOutsideClick)
      this.disarmEscapeLayer()
    }
  }

  private handleOutsideClick = (e: MouseEvent): void => {
    const path = e.composedPath()
    const portalHost = this.portalSession?.host
    if (
      !path.includes(this) &&
      !path.some((n) => n instanceof Node && this.shadow.contains(n)) &&
      !(portalHost && path.includes(portalHost))
    ) {
      this.closeByKeyboard()
    }
  }

  // ---------- 定位（FD1/FD2/FD3：computePosition 锚定 + 视口夹取/翻转） ----------

  private resolvePlacement(): Placement {
    const raw = this.getAttr('placement', 'bottom')
    if ((VALID_PLACEMENTS as readonly string[]).includes(raw)) return raw as Placement
    if (!this.placementWarned) {
      this.placementWarned = true
      devWarn(
        `[oas-color-picker] 非法 placement "${raw}"，已回落 bottom（支持 12 向：top/bottom/left/right × start/end）`,
      )
    }
    return 'bottom'
  }

  /** 交叉轴对齐自动调整：bottom-start 贴视口右缘右溢出 → 翻转 bottom-end（面板右缘对齐触发器右缘），反向同理；对齐语义随书写方向翻转 */
  private adjustCrossAlignment(
    anchor: DOMRect,
    popup: DOMRect,
    viewport: Viewport,
    placement: Placement,
    direction: 'ltr' | 'rtl',
  ): Placement {
    const main = placement.split('-')[0] as string
    if (main !== 'top' && main !== 'bottom') return placement
    // 可视带水平区间为 [offsetLeft, offsetLeft + width]（offset 缺省 0 即布局视口）
    const offLeft = viewport.offsetLeft ?? 0
    const bandRight = offLeft + viewport.width
    // LTR：start 左缘对齐（右溢出翻 end），end 右缘对齐（左溢出翻 start）；
    // RTL：start 右缘对齐（左溢出翻 end），end 左缘对齐（右溢出翻 start）。
    const rtl = direction === 'rtl'
    if (placement.endsWith('-start')) {
      const overflow = rtl
        ? anchor.right - popup.width < offLeft + VIEWPORT_PADDING
        : anchor.left + popup.width > bandRight - VIEWPORT_PADDING
      if (overflow) return `${main}-end` as Placement
    }
    if (placement.endsWith('-end')) {
      const overflow = rtl
        ? anchor.left + popup.width > bandRight - VIEWPORT_PADDING
        : anchor.right - popup.width < offLeft + VIEWPORT_PADDING
      if (overflow) return `${main}-start` as Placement
    }
    return placement
  }

  private positionPanel(): void {
    if (!this.panel || !this.triggerEl) return
    const anchorRect = this.triggerEl.getBoundingClientRect()
    const popupRect = this.panel.getBoundingClientRect()
    const viewport = getViewportRect()
    const direction = resolveDirection(this)
    const placement = this.adjustCrossAlignment(anchorRect, popupRect, viewport, this.resolvePlacement(), direction)
    const {
      top,
      left,
      placement: actual,
    } = computePosition(anchorRect, popupRect, placement, viewport, PANEL_GAP, true, {
      direction,
      collisionPadding: VIEWPORT_PADDING,
    })
    this.panel.style.top = `${top}px`
    this.panel.style.left = `${left}px`
    this.panel.setAttribute('data-placement', actual)
  }

  // ---------- 面板控件 ----------

  /** 宿主能力面：designer 活动 stop 变化后重绘核心控件（RGB/hex/clear 等） */
  refreshControls(): void {
    this.syncControls()
  }

  // 宿主能力面：渐变 stop 拖动会话冻结/恢复面板自动重定位（拖动中 value 写回文本变宽，
  // center 对齐重定位会让轨道在指针下方平移 → 落点偏差）。恢复时补一次重定位对齐最终
  // 文本宽度；重复挂起幂等，未挂起的恢复为 no-op（避免 sv/hue 拖动收尾多余重定位抖动）。
  // designer↔宿主协调通道，非消费方 API（同 isLocked 不入组件 API 表）
  suspendPanelReposition(suspended: boolean): void {
    if (suspended) {
      this.panelRepositionSuspended = true
      return
    }
    if (!this.panelRepositionSuspended) return
    this.panelRepositionSuspended = false
    if (!this.isInline() && !this.isLocked() && this.hasAttr('open')) this.positionPanel()
  }

  private syncControls(): void {
    const { r, g, b, a } = this.editColor()
    this.panelQuery<HTMLInputElement>('.r')!.value = String(Math.round(r))
    this.panelQuery<HTMLInputElement>('.g')!.value = String(Math.round(g))
    this.panelQuery<HTMLInputElement>('.b')!.value = String(Math.round(b))
    const alphaOn = this.alphaEnabled()
    const alphaRow = this.panelQuery<HTMLElement>('.alpha-row')
    if (alphaRow) alphaRow.toggleAttribute('hidden', !alphaOn)
    const alphaInput = this.panelQuery<HTMLInputElement>('.alpha')
    if (alphaInput) {
      alphaInput.value = String(Math.round(a * 100))
      alphaInput.disabled = alphaOn && this.hasAttr('disabled-alpha')
    }

    // hex 输入条：内容 = 单色格式化文本（渐变模式 = 活动 stop 色）；仅在展开/未聚焦时回写。
    // 聚焦判定含 portal 宿主：portal 态焦点落在宿主 shadow 内的输入框上，document.activeElement
    // retarget 为宿主元素——只比 document 层会误判「未聚焦」而回写，覆盖输入中的内容与非法红框
    const hex = this.panelQuery<HTMLInputElement>('[part="hex-input"]')
    const open = this.isInline() || (this.hasAttr('open') && !this.isLocked())
    if (hex && open && !this.hexFocused(hex)) {
      hex.value = this.hexInputText()
      hex.classList.remove('invalid')
      hex.removeAttribute('aria-invalid')
    }

    // clear 按钮：clearable + 有值 + 展开时可见
    const clear = this.panelQuery<HTMLButtonElement>('[part="clear"]')
    if (clear) {
      const visible = this.hasAttr('clearable') && this.hasValue && open
      clear.toggleAttribute('hidden', !visible)
      clear.textContent = this.t('colorPicker.clear')
    }

    // 吸管：仅浏览器支持 EyeDropper 时可见
    const eye = this.panelQuery<HTMLButtonElement>('[part="eyedropper"]')
    if (eye) eye.toggleAttribute('hidden', !this.eyeDropperSupported())
  }

  /** hex 输入条文本：渐变模式取活动 stop 单色，其余取整体显示文本 */
  private hexInputText(): string {
    if (this.gradientDesign()) {
      return formatColor(this.editColor(), this.outputOpts())
    }
    return this.displayText()
  }

  // ---------- 提交 ----------

  /** 宿主能力面：designer 的 sv/hue/stop 拖拽统一提交入口（单色提交 / 渐变改写活动 stop） */
  commitColor(rgba: RGBA): void {
    this.commit(rgba)
  }

  /** 宿主能力面：记录当前单色编辑色快照（designer 渐变编辑后同步，保持模式切换一致） */
  setColorValue(color: RGBA): void {
    this.color = { ...color }
  }

  /** 宿主能力面：当前单色编辑色（designer 非渐变时 sv/hue 基准） */
  colorValue(): RGBA {
    return { ...this.color }
  }

  /** 宿主能力面：翻译内置文案（就近 config-provider / locale；与 table 能力同构） */
  translateText(key: string, params?: Record<string, string | number>): string {
    return this.t(key, params)
  }

  /** 统一提交入口：渐变模式改写活动 stop 色并委托设计器序列化；单色模式写回 value */
  private commit(rgba: RGBA): void {
    if (this.isLocked()) return
    const color = this.normalizeAlpha(rgba)
    this.color = color
    if (this.designerCap?.applyColor(color)) return
    // 单色提交入栈最近使用色（渐变模式走 designer 分支已 return）
    this.pushRecent(color)
    const out = formatColor(color, this.outputOpts())
    if (this.getAttr('value', '') === out) {
      this.syncTrigger()
      this.syncControls()
      return
    }
    this.setAttribute('value', out)
    this.emit('change', { value: out })
  }

  private fromRgb(value: string, which: 'r' | 'g' | 'b'): void {
    const base = this.editColor()
    const next = { ...base, [which]: Number(value) || 0 }
    this.commit(next)
  }

  private fromAlpha(value: string): void {
    const base = this.editColor()
    const next = { ...base, a: Math.min(1, Math.max(0, (Number(value) || 0) / 100)) }
    this.commit(next)
  }

  // ---------- hex 文本输入 ----------

  /** 输入过程实时校验（合法去红框；不做中途提交，避免打断多字符输入） */
  private validateHexInput(input: HTMLInputElement): void {
    if (input.value.trim() === '' || parseColor(input.value)) {
      input.classList.remove('invalid')
      input.removeAttribute('aria-invalid')
    } else {
      input.classList.add('invalid')
      input.setAttribute('aria-invalid', 'true')
    }
  }

  /** Enter/失焦提交：合法 → commit；非法 → 红框不生效（组件值不变） */
  private commitHexInput(input: HTMLInputElement): void {
    const raw = input.value.trim()
    if (raw === '') return
    const parsed = parseColor(raw)
    if (parsed) {
      this.commit(parsed)
      input.classList.remove('invalid')
      input.removeAttribute('aria-invalid')
    } else {
      input.classList.add('invalid')
      input.setAttribute('aria-invalid', 'true')
    }
  }

  // ---------- 清除 ----------

  private clearValue(): void {
    if (this.isLocked()) return
    const prev = this.getAttr('value', '')
    const fallback = this.getAttr('value-on-clear', '')
    if (fallback) this.setAttribute('value', fallback)
    else this.removeAttribute('value')
    this.emit('clear', { value: prev })
    this.emit('change', { value: fallback })
  }

  // ---------- 吸管 ----------

  private eyeDropperSupported(): boolean {
    const w = window as unknown as { EyeDropper?: unknown }
    return typeof w.EyeDropper === 'function'
  }

  private pickWithEyeDropper(): void {
    const w = window as unknown as { EyeDropper?: EyeDropperCtor }
    if (typeof w.EyeDropper !== 'function') return
    const picker = new w.EyeDropper()
    // 取到的为不透明 sRGBHex；保留现有 alpha（通道开启时），Esc/取消静默忽略
    picker
      .open()
      .then((res) => {
        const parsed = parseColor(res.sRGBHex)
        if (!parsed) return
        this.commit(this.alphaEnabled() ? { ...parsed, a: this.editColor().a } : parsed)
      })
      .catch(() => {
        /* 用户取消（AbortError）——保持现状 */
      })
  }
}
