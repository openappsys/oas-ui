<script setup lang="ts">
// 反例固化（issue #2 复核结论）：v-html 承载 DSD 与 Vue 水合本质冲突——
// DSD 模板只在文档解析期被消费；水合时 Vue 按 payload 字符串重设 innerHTML，
// 片段解析不再挂载 DSD → 惰性模板残留、已挂载的 shadow 被丢弃、组件走客户端全量渲染。
// 本页刻意保留「useAsyncData + payload + v-html」写法，e2e 断言上述残留与指纹缺席，
// 证明该路径失去 DSD 意义（功能可由客户端渲染兜底，但 SSR 首屏收益全失）。
// 可行路径见 SSR 指南 Nuxt 节：Nitro 原样 HTML 路由（fixture 的 / 即是）或纯 CSR 模板直写。
const { data: button } = await useAsyncData('vhtml-btn', async () => {
  if (!import.meta.server) return ''
  const { renderOasToString } = await import('@oas-ui/nuxt/ssr')
  return renderOasToString('oas-button', { type: 'primary' }, '反例按钮')
})
</script>

<template>
  <main data-page="vhtml">
    <h1>反例：v-html 承载 DSD</h1>
    <div v-html="button" data-case="vhtml-btn" />
  </main>
</template>
