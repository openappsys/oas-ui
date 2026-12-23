---
description: 分区着色数据地图（choropleth，自研纯 SVG 渲染零第三方依赖），区划 GeoJSON 与数值序列全部宿主注入；连续色阶缺省、bins 分级切换、无数据中性底色、点击钻取事件。
---

# Map 数据地图

分区着色数据地图（choropleth）。自研纯 SVG 渲染、零第三方依赖，与图表同族的 token 配色与暗色适配；**区划边界数据与业务数值全部宿主注入**（组件不内置任何区划数据），墨卡托投影按数据包围盒等比适配。悬停高亮 + 每区域原生 `<title>`（区域名 + 数值）；点击派发 `oas-region-click`（钻取编排由宿主消费）；`prefers-reduced-motion` 关动画、`forced-colors` 系统色映射，与图表同口径。

> 本页示例的区划边界数据来自公开 **DataV.GeoAtlas**（中国省级）；世界国界来自 **Natural Earth**（110m，均已抽稀），中国国界采用 **DataV.GeoAtlas** 中国区划数据。页面数值均为**演示数据**，非真实统计。

## 世界地图

同一套缺省能力换世界尺度演示：区域键仍取要素 `properties.name`（此处的键是英文国家名），未注入数值的国家走无数据中性底色。数值为公开人口量级**示例数据**（单位：百万人，约 2023 年量级取整，非精确统计）。注意：墨卡托投影下高纬地区面积有明显拉伸（高纬大国观感尤其失真）；等面积 / Natural Earth 投影选项规划见下文「边界」段。数据源：世界国界 Natural Earth 110m 抽稀，中国国界采用 DataV.GeoAtlas 中国区划数据（与上方省级示例同源）。

<DemoBlock title="世界地图（人口量级示例）" :script="worldScript">
  <div style="width: 100%">
    <oas-map id="map-world" aria-label="世界人口量级分布图" onoas-region-click="message.info('点击：' + (event.detail.key ?? '未命名区域') + (event.detail.value != null ? ' = ' + event.detail.value + ' 百万人' : ''))"></oas-map>
  </div>
</DemoBlock>

## 连续色阶（中国省级）

缺省连续色阶：数值归一后映射 token 蓝系渐变（底色 → 主色，`color-mix()` 表达式，暗色自动跟随）；`values` 未覆盖的区域走中性 token 底色（无数据态的完整演示见下方「无数据回退」块）。

<DemoBlock title="连续色阶（34 省级完整覆盖）" :script="continuousScript">
  <div style="width: 100%">
    <oas-map id="map-continuous" aria-label="各省示例数值分布图" onoas-region-click="message.info('点击：' + (event.detail.key ?? '未命名区域') + (event.detail.value != null ? ' = ' + event.detail.value : ''))"></oas-map>
  </div>
</DemoBlock>

`geojson` / `values` 是 property 通道（结构化数据，JSON attribute 无法表达）：`el.geojson = featureCollection`、`el.values = { 区域键: 数值 }`。区域键由 `region-key` 属性指定（默认 `name`，可指 `adcode` 等要素属性）。

## 分级配色（bins）

`bins` 属性（2–12 整数）切换分级配色：数值按等宽分箱，每档取代表色（同档同色），图例切换为档位色块 + 区间标签。非法值（越界 / 非整数）回退连续色阶。

<DemoBlock title="bins=5 分级配色" :script="binsScript">
  <div style="width: 100%">
    <oas-map id="map-bins" bins="5" aria-label="各省示例数值分级图"></oas-map>
  </div>
</DemoBlock>

## 无数据回退（纯底图）

空 `values` 或数值全部无效时渲染纯底图（全部区域中性色），不报错；非法 GeoJSON 走空态占位（dev 告警一次，不抛错）。

<DemoBlock title="无数据回退（空 values 纯底图）" :script="noDataScript">
  <div style="width: 100%">
    <oas-map id="map-nodata" aria-label="纯底图（无数据）"></oas-map>
  </div>
</DemoBlock>

## 渐变端点覆盖

`colors` property（`[from, to]`）覆盖渐变端点：原样进 CSS `color-mix()` 表达式（hex / rgb / CSS 变量均可，浏览器按当前主题求值），区域填充与图例渐变同步生效。

<!-- 展示代码见下；无独立 DemoBlock（与默认连续色阶同一形态，只换端点） -->

```html
<oas-map id="map" aria-label="自定义端点地图"></oas-map>
```

```ts
const el = document.getElementById('map')
el.geojson = featureCollection
el.values = values
el.colors = ['#e6f4ff', '#0958d9'] // 任意可表达的 CSS 颜色（含 var(--x)）
```

## 边界

- 只做分区着色（choropleth）本体的基础链：不做瓦片 / 交互底图（依赖外部运行时与瓦片服务，归配方与模板层）；不做地名智能避让标注；不做等值线 / 热力插值与 3D。
- 不内置任何区划边界数据——数据鲜度与体积由宿主负责（demo 数据仅为示例）。
- 钻取编排（层级栈 / 面包屑 / 过渡动画）、气泡与标注层为后续批次独立子路径；`oas-region-click` 的 `detail` 已含区域键 / 特征属性 / 数值，宿主可先行编排。
- 投影固定 Web 墨卡托（等比缩放保形）；等矩形 / Natural Earth 等投影选项为后续批次。
- 只收 `type: 'FeatureCollection'` 且 geometry 为 Polygon / MultiPolygon 的面要素；点 / 线要素被忽略。
- 区域内任一环坐标非法 → 该环整环跳过（形状完整性优先，与主流 geo 渲染同口径）；要素缺失 `region-key` 字段按无数据处理。
- 输入容错：非法 `geojson` / `values` / `colors` 均 devWarn 一次 + 回退渲染，不抛错。
- `values` 的非有限数值（NaN / Infinity）按无数据参与着色。
- 图例仅展示数值域（min–max / 分级区间），不承载分类图例（多系列分类请用图表族）。
- 颜色只用 CSS 变量 token（含暗色变体）：色阶 = `color-mix(底色 → 主色)` 表达式，暗色 / 高对比自动跟随，无裸色值。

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

onMounted(async () => {
  const { message } = await import('@oas-ui/ui')
  window.message = message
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
  // 世界人口量级示例数据（约 2023 年量级取整，单位：百万人，非精确统计）
  const worldValues = {
    China: 1410, India: 1430, 'United States of America': 340, Indonesia: 280,
    Brazil: 220, Nigeria: 220, Pakistan: 240, Russia: 144, Japan: 124, Mexico: 130, Ethiopia: 126,
    Philippines: 120, Egypt: 112, 'Democratic Republic of the Congo': 100, Vietnam: 100,
    Iran: 90, Turkey: 85, Germany: 84, Thailand: 72, 'United Kingdom': 68, France: 68,
    'United Republic of Tanzania': 65, 'South Africa': 60, Kenya: 55, Myanmar: 55,
    Colombia: 52, 'South Korea': 52,
  }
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
  const worldEl = document.getElementById('map-world')
  if (worldEl && worldFc) {
    worldEl.geojson = worldFc
    worldEl.values = worldValues             // 未注入国家自然落无数据灰底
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
| `legend` | 色阶图例开关（默认开）：连续模式为渐变条 + 两端数值，bins 模式为档位色块 + 区间标签；`"false"` 关闭 | `string` | `true` |
| `locale` | 数值格式化的生效 locale（自身属性 > config-provider > 全局 locale，非法标签安全回落不抛错）。`<title>` 与图例数值的千分位 / 小数分隔符形态随之；运行时切换属性或全局 locale 均即时重绘 | — | — |
| `region-key` | 区域键字段名：取要素 `properties` 的哪个字段作为数值匹配键（默认 `name`，可指 `adcode` 等要素属性；属性值缺失的要素按无数据参与） | `string` | `name` |

#### Property（JS property；是否写回 attribute 见各行说明）

| Property | 说明 | 类型 | 默认值 |
| --- | --- | --- | --- |
| `colors` | 渐变端点覆盖：`[from, to]` 非空字符串二元数组，原样进 CSS `color-mix()` 表达式（hex / rgb / CSS 变量均可，浏览器按当前主题求值）；缺省 / 非法走 token 蓝系渐变（底色 → 主色）。赋值即重绘 | `[string, string] \| null` | — |
| `geojson` | 区划边界数据：GeoJSON FeatureCollection（只收 geometry 为 Polygon / MultiPolygon 的面要素，点 / 线忽略）。结构化数据无法用 attribute 表达，只有 property 通道；非法输入 devWarn 一次并渲染空态占位，不抛错。赋值即重绘 | `GeoFeatureCollection \| null` | — |
| `values` | 数值映射：`Record<区域键, number>`（键与 `region-key` 字段值字符串化匹配；非有限数值按无数据参与）。空对象 / 非对象输入 = 全部区域无数据底色。赋值即重绘 | `MapValues \| null` | — |

#### 事件

| 事件 | 说明 |
| --- | --- |
| `oas-region-click` | 点击区域派发，`detail: { key, properties, value }`（区域键 / 原始 feature.properties / 数值，无数据 value 为 null）；钻取编排由宿主消费 |
