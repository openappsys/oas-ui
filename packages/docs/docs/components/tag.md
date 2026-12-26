---
description: 用于标记和分类的小型标签。
---

# Tag 标签

用于标记和分类的小型标签。

## 类型

<DemoBlock title="标签类型">
  <oas-tag>默认</oas-tag>
  <oas-tag type="primary">主色</oas-tag>
  <oas-tag type="success">成功</oas-tag>
  <oas-tag type="warning">警告</oas-tag>
  <oas-tag type="danger">危险</oas-tag>
  <oas-tag type="info">信息</oas-tag>
</DemoBlock>

## 圆角与尺寸

<DemoBlock title="圆角与尺寸">
  <oas-tag round type="primary">胶囊标签</oas-tag>
  <oas-tag size="xs">超小</oas-tag>
  <oas-tag size="small">小号</oas-tag>
  <oas-tag size="medium">中号</oas-tag>
  <oas-tag size="large">大号</oas-tag>
  <oas-tag size="xl">超大</oas-tag>
</DemoBlock>

`size` 支持 `xs` / `small` / `medium`（默认）/ `large` / `xl` 五档；非法值回落 `medium` 并提示告警。

## 可关闭

点击 × 触发 `oas-close`（cancelable，preventDefault 可阻止移除）。

<DemoBlock title="可关闭标签">
  <oas-tag closable type="success">可关闭</oas-tag>
  <oas-tag closable type="info">点 × 关闭</oas-tag>
  <oas-tag closable type="danger">关闭后消失</oas-tag>
</DemoBlock>

## 自定义关闭

`close-icon` 自定义关闭按钮图标（oas-icon 图标集名，缺省 ×）；`close-label` 自定义关闭按钮的 aria-label（屏幕阅读器朗读，缺省走 locale「关闭」）。

<DemoBlock title="自定义关闭图标与朗读文案">
  <oas-tag closable close-icon="trash" type="danger">垃圾桶关闭</oas-tag>
  <oas-tag closable close-icon="minus" type="info">减号关闭</oas-tag>
  <oas-tag closable close-label="移除标签「测试」" type="success">自定义朗读文案</oas-tag>
</DemoBlock>

## 胶囊与可点击

`chip`：胶囊圆角 + 紧凑 padding；`clickable`：整签可点，点击/Enter/Space 派发 `oas-click`。

<DemoBlock title="chip 胶囊">
  <oas-tag chip>默认 chip</oas-tag>
  <oas-tag chip type="primary">主色 chip</oas-tag>
  <oas-tag chip type="success">成功 chip</oas-tag>
  <oas-tag chip type="warning">警告 chip</oas-tag>
  <oas-tag chip closable type="info">可关闭 chip</oas-tag>
</DemoBlock>

<DemoBlock title="clickable 可点击">
  <oas-tag clickable chip type="primary">点我派发 oas-click</oas-tag>
  <oas-tag clickable chip type="success">可点 chip</oas-tag>
  <oas-tag clickable type="danger">普通可点标签</oas-tag>
  <oas-tag clickable chip disabled type="warning">禁用不可点</oas-tag>
</DemoBlock>

> chip 态下 `disabled` 不可点（不派发 `oas-click`）不可关（关闭按钮 disabled）。

<script setup>
import { onMounted } from 'vue'
// 「查看代码」用的完整示例代码（script prop）：拖拽与关闭动画的逻辑让使用者一眼看到怎么写
const dragScript = `// 原生 HTML5 拖拽重排：dragstart 记索引 → drop 数组重排 → 重渲染
const wrap = document.getElementById('drag-tags')
let order = ['Vue', 'React', 'Svelte', 'Solid']
let from = -1
const render = () => {
  wrap.innerHTML = order.map((t) => \`<oas-tag closable draggable="true">\${t}</oas-tag>\`).join('')
}
wrap.addEventListener('dragstart', (e) => {
  from = [...wrap.children].indexOf(e.target.closest('oas-tag'))
})
wrap.addEventListener('dragover', (e) => e.preventDefault())
wrap.addEventListener('drop', (e) => {
  e.preventDefault()
  const to = [...wrap.children].indexOf(e.target.closest('oas-tag'))
  if (from >= 0 && to >= 0 && from !== to) {
    order.splice(to, 0, ...order.splice(from, 1))
    render()
  }
})
render()`
const closeAnimScript = `// oas-close 是 cancelable：preventDefault 拦住默认移除，先淡出再 remove
document.getElementById('close-anim').addEventListener('oas-close', (e) => {
  e.preventDefault()
  const tag = e.target
  tag.style.transition = 'opacity 240ms, transform 240ms'
  tag.style.opacity = '0'
  tag.style.transform = 'scale(0.92)'
  setTimeout(() => tag.remove(), 240)
})`
const asyncCloseScript = `// 异步关闭：preventDefault 阻止自动移除 → loading → 异步完成后 done() 退出 loading → remove
document.getElementById('async-close').addEventListener('oas-close', (e) => {
  e.preventDefault()
  const tag = e.target
  tag.setAttribute('loading', '')
  setTimeout(() => {
    e.detail.done()
    window.message?.success('异步确认完成，标签已移除')
    tag.remove()
  }, 1200)
})`
onMounted(async () => {
  const { message } = await import('@oas-ui/ui')
  window.message = message
  document.addEventListener('oas-close', (e) => {
    // 只响应标签自身的关闭：oas-close 是全库通用事件名（message/notification/modal 等
    // 也派发），不筛 target 会把 message 自身自动关闭的 oas-close 也捕获 → 弹新 message →
    // 新 message 再关闭 → 无限自激循环（用户实测「点选项 A 不停弹标签已关闭」）
    if (e.target instanceof Element && e.target.tagName === 'OAS-TAG') {
      window.message?.info('标签已关闭')
    }
  })
  document.addEventListener('oas-click', (e) => {
    if (!(e.target instanceof Element) || e.target.tagName !== 'OAS-TAG') return
    const text = (e.target.textContent || '标签').trim()
    window.message?.info(`点击了「${text}」`)
  })

  // 拖拽排序 demo：原生 HTML5 drag&drop 重排 closable 签（数组重排后重渲染）
  const dragWrap = document.getElementById('drag-tags')
  if (dragWrap) {
    let dragTags = ['Vue', 'React', 'Svelte', 'Solid']
    const renderDragTags = () => {
      dragWrap.innerHTML = dragTags
        .map((t) => `<oas-tag closable draggable="true">${t}</oas-tag>`)
        .join('')
    }
    let dragIndex = -1
    dragWrap.addEventListener('dragstart', (e) => {
      const tag = e.target.closest('oas-tag')
      dragIndex = tag ? [...dragWrap.children].indexOf(tag) : -1
      if (tag) tag.style.opacity = '0.4'
    })
    dragWrap.addEventListener('dragover', (e) => e.preventDefault())
    dragWrap.addEventListener('drop', (e) => {
      e.preventDefault()
      const target = e.target.closest('oas-tag')
      const to = target ? [...dragWrap.children].indexOf(target) : -1
      if (dragIndex >= 0 && to >= 0 && dragIndex !== to) {
        const [moved] = dragTags.splice(dragIndex, 1)
        dragTags.splice(to, 0, moved)
        renderDragTags()
      }
    })
    dragWrap.addEventListener('dragend', () => {
      dragIndex = -1
      for (const t of dragWrap.children) t.style.opacity = ''
    })
    renderDragTags()
  }

  // 关闭动画 demo：preventDefault + opacity/transform 过渡淡出后移除
  const closeAnim = document.getElementById('close-anim')
  closeAnim?.addEventListener('oas-close', (e) => {
    e.preventDefault()
    const tag = e.target
    tag.style.transition = 'opacity 240ms, transform 240ms'
    tag.style.opacity = '0'
    tag.style.transform = 'scale(0.92)'
    setTimeout(() => tag.remove(), 240)
  })

  // 异步关闭 demo：preventDefault → loading（spinner）→ 异步完成后 done() 退出 loading → 移除
  const asyncClose = document.getElementById('async-close')
  asyncClose?.addEventListener('oas-close', (e) => {
    e.preventDefault()
    const tag = e.target
    tag.setAttribute('loading', '')
    setTimeout(() => {
      e.detail.done()
      window.message?.success('异步确认完成，标签已移除')
      tag.remove()
    }, 1200)
  })
})
</script>

## 图标标签

默认插槽可放图标——图标 + 文字组合成图标标签。

<DemoBlock title="图标标签">
  <oas-tag type="primary"><svg width="12" height="12" viewBox="0 0 16 16" style="vertical-align: -1px; margin-right: 4px;" aria-hidden="true"><path d="M8 1.5l1.9 4.2 4.6.4-3.5 3 1.1 4.5L8 11.4 3.9 13.6 5 9.1 1.5 6.1l4.6-.4z" fill="currentColor"/></svg>精选</oas-tag>
  <oas-tag type="success"><svg width="12" height="12" viewBox="0 0 16 16" style="vertical-align: -1px; margin-right: 4px;" aria-hidden="true"><path d="M6.5 11.5L2.8 7.8l1.2-1.2 2.5 2.5 6-6 1.2 1.2z" fill="currentColor"/></svg>已完成</oas-tag>
  <oas-tag chip type="warning"><svg width="12" height="12" viewBox="0 0 16 16" style="vertical-align: -1px; margin-right: 4px;" aria-hidden="true"><path d="M8 1.5l1.9 4.2 4.6.4-3.5 3 1.1 4.5L8 11.4 3.9 13.6 5 9.1 1.5 6.1l4.6-.4z" fill="currentColor"/></svg>关注</oas-tag>
  <oas-tag chip closable type="info"><svg width="12" height="12" viewBox="0 0 16 16" style="vertical-align: -1px; margin-right: 4px;" aria-hidden="true"><circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8 4.5V8l2.5 1.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>定时</oas-tag>
</DemoBlock>

## 可选中

`checkable` 开启可选中：点击 / Enter / Space 切换 `checked` 并派发 `oas-change`（`detail: { checked }`）；选中态为实心填充，文字前渲染 √ 勾选图标（`checked-icon` 可自定义图标名）。`checkable` 与 `closable` 互斥（关闭按钮隐藏）。

<DemoBlock title="checkable 可选中">
  <oas-tag checkable onoas-change="message.info('「默认」' + (event.detail.checked ? '已选中' : '已取消'))">默认</oas-tag>
  <oas-tag checkable checked type="success" onoas-change="message.info('「成功」' + (event.detail.checked ? '已选中' : '已取消'))">成功</oas-tag>
  <oas-tag checkable chip type="primary" onoas-change="message.info('「胶囊」' + (event.detail.checked ? '已选中' : '已取消'))">胶囊</oas-tag>
  <oas-tag checkable disabled type="warning">禁用不可选</oas-tag>
</DemoBlock>

<DemoBlock title="checkable 勾选图标">
  <oas-tag checkable checked onoas-change="message.info('「默认」' + (event.detail.checked ? '已选中' : '已取消'))">已选（√）</oas-tag>
  <oas-tag checkable checked type="success" checked-icon="star" onoas-change="message.info('「星标」' + (event.detail.checked ? '已选中' : '已取消'))">星标勾选</oas-tag>
  <oas-tag checkable chip type="primary" checked-icon="check-circle" onoas-change="message.info('「胶囊」' + (event.detail.checked ? '已选中' : '已取消'))">圆勾胶囊</oas-tag>
</DemoBlock>

## 形态

`variant` 提供三种形态：`outlined`（描边）/ `filled`（浅底）/ `solid`（实心）；缺省保持原有类型渲染（`default` 白底灰框、有色 type 浅底、`primary` 实心）。

<DemoBlock title="outlined 描边">
  <oas-tag variant="outlined">默认</oas-tag>
  <oas-tag variant="outlined" type="primary">主色</oas-tag>
  <oas-tag variant="outlined" type="success">成功</oas-tag>
  <oas-tag variant="outlined" type="danger">危险</oas-tag>
</DemoBlock>

<DemoBlock title="filled 浅底">
  <oas-tag variant="filled">默认</oas-tag>
  <oas-tag variant="filled" type="primary">主色</oas-tag>
  <oas-tag variant="filled" type="success">成功</oas-tag>
  <oas-tag variant="filled" type="warning">警告</oas-tag>
</DemoBlock>

<DemoBlock title="solid 实心">
  <oas-tag variant="solid">默认</oas-tag>
  <oas-tag variant="solid" type="primary">主色</oas-tag>
  <oas-tag variant="solid" type="success">成功</oas-tag>
  <oas-tag variant="solid" type="warning">警告</oas-tag>
  <oas-tag variant="solid" type="danger">危险</oas-tag>
</DemoBlock>

## 自定义颜色

`color` 接受任意 CSS 色值，覆盖 `type` 语义色；未指定 `variant` 时按 `filled` 渲染。

<DemoBlock title="color 自定义色">
  <oas-tag color="#7c3aed">紫色</oas-tag>
  <oas-tag color="#0ea5e9" variant="outlined">天蓝描边</oas-tag>
  <oas-tag color="#e11d48" variant="solid">玫红实心</oas-tag>
  <oas-tag color="#16a34a" variant="filled">绿色浅底</oas-tag>
</DemoBlock>

## 图标

`icon` 属性复用 oas-icon 图标集，图标渲染在文字前、尺寸跟随字号。

<DemoBlock title="icon 图标标签">
  <oas-tag icon="star" type="primary">精选</oas-tag>
  <oas-tag icon="check" type="success">已完成</oas-tag>
  <oas-tag icon="clock" chip type="warning">定时</oas-tag>
  <oas-tag icon="mail" chip closable type="info">邮件</oas-tag>
</DemoBlock>

## 尾部图标

`icon-end` 与 `icon` 对称：图标渲染在文字尾部（关闭按钮之前），复用 oas-icon 图标集、尺寸跟随字号；可与头部 `icon` 同签并存。

<DemoBlock title="icon-end 尾部图标">
  <oas-tag icon-end="arrow-right" type="primary">前往详情</oas-tag>
  <oas-tag icon="clock" icon-end="chevron-right" chip type="success">限时活动</oas-tag>
  <oas-tag icon-end="external-link" variant="outlined" href="https://example.com" target="_blank">外链跳转</oas-tag>
  <oas-tag icon-end="mail" chip closable type="info">邮件（可关闭）</oas-tag>
</DemoBlock>

## 链接

`href` 设置后内部渲染为原生链接 `<a>`，`target` 透传打开方式。

<DemoBlock title="href 链接标签">
  <oas-tag href="https://example.com" target="_blank" type="primary">新窗口打开</oas-tag>
  <oas-tag href="https://example.com" variant="outlined">描边链接</oas-tag>
</DemoBlock>

## 超长省略

`max-width` 限制标签内容宽度，超出部分以省略号截断。

<DemoBlock title="max-width 省略">
  <oas-tag max-width="120px" type="primary">这是一段超长的标签文本内容，超出最大宽度后将以省略号截断显示</oas-tag>
  <oas-tag max-width="80px" chip>短标签</oas-tag>
</DemoBlock>

## 预设颜色

`color` 支持按名引用 11 个预设色（`magenta` / `red` / `volcano` / `orange` / `gold` / `lime` / `green` / `cyan` / `blue` / `geekblue` / `purple`，映射 `--oas-preset-*` token，dark 主题自动调亮）；也支持任意 CSS 色值（见上方自定义颜色）。非法预设名按普通色值处理。

<DemoBlock title="预设色 filled">
  <oas-tag color="magenta">magenta</oas-tag>
  <oas-tag color="red">red</oas-tag>
  <oas-tag color="volcano">volcano</oas-tag>
  <oas-tag color="orange">orange</oas-tag>
  <oas-tag color="gold">gold</oas-tag>
  <oas-tag color="lime">lime</oas-tag>
  <oas-tag color="green">green</oas-tag>
  <oas-tag color="cyan">cyan</oas-tag>
  <oas-tag color="blue">blue</oas-tag>
  <oas-tag color="geekblue">geekblue</oas-tag>
  <oas-tag color="purple">purple</oas-tag>
</DemoBlock>

<DemoBlock title="预设色 solid">
  <oas-tag color="magenta" variant="solid">magenta</oas-tag>
  <oas-tag color="red" variant="solid">red</oas-tag>
  <oas-tag color="volcano" variant="solid">volcano</oas-tag>
  <oas-tag color="orange" variant="solid">orange</oas-tag>
  <oas-tag color="gold" variant="solid">gold</oas-tag>
  <oas-tag color="lime" variant="solid">lime</oas-tag>
  <oas-tag color="green" variant="solid">green</oas-tag>
  <oas-tag color="cyan" variant="solid">cyan</oas-tag>
  <oas-tag color="blue" variant="solid">blue</oas-tag>
  <oas-tag color="geekblue" variant="solid">geekblue</oas-tag>
  <oas-tag color="purple" variant="solid">purple</oas-tag>
</DemoBlock>

## 状态点

`dot` 在文字前渲染小圆点（颜色跟随 `type` / `color`）；`processing` 圆点带脉冲动画（`prefers-reduced-motion` 下停用）并隐含 `dot`。

<DemoBlock title="dot 状态点">
  <oas-tag dot>默认</oas-tag>
  <oas-tag dot type="success">已发布</oas-tag>
  <oas-tag dot type="warning">审核中</oas-tag>
  <oas-tag dot color="magenta">自定义色点</oas-tag>
</DemoBlock>

<DemoBlock title="processing 脉冲">
  <oas-tag processing type="primary">处理中</oas-tag>
  <oas-tag processing type="warning">等待中</oas-tag>
  <oas-tag processing type="info" round>轮询中</oas-tag>
</DemoBlock>

## 描边加重与强调

`hit` 用不透明的语义色描边（有 `color` 时跟随自定义色）；`strong` 文字加粗（font-weight 600）。

<DemoBlock title="hit 描边加重">
  <oas-tag hit>默认</oas-tag>
  <oas-tag hit type="primary">主色描边</oas-tag>
  <oas-tag hit color="green">自定义色描边</oas-tag>
  <oas-tag hit variant="outlined">outlined 命中</oas-tag>
</DemoBlock>

<DemoBlock title="strong 加粗">
  <oas-tag strong type="danger">重要标签</oas-tag>
  <oas-tag strong chip type="primary">加粗 chip</oas-tag>
</DemoBlock>

## 多行

`multiline` 允许内容换行显示（高度自适应 + 上下 padding 补偿，移动端长内容场景）；与 `max-width` 同设时不省略，但 `max-width` 仍约束宽度——内容在约束内换行而非截断。

<DemoBlock title="multiline 多行">
  <oas-tag multiline max-width="220px" type="primary">这是一段较长的标签文本，在移动端或窄容器里会自然换行显示，而不是被截断省略</oas-tag>
  <oas-tag multiline max-width="220px" hit>第二段多行说明文字，展示 height auto 与上下 padding 补偿后的排版效果</oas-tag>
</DemoBlock>

## 头像标签

默认插槽放 `oas-avatar`（或 `<img>`）时自动适配：尺寸随 tag 档位、圆形、负 margin 贴左缘。

<DemoBlock title="头像标签">
  <oas-tag chip><oas-avatar>李</oas-avatar>李雷</oas-tag>
  <oas-tag type="primary"><oas-avatar>韩</oas-avatar>韩梅梅</oas-tag>
  <oas-tag size="large"><oas-avatar>王</oas-avatar>王小二</oas-tag>
  <oas-tag chip closable type="success"><oas-avatar>赵</oas-avatar>赵敏</oas-tag>
</DemoBlock>

## 拖拽排序

一组 `closable` 签支持原生 HTML5 拖拽重排（`dragstart` / `dragover` / `drop`，数组重排后重渲染；不依赖三方库）。

<DemoBlock title="拖拽排序" :script="dragScript">
  <div id="drag-tags" style="display: inline-flex; flex-wrap: wrap; gap: 8px;"></div>
</DemoBlock>

## 关闭动画

`oas-close` 是 cancelable 事件：`preventDefault` 后组件不自动移除，可自行做淡出过渡再移除。

<DemoBlock title="关闭动画" :script="closeAnimScript">
  <oas-space id="close-anim" size="small">
    <oas-tag closable type="success">淡出后移除</oas-tag>
    <oas-tag closable type="info">点 × 触发过渡</oas-tag>
    <oas-tag closable type="danger">动画关闭</oas-tag>
  </oas-space>
</DemoBlock>

## 异步关闭

`loading` 进入关闭加载态：关闭按钮显示 spinner 并禁点（`aria-busy` 同步）。宿主在 `oas-close` 中 `preventDefault` 阻止自动移除，做异步操作后调用 `event.detail.done()` 退出 loading，再手动移除标签。

<DemoBlock title="异步关闭" :script="asyncCloseScript">
  <oas-space id="async-close" size="small">
    <oas-tag closable type="primary">点 × 模拟异步确认</oas-tag>
    <oas-tag closable type="success">异步后移除</oas-tag>
  </oas-space>
</DemoBlock>

## 标签组

`oas-tag-group` 把多个 `checkable` 签组合为选值组：单选（`value` 单值）与多选（`multiple` + 逗号分隔 `value`），点击签切换选中并派发 `oas-change`（单选 `detail: { value }` / 多选 `detail: { value: [] }`）；`disabled` 禁用整组。子签自身 `checked` 由组统一接管（受控）。

<DemoBlock title="tag-group 单选">
  <oas-tag-group value="b" onoas-change="message.info('选中：' + event.detail.value)">
    <oas-tag checkable value="a">选项 A</oas-tag>
    <oas-tag checkable value="b">选项 B</oas-tag>
    <oas-tag checkable value="c">选项 C</oas-tag>
  </oas-tag-group>
</DemoBlock>

<DemoBlock title="tag-group 多选">
  <oas-tag-group multiple value="a,c" aria-label="多选标签组" onoas-change="message.info('已选：' + event.detail.value.join('、'))">
    <oas-tag checkable value="a">标签 A</oas-tag>
    <oas-tag checkable value="b">标签 B</oas-tag>
    <oas-tag checkable value="c">标签 C</oas-tag>
  </oas-tag-group>
</DemoBlock>

<DemoBlock title="tag-group disabled">
  <oas-tag-group disabled value="a" aria-label="禁用标签组">
    <oas-tag checkable value="a">禁用 A</oas-tag>
    <oas-tag checkable value="b">禁用 B</oas-tag>
    <oas-tag checkable value="c">禁用 C</oas-tag>
  </oas-tag-group>
</DemoBlock>

## 移动端触控

触屏设备（`pointer: coarse`）下触控目标自动抬升，桌面（fine pointer）完全不受影响：

- `closable` 的关闭 × 命中区扩展至 44px（`--oas-touch-target-min`），视觉 × 图标大小不变；
- `clickable` / `checkable` 整签最小高度抬升至 44px（含 `multiline` 多行档）；非交互标签保持原尺寸。

可用 DevTools 设备仿真（如 iPhone SE 375×667）体验；桌面浏览器访问无变化。

## API

### oas-tag

#### 属性

| 属性 | 说明 | 类型 | 默认值 |
| --- | --- | --- | --- |
| `checkable` | 可选中：点击 / Enter / Space 切换 `checked` 并派发 `oas-change`；与 `closable` 互斥 | `boolean` | — |
| `checked` | 选中态（`checkable` 时生效） | `boolean` | — |
| `checked-icon` | checkable 选中时标签前的勾选图标（内置图标名，默认 check） | `string` | `check` |
| `chip` | 胶囊 | `boolean` | — |
| `clickable` | 整签可点 | `boolean` | — |
| `closable` | 可关闭 | `boolean` | — |
| `close-icon` | 自定义关闭按钮图标（内置图标名），替换默认 × | `string` | — |
| `close-label` | 关闭按钮的 aria-label（a11y 上下文朗读，如「移除标签 xx」），默认走 locale「关闭」 | `string` | — |
| `color` | 自定义颜色：支持 11 个预设名（`magenta` / `red` / `volcano` / `orange` / `gold` / `lime` / `green` / `cyan` / `blue` / `geekblue` / `purple`，映射 `--oas-preset-*` token）或任意 CSS 色值，覆盖 `type` 语义色；未指定 `variant` 时按 `filled` 渲染 | `string` | — |
| `disabled` | 禁用 | `boolean` | — |
| `dot` | 文字前渲染状态小圆点（8px，颜色跟随 `type` / `color`） | `boolean` | — |
| `hit` | 加重描边：语义色全不透明边框（有 `color` 时跟随自定义色） | `boolean` | — |
| `href` | 链接地址：设置后内部渲染为原生链接 `<a>` | `string` | — |
| `icon` | 图标名（复用 oas-icon 图标集），置于文字前，尺寸跟随字号 | `string` | — |
| `icon-end` | 图标名（复用 oas-icon 图标集），置于文字尾部（关闭按钮前），尺寸跟随字号；可与 icon 并存 | `string` | — |
| `loading` | 加载态：关闭流程中转 spinner 并禁点（`oas-close` detail 含 `done()` 回调，宿主异步完成后调用退出 loading） | `boolean` | — |
| `max-width` | 标签内容最大宽度（如 `120px`），超出省略显示；与 `multiline` 同设时不省略，仅约束宽度让内容换行 | `string` | — |
| `multiline` | 多行：内容允许换行（高度自适应 + 上下 padding 补偿）；与 `max-width` 同设时换行而非省略 | `boolean` | — |
| `processing` | 状态点脉冲动画（隐含 `dot`）；`prefers-reduced-motion` 下停用 | `boolean` | — |
| `round` | 圆角 | `boolean` | — |
| `size` | 尺寸：`xs` / `small` / `medium`（默认）/ `large` / `xl`；非法值回落 `medium` 并告警；`sm`/`md`/`lg` 为等价别名 | `TagSize` | `medium` |
| `strong` | 文字加粗（font-weight 600） | `boolean` | — |
| `target` | 链接打开方式（`_blank` / `_self` 等），配合 `href` | `string` | — |
| `type` | 类型 | `TagType` | `default` |
| `variant` | 形态（与 `type` 正交）：`outlined`（描边）/ `filled`（浅底）/ `solid`（实心）；缺省保持类型默认渲染 | `string` | — |

#### 事件

| 事件 | 说明 |
| --- | --- |
| `oas-change` | `checkable` 时选中态切换，`detail: { checked }` |
| `oas-click` | 整签点击（`clickable` 时），detail 含 originalEvent |
| `oas-close` | 关闭，`cancelable`，preventDefault 阻止移除 |

#### 插槽

| 名称 | 说明 |
| --- | --- |
| 默认 | 标签内容 |

#### CSS 变量

| CSS 变量 | 说明 | 默认值 |
| --- | --- | --- |
| `--oas-tag-avatar-size`（派生） | 头像适配尺寸：`avatar` 模式随 size 档位派生，未匹配档位时沿用 control-height-sm − 4px | `calc(var(--oas-control-height-sm) - 4px)` |
| `--oas-tag-color`（派生） | 文字色：`color` 属性经该变量参与派生；`--tag-color` 是组件内部当前色，未显式设置时回落 text-primary | `var(--tag-color, var(--oas-color-text-primary))` |
| `--oas-tag-color-deep`（派生） | 文字安全档（`deep` 档位）：`filled`/`outlined` 的文字色与 `solid`/`checked` 的**实底色**都经该变量派生，未设置时回落 text-primary | `var(--tag-color-deep, var(--oas-color-text-primary))` |

#### 反例与边界

- 自定义 `color` 用硬编码亮色且不核对明暗主题对比度：预设名映射 `--oas-preset-*-text` token；任意 CSS 色值经 `--oas-tag-color-deep` 混合派生（浅色 `--oas-deep-mix: 72%` 掺黑、暗色 38% 掺 `text-primary`），实底/选中底同样吃该安全档，暗色仍可能不达标；优先预设名并对自定义色在明暗主题下自测 4.5:1。
- 给普通 `oas-tag` 直接绑 click 冒充可点击而不设 `clickable`/`href`：无 `role="button"`、无 `tabindex`、无 Enter/Space 激活，键盘与读屏不可达；改用 `clickable`（组件补 role/tabindex/键盘并派发 `oas-click`）或 `href` 渲染原生链接。
- 一批可关闭标签未设 `close-label`：关闭钮只剩默认 locale「关闭」，读屏无法区分移除的是哪一项；按标签内容设置 `close-label`（如「移除标签 订单」），`close-icon` 只替换图标、不替代可访问名。
- 同时设 `checkable` 与 `closable` 或想用 `disabled` 标签承载可点击提示：`checkable` 时关闭钮隐藏（与 closable 互斥），`disabled` 会移除可点击/可选中标签的 `tabindex` 并拦截激活；需要「可选中 + 可移除」时拆成两个控件，或只保留 closable。

#### 无障碍状态与对比度

| 目标 | 准则 | 要求 | 覆盖状态 |
| --- | --- | --- | --- |
| 预设语义色标签文字（实底 / 浅底 / 描边） | WCAG 2.1 1.4.3 | 4.5:1 | Rest / Hover / Checked / Selected |
| 自定义 `color` 派生文字（--oas-tag-color-deep） | WCAG 2.1 1.4.3 | 4.5:1 | Rest / Hover / Checked |
| 关闭图标与焦点环 | WCAG 2.1 1.4.11 | 3:1 | Rest / Hover / Focus-visible |
| 禁用态标签（inactive 控件） | WCAG 2.1 1.4.3 / 1.4.11 | — | Disabled（豁免） |

### oas-tag-group

#### 属性

| 属性 | 说明 | 类型 | 默认值 |
| --- | --- | --- | --- |
| `aria-label` | 组容器可访问名称（默认走 i18n「标签组」） | — | — |
| `disabled` | 禁用整个组（子签不可切） | `boolean` | — |
| `multiple` | 多选模式（`value` 逗号分隔多个选中值） | `boolean` | — |
| `value` | 选中值：单选为单值，多选用逗号分隔 | `string` | — |

#### 事件

| 事件 | 说明 |
| --- | --- |
| `oas-change` | 选中变化。单选 `detail: { value }`；多选 `detail: { value: [] }` |

#### 插槽

| 名称 | 说明 |
| --- | --- |
| 默认 | 多个 `<oas-tag checkable value="x">` 子签 |

> 标签组 API 表由生成器输出。
