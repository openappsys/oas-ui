---
description: 模态对话框，用于需要用户确认或输入的中断场景。
---

# Modal 对话框

模态对话框，用于需要用户确认或输入的中断场景。

## 基础用法

<DemoBlock title="基础用法">
  <oas-button type="primary" onclick="document.querySelector('#modal-basic').setAttribute('visible','')">打开对话框</oas-button>
  <oas-modal id="modal-basic" title="提示">
    <p>这是一个基础对话框示例。</p>
  </oas-modal>
</DemoBlock>

## 受控显示

`visible` 为受控属性：由宿主（按钮 / JS）设置或移除，组件不会自动恢复；关闭后可监听 `oas-ok` / `oas-cancel` 后移除 `visible`。

<DemoBlock title="受控显示（visible）">
  <oas-space>
    <oas-button type="primary" onclick="document.querySelector('#modal-ctrl').setAttribute('visible','')">打开（设置 visible）</oas-button>
    <oas-button onclick="document.querySelector('#modal-ctrl').removeAttribute('visible')">关闭（移除 visible）</oas-button>
  </oas-space>
  <oas-modal id="modal-ctrl" title="受控显示">
    <p>外部按钮直接设置 / 移除 <code>visible</code> 控制显隐，无需依赖底部按钮。</p>
  </oas-modal>
</DemoBlock>

**受控 / 非受控契约**：组件自身是非受控 + 事件通知模型——用户关闭路径（遮罩 / ✕ / Esc / 取消）由组件自行移除 `visible` 并派发 `oas-close`（`detail.source` / `detail.action` 标明来源与动作），宿主上的 `visible` attribute 始终与真实状态同步、不会残留。声明式绑定场景（`visible` 由宿主 state 驱动）应在 `oas-close` 中把 state 置为关闭，避免关闭后 state 又把 `visible` 写回；若监听 `oas-before-close` 并 `preventDefault()`，则组件保持打开、`visible` 不动。

## 无底部按钮

<DemoBlock title="无底部按钮">
  <oas-button onclick="document.querySelector('#modal-nofooter').setAttribute('visible','')">打开无按钮对话框</oas-button>
  <oas-modal id="modal-nofooter" title="操作说明" no-footer>
    <p>隐藏底部操作区，仅通过 ✕ / Esc / 遮罩关闭。</p>
  </oas-modal>
</DemoBlock>

## 禁止遮罩关闭

<DemoBlock title="禁止遮罩关闭">
  <oas-button onclick="document.querySelector('#modal-nomask').setAttribute('visible','')">打开对话框</oas-button>
  <oas-modal id="modal-nomask" title="必须确认" no-mask-close>
    <p>点击遮罩不会关闭，需通过按钮或 Esc 关闭。</p>
  </oas-modal>
</DemoBlock>

## 自定义宽度

<DemoBlock title="自定义宽度">
  <oas-button onclick="document.querySelector('#modal-width').setAttribute('visible','')">打开自定义宽度对话框</oas-button>
  <oas-modal id="modal-width" title="自定义宽度" width="640px">
    <p>通过 <code>width</code> 指定对话框宽度，支持像素或百分比（如 <code>50%</code>），未设置时默认 520px。</p>
  </oas-modal>
</DemoBlock>

## 垂直居中

<DemoBlock title="垂直居中">
  <oas-button onclick="document.querySelector('#modal-centered').setAttribute('visible','')">打开垂直居中对话框</oas-button>
  <oas-modal id="modal-centered" title="垂直居中" centered>
    <p>默认对话框靠上偏移（顶部 100px），添加 <code>centered</code> 后垂直居中显示。</p>
  </oas-modal>
</DemoBlock>

## 可拖拽

<DemoBlock title="可拖拽">
  <oas-button onclick="document.querySelector('#modal-drag').setAttribute('visible','')">打开可拖拽对话框</oas-button>
  <oas-modal id="modal-drag" title="按住标题栏拖动" draggable>
    <p>按住标题栏可拖动对话框；Esc、遮罩关闭与焦点行为保持不变。</p>
  </oas-modal>
</DemoBlock>

## 全屏对话框

`fullscreen` 让对话框铺满视口（无圆角、无外边距）。优先级定义：**fullscreen 胜于 `width` / `centered` / `draggable`**——`width` 被忽略、`centered` 无布局差异、拖拽被禁用；Esc / 遮罩关闭与焦点陷阱、ARIA 行为照常。

<DemoBlock title="全屏对话框">
  <oas-button type="primary" onclick="document.querySelector('#modal-fullscreen').setAttribute('visible','')">打开全屏对话框</oas-button>
  <oas-modal id="modal-fullscreen" title="全屏对话框" fullscreen width="640px" centered draggable>
    <p>全屏对话框铺满视口、无圆角与边距。<code>width</code> / <code>centered</code> 被忽略、拖拽被禁用，Esc / 遮罩关闭照常。</p>
  </oas-modal>
</DemoBlock>

## 可最大化（maximizable）

`maximizable` 在标题栏 ✕ 左侧显示最大化/还原按钮：最大化**等同 `fullscreen` 语义**（铺满视口、无圆角、`width` 被忽略、拖拽失效），再点还原回原尺寸；切换派发 `oas-maximize`（`detail.maximized` 标明状态）。显式设置 `fullscreen` 属性时按钮隐藏（宿主已强制全屏，切换无意义）。

<DemoBlock title="可最大化对话框">
  <oas-button type="primary" onclick="document.querySelector('#modal-max').setAttribute('visible','')">打开可最大化对话框</oas-button>
  <oas-modal id="modal-max" title="可最大化" maximizable centered>
    <p>点标题栏的最大化按钮铺满视口，再点还原；每次切换派发 <code>oas-maximize</code>（右上角消息反馈）。</p>
  </oas-modal>
</DemoBlock>

## 命令式确认

`confirm()` 命令式 API 基于 Promise，底层复用 `oas-modal`（返回 `Promise<void>`，确定 resolve、取消 reject）。传 `onOk` 异步回调可实现 **loading 态确认**：点击确定后 OK 按钮进入 loading（转圈、禁止重复触发），`onOk` resolve 后自动关闭并 resolve 外层 Promise；reject 则清除 loading、对话框保持打开可重试或取消。

<DemoBlock title="命令式确认">
  <oas-space>
    <oas-button type="primary" onclick="openConfirmModal()">异步确认</oas-button>
    <oas-button onclick="openConfirmLoading()">loading 态确认</oas-button>
  </oas-space>
</DemoBlock>

## 命令式确认框（modal API）

`modal.confirm / info / success / warning / error` 命令式 API 返回 `{ close() }` 句柄，底层复用 `oas-modal`。选项：`title`、`content`（纯文本，杜绝 HTML 注入）、`okText`、`cancelText`、`onOk`、`onCancel`。传异步 `onOk`（返回 Promise）时点击确定后 OK 按钮进入 loading（转圈、禁止重复触发），resolve 自动关闭、reject 清除 loading 保持打开可重试或取消。取消按钮 / ✕ / 遮罩 / Esc 触发 `onCancel` 后关闭；句柄 `close()` 可编程关闭（不触发 `onCancel`）。多实例可叠放共存，`destroyAllModal()` 一次关闭全部；挂载到最近 `oas-app` 容器（无则 `body`）。

<DemoBlock title="基础确认">
  <oas-space>
    <oas-button type="primary" onclick="openModalConfirm()">基础确认</oas-button>
    <oas-button type="danger" onclick="openModalConfirmDelete()">自定义文案</oas-button>
  </oas-space>
</DemoBlock>

<DemoBlock title="语义变体">
  <oas-space>
    <oas-button type="primary" onclick="window.modal.info({ title: '提示', content: '这是一条信息提示。' })">信息</oas-button>
    <oas-button type="success" onclick="window.modal.success({ title: '成功', content: '操作已完成。' })">成功</oas-button>
    <oas-button type="warning" onclick="window.modal.warning({ title: '警告', content: '请注意风险。' })">警告</oas-button>
    <oas-button type="danger" onclick="window.modal.error({ title: '错误', content: '操作失败，请重试。' })">错误</oas-button>
  </oas-space>
</DemoBlock>

<DemoBlock title="异步 onOk loading">
  <oas-button type="primary" onclick="openModalLoading()">异步提交</oas-button>
</DemoBlock>

<DemoBlock title="多例与销毁全部">
  <oas-space>
    <oas-button onclick="openModalMany()">连开三个</oas-button>
    <oas-button onclick="destroyAllModal()">销毁全部</oas-button>
  </oas-space>
</DemoBlock>

## 声明式语义变体

命令式模块内部使用的 `type` / `ok-text` / `cancel-text` / `no-cancel` / `focus-ok` 均为 `oas-modal` 公开属性，可声明式使用。

<DemoBlock title="声明式语义变体">
  <oas-space>
    <oas-button type="success" onclick="document.querySelector('#modal-semantic').setAttribute('visible','')">打开成功对话框</oas-button>
    <oas-button onclick="document.querySelector('#modal-nocancel').setAttribute('visible','')">打开单按钮对话框</oas-button>
  </oas-space>
  <oas-modal id="modal-semantic" type="success" title="操作成功" ok-text="知道了" cancel-text="关闭" focus-ok>
    <p><code>type</code> 渲染语义图标；<code>ok-text</code>/<code>cancel-text</code> 自定义按钮文案；<code>focus-ok</code> 打开时聚焦「确定」。</p>
  </oas-modal>
  <oas-modal id="modal-nocancel" title="仅确定" no-cancel>
    <p><code>no-cancel</code> 隐藏取消按钮，底部仅剩「确定」。</p>
  </oas-modal>
</DemoBlock>

## 事件反馈

<DemoBlock title="事件反馈">
  <oas-button onclick="document.querySelector('#modal-event').setAttribute('visible','')">打开并监听事件</oas-button>
  <oas-modal id="modal-event" title="删除确认" onoas-ok="closeModal('modal-event'); message.success('已删除')" onoas-cancel="closeModal('modal-event'); message.info('已取消')">
    <p>点击「确定」或「取消」，观察右上角消息提示。</p>
  </oas-modal>
</DemoBlock>

## Prompt 输入框

`modal.prompt(options)` 命令式输入框：打开自动聚焦输入框，结果 resolve `{ value, action }`（action：确定为 `confirm`，取消 / ✕ / 遮罩 / Esc 统一为 `cancel`）。支持 `inputValue` / `placeholder` / `inputType`（text / password / number / textarea）/ `inputPattern`（字符串正则校验，先 pattern 后 validator）/ `validator`（返回 `true` 通过、`false` 用默认文案、`string` 即错误文案）。**校验失败保持打开**并显示错误，输入修正后自动清除可再提交；异步 `onOk` 时确定按钮进入 loading。

> **prompt 能力（主路径已默认内含）**：主路径 `@oas-ui/ui/feedback/modal` 已内置 prompt 能力（import 即注册），无需显式引用。若想保留不含 prompt machinery 的纯核瘦身（确认/提示类消费者零开销），可改从纯核入口 `@oas-ui/ui/feedback/modal/core` 引入——它不含该能力，此时调用 `modal.prompt` 返回 `null` 并在 dev 控制台告警一次，需显式引用：
>
> ```ts
> import '@oas-ui/ui/feedback/modal/prompt'
> ```
>
> 或换回主路径。全量入口 `@oas-ui/ui` 与 CDN 反馈族包同样已内含。

<DemoBlock title="prompt 基础输入">
  <oas-space>
    <oas-button type="primary" onclick="openPrompt()">基础输入</oas-button>
    <oas-button onclick="openPromptValidated()">校验失败保持打开</oas-button>
  </oas-space>
</DemoBlock>

<DemoBlock title="prompt 进阶（textarea / password + pattern）">
  <oas-space>
    <oas-button onclick="openPromptTextarea()">意见反馈（textarea）</oas-button>
    <oas-button onclick="openPromptPassword()">设置密码（pattern）</oas-button>
  </oas-space>
</DemoBlock>

## body 滚动锁

打开时锁定 body 滚动（overflow hidden + 滚动条宽度补偿防跳动），关闭还原；多实例嵌套计数，**全部关闭才解锁**。`no-scroll-lock` 可关闭该行为。

<DemoBlock title="body 滚动锁">
  <oas-button type="primary" onclick="document.querySelector('#modal-scroll').setAttribute('visible','')">打开并锁定滚动</oas-button>
  <oas-modal id="modal-scroll" title="滚动锁">
    <p>打开后页面滚动被锁定；关闭后恢复。试试打开状态下滚动页面，内容不再移动。</p>
  </oas-modal>
</DemoBlock>

## 关闭拦截（before-close）

监听可取消的 `oas-before-close`（`event.detail.source` 标明来源：ok / cancel / close-btn / mask / esc），`preventDefault()` 可阻止关闭——表单未保存等数据保护场景。命令式确认框的确定路径由 `onOk` Promise 控制（resolve 才关闭），取消类路径同样可被拦截。

<DemoBlock title="关闭拦截">
  <oas-button type="primary" onclick="document.querySelector('#modal-guard').setAttribute('visible','')">打开表单对话框</oas-button>
  <oas-modal id="modal-guard" title="编辑资料" ok-text="保存">
    <p>点「取消」/ ✕ / 遮罩 / Esc 都会被拦截并提示；点「保存」正常关闭。</p>
    <oas-space direction="vertical" size="small" style="width: 100%">
      <oas-input placeholder="昵称" value="张三"></oas-input>
    </oas-space>
  </oas-modal>
</DemoBlock>

## 关闭入口三开关

`no-esc-close`（禁 Esc）、`no-mask-close`（禁遮罩点击）、`no-close-btn`（隐藏 ✕）——三个关闭入口各自独立可配，把关闭控制权交给宿主。

<DemoBlock title="关闭入口三开关">
  <oas-button onclick="document.querySelector('#modal-switch').setAttribute('visible','')">打开极简对话框</oas-button>
  <oas-modal id="modal-switch" title="仅按钮关闭" no-esc-close no-close-btn>
    <p>Esc 与 ✕ 均不可用（遮罩点击仍可关闭），关闭入口只剩底部按钮。</p>
  </oas-modal>
</DemoBlock>

## 自定义底部（footer 插槽）

`slot="footer"` 有内容时自动隐藏内置确定/取消按钮，底部完全由插槽接管。无论直接放多个 `[slot="footer"]` 子项，还是用单个 `<span>` / `<div>` 包裹多个按钮，组件都会按 `8px`（`--oas-space-2`）间距横向排列；如需自定义对齐或分栏布局，可在文档侧为该包裹元素显式设置 `display` / `justify-content` 等样式覆盖默认表现。

<DemoBlock title="footer 插槽">
  <oas-button type="primary" onclick="document.querySelector('#modal-footer').setAttribute('visible','')">打开自定义底部</oas-button>
  <oas-modal id="modal-footer" title="任务详情">
    <p>底部按钮由插槽完全接管（内置确定/取消自动隐藏）。</p>
    <span slot="footer">
      <oas-button onclick="closeModal('modal-footer'); message.info('已取消')">取消</oas-button>
      <oas-button type="primary" onclick="closeModal('modal-footer'); message.success('已提交')">提交任务</oas-button>
    </span>
  </oas-modal>
</DemoBlock>

## 运行时更新（handle.update）

`handle.update(partialOptions)` 运行时增量更新标题 / 内容 / 按钮文案，不影响已绑定的回调。

<DemoBlock title="handle.update()">
  <oas-button type="primary" onclick="openUpdate()">打开并 3 秒后更新</oas-button>
</DemoBlock>

## 命令式语义 alertdialog

命令式确认框 / prompt 的 dialog 语义为 `role="alertdialog"`（读屏立即打断播报）；声明式 `<oas-modal>` 缺省保持 `dialog`，可用 `role` 属性手动指定。

<DemoBlock title="alertdialog 语义">
  <oas-button onclick="document.querySelector('#modal-alert').setAttribute('visible','')">打开 alertdialog</oas-button>
  <oas-modal id="modal-alert" title="重要操作" role="alertdialog" type="warning">
    <p><code>role="alertdialog"</code>：读屏立即打断当前播报；声明式缺省为 dialog。</p>
  </oas-modal>
</DemoBlock>

## 遮罩样式与顶部贴边

遮罩背景走 `--oas-modal-mask-bg` 变量（缺省 overlay token），`--oas-modal-mask-blur` 可选背景模糊；`position="top"` 让对话框贴视口顶缘（默认靠上偏移 100px，`centered` 时居中）。

<DemoBlock title="遮罩样式 / position top">
  <oas-space>
    <oas-button onclick="document.querySelector('#modal-mask').setAttribute('visible','')">定制遮罩</oas-button>
    <oas-button onclick="document.querySelector('#modal-top').setAttribute('visible','')">顶部贴边</oas-button>
  </oas-space>
  <oas-modal id="modal-mask" title="定制遮罩" style="--oas-modal-mask-bg: rgb(255 77 79 / 0.18); --oas-modal-mask-blur: 2px">
    <p>遮罩背景来自 <code>--oas-modal-mask-bg</code>（此处红色 18% + 2px 模糊）。</p>
  </oas-modal>
  <oas-modal id="modal-top" title="顶部贴边" position="top">
    <p><code>position="top"</code> 让对话框贴视口顶缘；默认靠上偏移 100px（centered 时垂直居中）。</p>
  </oas-modal>
</DemoBlock>

## 层级（z-index）

`z-index` 显式覆盖默认 modal 档位（`--oas-z-modal`）：数值叠加在 `--oas-z-index-base`（config-provider 浮层起始值）之上，对话框恒比遮罩高 1；缺省走默认档位。多实例叠开时可用它精确控制谁在上。

<DemoBlock title="层级覆盖（z-index）">
  <oas-space>
    <oas-button onclick="document.querySelector('#modal-layer-base').setAttribute('visible','')">打开底层对话框（默认档位）</oas-button>
    <oas-button type="primary" onclick="document.querySelector('#modal-layer-top').setAttribute('visible','')">再叠开一个 z-index=3000 的对话框</oas-button>
  </oas-space>
  <oas-modal id="modal-layer-base" title="底层对话框（默认档位）">
    <p>这是默认层级的对话框。点上面的按钮再叠开一个显式 <code>z-index</code> 的对话框，观察覆盖关系。</p>
  </oas-modal>
  <oas-modal id="modal-layer-top" title="顶层对话框" z-index="3000">
    <p><code>z-index="3000"</code>：遮罩与对话框层级显式抬升（对话框仍比遮罩高 1），盖在底层对话框之上；Esc 先关最上层。</p>
  </oas-modal>
</DemoBlock>

## 关闭来源事件

`oas-close` 携带 `detail.source`（ok / cancel / close-btn / mask / esc / programmatic）与 `detail.action`（confirm / cancel / close）；非确定路径保留 `oas-cancel`（旧语义）。

<DemoBlock title="关闭来源">
  <oas-button onclick="document.querySelector('#modal-source').setAttribute('visible','')">打开并观察来源</oas-button>
  <oas-modal id="modal-source" title="关闭来源">
    <p>分别用确定 / 取消 / ✕ / 遮罩 / Esc 关闭，观察右上角来源消息。</p>
  </oas-modal>
</DemoBlock>

## 开合动画

打开 / 关闭默认播放 **fade + scale** 动画（只走 `transform`/`opacity`，`prefers-reduced-motion` 下自动停用）。`oas-open` 在打开开始派发，`oas-after-open` / `oas-after-close` 在动画结束后派发——命令式对话框据此「等动画结束再卸载」。`transition` 可选预设：`zoom`（默认，淡入 + 缩放）/ `fade`（仅淡入淡出）/ `none`（无过渡、即时显隐）。

<DemoBlock title="开合动画 + 生命周期事件">
  <oas-button type="primary" onclick="document.querySelector('#modal-anim').setAttribute('visible','')">打开（观察动画与事件）</oas-button>
  <oas-modal id="modal-anim" title="开合动画">
    <p>默认 fade + scale 动画；右上角消息展示 <code>oas-after-open</code> / <code>oas-after-close</code>（动画结束才派发）。</p>
  </oas-modal>
</DemoBlock>

<DemoBlock title="transition 预设（fade / none）">
  <oas-space>
    <oas-button onclick="document.querySelector('#modal-fade').setAttribute('visible','')">fade（仅透明度）</oas-button>
    <oas-button onclick="document.querySelector('#modal-none').setAttribute('visible','')">none（即时显隐）</oas-button>
  </oas-space>
  <oas-modal id="modal-fade" title="fade 动画" transition="fade">
    <p><code>transition="fade"</code>：只做透明度过渡，不做缩放。</p>
  </oas-modal>
  <oas-modal id="modal-none" title="无动画" transition="none">
    <p><code>transition="none"</code>：打开 / 关闭即时显隐（适合高性能或降级场景）。</p>
  </oas-modal>
</DemoBlock>

## 点击位置动画原点

打开瞬间会记录触发指针的位置，对话框从该点向外展开（`transform-origin` 指向点击处）；键盘 / 编程打开时回退居中展开。

<DemoBlock title="点击位置动画原点">
  <oas-button type="primary" onclick="document.querySelector('#modal-origin').setAttribute('visible','')">点这里打开（动画从按钮处展开）</oas-button>
  <oas-modal id="modal-origin" title="从点击处展开">
    <p>缩放动画的原点跟随最近一次点击位置：从你点击的按钮处向外展开，而不是固定在中心。</p>
  </oas-modal>
</DemoBlock>

## 非模态（no-mask）

`no-mask`：**遮罩不渲染 + 焦点陷阱关闭 + 打开不抢焦点**（语义对齐原生 `<dialog>.show()`，适合通知 / 画布辅助等非中断场景）。关闭通道照常（✕ / 底部按钮 / Esc；Esc 可另行用 `no-esc-close` 关闭）。

<DemoBlock title="no-mask 非模态">
  <oas-button onclick="document.querySelector('#modal-nonmask').setAttribute('visible','')">打开非模态对话框</oas-button>
  <oas-modal id="modal-nonmask" title="非模态通知" no-mask position="top">
    <p>无遮罩、焦点不被圈禁——页面其余部分仍可交互（试试打开后点页面上的按钮）。</p>
  </oas-modal>
</DemoBlock>

## 拖拽钳制（keep in viewport）

对话框可拖拽时，坐标被**钳制在视口内**（默认开启）：即使大幅拖动也不会整框拖出视口找不回。

<DemoBlock title="拖拽钳制">
  <oas-button type="primary" onclick="document.querySelector('#modal-clamp').setAttribute('visible','')">打开并拖拽</oas-button>
  <oas-modal id="modal-clamp" title="拖拽钳制" draggable>
    <p>按住标题栏随便拖：对话框始终留在视口内（右 / 下边缘被钳住），不会拖出找不回。</p>
  </oas-modal>
</DemoBlock>

## 声明式 trigger

`trigger="元素id"` 把任意页面元素绑定为打开触发器：点击该元素即 `setAttribute('visible')`（纯语法糖，不改变受控模型——关闭仍需宿主移除 `visible`）。

<DemoBlock title="声明式 trigger">
  <oas-button id="modal-trigger-btn" type="success">点我打开（trigger 绑定）</oas-button>
  <oas-modal id="modal-triggered" title="trigger 打开" trigger="modal-trigger-btn">
    <p>这个按钮没有写任何 onclick——由 <code>oas-modal</code> 的 <code>trigger</code> 属性自动绑定点击打开。</p>
  </oas-modal>
</DemoBlock>

## 尺寸预设与全屏断点

`size` 预设档位：`sm`（400px）/ `lg`（720px），显式 `width` 优先。`fullscreen-breakpoint="800"`：**视口宽度低于阈值自动进入全屏**（拖宽视口自动还原），移动端窄屏适配无需 JS 监听。

<DemoBlock title="尺寸预设 sm / lg">
  <oas-space>
    <oas-button onclick="document.querySelector('#modal-size-sm').setAttribute('visible','')">size=sm</oas-button>
    <oas-button onclick="document.querySelector('#modal-size-lg').setAttribute('visible','')">size=lg</oas-button>
  </oas-space>
  <oas-modal id="modal-size-sm" title="小尺寸" size="sm">
    <p><code>size="sm"</code>：宽度 400px。</p>
  </oas-modal>
  <oas-modal id="modal-size-lg" title="大尺寸" size="lg">
    <p><code>size="lg"</code>：宽度 720px。</p>
  </oas-modal>
</DemoBlock>

<DemoBlock title="fullscreen-breakpoint">
  <oas-button onclick="document.querySelector('#modal-bp').setAttribute('visible','')">打开（把窗口缩窄到 800px 以下试试）</oas-button>
  <oas-modal id="modal-bp" title="窄屏自动全屏" fullscreen-breakpoint="800" width="640px">
    <p><code>fullscreen-breakpoint="800"</code>：视口宽度低于 800px 自动铺满全屏（无圆角、忽略宽度）；拉宽后自动还原为常规对话框。</p>
  </oas-modal>
</DemoBlock>

## 回车确认（confirm-on-enter）

`confirm-on-enter`（显式开启，默认关）：弹窗内**没有文本输入控件**时按 Enter 触发「确定」（loading 中忽略；焦点在按钮上时交还按钮原生激活，避免重复触发）。适合快速确认类对话框。

<DemoBlock title="confirm-on-enter">
  <oas-button type="primary" onclick="document.querySelector('#modal-enter').setAttribute('visible','')">打开（先点内容区再回车）</oas-button>
  <oas-modal id="modal-enter" title="回车即确认" confirm-on-enter onoas-ok="closeModal('modal-enter'); message.success('回车确认成功')">
    <p>点击正文空白处让焦点离开按钮，再按 <code>Enter</code> —— 等同点击「确定」。弹窗内若放了输入框，Enter 不会被劫持。</p>
  </oas-modal>
</DemoBlock>

## 拦截抖动反馈（shake）

`oas-before-close` 被 `preventDefault()` 拦截（数据保护等场景）时，对话框播放一次**水平抖动**提示「这条关闭路径不可用」；动画结束后自动移除，可重复触发。

<DemoBlock title="shake 防误关反馈">
  <oas-button onclick="document.querySelector('#modal-shake').setAttribute('visible','')">打开并尝试关闭</oas-button>
  <oas-modal id="modal-shake" title="受保护表单">
    <p>此对话框拦截取消类关闭：点「取消」/ ✕ / Esc 会看到对话框抖动提示，不会真的关闭。</p>
  </oas-modal>
</DemoBlock>

## 自定义关闭图标（close-icon 插槽）

`slot="close-icon"` 覆盖默认 ✕，富内容自定义关闭图标（`aria-label` 语义保持）。

<DemoBlock title="close-icon 插槽">
  <oas-button onclick="document.querySelector('#modal-closeicon').setAttribute('visible','')">打开自定义关闭图标</oas-button>
  <oas-modal id="modal-closeicon" title="自定义关闭图标">
    <p>右上角关闭图标由插槽接管（此处为自定义样式）。</p>
    <span slot="close-icon" style="display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; border-radius: 50%; background: var(--oas-color-danger); color: var(--oas-color-text-on-primary); font-size: 12px; line-height: 1;">✕</span>
  </oas-modal>
</DemoBlock>

## options 选项模式

`modal.options({ items, type })` 命令式选择框：确认框内嵌选项组，结果 resolve `{ value, action }`。`type`：`radio`（单选，`value` 为字符串）/ `checkbox`（多选，数组）/ `toggle`（开关组，数组）；支持 `disabled` 项、异步 `onOk` loading、`close()` / `update()` 句柄（与 prompt 同形态）。

<DemoBlock title="options 单选 / 多选 / 开关">
  <oas-space>
    <oas-button type="primary" onclick="openOptionsRadio()">单选（radio）</oas-button>
    <oas-button onclick="openOptionsCheckbox()">多选（checkbox）</oas-button>
    <oas-button type="success" onclick="openOptionsToggle()">开关组（toggle）</oas-button>
  </oas-space>
</DemoBlock>

## 渲染策略

`destroy-on-close` 关闭后清空内容节点（下次打开前重新填充）。`portal` 缺省 `on`：未设 `append-to` 时打开即把遮罩与对话框挂入 `document.body`（组件处于浏览器全屏子树内时挂入该全屏容器）下的独立 portal 宿主，脱离 `transform` / `overflow: hidden` 等祖先包含块与裁切；关闭动画播完后宿主回收、插槽按原文档序还原。显式 `append-to` 优先于 `portal` 开关，可把对话框挂载到指定容器；设 `portal="off"` 回退组件 shadow 原位（SSR 渲染段与内嵌他组件 shadow 内恒原位）。

portal 态下面板位于 `.oas-portal-modal` 宿主的 shadow 内：样式定制首选 CSS 变量（随面板自动转发，明暗主题切换自动跟随）；文档级 `::part` 选择器改用 `.oas-portal-modal::part(dialog)` 等宿主类选择器（`portal="off"` 原位态仍可用 `oas-modal::part(dialog)`）。

> **原生 top-layer 试点（opt-in）**：设 `top-layer` 后，模态经 `<dialog>.showModal()` 挂入浏览器 top-layer（`no-mask` 非模态改用 Popover API 进 top-layer 而不锁背景），嵌套浮层自动归入该 `<dialog>`；不支持的环境自动回退共享 `div` portal。

<DemoBlock title="destroy-on-close / 显式 append-to">
  <oas-space>
    <oas-button onclick="fillModalDestroy(); document.querySelector('#modal-destroy').setAttribute('visible','')">destroy-on-close</oas-button>
    <oas-button onclick="document.querySelector('#modal-portal').setAttribute('visible','')">显式 append-to</oas-button>
  </oas-space>
  <oas-modal id="modal-destroy" title="重渲染" destroy-on-close>
    <p>关闭后内容被清空；再次打开前由按钮重新填充。</p>
  </oas-modal>
  <oas-modal id="modal-portal" title="显式挂载到 body" append-to="body">
    <p>未设 append-to 时缺省即挂载 body 级 portal；显式 append-to 可指定任意目标容器。</p>
  </oas-modal>
</DemoBlock>

## 背景可交互（inert-background="off"）

`inert-background` 缺省 `on`——打开时沿模态祖先链对背景兄弟子树施加 `inert`，阻断读屏虚拟光标、页内查找（Ctrl+F）与语音控制触达背景；设为 `off` 回退为不改背景，适合非中断辅助面板（遮罩仍在；需直接点击背景时配合 `no-mask`）。

<DemoBlock title="背景可交互（inert-background=off）">
  <oas-space size="small">
    <oas-button type="primary" onclick="document.querySelector('#modal-inert-off').setAttribute('visible','')">打开辅助面板</oas-button>
    <input id="modal-inert-bg-input" placeholder="背景输入框" aria-label="背景输入框" style="padding: 6px 12px; border: 1px solid var(--oas-color-border); border-radius: var(--oas-radius-md); background: var(--oas-color-bg); color: var(--oas-color-text-primary)">
  </oas-space>
  <oas-modal id="modal-inert-off" title="非中断辅助面板" inert-background="off">
    <p>当前 <code>inert-background="off"</code>：背景未设 <code>inert</code>，读屏与查找可触达背景；点下方按钮可聚焦背景输入框（默认 <code>on</code> 时背景聚焦会被阻断）。</p>
    <oas-space size="small">
      <oas-button size="small" onclick="document.getElementById('modal-inert-bg-input').focus(); document.getElementById('modal-inert-off-status').textContent = document.activeElement.id === 'modal-inert-bg-input' ? '背景输入框已聚焦（未屏蔽）' : '背景聚焦被阻断'">尝试聚焦背景输入框</oas-button>
      <oas-tag id="modal-inert-off-status" type="info">尚未尝试</oas-tag>
    </oas-space>
  </oas-modal>
</DemoBlock>

## 焦点陷阱与滚动锁开关

`initial-focus` 指定打开时聚焦的元素（CSS 选择器，面板内优先、其次 light DOM，无匹配回退默认焦点）；`no-focus-trap` 关闭 Tab 焦点圈禁（焦点交给宿主自管的场景）；`no-scroll-lock` 关闭 body 滚动锁（页面可继续滚动）。

<DemoBlock title="initial-focus / no-focus-trap / no-scroll-lock">
  <oas-button type="primary" onclick="document.querySelector('#modal-focus').setAttribute('visible','')">打开即聚焦输入框</oas-button>
  <oas-modal id="modal-focus" title="新建任务" initial-focus="#modal-task-name" no-focus-trap no-scroll-lock>
    <oas-input id="modal-task-name" placeholder="任务名称"></oas-input>
    <p>打开后焦点直接落在输入框（<code>initial-focus</code>）；不圈禁 Tab、不锁页面滚动。</p>
  </oas-modal>
</DemoBlock>

## 媒体区（media 插槽）

`slot="media"` 提供正文顶部的媒体区（图标 / 插图 / 缩略图等富媒体），**有内容才显示**——未提供内容时该区域不渲染、不占位。

<DemoBlock title="media 媒体插槽">
  <oas-button type="primary" onclick="document.querySelector('#modal-media').setAttribute('visible','')">打开带媒体区对话框</oas-button>
  <oas-modal id="modal-media" title="媒体区示例">
    <svg slot="media" width="64" height="64" viewBox="0 0 24 24" aria-hidden="true" style="color: var(--oas-color-primary)"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm-1 14.5-4-4 1.4-1.4 2.6 2.6 5.6-5.6L18 9.5 11 16.5Z" fill="currentColor"/></svg>
    <p>顶部媒体区来自 <code>slot="media"</code>；未提供内容时该区域不渲染、不留白。</p>
  </oas-modal>
</DemoBlock>

## 页脚吸底（sticky-footer）

`sticky-footer` 让正文区在 `--oas-modal-body-max-height`（默认 `60vh`）内滚动，页脚常驻对话框底部、不随正文滚走（全屏态自动豁免该限高）。**默认关闭**——不设时布局与原来完全一致；可在宿主上覆盖该变量调整正文滚动区高度。

<DemoBlock title="sticky-footer 页脚吸底">
  <oas-button type="primary" onclick="document.querySelector('#modal-sticky').setAttribute('visible','')">打开长内容对话框</oas-button>
  <oas-modal id="modal-sticky" title="服务条款" sticky-footer>
    <div style="height: 90vh; display: flex; align-items: center; justify-content: center; color: var(--oas-color-text-secondary)">
      <p>正文很长（此块高 90vh）：正文区在限定高度内滚动，底部按钮始终吸底可见。</p>
    </div>
  </oas-modal>
</DemoBlock>

<script setup>
import { onMounted } from 'vue'
onMounted(async () => {
  const { message, confirm, modal, destroyAllModal } = await import('@oas-ui/ui')
  window.message = message
  window.modal = modal
  window.destroyAllModal = destroyAllModal
  window.closeModal = (id) => document.getElementById(id).removeAttribute('visible')
  window.openConfirmModal = () =>
    confirm({ title: '确认操作', content: '模拟异步确认流程：确定 resolve、取消 reject。' })
      .then(() => message.success('已确认'))
      .catch(() => message.info('已取消'))
  window.openConfirmLoading = () =>
    confirm({
      title: '确认提交',
      content: '模拟异步提交：点击确定后 OK 按钮进入 loading，1.5 秒后自动关闭。',
      onOk: () => new Promise((resolve) => setTimeout(resolve, 1500)),
    })
      .then(() => message.success('提交成功'))
      .catch(() => message.info('已取消'))
  window.openModalConfirm = () =>
    modal.confirm({
      title: '确认操作',
      content: '该操作无法撤销，是否继续？',
      onOk: () => message.success('已确认'),
      onCancel: () => message.info('已取消'),
    })
  window.openModalConfirmDelete = () =>
    modal.confirm({
      title: '删除文件',
      content: '删除后不可恢复',
      okText: '狠心删除',
      cancelText: '再想想',
      onOk: () => message.success('已删除'),
    })
  window.openModalLoading = () =>
    modal.success({
      title: '提交订单',
      content: '点击确定后进入 loading，1.5 秒后自动关闭。',
      onOk: () =>
        new Promise((resolve) =>
          setTimeout(() => {
            message.success('提交成功')
            resolve()
          }, 1500),
        ),
    })
  window.openModalMany = () => {
    modal.confirm({ title: '确认框 1', content: '第一个确认框' })
    modal.confirm({ title: '确认框 2', content: '第二个确认框' })
    modal.success({ title: '确认框 3', content: '第三个确认框' })
  }

  // —— 一期能力演示：prompt / update / 事件反馈 ——
  window.openPrompt = () => {
    modal
      .prompt({
        title: '请输入项目名称',
        inputValue: 'oas-ui',
        placeholder: '项目名',
        validator: (v) => v.trim() !== '' || '不能为空',
      })
      .then((r) => {
        if (r.action === 'confirm') message.success(`输入：${r.value}`)
        else message.info('已取消')
      })
  }
  window.openPromptValidated = () => {
    modal
      .prompt({
        title: '设置昵称',
        placeholder: '至少 4 个字符',
        validator: (v) => v.length >= 4 || '昵称至少 4 个字符',
      })
      .then((r) => {
        if (r.action === 'confirm') message.success(`昵称：${r.value}`)
      })
  }
  window.openPromptTextarea = () => {
    modal
      .prompt({
        title: '意见反馈',
        inputType: 'textarea',
        placeholder: '请描述你的建议…',
        validator: (v) => v.trim().length >= 10 || '至少输入 10 个字符',
      })
      .then((r) => {
        if (r.action === 'confirm') message.success('反馈已提交')
      })
  }
  window.openPromptPassword = () => {
    modal
      .prompt({
        title: '设置密码',
        inputType: 'password',
        placeholder: '8-16 位，仅由字母和数字组成',
        inputPattern: '^(?=.*[A-Za-z])(?=.*\\d)(?:[A-Za-z\\d]{8,16})$',
        inputErrorMessage: '需 8-16 位、仅由字母和数字组成且同时包含两类',
      })
      .then((r) => {
        if (r.action === 'confirm') message.success('密码设置成功')
      })
  }
  window.openUpdate = () => {
    const handle = modal.confirm({
      title: '处理中…',
      content: '3 秒后自动更新标题与文案。',
      onOk: () => message.success('已完成'),
    })
    setTimeout(() => {
      handle.update({
        title: '处理完成',
        content: '状态已更新，点击「完成」结束。',
        okText: '完成',
      })
    }, 3000)
  }
  window.fillModalDestroy = () => {
    const el = document.getElementById('modal-destroy')
    if (el.children.length === 0) {
      el.innerHTML = '<p>重新填充的内容（来自 fillModalDestroy）。</p>'
    }
  }

  // 关闭拦截：确定放行，其余来源拦截提示
  const guard = document.getElementById('modal-guard')
  guard.addEventListener('oas-before-close', (e) => {
    if (e.detail.source === 'ok') return
    e.preventDefault()
    message.warning('有未保存的修改，请先保存再关闭')
  })

  // 关闭来源：右上角反馈 source + action
  const sourceModal = document.getElementById('modal-source')
  sourceModal.addEventListener('oas-close', (e) => {
    const { source, action } = e.detail
    message.info(`关闭来源：${source}（action=${action}）`)
  })

  // —— 二期能力演示：动画事件 / shake 拦截 / options ——
  const animModal = document.getElementById('modal-anim')
  animModal.addEventListener('oas-after-open', () => message.success('已打开（oas-after-open：动画结束）'))
  animModal.addEventListener('oas-after-close', () => message.info('已关闭（oas-after-close：动画结束）'))

  // shake：拦截取消类关闭（可见抖动反馈由组件自动播放）
  const shakeModal = document.getElementById('modal-shake')
  shakeModal.addEventListener('oas-before-close', (e) => {
    if (e.detail.source === 'ok') return
    e.preventDefault()
    message.warning('有未保存的修改：此路径不可关闭')
  })

  // 可最大化：oas-maximize 事件反馈（detail.maximized 标明状态）
  document.getElementById('modal-max')?.addEventListener('oas-maximize', (e) => {
    message.info(e.detail.maximized ? '已最大化（等同 fullscreen）' : '已还原')
  })

  window.openOptionsRadio = () => {
    modal
      .options({
        title: '选择处理优先级',
        type: 'radio',
        items: [
          { label: '低（随手处理）', value: 'low' },
          { label: '中（24h 内）', value: 'medium', checked: true },
          { label: '高（立即处理）', value: 'high' },
          { label: '紧急（已禁用）', value: 'urgent', disabled: true },
        ],
        onOk: (v) => message.success(`优先级：${v}`),
      })
      .then((r) => {
        if (r.action === 'cancel') message.info('已取消')
      })
  }
  window.openOptionsCheckbox = () => {
    modal
      .options({
        title: '选择通知渠道',
        type: 'checkbox',
        items: [
          { label: '站内信', value: 'inbox', checked: true },
          { label: '邮件', value: 'mail' },
          { label: '短信', value: 'sms' },
        ],
        onOk: (v) => message.success(`已选择：${(Array.isArray(v) ? v.join('、') : v) || '无'}`),
      })
      .then((r) => {
        if (r.action === 'cancel') message.info('已取消')
      })
  }
  window.openOptionsToggle = () => {
    modal
      .options({
        title: '免打扰时段',
        type: 'toggle',
        items: [
          { label: '夜间免打扰（22:00-08:00）', value: 'night' },
          { label: '周末免打扰', value: 'weekend', checked: true },
        ],
        onOk: (v) => message.success(`开启：${(Array.isArray(v) ? v.join('、') : v) || '无'}`),
      })
      .then((r) => {
        if (r.action === 'cancel') message.info('已取消')
      })
  }
})
</script>

## API

### oas-modal

#### 属性

| 属性 | 说明 | 类型 | 默认值 |
| --- | --- | --- | --- |
| `append-to` | 显式 portal 挂载点：把遮罩与对话框移入目标容器（`body` 或 CSS 选择器）内的独立 shadow（样式作用域保真），优先于 `portal` 开关；选择器未命中时移回组件 shadow 原位 | — | — |
| `cancel-text` | 取消按钮文案；缺省走 locale `modal.cancel` | — | — |
| `centered` | 对话框垂直居中显示 | `boolean` | — |
| `confirm-on-enter` | 显式开启后回车触发确定（仅最上层响应；弹窗内无文本输入控件且焦点不在按钮/链接等原生交互控件上才生效，防双触发；默认关闭） | `boolean` | — |
| `destroy-on-close` | 关闭动画完成后清空宿主子内容（下次打开重新渲染） | `boolean` | — |
| `draggable` | 可通过标题栏拖动对话框 | `boolean` | — |
| `focus-ok` | 打开时焦点移入「确定」按钮（默认移入「取消」按钮） | `boolean` | — |
| `fullscreen` | 全屏显示：对话框铺满视口、无圆角与边距（优先级高于 width / centered / draggable） | `boolean` | — |
| `fullscreen-breakpoint` | 视口宽度低于该阈值（px）时自动全屏（打开期间随 resize 重算；与显式 `fullscreen` 取并集） | — | — |
| `inert-background` | 模态背景 inert 屏蔽：默认 `on`——打开（无 `no-mask`）时沿模态祖先链对背景兄弟子树施加 `inert`（跨 Shadow DOM 判定，阻断读屏虚拟光标/页内查找触达背景，嵌套模态仅栈顶豁免，关闭/断连精确还原宿主原有 `inert`）；`off` 回退不改背景 | `string` | `on` |
| `initial-focus` | 打开时聚焦指定选择器元素（对话框内优先，其次宿主 light DOM）；未设置回落 `focus-ok` / 取消按钮 / 确定 / ✕ | — | — |
| `loading` | 确定按钮进入 loading 态（禁用 + 转圈），禁止重复触发确定 | `boolean` | — |
| `maximizable` | 标题栏显示最大化/还原按钮：最大化等同 fullscreen 语义，再点还原；显式 fullscreen 下隐藏 | `boolean` | — |
| `no-cancel` | 隐藏取消按钮（底部仅剩「确定」；语义变体确认框内置） | `boolean` | — |
| `no-close-btn` | 隐藏标题栏 ✕ 关闭按钮 | `boolean` | — |
| `no-esc-close` | 禁用 Esc 关闭（Esc 仅由最上层可见 modal 响应） | `boolean` | — |
| `no-focus-trap` | 关闭焦点陷阱（Tab 不再圈定在对话框内） | `boolean` | — |
| `no-footer` | 隐藏底部操作按钮 | `boolean` | — |
| `no-mask` | 无遮罩非模态：遮罩不渲染、焦点陷阱关闭、打开时不抢焦点（对齐 HTML dialog.show()，可与页面其余部分交互） | `boolean` | — |
| `no-mask-close` | 禁用点击遮罩关闭 | `boolean` | — |
| `no-scroll-lock` | 打开时不锁定 body 滚动（默认锁定时带滚动条宽度补偿，防布局跳动） | `boolean` | — |
| `ok-text` | 确定按钮文案；缺省走 locale `modal.ok` | — | — |
| `portal` | portal 开关：默认 `on`——未设 `append-to` 时打开即把遮罩与对话框挂入 `document.body`（或组件所在全屏容器）下的独立 portal 宿主（注入同份样式、桥接全部插槽并转发主题变量与排版上下文），关闭动画播完后拆回组件 shadow；`off` 回退组件 shadow 原位。显式 `append-to` 优先于本开关；SSR 渲染段与内嵌他组件 shadow（`getRootNode() !== document`）恒原位 | `string` | `on` |
| `position` | 垂直定位：`top` 贴视口顶缘；缺省距顶 100px；与 `centered` 同设时 `top` 规则后置生效 | — | — |
| `role` | 对话框 ARIA 角色（默认 `dialog`；语义变体确认场景可设 `alertdialog`） | `string` | `dialog` |
| `size` | 尺寸预设：`sm`（400px）/ `lg`（720px），`small`/`large` 分别等价 `sm`/`lg`；`width` 显式值优先；非法值回落主题默认 520px | — | — |
| `sticky-footer` | 页脚吸底：正文区在 `--oas-modal-body-max-height`（默认 60vh）内滚动、页脚常驻对话框底部不随正文滚走；全屏态（data-fullscreen）自动豁免该限高。默认关闭——不设时布局不变（非破坏） | — | — |
| `title` | 标题文案（渲染进可见标题区；读取后即从宿主移除，不残留原生悬浮提示；清空传空串）；富内容用 slot="title" | `string` | — |
| `top-layer` | 原生顶层后端试点（opt-in，布尔属性）：开启且环境支持时，模态以 `<dialog>.showModal()` 挂入浏览器 top-layer（`no-mask` 非模态改用 Popover API 进 top-layer 而不锁背景），嵌套浮层自动归入所属顶层宿主；不支持环境自动回退共享 `div` portal | `boolean` | — |
| `transition` | 开合动画预设：`zoom`（默认，淡入 + 缩放，缩放原点跟随打开前的点击位置）/ `fade`（仅透明度）/ `none`（无过渡即时显隐） | — | — |
| `trigger` | 声明式触发元素 id：点击该元素设置 `visible` 打开弹窗（不动受控模型）；元素不存在时静默，后续 update 重试 | — | — |
| `type` | 语义变体：`info`/`success`/`warning`/`error`，正文顶部渲染对应语义图标 | `ModalVariant` | — |
| `visible` | 是否显示 | `boolean` | — |
| `width` | 对话框宽度（px 或百分比） | — | — |
| `z-index` | 显式层级基准（叠加在 `--oas-z-index-base` 之上，对话框比遮罩高 1；缺省走 `--oas-z-modal` 档位） | — | — |

#### 方法

| 方法 | 签名 | 说明 |
| --- | --- | --- |
| `getModalCapability` | `getModalCapability(name: string): T \| null` | 按名取已注入能力 controller（命令式层委托点；未 import 对应能力返回 null） |
| `close` | `close(source: ModalCloseSource): void` | 关闭请求（确定/取消/✕/遮罩/Esc/编程）：cancelable oas-before-close 拦截， |
| `applyZ` | `applyZ(): void` | z-index 计算：显式 z-index 属性覆盖默认 modal 档位（--oas-z-modal）； |

#### 事件

| 事件 | 说明 |
| --- | --- |
| `oas-after-close` | 关闭动画完成（规范名，对齐 after-* 家族），`detail` 无；destroy-on-close 清空内容在此之后 |
| `oas-after-open` | 打开动画完成（规范名，对齐 after-* 家族），`detail` 无；等价 oas-opened |
| `oas-before-close` | 关闭请求前派发（确定/取消/✕/遮罩/Esc），`cancelable`，`detail: { source }`；preventDefault 阻止关闭并触发对话框 shake 提示（programmatic 关闭绕过拦截） |
| `oas-cancel` | 取消：取消按钮 / ✕ / 遮罩点击 / Esc |
| `oas-close` | 开始关闭时派发，`detail: { source, action }`（source: `ok`/`cancel`/`close-btn`/`mask`/`esc`/`programmatic`；action: `confirm`/`cancel`/`close`） |
| `oas-closed` | 【兼容别名】关闭动画完成，等价 oas-after-close；后续版本移除 |
| `oas-maximize` | 最大化/还原切换时派发，`detail: { maximized }` |
| `oas-ok` | 点击「确定」 |
| `oas-open` | 开始打开时派发（锁滚动、焦点移入之后），`detail` 无 |
| `oas-opened` | 【兼容别名】打开动画完成，等价 oas-after-open；后续版本移除 |

#### 插槽

| 名称 | 说明 |
| --- | --- |
| 默认 | 对话框主体内容 |
| `close-icon` | 自定义关闭图标（替代默认 ✕） |
| `description` | 描述文案（标题下方说明） |
| `footer` | 底部操作区 |
| `media` | 媒体区插槽（图标 / 插图 / 缩略图等富媒体），正文顶部居中；有内容才显示，无内容不占位 |
| `title` | 标题富内容插槽，有内容时覆盖 title 属性文案 |

#### CSS 变量

| CSS 变量 | 默认值 |
| --- | --- |
| `--oas-glass-blur` | `none` |
| `--oas-glass-ring` | `transparent` |
| `--oas-modal-body-max-height` | `60vh` |
| `--oas-modal-mask-bg`（派生） | `var(--oas-color-overlay)` |
| `--oas-modal-mask-blur` | `0px` |
| `--oas-modal-max-height` | `90vh` |
| `--oas-modal-origin-x` | `center` |
| `--oas-modal-origin-y` | `center` |

#### 反例与边界

- 把非阻断提示（保存成功、轻量通知）做成 modal：打断流程、抢焦点并锁背景滚动；轻量反馈用消息类组件，只有需要用户确认或阻断当前流程时才用 modal。
- 在 modal 内放 `virtual` + `open` 的受控浮层（如 virtual 模式的 tooltip）却期望 Esc 先关浮层：`virtual` 下 `open` 全由宿主自管，组件不代关且不吞 Esc，按键会直接关闭 modal；宿主应自行维护 open 并在遮罩/外点/快捷键时关闭。
- 嵌套模态直接 `remove()` 或自制遮罩切换、不走 `visible` 关闭路径：焦点归还守卫、背景 inert 还原与 Esc 栈都不会触发；关闭应移除 `visible` 或走组件关闭入口，内层关闭时由组件把焦点归还到打开它的元素（仍有上层可见模态时守卫不让焦点被抢回）。
- 不设 `title` 也不提供 `title` 插槽：dialog 的 `aria-labelledby` 指向的标题区为空，读屏只播报「对话框」；提供简洁标题或 `title` 插槽，确认类场景可设 `role="alertdialog"`。

#### 无障碍状态与对比度

| 目标 | 准则 | 要求 | 覆盖状态 |
| --- | --- | --- | --- |
| 标题 / 正文 / 描述文字 | WCAG 2.1 1.4.3 | 4.5:1 | Rest |
| 底部操作按钮文字 | WCAG 2.1 1.4.3 | 4.5:1 | Rest / Hover / Pointer down |
| 关闭 / 最大化图标与焦点环 | WCAG 2.1 1.4.11 | 3:1 | Rest / Hover / Focus-visible |
| 焦点圈禁与关闭归还触发元素（焦点顺序） | WCAG 2.1 2.4.3 | — | Open / Focus-visible |

## 备注

- 选项：`{ title?, content?, okText?, cancelText?, onOk?, onCancel? }`。`content` 为纯文本；`onOk` 返回 Promise 时确定按钮进入 loading（resolve 关闭、reject 保持打开可重试或取消）。
- 返回 `{ close() }` 句柄：编程关闭当前实例，不触发 `onOk` / `onCancel`。
- 挂载到最近 `oas-app` 容器（无则 `body`）；多实例可叠放；命令式实例在关闭动画结束（`oas-after-close`）后才卸载。

`role="dialog"` + `aria-modal="true"`，打开时焦点移入「取消」按钮（`focus-ok` 时移入「确定」按钮），关闭后还原。
