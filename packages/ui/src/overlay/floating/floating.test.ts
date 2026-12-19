import { describe, it, expect, afterEach } from 'vitest'
import { computePosition, getViewport } from './index.js'
import { getViewportRect } from './floating.js'

const viewport = { width: 800, height: 600 }

function rect(x: number, y: number, w: number, h: number): DOMRect {
  return {
    x,
    y,
    width: w,
    height: h,
    top: y,
    left: x,
    right: x + w,
    bottom: y + h,
    toJSON: () => ({}),
  } as DOMRect
}

describe('computePosition 浮层定位', () => {
  it('top 定位在锚点上方居中', () => {
    const pos = computePosition(rect(100, 100, 200, 40), rect(0, 0, 100, 50), 'top', viewport)
    expect(pos.placement).toBe('top')
    expect(pos.left).toBe(150)
    expect(pos.top).toBe(42)
  })

  it('bottom 定位在锚点下方', () => {
    const pos = computePosition(rect(100, 100, 200, 40), rect(0, 0, 100, 50), 'bottom', viewport)
    expect(pos.placement).toBe('bottom')
    expect(pos.top).toBe(148)
  })

  it('空间不足时翻转 placement', () => {
    const pos = computePosition(rect(100, 550, 200, 40), rect(0, 0, 100, 50), 'bottom', viewport)
    expect(pos.placement).toBe('top')
  })

  it('右侧空间不足时水平翻转', () => {
    const pos = computePosition(rect(750, 100, 40, 40), rect(0, 0, 100, 50), 'right', viewport)
    expect(pos.placement).toBe('left')
  })

  it('超出视口时避让到边缘', () => {
    const pos = computePosition(rect(0, 100, 40, 40), rect(0, 0, 300, 50), 'bottom', viewport)
    expect(pos.left).toBeGreaterThanOrEqual(0)
    expect(pos.left + 300).toBeLessThanOrEqual(800)
  })

  describe('0 尺寸锚点（virtual 坐标点，图表/画布坐标提示）', () => {
    // popover/tooltip 的 virtual-x/virtual-y 模式锚点是 {left:x, top:y, width:0, height:0} 的点位，
    // 锚定语义 = 以该点为「锚点右侧/上方/下方/左侧」放置，垂直/水平居中。
    const point = rect(160, 90, 0, 0)
    const popup = rect(0, 0, 200, 60)

    it('placement=right：面板在点右侧，垂直居中于锚点', () => {
      const pos = computePosition(point, popup, 'right', viewport)
      expect(pos.placement).toBe('right')
      expect(pos.left).toBe(160 + 8)
      expect(pos.top).toBe(90 - 30)
    })

    it('placement=top：面板在点上方，水平居中于锚点', () => {
      const pos = computePosition(point, popup, 'top', viewport)
      expect(pos.placement).toBe('top')
      expect(pos.top).toBe(90 - 60 - 8)
      expect(pos.left).toBe(160 - 100)
    })

    it('placement=bottom：面板在点下方，水平居中于锚点', () => {
      const pos = computePosition(point, popup, 'bottom', viewport)
      expect(pos.placement).toBe('bottom')
      expect(pos.top).toBe(90 + 8)
      expect(pos.left).toBe(160 - 100)
    })

    it('placement=left 但左侧空间不足时翻转到 right（fits 判断不因 0 尺寸锚点失效）', () => {
      const pos = computePosition(point, popup, 'left', viewport)
      expect(pos.placement).toBe('right')
      expect(pos.left).toBe(160 + 8)
    })

    it('点位贴视口顶时 placement=top 自动翻转到 bottom', () => {
      const pos = computePosition(rect(300, 0, 0, 0), popup, 'top', viewport)
      expect(pos.placement).toBe('bottom')
      expect(pos.top).toBe(0 + 8)
    })

    it('点位贴视口右缘时 placement=right 自动翻转到 left 并避让', () => {
      const pos = computePosition(rect(760, 100, 0, 0), popup, 'right', viewport)
      expect(pos.placement).toBe('left')
      expect(pos.left + 200).toBeLessThanOrEqual(viewport.width)
      expect(pos.left).toBeGreaterThanOrEqual(0)
    })
  })

  describe('0 尺寸浮层（popup 尚未布局）', () => {
    // 面板 display:none 或尚未布局时 getBoundingClientRect 返回 0 尺寸；computePosition
    // 必须仍产出不越界的坐标（不得因 popup 尺寸为 0 而把 flip 判断全部判成「放得下」）。
    it('0 尺寸浮层 + placement=top：坐标仍落在视口内', () => {
      const pos = computePosition(rect(400, 300, 0, 0), rect(0, 0, 0, 0), 'top', viewport)
      expect(pos.top).toBeGreaterThanOrEqual(0)
      expect(pos.left).toBeGreaterThanOrEqual(0)
      expect(pos.top).toBeLessThanOrEqual(viewport.height)
      expect(pos.left).toBeLessThanOrEqual(viewport.width)
    })

    it('0 尺寸浮层 + RTL：不翻转——零尺寸无溢出可判，翻转会把 RTL 镜像抵消（sidebar flyout 实抓）', () => {
      // RTL 下 right-start 镜像为 left-end；零尺寸时 fits('left') 恒 false（-gap<0）→ 翻转回 right=镜像被抵消
      const pos = computePosition(rect(0, 0, 0, 0), rect(0, 0, 0, 0), 'right-start', viewport, 4, true, {
        collisionPadding: 8,
        direction: 'rtl',
      })
      expect(pos.placement).toBe('left-end')
    })
  })

  describe('12 向 placement（start/end 对齐）', () => {
    const a = rect(200, 200, 120, 40) // 锚点 200-320 x 200-240
    const p = rect(0, 0, 80, 30)

    it('top-start：面板左缘对齐锚点左缘，上方', () => {
      const pos = computePosition(a, p, 'top-start', viewport)
      expect(pos.placement).toBe('top-start')
      expect(pos.left).toBe(200)
      expect(pos.top).toBe(200 - 30 - 8)
    })

    it('top-end：面板右缘对齐锚点右缘，上方', () => {
      const pos = computePosition(a, p, 'top-end', viewport)
      expect(pos.placement).toBe('top-end')
      expect(pos.left).toBe(320 - 80)
      expect(pos.top).toBe(200 - 30 - 8)
    })

    it('bottom-start：面板左缘对齐锚点左缘，下方', () => {
      const pos = computePosition(a, p, 'bottom-start', viewport)
      expect(pos.placement).toBe('bottom-start')
      expect(pos.left).toBe(200)
      expect(pos.top).toBe(240 + 8)
    })

    it('bottom-end：面板右缘对齐锚点右缘，下方', () => {
      const pos = computePosition(a, p, 'bottom-end', viewport)
      expect(pos.placement).toBe('bottom-end')
      expect(pos.left).toBe(320 - 80)
      expect(pos.top).toBe(240 + 8)
    })

    it('left-start：面板顶缘对齐锚点顶缘，左侧', () => {
      const pos = computePosition(a, p, 'left-start', viewport)
      expect(pos.placement).toBe('left-start')
      expect(pos.left).toBe(200 - 80 - 8)
      expect(pos.top).toBe(200)
    })

    it('left-end：面板底缘对齐锚点底缘，左侧', () => {
      const pos = computePosition(a, p, 'left-end', viewport)
      expect(pos.placement).toBe('left-end')
      expect(pos.left).toBe(200 - 80 - 8)
      expect(pos.top).toBe(240 - 30)
    })

    it('right-start：面板顶缘对齐锚点顶缘，右侧', () => {
      const pos = computePosition(a, p, 'right-start', viewport)
      expect(pos.placement).toBe('right-start')
      expect(pos.left).toBe(320 + 8)
      expect(pos.top).toBe(200)
    })

    it('right-end：面板底缘对齐锚点底缘，右侧', () => {
      const pos = computePosition(a, p, 'right-end', viewport)
      expect(pos.placement).toBe('right-end')
      expect(pos.left).toBe(320 + 8)
      expect(pos.top).toBe(240 - 30)
    })

    it('空间不足翻转时保留 start/end 对齐：top-start → bottom-start', () => {
      const nearTop = rect(200, 0, 120, 40)
      const pos = computePosition(nearTop, p, 'top-start', viewport)
      expect(pos.placement).toBe('bottom-start')
      expect(pos.left).toBe(200)
    })

    it('空间不足翻转时保留 start/end 对齐：right-end → left-end', () => {
      const nearRight = rect(750, 200, 40, 40)
      const pos = computePosition(nearRight, p, 'right-end', viewport)
      expect(pos.placement).toBe('left-end')
    })
  })

  describe('skidding（交叉轴偏移）', () => {
    it('top 系列：skidding 正值沿交叉轴正方向偏移（向右）', () => {
      const pos = computePosition(rect(200, 200, 120, 40), rect(0, 0, 80, 30), 'top', viewport, 8, true, {
        skidding: 10,
      })
      expect(pos.left).toBe(230) // 居中 220（260 - 40）+ 10
    })

    it('top-start + skidding：start 对齐基础上再偏移', () => {
      const pos = computePosition(rect(200, 200, 120, 40), rect(0, 0, 80, 30), 'top-start', viewport, 8, true, {
        skidding: -5,
      })
      expect(pos.left).toBe(200 - 5)
    })

    it('left 系列：skidding 正值沿纵向正方向偏移（向下）', () => {
      const pos = computePosition(rect(200, 200, 120, 40), rect(0, 0, 80, 30), 'left', viewport, 8, true, {
        skidding: 6,
      })
      expect(pos.top).toBe(211) // 居中 205（220 - 15）+ 6
    })
  })

  describe('collisionPadding（视口边缘边距）', () => {
    it('collisionPadding=16：避让后距视口边缘 16px（默认 4）', () => {
      const pos = computePosition(rect(0, 100, 40, 40), rect(0, 0, 300, 50), 'bottom', viewport, 8, true, {
        collisionPadding: 16,
      })
      expect(pos.left).toBe(16) // 默认 4 → 现在 16
    })

    it('collisionPadding 不影响有空间时的位置', () => {
      const pos = computePosition(rect(300, 200, 100, 40), rect(0, 0, 100, 50), 'bottom', viewport, 8, true, {
        collisionPadding: 20,
      })
      expect(pos.left).toBe(300) // 350 - 50
    })
  })

  describe('auto-adjust-overflow=false（关闭视口自动调整）', () => {
    // `autoAdjustOverflow: false`：flip 与视口避让都关闭，
    // 保持声明 placement（可能溢出视口）。
    it('空间不足不翻转：保持声明 placement', () => {
      const pos = computePosition(rect(100, 550, 200, 40), rect(0, 0, 100, 50), 'bottom', viewport, 8, false)
      expect(pos.placement).toBe('bottom')
      expect(pos.top).toBe(598) // 550+40+8，无翻转
    })

    it('不避让视口边缘：left 可为负（溢出）', () => {
      const pos = computePosition(rect(0, 100, 40, 40), rect(0, 0, 300, 50), 'bottom', viewport, 8, false)
      expect(pos.placement).toBe('bottom')
      expect(pos.left).toBe(-130) // 20 - 150，无 clamp
      expect(pos.top).toBe(148)
    })

    it('第 6 参缺省 = true：仍翻转与避让（向后兼容）', () => {
      const pos = computePosition(rect(100, 550, 200, 40), rect(0, 0, 100, 50), 'bottom', viewport)
      expect(pos.placement).toBe('top')
    })
  })
})

/** visualViewport 桩：getViewport/getViewportRect 两组测试共用（窗口自有属性遮蔽原型 getter） */
const savedVv = Object.getOwnPropertyDescriptor(window, 'visualViewport')
const savedW = window.innerWidth
const savedH = window.innerHeight

function stubVisualViewport(vv: VisualViewport | undefined): void {
  Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true, writable: true })
}

function restoreVisualViewport(): void {
  if (savedVv) Object.defineProperty(window, 'visualViewport', savedVv)
  else delete (window as { visualViewport?: VisualViewport }).visualViewport
  window.innerWidth = savedW
  window.innerHeight = savedH
}

// 兜底还原：任一用例中途断言失败也不把 visualViewport 桩泄漏给后续用例
afterEach(() => {
  restoreVisualViewport()
})

describe('getViewport 碰撞边界视口', () => {
  it('visualViewport 存在且 width/height > 0：返回其值（含浮点原值，不取整）', () => {
    stubVisualViewport({ width: 375.5, height: 553.25 } as VisualViewport)
    const vp = getViewport()
    expect(vp).toEqual({ width: 375.5, height: 553.25 })
    restoreVisualViewport()
  })

  it('visualViewport 缺失：回退 innerWidth/innerHeight', () => {
    stubVisualViewport(undefined)
    window.innerWidth = 1024
    window.innerHeight = 768
    expect(getViewport()).toEqual({ width: 1024, height: 768 })
    restoreVisualViewport()
  })

  it('visualViewport 尺寸为 0：回退 innerWidth/innerHeight', () => {
    stubVisualViewport({ width: 0, height: 0 } as VisualViewport)
    window.innerWidth = 800
    window.innerHeight = 600
    expect(getViewport()).toEqual({ width: 800, height: 600 })
    restoreVisualViewport()
  })

  it('缺省参数使用全局 window', () => {
    stubVisualViewport(undefined)
    window.innerWidth = 1280
    window.innerHeight = 720
    expect(getViewport()).toEqual({ width: 1280, height: 720 })
    restoreVisualViewport()
  })
})

describe('getViewportRect 可视视口矩形（携带 offsetLeft/offsetTop）', () => {
  it('visualViewport 有效：返回尺寸 + 偏移原值', () => {
    stubVisualViewport({ width: 390, height: 380, offsetLeft: 0, offsetTop: 120 } as VisualViewport)
    expect(getViewportRect()).toEqual({ width: 390, height: 380, offsetLeft: 0, offsetTop: 120 })
    restoreVisualViewport()
  })

  it('offsetLeft/offsetTop 读数缺失（undefined）按 0 兜底', () => {
    // 老引擎的 vv 可能不带 offset 字段：不兜底会把 NaN 传进定位边界
    stubVisualViewport({ width: 390, height: 380 } as unknown as VisualViewport)
    expect(getViewportRect()).toEqual({ width: 390, height: 380, offsetLeft: 0, offsetTop: 0 })
    restoreVisualViewport()
  })

  it('visualViewport 无效：回退 innerWidth/innerHeight，偏移归 0（布局视口无偏移语义）', () => {
    stubVisualViewport(undefined)
    window.innerWidth = 800
    window.innerHeight = 600
    expect(getViewportRect()).toEqual({ width: 800, height: 600, offsetLeft: 0, offsetTop: 0 })
    restoreVisualViewport()
  })

  it('getViewport 既有契约保留：只含 width/height，不携带 offset', () => {
    stubVisualViewport({ width: 390, height: 380, offsetLeft: 40, offsetTop: 120 } as VisualViewport)
    expect(getViewport()).toEqual({ width: 390, height: 380 })
    restoreVisualViewport()
  })
})

describe('computePosition 可视视口偏移（捏合缩放/软键盘推移可视区）', () => {
  // 布局视口 800×700；可视带被推移到 [120, 520] × [40, 350]（如 iOS 键盘顶起 + 捏合缩放）
  const bandVp = { width: 310, height: 400, offsetLeft: 40, offsetTop: 120 }

  it('offset = 0 与无 offset 字段的视口结果逐像素一致（常规桌面零变化）', () => {
    const plain = { width: 800, height: 600 }
    const zero = { width: 800, height: 600, offsetLeft: 0, offsetTop: 0 }
    const anchor = rect(100, 550, 200, 40)
    const popup = rect(0, 0, 100, 50)
    for (const placement of ['bottom', 'top', 'left-start', 'right-end'] as const) {
      expect(computePosition(anchor, popup, placement, zero)).toEqual(computePosition(anchor, popup, placement, plain))
    }
  })

  it('offsetTop=120、可视高 400（布局高 700）：底部空间不足上翻，夹取不越出 [120, 520]', () => {
    // 锚点贴布局视口底（bottom=690）：声明 bottom 放不下 → 翻转 top；
    // top 初值 542 越出可视带顶，夹取到带内（offsetTop+height-padding = 516-100 = 416）
    const pos = computePosition(rect(300, 650, 200, 40), rect(0, 0, 100, 100), 'bottom', {
      width: 800,
      height: 400,
      offsetTop: 120,
    })
    expect(pos.placement).toBe('top')
    expect(pos.top).toBe(416)
    expect(pos.top, '不越出可视带顶').toBeGreaterThanOrEqual(120)
    expect(pos.top + 100, '不越出可视带底').toBeLessThanOrEqual(520)
  })

  it('锚点贴布局顶 + bottom 放置：面板夹进可视带（旧实现按 [0, height] 夹会停在带外）', () => {
    const pos = computePosition(rect(300, 0, 200, 40), rect(0, 0, 100, 100), 'bottom', {
      width: 800,
      height: 400,
      offsetTop: 120,
    })
    expect(pos.placement).toBe('bottom')
    expect(pos.top).toBe(124) // 可视带顶 120 + collisionPadding 4
    expect(pos.top + 100).toBeLessThanOrEqual(520)
  })

  it('offsetLeft=40：水平夹取下界从可视带左缘起算', () => {
    // 宽面板贴带左缘：初值 left=28 < 带左缘 40 → 夹到 44（带左缘 + padding）
    const pos = computePosition(rect(0, 100, 20, 40), rect(0, 0, 300, 50), 'right', bandVp)
    expect(pos.placement).toBe('right')
    expect(pos.left).toBe(44)
    expect(pos.left + 300, '不越出可视带右缘 350').toBeLessThanOrEqual(350)
  })

  it('fits 判定按可视带：带底外无空间时 bottom 判放不下触发翻转', () => {
    // 锚点 bottom=690 越出可视带底 520：fits('bottom') 应判 false → 翻转 top（旧实现按 height=400 判同样翻，
    // 但锚点在带内时旧口径会误判——以带顶锚点 top 放置反向验证 fits('top') 的下界语义）
    const pos = computePosition(rect(300, 10, 100, 40), rect(0, 0, 200, 60), 'top', {
      width: 800,
      height: 400,
      offsetTop: 120,
    })
    // 带顶上方无可视空间（10-60-8 < 120）→ 翻转 bottom，夹到带顶 + padding
    expect(pos.placement).toBe('bottom')
    expect(pos.top).toBe(124)
  })

  it('捏合放大 scale=2：可视带双轴推移时，带外锚点的浮层翻转并夹回可视矩形（不重复缩放 offset）', () => {
    // 布局视口 800×700，scale=2 → 可视 CSS 尺寸 400×350，推移到 [120, 520] × [80, 430]
    stubVisualViewport({
      width: 400,
      height: 350,
      offsetLeft: 120,
      offsetTop: 80,
      scale: 2,
    } as VisualViewport)
    const vp = getViewportRect()
    expect(vp).toEqual({ width: 400, height: 350, offsetLeft: 120, offsetTop: 80 })
    // 真实 scale=1 对照：同可视矩形、同偏移、仅 scale 不同——computePosition 只看可视矩形，
    // 不读 scale、不重复乘除缩放比，二者定位结果必须逐像素一致
    stubVisualViewport({
      width: 400,
      height: 350,
      offsetLeft: 120,
      offsetTop: 80,
      scale: 1,
    } as VisualViewport)
    const unzoomedVp = getViewportRect()
    expect(unzoomedVp).toEqual(vp)
    const popup = rect(0, 0, 200, 120)
    for (const anchor of [rect(500, 450, 100, 40), rect(20, 10, 100, 40)]) {
      const pos = computePosition(anchor, popup, 'bottom-start', vp, 8, true)
      const baseline = computePosition(anchor, popup, 'bottom-start', unzoomedVp, 8, true)
      expect(pos).toEqual(baseline)
      expect(pos.left, '左缘不越出可视带左缘 120').toBeGreaterThanOrEqual(120)
      expect(pos.left + popup.width, '右缘不越出可视带右缘 520').toBeLessThanOrEqual(520)
      expect(pos.top, '顶缘不越出可视带顶缘 80').toBeGreaterThanOrEqual(80)
      expect(pos.top + popup.height, '底缘不越出可视带底缘 430').toBeLessThanOrEqual(430)
    }
    // 带右下外锚点（500, 450）：bottom 放不下上翻 top，双轴夹回带内（右缘 516、底缘 426）
    expect(computePosition(rect(500, 450, 100, 40), popup, 'bottom-start', vp, 8, true)).toEqual({
      top: 306,
      left: 316,
      placement: 'top-start',
    })
    // 带左上外锚点（20, 10）：保持 bottom，夹到带顶 + 4 = 84、带左 + 4 = 124
    expect(computePosition(rect(20, 10, 100, 40), popup, 'bottom-start', vp, 8, true)).toEqual({
      top: 84,
      left: 124,
      placement: 'bottom-start',
    })
  })
})

describe('computePosition RTL 镜像', () => {
  // 锚点 left=100 width=200 → right=300；面板宽 120
  const anchor = rect(100, 100, 200, 40)
  const popup = rect(0, 0, 120, 50)
  const rtl = { direction: 'rtl' as const }

  it('ltr：bottom-start 面板左缘对齐锚点左缘', () => {
    expect(computePosition(anchor, popup, 'bottom-start', viewport).left).toBe(100)
  })

  it('rtl：bottom-start 镜像为右缘对齐（start 语义翻到书写起点一侧）', () => {
    const pos = computePosition(anchor, popup, 'bottom-start', viewport, 8, true, rtl)
    expect(pos.left).toBe(300 - 120)
    expect(pos.placement).toBe('bottom-end')
  })

  it('rtl：bottom-end 镜像为左缘对齐', () => {
    expect(computePosition(anchor, popup, 'bottom-end', viewport, 8, true, rtl).left).toBe(100)
  })

  it('rtl：center 对齐不镜像', () => {
    const ltr = computePosition(anchor, popup, 'bottom', viewport)
    const mirrored = computePosition(anchor, popup, 'bottom', viewport, 8, true, rtl)
    expect(mirrored.left).toBe(ltr.left)
  })

  it('rtl：主轴 left/right 镜像（right-start → 面板落在锚点左侧）', () => {
    const anchor2 = rect(400, 100, 200, 40)
    const pos = computePosition(anchor2, popup, 'right-start', viewport, 8, true, rtl)
    expect(pos.left).toBe(400 - 120 - 8)
    expect(pos.placement).toBe('left-end')
  })
})
