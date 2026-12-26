---
description: "role=\"switch\" 的开关按钮。"
---

# Switch 开关

`role="switch"` 的开关按钮。

## 基础用法

<DemoBlock title="基础用法">
  <oas-switch aria-label="基础用法示例 1"></oas-switch>
  <oas-switch aria-label="基础用法示例 2" checked></oas-switch>
</DemoBlock>

## 禁用与加载

<DemoBlock title="disabled / loading">
  <oas-switch aria-label="disabled / loading示例 3" disabled checked></oas-switch>
  <oas-switch aria-label="disabled / loading示例 4" loading checked></oas-switch>
</DemoBlock>

`loading` 显示加载动画并阻止切换，用于异步提交场景。

## 标签

`label` 属性在开关旁渲染文本标签，点击标签即可切换（原生 `label` 关联），同时为 `role="switch"` 提供可访问名称；`label-position="start"` 把标签放到开关左侧，默认 `end`（右侧）。也可以用默认插槽放入自定义内容（优先于 `label` 属性文本）。

<DemoBlock title="标签">
  <oas-space direction="vertical" size="small" style="width: 360px; background: var(--oas-color-bg-hover); padding: var(--oas-space-2)">
    <oas-switch label="消息通知"></oas-switch>
    <oas-switch label="仅安全更新" label-position="start"></oas-switch>
    <oas-switch label="插槽标签"><b>自定义内容</b></oas-switch>
    <oas-switch label="禁用态" disabled checked></oas-switch>
  </oas-space>
</DemoBlock>

热区说明：开关宿主宽度收缩为控件实际宽度（`width: fit-content`），默认形态下视觉宽度与点击热区一致；当宿主被显式拉宽（竖向 `oas-space` 的 `align-stretch`、宿主 `width: 100%`）时，**整行空白区点击同样切换**——对齐 iOS 设置项的整行点击语义（内部按钮与 `label` 标签区域仍走各自通道，不会重复触发）。需要旁侧文本热区时用 `label` 提供可点标签。无 `label` 时宿主也可自设 `aria-label`（自动镜像到内部按钮作可访问名称）；也可用 `aria-labelledby` 关联页内元素（引用元素经跨根解析写入内部按钮：支持 `ariaLabelledByElements` 的引擎写活引用，其余以引用文本快照写内层 `aria-label` 兜底——idref 不跨 shadow 边界，纯镜像读屏解析不到；引用缺失时回落宿主 `aria-label` 通道，快照文本不随引用变化自动追踪）。

<DemoBlock title="块级拉伸整行可点">
  <oas-switch id="switch-block" label="整行点击（点右侧空白试试）" style="width: 100%"></oas-switch>
</DemoBlock>

`disabled` / `loading` 状态下整行热区同样拦截，行为与拨杆一致。

## 开关文案

`checked-text` / `unchecked-text` 在开关上显示对应文案：medium/large/xl 尺寸显示在轨道内滑块对侧，`size="xs"` / `size="small"` 时文案放到开关外侧。

<DemoBlock title="开关文案">
  <oas-switch aria-label="开关文案示例 5" checked-text="开" unchecked-text="关"></oas-switch>
  <oas-switch aria-label="开关文案示例 6" checked checked-text="已开启" unchecked-text="已关闭"></oas-switch>
  <oas-switch aria-label="开关文案示例 7" size="xs" checked-text="开" unchecked-text="关"></oas-switch>
  <oas-switch aria-label="开关文案示例 8" size="small" checked-text="开" unchecked-text="关"></oas-switch>
</DemoBlock>

## 尺寸

`size` 支持 `xs` / `small` / `medium`（默认）/ `large` / `xl` 五档；非法值回落 `medium` 并提示告警。

<DemoBlock title="五种尺寸">
  <oas-switch aria-label="五种尺寸示例 9" size="xs" checked></oas-switch>
  <oas-switch aria-label="五种尺寸示例 10" size="small" checked></oas-switch>
  <oas-switch aria-label="五种尺寸示例 11" size="medium" checked></oas-switch>
  <oas-switch aria-label="五种尺寸示例 12" size="large" checked></oas-switch>
  <oas-switch aria-label="五种尺寸示例 13" size="xl" checked></oas-switch>
</DemoBlock>

## 自定义颜色

`color` 覆盖开启态主色（默认走 `--oas-color-primary`）。玻璃层下自定义色会把 `--oas-glass-switch-track-mix` 钉为 100%，保持原轨道色，并继续按原色用 `pickOnColor` 择轨道内 on 文字色（不参与默认玻璃档的 88% 加深混合）。

<DemoBlock title="自定义颜色">
  <oas-switch aria-label="自定义颜色示例 14" checked color="#16a34a"></oas-switch>
  <oas-switch aria-label="自定义颜色示例 15" checked color="#dc2626" checked-text="危险开" unchecked-text="危险关"></oas-switch>
  <oas-switch id="sw-color-named" checked color="gold" aria-label="命名色 gold"></oas-switch>
</DemoBlock>

## 滑块图标

`checked-icon` / `unchecked-icon` 在滑块上渲染图标（oas-icons 图标名），开启/关闭切换图标随之切换，适合星标收藏、昼夜模式等场景：

<DemoBlock title="滑块图标">
  <oas-switch aria-label="滑块图标示例 16" checked-icon="star-filled" unchecked-icon="star"></oas-switch>
  <oas-switch aria-label="滑块图标示例 17" checked-icon="check" unchecked-icon="close" size="large"></oas-switch>
</DemoBlock>

## 值映射

`true-value` / `false-value` 自定义开关的取值（字符串），`oas-change` 的 `detail.value` 返回当前映射值（未设置时为布尔 `true` / `false`）；读 `el.value` 也可直接获得当前映射值，适合表单提交 `'YES'` / `'NO'` 这类场景。

<DemoBlock title="true-value / false-value">
  <oas-space direction="vertical" size="small">
    <oas-switch id="switch-value" true-value="YES" false-value="NO" label="表单值映射"></oas-switch>
    <oas-tag id="switch-value-info" type="info">value: "NO"</oas-tag>
  </oas-space>
</DemoBlock>

## 切换前拦截

`el.beforeChange = (next) => boolean | Promise<boolean>`（JS property 通道，attribute 传不了函数）：返回 `false` 或 Promise reject 则不切换；异步确认（如关闭两步验证前请求后端）在途期间组件进入加载态（spinner + 禁点），防止重复触发。

<DemoBlock title="before-change 异步确认">
  <oas-space direction="vertical" size="small">
    <oas-switch id="switch-before" checked label="两步验证"></oas-switch>
    <oas-tag id="switch-before-info" type="info">关闭前将异步确认（约 800ms）</oas-tag>
  </oas-space>
</DemoBlock>

## 校验态

`status="success" | "warning" | "error"` 校验态着色（`error` 自动联动 `aria-invalid`，宿主自设 `aria-invalid` 等效 error 视觉）：

<DemoBlock title="status 校验态">
  <oas-switch aria-label="status 校验态示例 18" status="success" checked></oas-switch>
  <oas-switch aria-label="status 校验态示例 19" status="warning"></oas-switch>
  <oas-switch aria-label="status 校验态示例 20" status="error"></oas-switch>
</DemoBlock>

## 描述（description）

`description` 在标签下方渲染一行弱化副文本，说明开关的业务含义（与 `oas-checkbox` / `oas-radio` 的 description 契约一致）；`slot[name="description"]` 富内容优先于属性文本：

<DemoBlock title="描述副文本">
  <oas-space direction="vertical" size="small">
    <oas-switch label="消息通知" description="接收产品动态与运营消息"></oas-switch>
    <oas-switch label="自动更新" checked description="保持系统为最新版本"></oas-switch>
    <oas-switch label="富描述">
      自定义内容
      <span slot="description">支持 <b>HTML</b> 富文本描述</span>
    </oas-switch>
  </oas-space>
</DemoBlock>

## 卡片形态（variant=card）

`variant="card"` 把开关升级为选择卡：描边容器包住拨杆 + 标签 + 描述，**整卡可点**（点击卡片任意位置切换）、选中时描边着主色并带浅色底（与 `oas-checkbox` / `oas-radio` 的选择卡同视觉语言）；`disabled` / `status` 校验态同样作用于卡片描边。适合设置页的逐项开关列表：

<DemoBlock title="卡片形态">
  <oas-space direction="vertical" size="small" style="width: 360px">
    <oas-switch id="sw-card" variant="card" label="云端同步" description="更改将自动保存到云端"></oas-switch>
    <oas-switch variant="card" label="仅在 Wi-Fi 下同步" description="移动数据下暂停" checked></oas-switch>
    <oas-switch variant="card" label="禁用卡" description="不可切换" disabled checked></oas-switch>
    <oas-switch variant="card" label="校验失败" description="开启前需先完成安全验证" status="error"></oas-switch>
  </oas-space>
  <span id="sw-card-out" style="display: block; margin-top: var(--oas-space-2); color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)"></span>
</DemoBlock>

## 宽度自定义

`--oas-switch-width` / `--oas-switch-height` / `--oas-switch-thumb-size` CSS 变量覆盖尺寸档的轨道宽 / 高 / 滑块大小（跨尺寸档生效）：

<DemoBlock title="CSS 变量尺寸">
  <oas-switch aria-label="CSS 变量尺寸示例 21" checked style="--oas-switch-width: 64px"></oas-switch>
  <oas-switch aria-label="CSS 变量尺寸示例 22" checked size="large" style="--oas-switch-width: 80px; --oas-switch-height: 34px"></oas-switch>
  <oas-switch aria-label="CSS 变量尺寸示例 23" checked style="--oas-switch-thumb-size: 14px"></oas-switch>
</DemoBlock>

## 事件

`oas-change`（`detail: { checked, value }`）、`oas-focus` / `oas-blur`（焦点进入 / 离开组件）。

<DemoBlock title="切换事件">
  <oas-space direction="vertical" size="small">
    <oas-switch id="switch-event" checked label="事件演示"></oas-switch>
    <span id="switch-output" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); min-width: 120px"></span>
  </oas-space>
</DemoBlock>

受控用法：宿主持有状态时绑定 `checked` 属性并在 `oas-change` 里回写（Vue 下 `:checked="x"` + `@oas-change="x = $event.detail.checked"` 一行完成双向）。

<script setup>
import { onMounted } from 'vue'
import { whenTagDefined } from '../.vitepress/theme/when-defined'
onMounted(() => {
  // 值映射 demo：展示 change detail.value
  const valueEl = document.getElementById('switch-value')
  const valueInfo = document.getElementById('switch-value-info')
  valueEl?.addEventListener('oas-change', (e) => {
    valueInfo.textContent = `value: ${JSON.stringify(e.detail.value)}`
  })

  // before-change demo：异步确认（开启直接放行；关闭走 800ms 确认，在途 loading 防重复点击）
  const beforeEl = document.getElementById('switch-before')
  const beforeInfo = document.getElementById('switch-before-info')
  if (beforeEl) {
    // 升级守卫：beforeChange 是 function 型 property，升级前写入会被自有属性遮蔽
    whenTagDefined('oas-switch', () => {
      beforeEl.beforeChange = async (next) => {
        if (next) return true
        beforeInfo.textContent = '正在确认…'
        await new Promise((r) => setTimeout(r, 800))
        beforeInfo.textContent = '已确认，切换完成'
        return true
      }
    })
  }

  // 事件 demo：change / focus / blur
  const el = document.getElementById('switch-event')
  const out = document.getElementById('switch-output')
  el?.addEventListener('oas-change', (e) => {
    out.textContent = `oas-change: checked=${e.detail.checked}, value=${JSON.stringify(e.detail.value)}`
  })
  el?.addEventListener('oas-focus', () => {
    out.textContent = 'oas-focus'
  })
  el?.addEventListener('oas-blur', () => {
    out.textContent = 'oas-blur'
  })

  // 卡片形态 demo：真切换 + 可见反馈
  const cardEl = document.getElementById('sw-card')
  const cardOut = document.getElementById('sw-card-out')
  const renderCard = () => {
    if (cardOut) cardOut.textContent = `云端同步：${cardEl?.hasAttribute('checked') ? '已开启' : '已关闭'}`
  }
  cardEl?.addEventListener('oas-change', renderCard)
  renderCard()
})
</script>

## required 必填

<DemoBlock title="required 必填（原生校验链）">
  <oas-switch aria-label="required 必填（原生校验链）示例 24" required name="notify"></oas-switch>
</DemoBlock>

`required` 驱动原生校验链（form-associated）：未填时 `checkValidity()` 为 false（`valueMissing`），原生表单提交被阻止；填写后自动恢复 `:valid`。

## API

### oas-switch

#### 属性

| 属性 | 说明 | 类型 | 默认值 |
| --- | --- | --- | --- |
| `aria-label` | 可访问名（宿主覆盖通道，显式设置优先于 label 推导） | — | — |
| `aria-labelledby` | 可访问名第二通道：宿主 idref 列表原样镜像到内部 button（移除后同步摘除；与 aria-label 同时设置时原生可访问名计算以 aria-labelledby 优先） | — | — |
| `checked` | 是否开启 | `boolean` | — |
| `checked-icon` | 选中态滑块图标（oas-icon 图标名） | `string` | — |
| `checked-text` | 开启时显示的文案；medium/large/xl 在轨道内，xs/small 在轨道外侧 | `string` | — |
| `color` | 开启态自定义主色，覆盖 `--oas-color-primary`（CSS 颜色值） | — | — |
| `description` | 描述副文本（label 下方的次级说明；slot[name=description] 富内容优先于属性文本），与 checkbox/radio 的 description 契约一致 | `string` | — |
| `disabled` | 禁用 | `boolean` | — |
| `false-value` | 未选中时的映射值 | `string` | — |
| `label` | 标签文本（label 通道，点击标签切换；slot 同名插槽可传富内容） | `string` | — |
| `label-position` | 标签位置：`end`（默认，右侧）/ `start`（左侧） | `string` | — |
| `loading` | 加载态，阻止切换 | `boolean` | — |
| `required` | 必填标记（驱动原生校验链 valueMissing：关 = 未填） | `boolean` | — |
| `size` | 尺寸：`xs` / `small` / `medium`（默认）/ `large` / `xl`；非法值回落 `medium` 并告警；`sm`/`md`/`lg` 为等价别名 | `string` | `medium` |
| `status` | 校验态：`error` / `warning` / `success`；error 联动 aria-invalid | `string` | — |
| `true-value` | 选中时的映射值（读 value getter 取映射值） | `string` | — |
| `unchecked-icon` | 未选中态滑块图标 | `string` | — |
| `unchecked-text` | 关闭时显示的文案；medium/large/xl 在轨道内，xs/small 在轨道外侧 | `string` | — |
| `variant` | 形态：`default`（默认拨杆）/ `card`（卡片：描边容器包住拨杆 + 标签 + 描述，整卡可点、选中描边着色，对齐 checkbox/radio 选择卡）；非法值静默回落 default | `string` | — |

#### 方法

| 方法 | 签名 | 说明 |
| --- | --- | --- |
| `focus` | `focus(options?: FocusOptions): void` | label 点击聚焦委托：把焦点交给 shadow 内 button |

#### 事件

| 事件 | 说明 |
| --- | --- |
| `oas-blur` | 失焦时派发 |
| `oas-change` | 切换，`detail: { checked, value }`（value 为映射值） |
| `oas-focus` | 聚焦时派发 |

#### 插槽

| 名称 | 说明 |
| --- | --- |
| 默认 | 开关内容（文案 / 富内容） |
| `description` | 描述副文本富内容（优先于 description 属性文本） |

#### CSS 变量

| CSS 变量 | 说明 | 默认值 |
| --- | --- | --- |
| `--oas-glass-switch-track-mix` | 开启态轨道底中 `--oas-color-primary` 的占比（玻璃层下发，<100% 时按比例掺黑加深；非玻璃层/实心回退/自定义 color 为 100%） | `100%` |
| `--oas-switch-height` | — | `22px` |
| `--oas-switch-on-color`（派生） | 开启态轨道内文字色（`color` 自定义轨道底色时组件按 WCAG 对比度注入深/浅文字；缺省回落 `var(--oas-color-text-on-primary)`） | `var(--oas-color-text-on-primary)` |
| `--oas-switch-thumb-size` | — | `18px` |
| `--oas-switch-width` | — | `40px` |
