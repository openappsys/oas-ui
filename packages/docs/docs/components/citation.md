---
description: 行内引用标注：上标数字角标或来源标题胶囊，悬停 / 聚焦 / 点击打开出处预览卡；支持多出处列表、受控 open、危险 URL 降级与 portal 浮层。
---

# Citation 引用标注

行内引用标注：上标数字角标或来源标题胶囊，悬停 / 聚焦 / 点击打开出处预览卡。数据全部由宿主通过 `source` / `sources` 注入，组件不联网检索、不解析外部网页正文。

## 基础用法

`variant="number"`（默认）是上标数字角标；`variant="label"` 是来源图标 + 标题紧凑胶囊，超长省略。`number` 缺省时按出处数量兜底；无出处时渲染惰性占位，禁用后不可点。

<DemoBlock title="number / label / disabled / 空态占位">
  <div style="display:flex;flex-wrap:wrap;align-items:center;gap:var(--oas-space-3)">
    <span style="font-size:var(--oas-font-size-md)">
      AI 回答正文里的引用标注<oas-citation id="citation-basic" number="1" source='{"title":"OAS-UI 工程规范","url":"https://example.com/spec","description":"第 3 章：组件契约","domain":"example.com"}'></oas-citation>，默认是上标数字角标。
    </span>
    <oas-citation
      variant="label"
      source='{"title":"OAS-UI 工程规范：会话组件与浮层契约","url":"https://example.com/docs/spec","domain":"example.com"}'
    ></oas-citation>
    <oas-citation
      disabled
      source='{"title":"禁用状态","url":"https://example.com/disabled"}'
    ></oas-citation>
    <oas-citation></oas-citation>
  </div>
</DemoBlock>

`number` 属性接受 number 或 string；`source` 既可用 JSON attribute 声明，也可通过 `el.source = { ... }` property 赋值。空态占位 `aria-disabled="true"`，不打开空卡。

## 多出处预览

`sources` 传入多个出处时，预览卡纵向列出每一条（图标 + 标题 + domain + description），合法链接可逐条点击打开（`target="_blank" rel="noopener noreferrer"`）。

<DemoBlock title="多出处列表与事件反馈">
  <div style="display:flex;flex-direction:column;gap:var(--oas-space-2);align-items:flex-start">
    <p style="margin:0;font-size:var(--oas-font-size-md)">
      多出处引用<oas-citation id="citation-multi" number="2" sources='[{"title":"OAS-UI 工程规范","url":"https://example.com/spec","domain":"example.com","description":"第 3 章：引用标注与预览卡契约"},{"title":"主题 Token 参考","url":"https://example.com/tokens","domain":"example.com","description":"浅色 / 暗色与高对比主题变量"},{"title":"文档站","url":"/components/citation"}]'></oas-citation>。
    </p>
    <span id="citation-multi-output" role="status" style="font-size:var(--oas-font-size-sm);color:var(--oas-color-text-secondary)">等待交互：悬停、聚焦或点击引用标注</span>
  </div>
</DemoBlock>

## 受控 open

`open` 支持受控 / 非受控双模：宿主写 `open` 属性或 `open` property 静默吸收，不回派 `oas-open-change`；只有组件内部交互（悬停 / 聚焦 / 点击 / 触屏点按 / Esc / 外点）开合时才派发事件。

<DemoBlock title="受控 open：宿主按钮写 open 属性">
  <div style="display:flex;flex-direction:column;gap:var(--oas-space-2);align-items:flex-start">
    <div style="display:flex;gap:var(--oas-space-2);align-items:center">
      <oas-button id="citation-open-btn" size="small">打开预览卡</oas-button>
      <oas-button id="citation-close-btn" size="small">关闭预览卡</oas-button>
      <oas-citation id="citation-controlled" number="3" source='{"title":"受控 open 示例","url":"https://example.com/controlled","description":"宿主直接写 open 属性不会触发 oas-open-change"}'></oas-citation>
    </div>
    <span id="citation-controlled-output" role="status" style="font-size:var(--oas-font-size-sm);color:var(--oas-color-text-secondary)">当前为收起态</span>
  </div>
</DemoBlock>

## 危险 URL 降级

`url` 经 `safeUrl` 白名单校验：合法 `http(s)` / 相对地址渲染 `<a>`；`javascript:`、`data:`、控制字符绕过与缺失 URL 降级为不可点纯文本，不生成 `href`。标题、描述与域名只按文本节点渲染，不发生 HTML 注入。

<DemoBlock title="危险协议与 HTML 字符串只作文本渲染">
  <div style="display:flex;flex-direction:column;gap:var(--oas-space-2);align-items:flex-start">
    <p style="margin:0;font-size:var(--oas-font-size-md)">
      危险协议降级<oas-citation id="citation-danger" number="4" sources='[{"title":"javascript: 地址","url":"javascript:alert(1)","description":"非法协议渲染为不可点纯文本"},{"title":"data: 地址","url":"data:text/html,<script>alert(1)</script>"},{"title":"相对地址","url":"/docs/guide","description":"合法相对地址渲染为链接"}]'></oas-citation>。
    </p>
    <oas-citation
      variant="label"
      source='{"title":"<b onmouseover=alert(1)>","description":"<i>标题与描述按文本节点渲染</i>","url":"javascript:window.__oas_citation_xss=1"}'
    ></oas-citation>
  </div>
</DemoBlock>

## 自定义插槽

`icon` / `title` 插槽定制触发器呈现；`description` 与默认插槽承载预览卡内的自定义描述与正文片段（有内容时才显示对应区域）。默认插槽与 `description` 插槽内容请使用元素节点（如 `<p>` / `<div>` / `<span>`）包裹：裸文本节点不会随 portal 桥接，`script` / `style` 不会被桥接。

<DemoBlock title="icon / title / description / 默认插槽">
  <oas-citation
    variant="label"
    source='{"title":"OAS-UI 工程规范","url":"https://example.com/spec","description":"默认描述"}'
  >
    <span slot="icon" aria-hidden="true">§</span>
    <span slot="title">自定义来源标题（title 槽）</span>
    <p slot="description">这是通过 description 插槽注入的自定义描述区。</p>
    <p style="margin:var(--oas-space-1) 0 0">默认插槽：自定义预览卡正文 / 引用片段。</p>
  </oas-citation>
</DemoBlock>

## 嵌入与 portal

`portal` 缺省 `on`：打开时卡片移入 body 级 `.oas-portal-citation` 宿主，逃逸 `transform` / `overflow: hidden` 等裁剪上下文；`portal="off"` 回退组件 shadow 原位；显式 `append-to` 优先于 `portal` 开关。SSR 与内嵌他组件 shadow 恒原位。

<DemoBlock title="portal=&quot;off&quot; 原位与 append-to=&quot;body&quot;">
  <div
    style="display:flex;flex-wrap:wrap;gap:var(--oas-space-3);align-items:center;padding:var(--oas-space-3);transform:translateZ(0);overflow:hidden;border:1px solid var(--oas-color-border);border-radius:var(--oas-radius-md);backdrop-filter:blur(4px)"
  >
    <oas-citation
      portal="off"
      variant="label"
      source='{"title":"portal=off 原位","url":"https://example.com/inline"}'
    ></oas-citation>
    <oas-citation
      append-to="body"
      variant="label"
      source='{"title":"append-to=body 显式挂载","url":"https://example.com/portaled"}'
    ></oas-citation>
  </div>
</DemoBlock>

## 底部参考来源

文章或回答末尾的参考来源清单：多个 `variant="label"` 横排换行即可。

<DemoBlock title="多个 label 横排换行组成参考来源">
  <div style="display:flex;flex-wrap:wrap;gap:var(--oas-space-2);width:100%;max-width:520px">
    <oas-citation variant="label" number="1" source='{"title":"OAS-UI 工程规范","url":"https://example.com/spec","domain":"example.com"}'></oas-citation>
    <oas-citation variant="label" number="2" source='{"title":"主题 Token 参考","url":"https://example.com/tokens","domain":"example.com"}'></oas-citation>
    <oas-citation variant="label" number="3" source='{"title":"组件文档","url":"https://example.com/components","domain":"example.com"}'></oas-citation>
  </div>
</DemoBlock>

<script setup>
import { onMounted } from 'vue'

onMounted(async () => {
  await customElements.whenDefined('oas-citation')
  const multi = document.getElementById('citation-multi')
  const multiOutput = document.getElementById('citation-multi-output')
  multi?.addEventListener('oas-click', (event) => {
    const detail = event.detail
    if (multiOutput) multiOutput.textContent = `点击引用 ${detail.number}：${detail.source.title}（共 ${detail.sources.length} 个来源）`
  })
  multi?.addEventListener('oas-open-change', (event) => {
    if (multiOutput) multiOutput.textContent = `多出处预览卡${event.detail.open ? '已打开' : '已收起'}`
  })

  const controlled = document.getElementById('citation-controlled')
  const controlledOutput = document.getElementById('citation-controlled-output')
  controlled?.addEventListener('oas-open-change', (event) => {
    if (controlledOutput) controlledOutput.textContent = `内部交互开合：open=${event.detail.open}`
  })
  document.getElementById('citation-open-btn')?.addEventListener('click', () => {
    controlled?.setAttribute('open', '')
    if (controlledOutput) controlledOutput.textContent = '宿主写入 open 属性（静默吸收，不回派事件）'
  })
  document.getElementById('citation-close-btn')?.addEventListener('click', () => {
    controlled?.removeAttribute('open')
    if (controlledOutput) controlledOutput.textContent = '宿主移除 open 属性（静默吸收，不回派事件）'
  })
})
</script>

## API

### oas-citation

#### 属性

| 属性 | 说明 | 类型 | 默认值 |
| --- | --- | --- | --- |
| `append-to` | 显式 portal 挂载点：`body` 或 CSS 选择器（显式 target 优先于 `portal` 开关，命中后挂入目标容器内独立 shadow；选择器未命中回退组件 shadow 原位） | `string` | — |
| `disabled` | 禁用触发：不可点（原生 disabled + aria-disabled）、不打开预览卡；禁用态下宿主残余 open 静默收起 | `boolean` | — |
| `number` | 显示序号（number \| string，property / attribute 双通道）：缺省按 `sources` 数量兜底；空态显示占位符 `?`；随 `oas-click` 的 detail.number 回传生效值 | `number \| string \| null \| undefined` | — |
| `open` | 预览卡开合（受控/非受控双模）：属性在场=打开、移除=收起；宿主直接写属性或写 `open` property 静默吸收，不回派 `oas-open-change`；内部悬停/聚焦/点击/触屏点按/Esc/外点等交互开合才派发事件 | `boolean` | — |
| `portal` | 浮层挂载开关：`on`（默认）——打开时卡片移入 body 级（或所在全屏容器）独立 shadow 的 portal 宿主（逃逸 transform / filter / overflow:hidden 捕获与裁剪，变量与排版上下文随会话转发）；`off` 回退组件 shadow 原位。显式 `append-to` 优先；SSR 与内嵌他组件 shadow（getRootNode() !== document）恒原位 | `string` | `on` |
| `source` | 单来源数据（property / JSON attribute）：`{ title, url?, description?, icon?, domain? }`（title 必填；url 经 safeUrl 白名单校验，javascript:/data:/控制字符绕过降级为不可点纯文本；icon 加载失败回退内置链接/文档图标） | `CitationSource \| null \| undefined` | — |
| `sources` | 多来源数组（property / JSON attribute）：`CitationSource[]`，预览卡纵向列出各来源（图标 + 标题 + domain + description），可逐条点击打开；非空时优先于 `source`，空数组回退 `source` | `CitationSource[] \| null \| undefined` | — |
| `variant` | 变体：`number`（默认，上标数字角标，紧凑嵌入正文）/ `label`（来源图标 + 标题紧凑胶囊，超长省略；多个 label 横排换行即组成底部参考来源清单）；非法值回退 number | `string` | `number` |

#### 事件

| 事件 | 说明 |
| --- | --- |
| `oas-click` | 触发器被点击时派发（禁用/空态不派发）：detail: { number, source, sources, originalEvent }（number 为生效序号，source 为首条来源，sources 为生效出处列表，originalEvent 为原始点击事件） |
| `oas-open-change` | 仅组件内部交互（悬停 / 聚焦 / 点击 / 触屏点按 / Esc / 外点）导致开合时派发：detail: { open }；宿主直接写 open 属性静默吸收不回派 |

#### 插槽

| 名称 | 说明 |
| --- | --- |
| 默认 | 自定义预览卡正文 / 引用片段（有内容时显示于来源列表下方） |
| `description` | 自定义预览卡描述区（有内容时显示于来源列表上方） |
| `icon` | 自定义来源图标（覆盖 source.icon 与内置回退图标；包裹层 aria-hidden 装饰） |
| `title` | 自定义触发器标题内容（label 变体下覆盖来源标题展示；可访问名仍含序号与首条来源标题） |

#### CSS 变量

| CSS 变量 | 说明 | 默认值 |
| --- | --- | --- |
| `--oas-citation-bg`（派生） | 序号角标浅底 | `color-mix(in srgb, var(--oas-color-primary) 10%, transparent)` |
| `--oas-citation-border`（派生） | 角标 / 胶囊 / 卡片描边色 | `var(--oas-color-border)` |
| `--oas-citation-card-width` | 预览卡宽度 | `320px` |
| `--oas-citation-color`（派生） | 强调文字色（序号角标与触发器） | `var(--oas-color-primary-text)` |
| `--oas-citation-label-max-width` | label 变体标题最大宽度（超出省略） | `14em` |
| `--oas-citation-number-size` | number 变体字号（上标相对正文） | `0.75em` |
| `--oas-citation-radius`（派生） | 角标与 label 胶囊圆角 | `var(--oas-radius-full, 999px)` |
| `--oas-glass-blur` | — | `none` |

#### 反例与边界

- 把未校验 URL 直接写入 `href`：所有地址一律经 shared/safe-url 白名单；`javascript:` / `data:` / 控制字符绕过与缺失地址退化为不可点纯文本，不生成 `href`。
- 用 `innerHTML` 拼装 `title` / `description` / `domain` 等出处字段：组件只通过文本节点写入宿主数据，卡片内结构由受控 DOM API 构建，避免 HTML 注入。
- 宿主直接写 `open` 属性后期待 `oas-open-change` 回执：受控写属性静默吸收以防双向绑定回环，只有内部交互开合才派发事件；需要响应宿主状态时读取 `open` property。
- 在 `number` / `label` 两个变体之外期待来源轮播或独立来源列表容器：组件只做单条引用标注与预览卡，多出处用 `sources` 纵向列出，底部参考来源清单由多个 `label` 变体横排换行组成。

#### 无障碍状态与对比度

| 目标 | 准则 | 要求 | 覆盖状态 |
| --- | --- | --- | --- |
| 触发器序号角标与 label 文字（浅色 / 暗色主题 token） | WCAG 2.1 1.4.3 | 4.5:1 | Rest / Hover / Expanded / Focus-visible |
| 出处预览卡标题 / 描述 / 外链（bg-elevated 表面） | WCAG 2.1 1.4.3 | 4.5:1 | Rest / Hover / Focus-visible |
| 焦点环与来源图标 | WCAG 2.1 1.4.11 | 3:1 | Rest / Focus-visible / Forced-colors |
| 禁用 / 空态占位触发器（inactive 控件） | WCAG 2.1 1.4.3 / 1.4.11 | — | Disabled（豁免） |
