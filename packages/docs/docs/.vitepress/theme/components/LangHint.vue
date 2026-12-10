<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useData, useRoute } from 'vitepress'

// 语言提示丸（SEO 友好替代自动跳转）：浏览器语言与页面语言明显不匹配时，
// 用 oas-snackbar 浮动提示「本页有另一语言版」。覆盖式浮层不推挤布局，天然零 CLS——
// 旧全宽横条的 predict 类 + --vp-layout-top-height 让位机制已随本次迁移（应用尽用）删除。
// 触发规则——存在明显更合适的另一语言才提示：中文页浏览器语言不含 zh 时提示英文版
//（英文是本站唯一备选，也是国际默认预期）；英文页浏览器语言含 zh 时提示中文版。
// 第三语言用户落地英文页后不再被烦。不提示的人群：已显式保存过偏好（oas-lang）
// 或已关闭过（oas-lang-hint-dismissed）。提示语与按钮文案用目标语言书写
//（用户可能读不懂当前页语言）。
const { lang, site, page } = useData()
const route = useRoute()

const visible = ref(false)
const isEn = computed(() => lang.value.startsWith('en'))

// 提示丸垂直位置：默认 12px（浮在顶栏内部）；**只在居中位置会压到顶栏控件时才下移到顶栏正下方**。
// 为什么不能固定 12px：顶栏高 64px，提示丸（约 343px 宽）居中时 y=12 落在顶栏带内——窄屏
// （实测 ≤~1150）必然压住搜索框 / 导航项（1024 时盖住「设计 Token」左半段，看起来像文字被截断）。
// 为什么也不固定下移：宽屏时顶栏中部是空白带，浮在栏内比压住正文标题更自然。
// 判定用实测矩形（提示丸宽随文案/语言变化）+ 顶栏可交互控件集合，不写死断点。
const offset = ref(12)
let rafId = 0
function syncOffset(retry = 0): void {
  const bar = document.querySelector('.VPNavBar')
  const navH = bar?.getBoundingClientRect().height ?? 0
  if (navH <= 0) return
  const pill = document.querySelector('oas-snackbar')?.shadowRoot?.querySelector<HTMLElement>('.box')
  if (!pill || pill.getBoundingClientRect().width === 0) {
    // 提示丸 shadow 内的 .box 可能晚于宿主渲染（组件 render 异步）——按帧重试，最多约 20 帧
    if (retry < 20) {
      cancelAnimationFrame(rafId)
      rafId = requestAnimationFrame(() => syncOffset(retry + 1))
    }
    return
  }
  const p = pill.getBoundingClientRect()
  const targets = document.querySelectorAll<HTMLElement>(
    '.VPNavBarSearch, .VPNavBarMenu .VPNavBarMenuLink, .VPNavBarTranslations, .VPNavBarAppearance, .VPNavBarHamburger, .VPNavBarSocialLinks',
  )
  const hitsNav = [...targets].some((el) => {
    const r = el.getBoundingClientRect()
    if (r.width === 0 || r.height === 0) return false
    // 顶栏带内相交（1px 余量吸收亚像素）
    return p.left < r.right - 1 && p.right > r.left + 1 && p.top < r.bottom - 1
  })
  offset.value = hitsNav ? Math.round(navH + 8) : 12
}

/** 与 LocaleSwitch 同规则：当前页对应语言版本深链（含 base 归一与 404 回落，两处保持孪生） */
function counterpart(toEn: boolean): string {
  if (page.value.isNotFound) return toEn ? '/en/' : '/'
  let p = route.path
  if (p !== '/' && p.endsWith('/')) p = p.slice(0, -1)
  const onEn = p === '/en' || p.startsWith('/en/')
  const noLocale = onEn ? (p === '/en' ? '/' : p.slice(3)) : p
  const target = toEn ? (noLocale === '/' ? '/en/' : `/en${noLocale}`) : noLocale
  const base = site.value.base || '/'
  return base === '/' ? target : base.replace(/\/$/, '') + target
}

// 提示语与按钮文案用目标语言（用户可能读不懂当前页语言）
const message = computed(() => (isEn.value ? '本页提供简体中文版本' : 'This page is available in English'))
const actionText = computed(() => (isEn.value ? '切换' : 'Switch'))

// 判定只在客户端做；SPA 跨 locale 导航时 lang 异步切换（语言 chunk 懒加载，实测约 500ms），
// 必须跟随 lang 重算——否则旧决定残留（如点提示进英文页后仍挂着中文提示丸）。
function evaluate(): void {
  let show = false
  try {
    if (!localStorage.getItem('oas-lang') && !localStorage.getItem('oas-lang-hint-dismissed')) {
      const langs =
        navigator.languages && navigator.languages.length
          ? navigator.languages
          : [navigator.language]
      const hasZh = langs.some((l) => !!l && l.toLowerCase().startsWith('zh'))
      show = isEn.value ? hasZh : !hasZh
    }
  } catch {
    // localStorage 不可用（隐私模式等）：不提示，不影响浏览
  }
  visible.value = show
}

function onPrefChange(): void {
  evaluate()
}

const onResize = (): void => syncOffset()

onMounted(() => {
  evaluate()
  void nextTick(() => syncOffset())
  window.addEventListener('oas-lang-pref', onPrefChange)
  window.addEventListener('resize', onResize)
})
onBeforeUnmount(() => {
  cancelAnimationFrame(rafId)
  window.removeEventListener('oas-lang-pref', onPrefChange)
  window.removeEventListener('resize', onResize)
})
watch(lang, evaluate)
// 提示丸出现后（宽度此时才可测）与文案变化（跨语言切换）时重算垂直位置
watch(visible, (v) => {
  if (v) void nextTick(() => syncOffset())
})
watch(message, () => void nextTick(() => syncOffset()))

// 点「切换」= 显式选择目标语言：与 LocaleSwitch 同语义写偏好，随后跳对应语言深链
function onAction(): void {
  try {
    localStorage.setItem('oas-lang', isEn.value ? 'zh' : 'en')
  } catch {
    // 同上静默
  }
  window.dispatchEvent(new CustomEvent('oas-lang-pref'))
  window.location.href = counterpart(!isEn.value)
}

function onClose(): void {
  visible.value = false
  try {
    localStorage.setItem('oas-lang-hint-dismissed', '1')
  } catch {
    // 同上静默
  }
}
</script>

<template>
  <!-- duration=0 常驻（不自动消失）；group 隔离队列，不与 demo 的 snackbar 互相排队；
       关闭/切换按钮与 role=status 播报由组件内建 -->
  <oas-snackbar
    v-if="visible"
    open
    direction="top"
    duration="0"
    group="lang-hint"
    closable
    :offset="String(offset)"
    :message="message"
    :action-text="actionText"
    :lang="isEn ? 'zh-CN' : 'en'"
    @oas-action="onAction"
    @oas-close="onClose"
  />
</template>
