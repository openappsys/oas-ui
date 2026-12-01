// 包入口是 CSS 的包需要这层声明——仅供 scripts/check-md-code.mjs 使用。
//
// `@oas-ui/theme` 的 exports 把 "." 映射到 ./index.css（设计 token / 主题样式），
// 文档里的 `import '@oas-ui/theme'` 是纯副作用导入，由 bundler 处理；TypeScript 侧
// 找不到声明文件会报 TS2882「side-effect import 没有类型声明」。空模块声明即解开。
//
// 维护：若 theme 包将来为 JS 入口补上 .d.ts（或在 exports 里声明 types），删掉本文件，
// 让真声明生效——ambient 声明会盖过包内类型，别让它悄悄取代真实的类型检查。
declare module '@oas-ui/theme' {}

// 可选入口：静态站点「未升级态退化壳」（纯 CSS，同 index.css 口径）
declare module '@oas-ui/theme/fallback.css' {}
