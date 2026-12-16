export type Placement =
  | 'top'
  | 'top-start'
  | 'top-end'
  | 'bottom'
  | 'bottom-start'
  | 'bottom-end'
  | 'left'
  | 'left-start'
  | 'left-end'
  | 'right'
  | 'right-start'
  | 'right-end'

export interface PositionResult {
  top: number
  left: number
  placement: Placement
}

export interface Viewport {
  width: number
  height: number
  /**
   * 可视视口在布局视口内的水平偏移（px，可选，缺失按 0）：捏合缩放把可视区横向推移时 > 0。
   * 布局视口坐标系下可视区为 [offsetLeft, offsetLeft + width]，翻转与夹取据此界定。
   */
  offsetLeft?: number
  /** 可视视口在布局视口内的垂直偏移（px，可选，缺失按 0）：软键盘 / 捏合缩放把可视区上推时 > 0 */
  offsetTop?: number
}

/** 可视视口矩形：尺寸 + 偏移齐备的完整读数（offset 恒有值，读数缺失兜底 0） */
export interface ViewportRect {
  width: number
  height: number
  offsetLeft: number
  offsetTop: number
}

/**
 * 浮层碰撞边界视口矩形：优先 visualViewport（软键盘/浏览器工具栏/捏合缩放时用户
 * 真正能看到的区域，会小于布局视口且可能被推移），回退 innerWidth/innerHeight（SSR/老浏览器/测试，
 * 布局视口无偏移语义，offset 恒 0）。
 *
 * 为什么需要 offset：`getBoundingClientRect` 与 `computePosition` 的坐标都以**布局视口**左上角
 * 为原点，而捏合缩放 / iOS 软键盘会把可视视口在布局视口内推移（`offsetTop` / `offsetLeft` > 0）——
 * 只按 `[0, width] × [0, height]` 翻转与夹取会把浮层定位进可视区外的遮挡区。
 */
export function getViewportRect(win: Window = window): ViewportRect {
  const vv = win.visualViewport
  if (vv && vv.width > 0 && vv.height > 0) {
    return { width: vv.width, height: vv.height, offsetLeft: vv.offsetLeft || 0, offsetTop: vv.offsetTop || 0 }
  }
  return { width: win.innerWidth, height: win.innerHeight, offsetLeft: 0, offsetTop: 0 }
}

/**
 * 浮层碰撞边界视口尺寸（既有契约，保留 `{ width, height }` 形态）：内部委托 `getViewportRect`。
 * 需要 offset 参与定位边界的消费方直接用 `getViewportRect`。
 */
export function getViewport(win: Window = window): Viewport {
  const rect = getViewportRect(win)
  return { width: rect.width, height: rect.height }
}

/** 浮层定位选项：skidding 交叉轴偏移（px，正方向：top/bottom 向右、left/right 向下）；collisionPadding 视口避让边距；direction 书写方向（rtl 时镜像 start/end 与 left/right） */
export interface PositionOptions {
  skidding?: number
  collisionPadding?: number
  direction?: 'ltr' | 'rtl'
}

const GAP = 8
const DEFAULT_PADDING = 4

/** placement 拆分为主方向 + 对齐方式：top-start → { main: 'top', align: 'start' } */
function splitPlacement(placement: Placement): {
  main: 'top' | 'bottom' | 'left' | 'right'
  align: 'start' | 'end' | 'center'
} {
  const [main, align] = placement.split('-') as [Placement, string | undefined]
  return {
    main: (['top', 'bottom', 'left', 'right'].includes(main) ? main : 'top') as 'top' | 'bottom' | 'left' | 'right',
    align: align === 'start' || align === 'end' ? align : 'center',
  }
}

function joinPlacement(main: 'top' | 'bottom' | 'left' | 'right', align: 'start' | 'end' | 'center'): Placement {
  return align === 'center' ? main : `${main}-${align}`
}

/**
 * 计算浮层位置：锚点锚定 + 边距 + 空间不足时沿主轴翻转 + 视口避让。
 *
 * 支持 12 向 placement：主方向（top/bottom/left/right）× 对齐（start/end/center）。
 * start 对齐 = 面板边缘对齐锚点对应边缘（top-start：面板左缘对齐锚点左缘）；
 * end 对齐 = 面板另一侧边缘对齐锚点对应边缘；center（省略 -start/-end）= 居中。
 * 翻转（主轴空间不足）保留对齐方式：top-start → bottom-start。
 *
 * @param adjustOverflow 视口自动调整（默认 true）：true 时空间不足沿主轴翻转、
 *   并夹取到视口边缘 collisionPadding（默认 4px）内；false 时保持声明 placement 不做翻转、不避让
 *   （浮层可能溢出视口）。翻转/夹取边界按可视视口矩形 [offsetLeft, offsetLeft+width] ×
 *   [offsetTop, offsetTop+height] 界定（offset 缺省 0，即布局视口）——捏合缩放 / iOS 软键盘
 *   把可视区在布局视口内推移时，浮层仍贴合用户真正可见的区域。
 * @param options.skidding 交叉轴偏移（px）：top/bottom 系列沿水平轴（正右负左），
 *   left/right 系列沿垂直轴（正下负上）。不随翻转反向（对齐语义固定）。
 * @param options.collisionPadding 视口避让边距（px），默认 4
 * @param options.direction 书写方向（默认 ltr）；rtl 时镜像对齐与主轴，start 变为右缘对齐
 */
export function computePosition(
  anchor: DOMRect,
  popup: DOMRect,
  placement: Placement,
  viewport: Viewport,
  gap = GAP,
  adjustOverflow = true,
  options: PositionOptions = {},
): PositionResult {
  const { main, align } = splitPlacement(placement)
  const skidding = options.skidding ?? 0
  const padding = options.collisionPadding ?? DEFAULT_PADDING
  let actualMain: 'top' | 'bottom' | 'left' | 'right' = main
  let actualAlign: 'start' | 'end' | 'center' = align

  // RTL：书写起点在右，镜像对齐（start↔end）与主轴（left↔right），使「start 对齐」= 面板右缘贴锚点右缘
  if (options.direction === 'rtl') {
    if (actualMain === 'left') actualMain = 'right'
    else if (actualMain === 'right') actualMain = 'left'
    if (actualAlign === 'start') actualAlign = 'end'
    else if (actualAlign === 'end') actualAlign = 'start'
  }

  const anchorCenterX = anchor.left + anchor.width / 2
  const anchorCenterY = anchor.top + anchor.height / 2

  // 可视视口在布局视口内的偏移（可选字段缺失按 0）：可视区为
  // [offLeft, offLeft + width] × [offTop, offTop + height]，翻转与夹取均以此为界
  const offLeft = viewport.offsetLeft ?? 0
  const offTop = viewport.offsetTop ?? 0

  if (adjustOverflow) {
    // 零尺寸浮层（display:none/尚未布局时 getBoundingClientRect 返回 0）不做翻转：
    // 零尺寸无溢出可判，fits('left'/'right') 因 gap 恒 false，翻转会把 RTL 镜像抵消
    // （sidebar 折叠态 flyout 实抓：RTL 下 right-start 镜像为 left-end，零尺寸翻转又翻回 right-end）
    const zeroSize = popup.width === 0 && popup.height === 0
    const fits = (m: 'top' | 'bottom' | 'left' | 'right'): boolean => {
      switch (m) {
        case 'top':
          return anchor.top - popup.height - gap >= offTop
        case 'bottom':
          return anchor.bottom + popup.height + gap <= offTop + viewport.height
        case 'left':
          return anchor.left - popup.width - gap >= offLeft
        case 'right':
          return anchor.right + popup.width + gap <= offLeft + viewport.width
      }
    }

    if (!zeroSize && !fits(actualMain)) {
      const flipped: Record<'top' | 'bottom' | 'left' | 'right', 'top' | 'bottom' | 'left' | 'right'> = {
        top: 'bottom',
        bottom: 'top',
        left: 'right',
        right: 'left',
      }
      const flippedMain = flipped[actualMain]
      if (fits(flippedMain)) actualMain = flippedMain
    }
  }

  // 主轴坐标：top/bottom 用 top，left/right 用 left
  let top = 0
  let left = 0

  if (actualMain === 'top' || actualMain === 'bottom') {
    // 交叉轴 = 水平：start → 面板左缘对齐锚点左缘；end → 面板右缘对齐锚点右缘；center → 居中
    let x = 0
    switch (actualAlign) {
      case 'start':
        x = anchor.left
        break
      case 'end':
        x = anchor.right - popup.width
        break
      default:
        x = anchorCenterX - popup.width / 2
    }
    x += skidding
    left = x
    top = actualMain === 'top' ? anchor.top - popup.height - gap : anchor.bottom + gap
  } else {
    // 交叉轴 = 垂直：start → 面板顶缘对齐锚点顶缘；end → 面板底缘对齐锚点底缘；center → 居中
    let y = 0
    switch (actualAlign) {
      case 'start':
        y = anchor.top
        break
      case 'end':
        y = anchor.bottom - popup.height
        break
      default:
        y = anchorCenterY - popup.height / 2
    }
    y += skidding
    top = y
    left = actualMain === 'left' ? anchor.left - popup.width - gap : anchor.right + gap
  }

  if (adjustOverflow) {
    left = Math.max(offLeft + padding, Math.min(left, offLeft + viewport.width - popup.width - padding))
    top = Math.max(offTop + padding, Math.min(top, offTop + viewport.height - popup.height - padding))
  }
  return { top, left, placement: joinPlacement(actualMain, actualAlign) }
}
