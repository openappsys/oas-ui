import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { setLocale } from '@oas-ui/i18n'
import '@oas-ui/i18n'
import { OASTable } from '../index.js'
import type { TableAutoHeightCapability } from '../oas-table.js'
// 本文件独立模块注册表（vitest 按文件隔离）：import 即注册真实 auto-height 能力
import './index.js'

/**
 * row-auto-height 重渲染鲁棒性单测（RED→GREEN）：
 * 连续属性变更触发重渲染时，实测高不被误清、测量循环持续收敛。
 *
 * happy-dom 无 ResizeObserver / 无布局：本文件装 RO stub（捕获回调手动驱动）+
 * 布局模拟器（tr rect = max(内联高, 自然真高)——忠实模拟 table 布局的 min 语义），
 * 逐帧驱动「RO 回调 → rAF flush → measure → sync 重渲染」闭环。
 */

/** RO stub：捕获实例与回调，测试手动投递 entries（真实浏览器由渲染帧触发） */
class ROStub {
  static instances: ROStub[] = []
  callback: ResizeObserverCallback
  private targets = new Set<Element>()
  constructor(cb: ResizeObserverCallback) {
    this.callback = cb
    ROStub.instances.push(this)
  }
  observe(t: Element): void {
    this.targets.add(t)
  }
  disconnect(): void {
    this.targets.clear()
  }
  unobserve(t: Element): void {
    this.targets.delete(t)
  }
  /** 当前观测目标数（首帧观测断言用） */
  get observedCount(): number {
    return this.targets.size
  }
}

/** 布局模拟器：数据行自然真高（displayIdx → px）。行 2 长文本撑高，其余短行收缩档 */
const NATURAL = (idx: number): number => (idx === 2 ? 110 : 22)
const ESTIMATED = 40

function naturalHeightOf(tr: HTMLElement): number {
  const idx = Number(tr.dataset.oasDisplayIdx)
  return Number.isInteger(idx) ? NATURAL(idx) : ESTIMATED
}

/** 布局模拟：tr rect = max(内联高, 自然真高)（table 布局 min 语义：内联高是下限，
    内容更高时撑破；探针放行 style.height='' 时自由表达自然真高） */
function stubLayout(rows: HTMLElement[]): void {
  for (const tr of rows) {
    const inline = parseFloat(tr.style.height)
    const h = Number.isFinite(inline) && inline > 0 ? Math.max(inline, naturalHeightOf(tr)) : naturalHeightOf(tr)
    ;(tr as unknown as { getBoundingClientRect: () => { height: number } }).getBoundingClientRect = () => ({
      height: h,
    })
  }
}

/** 手动投递一帧 RO 回调（真实浏览器：帧布局后的 render 步骤触发） */
function dispatchResize(observer: ROStub, rows: HTMLElement[]): void {
  stubLayout(rows)
  observer.callback(
    rows.map((target) => ({ target })) as unknown as ResizeObserverEntry[],
    observer as unknown as ResizeObserver,
  )
}

const flushRaf = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => resolve()))

function mountVirtual(attrs: Record<string, string>): { el: OASTable; wrap: HTMLElement } {
  const el = new OASTable()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  document.body.appendChild(el)
  const wrap = el.shadowRoot!.querySelector('.table-scroll') as HTMLElement
  return { el, wrap }
}

function stampedRows(el: OASTable): HTMLElement[] {
  return [...el.shadowRoot!.querySelectorAll<HTMLElement>('tbody tr[data-oas-display-idx]')]
}

function cap(el: OASTable): TableAutoHeightCapability {
  return (el as unknown as { autoHeightCap: TableAutoHeightCapability }).autoHeightCap
}

/** 渲染打点行的 displayIdx 集合（当前窗口） */
function windowIdx(el: OASTable): number[] {
  return stampedRows(el).map((tr) => Number(tr.dataset.oasDisplayIdx))
}

describe('row-auto-height 重渲染鲁棒性（测量循环收敛）', () => {
  let observer: ROStub

  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
    ROStub.instances = []
    vi.stubGlobal('ResizeObserver', ROStub)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  const mount = (): { el: OASTable; wrap: HTMLElement } =>
    mountVirtual({
      height: '240',
      'row-height': String(ESTIMATED),
      'row-auto-height': '',
      columns: JSON.stringify([
        { key: 'name', title: '名称', width: '100px' },
        { key: 'note', title: '备注', width: '280px', wrap: true },
      ]),
      data: JSON.stringify(Array.from({ length: 60 }, (_, i) => ({ name: `行${i}`, note: `短${i}` }))),
    })

  it('RED-1：首渲染后渲染行已被 RO 观测（afterRender 先于 hostConnected 不得丢观测）', () => {
    const { el } = mount()
    observer = ROStub.instances.at(-1)!
    // 精确值 2：表格核心 bind() 建列窗口 colResizeObs（RO #1），auto-height 的 hostConnected
    // 建行实测 RO（RO #2，.at(-1) 即它）——单次挂载各建一个，多建/漏建都是回归
    expect(ROStub.instances.length, 'hostConnected 建 RO').toBe(2)
    expect(observer.observedCount, '首帧行必须已观测（否则静置表格永不测量）').toBe(stampedRows(el).length)
  })

  it('RED-2：连续非结构属性写入下，已实测高不被误清、探针持续推进直至窗口全收敛', async () => {
    const { el } = mount()
    observer = ROStub.instances.at(-1)!
    const c = cap(el)
    // 阶段 1：无属性写入，逐帧驱动测量（每帧双 flushRaf：一拍测量 flush、一拍探针轮询链）
    for (let i = 0; i < 8; i++) {
      dispatchResize(observer, stampedRows(el))
      await flushRaf()
      await flushRaf()
    }
    const measured = windowIdx(el).filter((i) => c.heightAt(i) === NATURAL(i))
    // 精确契约：首渲染放行的行 0 在首帧 dispatch + flush 后必收敛真高（历史病灶：静置测量
    // 冻结在 0 行永不推进）；缓冲区扩窗后窗口末行仍在探针逐帧放行中，8 帧的实测行数是
    // 调度节奏（内部常数）而非契约——故行数断「非零推进」下界 1，行 0 断精确真高
    expect(c.heightAt(0), '静置测量首帧放行行收敛真高').toBe(NATURAL(0))
    expect(measured.length, '静置测量窗口已有行收敛真高（非零推进）').toBeGreaterThanOrEqual(1)
    const totalAfterIdle = c.total()
    // 阶段 2：连续非结构属性写入（每帧一次，触发同步重渲染）
    for (let i = 0; i < 6; i++) {
      el.setAttribute('selected', `r${i}`)
      dispatchResize(observer, stampedRows(el))
      await flushRaf()
      await flushRaf()
    }
    expect(
      windowIdx(el).every((i) => c.heightAt(i) === NATURAL(i) || c.heightAt(i) === ESTIMATED),
      'heightAt 只落真高/预估两态（无中间脏值）',
    ).toBe(true)
    expect(
      windowIdx(el).filter((i) => c.heightAt(i) === NATURAL(i)).length,
      '连续属性写入后实测行数不减反增（收敛不回退）',
    ).toBeGreaterThanOrEqual(measured.length)
    expect(c.total(), '非结构属性写入不得把 total 打回全预估').toBeLessThanOrEqual(totalAfterIdle)
    // 阶段 3：继续驱动至窗口全收敛（每帧双 flushRaf：一拍消费测量 flush，一拍消费探针轮询链）
    for (let i = 0; i < 12; i++) {
      dispatchResize(observer, stampedRows(el))
      await flushRaf()
      await flushRaf()
    }
    expect(
      windowIdx(el).every((i) => c.heightAt(i) === NATURAL(i)),
      '足够帧数后窗口行全部收敛到自然真高',
    ).toBe(true)
    // 前缀和精确收敛：total = 窗口行真高 + 窗口外预估（窗口外无 DOM 无法实测，预估即终值；
    // 前缀和无脏值、无旧世代残留）
    const win = windowIdx(el)
    const expected = win.reduce((s, i) => s + NATURAL(i), 0) + ESTIMATED * (60 - win.length)
    expect(c.total(), '前缀和精确收敛到可计算终值').toBe(expected)
    // 长行真高（110 ≠ 预估 40）确实参与前缀和
    expect(c.heightAt(2), '长行实测高').toBe(NATURAL(2))
  })

  it('RED-3：结构变化 invalidate 后，跨世代残留 pending 不得回填污染新结构', async () => {
    const { el } = mount()
    observer = ROStub.instances.at(-1)!
    const c = cap(el)
    // 帧 1：窗口行实测收敛（真高进缓存——长行贡献使 total 偏离全预估基准即可）
    for (let i = 0; i < 6; i++) {
      dispatchResize(observer, stampedRows(el))
      await flushRaf()
    }
    expect(
      windowIdx(el).some((i) => c.heightAt(i) === NATURAL(i)),
      '静置驱动已产生实测',
    ).toBe(true)
    // 帧 N：RO 回调已投递（pending 已有旧世代测量），随后结构变更（排序）触发 invalidate + 渲染
    dispatchResize(observer, stampedRows(el))
    el.setAttribute('sort-key', 'name')
    el.setAttribute('sort-order', 'asc')
    await flushRaf()
    // 结构变化后旧实测高已失效（invalidate 清缓存）；旧 pending 若回填 = 旧几何污染新结构
    expect(
      windowIdx(el).filter((i) => c.heightAt(i) !== ESTIMATED && c.heightAt(i) !== NATURAL(i)).length,
      '新结构下不得出现旧世代脏高',
    ).toBe(0)
    // 新结构重新收敛：探针继续推进（双 flushRaf 驱动）
    for (let i = 0; i < 12; i++) {
      dispatchResize(observer, stampedRows(el))
      await flushRaf()
      await flushRaf()
    }
    expect(
      windowIdx(el).every((i) => c.heightAt(i) === NATURAL(i)),
      '结构变更后测量循环重新收敛',
    ).toBe(true)
  })

  it('RED-4：真高==预估高时探针链有限终止（measure no-op 不得令同一行被无限重探）', () => {
    // 实锤机制：HeightCache.measure 差异 <0.5 时返回 false 且不写入 heights →
    // 真高恰等于预估的行 measured(i) 恒 false；probeUnmeasured 若不记忆已放行行，
    // 会永远选中同一行反复放行 → hasUnmeasured 恒 true → rAF 链无限自旋
    //（复核实测：全行真高 40=预估时 8 帧调度 8 次 rAF，永不终止）。
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] })
    let rafCount = 0
    const realRaf = globalThis.requestAnimationFrame
    const wrapRaf = ((cb: FrameRequestCallback) => {
      rafCount++
      return realRaf(cb)
    }) as typeof requestAnimationFrame
    vi.stubGlobal('requestAnimationFrame', wrapRaf)
    try {
      // 3 行数据、真高全 40 = 预估（静置场景无 dispatch/无测量，measured 恒 false）
      mountVirtual({
        height: '240',
        'row-height': String(ESTIMATED),
        'row-auto-height': '',
        columns: JSON.stringify([{ key: 'name', title: '名称', width: '100px' }]),
        data: JSON.stringify(Array.from({ length: 3 }, (_, i) => ({ name: `行${i}`, note: 'x' }))),
      })
      // 静置推进 8 帧：probe 链自驱（无任何外部事件）
      vi.advanceTimersByTime(16 * 8)
      // 上限 = 窗口行数（每行至多放行一次）+ 首渲染启动 1 次；自旋实现 8 帧 ≥ 8 次必红
      expect(rafCount, '探针链须逐行放行后有限终止').toBeLessThanOrEqual(4)
    } finally {
      // 恢复顺序必须与嵌套相反：stubGlobal 的快照是 fake rAF（useFakeTimers 先于 stub），
      // 先撤 stub 回 fake、再 real timers 回原生——顺序颠倒会把孤儿 fake rAF 留在全局
      //（后续用例的链排到永不触发的函数上，flushRaf 哨兵永不 resolve → 测试挂死）
      vi.unstubAllGlobals()
      vi.useRealTimers()
    }
  })

  it('RED-5：重渲染钳回放行态后，未测行可被重新探测（放行代次随渲染刷新，防漏测）', async () => {
    const { el } = mount()
    observer = ROStub.instances.at(-1)!
    const c = cap(el)
    // 构造「放行了但没测到就被钳回」：静置一拍让探针放行行 0（未 dispatch → 未测），
    // 随后属性写入渲染把行 0 内联高钳回预估（渲染循环写 heightAt(0) = 40）
    await flushRaf()
    el.setAttribute('selected', 'r0')
    // 修复后：渲染刷新放行代次 → 行 0 重新放行 → 下帧测到真高 22；
    // 纯 Set 记忆（同代次语义错误地终身有效）下行 0 永不重选 → 恒卡预估 40
    for (let i = 0; i < 8; i++) {
      dispatchResize(observer, stampedRows(el))
      await flushRaf()
      await flushRaf()
    }
    expect(c.heightAt(0), '被钳回的未测行须重新探测并收敛真高').toBe(NATURAL(0))
  })

  it('RED-6：flush 排队中断连——在途 rAF 取消 + flushScheduled 复位，重连后新 RO 回调正常调度', async () => {
    const { el } = mount()
    observer = ROStub.instances.at(-1)!
    const c = cap(el)
    const ctrl = cap(el) as unknown as { flushScheduled: boolean; flushRaf: number }
    // 排入一次测量 flush：RO 回调有实测 → flushScheduled 置位 + rAF 在途
    dispatchResize(observer, stampedRows(el))
    expect(ctrl.flushScheduled, '前置：测量 flush 已排队').toBe(true)
    // 断连：在途 flush 必须立即取消并复位标志（不靠回调自身清理——回调若照跑，
    // 会在宿主摘除后照常回填测量并触发同步，且陈旧 true 会挡掉重连后首次调度）
    el.remove()
    expect(ctrl.flushScheduled, '断连即复位 flushScheduled').toBe(false)
    await flushRaf()
    expect(c.heightAt(0), '已取消的在途 flush 不得回填（行 0 真高 22 ≠ 预估 40，回填即此值变 22）').toBe(ESTIMATED)
    // 重连：hostConnected 重建 RO；新回调照常排队 flush 并回填
    document.body.appendChild(el)
    const observer2 = ROStub.instances.at(-1)!
    expect(observer2, '重连新建 RO 实例').not.toBe(observer)
    dispatchResize(observer2, stampedRows(el))
    expect(ctrl.flushScheduled, '重连后测量 flush 照常调度（无陈旧标志遮挡）').toBe(true)
    await flushRaf()
    expect(c.heightAt(0), '重连后测量正常回填真高').toBe(NATURAL(0))
  })
})
