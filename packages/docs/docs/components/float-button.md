---
description: 默认固定于页面右下角的圆形操作按钮，常用于「新建」「反馈」等快捷操作，支持角标、自定义图标、扩展文字与链接化。
---

# FloatButton 悬浮按钮

默认固定于页面右下角的圆形操作按钮，常用于「新建」「反馈」等快捷操作，支持角标、自定义图标、扩展文字与链接化。

> 演示中已加 `style="position: relative; inset: 0"` 保持文档流并建立定位上下文（分组/菜单展开层相对主钮锚定）；实际使用默认固定在右下角，位置可通过 `--oas-float-button-bottom` / `--oas-float-button-right` 两个 CSS 变量调整（默认 `var(--oas-space-6)`，即 32px）。

## 基础用法

<DemoBlock title="带角标">
  <oas-float-button badge="3" style="position: relative; inset: 0; box-shadow: none"></oas-float-button>
</DemoBlock>

## 无角标

<DemoBlock title="无角标">
  <oas-float-button style="position: relative; inset: 0; box-shadow: none"></oas-float-button>
</DemoBlock>

## 自定义图标

<DemoBlock title="自定义图标">
  <oas-float-button style="position: relative; inset: 0; box-shadow: none"><span slot="icon">✎</span></oas-float-button>
</DemoBlock>

## 形状

`shape` 两种形状：`circle`（默认，正圆）/ `square`（胶囊圆角矩形）。

<DemoBlock title="形状">
  <oas-float-button style="position: relative; inset: 0; box-shadow: none"><span slot="icon">✎</span></oas-float-button>
  <oas-float-button shape="square" style="position: relative; inset: 0; box-shadow: none"><span slot="icon">✎</span></oas-float-button>
</DemoBlock>

## 类型

`type` 两种视觉强度：`primary`（默认，主色实底白字）/ `default`（弱化：浅底深字）。

<DemoBlock title="类型">
  <oas-float-button type="default" style="position: relative; inset: 0; box-shadow: none"><span slot="icon">✎</span></oas-float-button>
  <oas-float-button style="position: relative; inset: 0; box-shadow: none"><span slot="icon">✎</span></oas-float-button>
</DemoBlock>

## 扩展文字

默认插槽写入文字后自动变为横向胶囊形态（图标 + 文字横排）。

<DemoBlock title="扩展文字">
  <oas-float-button style="position: relative; inset: 0; box-shadow: none">新建</oas-float-button>
  <oas-float-button type="default" style="position: relative; inset: 0; box-shadow: none">反馈</oas-float-button>
</DemoBlock>

## 尺寸

`size` 五档：`xs`（24px）/ `sm`（32px）/ `md`（40px）/ `lg`（默认 48px）/ `xl`（56px）。

<DemoBlock title="尺寸">
  <oas-float-button size="xs" style="position: relative; inset: 0; box-shadow: none"></oas-float-button>
  <oas-float-button size="sm" style="position: relative; inset: 0; box-shadow: none"></oas-float-button>
  <oas-float-button size="md" style="position: relative; inset: 0; box-shadow: none"></oas-float-button>
  <oas-float-button style="position: relative; inset: 0; box-shadow: none"></oas-float-button>
  <oas-float-button size="xl" style="position: relative; inset: 0; box-shadow: none"></oas-float-button>
</DemoBlock>

## 禁用

`disabled` 禁用：不可点击、不派发 `oas-click`，样式弱化（半透明 + 禁用配色）。

<DemoBlock title="禁用">
  <oas-float-button disabled style="position: relative; inset: 0; box-shadow: none"><span slot="icon">✎</span></oas-float-button>
  <oas-float-button disabled style="position: relative; inset: 0; box-shadow: none">新建</oas-float-button>
</DemoBlock>

## 拖拽与磁吸

`draggable` 开启拖拽定位：按住按钮拖动即可自由移动（`fixed` 自由定位，位置夹取在视口内不滑出）。位移 >4px 视为拖拽、松手不派发 `oas-click`；≤4px 视为点击正常派发。禁用态不可拖。

`magnetic` 配合 `draggable` 使用：松手时吸附到最近的对应轴边缘——`x` 吸附左右、`y` 吸附上下，带过渡动画（`prefers-reduced-motion` 下直切）。下方三个按钮默认固定于页面右下角，可按住拖动试试（磁吸示例松手会自动贴边）。

<DemoBlock title="拖拽（按住按钮拖到容器内任意位置）">
  <div style="position: relative; inset: 0; height: 180px; width: 100%">
    <oas-float-button draggable onoas-click="message.info('这是点击（非拖拽）触发的 oas-click')" style="position: absolute; --oas-float-button-bottom: 16px; --oas-float-button-right: 16px"></oas-float-button>
  </div>
</DemoBlock>

<DemoBlock title="拖拽 + 磁吸 x（松手贴最近左右边缘）">
  <div style="position: relative; inset: 0; height: 180px; width: 100%">
    <oas-float-button draggable magnetic="x" style="position: absolute; --oas-float-button-bottom: 16px; --oas-float-button-right: 16px"></oas-float-button>
  </div>
</DemoBlock>

<DemoBlock title="拖拽 + 磁吸 y（松手贴最近上下边缘）">
  <div style="position: relative; inset: 0; height: 180px; width: 100%">
    <oas-float-button draggable magnetic="y" style="position: absolute; --oas-float-button-bottom: 16px; --oas-float-button-right: 16px"></oas-float-button>
  </div>
</DemoBlock>

## 链接

`href` 渲染为 `<a>` 元素（原生链接语义与键盘可达），可配 `target`；禁用时降级为不可点击的 `<span>`。

<DemoBlock title="链接">
  <oas-float-button href="https://example.com" target="_blank" style="position: relative; inset: 0; box-shadow: none"><span slot="icon">✈</span></oas-float-button>
  <oas-float-button href="https://example.com" target="_blank" type="default" style="position: relative; inset: 0; box-shadow: none">打开示例</oas-float-button>
</DemoBlock>

## 分组模式

`mode="group"`：主钮 + 子钮堆叠展开。子钮有两种通道：

**`actions` 数据通道（推荐，标准圆形子钮）**——组件在 shadow 内自渲染，免疫宿主页 CSS 覆盖：

- 动作项：`{ label, icon?, href?, target?, badge? }`——带 `href` 渲染为链接子钮（自动补 `rel="noopener noreferrer"`），与可点动作互斥
- `label` 同时作为无障碍名称与 hover / 键盘聚焦时的气泡提示
- `badge`：`dot` 状态点 / 数字（超 99 封顶 `99+`）
- 选择动作项派发 `oas-select`（`detail: { index, label, href? }`）并自动收起回焦主钮

**`slot="action"` 自定义通道**——宿主自填子钮元素，适合 `actions` 无法表达的场景：自定义视觉、`oas-button`/自定义组件、框架响应式内容、每钮不同行为等：

- 子钮默认套用组件圆形形态，但该形态经 `::slotted` 承载，**可能被宿主页全局样式覆盖**（如 reset 的 `button { background: transparent }`）；需要保证形态时用 `actions`，或让子钮自带视觉（如 `oas-button`）
- 可带 `label`（气泡文本）与 `badge` 属性
- 两条通道**二选一**，同时提供时以 `actions` 为准

公共行为：

- `expand-direction` 展开方向：`up`（默认）/ `down` / `left` / `right`，RTL 下横向方向自动镜像
- `trigger` 触发方式：`click`（默认）/ `hover`（触屏自动回落 click）/ `manual`（仅受控属性驱动）
- `expanded` 受控展开态 + `oas-expand-change` 事件（`detail: { expanded }`）
- Esc 收起并回焦主钮，点击外部收起（不回焦）

<DemoBlock title="分组（actions 自渲染子钮，点击子钮看消息反馈）">
  <oas-float-button
    id="fb-actions-demo"
    mode="group"
    expand-direction="down"
    style="position: relative; inset: 0"
    onoas-select="message.info('选中：' + event.detail.label + (event.detail.href ? '（链接 ' + event.detail.href + '）' : ''))"
    actions='[
      { "label": "编辑", "icon": "edit" },
      { "label": "帮助文档", "icon": "external-link", "href": "https://example.com", "target": "_blank" },
      { "label": "消息", "icon": "mail", "badge": "3" }
    ]'
  >
    <span slot="icon">＋</span>
  </oas-float-button>
</DemoBlock>

<DemoBlock title="展开事件（点击主钮切换，oas-expand-change 消息反馈）">
  <oas-float-button
    mode="group"
    expand-direction="down"
    style="position: relative; inset: 0"
    onoas-expand-change="message.info('展开态：' + event.detail.expanded)"
    actions='[
      { "label": "复制", "icon": "copy" },
      { "label": "删除", "icon": "trash" }
    ]'
  >
    <span slot="icon">＋</span>
  </oas-float-button>
</DemoBlock>

<DemoBlock title="受控展开（trigger=manual：组件不自切，宿主切换 expanded 属性，组件不派发事件）">
  <oas-float-button
    id="fb-manual-demo"
    mode="group"
    expand-direction="down"
    trigger="manual"
    style="position: relative; inset: 0"
    actions='[
      { "label": "复制", "icon": "copy" },
      { "label": "删除", "icon": "trash" }
    ]'
  >
    <span slot="icon">＋</span>
  </oas-float-button>
  <button style="margin-inline-start: 8px; cursor: pointer" onclick="document.getElementById('fb-manual-demo').toggleAttribute('expanded')">切换 expanded</button>
</DemoBlock>

<DemoBlock title="自定义子钮（slot 自定义通道：自填元素/组件/框架响应式内容）">
  <oas-float-button id="fb-slot-demo" mode="group" expand-direction="down" style="position: relative; inset: 0">
    <span slot="icon">＋</span>
    <button slot="action" type="button" label="编辑"><span>✎</span></button>
    <a slot="action" href="https://example.com" target="_blank" label="文档（链接子钮）"><span>📄</span></a>
    <button slot="action" type="button" label="消息" badge="3"><span>✉</span></button>
  </oas-float-button>
</DemoBlock>

## 菜单模式

`mode="menu"`：主钮点击弹出动作菜单（`actions` JSON 数据驱动，`Esc` / 点击外部关闭）：

- 动作项：`{ label, icon?, href?, target?, badge? }`——带 `href` 渲染为链接菜单项（与可点动作互斥）
- `badge`：`dot` 状态点 / 数字（超 99 封顶 `99+`）
- 选择动作项派发 `oas-select`（`detail: { index, label, href? }`）并自动收起
- 展开方向只支持纵向：`expand-direction="up"`（默认）/ `"down"`
- 键盘可达：展开自动聚焦首项，方向键循环导航，`Esc` 关闭并回焦主钮

<DemoBlock title="菜单（点击主钮弹出，选择项看消息反馈）">
  <oas-float-button
    mode="menu"
    expand-direction="down"
    style="position: relative; inset: 0"
    onoas-select="message.info('选中：' + event.detail.label + (event.detail.href ? '（链接 ' + event.detail.href + '）' : ''))"
    actions='[
      { "label": "编辑", "icon": "edit" },
      { "label": "复制", "icon": "copy", "badge": "5" },
      { "label": "通知", "icon": "alert-circle", "badge": "dot" },
      { "label": "帮助文档", "icon": "external-link", "href": "https://example.com", "target": "_blank" },
      { "label": "归档", "icon": "check-circle", "badge": "128" }
    ]'
  >
    <span slot="icon">☰</span>
  </oas-float-button>
</DemoBlock>

## 徽标：状态点与数字封顶

`badge` 支持三种取值：数字（右上角标）、`dot`（状态点，无数字）、任意文本；纯数字超 `99` 自动封顶为 `99+`。分组子钮（`badge` 属性）与菜单动作项（`badge` 字段）同规则。

<DemoBlock title="徽标封顶与状态点">
  <oas-float-button badge="8" style="position: relative; inset: 0; box-shadow: none"></oas-float-button>
  <oas-float-button badge="120" style="position: relative; inset: 0; box-shadow: none"></oas-float-button>
  <oas-float-button badge="dot" style="position: relative; inset: 0; box-shadow: none"></oas-float-button>
</DemoBlock>

## 事件反馈

点击派发 `oas-click`（bubbles + composed），`detail.originalEvent` 为原生点击事件。

<DemoBlock title="点击事件">
  <oas-float-button badge="5" style="position: relative; inset: 0; box-shadow: none" onoas-click="message.info('悬浮按钮被点击，detail.originalEvent 类型：' + event.detail.originalEvent.type)"></oas-float-button>
</DemoBlock>

## 悬浮提示

悬浮提示由宿主用 `oas-tooltip` 包裹组合实现：tooltip 以第一个子元素为触发锚点，hover / 键盘聚焦 FAB 即显示提示（真实使用中 FAB 固定右下角时同样生效，tooltip 按锚点定位）。组件内置不加 tooltip prop，保持 FAB 职责单一，提示逻辑交给组合层。

<DemoBlock title="tooltip 组合">
  <oas-tooltip content="新建文档" placement="top">
    <oas-float-button style="position: relative; inset: 0; box-shadow: none"></oas-float-button>
  </oas-tooltip>
  <oas-tooltip content="反馈问题" placement="left">
    <oas-float-button type="default" style="position: relative; inset: 0; box-shadow: none"><span slot="icon">✎</span></oas-float-button>
  </oas-tooltip>
</DemoBlock>

<script setup>
import { onMounted } from 'vue'
onMounted(async () => {
  const { message } = await import('@oas-ui/ui')
  window.message = message
})
</script>

## API

### oas-float-button

#### 属性

| 属性 | 说明 | 类型 | 默认值 |
| --- | --- | --- | --- |
| `actions` | group/menu 共用动作项 JSON `[{label, icon?, href?, target?, badge?}]`——group 由组件在 shadow 内自渲染圆形子钮（推荐用法，免疫宿主页 CSS 覆盖）、menu 渲染动作菜单；带 href 渲染为链接（自动补 rel="noopener noreferrer"）；选择派发 oas-select 并自动收起回焦主钮 | `string` | `[]` |
| `aria-label` | 无障碍可访问名称：显式设置时覆盖内置文案（纯图标默认走 locale「悬浮操作」；有扩展文字时让位给可见文本） | — | — |
| `badge` | 右上角标数字 | `string` | — |
| `disabled` | 禁用：不可点击、不派发 `oas-click`，样式弱化；`href` 模式下降级为不可点击的 `span` | `boolean` | — |
| `draggable` | 拖拽：指针按住拖动移动按钮（fixed 自由定位，位置夹取在视口内）；位移 >4px 视为拖拽，此时松手不派发 `oas-click`（阈值内正常派发） | `boolean` | — |
| `expand-direction` | 展开方向：up（默认，向上）/ down / left / right；RTL 下横向方向自动镜像 | `string` | `up` |
| `expanded` | group/menu 展开态：手势展开/收起时组件自写该属性并派发 `oas-expand-change`；`trigger="manual"` 时为完全受控——组件不自切，开合由宿主增删属性决定 | `boolean` | — |
| `href` | 链接地址：设置后渲染 `<a>` 元素（原生链接语义与键盘可达）替代按钮；禁用时降级为 `span` | `string` | — |
| `magnetic` | 磁吸：`x` 吸附到最近的左右边缘、`y` 吸附到最近的上下边缘，松手时带过渡动画；空值不吸附（需配 `draggable`） | `string` | — |
| `mode` | 形态：single（默认，单钮）/ group（主钮 + slot 子钮纵向展开）/ menu（actions JSON 弹出菜单） | `string` | `single` |
| `shape` | 形状：`circle`（默认，正圆）/ `square`（胶囊圆角矩形） | `string` | `circle` |
| `size` | 尺寸档位：`xs`（24px）/ `small`（32px）/ `medium`（40px）/ `large`（默认 48px）/ `xl`（56px）；`sm`/`md`/`lg` 为等价别名；非法值回落 `large` 并告警 | `string` | `large` |
| `target` | 链接打开方式（`href` 模式下生效，如 `_blank`） | `string` | — |
| `trigger` | 展开触发方式：click（默认）/ hover（开合防抖 + 宽限期）/ manual（完全受控，外点与 Esc 不自动收起） | `string` | `click` |
| `type` | 视觉强度：`primary`（默认，主色实底）/ `default`（弱化：浅底深字） | `string` | `primary` |

#### 事件

| 事件 | 说明 |
| --- | --- |
| `oas-click` | 点击，`detail: { originalEvent }` |
| `oas-expand-change` | 展开/收起时派发，`detail: { expanded }`；组件同步写回 `expanded`（`trigger="manual"` 时由宿主写回） |
| `oas-select` | group/menu 模式选中动作项，`detail: { index, label, href? }`；选中后请求收起（派发 `oas-expand-change`，`trigger="manual"` 时由宿主移除 `expanded` 完成） |

#### 插槽

| 名称 | 说明 |
| --- | --- |
| 默认 | 扩展文字：默认插槽写入文字后按钮自动变为横向胶囊形态（图标 + 文字横排） |
| `action` | group 模式子钮（自定义通道，与 actions 二选一）：自填 light DOM 元素/组件（button/a/oas-button/自定义元素），适合自定义视觉、框架响应式内容、每钮不同行为等数据通道无法表达的场景；可带 label（气泡文本）与 badge 属性；默认圆形形态经 ::slotted 承载（best-effort，可被宿主页 CSS 覆盖），标准圆形子钮推荐用 actions；点击自动收起并回焦主钮 |
| `icon` | 图标（默认 ＋） |

#### CSS 变量

| CSS 变量 | 默认值 |
| --- | --- |
| `--oas-float-button-action-size`（派生） | `calc(var(--oas-float-button-size) - var(--oas-space-2))` |
| `--oas-float-button-bottom`（派生） | `var(--oas-space-6)` |
| `--oas-float-button-right`（派生） | `var(--oas-space-6)` |
| `--oas-float-button-size`（派生） | `var(--oas-control-height-xl)` |
| `--oas-tooltip-bg`（派生） | `var(--oas-color-text-primary)` |
| `--oas-tooltip-color`（派生） | `var(--oas-color-bg)` |

默认定位 `position: fixed; bottom/right`，位置经 `--oas-float-button-bottom` / `--oas-float-button-right` CSS 变量调整（默认 `var(--oas-space-6)`）。
