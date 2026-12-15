import type { ReactiveController } from '@oas-ui/core/oas-element'
import { registerTableCapability } from '../oas-table-capability.js'
import type { TableAutoHeightCapability } from '../oas-table.js'
import { HeightCache, computeDynamicWindow } from '../../virtual-list/dynamic-height.js'

/**
 * table 逐行动态行高能力（注册型 L3）：import 本模块一次即激活 `row-auto-height` 属性。
 *
 * 职责（核心接缝在 oas-table.ts：几何消费 / 身份锚定 / tbody-only 重建都由核心承担）：
 * - HeightCache 前缀和几何（实测优先 + 预估兜底，与列宽前缀和同一现成模块）；
 * - ResizeObserver 生命周期：每次 tbody 重建后重新观测渲染行（滚动帧整帧重建，观察须随帧刷新）；
 * - 测量批次合并：同帧多次回调合并为一次 requestAutoHeightSync（锚定补偿由核心做）；
 * - 收缩探测：tr 内联高在表格布局里是 min 语义（只增不减），轮询放行一行的高限让内容
 *   重新表达真高——变矮的行在数帧内被 RO 捕获收敛（Excel auto-fit 同款行为）。
 *
 * 体积：注册型 L3，不 import 本模块时 table 链仅承担核心判空钩子（亚 KB 常数）。
 */

/** 核心暴露给能力的最小宿主面（避免环依赖：不 import OASTable 类型） */
interface AutoHeightHost {
  requestAutoHeightSync(): void
}

/** 每帧放行重测的行数（收缩轮询的节奏：每帧一行，N 行视口 N 帧全覆盖） */
const SHRINK_PROBE_PER_RENDER = 1

class TableAutoHeightController implements TableAutoHeightCapability, ReactiveController {
  private readonly cache = new HeightCache()
  private observer: ResizeObserver | null = null
  /** 待同帧合并的测量（displayIdx -> height），rAF _flush 时统一回填 */
  private pending = new Map<number, number>()
  private flushScheduled = false
  /** 在途测量 flush 的 rAF 句柄：断连时取消（回调不得在宿主摘除后仍回填/触发同步） */
  private flushRaf = 0
  /** 未测行收敛轮询的 rAF 句柄（链式自驱，见 scheduleProbe） */
  private probeRaf = 0
  /** 渲染代次：每次 tbody 重建递增（放行态会被渲染重写内联高，跨渲染须重新探测） */
  private renderSeq = 0
  /** 本代已放行探测的行（displayIdx → 放行时渲染代次）：
      measure 对「差异 <0.5px」no-op 且不写入缓存——真高恰等于预估的行 measured 恒 false，
      无记忆则 probeUnmeasured 永远选中同一行 → 探针链无限自旋（rAF 每帧空转不止） */
  private probed = new Map<number, number>()
  /** 收缩轮询游标（渲染行内轮转） */
  private probeCursor = 0
  private lastRendered: HTMLTableRowElement[] = []

  constructor(private readonly host: AutoHeightHost) {}

  // ---------- TableAutoHeightCapability ----------

  configure(count: number, estimated: number): void {
    const prev = this.cache.length
    this.cache.configure(count, estimated)
    // 行数变化 = 旧世代测量整体作废：残留 pending 若回填，旧 idx 会指向新结构的错误行
    if (this.cache.length !== prev) {
      this.pending.clear()
      this.probed.clear()
    }
  }

  measure(i: number, h: number): boolean {
    return this.cache.measure(i, h)
  }

  /** 展示结构失效：清实测高回退预估（HeightCache 只在行数变化时自清，结构变化须显式重置） */
  invalidate(): void {
    this.cache.reset()
    // 结构失效后旧世代测量不得回填：invalidate 与 rAF flush 交错时（flush 排队在前、
    // 结构变化渲染在后），残留 pending 会把旧结构几何写进新结构缓存（跨渲染串写防护）
    this.pending.clear()
    // 新结构重新探测：旧结构的放行记忆全部作废
    this.probed.clear()
  }

  offsets(): number[] {
    return this.cache.offsets()
  }

  offsetOf(i: number): number {
    return this.cache.offsetOf(i)
  }

  heightAt(i: number): number {
    return this.cache.heightAt(i)
  }

  total(): number {
    return this.cache.total()
  }

  window(scrollTop: number, viewport: number): { start: number; end: number } {
    return computeDynamicWindow(this.cache.offsets(), this.cache.length, scrollTop, viewport)
  }

  afterRender(body: HTMLElement): void {
    // 观测随帧刷新：回收旧行，观测新渲染的数据行（spacer/expand 行无 data-oas-display-idx）
    const rows = [...body.querySelectorAll<HTMLTableRowElement>('tr[data-oas-display-idx]')]
    this.lastRendered = rows
    // 渲染会重写全部行内联高（heightAt 钳制），上一代的放行态随之失效——
    // 代次递增让被钳回的未测行可被重新探测（同代次内不重复，防自旋）
    this.renderSeq++
    if (this.observer) {
      // 行数 = 窗口大小且整帧重建：disconnect + observe 全量重观测比差量维护更简单可靠
      this.observer.disconnect()
      for (const tr of rows) this.observer.observe(tr)
    }
    // 收缩轮询放行：tr 内联高是 min 语义，清空一行的高限让内容表达真高（变矮则下帧收敛）。
    // 游标跨渲染持续轮转（不在此重置）——每次渲染放行一行，N 行视口 N 帧全覆盖；
    // 重置的话视口再大也只反复探首行（二轮交叉审 I-2）。无 RO 环境（happy-dom）照常放行——
    // 纯清内联样式无副作用，且使本逻辑可单测
    for (let k = 0; k < SHRINK_PROBE_PER_RENDER && rows.length > 0; k++) {
      const tr = rows[this.probeCursor % rows.length]!
      this.probeCursor += 1
      tr.style.height = ''
    }
    // 未测行收敛轮询：渲染后窗口刷新，存在未测行即启动（链式自驱，见 scheduleProbe）
    this.scheduleProbe()
  }

  // ---------- ReactiveController ----------

  hostConnected(): void {
    if (typeof ResizeObserver === 'undefined') return
    this.observer = new ResizeObserver((entries) => this.onResize(entries))
    // connectedCallback 时序：首渲染的 update（afterRender）先于本钩子——补观测已渲染行。
    // 缺此步则首帧行无观测目标：静置表格（无滚动/属性写入触发重渲染）永不产生测量
    if (this.lastRendered.length > 0) {
      for (const tr of this.lastRendered) this.observer.observe(tr)
    }
  }

  hostDisconnected(): void {
    this.observer?.disconnect()
    this.observer = null
    this.pending.clear()
    if (this.flushRaf) {
      cancelAnimationFrame(this.flushRaf)
      this.flushRaf = 0
    }
    this.flushScheduled = false
    if (this.probeRaf) {
      cancelAnimationFrame(this.probeRaf)
      this.probeRaf = 0
    }
    this.probed.clear()
    this.lastRendered = []
  }

  // ---------- 内部 ----------

  private onResize(entries: ResizeObserverEntry[]): void {
    for (const entry of entries) {
      const tr = entry.target as HTMLTableRowElement
      const idx = Number(tr.dataset.oasDisplayIdx)
      if (!Number.isInteger(idx)) continue
      // borderBoxSize 跨引擎口径不一（happy-dom 为 stub）：优先 getBoundingClientRect，
      // 与 virtual-list 的测量闭环同款回退
      const h =
        typeof tr.getBoundingClientRect === 'function'
          ? tr.getBoundingClientRect().height
          : (entry.borderBoxSize?.[0]?.blockSize ?? entry.contentRect?.height ?? 0)
      if (h > 0) this.pending.set(idx, h)
    }
    if (this.pending.size === 0 || this.flushScheduled) return
    this.flushScheduled = true
    this.flushRaf = requestAnimationFrame(() => {
      this.flushRaf = 0
      this.flushScheduled = false
      let changed = false
      for (const [idx, h] of this.pending) {
        if (this.cache.measure(idx, h)) changed = true
      }
      this.pending.clear()
      // 测量 no-op 帧也要续探针链：放行的行若测量无变化（真高恰等于缓存值），
      // changed=false 不触发 sync 渲染 → afterRender 不跑 → 探针不再放行 → 又无新
      // record（无尺寸变化）→ 测量循环死锁、实测高停滞在首几行（RED 复现实锤：
      // 窗口收敛冻结在 0/1/2 行，总高恒不收敛）。链式轮询不依赖测量事件，见 scheduleProbe
      this.scheduleProbe()
      // 锚定补偿 + tbody-only 重建由核心承担（编辑中的行核心自行跳过）
      if (changed) this.host.requestAutoHeightSync()
    })
  }

  /** 存在待探测行：未实测 且 本渲染代次尚未放行过（probed 记忆见字段注释） */
  private hasUnmeasured(): boolean {
    const n = this.cache.length
    return this.lastRendered.some((tr) => {
      const idx = Number(tr.dataset.oasDisplayIdx)
      return (
        Number.isInteger(idx) &&
        idx >= 0 &&
        idx < n &&
        !this.cache.measured(idx) &&
        this.probed.get(idx) !== this.renderSeq
      )
    })
  }

  /** 放行第一个待探测行（清高限让真高表达，下帧 RO 捕获回填）；返回是否发生了放行 */
  private probeUnmeasured(): boolean {
    const n = this.cache.length
    for (const tr of this.lastRendered) {
      const idx = Number(tr.dataset.oasDisplayIdx)
      if (!Number.isInteger(idx) || idx < 0 || idx >= n) continue
      if (this.cache.measured(idx) || this.probed.get(idx) === this.renderSeq) continue
      // 先记忆再放行：measure 对「真高恰等于预估」no-op 且不写缓存，同代次不记忆
      // 则该行被永远重选 → 探针链无限自旋（RED-4 实锤：静置 8 帧调度 9 次 rAF）
      this.probed.set(idx, this.renderSeq)
      tr.style.height = ''
      return true
    }
    return false
  }

  /**
   * 未测行收敛轮询：链式 rAF 自驱，每帧放行一个未测行直至窗口全实测。
   * 不挂在测量事件上（测量 no-op 的帧必须照常推进——事件驱动会在「放行行真高恰等于
   * 缓存值」时断链，见 onResize flush 注释）；全部测完后链自然终止（零常驻开销）。
   */
  private scheduleProbe(): void {
    if (this.probeRaf) return
    this.probeRaf = requestAnimationFrame(() => {
      this.probeRaf = 0
      this.probeUnmeasured()
      if (this.hasUnmeasured()) this.scheduleProbe()
    })
  }
}

registerTableCapability('auto-height', (host) => new TableAutoHeightController(host as AutoHeightHost))
