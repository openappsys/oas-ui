---
description: 移动端触觉反馈（haptics 属性、档位、全局开关、reduced-motion 与设备门控）、视口高度单位（vh / svh / dvh 的差异、字面量双声明与 @supports 门控两种回退写法、浏览器下限）与移动端形态组件（Ⓜ）标识说明：10 个移动端形态组件清单，以及 cart / sku / submit-bar 等双端通用组件不标识的界定。
---

# 移动端适配：触觉反馈与视口单位

移动浏览器的两条「手感」差异值得单独说明：**能不能震**（触觉反馈通道，Android 有、iOS 没有）与**可视高度是多少**（地址栏 / 工具栏伸缩导致 `vh` 与真实可见高度不一致）。本页说明 OAS-UI 的两套约定。

## 移动端形态组件（`Ⓜ`）

文档站用 <span class="mobile-badge" title="移动端形态组件">Ⓜ</span> 标识**移动端形态组件**：为移动端 / H5 交互惯例设计，推荐在移动端场景使用；桌面端可正常渲染，但通常有更合适的桌面替代件。标识见组件总览页图例与侧栏。

**`Ⓜ` 不等于「仅限移动端」**：`safe-area` / `status-bar` 依赖 `env(safe-area-inset-*)`（桌面端无刘海与手势区插入量），基本只在移动宿主有意义；其余 8 个在桌面端均支持鼠标与物理键盘（如 `pull-refresh` 鼠标拖拽、`swipe-cell` 拖拽与 Tab 聚焦展开、`picker` 滚轮与方向键、`number-keyboard` 物理键盘输入），标注 `Ⓜ` 是因为其主形态为移动端交互惯例、桌面端通常有更顺手的替代件（刷新按钮、侧边栏、行内 hover 操作、Select/Cascader、Modal/Drawer、锚定 Popover 等），而非桌面端不可用。

| 组件 | 一句话定位 |
| --- | --- |
| [SafeArea 安全区占位](/components/safe-area) | 按 `env(safe-area-inset-*)` 预留刘海 / 底部手势区高度 |
| [StatusBar 状态栏占位](/components/status-bar) | 预留顶部状态栏高度，插槽放宿主绘制的状态内容 |
| [PullRefresh 下拉刷新](/components/pull-refresh) | 列表滚到顶部继续下拉露出指示区，释放触发刷新 |
| [BottomNavigation 底部导航](/components/bottom-navigation) | 移动 App 式底部导航栏 |
| [SwipeCell 滑动操作](/components/swipe-cell) | 列表项横滑露出操作按钮组 |
| [NumberKeyboard 数字键盘](/components/number-keyboard) | 自定义数字 / 车牌号键盘 |
| [BottomSheet 底部抽屉](/components/bottom-sheet) | 底部弹出的移动端抽屉承载件 |
| [Picker 滚轮选择器](/components/picker) | 移动式滚轮列选择（独立多列 / 级联树） |
| [ShareSheet 分享面板](/components/share-sheet) | 底部弹出宫格渠道 + 取消 |
| [GoodsAction 商品导航](/components/goods-action) | 商品详情底部导航（icon 按钮组 + 主按钮组） |

`cart` / `sku` / `submit-bar` 以及 `select` / `date-picker` / `sidebar` / `filter` 等是双端通用 / 自适应组件（窄屏自动切形态，或双端都有成熟形态），**不标 `Ⓜ`**。`index-bar` 同样不标：它是分节列表 + 字母/分节索引轨（Pointer Events 统一鼠标/触屏 + 完整键盘导航），移动端通讯录与桌面端字体列表（A–Z 跳转）、滤镜/素材库、长设置面板均适用。`search-bar` 也不标：搜索栏组合件（原生 search 输入 + Enter/Esc + `hide-cancel` 可隐藏取消钮），空值历史/热门与有值联想分组面板在移动端搜索页与桌面电商/内容站头部搜索均适用。

## 触觉反馈（haptics）

组件只把触觉反馈用在**离散落定事件**上：按键、手势落定、刷新触发。拖拽过程不震——连续震动是干扰而不是反馈，且会掩盖真正需要用户注意的状态。

能力来源是 Vibration API（`navigator.vibrate`）。它在 Android Chrome / Firefox 可用，iOS Safari 与桌面浏览器没有——这时一律**静默降级**：不抛错、不告警、不改变任何交互结果。信息本身永远留在视觉与读屏文案里，触觉只是补充。

### 档位

| 档位 | 模式（ms，数组为振动/停顿交替） | 用途 |
| --- | --- | --- |
| `tap` | `10` | 轻点确认（最克制） |
| `success` | `[12, 60, 12]` | 操作完成（下拉刷新触发） |
| `warning` | `[24, 80, 24]` | 需要留意 |
| `error` | `[24, 60, 24, 60, 24]` | 失败 / 阻断 |

档位靠「脉冲数量 + 单脉冲时长」区分，不依赖振幅控制（Vibration API 本身不提供振幅参数）。

### 属性：`haptics`

| 值 | 语义 |
| --- | --- |
| `auto`（默认） | 跟随设备门控：只有粗指针设备（触屏）震动 |
| `on` | 强制：绕过设备门控（桌面调试 / 外接触屏），**仍受全局开关与 reduced-motion 约束** |
| `off` | 关闭：永不震动 |

非法值按 `auto` 处理。门控优先级从高到低：**全局开关 → `prefers-reduced-motion: reduce` → 设备门控（可被 `on` 绕过）**。全局开关与 reduced-motion 表达的是用户 / 系统意愿，任何属性都不能越过它们。

### 全局开关

宿主在「设置」页统一关掉触觉反馈，只需调用一次（同一模块实例，组件读取同一状态）：

```ts
import { setHapticsEnabled, isHapticsEnabled } from '@oas-ui/ui/shared/haptics'

setHapticsEnabled(false) // 全站关闭
isHapticsEnabled() // false
```

### 已接线的组件

| 组件 | 触发时机 | 档位 |
| --- | --- | --- |
| `oas-number-keyboard` | 按键真正产生输入或删除（长按连删只在首删震一次） | `tap` |
| `oas-swipe-cell` | 手势落定且开态真正变化（拖动过程与程序性开合不震） | `tap` |
| `oas-pull-refresh` | 下拉越过阈值触发刷新 | `success` |

自定义组件要接线时：离散落定事件里调用 `haptic(level, { force })`，属性三态用 `resolveHapticsMode()` + `hapticByMode()` 归一，不要在 `pointermove` 里调用。

## 视口高度单位：vh / svh / dvh

移动浏览器为地址栏 / 底部工具栏预留了伸缩空间，于是「视口高度」有三个口径：

| 单位 | 含义 | 适用 |
| --- | --- | --- |
| `vh` | 大视口（工具栏收起时的最大高度） | 旧引擎的确定回退；不做移动适配的页面骨架 |
| `svh` | 小视口（工具栏展开时的可见高度） | 首屏必须完整可见的内容 |
| `dvh` | 动态视口（随工具栏伸缩实时变化） | 底部弹层、抽屉、全屏浮层的**高度上限** |

组件里按**两种形态**做渐进增强（失效时机不同，不能混用）：

**① 字面量：相邻双声明**。先写 `vh`，下一行写同值 `dvh`。旧引擎在解析期就丢弃不认识的 dvh 声明，保留 `vh`；新引擎后者覆盖前者。顺序不能反——反了旧引擎会停在解析不了的声明上，丢掉高度上限。

```css
.sheet {
  max-height: 85vh;
  max-height: 85dvh;
}
```

**② 自定义属性通道：`@supports` 门控**。`var()` 的替换发生在计算值阶段，替换结果非法时声明在 computed-value 阶段失效、属性回到初始值（`max-height: none`），**不会**回退到上一条声明。因此 dvh 必须写进 `@supports (height: 100dvh)` 块，基础规则只留 vh 值：

```css
.sheet {
  max-height: var(--oas-sheet-max-height, 85vh);
}

/* dvh 支持时跟随动态视口；不支持的环境不进入本块，保留上面的 vh 值 */
@supports (height: 100dvh) {
  .sheet {
    max-height: var(--oas-sheet-max-height, 85dvh);
  }
}
```

`var()` 形态的宿主覆盖通道不受 dvh 分支影响：宿主写 `--oas-sheet-max-height: 600px` 后，基础规则与 `@supports` 块内的声明都解析成同一个值。纯字面量组件（drawer / coupon / filter / image / upload）没有变量通道，上限由组件内定。

### 浏览器下限

`svh` / `dvh` / `lvh` 自 2022 年起进入 Baseline：Chrome 108、Safari 15.4、Firefox 101。更旧的环境按上面的形态拿 vh 回退（字面量相邻双声明 / `@supports` 不命中），不存在「完全没有高度上限」的裸奔状态。

### 已治理的组件

`oas-bottom-sheet`（含 `max-height` 数字值属性的 JS 双写）、`oas-modal`、`oas-drawer`、`oas-share-sheet`、`oas-navigation-menu`、`oas-upload`、`oas-image`、`oas-coupon`、`oas-filter`、`oas-layout`（视口锁定高度）。源码级守卫在 `style-conventions.test.ts`：**字面量**要求相邻同值 dvh 声明；**`var()` 形式**要求 `@supports (height: 100dvh)` 块内出现同属性同变量的 dvh 值，且基础 vh 不得写在块内。

### 何时仍然需要 JS

`dvh` 跟随的是**浏览器工具栏**，不是软键盘——键盘弹出时 `dvh` 不变。软键盘推起的可见高度只能从 `visualViewport` 读，OAS-UI 把它收敛到 `shared/soft-keyboard` 一个模块里，组件与宿主配方共用同一套双平台口径：

| 原语 | 语义 |
| --- | --- |
| `getKeyboardInset(win?)` | 键盘内插（px）= `innerHeight - visualViewport.height`。**iOS（offset 型）** 键盘弹出不改布局视口，内插即键盘高度；**Android（resize 型）** 布局视口同步缩小、内插为 0——布局本身已让位，再顶一次反而是二次偏移 |
| `isSoftKeyboardVisible(win?, { minInset })` | 内插 ≥ 120px（默认）判为键盘可见。地址栏 / 工具栏伸缩量级约 60-100px，不会被误判；阈值可配 |
| `subscribeSoftKeyboard(onChange, win?)` | 订阅 `visualViewport` 的 `resize` + `scroll`（键盘弹出会同时推可视视口，只监听 `resize` 会漏路径）；内插不变不回调；订阅即回调一次当前值；返回清理函数，无 `visualViewport`（SSR / 桌面）返回空函数 |

组件侧的默认接线：`oas-bottom-sheet` **展开期间默认跟随键盘**——键盘可见时面板 `max-height` 收紧到 `min(既有上限, 可见视口高 - 上下各 8px 安全余量)`，收起即恢复；面板内文本输入获得焦点（含 slot 内容、嵌套自定义元素的输入）时按 `scrollIntoView({ block: 'nearest' })` 滚入面板可见区。要退回旧行为用 `keyboard-aware="off"`（缺省开启，非法值回落开启）。

吸底栏（`oas-submit-bar` 等）的让位属**宿主配方**：栏位怎么钉是宿主布局决定的，组件不擅自改，配方接一行订阅即可（不改 `margin`，避免影响文档流；`transform` 在键盘收起时清空）：

```ts
import { subscribeSoftKeyboard } from '@oas-ui/ui/shared/soft-keyboard'

const bar = document.querySelector<HTMLElement>('.checkout-bar')
if (bar) {
  // 键盘弹出时把吸底栏抬到键盘上沿；收起复位。第二个参数 visible 已按 120px 阈值判定
  const onKeyboard = (inset: number, visible: boolean): void => {
    bar.style.transform = visible ? `translateY(-${inset}px)` : ''
  }
  let release: (() => void) | null = subscribeSoftKeyboard(onKeyboard)
  // 进往返缓存（bfc）或卸载时摘监听；页面从缓存恢复时被复用但订阅已摘光，pageshow 重接一次
  // （未摘时不重复订阅，幂等）。只写 pagehide 会让恢复后的页面彻底失去键盘感知。
  window.addEventListener('pagehide', () => {
    release?.()
    release = null
  })
  window.addEventListener('pageshow', () => {
    if (!release) release = subscribeSoftKeyboard(onKeyboard)
  })
}
```

移动端页面不自己写 `visualViewport` 监听：需要「键盘是否可见 / 推起多少」时一律走这个模块，双平台口径、去重与清理由它统一处理。

## 手势参数层（shared/gesture）

移动手势的公共参数收敛在 `shared/gesture` 一个模块里：方向锁、位移会话、速度窗口、落定判定四件事只有一份实现，组件只保留自己的业务策略（开哪一侧、拉多少、关不关）。这解决了此前三个组件各自内联同一套阈值与速度窗口、参数口径靠注释对齐的问题。

| 原语 | 语义 | 已接入 |
| --- | --- | --- |
| 指针会话 | down → move → up/cancel 生命周期封账，按 `pointerId` 过滤多指；指针捕获失败/重复释放静默（bottom-sheet 拖拽走文档级监听，不需要指针捕获，其余两者用捕获） | swipe-cell / pull-refresh / bottom-sheet |
| 方向锁 | `pending` → `x` / `y`（门槛 8px，斜向 45° 判给纵向交还原生滚动），锁定后不可改判 | swipe-cell |
| 速度采样器 | 末 N 个采样点的窗口化速度 `v = (末点 − 首点) / dt`；`dt` 低于 8ms（合成事件同刻连发）一律回退 0 | swipe-cell / bottom-sheet |
| 落定判定 | flick 达标（默认 0.5px/ms）按速度方向吸附，否则按位移阈值 | swipe-cell / bottom-sheet |

**何时该用**：凡组件自己要接管 pointer 拖拽（横滑、下拉、拖拽关断），一律走 `shared/gesture`，不要自写 `pointerdown/move/up` 会话与速度采样。它只提供参数与判定，**取消语义仍由组件决定**（例如下拉刷新与滑动操作单元在 `pointercancel` 时回到手势前稳态且不派发事件，底部抽屉则把取消视同松手落定）。手势必须有可见替代路径：键盘、按钮或程序化属性通道至少留一条。

## 两条纪律

- 触觉反馈是可关的补充通道：默认克制、只绑定落定事件、永不承载唯一信息。
- 视口高度上限一律带 vh 回退：字面量用相邻双声明（`vh` 在前），`var()` 形式用 `@supports (height: 100dvh)` 门控（基础规则只留 vh）。
