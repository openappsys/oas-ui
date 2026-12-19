/**
 * `@oas-ui/theme` 为纯 CSS token 副作用入口，无运行时 JS 导出。
 *
 * TS 7 起副作用导入必须可解析到模块或类型声明（TS2882），本声明使
 * `import '@oas-ui/theme'` 合法；同时具名导入报 TS2305、默认导入报
 * TS1192，防止消费者误以为存在运行时导出。打包器与 Node 忽略 exports
 * 中的 `types` 条件，仍走 `default` 加载 index.css，运行时行为不变。
 */
export {}
