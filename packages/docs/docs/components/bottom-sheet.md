---
description: 移动端底部抽屉承载件：底部升起面板 + 拖拽把手 + 遮罩，快速甩下或慢速拖过面板一半/点遮罩/Esc 三种关闭手势，可选的半开档位（detents），safe-area 刘海屏手势区与焦点陷阱内置；passive 被动透传模式可作浮层组件 PC 形态的结构占位。
---

# BottomSheet 底部抽屉

移动端底部抽屉承载件：底部升起面板 + 拖拽把手 + 遮罩，快速甩下或慢速拖过面板一半 / 点遮罩 / Esc 三种关闭手势，可选的半开档位（`detents`），safe-area 刘海屏手势区与焦点陷阱内置；`passive` 被动透传模式可作浮层组件 PC 形态的结构占位。

## 基础用法

<DemoBlock title="基础用法">
  <oas-space>
    <oas-button type="primary" id="bs-open">打开抽屉</oas-button>
  </oas-space>
  <p>面板从底部升起并带遮罩；下滑把手、点击遮罩、按 <code>Esc</code> 均会请求关闭——<code>oas-close</code> 的 <code>detail.reason</code> 区分来源（<code>drag</code> / <code>backdrop</code> / <code>esc</code>）。组件不擅自改受控 <code>open</code>，收起由宿主移除属性完成。</p>
  <p>下滑判定默认按速度优先：<strong>快速甩下（速度 ≥ 0.5px/ms）无论位移多少都请求关闭</strong>；慢速拖拽需滑过面板高度一半才请求关闭（更接近原生抽屉手感；旧实现为固定 80px 位移阈值，属可见行为变化）。</p>
</DemoBlock>

## max-height 与内容滚动

<DemoBlock title="max-height 与内容滚动">
  <oas-space>
    <oas-button id="bs-open-capped">限高抽屉（50vh）</oas-button>
  </oas-space>
  <p><code>max-height</code> 限制面板最大高度（默认 85vh），内容超出时在面板内部滚动，不撑破视口。</p>
</DemoBlock>

## 半开档位（detents）

<DemoBlock title="半开档位（detents）">
  <oas-space>
    <oas-button id="bs-open-detents">半开档位抽屉</oas-button>
  </oas-space>
  <p><code>detents="half"</code> 开启半开档位：下滑到面板半高吸附停驻（<code>data-detent="half"</code>），再次下滑越过判定请求关闭，向上拖回全开。把手同时升级为键盘可操作的档位切换控件（<code>Enter</code> / <code>Space</code>），<code>aria-expanded</code> 与面板内状态区同步播报档位；缺省不启用，单一全开态行为不变。</p>
</DemoBlock>

## passive 被动透传（结构占位）

<DemoBlock title="passive 被动透传（结构占位）">
  <div style="border: 1px dashed var(--oas-color-border); border-radius: var(--oas-radius-md); padding: var(--oas-space-2)">
    <oas-bottom-sheet passive open max-height="120px">
      <p style="margin:0">passive 模式：无遮罩、无把手、无浮层定位与手势行为，仅静态渲染结构占位——虚线框示意承载结构边界（passive 下宿主为 display:contents，不留自身盒），供浮层组件 PC 形态复用同一结构（SSR/客户端结构严格一致）。</p>
    </oas-bottom-sheet>
  </div>
</DemoBlock>

## 软键盘感知（keyboard-aware）

<DemoBlock title="软键盘感知（keyboard-aware）">
  <oas-space>
    <oas-button id="bs-open-form">表单抽屉（默认跟随键盘）</oas-button>
    <oas-button id="bs-open-form-optout">关闭键盘感知（keyboard-aware="off"）</oas-button>
  </oas-space>
  <p>展开态默认订阅软键盘（iOS 键盘内插 / Android 布局已让位，口径见 <a href="/guide/mobile">移动端适配</a>）：键盘可见时面板上限收紧到 <code>min(既有上限, 可见视口高 - 上下各 8px 安全余量)</code>；可视视口被顶起（<code>visualViewport.offsetTop &gt; 0</code>，如 iOS）时面板底部经 <code>--oas-keyboard-inset</code> 抬升至可视带底（与拖拽 <code>transform</code> 正交合成，拖拽中变化待落定后应用，resize/横竖屏切换按新视口与面板高度重算半开停驻位移），收起即恢复；面板内文本输入获得焦点（含 slot 内容、嵌套自定义元素的输入）时滚入面板可见区。</p>
  <p>桌面没有软键盘，这里只能看到聚焦与滚动行为；真机键盘效果请在移动浏览器验证。特殊布局（例如面板内自带整页滚动容器）可写 <code>keyboard-aware="off"</code> 整套关掉——缺省开启，非法值回落开启。</p>
</DemoBlock>

<script setup>
import { onMounted } from 'vue'
onMounted(async () => {
  const { toast } = await import('@oas-ui/ui')
  window.toast = toast
  const reasonLabel = (reason) =>
    reason === 'drag' ? '下滑把手' : reason === 'backdrop' ? '点击遮罩' : 'Esc 键'
  window.openBs = (id, maxHeight, detents) => {
    let el = document.getElementById(id)
    if (el) el.remove()
    el = document.createElement('oas-bottom-sheet')
    el.id = id
    if (maxHeight) el.setAttribute('max-height', maxHeight)
    if (detents) el.setAttribute('detents', detents)
    el.innerHTML =
      '<div style="padding:4px 0">' +
      '<p style="margin:0 0 12px;font-weight:600">操作面板</p>' +
      '<oas-button block style="margin-bottom:8px">收藏</oas-button>' +
      '<oas-button block style="margin-bottom:8px">分享</oas-button>' +
      '<oas-button block type="primary">完成</oas-button>' +
      '</div>'
    el.addEventListener('oas-close', (e) => {
      el.removeAttribute('open')
      toast.info({ title: `抽屉已关闭（${reasonLabel(e.detail?.reason)}）`, duration: 2000 })
    })
    el.setAttribute('open', '')
    document.body.appendChild(el)
  }
  document.getElementById('bs-open')?.addEventListener('click', () => window.openBs('bs-basic'))
  document.getElementById('bs-open-capped')?.addEventListener('click', () => window.openBs('bs-capped', '50vh'))
  document.getElementById('bs-open-detents')?.addEventListener('click', () => window.openBs('bs-detents', null, 'half'))
  // 表单抽屉：默认跟随软键盘；opt-out 变体用于演示 keyboard-aware="off" 的零行为
  // 输入框样式走 token（文档站对裸 input 没有基础样式，不给边框就只有 placeholder 可见）
  const fieldStyle =
    'height:var(--oas-control-height-md);padding:0 var(--oas-space-3);border:1px solid var(--oas-color-border);' +
    'border-radius:var(--oas-radius-sm);background:var(--oas-color-bg);color:var(--oas-color-text-primary);' +
    'font:inherit;width:100%;box-sizing:border-box'
  window.openBsForm = (id, keyboardAware) => {
    let el = document.getElementById(id)
    if (el) el.remove()
    el = document.createElement('oas-bottom-sheet')
    el.id = id
    if (keyboardAware) el.setAttribute('keyboard-aware', keyboardAware)
    el.innerHTML =
      '<div style="padding:4px 0;display:grid;gap:12px">' +
      '<p style="margin:0;font-weight:600">编辑收货信息</p>' +
      `<label style="display:grid;gap:4px">收件人<input style="${fieldStyle}" placeholder="请输入姓名" /></label>` +
      `<label style="display:grid;gap:4px">手机号<input style="${fieldStyle}" type="tel" placeholder="请输入手机号" /></label>` +
      `<label style="display:grid;gap:4px">备注<input style="${fieldStyle}" placeholder="选填" /></label>` +
      '</div>'
    el.addEventListener('oas-close', () => el.removeAttribute('open'))
    el.setAttribute('open', '')
    document.body.appendChild(el)
  }
  document.getElementById('bs-open-form')?.addEventListener('click', () => window.openBsForm('bs-form'))
  document
    .getElementById('bs-open-form-optout')
    ?.addEventListener('click', () => window.openBsForm('bs-form-optout', 'off'))
})
</script>

## API

### oas-bottom-sheet

#### 属性

| 属性 | 说明 | 类型 | 默认值 |
| --- | --- | --- | --- |
| `detents` | 多段档位（opt-in）：值含 `half` 时启用半开档位——下滑到面板半高吸附停驻（宿主镜像 `data-detent="half"`，全开为 `"full"`），再次下滑越过判定请求关闭，向上拖回全开；把手成为键盘可操作的档位切换控件（Enter / Space 切换全开与半开），档位变化经隐藏状态区读屏播报。缺省不启用（单一全开态、零新行为）；非法值忽略 | `string` | — |
| `keyboard-aware` | 软键盘感知开关（三态）：缺省开启、`off`（大小写不敏感）关闭、非法值回落到开启。开启且非 passive 时，面板展开期间订阅软键盘——键盘可见时面板 `max-height` 收紧到 `min(既有上限, 可见视口高 - 上下各 8px 安全余量)`，且可视视口被顶起（`visualViewport.offsetTop > 0`，如 iOS）时面板底部经 `--oas-keyboard-inset` 抬升至可视带底（与拖拽 `transform` 正交合成，拖拽中变化待落定后应用，resize/横竖屏切换按新视口与面板高度重算半开停驻位移），收起即恢复；面板内文本输入获得焦点（含 slot 内容与嵌套自定义元素的输入）时滚入面板可见区。关闭 = 完全不订阅、零行为 | `string` | `on` |
| `max-height` | 面板最大高度，默认 85vh；内容超出时在面板内部滚动 | `string` | — |
| `open` | 受控展开态（唯一状态源）。抽屉打开时显示底部面板与遮罩；下滑把手/点遮罩/Esc 手势只派发 oas-close 请求，由宿主移除 open 完成收起（组件不擅自改受控值） | `boolean` | — |
| `passive` | 被动透传模式——隐藏遮罩与拖拽把手、取消浮层定位与手势行为，仅渲染静态结构占位（供浮层组件 PC 形态结构复用；SSR/客户端结构严格一致）。打开态动态切入 passive 时拆除 portal 宿主归位组件 shadow 静态展示，清空内联拖拽位移与键盘夹取上限（passive 期间 resize/把手按键不改写位移），切回非 passive 打开态自动恢复 portal 落位与当前档位位移 | `boolean` | — |
| `portal` | 底部抽屉挂载：默认 `on`——打开时抽屉移入 body 级宿主（规避捕获祖先的 fixed 包含块改写）；`off` 回退原位。passive 模式与内嵌于其他组件 shadow 内（作为移动端承载容器）时不 portal——内嵌搬移会把消费方面板物理搬出其 shadow。变量/主题经设施转发 | `string` | `on` |

#### 事件

| 事件 | 说明 |
| --- | --- |
| `oas-close` | 请求关闭，detail.reason 为 drag（下滑把手超阈值）/ backdrop（点击遮罩）/ esc（Esc 键）；组件只派发事件不改 open，由宿主决定收起 |

#### 插槽

| 名称 | 说明 |
| --- | --- |
| 默认 | 面板主体内容 |

#### CSS 变量

| CSS 变量 | 默认值 |
| --- | --- |
| `--oas-bottom-sheet-max-height` | `85vh` |
| `--oas-glass-blur` | `none` |
| `--oas-glass-ring` | `transparent` |
| `--oas-keyboard-inset` | `0px` |

- `open` 为受控属性：组件手势（下滑/遮罩/Esc）只派发 `oas-close`，收起由宿主移除 `open` 完成。
- 下滑关闭速度优先：快速甩下（速度 ≥ 0.5px/ms）无论位移多少都请求关闭；慢速拖拽需滑过面板高度一半（旧固定 80px 阈值已升级，属可见行为变化）。`detents="half"` 开启半开档位时，慢速拖动在「全开 / 半开 / 关闭」之间吸附，再次下拉越过判定即请求关闭。
- Esc 走共享浮层 Esc 层栈（文档级监听）：不依赖焦点路由——点击面板空白、焦点落 body 后按 Esc 仍能关闭；多层浮层同开时后开者先关；`open` 态才压栈，关闭/断开连接即退栈。
- 焦点陷阱内置：打开时焦点移到面板内首个可聚焦元素；浏览器首帧焦点时序异常（如 WebKit）时自动重试一次，仍失败则聚焦面板容器（`tabindex="-1"`）——焦点保证落在面板内并锁在面板内；safe-area-inset-bottom 自动适配刘海屏手势区。
- `passive` 模式面向浮层组件的 PC 形态结构复用（select/date-picker 等移动形态的承载底座），单独使用时即静态面板。
