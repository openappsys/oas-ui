---
description: "数字输入组件：内层为文本输入 + 数字键盘（inputmode=\"decimal\"），带步进按钮、范围约束与格式化显示，role=\"spinbutton\" 提供完整的数值 aria 状态。"
---

# InputNumber 数字输入框

数字输入组件：内层为文本输入 + 数字键盘（`inputmode="decimal"`），带步进按钮、范围约束与格式化显示，`role="spinbutton"` 提供完整的数值 aria 状态。

## 基础用法

<DemoBlock title="基础用法">
  <oas-input-number value="5" placeholder="请输入数量" style="width: 160px"></oas-input-number>
</DemoBlock>

`placeholder` 透传内层输入框作为占位提示；未设置 `label` 时占位文本同时参与可访问名称回退链（见下方 label 一节）。

## 范围与步长

<DemoBlock title="min / max / step">
  <oas-input-number value="50" min="0" max="100" step="5" style="width: 160px"></oas-input-number>
</DemoBlock>

到达边界时对应步进按钮自动禁用。键入越界值**不会打断逐位输入**（先输 1 再补 00 凑 100 不受影响），失焦时矫正到范围内并临时以红边提示越界（见「校验态与越界提示」）。

## 精度

<DemoBlock title="precision">
  <oas-input-number value="1.5" step="0.1" precision="2" style="width: 160px"></oas-input-number>
</DemoBlock>

`precision` 同时控制显示与提交值的小数位数：`1.5` 显示为 `1.50`，步进与失焦矫正后保持两位小数。

## 尺寸

<DemoBlock title="size（sm / md / lg）">
  <oas-input-number value="5" size="sm" style="width: 140px"></oas-input-number>
  <oas-input-number value="5" style="width: 160px"></oas-input-number>
  <oas-input-number value="5" size="lg" style="width: 180px"></oas-input-number>
</DemoBlock>

`size` 三档对齐全局控件 token（`--oas-control-height-*` / `--oas-font-size-*`），默认 `md`。

## 步进按钮形态

<DemoBlock title="controls 显隐与 controls-position 位置">
  <oas-input-number value="5" controls="false" placeholder="隐藏步进钮（键盘 ↑↓ 仍可步进）" style="width: 220px"></oas-input-number>
  <oas-input-number value="5" style="width: 160px"></oas-input-number>
  <oas-input-number value="5" controls-position="both" style="width: 200px"></oas-input-number>
  <oas-input-number value="5" controls-position="right-stacked" style="width: 200px"></oas-input-number>
</DemoBlock>

- `controls` 默认显示步进按钮；`controls="false"` 隐藏（键盘 ↑↓ 步进仍然可用）
- `controls-position="right"`（默认）：右侧横排 `[-] [+]` 两个 24×24 按钮——满足 WCAG 2.5.8 目标尺寸
- `controls-position="both"`：两侧 `- / +` 大按钮（32×控件高），触屏计数器场景更友好——满足 WCAG 2.5.8
- `controls-position="right-stacked"`：右侧上下箭头（旧版视觉，兼容存量宿主）——**不满足 WCAG 2.5.8**（堆叠两钮纵向共享控件高、命中物理上限 16px）；新项目建议使用默认形态，无障碍合规由宿主按需承担

按住步进按钮 800ms 后进入连击：每 100ms 自动步进一次，松手即停（内置行为，无需配置）。

## 前后缀

<DemoBlock title="prefix / suffix">
  <oas-input-number value="1280" prefix-text="¥" style="width: 160px"></oas-input-number>
  <oas-input-number value="30" suffix-text="%" style="width: 160px"></oas-input-number>
  <oas-input-number value="500" prefix-text="月销" suffix-text="件" style="width: 180px"></oas-input-number>
</DemoBlock>

`prefix-text` / `suffix-text` 为输入框内嵌装饰文案（不参与数值解析）；也支持同名插槽分发任意内容：`<span slot="prefix">…</span>`。`prefix` / `suffix` 为兼容别名（规范名 `prefix-text` / `suffix-text`），attribute 与 property（React / Vue 绑定）两条通道均可用。

<DemoBlock title="clearable + 步进钮 + 后缀叠加">
  <oas-input-number value="1280" clearable suffix-text="元" style="width: 200px"></oas-input-number>
  <oas-input-number value="42" clearable prefix-text="¥" controls-position="both" style="width: 240px"></oas-input-number>
</DemoBlock>

`clearable` / 步进钮 / 前后缀可任意叠加：右侧元素按「后缀 → 清除钮 → 步进钮区」自左向右排布，全部内嵌在输入框内，输入文字按叠加总宽自动让位（`controls-position="both"` 时清除钮/后缀在框内让开右侧 `+` 钮）。

## 千分位与格式化（声明式）

<DemoBlock title="grouping 千分位">
  <oas-input-number value="1234567.89" grouping precision="2" style="width: 200px"></oas-input-number>
</DemoBlock>

<DemoBlock title="format 货币 / 百分比 / 单位">
  <oas-input-number value="1234.5" format="currency:USD" style="width: 180px"></oas-input-number>
  <oas-input-number value="0.15" format="percent" style="width: 160px"></oas-input-number>
  <oas-input-number value="1024" format="unit:GB" style="width: 160px"></oas-input-number>
</DemoBlock>

- `grouping`：千分位分组显示（解析时自动剥离分组符）
- `format`：Intl 风格声明式格式——`percent`（比率语义：`0.15` 显示 `15%`）、`currency:USD`、`unit:GB` 等，跟随生效 locale（自身 `locale` > `oas-config-provider` > 全局，见下方 locale 一节）
- 格式化后的可读文本会同步到 `aria-valuetext`，读屏朗读格式化结果

## 格式化（函数式）

<DemoBlock title="formatter / parser 函数 property">
  <oas-input-number id="num-fn-format" value="5" style="width: 200px"></oas-input-number>
</DemoBlock>

attribute 传不了函数，复杂格式通过 JS property 成对设置（优先于声明式格式属性）：

```js
el.formatter = (v) => `≈ ${v.toLocaleString()} 件`
el.parser = (s) => Number(s.replace(/[^0-9.\-]/g, ''))
```

`parser` 返回非有限数按非法输入处理（失焦还原上一个有效值）。上方示例的 `formatter` / `parser` 在本页底部统一的脚本块中挂接。

## 空值与可清空

<DemoBlock title="clearable 与空值语义">
  <oas-input-number id="num-clear" value="" clearable placeholder="未填写" min="0" max="100" style="width: 200px"></oas-input-number>
  <span id="num-clear-output" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); min-width: 240px"></span>
</DemoBlock>

「未填」≠「0」：`value` 为空串（或未设置）时是空值态，`oas-change` 派发 `detail.value === null`，表单序列化为空串。输入数值后出现清除按钮，一键回到空值态（派发 `oas-clear` + `oas-change null`）。空值时步进从 `min`（设了 `min` 时）或 0 起步。

## 校验态与越界提示

<DemoBlock title="status 与越界临时红显">
  <oas-input-number value="3" status="error" style="width: 160px"></oas-input-number>
  <oas-input-number value="3" status="warning" style="width: 160px"></oas-input-number>
  <oas-input-number value="3" status="success" style="width: 160px"></oas-input-number>
  <oas-input-number id="num-over" value="50" min="0" max="100" style="width: 160px"></oas-input-number>
</DemoBlock>

`status` 三态（`error` / `warning` / `success`）控制边框语义色，用于表单校验联动。第四个示例：键入 `200` 观察越界临时红边（不打断输入），失焦自动矫正回 `100`。

## 严格步进

<DemoBlock title="step-strictly">
  <oas-input-number value="0" step="12" step-strictly style="width: 160px"></oas-input-number>
</DemoBlock>

`step-strictly` 开启后，提交时值吸附到最近的 `step` 倍数（整箱 / 整打采购场景）：键入 `7` 失焦后变为 `12`，键入 `5` 变为 `0`。

## 只读

<DemoBlock title="readonly">
  <oas-input-number value="1280" readonly style="width: 160px"></oas-input-number>
</DemoBlock>

`readonly` 与 `disabled` 语义分立：可聚焦、可复制、值可提交，但步进按钮禁用、键盘与滚轮不改变值（`aria-readonly` 同步）。

## 滚轮步进

<DemoBlock title="wheel（默认关闭）">
  <oas-input-number value="50" wheel style="width: 160px"></oas-input-number>
</DemoBlock>

设置 `wheel` 后聚焦输入框时滚轮步进（上滚增、下滚减），并阻止页面滚动；默认关闭以防误触。

## 指针微调（scrub）

<DemoBlock title="按住数字区横向拖动（scrub）+ Shift/Alt 精调">
  <oas-input-number id="innum-scrub" value="50" min="0" max="100" step="1" style="width: 160px"></oas-input-number>
  <span id="innum-scrub-out" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); min-width: 120px"></span>
</DemoBlock>

数字区支持指针微调（scrub）：按住输入框横向拖动，每 4px 计一步（步长 = `step`），密集调参时不必精确点按或键入。修饰键与 knob 同一口径：**Shift 精调（×0.2）、Alt 超精调（×0.04）**，不引入加速档；拖回按下位置即恢复原值（误拖无损撤销）；位移不足一步视为普通点击（聚焦与文本选择不受影响）。松手按提交制写回（`oas-change`，值未变化不派发），拖动过程派发 `oas-input`。

触屏（coarse pointer）不启用 scrub（点按即聚焦弹键盘，文本键入优先）；CSS 已放行纵向触摸滚动（`touch-action: pan-y`），横向位移才进入 scrub。需要完全关闭时设 `scrub="false"`。

## 禁用

<DemoBlock title="禁用">
  <oas-input-number value="3" disabled style="width: 160px"></oas-input-number>
</DemoBlock>

## 无障碍名称（label）

<DemoBlock title="label（可访问名称）">
  <oas-input-number id="num-label" label="商品数量" value="3" style="width: 160px"></oas-input-number>
  <oas-input-number id="num-label-default" value="5" style="width: 160px"></oas-input-number>
  <span id="num-label-output" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); min-width: 280px"></span>
</DemoBlock>

`label` 作为输入框的可访问名称（`aria-label`）：设置后读屏朗读该名称；未设置时依次回退 `placeholder` → 内置文案「数字输入框」。步进按钮「增加 / 减少」的可访问名称同样走内置文案。

## 小数分隔符（decimal-separator）

<DemoBlock title="decimal-separator（缺省 locale 感知）">
  <oas-input-number id="num-sep-default" value="1.5" step="0.1" placeholder="locale 默认" style="width: 160px"></oas-input-number>
  <oas-input-number id="num-sep-comma" value="1.5" step="0.1" decimal-separator="," placeholder="逗号分隔" style="width: 160px"></oas-input-number>
  <span id="num-sep-output" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); min-width: 220px"></span>
</DemoBlock>

`decimal-separator` 指定小数点字符（默认取生效 locale 的小数分隔符——自身 `locale` > `oas-config-provider` > 全局，与 `Intl` 格式化同源）。左侧为 locale 默认，右侧显式设为逗号：显示、键入解析与提交值三者一致——右侧键入 `2,5` 提交 `2.5`，失焦后回显 `2,5`。监听 `oas-change` 可读回提交的数字值。

## locale（生效 locale）

<DemoBlock title="locale：德语格式化（de-DE 逗号小数、点号千分位）">
  <oas-input-number value="1234.5" precision="2" grouping locale="de-DE" style="width: 200px"></oas-input-number>
</DemoBlock>

<DemoBlock title="运行时切换 locale">
  <div style="display: flex; gap: var(--oas-space-2); flex-wrap: wrap; align-items: center">
    <oas-button id="btn-num-locale-de" size="small">Deutsch (de-DE)</oas-button>
    <oas-button id="btn-num-locale-en" size="small">English (en-US)</oas-button>
    <oas-button id="btn-num-locale-zh" size="small">中文 (zh-CN)</oas-button>
    <oas-input-number id="num-locale-runtime" value="1234.5" precision="2" grouping locale="de-DE" style="width: 200px"></oas-input-number>
    <span id="num-locale-output" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); min-width: 200px"></span>
  </div>
</DemoBlock>

`locale` 接收 BCP 47 标签（如 `de-DE`），决定格式化显示与缺省小数分隔符的生效 locale，候选链为**自身属性 > `oas-config-provider` > 全局**（`setLocale`），非法标签安全回落全局 locale。`de-DE` 下 `1234.5` 显示 `1.234,50`（逗号小数、点号千分位），`en-US` / `zh-CN` 显示 `1,234.50`。右侧按钮运行时 `setAttribute('locale', …)` 切换，失焦回显即时刷新；键入中的提交按键入时 locale 解析（聚焦中切换不误改值）。SSR / 跨 locale 部署等确定性场景建议显式设置或由 config-provider 统一注入（避免 SSR 上下文与客户端全局/注入 locale 不一致导致水合漂移）。非拉丁数字 locale（`fa` / `ar-EG` / `bn` 等）下显示与键入解析双向闭环：`fa` 显示 `۱٬۲۳۴٫۵۰`，键入原生分隔符 `٫` 或 ASCII 逗号均正确回读为数字值。

## 形态（variant）

<DemoBlock title="variant 三态">
  <oas-input-number id="num-variant-outlined" value="5" style="width: 160px"></oas-input-number>
  <oas-input-number id="num-variant-filled" value="5" variant="filled" style="width: 160px"></oas-input-number>
  <oas-input-number id="num-variant-borderless" value="5" variant="borderless" style="width: 160px"></oas-input-number>
</DemoBlock>

`variant` 支持 `outlined`（默认描边）/ `filled`（填充底色、聚焦才出边框）/ `borderless`（无框无底色），语义与 `oas-input` 变体一致；`controls-position="both"` 时两侧 −/+ 按钮同档跟随形态。

## 对齐（align）

<DemoBlock title="align 数字对齐">
  <oas-input-number id="num-align-left" value="1234" align="left" style="width: 160px"></oas-input-number>
  <oas-input-number id="num-align-center" value="1234" align="center" style="width: 160px"></oas-input-number>
  <oas-input-number id="num-align-right" value="1234" align="right" style="width: 160px"></oas-input-number>
</DemoBlock>

`align` 控制数字文本对齐（`left` / `center` / `right`）。为 RTL 安全，映射为逻辑 `text-align: start/end`：`left` / `right` 在 `dir="rtl"` 下自动镜像为行首/行尾；未设置时使用浏览器默认（`start`，LTR 下即左对齐）。

## 自动聚焦（autofocus）

<DemoBlock title="autofocus（挂载后聚焦内层输入）">
  <oas-button id="btn-num-autofocus" size="small">新增一个 autofocus 输入框</oas-button>
  <span id="num-autofocus-host" style="display: inline-flex; gap: var(--oas-space-2); vertical-align: middle"></span>
  <span id="num-autofocus-output" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); min-width: 160px"></span>
</DemoBlock>

`autofocus` 在挂载后把焦点转发给 shadow 内层输入（原生 autofocus 不穿透 shadow DOM），页面/表单打开即可直接键入。为避免文档页加载即抢焦点，这里由按钮动态创建带 `autofocus` 的组件演示。

## 事件

<DemoBlock title="change / clear / focus / blur / input">
  <oas-input-number id="num-event" value="5" min="0" max="10" clearable style="width: 200px"></oas-input-number>
  <span id="num-output" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm); min-width: 200px"></span>
</DemoBlock>

- `oas-change`：失焦 / Enter / 步进 / 滚轮 / 清空时触发，`detail: { value }`，`value` 为数字或 `null`（空值）
- `oas-clear`：清除按钮点击
- `oas-focus` / `oas-blur`：内层输入聚焦/失焦时派发，`detail: { value }` 为当前已提交值（数字或 `null`；blur 在提交后派发，携带提交后的新值）
- `oas-input`：键入过程实时派发，`detail: { value }` 为当前显示文本（string，未提交语义，格式化场景含装饰字符）

<script setup>
import { onMounted } from 'vue'
import { whenTagDefined } from '../.vitepress/theme/when-defined'
onMounted(() => {
  // 函数式 formatter/parser demo：千分位 + 前后缀的完全自定义格式（函数通道）
  const fnEl = document.getElementById('num-fn-format')
  if (fnEl) {
    // 升级守卫：formatter/parser 是 function 型 property，升级前写入会被自有属性遮蔽
    whenTagDefined('oas-input-number', () => {
      fnEl.formatter = (v) => `≈ ${v.toLocaleString()} 件`
      fnEl.parser = (s) => Number(s.replace(/[^0-9.\-]/g, ''))
    })
  }

  // scrub demo：提交后显示当前值（oas-change）
  const scrubEl = document.getElementById('innum-scrub')
  const scrubOut = document.getElementById('innum-scrub-out')
  if (scrubEl && scrubOut) {
    scrubEl.addEventListener('oas-change', (e) => (scrubOut.textContent = `已提交：${e.detail.value}`))
  }

  const el = document.getElementById('num-event')
  const out = document.getElementById('num-output')
  el?.addEventListener('oas-change', (e) => {
    out.textContent = e.detail.value === null ? 'oas-change: null（空值）' : `oas-change: ${e.detail.value}`
  })
  el?.addEventListener('oas-clear', () => {
    out.textContent = 'oas-clear'
  })
  el?.addEventListener('oas-focus', (e) => {
    out.textContent = e.detail.value === null ? 'oas-focus: null（空值）' : `oas-focus: ${e.detail.value}`
  })
  el?.addEventListener('oas-blur', (e) => {
    out.textContent = e.detail.value === null ? 'oas-blur: null（空值）' : `oas-blur: ${e.detail.value}（提交后）`
  })
  el?.addEventListener('oas-input', (e) => {
    out.textContent = `oas-input: "${e.detail.value}"（未提交）`
  })

  // 空值语义 demo：读回当前值语义
  const clearEl = document.getElementById('num-clear')
  const clearOut = document.getElementById('num-clear-output')
  clearEl?.addEventListener('oas-change', (e) => {
    const attr = clearEl.getAttribute('value')
    clearOut.textContent = e.detail.value === null ? '空值（value="" → null）' : `数字 ${attr}`
  })

  // label（可访问名称）demo：等组件升级后读取内层 input 的 aria-label
  const numLabelSet = document.getElementById('num-label')
  const numLabelFallback = document.getElementById('num-label-default')
  const numLabelOut = document.getElementById('num-label-output')
  const readNumLabel = () => {
    const a = numLabelSet?.shadowRoot?.querySelector('input')?.getAttribute('aria-label')
    const b = numLabelFallback?.shadowRoot?.querySelector('input')?.getAttribute('aria-label')
    if (a !== undefined && b !== undefined) {
      numLabelOut.textContent = `aria-label：设置「${a}」 / 回退「${b}」`
    } else {
      setTimeout(readNumLabel, 60)
    }
  }
  readNumLabel()

  // decimal-separator demo：键入/提交读回提交的数字值（显示按配置的小数分隔符）
  const sepEl = document.getElementById('num-sep-comma')
  const sepOut = document.getElementById('num-sep-output')
  sepEl?.addEventListener('oas-change', (e) => {
    const shown = sepEl.shadowRoot?.querySelector('input')?.value ?? ''
    sepOut.textContent = `显示「${shown}」→ 提交 ${e.detail.value === null ? 'null' : e.detail.value}`
  })

  // locale demo：运行时切换生效 locale，失焦回显即时刷新（可见状态输出）
  const localeEl = document.getElementById('num-locale-runtime')
  const localeOut = document.getElementById('num-locale-output')
  const localeTags = {
    'btn-num-locale-de': 'de-DE',
    'btn-num-locale-en': 'en-US',
    'btn-num-locale-zh': 'zh-CN',
  }
  for (const [btnId, tag] of Object.entries(localeTags)) {
    document.getElementById(btnId)?.addEventListener('click', () => {
      localeEl?.setAttribute('locale', tag)
      if (localeEl && localeOut) {
        const shown = localeEl.shadowRoot?.querySelector('input')?.value ?? ''
        localeOut.textContent = `locale ${tag} → ${shown}`
      }
    })
  }
  localeEl?.addEventListener('oas-change', () => {
    if (localeEl && localeOut) {
      const shown = localeEl.shadowRoot?.querySelector('input')?.value ?? ''
      const committed = localeEl.getAttribute('value')
      localeOut.textContent = `locale ${localeEl.getAttribute('locale')} → ${shown}（提交 ${committed || 'null'}）`
    }
  })

  // autofocus demo：动态创建带 autofocus 的组件，验证挂载后聚焦内层输入
  const afHost = document.getElementById('num-autofocus-host')
  const afOut = document.getElementById('num-autofocus-output')
  document.getElementById('btn-num-autofocus')?.addEventListener('click', () => {
    if (!afHost) return
    const el = document.createElement('oas-input-number')
    el.setAttribute('autofocus', '')
    el.setAttribute('placeholder', '已自动聚焦')
    el.style.width = '140px'
    afHost.replaceChildren(el)
    setTimeout(() => {
      const inner = el.shadowRoot?.querySelector('input')
      const focused = el.shadowRoot?.activeElement === inner
      afOut.textContent = focused ? '已聚焦内层输入' : '未聚焦'
    }, 60)
  })
})
</script>

## required 必填

<DemoBlock title="required 必填（原生校验链）">
  <oas-input-number required name="qty" placeholder="数量"></oas-input-number>
</DemoBlock>

`required` 驱动原生校验链（form-associated）：未填时 `checkValidity()` 为 false（`valueMissing`），原生表单提交被阻止；填写后自动恢复 `:valid`。

程序性读/写当前值走公开 `value` property：`el.value` 读取——FormData 口径（内部 input 在场读实时解析值，空值/非法键入为空串）；`el.value = x` 写入——写受控 `value` 属性并强制回显（无视聚焦保护），不派发事件。

## API

### oas-input-number

#### 属性

| 属性 | 说明 | 类型 | 默认值 |
| --- | --- | --- | --- |
| `align` | 数字文本对齐 left/center/right（逻辑映射，RTL 镜像） | `string` | — |
| `autofocus` | 挂载后聚焦内层输入（原生 autofocus 不穿透 shadow） | `boolean` | — |
| `clearable` | 有值时显示清除按钮（一键回空值态） | `boolean` | — |
| `controls` | 步进按钮显隐（缺省显示；`controls="false"` 隐藏，键盘 ↑↓ 仍可步进） | — | — |
| `controls-position` | 按钮布局：`right`（默认，右侧横排 [-] [+] 两个 24×24 钮，满足 WCAG 2.5.8）/ `both`（两侧 −/+ 大按钮，满足 2.5.8）/ `right-stacked`（右侧上下箭头旧视觉，不满足 2.5.8——兼容选项，文档声明） | — | — |
| `decimal-separator` | 小数点字符（显示与键入解析用；缺省取生效 locale 的小数分隔符，提交值仍规范数字串） | `string` | — |
| `disabled` | 禁用 | `boolean` | — |
| `format` | Intl 风格声明式格式：`percent`（0.15→15%）/ `currency:USD` / `unit:GB`，跟随生效 locale（自身 `locale` > `config-provider` > 全局） | `string` | — |
| `grouping` | 千分位分组显示（解析时自动剥离分组符） | `boolean` | — |
| `label` | 可访问名称（`aria-label` 来源，未设时回退内置文案「数字输入框」） | `string` | — |
| `locale` | 格式化与缺省小数分隔符的生效 locale：自身属性 > config-provider > 全局 locale（非法标签安全回落，不抛错）；运行时切换即时重刷失焦回显 | — | — |
| `max` | 范围，越界自动钳制 | `string` | — |
| `min` | 范围，越界自动钳制 | `string` | — |
| `placeholder` | 占位文本（参与 aria-label 回退链） | `string` | — |
| `precision` | 小数位数 | `string` | — |
| `prefix-text` | 内嵌前缀文案（slot="prefix" 可分发任意内容，不参与数值解析） | `string` | — |
| `readonly` | 只读：可聚焦可复制可提交，按钮禁用 + aria-readonly，键盘/滚轮不改值 | `boolean` | — |
| `required` | 必填标记（驱动原生校验链 valueMissing；不透传内层 input） | `boolean` | — |
| `scrub` | 数字区指针微调（scrub，默认开启）：按住输入框横向拖动，每 4px 计一步（步长 = step）；Shift 精调（×0.2）、Alt 超精调（×0.04）；拖回按下位置恢复原值；位移不足一步视为普通点击（保留键入/文本选择）；松手按提交制写回（oas-change）；scrub="false" 关闭；触屏（coarse pointer）不启用 | `string` | `true` |
| `size` | 尺寸档位：`sm` / `md`（默认）/ `lg`（全称 `small` / `medium` / `large` 等价）：控高与字号联动 | — | — |
| `status` | 校验态：`error` / `warning` / `success` 边框语义色 | — | — |
| `step` | 步长 | `string` | `1` |
| `step-strictly` | 严格步进：提交值吸附最近 step 倍数 | `boolean` | — |
| `suffix-text` | 内嵌后缀文案（slot="suffix" 同上） | `string` | — |
| `value` | 当前值（受控） | `string` | — |
| `variant` | 形态 outlined/filled/borderless（对齐 input） | `string` | — |
| `wheel` | 聚焦时滚轮步进（上增下减；默认关防误触） | `boolean` | — |

#### Property（JS property；是否写回 attribute 见各行说明）

| Property | 说明 | 类型 | 默认值 |
| --- | --- | --- | --- |
| `value` | 当前值：实时解析后的数字串（空值 / 非法键入为空串） | `string` | — |

#### 方法

| 方法 | 签名 | 说明 |
| --- | --- | --- |
| `focus` | `focus(options?: FocusOptions): void` | label 点击聚焦委托：把焦点交给 shadow 内主输入（配合 oas-form-item 的 label 点击代理） |

#### 事件

| 事件 | 说明 |
| --- | --- |
| `oas-blur` | 失焦时派发（提交后），`detail: { value }` 携带提交后的新值 |
| `oas-change` | 步进或失焦变化，`detail: { value }`（数字；空值态为 `null`） |
| `oas-clear` | 点击清除按钮时派发（值回空值态），`detail: {}` |
| `oas-focus` | 聚焦时派发，`detail: { value }`（当前已提交值） |
| `oas-input` | 键入实时派发，`detail: { value }` 为当前显示文本（未提交） |

#### 插槽

| 名称 | 说明 |
| --- | --- |
| `prefix` | 前缀内容插槽（不参与数值解析） |
| `suffix` | 后缀内容插槽（不参与数值解析） |

#### CSS 变量

| CSS 变量 | 默认值 |
| --- | --- |
| `--oas-button-group-radius`（派生） | `var(--oas-radius-md)` |
| `--oas-input-number-controls-pad` | `54px` |
| `--oas-input-number-controls-w` | `50px` |
| `--oas-input-number-font`（派生） | `var(--oas-font-size-md)` |
| `--oas-input-number-height`（派生） | `var(--oas-control-height-md)` |
