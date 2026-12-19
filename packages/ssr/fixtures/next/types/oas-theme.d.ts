/**
 * `@oas-ui/theme` 是纯 CSS token 包（exports "." → index.css），无运行时 JS 导出。
 * TS 7 新增 TS2882：副作用导入必须能解析到模块或类型声明（TS 5.x 对不可解析的
 * 副作用导入静默跳过），因此这里以环境模块声明补齐解析。
 * 严格性说明（相对 TS 5.9 基线不放松任何检查）：
 * - 具名导入：`export {}` 声明空具名导出面，任何具名导入即 TS2305 报错；
 * - 默认导入：显式声明 default 类型为 undefined（运行时不存在），任何对该
 *   默认导出的使用即报错——封住 TS 7 环境模块对 default 回退 any 的宽松口径。
 */
declare module '@oas-ui/theme' {
  export {}
  const oasThemeCssDefault: undefined
  export default oasThemeCssDefault
}
