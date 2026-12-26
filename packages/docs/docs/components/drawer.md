---
description: 从屏幕边缘滑出的浮层面板，常用于筛选条件、详情信息、表单编辑等场景。
---

# Drawer 抽屉

从屏幕边缘滑出的浮层面板，常用于筛选条件、详情信息、表单编辑等场景。

## 四向滑出

`placement` 支持 `left` / `right` / `top` / `bottom` 四个物理方向（RTL 下不翻转）与 `start` / `end` 两个逻辑方向（`start` 为行首侧：LTR 左 / RTL 右，`end` 为行尾侧：LTR 右 / RTL 左）；**横向管宽、纵向管高**——`width` / `size` 在 top/bottom 下作用于面板高度。

<DemoBlock title="四向 placement">
  <oas-space>
    <oas-button type="primary" onclick="openDrawer('drawer-top')">顶部抽屉</oas-button>
    <oas-button type="primary" onclick="openDrawer('drawer-bottom')">底部抽屉</oas-button>
    <oas-button type="primary" onclick="openDrawer('drawer-left')">左侧抽屉</oas-button>
    <oas-button type="primary" onclick="openDrawer('drawer-right')">右侧抽屉</oas-button>
  </oas-space>
  <oas-drawer id="drawer-top" title="顶部抽屉" placement="top" size="small">
    <p>从顶部滑出；`size="small"` 此时把高度设为 256px。</p>
  </oas-drawer>
  <oas-drawer id="drawer-bottom" title="底部抽屉" placement="bottom" width="360px">
    <p>从底部滑出，移动端操作面板的主流形态。</p>
  </oas-drawer>
  <oas-drawer id="drawer-left" title="筛选条件" placement="left" width="360px">
    <oas-space direction="vertical" size="small" style="width: 100%">
      <p>状态：全部</p>
      <p>分类：全部</p>
      <p>排序：创建时间</p>
    </oas-space>
  </oas-drawer>
  <oas-drawer id="drawer-right" title="抽屉标题" placement="right">
    <p>右侧是默认方向，点击遮罩、关闭按钮或按 Esc 均可关闭。</p>
  </oas-drawer>
</DemoBlock>

## 纵向高度（height）

`height` 直接指定 top/bottom 抽屉的高度（优先于 `width` / `size` 的纵向映射；左右抽屉静默忽略该属性）。支持纯数字（视为 px）与长度/百分比。

<DemoBlock title="纵向高度（height）">
  <oas-space>
    <oas-button type="primary" onclick="openDrawer('drawer-height')">顶部抽屉 height=40vh</oas-button>
    <oas-button type="primary" onclick="openDrawer('drawer-height-px')">底部抽屉 height=280</oas-button>
  </oas-space>
  <oas-drawer id="drawer-height" title="高度 40vh" placement="top" height="40vh">
    <p><code>height="40vh"</code>：高度为视口的 40%，比默认 320px 更高。</p>
  </oas-drawer>
  <oas-drawer id="drawer-height-px" title="高度 280px" placement="bottom" height="280">
    <p><code>height="280"</code>：纯数字视为像素。</p>
  </oas-drawer>
</DemoBlock>

## 动画与生命周期事件

打开/关闭有过渡动画（transform/opacity，`prefers-reduced-motion` 下自动降级为直切）。生命周期事件：`oas-open` / `oas-after-open` / `oas-close`（detail 含关闭来源）/ `oas-after-close`。

<DemoBlock title="生命周期事件">
  <oas-button type="primary" onclick="document.querySelector('#drawer-life').setAttribute('visible','')">打开并观察事件</oas-button>
  <oas-drawer id="drawer-life" title="事件日志">
    <p>操作下方按钮/遮罩/Esc，观察右上角事件消息（`oas-close` 会带上关闭来源）。</p>
  </oas-drawer>
</DemoBlock>

## 取消语义事件（oas-cancel）

取消语义关闭（**取消按钮 / 遮罩点击 / Esc**）派发 `oas-cancel`（`detail.source` 标明来源），与确认关闭（`oas-ok`）区分；✕ / 手势 / 编程关闭不派发。可在取消时清理临时状态或打点。

<DemoBlock title="取消语义事件">
  <oas-button type="primary" onclick="document.querySelector('#drawer-cancel').setAttribute('visible','')">打开并观察取消事件</oas-button>
  <oas-drawer id="drawer-cancel" title="取消语义" ok-text="保存">
    <p>点「取消」/ 遮罩 / Esc 关闭 → 右上角提示 <code>oas-cancel</code>；点「保存」→ 提示 <code>oas-ok</code>；✕ 两者都不提示。</p>
  </oas-drawer>
</DemoBlock>

## 关闭拦截（before-close）

监听可取消的 `oas-before-close`（`event.detail.source` 标明关闭来源），`preventDefault()` 可阻止关闭——表单未保存等数据保护场景。

<DemoBlock title="关闭拦截">
  <oas-button type="primary" onclick="document.querySelector('#drawer-guard').setAttribute('visible','')">打开表单抽屉</oas-button>
  <oas-drawer id="drawer-guard" title="编辑资料" ok-text="保存" cancel-text="放弃">
    <p>点「放弃」/ ✕ / 遮罩 / Esc 都会被拦截：提示「有未保存的修改」并保持打开。点「保存」正常关闭。</p>
    <oas-space direction="vertical" size="small">
      <oas-input placeholder="昵称" value="张三"></oas-input>
      <oas-input placeholder="邮箱" value="zhang@example.com"></oas-input>
    </oas-space>
  </oas-drawer>
</DemoBlock>

## 自定义底部 / 头部扩展

`footer` 插槽有内容时自动隐藏内置确定/取消按钮；`header-actions` 插槽在标题右侧渲染扩展操作区；`ok-text` / `cancel-text` 可覆盖按钮文案。

<DemoBlock title="插槽与文案">
  <oas-button type="primary" onclick="document.querySelector('#drawer-custom').setAttribute('visible','')">打开自定义抽屉</oas-button>
  <oas-drawer id="drawer-custom" title="任务详情">
    <span slot="header-actions"><oas-tag color="green">进行中</oas-tag></span>
    <p>标题右侧的标签来自 `header-actions` 插槽。</p>
    <span slot="footer">
      <oas-button onclick="document.querySelector('#drawer-custom').removeAttribute('visible')">取消</oas-button>
      <oas-button type="primary" onclick="document.querySelector('#drawer-custom').removeAttribute('visible'); message.success('已提交')">提交任务</oas-button>
    </span>
  </oas-drawer>
</DemoBlock>

## loading 与确定按钮异步态

`loading` 在内容区显示骨架占位并禁用按钮（详情异步加载）；`ok-loading` 让确定按钮进入 loading（转圈 + 防重复触发），配合异步提交。

<DemoBlock title="loading / 确定异步态">
  <oas-space>
    <oas-button onclick="openLoadingDrawer()">打开 loading 抽屉</oas-button>
    <oas-button type="primary" onclick="openAsyncDrawer()">打开异步提交抽屉</oas-button>
  </oas-space>
  <oas-drawer id="drawer-loading" title="详情加载中" loading>
    <p>内容异步加载中，此段会被骨架占位。</p>
  </oas-drawer>
  <oas-drawer id="drawer-async" title="提交配置" ok-text="提交">
    <p>点「提交」后确定按钮进入 loading，2 秒后自动关闭并提示成功。</p>
  </oas-drawer>
</DemoBlock>

## 拖拽调宽（resizable）

`resizable` 在面板自由边显示拖拽条，可拖拽或方向键调整宽度/高度（`resize-min` / `resize-max` 钳制），结束派发 `oas-resize`。

<DemoBlock title="拖拽调宽">
  <oas-button type="primary" onclick="document.querySelector('#drawer-resize').setAttribute('visible','')">打开可调宽抽屉</oas-button>
  <oas-drawer id="drawer-resize" title="可调宽" width="480px" resizable resize-min="280" resize-max="800">
    <p>拖拽面板左侧边缘的竖条调宽（也可用方向键），释放后右上角提示新宽度。</p>
  </oas-drawer>
</DemoBlock>

## 移动端手势：拖拽关闭 + 吸附点

`swipeable` 开启拖拽关闭（把手/标题栏起手，超过阈值或快速滑动即关）；底部抽屉配 `snap-points`（视口比例或像素）可在释放后吸附最近点。

<DemoBlock title="底部手势抽屉">
  <oas-button type="primary" onclick="document.querySelector('#drawer-snap').setAttribute('visible','')">打开吸附抽屉</oas-button>
  <oas-button onclick="document.querySelector('#drawer-swipe').setAttribute('visible','')">打开拖拽关闭抽屉</oas-button>
  <oas-drawer id="drawer-snap" title="吸附点" placement="bottom" snap-points="0.4, 0.85" swipeable>
    <p>拖拽顶部把手：释放后吸附到 40% / 85% 视口高度；拖过阈值或快速滑动即关闭。</p>
  </oas-drawer>
  <oas-drawer id="drawer-swipe" title="拖拽关闭" placement="bottom" width="420px" swipeable>
    <p>向下拖拽把手即可关闭。</p>
  </oas-drawer>
</DemoBlock>

## 命令式 API

`drawer(options)` 免模板即时开启，返回 `{ close() }` 句柄；`onOk` 返回 Promise 时自动管理确定按钮 loading。

<DemoBlock title="命令式开启">
  <oas-space>
    <oas-button onclick="openImperative()">drawer() 基础</oas-button>
    <oas-button type="primary" onclick="openImperativeAsync()">drawer() 异步提交</oas-button>
  </oas-space>
</DemoBlock>

## 嵌套抽屉

多个抽屉叠开时自动栈管理：后开者层级更高（z-index 递增），Esc 逐层关闭，焦点陷阱只作用于最上层。

<DemoBlock title="嵌套层级">
  <oas-button type="primary" onclick="document.querySelector('#drawer-outer').setAttribute('visible','')">打开外层抽屉</oas-button>
  <oas-drawer id="drawer-outer" title="外层抽屉">
    <p>在外层里再打开一个内层抽屉，观察层级叠加。</p>
    <oas-button type="primary" onclick="document.querySelector('#drawer-inner').setAttribute('visible','')">打开内层抽屉</oas-button>
  </oas-drawer>
  <oas-drawer id="drawer-inner" title="内层抽屉" width="420px">
    <p>内层抽屉盖在外层之上；按 Esc 先关内层，再按一次关外层。</p>
  </oas-drawer>
</DemoBlock>

## 渲染与挂载策略

`destroy-on-close` 关闭动画结束后清空内容（下次打开重新初始化）。`portal` 缺省 `on`：未设 `append-to` 时打开即把遮罩与面板挂入 `document.body`（组件处于浏览器全屏子树内时挂入该全屏容器）下的独立 portal 宿主，脱离 `transform` / `overflow: hidden` 等祖先包含块与裁切；关闭动画播完后宿主回收、插槽按原文档序还原。显式 `append-to` 优先于 `portal` 开关，可把面板挂载到指定容器；设 `portal="off"` 回退组件 shadow 原位（SSR 渲染段与内嵌他组件 shadow 内恒原位）。

portal 态下面板位于 `.oas-portal-drawer` 宿主的 shadow 内：样式定制首选 CSS 变量（随面板自动转发，明暗主题切换自动跟随）；文档级 `::part` 选择器改用 `.oas-portal-drawer::part(panel)` 等宿主类选择器（`portal="off"` 原位态仍可用 `oas-drawer::part(panel)`）。

> **原生 top-layer 试点（opt-in）**：设 `top-layer` 后，模态经 `<dialog>.showModal()` 挂入浏览器 top-layer（`no-mask` 非模态改用 Popover API 进 top-layer 而不锁背景），嵌套浮层自动归入该 `<dialog>`；不支持的环境自动回退共享 `div` portal。

<DemoBlock title="destroy-on-close / 显式 append-to">
  <oas-space>
    <oas-button onclick="document.querySelector('#drawer-destroy').setAttribute('visible','')">destroy-on-close</oas-button>
    <oas-button onclick="document.querySelector('#drawer-portal').setAttribute('visible','')">显式 append-to</oas-button>
  </oas-space>
  <oas-drawer id="drawer-destroy" title="重渲染" destroy-on-close>
    <p>关闭后内容被清空，下次打开前重新填充（见下方演示按钮）。</p>
    <oas-button onclick="fillDestroyContent()">填充内容</oas-button>
  </oas-drawer>
  <oas-drawer id="drawer-portal" title="显式挂载到 body" append-to="body">
    <p>未设 append-to 时缺省即挂载 body 级 portal；显式 append-to 可指定任意目标容器。</p>
  </oas-drawer>
</DemoBlock>

## 背景可交互（inert-background="off"）

`inert-background` 缺省 `on`——打开时沿模态祖先链对背景兄弟子树施加 `inert`，阻断读屏虚拟光标、页内查找（Ctrl+F）与语音控制触达背景；设为 `off` 回退为不改背景，适合非中断辅助面板（遮罩仍在；需直接点击背景时配合 `no-mask`）。

<DemoBlock title="背景可交互（inert-background=off）">
  <oas-space size="small">
    <oas-button type="primary" onclick="document.querySelector('#drawer-inert-off').setAttribute('visible','')">打开辅助抽屉</oas-button>
    <input id="drawer-inert-bg-input" placeholder="背景输入框" aria-label="背景输入框" style="padding: 6px 12px; border: 1px solid var(--oas-color-border); border-radius: var(--oas-radius-md); background: var(--oas-color-bg); color: var(--oas-color-text-primary)">
  </oas-space>
  <oas-drawer id="drawer-inert-off" title="非中断辅助抽屉" inert-background="off">
    <p>当前 <code>inert-background="off"</code>：背景未设 <code>inert</code>，读屏与查找可触达背景；点下方按钮可聚焦背景输入框（默认 <code>on</code> 时背景聚焦会被阻断）。</p>
    <oas-space size="small">
      <oas-button size="small" onclick="document.getElementById('drawer-inert-bg-input').focus(); document.getElementById('drawer-inert-off-status').textContent = document.activeElement.id === 'drawer-inert-bg-input' ? '背景输入框已聚焦（未屏蔽）' : '背景聚焦被阻断'">尝试聚焦背景输入框</oas-button>
      <oas-tag id="drawer-inert-off-status" type="info">尚未尝试</oas-tag>
    </oas-space>
  </oas-drawer>
</DemoBlock>

## 标题区 / 关闭按钮 / Esc 开关

`no-header` 隐藏整个标题区、`no-close-btn` 隐藏 ✕、`no-esc-close` 禁用 Esc 关闭——把关闭入口的控制权交给宿主。无标题时可读名由 `label` 承担（转发为面板 `aria-label`；否则读屏只播报「对话框」）。

<DemoBlock title="入口开关">
  <oas-button type="primary" onclick="document.querySelector('#drawer-bare').setAttribute('visible','')">打开极简抽屉</oas-button>
  <oas-drawer id="drawer-bare" label="极简抽屉（无标题）" no-header no-close-btn no-esc-close>
    <p>无标题、无 ✕、Esc 不关——只能通过下方按钮或遮罩点击关闭（遮罩点击仍有效）。</p>
    <oas-button onclick="document.querySelector('#drawer-bare').removeAttribute('visible')">关闭</oas-button>
  </oas-drawer>
</DemoBlock>

## 初始焦点

`initial-focus` 指定打开时聚焦的元素（CSS 选择器，面板内优先、其次 light DOM）；无匹配回退 ✕。

<DemoBlock title="初始焦点">
  <oas-button type="primary" onclick="document.querySelector('#drawer-focus').setAttribute('visible','')">打开即聚焦输入框</oas-button>
  <oas-drawer id="drawer-focus" title="新建任务" initial-focus="#task-name" ok-text="创建">
    <oas-space direction="vertical" size="small" style="width: 100%">
      <oas-input id="task-name" placeholder="任务名称"></oas-input>
      <oas-input placeholder="负责人"></oas-input>
    </oas-space>
  </oas-drawer>
</DemoBlock>

## 受控显示

`visible` 为受控属性：由宿主（按钮 / JS）设置或移除；关闭后可通过监听事件移除 `visible`。

<DemoBlock title="受控显示（visible）">
  <oas-space>
    <oas-button type="primary" onclick="document.querySelector('#drawer-ctrl').setAttribute('visible','')">打开（设置 visible）</oas-button>
    <oas-button onclick="document.querySelector('#drawer-ctrl').removeAttribute('visible')">关闭（移除 visible）</oas-button>
  </oas-space>
  <oas-drawer id="drawer-ctrl" title="受控显示">
    <p>外部按钮直接设置 / 移除 `visible` 控制显隐，无需依赖底部按钮。</p>
  </oas-drawer>
</DemoBlock>

**受控 / 非受控契约**：组件自身是非受控 + 事件通知模型——用户关闭路径（遮罩 / ✕ / Esc / 取消）由组件自行移除 `visible` 并派发 `oas-close`（`detail.source` 标明来源），宿主上的 `visible` attribute 始终与真实状态同步、不会残留。声明式绑定场景（`visible` 由宿主 state 驱动）应在 `oas-close` 中把 state 置为关闭，避免关闭后 state 又把 `visible` 写回；若监听 `oas-before-close` 并 `preventDefault()`，则组件保持打开、`visible` 不动。

## 无底部按钮 / 禁止遮罩关闭

<DemoBlock title="no-footer / no-mask-close">
  <oas-space>
    <oas-button onclick="document.querySelector('#drawer-nofooter').setAttribute('visible','')">无底部按钮</oas-button>
    <oas-button type="primary" onclick="document.querySelector('#drawer-nomask').setAttribute('visible','')">禁止遮罩关闭</oas-button>
  </oas-space>
  <oas-drawer id="drawer-nofooter" title="只读详情" no-footer>
    <p>隐藏底部操作区，仅保留 ✕ 与 Esc 关闭入口。</p>
  </oas-drawer>
  <oas-drawer id="drawer-nomask" title="必须确认" no-mask-close>
    <p>点击遮罩不会关闭，需通过 ✕ / Esc 或底部按钮关闭。</p>
  </oas-drawer>
</DemoBlock>

## 无遮罩模式（no-mask）

`no-mask` 无遮罩模式：不渲染遮罩层（页面不变暗、不被拦截），点击抽屉**外部任意区域**仍可关闭（沿用遮罩点击的 `mask` 取消语义，派发 `oas-close` / `oas-cancel`）。适合侧边工具面板、常驻筛选栏等需要看到页面内容的轻量场景；与 `no-mask-close` 同设时点外部不关（关闭入口只留 ✕ / Esc / 按钮）。非模态语义对齐 `dialog.show()`：`aria-modal="false"`、打开不抢焦点、Tab 不圈禁、关闭不归还焦点；焦点语义以**打开瞬间**的 `no-mask` 状态为准（运行期增删该属性只影响 aria 与焦点陷阱，不改变已打开抽屉的焦点归还行为）。

<DemoBlock title="无遮罩模式">
  <oas-button type="primary" onclick="document.querySelector('#drawer-nomask-mode').setAttribute('visible','')">打开无遮罩抽屉</oas-button>
  <oas-drawer id="drawer-nomask-mode" title="无遮罩抽屉" no-mask>
    <p>页面无遮罩变暗；点击抽屉外部任意区域即关闭（Esc 与 ✕ 照常可用）。</p>
  </oas-drawer>
</DemoBlock>

## 尺寸档位

<DemoBlock title="尺寸档位">
  <oas-button onclick="document.querySelector('#drawer-size-small').setAttribute('visible','')">small（256px）</oas-button>
  <oas-button onclick="document.querySelector('#drawer-size-large').setAttribute('visible','')">large（736px）</oas-button>
  <oas-drawer id="drawer-size-small" title="小抽屉" size="small">
    <p>small 档：256px，适合窄屏辅助信息。</p>
  </oas-drawer>
  <oas-drawer id="drawer-size-large" title="大抽屉" size="large">
    <p>large 档：736px，适合复杂表单或详情场景。</p>
  </oas-drawer>
</DemoBlock>

## 焦点陷阱 / 滚动锁 / 层级开关

`no-focus-trap` 关闭 Tab 焦点圈禁（适合抽屉内嵌于宿主弹窗、焦点交给外层管理的场景）；`no-scroll-lock` 关闭 body 滚动锁（页面可继续滚动）；`z-index` 显式指定面板层级档位（缺省走 overlay 档 + 栈深偏移）。

<DemoBlock title="no-focus-trap / no-scroll-lock / z-index">
  <oas-button type="primary" onclick="document.querySelector('#drawer-switch').setAttribute('visible','')">打开开关演示抽屉</oas-button>
  <oas-drawer id="drawer-switch" title="开关组合" width="380px" no-focus-trap no-scroll-lock z-index="10">
    <p>此抽屉不圈禁 Tab 焦点、不锁页面滚动，层级显式指定为 <code>z-index="10"</code>；✕ / Esc / 遮罩关闭照常。</p>
  </oas-drawer>
</DemoBlock>

## 事件绑定（onoas-*）

抽屉事件可在模板上直接经 `onoas-*` 属性绑定（`onoas-ok` / `onoas-close` / `onoas-open` …），等价于宿主框架里的 `@oas-ok` 监听。

<DemoBlock title="事件反馈">
  <oas-button type="primary" onclick="document.querySelector('#drawer-onoas').setAttribute('visible','')">打开抽屉</oas-button>
  <oas-drawer id="drawer-onoas" title="删除确认" onoas-ok="message.success('已删除')" onoas-close="message.info('抽屉已关闭')">
    <p>点「确定」或「取消」/ ✕，观察右上角消息提示。</p>
  </oas-drawer>
</DemoBlock>

<script setup>
import { onMounted } from 'vue'
onMounted(async () => {
  const { message, drawer } = await import('@oas-ui/ui')
  window.message = message
  window.drawer = drawer
  window.openDrawer = (id) => document.getElementById(id).setAttribute('visible', '')

  // 生命周期事件演示：右上角消息反馈（oas-close 带来源）
  const life = document.getElementById('drawer-life')
  for (const name of ['open', 'opened', 'close', 'closed']) {
    life.addEventListener(`oas-${name}`, (e) => {
      const detail = e.detail && e.detail.source ? `（source=${e.detail.source}）` : ''
      message.info(`oas-${name}${detail}`)
    })
  }

  // 关闭拦截：未保存修改提示（确定按钮放行）
  const guard = document.getElementById('drawer-guard')
  guard.addEventListener('oas-before-close', (e) => {
    if (e.detail.source === 'ok') return
    e.preventDefault()
    message.warning('有未保存的修改，请先保存再关闭')
  })

  // resizable：结束提示新宽度
  const rz = document.getElementById('drawer-resize')
  rz.addEventListener('oas-resize', (e) => {
    message.info(`宽度调整为 ${e.detail.size}px`)
  })

  // 取消语义事件：取消路径 oas-cancel / 确认路径 oas-ok（✕ 两者都不触发）
  const cancel = document.getElementById('drawer-cancel')
  cancel.addEventListener('oas-cancel', (e) => {
    message.info(`已取消（oas-cancel，source=${e.detail.source}）`)
  })
  cancel.addEventListener('oas-ok', () => {
    message.success('已保存（oas-ok）')
  })

  // loading：模拟详情异步加载，2 秒后移除 loading
  const loading = document.getElementById('drawer-loading')
  window.openLoadingDrawer = () => {
    loading.setAttribute('visible', '')
    loading.setAttribute('loading', '')
    setTimeout(() => {
      if (loading.hasAttribute('visible')) loading.removeAttribute('loading')
    }, 2000)
  }

  // ok-loading：确定按钮异步提交
  const asyncD = document.getElementById('drawer-async')
  asyncD.deferOkClose = true
  asyncD.addEventListener('oas-ok', () => {
    asyncD.setAttribute('ok-loading', '')
    setTimeout(() => {
      asyncD.removeAttribute('ok-loading')
      asyncD.removeAttribute('visible')
      message.success('提交成功')
    }, 2000)
  })
  window.openAsyncDrawer = () => asyncD.setAttribute('visible', '')

  // 命令式 API
  window.openImperative = () => {
    const handle = drawer({
      title: '命令式抽屉',
      content: 'drawer(options) 免模板开启，返回 { close() } 句柄。',
      onOk: () => message.success('已确认'),
    })
    setTimeout(() => handle.close(), 5000)
  }
  window.openImperativeAsync = () => {
    drawer({
      title: '异步提交',
      content: '点击确定后进入 loading，1.5 秒后自动关闭。',
      onOk: () =>
        new Promise((resolve) => {
          setTimeout(() => {
            message.success('异步提交成功')
            resolve()
          }, 1500)
        }),
    })
  }

  // destroy-on-close：打开时若内容为空则填充
  const destroy = document.getElementById('drawer-destroy')
  window.fillDestroyContent = () => {
    destroy.innerHTML = '<p>重新填充的内容。</p>'
  }
  destroy.addEventListener('oas-open', () => {
    if (destroy.children.length === 0) {
      destroy.innerHTML = '<p>首次打开填充的内容。</p>'
    }
  })
})
</script>

## API

### oas-drawer

#### 属性

| 属性 | 说明 | 类型 | 默认值 |
| --- | --- | --- | --- |
| `append-to` | 显式 portal 挂载点：把遮罩与面板移入目标容器（`body` 或 CSS 选择器）内的独立 shadow（样式作用域保真），优先于 `portal` 开关；选择器未命中时移回组件 shadow 原位 | — | — |
| `cancel-text` | 取消按钮文案；缺省走 locale `drawer.cancel` | — | — |
| `destroy-on-close` | 关闭动画完成后清空宿主子内容（下次打开重新渲染） | `boolean` | — |
| `height` | 纵向抽屉（placement=top/bottom）显式高度，优先于 width/size；左右抽屉忽略 | — | — |
| `inert-background` | 模态背景 inert 屏蔽：默认 `on`——打开时沿模态祖先链对背景兄弟子树施加 `inert`（跨 Shadow DOM 判定，阻断读屏虚拟光标/页内查找触达背景，嵌套模态仅栈顶豁免，关闭/断连精确还原宿主原有 `inert`）；`off` 回退不改背景 | `string` | `on` |
| `initial-focus` | 打开时聚焦指定选择器元素（面板内优先，其次宿主 light DOM）；未设置回落 ✕ 关闭按钮/首个可聚焦元素 | — | — |
| `label` | 可访问名（转发为面板 aria-label）：有可见标题文本时 aria-labelledby 优先、label 作兜底；`no-header` / 标题为空时由它承担名称（否则读屏只播报「对话框」） | `string` | — |
| `loading` | 内容加载态：主体隐藏并显示骨架占位，确定/取消按钮同时禁用 | `boolean` | — |
| `no-close-btn` | 隐藏标题栏 ✕ 关闭按钮 | `boolean` | — |
| `no-esc-close` | 禁用 Esc 关闭 | `boolean` | — |
| `no-focus-trap` | 关闭焦点陷阱（Tab 不再圈定在抽屉内） | `boolean` | — |
| `no-footer` | 隐藏底部操作按钮 | `boolean` | — |
| `no-header` | 隐藏整个标题区（同时移除 aria-labelledby 可访问名关联） | `boolean` | — |
| `no-mask` | 无遮罩模式：不渲染遮罩，点击外部仍关闭（沿用 mask 取消语义） | `boolean` | — |
| `no-mask-close` | 禁用点击遮罩关闭 | `boolean` | — |
| `no-scroll-lock` | 打开时不锁定 body 滚动 | `boolean` | — |
| `ok-loading` | 确定按钮 loading 态：转 spinner + 禁用（aria-busy），阻止重复触发 | `boolean` | — |
| `ok-text` | 确定按钮文案；缺省走 locale `drawer.ok` | — | — |
| `placement` | 滑出方向：left/right/top/bottom 为物理方向（RTL 不翻转，横向管宽、纵向管高）；start/end 为逻辑方向（start 行首侧：LTR 左 / RTL 右，end 行尾侧：LTR 右 / RTL 左） | `string` | `right` |
| `portal` | portal 开关：默认 `on`——未设 `append-to` 时打开即把遮罩与面板挂入 `document.body`（或组件所在全屏容器）下的独立 portal 宿主（注入同份样式、桥接全部插槽并转发主题变量与排版上下文），关闭动画播完后拆回组件 shadow；`off` 回退组件 shadow 原位。显式 `append-to` 优先于本开关；SSR 渲染段与内嵌他组件 shadow（`getRootNode() !== document`）恒原位 | `string` | `on` |
| `resizable` | 显示边缘拖拽条：指针拖拽调整主轴尺寸（随 placement 取宽/高），方向键微调 ±8px，Home/End 跳 min/max | `boolean` | — |
| `resize-max` | 拖拽调整上限（px，默认 1000） | `string` | `1000` |
| `resize-min` | 拖拽调整下限（px，默认 160） | `string` | `160` |
| `size` | 预设尺寸档位或具体值：`small`（256px）/ `medium`（378px）/ `large`（736px）（缩写 `sm`/`md`/`lg` 等价），或直接写如 `512px`、`40%` | — | — |
| `snap-points` | 吸附点数组（逗号分隔；≤1 视为视口高度比例，>1 为像素，如 `0.35,0.6`）：bottom/top 抽屉拖拽释放后吸附最近点，打开初始吸附最高点；bottom + `snap-points` 隐含启用手势 | — | — |
| `swipeable` | 启用手势：从拖拽把手/标题栏拖拽关闭（位移超面板尺寸 35% 或快速甩动判定关闭）；`snap-points`（bottom/top）隐含开启 | `boolean` | — |
| `title` | 标题文案（渲染进可见标题区；读取后即从宿主移除，不残留原生悬浮提示；清空传空串）；富内容用 slot="title" | `string` | — |
| `top-layer` | 原生顶层后端试点（opt-in，布尔属性）：开启且环境支持时，模态以 `<dialog>.showModal()` 挂入浏览器 top-layer（`no-mask` 非模态改用 Popover API 进 top-layer 而不锁背景），嵌套浮层自动归入所属顶层宿主；不支持环境自动回退共享 `div` portal | `boolean` | — |
| `visible` | 是否显示 | `boolean` | — |
| `width` | 抽屉宽度（px 或百分比），优先级高于 `size` | — | — |
| `z-index` | 显式层级基准：叠加在 `--oas-z-index-base` 之上（面板比遮罩高 1）；缺省走 overlay 档位 `--oas-z-overlay`，嵌套打开时随栈深递增 | — | — |

#### 方法

| 方法 | 签名 | 说明 |
| --- | --- | --- |
| `close` | `close(): void` | 编程关闭（命令式 API handle / 宿主主动）：绕过 before-close 拦截，立即开始关闭动画 |
| `applyZ` | `applyZ(): void` | z-index 计算：显式 z-index 属性覆盖默认 overlay 档位；嵌套层级叠加栈深偏移 |

#### 事件

| 事件 | 说明 |
| --- | --- |
| `oas-after-close` | 关闭动画完成（规范名，对齐 after-* 家族），`detail` 无；滚动解锁与焦点归还在此之后 |
| `oas-after-open` | 打开动画完成（规范名，对齐 after-* 家族），`detail` 无；等价 oas-opened |
| `oas-before-close` | 关闭请求前派发（✕/取消/遮罩/Esc/确定/手势），`cancelable`，`detail: { source }`，preventDefault 阻止关闭 |
| `oas-cancel` | 取消语义关闭（取消钮/遮罩/Esc）时派发，`detail: { source }` |
| `oas-close` | 关闭：取消按钮 / ✕ / 遮罩点击 / Esc，`detail: { source }` |
| `oas-closed` | 【兼容别名】关闭动画完成，等价 oas-after-close；后续版本移除 |
| `oas-ok` | 点击「确定」 |
| `oas-open` | 开始打开时派发（锁滚动后、初始聚焦前），`detail` 无 |
| `oas-opened` | 【兼容别名】打开动画完成，等价 oas-after-open；后续版本移除 |
| `oas-resize` | 拖拽调整尺寸 / 方向键微调 / snap 吸附后派发，`detail: { size }`（当前主轴尺寸 px） |

#### 插槽

| 名称 | 说明 |
| --- | --- |
| 默认 | 抽屉主体内容 |
| `footer` | 底部操作区 |
| `header-actions` | 标题栏右侧操作区 |
| `title` | 标题富内容插槽，有内容时覆盖 title 属性文案 |

#### CSS 变量

| CSS 变量 | 默认值 |
| --- | --- |
| `--oas-glass-blur` | `none` |
| `--oas-glass-ring` | `transparent` |

`role="dialog"` + `aria-modal="true"`；打开时移入焦点（默认 ✕，可 `initial-focus` 指定），关闭后归还来源焦点。
