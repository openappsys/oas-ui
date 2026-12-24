/**
 * map 世界投影选项（独立子路径入口，不进全量入口——批次边界即 tree-shaking 边界）。
 *
 * import 即注册两个内置世界投影（模块级注册表，见 ../map-geometry.ts）：
 * - `equirectangular`：等矩形（Plate Carrée），经纬度线性映射到弧度平面，高纬不拉伸；
 * - `natural-earth`：Natural Earth 伪圆柱（标准多项式定义），纬线随纬度升高收缩，
 *   高纬面积观感远比墨卡托接近真实（世界图对照墨卡托失真的推荐切换项）。
 *
 * 用法：`import '@oas-ui/ui/data/map/projections'` 后 `<oas-map projection="natural-earth">`。
 * 本子路径零组件依赖（纯函数 + 注册表），链上只有 map-geometry 纯函数模块；
 * 宿主也可用导出的 registerMapProjection 注册自定义投影（同名覆盖，与 i18n registerLocale 同口径）。
 */
import { mercatorRaw, registerMapProjection, resolveMapProjection, type MapRawProjection } from '../map-geometry.js'

// mercatorRaw 一并 re-export：宿主误覆盖内置 'mercator' 后可用它恢复
// （registerMapProjection('mercator', mercatorRaw)——见 registerMapProjection JSDoc 的分叉说明）
export { mercatorRaw, registerMapProjection, resolveMapProjection }
export type { MapRawProjection }

const DEG2RAD = Math.PI / 180

/** 等矩形投影：x = λ（弧度线性）、y = φ（弧度线性），高纬不拉伸 */
const equirectangular: MapRawProjection = (lonDeg, latDeg) => ({
  x: lonDeg * DEG2RAD,
  y: latDeg * DEG2RAD,
})

/**
 * Natural Earth 伪圆柱投影（系数取自 Natural Earth 投影标准定义的多项式）：
 * x = λ·(0.870700 − 0.131979·φ² − 0.013791·φ⁴ + 0.003971·φ¹⁰ − 0.001529·φ¹²)
 * y = φ·(1.007226 + 0.015085·φ² − 0.044475·φ⁶ + 0.028874·φ⁸ − 0.005916·φ¹⁰)
 * 其中 λ 为经度弧度、φ 为纬度弧度。数学手算断言见 ./index.test.ts。
 */
const naturalEarth: MapRawProjection = (lonDeg, latDeg) => {
  const lambda = lonDeg * DEG2RAD
  const phi = latDeg * DEG2RAD
  const p2 = phi * phi
  const p4 = p2 * p2
  const p6 = p4 * p2
  const p8 = p4 * p4
  const p10 = p8 * p2
  const p12 = p10 * p2
  return {
    x: lambda * (0.8707 - 0.131979 * p2 - 0.013791 * p4 + 0.003971 * p10 - 0.001529 * p12),
    y: phi * (1.007226 + 0.015085 * p2 - 0.044475 * p6 + 0.028874 * p8 - 0.005916 * p10),
  }
}

registerMapProjection('equirectangular', equirectangular)
registerMapProjection('natural-earth', naturalEarth)
