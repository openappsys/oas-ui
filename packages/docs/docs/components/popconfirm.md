---
description: 在触发元素旁显示确认气泡，常用于删除等危险操作前的二次确认。基于浮层定位引擎：12 方位 + 溢出自动翻转 + 箭头指向 + fixed 定位（不被容器裁剪）。
---

# Popconfirm 气泡确认

在触发元素旁显示确认气泡，常用于删除等危险操作前的二次确认。基于浮层定位引擎：12 方位 + 溢出自动翻转 + 箭头指向 + fixed 定位（不被容器裁剪）。

## 基础用法

点击触发元素弹出气泡；确定 / 取消按钮 / Esc / 点击外部均会关闭。`oas-ok`、`oas-cancel`（仅取消按钮派发）携带 `detail: { source, event }`；Esc / 外部点击关闭不派发 `oas-cancel`，其来源见 `oas-open-change` 的 `reason`。

<DemoBlock title="基础用法">
  <oas-popconfirm id="pc-basic" title="确定删除这条数据吗？" description="删除后将无法恢复。">
    <oas-button type="danger">删除</oas-button>
  </oas-popconfirm>
</DemoBlock>

## 受控显示

`open` 属性受控；内部交互（`trigger` / `ok` / `cancel` / `esc` / `outside` / API 调用）导致的变化派发 `oas-open-change`，`detail.reason` 标明来源；宿主直接写/删 `open` 属性吸收状态时静默不回派（host 已知，避免双向绑定回环）。

<DemoBlock title="受控显示（oas-open-change）">
  <oas-space size="small" align="center">
    <oas-button type="primary" size="small" onclick="event.stopPropagation(); pcCtrl(true)">打开确认</oas-button>
    <oas-button size="small" onclick="event.stopPropagation(); pcCtrl(false)">关闭</oas-button>
    <oas-tag id="pc-status" type="info">closed</oas-tag>
  </oas-space>
  <oas-popconfirm id="pc-ctrl" title="确定删除这条数据吗？">
    <oas-button type="danger">删除</oas-button>
  </oas-popconfirm>
</DemoBlock>

## 异步确认

监听 `oas-ok` 后同步设置 `ok-loading`（确定按钮转 loading 并阻止本次自动关闭），请求完成后移除属性并关闭气泡。loading 期间再次点击确定不派发事件（防重复提交）。

<DemoBlock title="异步确认（ok-loading）">
  <oas-popconfirm id="pc-async" title="提交后归档该订单？" ok-text="提交">
    <oas-button type="primary">归档订单</oas-button>
  </oas-popconfirm>
</DemoBlock>

## 语义主题

`theme` 三态：`default` / `warning` / `danger`——联动默认图标、图标色与确定按钮色阶，危险删除一步到位。

<DemoBlock title="语义主题">
  <oas-space size="small">
    <oas-popconfirm title="同步全部配置到线上？">
      <oas-button size="small">default</oas-button>
    </oas-popconfirm>
    <oas-popconfirm theme="warning" title="该操作耗时较长，继续吗？">
      <oas-button size="small" type="warning">warning</oas-button>
    </oas-popconfirm>
    <oas-popconfirm theme="danger" title="确定清空回收站吗？" description="清空后所有项目不可恢复。">
      <oas-button size="small" type="danger">danger</oas-button>
    </oas-popconfirm>
  </oas-space>
</DemoBlock>

## 文案与图标

`ok-text` / `cancel-text` 自定义按钮文案（空值回落 locale）；`description` 二级说明文案（属性与 `slot="description"` 双通道）；`hide-icon` 隐藏图标；`icon` 插槽替换默认图标；`show-cancel="false"` 单按钮确认。

<DemoBlock title="文案与图标">
  <oas-space size="small">
    <oas-popconfirm title="移除该成员？" description="移除后其将失去项目访问权限。" ok-text="移除" cancel-text="再想想">
      <oas-button size="small">自定义文案</oas-button>
    </oas-popconfirm>
    <oas-popconfirm title="已保存全部修改。" ok-text="知道了" show-cancel="false">
      <oas-button size="small">单按钮</oas-button>
    </oas-popconfirm>
    <oas-popconfirm title="清空浏览器缓存？" hide-icon ok-text="清空">
      <oas-button size="small">无图标</oas-button>
    </oas-popconfirm>
    <oas-popconfirm title="订阅版本更新公告？">
      <span slot="icon" style="font-size: 16px; color: var(--oas-color-primary)">✉</span>
      <oas-button size="small">自定义图标</oas-button>
    </oas-popconfirm>
  </oas-space>
</DemoBlock>

## 十二方位

`placement` 支持 12 方位（`top` / `top-start` / `top-end` / `bottom` 系与 `left` / `right` 系同理）；空间不足时自动沿主轴翻转（`auto-adjust-overflow="false"` 可关闭）。旧 `position` 属性值仍然兼容。

<DemoBlock title="十二方位">
  <oas-space direction="vertical" size="large" align="center" style="width: 100%; padding: 16px 0">
    <div style="display: flex; justify-content: center; gap: 12px">
      <oas-popconfirm title="顶部起始" placement="top-start"><oas-button size="small">top-start</oas-button></oas-popconfirm>
      <oas-popconfirm title="顶部居中" placement="top"><oas-button size="small">top</oas-button></oas-popconfirm>
      <oas-popconfirm title="顶部末尾" placement="top-end"><oas-button size="small">top-end</oas-button></oas-popconfirm>
    </div>
    <div style="display: flex; justify-content: space-between; width: 100%; padding: 0 64px">
      <oas-space direction="vertical" size="small">
        <oas-popconfirm title="左侧起始" placement="left-start"><oas-button size="small">left-start</oas-button></oas-popconfirm>
        <oas-popconfirm title="左侧居中" placement="left"><oas-button size="small">left</oas-button></oas-popconfirm>
        <oas-popconfirm title="左侧末尾" placement="left-end"><oas-button size="small">left-end</oas-button></oas-popconfirm>
      </oas-space>
      <oas-space direction="vertical" size="small">
        <oas-popconfirm title="右侧起始" placement="right-start"><oas-button size="small">right-start</oas-button></oas-popconfirm>
        <oas-popconfirm title="右侧居中" placement="right"><oas-button size="small">right</oas-button></oas-popconfirm>
        <oas-popconfirm title="右侧末尾" placement="right-end"><oas-button size="small">right-end</oas-button></oas-popconfirm>
      </oas-space>
    </div>
    <div style="display: flex; justify-content: center; gap: 12px">
      <oas-popconfirm title="底部起始" placement="bottom-start"><oas-button size="small">bottom-start</oas-button></oas-popconfirm>
      <oas-popconfirm title="底部居中" placement="bottom"><oas-button size="small">bottom</oas-button></oas-popconfirm>
      <oas-popconfirm title="底部末尾" placement="bottom-end"><oas-button size="small">bottom-end</oas-button></oas-popconfirm>
    </div>
  </oas-space>
</DemoBlock>

## 触发方式与禁用

`trigger` 支持空格分隔多选（`click` / `hover` / `focus` / `contextmenu` / `manual`，默认 `click`）；`disabled` 禁用后不弹气泡（视觉降饱和）。键盘可达：打开时焦点移入气泡（确定按钮优先），关闭后焦点回到触发元素，Esc 关闭最顶层气泡。

<DemoBlock title="触发方式与禁用">
  <oas-space size="small">
    <oas-popconfirm title="悬停触发" trigger="hover">
      <oas-button size="small">hover</oas-button>
    </oas-popconfirm>
    <oas-popconfirm title="聚焦触发" trigger="focus">
      <oas-button size="small">focus</oas-button>
    </oas-popconfirm>
    <oas-popconfirm title="右键触发" trigger="contextmenu">
      <oas-button size="small">contextmenu</oas-button>
    </oas-popconfirm>
    <oas-popconfirm title="禁用状态" disabled>
      <oas-button size="small">disabled</oas-button>
    </oas-popconfirm>
  </oas-space>
</DemoBlock>

## 自定义操作区

`slot="actions"` 有内容时替代内置按钮区，配合 `show()` / `hide()` 方法表达确认语义（`oas-open-change` 的 `reason` 为 `api`）。

<DemoBlock title="自定义操作区（actions 插槽）">
  <oas-popconfirm id="pc-actions" title="将该项目移入归档？">
    <oas-button>归档项目</oas-button>
    <div slot="actions" style="display: flex; justify-content: flex-end; gap: 8px">
      <oas-button size="small" onclick="pcArchiveSkip(event)">跳过</oas-button>
      <oas-button size="small" type="primary" onclick="pcArchiveDo(event)">归档</oas-button>
    </div>
  </oas-popconfirm>
</DemoBlock>

## 虚拟锚点

`virtual` 模式以坐标（`virtual-x` / `virtual-y`）或元素（`virtual-anchor`）为锚点定位，触发与关闭完全由宿主控制（不响应外点关闭）。

<DemoBlock title="虚拟锚点（virtual）">
  <oas-space size="small" align="center">
    <oas-button size="small" onclick="pcVirtualToggle(event)">在标记处弹出</oas-button>
    <oas-tag id="pc-anchor" type="warning">锚点</oas-tag>
  </oas-space>
  <oas-popconfirm id="pc-virtual" virtual virtual-anchor="#pc-anchor" title="以虚拟锚点定位的气泡" trigger="manual">
  </oas-popconfirm>
</DemoBlock>

<DemoBlock title="虚拟坐标（virtual-x / virtual-y）">
  <oas-space size="small" align="center">
    <oas-button size="small" onclick="pcVirtPointToggle(event)">在 (220, 140) 处弹出</oas-button>
    <oas-tag id="pc-virt-xy-status" type="info">closed</oas-tag>
  </oas-space>
  <oas-popconfirm id="pc-virt-xy" virtual virtual-x="220" virtual-y="140" title="由坐标定位的气泡" trigger="manual">
  </oas-popconfirm>
</DemoBlock>

## 定位细节（arrow / auto-adjust-overflow / position / width）

`arrow="false"` 隐藏箭头；`auto-adjust-overflow="false"` 关闭空间不足时的自动翻转/避让；旧 `position` 属性（四基向）仍然兼容；`width` 固定面板宽度。

<DemoBlock title="定位细节">
  <oas-space size="small" wrap>
    <oas-popconfirm title="删除文件？" description="arrow=false 隐藏箭头。" placement="bottom" arrow="false">
      <oas-button size="small">无箭头</oas-button>
    </oas-popconfirm>
    <oas-popconfirm title="宽度定制" description="width=280：面板固定 280px 宽。" placement="bottom" width="280">
      <oas-button size="small">width=280</oas-button>
    </oas-popconfirm>
    <oas-popconfirm title="保持方向" description="auto-adjust-overflow=false：空间不足不翻转。" placement="bottom" auto-adjust-overflow="false">
      <oas-button size="small">不自动调整</oas-button>
    </oas-popconfirm>
    <oas-popconfirm title="旧 position" description="position=top 与 placement=top 等价。" position="top">
      <oas-button size="small">position=top</oas-button>
    </oas-popconfirm>
  </oas-space>
</DemoBlock>

## 事件绑定（onoas-*）

气泡事件可在模板上直接经 `onoas-*` 属性绑定（`onoas-ok` / `onoas-cancel`），等价于宿主框架里的 `@oas-ok` 监听。

<DemoBlock title="事件反馈">
  <oas-popconfirm id="pc-onoas" title="确定删除这条数据吗？" description="删除后将无法恢复。"
    onoas-ok="message.success('已删除')" onoas-cancel="message.info('已取消')">
    <oas-button type="danger">删除</oas-button>
  </oas-popconfirm>
</DemoBlock>

<script setup>
import { onMounted } from 'vue'
onMounted(async () => {
  const { message } = await import('@oas-ui/ui')
  window.message = message

  // 受控显示：oas-open-change 事件同步状态（reason 标明来源）
  const pc = document.getElementById('pc-ctrl')
  const status = document.getElementById('pc-status')
  if (pc && status) {
    pc.addEventListener('oas-open-change', (e) => {
      const { open, reason } = e.detail
      status.textContent = open ? `opened (${reason})` : `closed (${reason})`
    })
  }
  window.pcCtrl = (open) => {
    if (open) pc.setAttribute('open', '')
    else pc.removeAttribute('open')
    // 宿主直接写属性属受控吸收（静默）；状态标签直接更新，事件回声只覆盖内部交互
    status.textContent = open ? 'opened（宿主写属性：静默）' : 'closed（宿主写属性：静默）'
  }

  // 异步确认：监听 oas-ok → 同步置 ok-loading（阻止本次关闭）→ 完成后关闭
  const pcAsync = document.getElementById('pc-async')
  if (pcAsync) {
    pcAsync.addEventListener('oas-ok', () => {
      pcAsync.setAttribute('ok-loading', '')
      message.loading('正在提交…')
      setTimeout(() => {
        pcAsync.removeAttribute('ok-loading')
        pcAsync.removeAttribute('open')
        message.success('已归档')
      }, 1500)
    })
  }

  // 自定义操作区：actions 插槽按钮 + hide() 方法
  const actions = document.getElementById('pc-actions')
  window.pcArchiveSkip = (e) => {
    e.stopPropagation()
    actions?.hide()
    message.info('已跳过')
  }
  window.pcArchiveDo = (e) => {
    e.stopPropagation()
    actions?.hide()
    message.success('已归档')
  }

  // 虚拟锚点：受控开关
  const virtual = document.getElementById('pc-virtual')
  window.pcVirtualToggle = (e) => {
    e.stopPropagation()
    if (virtual?.hasAttribute('open')) virtual.removeAttribute('open')
    else virtual?.setAttribute('open', '')
  }

  // 虚拟坐标：受控开关 + 状态回显
  const virtXy = document.getElementById('pc-virt-xy')
  const virtXyStatus = document.getElementById('pc-virt-xy-status')
  window.pcVirtPointToggle = (e) => {
    e.stopPropagation()
    if (virtXy?.hasAttribute('open')) virtXy.removeAttribute('open')
    else virtXy?.setAttribute('open', '')
  }
  virtXy?.addEventListener('oas-open-change', (e) => {
    if (virtXyStatus) virtXyStatus.textContent = e.detail.open ? 'opened（virtual-x/y）' : 'closed'
  })
})
</script>

## API

### oas-popconfirm

#### 属性

| 属性 | 说明 | 类型 | 默认值 |
| --- | --- | --- | --- |
| `arrow` | 是否显示箭头（默认 true；`arrow="false"` 隐藏，箭头元素与 `::part(arrow)` 保留） | `string` | `true` |
| `auto-adjust-overflow` | 视口边缘自动翻转与避让（默认 true；`"false"` 关闭，保持声明 placement，可能溢出视口） | `string` | `true` |
| `cancel-text` | 取消按钮文案；缺省走 locale `popconfirm.cancel` | `string` | — |
| `description` | 描述文案（标题下方次要说明，次要色小字号；slot="description" 富内容优先） | `string` | — |
| `disabled` | 整体禁用：全部触发路径拦截、不弹气泡，宿主降饱和并同步 aria-disabled（自身 `disabled` 与 config-provider 注入均生效） | `boolean` | — |
| `hide-icon` | 隐藏前置语义图标（默认显示，随 `theme` 联动换图标） | `boolean` | — |
| `ok-loading` | 确定按钮 loading 态：原文字占位保留、居中转 spinner（aria-busy），点击被拦截防重复提交；宿主在 `oas-ok` 监听里同步置位可阻止本次自动关闭 | `boolean` | — |
| `ok-text` | 确定按钮文案；缺省走 locale `popconfirm.ok` | `string` | — |
| `open` | 是否显示气泡 | `boolean` | — |
| `placement` | 气泡位置：12 向 `top`/`bottom`/`left`/`right` × `-start`/`-end`（默认 `top`）；缺席回落旧 `position`（4 基向子集） | `string` | — |
| `portal` | 确认气泡挂载：默认 `on`——打开时气泡 portal 到 body 级宿主（规避捕获祖先的 fixed 包含块改写；virtual 模式不 portal）；`off` 回退原位。变量/主题经设施转发 | `string` | `on` |
| `position` | 气泡位置 | `string` | — |
| `show-cancel` | 是否显示取消按钮（默认 true；`show-cancel="false"` 单按钮确认） | `string` | `true` |
| `theme` | 语义主题：`default` / `warning` / `danger`——面板 tint 底与描边、图标与确定按钮色阶联动（token 含 dark 变体） | `string` | `default` |
| `title` | 确认文案（渲染进可见标题区；读取后即从宿主移除，不残留原生悬浮提示；清空传空串）；富内容用 slot="title" | `string` | — |
| `trigger` | 触发方式：`click`（默认）/ `hover` / `focus` / `contextmenu` / `manual`，空格分隔可多选；含 `hover` 时触屏自动降级点按切换 | `string` | `click` |
| `virtual` | 虚拟触发模式：不绑定触发元素，`open` 完全受外部控制，位置由 `virtual-anchor` 或 `virtual-x`/`virtual-y` 指定；不注册外部点击关闭 | `boolean` | — |
| `virtual-anchor` | 虚拟锚点元素选择器（`virtual-x`/`virtual-y` 未设置时生效） | — | — |
| `virtual-x` | 虚拟锚点 x（视口坐标，px） | — | — |
| `virtual-y` | 虚拟锚点 y（视口坐标，px） | — | — |
| `width` | 面板宽度：数字（px）/ `"trigger"`（与触发元素同宽）/ 任意 CSS 值；默认 min-width 200px | `string` | — |

#### 方法

| 方法 | 签名 | 说明 |
| --- | --- | --- |
| `show` | `show(): void` | 打开气泡（等价 open 属性；oas-open-change reason='api'） |
| `hide` | `hide(): void` | 关闭气泡（等价移除 open；oas-open-change reason='api'） |
| `restoreFocus` | `restoreFocus(): void` | 关闭后焦点还原到触发元素（恒定行为；virtual 模式无锚点跳过）。 |
| `requestClose` | `requestClose(reason: OpenChangeReason): void` | 关闭请求：记录来源 → 移除 open 属性（公开供模块级 Esc 栈调用；非文档化 API） |

#### 事件

| 事件 | 说明 |
| --- | --- |
| `oas-cancel` | 仅点击「取消」按钮时派发（Esc / 外部点击走 `oas-open-change` 的 reason），`detail: { source: this, event: e }` |
| `oas-ok` | 点击「确定」，随后气泡自动收起，`detail: { source: this, event: e }` |
| `oas-open-change` | 内部交互导致的开合派发，`detail: { open, reason }`（reason: `ok`/`cancel`/`esc`/`outside`/`trigger`/`api`）；宿主直接写 open 属性静默不回派 |

#### 插槽

| 名称 | 说明 |
| --- | --- |
| 默认 | 气泡确认框主体内容 |
| `actions` | 操作按钮区（替代默认确认 / 取消按钮） |
| `description` | 描述文案 |
| `icon` | 自定义图标（替代内置图标：默认 / warning 主题为警示三角，danger 主题为圆圈感叹） |
| `title` | 标题富内容插槽，有内容时覆盖 title 属性文案 |

#### CSS 变量

| CSS 变量 | 默认值 |
| --- | --- |
| `--oas-glass-blur` | `none` |
| `--oas-glass-ring` | `transparent` |
| `--oas-origin-x` | `center` |
| `--oas-origin-y` | `center` |
| `--oas-popconfirm-arrow-height` | `12px` |
| `--oas-popconfirm-arrow-radius` | `0` |
| `--oas-popconfirm-arrow-width` | `12px` |

面板 `role="alertdialog"`；打开时焦点移入气泡（确定按钮优先），关闭后焦点回到触发元素；trigger 同步 `aria-expanded` / `aria-controls`；Esc 关闭最顶层气泡（嵌套场景逐层关闭）。
