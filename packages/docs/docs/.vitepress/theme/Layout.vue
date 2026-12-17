<template>
  <DefaultTheme.Layout>
    <!-- 语言提示丸：oas-snackbar 覆盖式浮层（fixed 顶部居中），不推挤布局、无需让位 -->
    <template #layout-top><LangHint /></template>
    <!-- 桌面/移动导航栏分段语言切换（中 / EN，移动端紧凑同款）；汉堡菜单内默认语言入口保留为补充 -->
    <template #nav-bar-content-after><LocaleSwitch /></template>
    <!-- 官网首页（layout: home）专用 slot；非 home 页面这些 slot 不会被渲染 -->
    <template #home-hero-before><HomeHero /></template>
    <template #home-hero-after><HomeUseCases /></template>
    <template #home-features-before><HomeCode /></template>
    <template #home-features-after><HomePerf /><HomeCta /><HomeFooter /></template>
  </DefaultTheme.Layout>
</template>

<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, watch } from 'vue'
import DefaultTheme from 'vitepress/theme'
import { useData, useRoute } from 'vitepress'
import LangHint from './components/LangHint.vue'
import LocaleSwitch from './components/LocaleSwitch.vue'
import HomeHero from './components/HomeHero.vue'
import HomeUseCases from './components/HomeUseCases.vue'
import HomeCode from './components/HomeCode.vue'
import HomePerf from './components/HomePerf.vue'
import HomeCta from './components/HomeCta.vue'
import HomeFooter from './components/HomeFooter.vue'

const { lang, frontmatter } = useData()
const route = useRoute()

// 首页 main 地标（WCAG 1.3.1 地标导航）：VitePress 首页容器 div.VPHome 无 main 地标
// （文档页有 <main class="main">，首页 AX 树 main=0），读屏地标列表缺「主内容」。
// home layout 下给 .VPHome 补 role="main"；SPA 离开首页时移除——不能挂全站常驻的
// #VPContent，否则文档页出现双 main 地标。
function syncHomeMainLandmark(): void {
  if (typeof document === 'undefined') return
  document.querySelectorAll('.VPHome[role]').forEach((el) => el.removeAttribute('role'))
  if (frontmatter.value.layout === 'home') {
    document.querySelector('.VPHome')?.setAttribute('role', 'main')
  }
}

// 内置语言下拉只切路由；这里跟随页面 locale 同步组件内部文案（@oas-ui/i18n）。
// immediate：直接落在 /en/ 深链的首屏也要对齐。
// 持久化（oas-lang）只在用户「显式切换」时写——判据是点击语言入口（.VPNavTranslations，覆盖桌面
// flyout 与移动菜单两种形态；分段切换 LocaleSwitch 与提示条 LangHint 的偏好在各自组件内直写）。
// 落地首屏与 SPA 内的 lang 重算一律不写。仅靠 oldValue === undefined 判定不够：路由/水合
// 重算会以「oldValue 有值」的形式再次触发，满负载下曾把落地页 locale 写回偏好槽（污染后 en 浏览器
// 访问 zh 深链不再跳转，homepage.spec 全量并发实抓），故改为显式点击判据 + 首调守卫双保险。
let userSwitchedLang = false
// 语言包异步装载请求序号：慢网下旧请求晚到时不得覆盖用户随后切回的目标语言（须先于 immediate watch 初始化）
let i18nReqSeq = 0
if (typeof document !== 'undefined') {
  document.addEventListener(
    'click',
    (e) => {
      const el = e.target as Element | null
      if (el?.closest?.('.VPNavTranslations')) userSwitchedLang = true
    },
    true,
  )
}
watch(
  lang,
  (value, oldValue) => {
    void applyI18n(value === 'en' ? 'en' : 'zh-CN')
    if (oldValue === undefined || !userSwitchedLang) return
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('oas-lang', value === 'en' ? 'en' : 'zh')
      }
    } catch {
      // localStorage 不可用（隐私模式等）静默——偏好无法持久化；回访深链跳转失效时回落显式 URL 语言。
    }
  },
  { immediate: true },
)

async function applyI18n(next: 'zh-CN' | 'en'): Promise<void> {
  // SSR 同步渲染不等待异步语言包（默认 zh-CN 切片已随主入口注册），且模块级序号与全局 i18n 状态不应跨请求共享/改写
  if (import.meta.env.SSR) return
  const seq = ++i18nReqSeq
  const { setLocale, registerLocale, getLocaleName } = await import('@oas-ui/i18n')
  if (seq !== i18nReqSeq) return
  // 已处目标语言时早退（在下载语言包 chunk 之前）：默认 zh-CN 切片已随 @oas-ui/i18n 主入口注册，
  // 无需重复拉包与 setLocale 触发全库二次 update()
  if (getLocaleName() === next) return
  const pack =
    next === 'en'
      ? (await import('@oas-ui/i18n/en')).default
      : (await import('@oas-ui/i18n/zh-CN')).default
  if (seq !== i18nReqSeq) return
  registerLocale(pack)
  setLocale(next)
}

// 首页滚动入场：观察 .home-reveal，进入视口时加 .in（尊重 prefers-reduced-motion）
let io: IntersectionObserver | null = null
function observeReveal(): void {
  if (typeof window === 'undefined') return
  if (!io) {
    io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('in')
            io?.unobserve(entry.target)
          }
        }
      },
      { threshold: 0.15, rootMargin: '0px 0px -40px 0px' },
    )
  }
  // SPA 导航回来时同一 observer 复用于新出现的 .home-reveal；已触发 .in 的跳过
  document.querySelectorAll('.home-reveal:not(.in)').forEach((el) => io?.observe(el))
}
onMounted(() => {
  observeReveal()
  syncHomeMainLandmark()
})
// SPA 导航到首页（layout: home）时才出现 .home-reveal：首载若是组件页，onMounted 时
// 查不到这些元素，导航回首页后必须重新 observe，否则中间几屏永远 opacity:0。
// main 地标同步走同一节拍：路由切换后 DOM 已更新再挂/摘 role。
watch(
  () => route.path,
  () => {
    void nextTick(() => {
      observeReveal()
      syncHomeMainLandmark()
    })
  },
)
onBeforeUnmount(() => io?.disconnect())
</script>
