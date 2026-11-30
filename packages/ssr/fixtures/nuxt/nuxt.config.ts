export default defineNuxtConfig({
  compatibilityDate: '2026-10-30',
  // 官方接入方式：module 负责 Vue isCustomElement（oas-*）+ theme CSS 注入
  // + SSR helper server-only 自动导入 + 客户端组件注册插件（app/plugins 无需手写注册）
  modules: ['@oas-ui/nuxt'],
  oasUi: { theme: true, autoImports: true },
  devtools: { enabled: false },
  // fixture 是独立包（不在根 workspace），禁止 Nuxt 推导到上级 monorepo 根
  telemetry: false,
  typescript: { strict: true },
})
