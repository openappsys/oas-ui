---
description: 分区着色数据地图（choropleth，自研纯 SVG 渲染零第三方依赖），区划 GeoJSON 与数值序列全部宿主注入；连续色阶缺省、bins 分级切换、无数据中性底色、点击钻取事件。
---

# Map 数据地图

分区着色数据地图（choropleth）。自研纯 SVG 渲染、零第三方依赖，与图表同族的 token 配色与暗色适配；**区划边界数据与业务数值全部宿主注入**（组件不内置任何区划数据），墨卡托投影按数据包围盒等比适配。悬停高亮 + 每区域原生 `<title>`（区域名 + 数值）；点击派发 `oas-region-click`（钻取编排由宿主消费）；`prefers-reduced-motion` 关动画、`forced-colors` 系统色映射，与图表同口径。

> 本页示例的区划边界数据来自公开 **DataV.GeoAtlas**（中国省级）；世界国界来自 **Natural Earth**（110m，均已抽稀），中国国界采用 **DataV.GeoAtlas** 中国区划数据。页面数值均为**演示数据**，非真实统计。

## 世界地图

同一套缺省能力换世界尺度演示：区域键仍取要素 `properties.name`（此处的键是英文国家名），未注入数值的国家走无数据中性底色。数值为公开人口量级**示例数据**（单位：百万人，约 2023 年量级取整，非精确统计）。图例两端与 title 的数值按 `locale` 属性格式化——此演示用 `locale="de-DE"`，德语分组分隔符与中文的 `1,430` → `1.430` 一眼可辨（缺省跟随全局 locale）。注意：墨卡托投影下高纬地区面积有明显拉伸（高纬大国观感尤其失真），可用下方「投影选项」切换 Natural Earth 对照观感。数据源：世界国界 Natural Earth 110m 抽稀，中国国界采用 DataV.GeoAtlas 中国区划数据（与下方省级示例同源）。

<DemoBlock title="世界地图（人口量级示例）" :script="worldScript">
  <div style="width: 100%">
    <oas-map id="map-world" locale="de-DE" aria-label="世界人口量级分布图" onoas-region-click="message.info('点击：' + (event.detail.key ?? '未命名区域') + (event.detail.value != null ? ' = ' + event.detail.value + ' 百万人' : ''))"></oas-map>
  </div>
</DemoBlock>

## 连续色阶（中国省级）

缺省连续色阶：数值归一后映射 token 蓝系渐变（底色 → 主色，`color-mix()` 表达式，暗色自动跟随）；`values` 未覆盖的区域走中性 token 底色（无数据态的完整演示见下方「无数据回退」块）。

<DemoBlock title="连续色阶（34 省级完整覆盖）" :script="continuousScript">
  <div style="width: 100%">
    <oas-map id="map-continuous" aria-label="各省示例数值分布图" onoas-region-click="message.info('点击：' + (event.detail.key ?? '未命名区域') + (event.detail.value != null ? ' = ' + event.detail.value : ''))"></oas-map>
  </div>
</DemoBlock>

`geojson` / `values` / `insets` 走 JSON attribute 声明式通道（结构化 JSON 数据，同 table 的 `columns` / `data`）：property 赋值（`el.geojson = featureCollection`、`el.values = { 区域键: 数值 }`）单向反射到 attribute，纯声明式场景也可直接写 attribute（`<oas-map geojson='{"type":"FeatureCollection",…}'>`），浏览器 upgrade 后按同 attribute 重解析。区域键由 `region-key` 属性指定（默认 `name`，可指 `adcode` 等要素属性）。

## 分级配色（bins）

`bins` 属性（2–12 整数）切换分级配色：数值按等宽分箱，每档取代表色（同档同色），图例切换为档位色块 + 区间标签。非法值（越界 / 非整数）回退连续色阶。

<DemoBlock title="bins=5 分级配色" :script="binsScript">
  <div style="width: 100%">
    <oas-map id="map-bins" bins="5" aria-label="各省示例数值分级图"></oas-map>
  </div>
</DemoBlock>

## 区域键（region-key）

`region-key` 属性换区域键字段：缺省取要素 `properties.name`，可指向任意要素属性——例如中国省级数据普遍携带 `adcode` 行政编码，`region-key="adcode"` 后 `values` 的键改用行政编码（与字段值字符串化匹配）。下方示例只给 5 个省赋值，其余省份自然落无数据底色（键控切换与无数据回退的真实组合）。

<DemoBlock title="region-key=adcode（行政编码键控）" :script="adcodeScript">
  <div style="width: 100%">
    <oas-map id="map-adcode" region-key="adcode" aria-label="adcode 键控演示（五省示例，其余无数据）"></oas-map>
  </div>
</DemoBlock>

## 无数据回退（纯底图）

空 `values` 或数值全部无效时渲染纯底图（全部区域中性色），不报错；非法 GeoJSON 走空态占位（dev 告警一次，不抛错）。`legend="false"` 关闭色阶图例（缺省开，有数值时渲染在地图下方）——无数据图本就没有图例，此处显式关一遍示范开关属性。

<DemoBlock title="无数据回退（空 values 纯底图）" :script="noDataScript">
  <div style="width: 100%">
    <oas-map id="map-nodata" legend="false" aria-label="纯底图（无数据）"></oas-map>
  </div>
</DemoBlock>

## 渐变端点覆盖

`colors` property（`[from, to]`）覆盖渐变端点：原样进 CSS `color-mix()` 表达式（hex / rgb / CSS 变量均可，浏览器按当前主题求值），区域填充与图例渐变同步生效。

<!-- 展示代码见下；无独立 DemoBlock（与默认连续色阶同一形态，只换端点） -->

```html
<oas-map id="map" aria-label="自定义端点地图"></oas-map>
```

```ts
import type { MapValues, OASMap } from '@oas-ui/ui/data/map'

const el = document.getElementById('map') as OASMap | null
// featureCollection 与 values 由宿主准备（此处仅作类型声明）：GeoJSON 面要素边界与区域键 → 数值映射
declare const featureCollection: NonNullable<OASMap['geojson']>
declare const values: MapValues

if (el) {
  el.geojson = featureCollection
  el.values = values
  el.colors = ['#e6f4ff', '#0958d9'] // 任意可表达的 CSS 颜色（含 var(--x)）
}
```

## 钻取编排（oas-map-drill）

钻取编排组合件：`<oas-map>` + 层级栈 / 面包屑 / 切级过渡，独立子路径按需引入（`@oas-ui/ui/data/map/drill`，不进全量入口——批次边界即 tree-shaking 边界）。数据契约外置：初始边界 / 数值与**下一级数据源钩子 `loadLevel`**（必填）全部宿主注入；`region-key` / `bins` / `colors` / `legend` 透传内部地图。

行为：点击区域 → `loadLevel(key, properties)` → 成功换级（压栈 + 面包屑追加 + 数据切换，当前层 values 重置为 null）；失败 / null / 抛错保持现状并 dev 告警；加载中地图降透明 + spinner（`aria-busy`）；面包屑点击回跳任意上级（栈内缓存引用，免重复加载），「返回上一级」按钮随栈深出现；切级为透明度渐变（`prefers-reduced-motion` 关闭）；连续快速下钻按最新请求结算（旧响应丢弃）。对外派发 `oas-region-click`（detail 附 `level` 层级索引，内部事件被拦截转发、宿主只收一次）——宿主据此注入下一层数值。

宿主监听 `oas-region-click` 请用默认冒泡阶段；捕获阶段（`addEventListener(..., true)`）会在 `stopPropagation` 之前先收到内层原始事件，与 re-dispatch 合计双收。

<DemoBlock title="省级 → 市级下钻（点击省份换级，面包屑回跳）" :script="drillScript">
  <div style="width: 100%">
    <oas-map-drill id="map-drill" aria-label="广东省市级下钻示例" onoas-region-click="message.info('层级 ' + event.detail.level + '：' + (event.detail.key ?? '根层'))"></oas-map-drill>
  </div>
</DemoBlock>

## 气泡标注层（oas-map-points）

气泡标注层元素：与目标 `<oas-map>` 放进同一 `position: relative` 容器，经 `map` property 指向地图；监听其 `oas-map-render` 事件用 `project` 把经纬度点位定位到当前渲染帧（数据换新 / 容器缩放自动跟随）。独立子路径按需引入（`@oas-ui/ui/data/map/points`）。

`points` property 注入 `{ lon, lat, value?, label? }[]`：气泡大小按 value 线性（6–18px），无 value 统一中档；填充色与地图色阶同一表达式族（token 蓝系 `color-mix`，暗色自动跟随，`colors` 可覆盖端点）。覆盖层自身不拦截指针（点击 / 悬停穿透到地图区域），仅气泡可交互；`label` 承载气泡可访问名与原生 `title` 提示；`prefers-reduced-motion` 关入场动画、`forced-colors` 系统色轮廓。

<DemoBlock title="主要城市点位（value 映射气泡大小，悬停看数值）" :script="pointsScript">
  <div style="position: relative; width: 100%">
    <oas-map id="map-points-base" aria-label="全国底图（城市点位演示）"></oas-map>
    <oas-map-points id="map-points" aria-label="主要城市示例点位"></oas-map-points>
  </div>
</DemoBlock>

## 投影选项（projection）

默认 Web 墨卡托（保形等比圆柱，纬度夹取 ±85.05° 防极点发散）。`projection` 属性按名切换注册过的投影：`import '@oas-ui/ui/data/map/projections'` 即注册 `equirectangular`（等矩形，高纬不拉伸）与 `natural-earth`（Natural Earth 伪圆柱）两个内置世界投影；未注册的投影名 dev 告警一次并回落墨卡托，切换属性即时重绘（同一份数据直接对比观感）。高纬失真对照：墨卡托下高纬面积显著拉伸（俄罗斯 / 加拿大 / 格陵兰观感巨大），natural-earth 的纬线随纬度升高收缩、面积比例更接近真实；等矩形则为纯线性映射（本页省级小范围数据下三者差异可忽略，世界尺度差异明显）。也可用子路径导出的 `registerMapProjection` 注册自定义投影（同名覆盖）。

<DemoBlock title="投影切换（同一份世界数据：墨卡托 ↔ Natural Earth）" :script="projectionScript">
  <div style="width: 100%">
    <oas-segmented id="map-projection-switch" value="natural-earth" options='[{"label":"墨卡托（默认）","value":"mercator"},{"label":"Natural Earth","value":"natural-earth"}]' style="margin-bottom:var(--oas-space-2)"></oas-segmented>
    <oas-map id="map-projection" aria-label="投影切换演示（世界人口量级示例数据）"></oas-map>
  </div>
</DemoBlock>

## TopoJSON 输入（topoToGeo）

边界数据也可以是 TopoJSON（拓扑编码、公共弧段共享，同源数据比 GeoJSON 更小）：`import { topoToGeo } from '@oas-ui/ui/data/map/topojson'` 把 Topology 解码为 GeoJSON FeatureCollection 再注入 `geojson`。支持量化 `transform` 反解 + `arcs` delta 解码、负索引弧段反向拼接、Polygon / MultiPolygon（含洞环）与 `properties` 透传；Point / LineString 等非面要素几何跳过并 dev 告警一次，非法输入返回 null（均不抛错，与组件容错同口径）。下方演示 fetch world-atlas **countries-110m**（数据来源 Natural Earth 110m 系；fixture 已做反子午线拆分——组件坐标直出 px 无球面裁剪，跨 ±180° 的环会渲染成横贯全图的水平色带——并按**完整中国区划口径**处理中国边界，与上方世界图 fixture 同口径）→ `topoToGeo` → 注入渲染 176 国家面，`values` 注入后 27 国按人口量级着色（`properties.name` 直配，未注入走无数据底色）。

<DemoBlock title="世界地图（TopoJSON：world-atlas countries-110m）" :script="topoScript">
  <div style="width: 100%">
    <oas-map id="map-topo" aria-label="TopoJSON 世界地图演示（Natural Earth 110m）"></oas-map>
  </div>
</DemoBlock>

## 插图小窗（insets）

印刷地图的 inset 惯例：主视口尺度下过小的区域仅剩亚像素不可见时，在主图旁开小窗、对指定经纬度区域**独立投影放大渲染**。`insets` property（最多 2 窗）：每项 `{ region, position?, width?, label? }`——`region` 为十进制度矩形 `{ lonMin, latMin, lonMax, latMax }`，`position` 为窗在主图区内的角位（缺省 `bottom-right`，四角可选），`width` 为窗内容宽 px（缺省主图宽 30%），`label` 为窗顶标签。每窗用同一 geojson/values 建独立投影帧，区域外要素不渲染；主图上同步绘制该区域的虚线指示框（token 虚线）；小窗内区域**全交互**（悬停高亮 / title / 点击，点击 `oas-region-click` 的 detail 附 `inset: true` 与 `insetIndex` 窗序号）；非法项跳过并 dev 告警一次。下方演示右下角小窗放大低纬环带区域（与上方世界图同一份数据与数值）——该环带在世界视口下宽度不足 1px，窗内放大后悬停 / 点击均可达。

<DemoBlock title="插图小窗（inset：右下角放大低纬环带）" :script="insetScript">
  <div style="width: 100%">
    <oas-map id="map-inset" aria-label="世界地图插图小窗演示（右下角低纬环带放大）"></oas-map>
  </div>
</DemoBlock>

## 边界

- 只做分区着色（choropleth）本体的基础链：不做瓦片 / 交互底图（依赖外部运行时与瓦片服务，归配方与模板层）；不做地名智能避让标注（气泡层的 `label` 为点位标注，不做连线 / 引导线 / 防重叠布局）。
- 不内置任何区划边界数据——数据鲜度与体积由宿主负责（demo 数据仅为示例）。
- 钻取编排（`oas-map-drill`）与气泡标注层（`oas-map-points`）为独立子路径：按需 `import`，基础链 `@oas-ui/ui/data/map` 永不携带其字节；多级下钻的逐级数据源、下钻后数值语义由宿主契约决定（组件只编排层级栈与面包屑）。
- 投影默认 Web 墨卡托（等比缩放保形）；`projection` 属性可切换注册过的投影（projections 子路径内置等矩形 / Natural Earth，未注册名 devWarn 一次回落墨卡托；自定义投影经 `registerMapProjection` 注册）。
- `insets` 最多 2 窗，非法项（region 非法 / position / width / label 类型错）跳过并 devWarn 一次；多窗同角位会重叠（宿主为各窗选不同角位）；区域与任何要素都不相交时渲染空窗（海洋区域属正常语义）；窗内坐标系与主图独立，`project()` 只对主图帧负责（小窗定位无公共投影方法）。
- TopoJSON 输入经 `topoToGeo`（topojson 子路径）解码为 FeatureCollection 后注入，组件本体不解析 TopoJSON。
- 只收 `type: 'FeatureCollection'` 且 geometry 为 Polygon / MultiPolygon 的面要素；点 / 线要素被忽略。
- 区域内任一环坐标非法 → 该环整环跳过（形状完整性优先，与主流 geo 渲染同口径）；要素缺失 `region-key` 字段按无数据处理。
- 输入容错：非法 `geojson` / `values` / `colors` 均 devWarn 一次 + 回退渲染，不抛错。
- `values` 的非有限数值（NaN / Infinity）按无数据参与着色。
- 图例仅展示数值域（min–max / 分级区间），不承载分类图例（多系列分类请用图表族）。
- 缺省配色只用 CSS 变量 token（含暗色变体）：色阶 = `color-mix(底色 → 主色)` 表达式，暗色 / 高对比自动跟随，无裸色值。唯一例外是显式注入的 `colors` property 端点——按调用方给的颜色原样进入同一 `color-mix()` 表达式（hex / rgb / var 均可，宿主自管其对比度）；缺省 / 非法时回落 token 蓝系渐变。

<script setup>
import { onMounted } from 'vue'

// 「查看代码」用的完整示例代码（script prop）：property 注入与事件消费一眼可见。
// 展示代码统一用 whenTagDefined 升级守卫（未升级元素上写 property 会遮蔽 setter，数据静默丢失）
const continuousScript = `whenTagDefined('oas-map', () => {
  const el = document.getElementById('map-continuous')
  el.geojson = featureCollection          // FeatureCollection（Polygon / MultiPolygon 面要素）
  el.values = {                           // 区域键 → 数值（未覆盖的区域走中性底色）
    北京市: 128,
    广东省: 96,
    江苏省: 88,
    /* ... */
  }
  el.addEventListener('oas-region-click', (e) => {
    const { key, properties, value } = e.detail   // 钻取编排入口
  })
})`

const binsScript = `whenTagDefined('oas-map', () => {
  const el = document.getElementById('map-bins')
  el.setAttribute('bins', '5')            // 2–12 整数；缺省/非法 = 连续色阶
  el.geojson = featureCollection
  el.values = demoValues                  // 同一份 values，等宽分箱后每档同色
})`

const adcodeScript = `whenTagDefined('oas-map', () => {
  const el = document.getElementById('map-adcode')
  el.geojson = featureCollection          // region-key="adcode"（见元素属性）：values 键改用行政编码
  el.values = { 110000: 128, 440000: 118, 320000: 88, 510000: 68, 650000: 24 }
})`

const noDataScript = `whenTagDefined('oas-map', () => {
  const el = document.getElementById('map-nodata')
  el.geojson = featureCollection          // 只注入边界不注入数值 → 纯底图
  // 空 values / 非法 geojson 同样容错不抛错（dev 告警一次）
})`

const worldScript = `whenTagDefined('oas-map', () => {
  const el = document.getElementById('map-world')
  el.geojson = worldFeatureCollection     // 世界国界（Natural Earth 110m 抽稀，中国国界为 DataV 区划数据，运行时 fetch）
  el.values = worldValues                 // 国家名 → 人口（百万人）；未覆盖国家走无数据底色
})`

const projectionScript = `whenTagDefined('oas-map', async () => {
  // 投影选项是独立子路径：import 即注册 equirectangular / natural-earth（等注册落地后再切属性）
  await import('@oas-ui/ui/data/map/projections')
  const el = document.getElementById('map-projection')
  el.geojson = worldFeatureCollection     // 同一份世界数据，projection 属性切换投影
  el.values = worldValues
  el.setAttribute('projection', 'natural-earth') // 未注册名会回落墨卡托（dev 告警一次）
  // 切换开关：oas-change → projection 属性（切换即时重绘）
  document.getElementById('map-projection-switch')?.addEventListener('oas-change', (e) => {
    el.setAttribute('projection', e.detail?.value ?? 'mercator')
  })
})`

const topoScript = `whenTagDefined('oas-map', async () => {
  // TopoJSON 输入是独立子路径：topoToGeo 解码后再注入（本页已在顶部动态 import）
  const { topoToGeo } = await import('@oas-ui/ui/data/map/topojson')
  const el = document.getElementById('map-topo')
  const res = await fetch('/demo/world-110m.json')   // world-atlas countries-110m（Natural Earth 110m 系）
  el.geojson = res.ok ? topoToGeo(await res.json()) : null
  el.values = worldValues                            // 国家名 → 人口（百万人）；properties.name 直配
})`

const insetScript = `whenTagDefined('oas-map', () => {
  const el = document.getElementById('map-inset')
  el.geojson = worldFeatureCollection     // 世界国界（与上方世界图同一份数据源，运行时 fetch）
  el.values = worldValues                 // 同一套人口量级示例数值
  el.insets = [                           // 插图小窗：主图右下角独立放大指定区域
    {
      region: { lonMin: 106, latMin: 2, lonMax: 122, latMax: 24 },  // 低纬环带区域
      position: 'bottom-right',            // 缺省即 bottom-right（四角可选）
      label: '南部放大',
    },
  ]
  // 小窗内区域同样派发 oas-region-click：detail 附 inset: true 与 insetIndex（窗序号）
  el.addEventListener('oas-region-click', (e) => {
    if (e.detail.inset) message.info('小窗点击：' + (e.detail.key ?? '未命名区域') + '（窗 ' + e.detail.insetIndex + '）')
  })
})`

const drillScript = `whenTagDefined('oas-map-drill', async () => {
  // 钻取编排是独立子路径：按需引入（本页已在顶部 import '@oas-ui/ui/data/map/drill'）
  const el = document.getElementById('map-drill')
  // 根层：全国省级边界 + 根层数值
  el.geojson = featureCollection
  el.values = demoValues
  // 下一级数据源钩子（必填，宿主职权）：点击「广东省」→ 返回广东市级 GeoJSON；
  // 其余省份返回 null（保持现状，演示失败路径）
  el.loadLevel = async (key) => {
    if (key !== '广东省') return null
    const res = await fetch('/demo/guangdong-simplified.json')
    return res.ok ? res.json() : null
  }
  // 换级完成后宿主注入下一层数值（detail.level = 新层级索引；此处为演示数据）
  el.addEventListener('oas-region-click', (e) => {
    if (e.detail.level === 1) {
      el.values = { 广州市: 118, 深圳市: 96, 东莞市: 52, 佛山市: 44, 湛江市: 18 }
    }
  })
})`

const pointsScript = `whenTagDefined('oas-map-points', () => {
  // 气泡标注层是独立子路径：按需引入（本页已在顶部 import '@oas-ui/ui/data/map/points'）
  const layer = document.getElementById('map-points')
  layer.map = document.getElementById('map-points-base')
  // value = 常住人口量级（万人，约 2023 年量级取整的原创演示数据，非精确统计）
  layer.points = [
    { lon: 116.41, lat: 39.90, value: 2180, label: '北京' },
    { lon: 121.47, lat: 31.23, value: 2480, label: '上海' },
    { lon: 113.26, lat: 23.13, value: 1870, label: '广州' },
    { lon: 114.06, lat: 22.55, value: 1780, label: '深圳' },
    { lon: 104.07, lat: 30.57, value: 2140, label: '成都' },
    { lon: 114.31, lat: 30.59, value: 1370, label: '武汉' },
    { lon: 108.94, lat: 34.34, value: 1300, label: '西安' },
    { lon: 126.64, lat: 45.75, value: 980, label: '哈尔滨' },
    { lon: 87.62, lat: 43.79, value: 410, label: '乌鲁木齐' },
    { lon: 91.11, lat: 29.65, value: 90, label: '拉萨' },
  ]
})`

onMounted(async () => {
  const { message } = await import('@oas-ui/ui')
  window.message = message
  // 二批子路径按需引入：钻取编排与气泡标注层不进全量入口（tree-shaking 边界即批次边界）
  void import('@oas-ui/ui/data/map/drill')
  void import('@oas-ui/ui/data/map/points')
  // 三批子路径按需引入：世界投影选项（import 即注册内置投影）与 TopoJSON 解码
  void import('@oas-ui/ui/data/map/projections')
  void import('@oas-ui/ui/data/map/topojson')
  // 中国省界 + 世界国界两份数据喂四个 demo（运行时 fetch，不进 bundle）
  let fc
  try {
    fc = await (await fetch('/demo/china-simplified.json')).json()
  } catch {
    return
  }
  let worldFc
  try {
    worldFc = await (await fetch('/demo/world-simplified.json')).json()
  } catch {
    worldFc = null
  }
  // 演示数值（原创示例，非真实统计）：覆盖全部 34 个省级区域；
  // 另有无名地理要素（fixture 中 name 为空）不赋值，渲染为无数据底色
  const demoValues = {
    北京市: 128, 天津市: 62, 河北省: 54, 内蒙古自治区: 38, 辽宁省: 47,
    吉林省: 29, 黑龙江省: 25, 上海市: 96, 江苏省: 88, 浙江省: 82,
    安徽省: 51, 福建省: 60, 台湾省: 42, 江西省: 36, 山东省: 74,
    河南省: 66, 湖北省: 58, 湖南省: 52, 广东省: 118, 香港特别行政区: 20,
    澳门特别行政区: 6, 广西壮族自治区: 34, 海南省: 22, 重庆市: 44, 四川省: 68,
    贵州省: 28, 云南省: 32, 西藏自治区: 8, 陕西省: 46, 甘肃省: 18,
    青海省: 12, 宁夏回族自治区: 14, 山西省: 16, 新疆维吾尔自治区: 24,
  }
  // 世界人口量级示例数据（约 2023 年量级取整，单位：百万人，非精确统计）。
  // 刚果（民）/坦桑尼亚保留 world-simplified 长名拼写、并列 Natural Earth 110m 短名拼写
  // （TopoJSON 世界图用短名）——同一国家双拼写指向同一数值，未匹配键被组件忽略
  const worldValues = {
    China: 1410, India: 1430, 'United States of America': 340, Indonesia: 280,
    Brazil: 220, Nigeria: 220, Pakistan: 240, Russia: 144, Japan: 124, Mexico: 130, Ethiopia: 126,
    Philippines: 120, Egypt: 112, 'Democratic Republic of the Congo': 100, 'Dem. Rep. Congo': 100, Vietnam: 100,
    Iran: 90, Turkey: 85, Germany: 84, Thailand: 72, 'United Kingdom': 68, France: 68,
    'United Republic of Tanzania': 65, Tanzania: 65, 'South Africa': 60, Kenya: 55, Myanmar: 55,
    Colombia: 52, 'South Korea': 52,
  }
  // region-key="adcode" 演示数值（行政编码键控，五省示例，其余省份自然落无数据底色）
  const adcodeValues = { 110000: 128, 440000: 118, 320000: 88, 510000: 68, 650000: 24 }
  const bind = (id, setup) => {
    const el = document.getElementById(id)
    if (!el) return
    el.geojson = fc
    setup?.(el)
  }
  bind('map-continuous', (el) => {
    el.values = demoValues
  })
  bind('map-bins', (el) => {
    el.setAttribute('bins', '5')
    el.values = demoValues
  })
  bind('map-nodata')
  // —— region-key="adcode" 演示（行政编码键控）：同一份省界，values 换 adcode 键 ——
  bind('map-adcode', (el) => {
    el.values = adcodeValues
  })
  const worldEl = document.getElementById('map-world')
  if (worldEl && worldFc) {
    worldEl.geojson = worldFc
    worldEl.values = worldValues             // 未注入国家自然落无数据灰底
  }
  // —— 投影切换 demo（projection 属性）：与世界 demo 同数据，开关切属性即时重绘 ——
  const projEl = document.getElementById('map-projection')
  const projSwitch = document.getElementById('map-projection-switch')
  if (projEl && worldFc) {
    customElements.whenDefined('oas-map').then(async () => {
      // 注册先行：等 projections 子路径落地后再设投影属性（未注册名会回落墨卡托）
      await import('@oas-ui/ui/data/map/projections')
      projEl.geojson = worldFc
      projEl.values = worldValues
      // 缺省进 Natural Earth（与墨卡托 demo 对照观感）；开关回切即时重绘
      projEl.setAttribute('projection', 'natural-earth')
      projSwitch?.addEventListener('oas-change', (e) => {
        projEl.setAttribute('projection', e.detail?.value ?? 'mercator')
      })
    })
  }
  // —— TopoJSON demo：fetch world-atlas countries-110m → topoToGeo → 注入（含 values 着色）——
  const topoEl = document.getElementById('map-topo')
  if (topoEl) {
    customElements.whenDefined('oas-map').then(async () => {
      try {
        const [{ topoToGeo }, res] = await Promise.all([import('@oas-ui/ui/data/map/topojson'), fetch('/demo/world-110m.json')])
        topoEl.geojson = res.ok ? topoToGeo(await res.json()) : null
        topoEl.values = worldValues          // 国家名 → 人口；properties.name 直配（27 国着色）
      } catch {
        topoEl.geojson = null               // demo 数据加载失败 → 组件空态占位
      }
    })
  }
  // —— 插图小窗 demo（insets property）：世界图 + 右下角低纬环带放大窗，同展示代码口径 ——
  const insetEl = document.getElementById('map-inset')
  if (insetEl && worldFc) {
    customElements.whenDefined('oas-map').then(() => {
      insetEl.geojson = worldFc
      insetEl.values = worldValues
      insetEl.insets = [
        { region: { lonMin: 106, latMin: 2, lonMax: 122, latMax: 24 }, position: 'bottom-right', label: '南部放大' },
      ]
    })
  }
  // —— 钻取编排 demo（oas-map-drill）：等定义后注入，同展示代码口径 ——
  const drillEl = document.getElementById('map-drill')
  if (drillEl) {
    customElements.whenDefined('oas-map-drill').then(() => {
      drillEl.geojson = fc
      drillEl.values = demoValues
      drillEl.loadLevel = async (key) => {
        if (key !== '广东省') return null    // 其余省份无下一级演示数据 → 保持现状
        const res = await fetch('/demo/guangdong-simplified.json')
        return res.ok ? res.json() : null
      }
      drillEl.addEventListener('oas-region-click', (e) => {
        if (e.detail.level === 1) {
          drillEl.values = { 广州市: 118, 深圳市: 96, 东莞市: 52, 佛山市: 44, 湛江市: 18 }
        }
      })
    })
  }
  // —— 气泡标注层 demo（oas-map-points）：底图 + 覆盖层同容器 ——
  const pointsLayer = document.getElementById('map-points')
  const pointsBase = document.getElementById('map-points-base')
  if (pointsLayer && pointsBase) {
    customElements.whenDefined('oas-map-points').then(() => {
      pointsBase.geojson = fc
      pointsLayer.map = pointsBase
      // value = 常住人口量级（万人，约 2023 年量级取整的原创演示数据，非精确统计）
      pointsLayer.points = [
        { lon: 116.41, lat: 39.9, value: 2180, label: '北京' },
        { lon: 121.47, lat: 31.23, value: 2480, label: '上海' },
        { lon: 113.26, lat: 23.13, value: 1870, label: '广州' },
        { lon: 114.06, lat: 22.55, value: 1780, label: '深圳' },
        { lon: 104.07, lat: 30.57, value: 2140, label: '成都' },
        { lon: 114.31, lat: 30.59, value: 1370, label: '武汉' },
        { lon: 108.94, lat: 34.34, value: 1300, label: '西安' },
        { lon: 126.64, lat: 45.75, value: 980, label: '哈尔滨' },
        { lon: 87.62, lat: 43.79, value: 410, label: '乌鲁木齐' },
        { lon: 91.11, lat: 29.65, value: 90, label: '拉萨' },
      ]
    })
  }
})
</script>

## API

### oas-map

#### 属性

| 属性 | 说明 | 类型 | 默认值 |
| --- | --- | --- | --- |
| `aria-label` | 地图描述（缺省走 locale「数据地图」） | — | — |
| `bins` | 分级段数：2–12 整数切换分级配色（数值等宽分箱、每档代表色，图例换档位色块 + 区间标签）；缺省 / 非法值 = 连续色阶 | — | — |
| `geojson` | 区划边界数据：GeoJSON FeatureCollection（只收 `type: "FeatureCollection"` 且 geometry 为 Polygon / MultiPolygon 的面要素，边界数据由宿主注入、组件不内置任何区划数据）。JSON attribute 声明式通道：attribute 赋 JSON 文本，property 赋值单向反射到 attribute（保留原引用语义）；非法 JSON / 非法结构 devWarn 一次并渲染空态占位，不抛错。赋值即重绘 | `GeoFeatureCollection \| null` | — |
| `insets` | 插图小窗配置：`MapInsetConfig[]`（最多 2 窗），每项 `{ region, position?, width?, label? }`——`region` 为十进制度经纬度矩形 `{ lonMin, latMin, lonMax, latMax }`（min < max，经度 ±180 / 纬度 ±90 内）；`position` 为窗在主图区内的角位（`bottom-right` / `bottom-left` / `top-right` / `top-left`，缺省 `bottom-right`）；`width` 为窗内容宽 px（缺省主图渲染宽 30%，超主图宽截断）；`label` 为窗顶标签（缺省 / 空白不渲染）。JSON attribute 声明式通道：attribute 赋 JSON 文本，property 赋值单向反射到 attribute。每窗对 `region` 用同一 geojson/values 独立投影放大渲染（印刷地图 inset 惯例），区域外要素不渲染，主图同步绘制虚线指示框；非法项跳过并 devWarn 一次（同一配置帧不重复告警）。赋值即重绘 | `MapInsetConfig[] \| null` | — |
| `legend` | 色阶图例开关（默认开）：连续模式为渐变条 + 两端数值，bins 模式为档位色块 + 区间标签；`"false"` 关闭 | `string` | `true` |
| `locale` | 数值格式化的生效 locale（自身属性 > config-provider > 全局 locale，非法标签安全回落不抛错）。`<title>` 与图例数值的千分位 / 小数分隔符形态随之；运行时切换属性或全局 locale 均即时重绘 | — | — |
| `projection` | 投影名（默认 `mercator` = 内置 Web 墨卡托）：`import '@oas-ui/ui/data/map/projections'` 即注册 `equirectangular`（等矩形）与 `natural-earth`（Natural Earth 伪圆柱）两个内置世界投影后按名切换；未注册名 dev 告警一次并回落墨卡托；切换属性即时重绘（同一份数据直接对比观感）。自定义投影用子路径导出的 `registerMapProjection` 注册（同名覆盖） | `string` | `mercator` |
| `region-key` | 区域键字段名：取要素 `properties` 的哪个字段作为数值匹配键（默认 `name`，可指 `adcode` 等要素属性；属性值缺失的要素按无数据参与） | `string` | `name` |
| `values` | 数值映射：`Record<区域键, number>`（键与 `region-key` 字段值字符串化匹配；非有限数值按无数据参与）。JSON attribute 声明式通道：attribute 赋 JSON 文本，property 赋值单向反射到 attribute（保留原引用——组合件以引用同一性判定未变更）；空对象 / 非对象输入 = 全部区域无数据底色，不抛错。赋值即重绘 | `MapValues \| null` | — |

#### Property（JS property；是否写回 attribute 见各行说明）

| Property | 说明 | 类型 | 默认值 |
| --- | --- | --- | --- |
| `colors` | 渐变端点覆盖：`[from, to]` 非空字符串二元数组，原样进 CSS `color-mix()` 表达式（hex / rgb / CSS 变量均可，浏览器按当前主题求值）；缺省 / 非法走 token 蓝系渐变（底色 → 主色）。赋值即重绘 | `[string, string] \| null` | — |
| `geojson` | 区划边界数据：GeoJSON FeatureCollection（只收 `type: "FeatureCollection"` 且 geometry 为 Polygon / MultiPolygon 的面要素，边界数据由宿主注入、组件不内置任何区划数据）。JSON attribute 声明式通道：attribute 赋 JSON 文本，property 赋值单向反射到 attribute（保留原引用语义）；非法 JSON / 非法结构 devWarn 一次并渲染空态占位，不抛错。赋值即重绘 | `GeoFeatureCollection \| null` | — |
| `insets` | 插图小窗配置：`MapInsetConfig[]`（最多 2 窗），每项 `{ region, position?, width?, label? }`——`region` 为十进制度经纬度矩形 `{ lonMin, latMin, lonMax, latMax }`（min < max，经度 ±180 / 纬度 ±90 内）；`position` 为窗在主图区内的角位（`bottom-right` / `bottom-left` / `top-right` / `top-left`，缺省 `bottom-right`）；`width` 为窗内容宽 px（缺省主图渲染宽 30%，超主图宽截断）；`label` 为窗顶标签（缺省 / 空白不渲染）。JSON attribute 声明式通道：attribute 赋 JSON 文本，property 赋值单向反射到 attribute。每窗对 `region` 用同一 geojson/values 独立投影放大渲染（印刷地图 inset 惯例），区域外要素不渲染，主图同步绘制虚线指示框；非法项跳过并 devWarn 一次（同一配置帧不重复告警）。赋值即重绘 | `MapInsetConfig[] \| null` | — |
| `values` | 数值映射：`Record<区域键, number>`（键与 `region-key` 字段值字符串化匹配；非有限数值按无数据参与）。JSON attribute 声明式通道：attribute 赋 JSON 文本，property 赋值单向反射到 attribute（保留原引用——组合件以引用同一性判定未变更）；空对象 / 非对象输入 = 全部区域无数据底色，不抛错。赋值即重绘 | `MapValues \| null` | — |

#### 方法

| 方法 | 签名 | 说明 |
| --- | --- | --- |
| `project` | `project(lon: number, lat: number): { x: number; y: number } \| null` | 当前渲染帧的经纬度 → svg 像素坐标。返回坐标与最近一次渲染的 path 同帧同精度（数据换新 / 容器 resize 重绘后自动跟随新帧）；未渲染 / 空态帧 / 非有限经纬度返回 null。超界纬度分投影口径：内置墨卡托夹到 ±85.05° 后仍返回坐标（与渲染一致）；equirectangular / natural-earth 及自定义 raw 按各自定义计算、组件不做钳制（超出 ±90° 属非法数据）；raw 返回 null 时对有限经纬度同样返回 null。配合 `oas-map-render` 事件供气泡 / 打点等覆盖层批量重定位 |

#### 事件

| 事件 | 说明 |
| --- | --- |
| `oas-map-render` | 每次有效渲染帧后派发（bubbles + composed），`detail: { svgWidth, svgHeight, project }`（当前帧尺寸与绑定帧的投影函数，project 为组件公共 `project()` 同帧引用）；空态帧（非法 / 退化 geojson）不派发；气泡 / 打点等覆盖层监听本事件用 project 重定位 |
| `oas-region-click` | 点击区域派发，`detail: { key, properties, value }`（区域键 / 原始 feature.properties / 数值，无数据 value 为 null）；点击发生在插图小窗内时另附 `inset: true` 与 `insetIndex`（窗序号，0 起）；钻取编排由宿主消费 |

### oas-map-drill

#### 属性

| 属性 | 说明 | 类型 | 默认值 |
| --- | --- | --- | --- |
| `aria-label` | 地图描述（透传内部地图的 aria-label；缺省走 locale「数据地图」） | — | — |
| `bins` | 透传内部地图：分级段数（2–12 整数切换分级配色；缺省 / 非法值 = 连续色阶） | — | — |
| `legend` | 透传内部地图：色阶图例开关（默认开；`"false"` 关闭） | — | — |
| `locale` | 透传内部地图：数值格式化的生效 locale（自身属性 > config-provider > 全局 locale，非法标签安全回落） | — | — |
| `region-key` | 透传内部地图：区域键字段名（默认 `name`，可指 `adcode` 等要素属性） | — | — |

#### Property（JS property；是否写回 attribute 见各行说明）

| Property | 说明 | 类型 | 默认值 |
| --- | --- | --- | --- |
| `colors` | 渐变端点覆盖：`[from, to]` 非空字符串二元数组（透传内部地图）。缺省 / 非法走 token 蓝系渐变。赋值即重绘 | `[string, string] \| null` | — |
| `geojson` | 根层区划边界数据：GeoJSON FeatureCollection（只收 Polygon / MultiPolygon 面要素，归一口径与 oas-map 一致）。赋值即重建层级栈回根层（钻取状态随之重置） | `GeoFeatureCollection \| null` | — |
| `loadLevel` | 下一级数据源钩子（必填，宿主职权）：`(key, properties) => Promise<FeatureCollection \| null>`；成功返回下一级 FeatureCollection（换级），null / 抛错保持现状并 devWarn。缺失时点击仅 devWarn 一次，不换级、不派发 | `MapLoadLevel \| null` | — |
| `values` | 当前层数值映射：`Record<区域键, number>`（转发内部地图与栈顶条目）。下钻换级时组件重置为 null，宿主在 `oas-region-click`（level = 新层级）后注入下一层数值；面包屑回跳恢复该层缓存值。空对象 / 非对象输入 = 全部区域无数据 | `MapValues \| null` | — |

#### 事件

| 事件 | 说明 |
| --- | --- |
| `oas-region-click` | 点击区域派发（内部地图事件在 shadow 内被拦截统一转发，宿主只收一次，`detail: { key, properties, value, level }`；level = 结算时层级索引，0 = 根层）。下钻成功在换级完成后派发（level = 新层级，宿主据此注入下一层 values）；失败 / null / 抛错保持现状并派发（level = 原层级）。面包屑回跳不派发（缓存自恢复） |

### oas-map-points

#### 属性

| 属性 | 说明 | 类型 | 默认值 |
| --- | --- | --- | --- |
| `aria-label` | 覆盖层可访问名（宿主显式命名；缺省不占名——标注层是地图的辅助层，不与地图争可访问名） | — | — |

#### Property（JS property；是否写回 attribute 见各行说明）

| Property | 说明 | 类型 | 默认值 |
| --- | --- | --- | --- |
| `colors` | 渐变端点覆盖：`[from, to]` 非空字符串二元数组（与地图色阶同一表达式族）。缺省 / 非法走 token 蓝系渐变。赋值即重绘 | `[string, string] \| null` | — |
| `map` | 目标地图元素：与气泡层放进同一 relative 容器的 `<oas-map>` 引用（property 通道）。绑定后监听其 `oas-map-render` 重定位气泡；赋值时目标已渲染帧立即定位。换绑解绑旧监听；非元素输入 devWarn + 空态 | `OASMap \| null` | — |
| `points` | 气泡点位数组：`{ lon, lat, value?, label? }[]`（经纬度十进制度）。value 参与半径 6–18px 线性映射与色档，无 value 统一中档；label 作气泡可访问名与原生 `title` 提示。非法项（lon/lat 非有限 / 非对象）逐项剔除并 devWarn 一次；非数组按空态渲染。赋值即重排 | `MapPoint[] \| null` | `[]` |
