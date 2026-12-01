<template>
  <oas-card class="demo-block" :class="{ 'demo-block--collapsed': !show }">
    <div class="demo-block__head">
      <h3 v-if="title">{{ title }}</h3>
      <div v-else>&nbsp;</div>
      <button class="demo-block__toggle" type="button" :aria-expanded="show" @click="toggle">
        {{ show ? labels.hide : labels.show }}
      </button>
    </div>
    <div ref="bodyEl" class="demo-block__body"><slot /></div>
    <div v-show="show" class="demo-block__code">
      <div class="demo-block__code-head">
        <span>{{ labels.example }}</span>
        <button type="button" class="demo-block__copy" @click="copy">{{ labels.copy }}</button>
      </div>
      <!-- Shiki 高亮输出完整 <pre>，经 v-html 注入；未就绪或失败时回退纯文本 -->
      <div v-if="highlightedHtml" class="demo-block__code-body" v-html="highlightedHtml"></div>
      <pre v-else><code>{{ code }}</code></pre>
    </div>
  </oas-card>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useData } from 'vitepress'

// source：构建期由 .vitepress/demo-block-source.ts 注入的 md 插槽原文（base64），展示代码的真源
const props = defineProps<{ title?: string; script?: string; source?: string }>()
const show = ref(false)
const bodyEl = ref<HTMLElement | null>(null)
const code = ref('')
const templateCode = ref('')
const scriptCode = ref('')
const highlightedHtml = ref('')

// UI 文案跟随页面 locale（zh-CN / en）
const { lang } = useData()
const labels = computed(() =>
  lang.value.startsWith('en')
    ? { show: 'Show code', hide: 'Hide code', example: 'Example', copy: 'Copy' }
    : { show: '查看代码', hide: '收起代码', example: '示例代码', copy: '复制' },
)

/** 把浏览器序列化的单行 HTML 格式化为换行缩进（便于阅读；空元素 <x></x> 保持一行） */
function formatHtml(html: string): string {
  // 闭合标签间换行：`</x></y>` → `</x>\n</y>`（两个独立闭合标签不挤一行）。
  // 尾部 `</` 必须走前瞻不消费：`</a></b></c>` 连排时若消费掉 `</`，/g 的下一次扫描从
  // 被吃掉的 `</` 之后开始，`</b></c` 就再也匹配不上（前一对换行、后一对挤一行）。
  const step1 = html.replace(/<\/([\w-]+)>\s*(?=<\/)/g, '</$1>\n')
  // 开标签前换行：`>` 后非 `</` 才换行（空元素 `<x></x>` 的 `></` 保持一行）
  const tokens = step1.replace(/>(?!<\/)\s*</g, '>\n<').split('\n')
  let depth = 0
  const out: string[] = []
  for (const raw of tokens) {
    const t = raw.trim()
    if (!t) continue
    if (/^<\//.test(t)) depth = Math.max(0, depth - 1)
    out.push('  '.repeat(depth) + t)
    // 开标签进一级（排除：自闭合 `/>`、行内闭合 `... </x>` 同 token 已闭合）
    if (/^<[^/!][^>]*>$/.test(t) && !/\/>$/.test(t) && !/<\/[a-z][\w-]*>\s*$/.test(t)) depth++
  }
  return out.join('\n')
}

/** 构建期注入的 base64 源文本解码（UTF-8 安全；atob/TextDecoder 在浏览器与 Node SSR 均可用） */
function decodeSource(b64: string): string {
  const bin = atob(b64)
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0))
  return new TextDecoder().decode(bytes)
}

onMounted(() => {
  // 展示代码优先取构建期注入的 md 源文本（构建期已剥注释/去缩进，多行标签等作者排版原样保留）——
  // 运行期 innerHTML 会被组件升级改写（如 oas-card 吸收 title 后 removeAttribute），与源码不符（issue #2）。
  // 无 source（手写用法等）时回落旧路径：light DOM 序列化 + formatHtml 重排。
  let html = ''
  if (props.source) {
    try {
      html = decodeSource(props.source)
    } catch {
      html = ''
    }
  }
  if (!html) {
    html = formatHtml((bodyEl.value?.innerHTML ?? '').replace(/<!--.*?-->/gs, '').trim())
  }
  templateCode.value = html
  scriptCode.value = props.script?.trim() ?? ''
  code.value = scriptCode.value ? `${scriptCode.value}\n\n${templateCode.value}` : templateCode.value
})

function toggle(): void {
  show.value = !show.value
  // 首次展开才异步高亮（shiki 按需分包，避免每个页面都加载高亮内核）
  if (show.value) void renderHighlight()
}

/**
 * 用 Shiki 把示例代码按 HTML 语法高亮；script prop 的 JS/TS 部分单独按 TS 高亮后拼接。
 * 双主题（github-light / github-dark-high-contrast，与 vitepress markdown.theme 同一套——
 * 暗色用高对比主题，github-dark 的低分 token 会踩感知对比度 60 分线，见 config.ts markdown 注释）：
 * token 色由行内 --shiki-light/--shiki-dark 变量承载，暗色切换走 CSS（见全局 <style> 块），
 * 无需重渲染。动态 import：shiki 拆成懒加载 chunk；失败时保持纯文本，不阻断复制。
 */
async function renderHighlight(): Promise<void> {
  if (highlightedHtml.value || !code.value) return
  try {
    const [
      { createHighlighterCore },
      { createJavaScriptRegexEngine },
      htmlLang,
      tsLang,
      githubLight,
      githubDarkHC,
    ] = await Promise.all([
      import('shiki/core'),
      import('shiki/engine/javascript'),
      import('shiki/langs/html.mjs'),
      import('shiki/langs/typescript.mjs'),
      import('shiki/themes/github-light.mjs'),
      import('shiki/themes/github-dark-high-contrast.mjs'),
    ])
    const highlighter = await createHighlighterCore({
      themes: [githubLight.default, githubDarkHC.default],
      langs: [htmlLang.default, tsLang.default],
      // JS 正则引擎，浏览器端无需加载 wasm
      engine: createJavaScriptRegexEngine(),
    })
    const htmlPart = await highlighter.codeToHtml(templateCode.value, {
      lang: 'html',
      themes: { light: 'github-light', dark: 'github-dark-high-contrast' },
    })
    const jsPart = scriptCode.value
      ? await highlighter.codeToHtml(scriptCode.value, {
          lang: 'ts',
          themes: { light: 'github-light', dark: 'github-dark-high-contrast' },
        })
      : ''
    highlightedHtml.value = jsPart + htmlPart
  } catch (err) {
    console.error('[DemoBlock] Shiki 语法高亮失败，已回退为纯文本：', err)
  }
}

async function copy(): Promise<void> {
  await navigator.clipboard.writeText(code.value)
}
</script>

<style scoped>
/* 骨架已改用自有组件 oas-card（issue #2 狗粮）：外壳（描边/圆角/底色）由 oas-card 提供，
   本组件只负责演示块自身的分区与间距。收缩卡片内 body 的默认内边距（见 theme/style.css 的
   .demo-block::part(body) 规则），避免与本组件的 head/body/code 分区重复留白。 */
.demo-block {
  margin-bottom: var(--oas-space-5);
  display: block;
}
.demo-block__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--oas-space-3) var(--oas-space-5);
  border-bottom: 1px solid var(--oas-color-border);
  background: var(--oas-color-bg-hover);
  color: var(--oas-color-text-primary);
  border-top-left-radius: var(--oas-radius-lg);
  border-top-right-radius: var(--oas-radius-lg);
}
.demo-block__head h3 {
  margin: 0;
  font-size: var(--oas-font-size-md);
  font-weight: 500;
}
.demo-block__toggle {
  border: 1px solid var(--oas-color-border);
  background: var(--oas-color-bg);
  border-radius: var(--oas-radius-sm);
  padding: 2px 10px;
  font-size: var(--oas-font-size-xs);
  cursor: pointer;
  color: var(--oas-color-text-secondary);
  font-family: inherit;
}
.demo-block__toggle:hover {
  color: var(--oas-color-primary);
  border-color: var(--oas-color-primary);
}
.demo-block__body {
  padding: var(--oas-space-5);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--oas-space-3);
  color: var(--oas-color-text-primary);
  background: var(--oas-color-bg);
  transition: background var(--oas-transition-base) var(--oas-ease-out);
}
.demo-block__body > * {
  max-width: 100%;
}
/* 收起态：body 是最后可见分区，方角背景会顶出卡片圆角边框（issue #2 用户截图实锤）。
   不能靠 .demo-block overflow:hidden 裁（会把 demo 内下拉/浮层一并裁掉），用状态类补下圆角；
   展开态 body 回到中间分区，下圆角归零（code 区自带下圆角负责收尾）。 */
.demo-block--collapsed .demo-block__body {
  border-bottom-left-radius: var(--oas-radius-lg);
  border-bottom-right-radius: var(--oas-radius-lg);
}
.demo-block__code {
  border-top: 1px dashed var(--oas-color-border);
  /* 代码区是展开态最底部元素，负责裁出底部圆角（pre 背景色与外层不同） */
  border-bottom-left-radius: var(--oas-radius-lg);
  border-bottom-right-radius: var(--oas-radius-lg);
  overflow: hidden;
}
.demo-block__code-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--oas-space-2) var(--oas-space-4);
  font-size: var(--oas-font-size-xs);
  color: var(--oas-color-text-secondary);
}
.demo-block__copy {
  border: none;
  background: none;
  cursor: pointer;
  font-size: var(--oas-font-size-xs);
  color: var(--oas-color-primary);
  font-family: inherit;
}
/* 纯文本回退的 <pre>（模板内，带 data-v）与 Shiki 注入的 <pre.shiki>（v-html，无 data-v）共用外观 */
.demo-block__code pre,
.demo-block__code :deep(pre.shiki) {
  margin: 0;
  padding: var(--oas-space-3) var(--oas-space-4);
  /* 覆盖 Shiki 行内主题背景，统一走设计 token（明暗自动切换） */
  background: var(--oas-color-bg-hover) !important;
  font-size: var(--oas-font-size-sm);
  overflow-x: auto;
  line-height: 1.7;
}
.demo-block__code code,
.demo-block__code :deep(pre.shiki code) {
  font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace;
}
</style>

<style>
/* Shiki 双主题：暗色下把 token 色切到 --shiki-dark（html.dark 由 Vitepress 控制）。
   需放全局块：v-html 注入的 span 不携带本组件 data-v 属性，scoped 选择器够不到。 */
html.dark .demo-block__code-body pre.shiki,
html.dark .demo-block__code-body pre.shiki span {
  color: var(--shiki-dark) !important;
}
</style>
