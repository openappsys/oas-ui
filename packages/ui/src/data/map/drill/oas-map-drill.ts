import { escapeText, escapeAttr } from '@oas-ui/core/escape'
import { OASElement } from '@oas-ui/core/oas-element'
import { devWarn } from '../../../shared/dev-warn.js'
import { normalizeGeoJson, type GeoFeatureCollection } from '../map-geometry.js'
import type { MapRegionClickDetail, MapValues } from '../oas-map.js'
import { OASMap } from '../oas-map.js'
import { childLevel, clampJumpIndex, rootLevel, type DrillLevel } from './drill-levels.js'

export type { GeoFeatureCollection }

/** `oas-region-click` 事件 detail（re-dispatch：map 原始 detail + level 层级信息） */
export interface MapDrillRegionClickDetail extends MapRegionClickDetail {
  /** 事件结算时的层级索引（0 = 根层）：下钻成功 = 新层级索引，失败 / 回跳场景为原层级 */
  level: number
}

/** 下一级数据源加载钩子（宿主职权）：成功返回下一级 FeatureCollection；null / 抛错 = 保持现状 */
export type MapLoadLevel = (key: string, properties: Record<string, unknown> | null) => Promise<GeoJSON | null>

// GeoJSON 在此仅作类型通道（返回值校验走 normalizeGeoJson，与 map 本体同一归一口径）
type GeoJSON = GeoFeatureCollection

const STYLE = `
:host {
  display: block;
  font-family: inherit;
  color: var(--oas-color-text-primary);
  font-size: var(--oas-font-size-md);
}
:host([hidden]) {
  display: none;
}
[part='wrapper'] {
  display: block;
}
/* 面包屑条：层级导航 + 返回钮；根层（栈深 1）整条隐藏 */
.breadcrumb {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--oas-space-1);
  margin: 0 0 var(--oas-space-2);
  padding: 0;
  font-size: var(--oas-font-size-sm);
}
.breadcrumb[hidden],
.back[hidden] {
  display: none !important;
}
.crumb-list {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--oas-space-1);
  margin: 0;
  padding: 0;
  list-style: none;
  min-width: 0;
}
.crumb-item {
  display: inline-flex;
  align-items: center;
  gap: var(--oas-space-1);
  min-width: 0;
}
.crumb-sep {
  color: var(--oas-color-text-placeholder);
  flex: none;
}
.crumb-btn {
  appearance: none;
  border: 0;
  background: none;
  padding: 0 var(--oas-space-1);
  font: inherit;
  font-size: var(--oas-font-size-sm);
  color: var(--oas-color-primary);
  cursor: pointer;
  border-radius: var(--oas-radius-sm);
  max-width: 160px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.crumb-btn:hover {
  text-decoration: underline;
}
.crumb-btn:focus-visible {
  outline: 2px solid var(--oas-color-primary);
  outline-offset: 1px;
}
/* 当前层：非按钮的静态文本（不可点自身） */
.crumb-current {
  color: var(--oas-color-text-secondary);
  font-weight: 500;
  max-width: 160px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding: 0 var(--oas-space-1);
}
.back {
  appearance: none;
  border: 1px solid var(--oas-color-border);
  background: var(--oas-color-bg);
  color: var(--oas-color-text-primary);
  font: inherit;
  font-size: var(--oas-font-size-sm);
  padding: var(--oas-space-1) var(--oas-space-2);
  border-radius: var(--oas-radius-md);
  cursor: pointer;
  flex: none;
}
.back:hover {
  background: var(--oas-color-bg-hover);
}
.back:focus-visible {
  outline: 2px solid var(--oas-color-primary);
  outline-offset: 1px;
}
/* 地图容器：换级透明度过渡 + 加载降透明（现有 token，无自造色） */
.map-holder {
  position: relative;
}
/* 地图是坐标语义内容，与书写方向正交（同 oas-map 的 direction:ltr 先例） */
.map-holder oas-map {
  display: block;
  direction: ltr;
}
/* 加载指示：地图容器右上角小型 spinner（token 主色，不自造色值） */
.spinner {
  position: absolute;
  top: var(--oas-space-2);
  right: var(--oas-space-2);
  width: 14px;
  height: 14px;
  border: 2px solid var(--oas-color-border);
  border-top-color: var(--oas-color-primary);
  border-radius: 50%;
  pointer-events: none;
}
.spinner[hidden] {
  display: none !important;
}
/* 悬停描边过渡 / spinner 旋转 / 切级渐变均属装饰动画：prefers-reduced-motion 时整体关闭
   （同 map 本体口径） */
@media (prefers-reduced-motion: no-preference) {
  .spinner {
    animation: oas-map-drill-spin 0.8s linear infinite;
  }
  .map-holder {
    transition: opacity var(--oas-transition-base) var(--oas-ease-out);
  }
}
@keyframes oas-map-drill-spin {
  to {
    transform: rotate(360deg);
  }
}
/* loading 视觉态：地图降透明（data-loading 由组件在 loadLevel pending 间挂，aria-busy 同步） */
.map-holder[data-loading] oas-map {
  opacity: 0.6;
}
/* 切级过渡：压暗一帧再渐显（data-switching 同帧内一过性） */
.map-holder[data-switching] oas-map {
  opacity: 0;
}
/* 高对比模式：spinner / 返回钮 / 面包屑按钮轮廓由系统色兜底 */
@media (forced-colors: active) {
  .spinner {
    border-color: CanvasText;
  }
  .back {
    border-color: CanvasText;
  }
  .crumb-btn:focus-visible,
  .back:focus-visible {
    outline: 2px solid CanvasText;
  }
}
`

/**
 * oas-map-drill —— 分区着色地图的钻取编排组合件（一批 `<oas-map>` + 层级栈 / 面包屑 / 切级过渡）。
 *
 * 数据契约外置（组合组件准入三门槛）：初始边界 / 数值与下一级数据源全部宿主注入——
 * property 通道：`geojson`（根层边界）、`values`（当前层值映射）、`colors`（渐变端点透传）、
 * `loadLevel`（必填，下一级数据源钩子：`(key, properties) => Promise<FeatureCollection | null>`）。
 * 属性透传：`region-key` / `bins` / `legend` / `aria-label` / `locale` 原样下发内部地图。
 *
 * 行为：消费内部地图的 `oas-region-click` → 调 `loadLevel` → 成功（归一后的 FeatureCollection）
 * 压栈换级 + 面包屑追加 + 地图数据切换（当前层 values 重置为 null，宿主经 `values` property
 * 再注入下一层数值）；失败 / null / 抛错保持现状并 devWarn 一次；`loadLevel` pending 期间地图
 * 挂 loading 视觉态（降透明 + spinner，aria-busy）；面包屑可点回跳任意上级（栈内缓存引用，
 * 免重复 loadLevel，不派发事件）；「返回上一级」按钮在栈深 > 1 时出现；切级过渡为透明度渐变
 * （`prefers-reduced-motion` 关闭）。并发守卫：连续快速下钻按最新一次请求结算，旧响应丢弃；
 * 回跳 / 数据换新 / 钩子换新即作废在途响应并立即解除 loading（不等旧响应，无悬挂 spinner）。
 *
 * 对外事件：内部地图的点击事件在 drill shadow 内被拦截（composed 穿出会造成宿主双收回声），
 * 统一从 drill 边界 re-dispatch `oas-region-click`（detail = map 原始 detail + `level` 层级
 * 索引，0 = 根层；下钻成功派发于换级完成后，level = 新层级，宿主据此注入下一层 values）。
 * 颜色只用 token；键盘可达（面包屑按钮 + 返回钮 focus-visible）；根层显示名随 locale 切换
 * 实时刷新；空态（未注入 geojson / loadLevel）容错不抛错。
 */
export class OASMapDrill extends OASElement {
  static override get observedAttributes(): string[] {
    return [
      // 透传内部地图（数据/视觉契约与 map 本体同口径）
      'region-key',
      'bins',
      'legend',
      'aria-label',
      'locale',
    ]
  }

  private geojsonProp: GeoFeatureCollection | null = null
  private valuesProp: MapValues | null = null
  private colorsProp: [string, string] | null = null
  private loadLevelFn: MapLoadLevel | null = null
  /** 层级栈：栈底 = 根层；当前层 = 栈顶 */
  private levels: DrillLevel[] = []
  /** loadLevel 并发序号：只有最新一次请求的结果允许换级（旧响应丢弃） */
  private loadEpoch = 0
  /** 当前在途请求的 epoch（null = 无在途）：守卫丢弃响应时据此判定是否由本响应解除 loading */
  private pendingLoadEpoch: number | null = null
  /** loadLevel 缺失告警 once 标记（同一实例只警一次） */
  private warnedNoLoadLevel = false

  /**
   * @apiProperty 根层区划边界数据：GeoJSON FeatureCollection（只收 Polygon / MultiPolygon
   * 面要素，归一口径与 oas-map 一致）。赋值即重建层级栈回根层（钻取状态随之重置）。
   */
  get geojson(): GeoFeatureCollection | null {
    return this.geojsonProp
  }

  set geojson(value: GeoFeatureCollection | null) {
    const normalized = normalizeGeoJson(value)
    if (normalized === null && value != null) {
      devWarn('[oas-map-drill] geojson 不是含面要素（Polygon / MultiPolygon）的 FeatureCollection，已按空态渲染')
    }
    this.geojsonProp = normalized
    // 边界数据整体换新：钻取语义随之重置回根层（旧栈缓存引用已失效）
    this.levels = normalized ? [rootLevel(normalized, this.valuesProp)] : []
    // 在途 loadLevel 响应一并作废：旧层级数据不得嫁接到新根层栈（守卫按 epoch 失配丢弃），
    // 并同步解除 loading 视觉态（旧响应不再负责结算）
    this.invalidatePendingLoad()
    if (this.isConnected) this.update()
  }

  /**
   * @apiProperty 当前层数值映射：`Record<区域键, number>`（转发内部地图与栈顶条目；下钻换级
   * 时组件重置为 null，宿主在 `oas-region-click`（level = 新层级）后注入下一层数值）。
   * 空对象 / 非对象输入 = 全部区域无数据。
   */
  get values(): MapValues | null {
    return this.valuesProp
  }

  set values(value: MapValues | null) {
    this.valuesProp = value && typeof value === 'object' && !Array.isArray(value) ? value : null
    if (this.valuesProp === null && value != null) {
      devWarn('[oas-map-drill] values 不是对象（Record<区域键, number>），已按无数据渲染')
    }
    // 栈顶（当前层）条目同步引用，面包屑回跳拿到宿主最新注入
    if (this.levels.length > 0) this.levels[this.levels.length - 1]!.values = this.valuesProp
    if (this.isConnected) this.syncInnerMap()
  }

  /**
   * @apiProperty 渐变端点覆盖：`[from, to]` 非空字符串二元数组（原样透传内部地图的
   * `colors` property）。缺省 / 非法走 token 蓝系渐变。赋值即重绘。
   */
  get colors(): [string, string] | null {
    return this.colorsProp
  }

  set colors(value: [string, string] | null) {
    this.colorsProp =
      Array.isArray(value) && value.length === 2 && typeof value[0] === 'string' && typeof value[1] === 'string'
        ? [value[0], value[1]]
        : null
    if (this.colorsProp === null && value != null) {
      devWarn('[oas-map-drill] colors 应为 [from, to] 非空字符串二元数组，已回退默认 token 渐变')
    }
    if (this.isConnected) this.syncInnerMap()
  }

  /**
   * @apiProperty 下一级数据源钩子（必填，宿主职权）：入参为所点区域的键与原始
   * feature.properties；返回下一级 FeatureCollection（换级）或 null / 抛错（保持现状）。
   * 缺失时点击仅 devWarn 一次，不换级、不派发。
   */
  get loadLevel(): MapLoadLevel | null {
    return this.loadLevelFn
  }

  set loadLevel(value: MapLoadLevel | null) {
    this.loadLevelFn = typeof value === 'function' ? value : null
    if (this.loadLevelFn === null && value != null) {
      devWarn('[oas-map-drill] loadLevel 应为 (key, properties) => Promise<FeatureCollection | null> 函数')
    }
    // 钩子换新即作废在途响应：旧钩子的数据来源已失效，不得再结算换级
    this.invalidatePendingLoad()
  }

  /** 纯函数：SSR 快照与客户端渲染共用同一份模板，保证两路径结构严格一致 */
  private template(): string {
    return `
      <style>${STYLE}</style>
      <div class="wrapper" part="wrapper">
        <nav class="breadcrumb" part="breadcrumb" hidden aria-label="${escapeAttr(this.t('map.drillNav'))}">
          <ol class="crumb-list"></ol>
          <button type="button" class="back" part="back" hidden>${escapeText(this.t('map.drillBack'))}</button>
        </nav>
        <div class="map-holder" part="map-holder">
          <oas-map part="map"></oas-map>
          <span class="spinner" part="spinner" hidden aria-hidden="true"></span>
        </div>
      </div>
    `
  }

  /** 缓存节点引用与事件绑定（render 与水合路径共用，一次生命周期只走其中一条） */
  private bind(): void {
    const map = this.shadow.querySelector('oas-map')
    map?.addEventListener('oas-region-click', this.handleRegionClick as EventListener)
    const back = this.shadow.querySelector('.back')
    back?.addEventListener('click', this.handleBack)
    const breadcrumb = this.shadow.querySelector('.breadcrumb')
    // 面包屑点击委托：crumb-btn → data-index 回跳（栈重建走 splice，运行期增删条目无需逐钮重绑）
    breadcrumb?.addEventListener('click', this.handleCrumbClick)
  }

  protected override onReconnect(): void {
    this.bind()
  }

  protected override render(): void {
    this.shadow.innerHTML = this.template()
    this.bind()
    this.update()
  }

  /** 真水合：校验 SSR 快照结构（面包屑 + 内部地图骨架存在）后直接接管，跳过 shadow 重建 */
  protected override hydrate(): boolean {
    if (!this.shadow.querySelector('oas-map') || !this.shadow.querySelector('.breadcrumb')) return false
    this.bind()
    return true
  }

  protected override update(): void {
    const nav = this.shadow.querySelector<HTMLElement>('.breadcrumb')
    const list = this.shadow.querySelector<HTMLElement>('.crumb-list')
    const back = this.shadow.querySelector<HTMLElement>('.back')
    const map = this.shadow.querySelector<OASMap>('oas-map')
    if (!nav || !list || !back || !map) return

    // 容器命名：宿主显式优先（内部地图的可访问名由 map 本体的 aria-label 通道承担）
    const ariaLabel = this.getAttribute('aria-label')
    if (ariaLabel) map.setAttribute('aria-label', ariaLabel)

    // 根层就绪才渲染地图；无数据（未注入 geojson / 置 null）显式清空内层数据——
    // 否则内层 map 残留上一份数据的图层（换根层为空态后旧 path 不消失）
    const current = this.levels[this.levels.length - 1] ?? null
    if (current) {
      map.geojson = current.geojson
      map.values = current.values
      if (this.colorsProp) map.colors = this.colorsProp
    } else {
      map.geojson = null
      map.values = null
    }

    // 透传 attribute（数据/视觉契约与 map 本体同口径；缺省时移除，map 本体走自身缺省）
    for (const name of ['region-key', 'bins', 'legend', 'locale'] as const) {
      const value = this.getAttribute(name)
      if (value !== null) map.setAttribute(name, value)
      else map.removeAttribute(name)
    }

    // 面包屑：栈深 > 1 才出现；当前层为静态文本不可点自身，上级逐项按钮；
    // 根层显示名实时走 i18n（locale 切换经基类 update 重刷）
    if (this.levels.length > 1) {
      nav.hidden = false
      back.hidden = false
      let html = ''
      for (let i = 0; i < this.levels.length; i++) {
        const level = this.levels[i]!
        const label = i === 0 ? this.t('map.drillRoot') : level.label
        const isLast = i === this.levels.length - 1
        html += `<li class="crumb-item">`
        if (i > 0) html += `<span class="crumb-sep" aria-hidden="true">/</span>`
        if (isLast) {
          html += `<span class="crumb-current" aria-current="location">${escapeText(label)}</span>`
        } else {
          html += `<button type="button" class="crumb-btn" part="crumb" data-index="${i}">${escapeText(label)}</button>`
        }
        html += `</li>`
      }
      list.innerHTML = html
    } else {
      nav.hidden = true
      back.hidden = true
      list.innerHTML = ''
    }
  }

  /** property 通道（values / colors）→ 内部地图同步（不触碰层级栈与面包屑） */
  private syncInnerMap(): void {
    const map = this.shadow.querySelector<OASMap>('oas-map')
    if (!map) return
    map.values = this.valuesProp
    if (this.colorsProp) map.colors = this.colorsProp
  }

  /** 面包屑回跳（点击委托）：splice 到目标层并重绘（栈内缓存引用，免重复 loadLevel） */
  private handleCrumbClick = (e: Event): void => {
    const target = e.target as HTMLElement | null
    const btn = target?.closest?.('.crumb-btn') as HTMLElement | null
    if (!btn) return
    const index = Number(btn.getAttribute('data-index'))
    this.jumpTo(clampJumpIndex(index, this.levels.length))
  }

  /** 返回上一级按钮：栈深 > 1 时可见 */
  private handleBack = (): void => {
    this.jumpTo(this.levels.length - 2)
  }

  /** 回跳到指定层（栈裁剪 + 地图数据切换 + 过渡）；缓存 values 自恢复，不派发事件 */
  private jumpTo(index: number): void {
    if (index < 0 || index >= this.levels.length) return
    if (index === this.levels.length - 1) return
    // 回跳 = 用户放弃在途加载：立即作废在途响应（epoch++ + pending 清空 + loading 解除），
    // 不等旧响应到达——宿主 loadLevel 永不 resolve 时回跳后也不得悬挂 spinner
    this.invalidatePendingLoad()
    // 回跳后原更深层级丢弃（重新下钻会再次 loadLevel，无脏缓存悬挂）
    this.levels = this.levels.slice(0, index + 1)
    // 宿主 values 通道跟随回跳层（回跳层缓存值可能为 null，宿主可再注入）
    this.valuesProp = this.levels[this.levels.length - 1]!.values
    this.beginSwitchTransition()
    this.update()
  }

  /** 切级过渡：压暗一帧再渐显（reduced-motion 下无 transition，类挂卸无视觉副作用） */
  private beginSwitchTransition(): void {
    const holder = this.shadow.querySelector<HTMLElement>('.map-holder')
    if (!holder) return
    holder.setAttribute('data-switching', '')
    requestAnimationFrame(() => {
      holder.removeAttribute('data-switching')
    })
  }

  /** loading 视觉态：loadLevel pending 期间挂 data-loading + aria-busy（spinner 显隐同一状态） */
  private setLoading(on: boolean): void {
    const holder = this.shadow.querySelector<HTMLElement>('.map-holder')
    const spinner = this.shadow.querySelector<HTMLElement>('.spinner')
    if (holder) {
      if (on) holder.setAttribute('data-loading', '')
      else holder.removeAttribute('data-loading')
      holder.setAttribute('aria-busy', on ? 'true' : 'false')
    }
    if (spinner) spinner.hidden = !on
  }

  /**
   * 作废在途 loadLevel 响应并解除 loading 视觉态（层级栈重建 / 数据源钩子换新时调用）。
   * epoch 递增使任何迟到旧响应按失配静默丢弃；pending 指针同步清空，loading 由本入口
   * 立即解除（不等旧响应到达）。
   */
  private invalidatePendingLoad(): void {
    const hadPending = this.pendingLoadEpoch !== null
    this.pendingLoadEpoch = null
    ++this.loadEpoch
    if (hadPending) this.setLoading(false)
  }

  /**
   * 内部地图点击入口：拦截穿出（composed 事件再冒泡出 drill shadow 会造成宿主双收回声），
   * 统一从 drill 边界 re-dispatch。换级成功 → 换级完成后派发（level = 新层级，宿主据此注入
   * values）；失败 / null / 抛错 → 保持现状并派发（level = 原层级）+ devWarn 一次。
   */
  private handleRegionClick = (e: Event): void => {
    e.stopPropagation()
    const detail = (e as CustomEvent<MapRegionClickDetail>).detail
    const key = detail?.key
    if (typeof key !== 'string' || key === '') return
    if (!this.loadLevelFn) {
      if (!this.warnedNoLoadLevel) {
        this.warnedNoLoadLevel = true
        devWarn(
          '[oas-map-drill] 未注入 loadLevel（下一级数据源钩子），点击不换级；宿主需提供 (key, properties) => Promise<FeatureCollection | null>',
        )
      }
      return
    }
    void this.loadLevelInto(key, detail!.properties, detail!.value ?? null)
  }

  /** loadLevel 调用 + 并发守卫结算：成功压栈换级后派发（level = 新层）；失败保持现状派发 */
  private async loadLevelInto(
    key: string,
    properties: Record<string, unknown> | null,
    value: number | null,
  ): Promise<void> {
    const fromLevel = this.levels.length - 1
    const epoch = ++this.loadEpoch
    this.pendingLoadEpoch = epoch
    this.setLoading(true)
    let next: GeoFeatureCollection | null = null
    let failed = false
    try {
      const result = await this.loadLevelFn!(key, properties)
      next = normalizeGeoJson(result)
      if (next === null) {
        failed = true
        devWarn('[oas-map-drill] loadLevel 返回 null / 非法 FeatureCollection，保持当前层级')
      }
    } catch (err) {
      failed = true
      devWarn('[oas-map-drill] loadLevel 抛错，保持当前层级：', err)
    }
    // 并发守卫：期间发生了更新的请求（或层级已被动回跳 / 数据源整体换新）→ 本响应丢弃不结算
    if (epoch !== this.loadEpoch || fromLevel !== this.levels.length - 1) {
      // 纯兜底：正常路径下 loading 已在作废入口（回跳 / geojson 换新 / 钩子换新）或正常
      // 结算处解除；此处仅防旁路场景漏清（守卫 return ≠ 仍有在途请求）
      if (this.pendingLoadEpoch === epoch) {
        this.pendingLoadEpoch = null
        this.setLoading(false)
      }
      return
    }
    this.pendingLoadEpoch = null
    this.setLoading(false)
    if (!failed) {
      // 压栈换级：新层 values 置 null（values property 通道同步归零——宿主在
      // oas-region-click 后注入下一层数值，setter 会落到栈顶新层）
      this.valuesProp = null
      this.levels.push(childLevel(key, properties, next!, null))
      this.beginSwitchTransition()
      this.update()
    }
    this.emit('region-click', {
      key,
      properties,
      value,
      level: this.levels.length - 1,
    } satisfies MapDrillRegionClickDetail)
  }
}
