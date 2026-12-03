<template>
  <oas-card class="demo-block" :class="{ 'demo-block--collapsed': !show }">
    <h3 v-if="title" slot="title">{{ title }}</h3>
    <!-- 切换/复制钮用自有组件 oas-button（应用尽用复审）；fallback.css 已补 oas-button 未升级壳。
         契约：chrome 按钮（toggle/copy）在卡片 header/footer 插槽，demo 内容按钮必在 .demo-block__body 内——
         测试取 demo 内容按钮必须显式作用域 .demo-block__body，不得靠 DOM 序 first-match（run 2082 教训） -->
    <oas-button
      ref="toggleBtn"
      slot="extra"
      class="demo-block__toggle"
      size="small"
      :aria-expanded="show"
      :aria-label="toggleLabel"
      @click="toggle"
    >
      {{ show ? labels.hide : labels.show }}
    </oas-button>
    <div ref="bodyEl" class="demo-block__body"><slot /></div>
    <div v-if="show" slot="footer" class="demo-block__code">
      <!-- 代码区用自有组件 oas-code（应用尽用）：自研 token 高亮 + toolbar（语言标 + copyable 复制钮）
           整体承担，替代手写 Shiki <pre> 与手写复制钮；script 演示拆 ts/html 双块（各自可复制） -->
      <oas-code v-if="scriptCode" class="demo-block__snippet" :code="scriptCode" language="ts" copyable />
      <oas-code class="demo-block__snippet" :code="templateCode" language="html" copyable />
    </div>
  </oas-card>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, nextTick } from 'vue'
import { useData } from 'vitepress'

// source：构建期由 .vitepress/demo-block-source.ts 注入的 md 插槽原文（base64），展示代码的真源
const props = defineProps<{ title?: string; script?: string; source?: string }>()
const show = ref(false)
const bodyEl = ref<HTMLElement | null>(null)
/** 折叠钮（oas-button 宿主）：切换后手动 requestUpdate 重转发 aria-label 到内部原生按钮 */
const toggleBtn = ref<(HTMLElement & { requestUpdate?: () => void }) | null>(null)
const templateCode = ref('')
const scriptCode = ref('')

// UI 文案跟随页面 locale（zh-CN / en）
const { lang } = useData()
const labels = computed(() =>
  lang.value.startsWith('en') ? { show: 'Show code', hide: 'Hide code' } : { show: '查看代码', hide: '收起代码' },
)

// W7（WCAG 2.4.4）：同页几十个折叠钮的可访问名全是「查看代码/收起代码」，读屏按钮列表
// 无法区分归属——aria-label 以 demo 标题为前缀（zh「{title}：查看代码」/ en "{title}: Show code"）。
// 可见文案不变；label-in-name（2.5.3）满足：可访问名完整包含可见文本。
const toggleLabel = computed(() => {
  const text = show.value ? labels.value.hide : labels.value.show
  const sep = lang.value.startsWith('en') ? ': ' : '：'
  return props.title ? `${props.title}${sep}${text}` : text
})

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
})

function toggle(): void {
  show.value = !show.value
  // aria-label 不在 oas-button 的 observedAttributes：Vue 对宿主属性的变化不会触发其
  // attributeChangedCallback → update()（aria-label → 内部原生按钮的转发发生在 update 里），
  // 等 Vue patch 落盘后手动 requestUpdate，保证展开/收起切换后内部按钮的可访问名同步翻转
  void nextTick(() => toggleBtn.value?.requestUpdate?.())
}
</script>

<style scoped>
/* 骨架用自有组件 oas-card（issue #2 自产自用）：外壳（描边/圆角/底色）由 oas-card 提供，
   标题与折叠钮走卡片的 title/extra 插槽，演示块只管 body/code 分区与折叠状态。
   视觉对齐：标题排版与标题区内边距沿用演示块既有口径（经 slot 属性选择器与 ::part 校准）。 */
.demo-block {
  margin-bottom: var(--oas-space-5);
  display: block;
}
.demo-block [slot='title'] {
  margin: 0;
  font-size: var(--oas-font-size-md);
  font-weight: 500;
}
/* 切换钮外壳由 oas-button 提供（size=small）；此处只保留 demo 头部所需的紧凑字号对齐 */
.demo-block__toggle {
  font-size: var(--oas-font-size-xs);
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
  /* 代码区是展开态最底部元素，负责裁出底部圆角（oas-code 代码面底色与外层不同） */
  border-bottom-left-radius: var(--oas-radius-lg);
  border-bottom-right-radius: var(--oas-radius-lg);
  overflow: hidden;
}
/* oas-code 代码块：script+template 双块时间距 */
.demo-block__snippet {
  display: block;
}
.demo-block__snippet + .demo-block__snippet {
  margin-top: var(--oas-space-3);
}
</style>

<style>
/* ::part 规则必须放非 scoped 块（scoped 会把 [data-v] 追加到伪元素后，产物非法）。
   oas-code 融入 footer：去自带边框/圆角（footer 虚线分隔 + 卡片圆角已 containment），
   代码面底色对齐原 Shiki 方案的 bg-hover（明暗自动切换） */
.demo-block__code .demo-block__snippet::part(block) {
  border: none;
  border-radius: 0;
}
.demo-block__code .demo-block__snippet::part(code) {
  background: var(--oas-color-bg-hover);
}
</style>
