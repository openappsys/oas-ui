---
description: "单选的线性分段选择器，用于轻度筛选 / 切换视图，role=\"radiogroup\"，可禁用单项。选中态指示器带滑动过渡动画。"
---

# Segmented 分段器

单选的线性分段选择器，用于轻度筛选 / 切换视图，`role="radiogroup"`，可禁用单项。选中态指示器带滑动过渡动画。

## 基础用法

<DemoBlock title="基础用法">
  <oas-segmented options='[{"label":"日","value":"day"},{"label":"周","value":"week"},{"label":"月","value":"month"}]'></oas-segmented>
</DemoBlock>

## 默认选中

<DemoBlock title="受控 value">
  <oas-segmented value="week" options='[{"label":"日","value":"day"},{"label":"周","value":"week"},{"label":"月","value":"month"}]'></oas-segmented>
</DemoBlock>

## 禁用单项

<DemoBlock title="禁用选项">
  <oas-segmented options='[{"label":"启用","value":"on"},{"label":"禁用","value":"off","disabled":true},{"label":"仅读","value":"ro","disabled":true}]'></oas-segmented>
</DemoBlock>

宿主级 `disabled` 属性禁用整个分段控件（自身显式禁用，或经 config-provider 全局禁用注入继承）：全部项置灰、改选与方向键都不响应、不派发 `oas-change`：

<DemoBlock title="整组禁用（disabled，可切换）">
  <oas-space direction="vertical" size="small">
    <oas-segmented id="seg-host-disabled" disabled value="week" options='[{"label":"日","value":"day"},{"label":"周","value":"week"},{"label":"月","value":"month"}]'></oas-segmented>
    <oas-space size="small">
      <oas-button id="seg-host-disabled-toggle" size="small">解除禁用</oas-button>
      <span id="seg-host-disabled-out" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)">整组禁用中：全部项置灰，改选与方向键都不响应</span>
    </oas-space>
  </oas-space>
</DemoBlock>

## 尺寸

`size` 支持 `small` / `medium`（默认）/ `large` 三档（对齐输入类控件的尺寸体系；就近跟随 config-provider 的 size 注入）：

<DemoBlock title="尺寸">
  <oas-space direction="vertical" size="small">
    <oas-segmented size="small" options='[{"label":"日","value":"day"},{"label":"周","value":"week"},{"label":"月","value":"month"}]'></oas-segmented>
    <oas-segmented options='[{"label":"日","value":"day"},{"label":"周","value":"week"},{"label":"月","value":"month"}]'></oas-segmented>
    <oas-segmented size="large" options='[{"label":"日","value":"day"},{"label":"周","value":"week"},{"label":"月","value":"month"}]'></oas-segmented>
  </oas-space>
</DemoBlock>

## 铺满

`block` 铺满父宽，选项等分：

<DemoBlock title="block 铺满">
  <oas-segmented block options='[{"label":"图表","value":"chart"},{"label":"列表","value":"list"},{"label":"看板","value":"board"}]'></oas-segmented>
</DemoBlock>

## 图标选项

选项的 `icon` 字段（oas-icons 图标名）渲染在文本前；`label` 省略时为仅图标形态，图标名自动转可读文本作 `aria-label` 兜底：

<DemoBlock title="图标选项">
  <oas-segmented options='[{"label":"列表","value":"list","icon":"menu"},{"label":"分组","value":"group","icon":"organization"},{"label":"树形","value":"tree","icon":"tree"}]'></oas-segmented>
</DemoBlock>

<DemoBlock title="仅图标">
  <oas-segmented options='[{"label":"","value":"star","icon":"star"},{"label":"","value":"filled","icon":"star-filled"},{"label":"","value":"like","icon":"heart"}]'></oas-segmented>
</DemoBlock>

## 纵向

`direction="vertical"` 纵向排列（侧边工具条等场景）；键盘导航随之切换为 `↑` / `↓`：

<DemoBlock title="纵向">
  <oas-segmented direction="vertical" options='[{"label":"列表","value":"list","icon":"menu"},{"label":"分组","value":"group","icon":"organization"},{"label":"树形","value":"tree","icon":"tree"}]'></oas-segmented>
</DemoBlock>

## 只读

`readonly` 可聚焦不可改选（与 `disabled` 的表单语义分立：值只读展示）：

<DemoBlock title="readonly">
  <oas-segmented readonly value="week" options='[{"label":"日","value":"day"},{"label":"周","value":"week"},{"label":"月","value":"month"}]'></oas-segmented>
</DemoBlock>

## 自定义选项渲染

`template[slot="option"]` 克隆渲染每个选项（`data-option-label` 元素绑定选项文本，对齐 select 的 option slot 惯例）：

<DemoBlock title="option slot">
  <oas-segmented options='[{"label":"日","value":"day"},{"label":"周","value":"week"},{"label":"月","value":"month"}]'>
    <template slot="option">
      <span style="display: inline-flex; align-items: center; gap: var(--oas-space-1)">
        <oas-icon name="arrow-right" size="12"></oas-icon>
        <b data-option-label></b>
      </span>
    </template>
  </oas-segmented>
</DemoBlock>

## 键盘与无障碍

底层为隐藏的原生 radio 组（`input[type="radio"]`，同名成组）：`Tab` 聚焦当前选中项，`←` / `→`（纵向 `↑` / `↓`）循环切换并跳过禁用项，`Home` / `End` 跳转首尾；焦点（roving tabindex）随选中项移动。设置 `name` 属性时作为内层 radio 组名（未设置时组件自动生成组名，多实例互不干扰）——组件非 form-associated，shadow 内的 radio 不被外层 form 收集提交，`name` 仅用于组内互斥与键盘语义。

## 切换事件

<DemoBlock title="oas-change 事件">
  <oas-space direction="vertical" size="small" style="width: 100%">
    <oas-segmented id="segmented-demo" options='[{"label":"图表","value":"chart"},{"label":"列表","value":"list"},{"label":"看板","value":"board"}]'></oas-segmented>
    <oas-tag type="primary" id="segmented-info">当前选中：chart</oas-tag>
  </oas-space>
</DemoBlock>

<script setup>
import { onMounted } from 'vue'
onMounted(() => {
  const seg = document.getElementById('segmented-demo')
  const info = document.getElementById('segmented-info')
  seg?.addEventListener('oas-change', (e) => {
    const { value } = e.detail
    info.textContent = `当前选中：${value}`
  })

  // 整组禁用切换：宿主写 / 摘 disabled 属性即时生效（与 config-provider 全局禁用注入同一通道）
  const hostDisabled = document.getElementById('seg-host-disabled')
  const hostDisabledToggle = document.getElementById('seg-host-disabled-toggle')
  const hostDisabledOut = document.getElementById('seg-host-disabled-out')
  const renderHostDisabled = () => {
    if (!hostDisabled || !hostDisabledOut || !hostDisabledToggle) return
    if (hostDisabled.hasAttribute('disabled')) {
      hostDisabledOut.textContent = '整组禁用中：全部项置灰，改选与方向键都不响应'
      hostDisabledToggle.textContent = '解除禁用'
    } else {
      hostDisabledOut.textContent = '已恢复：点选项试试，oas-change 照常派发'
      hostDisabledToggle.textContent = '重新禁用'
    }
  }
  hostDisabledToggle?.addEventListener('click', () => {
    if (!hostDisabled) return
    if (hostDisabled.hasAttribute('disabled')) hostDisabled.removeAttribute('disabled')
    else hostDisabled.setAttribute('disabled', '')
    renderHostDisabled()
  })
})
</script>

## API

### oas-segmented

#### 属性

| 属性 | 说明 | 类型 | 默认值 |
| --- | --- | --- | --- |
| `aria-label` | 单选组的可访问名（转发到内部 `role="radiogroup"` 容器；缺省不设置） | — | — |
| `aria-labelledby` | 可访问名第二通道：宿主 idref 列表原样转发到内部 `role="radiogroup"` 容器（移除后同步摘除；与 aria-label 同时设置时原生可访问名计算以 aria-labelledby 优先） | — | — |
| `block` | 铺满父容器（各项等宽均分） | — | — |
| `direction` | 排列方向：`horizontal`（默认）/ `vertical`（联动 aria-orientation 与轴向键） | `string` | `horizontal` |
| `disabled` | 禁用整个分段控件（自身显式禁用，或经 config-provider 全局禁用注入继承） | `boolean` | — |
| `name` | 内层原生 radio 组名（未设自动生成唯一名，多实例互不干扰）；仅用于组内互斥与键盘语义——组件非 form-associated，shadow 内 radio 不被外层 form 收集提交 | `string` | — |
| `options` | `[{ label, value, disabled? }]` JSON 字符串 | `string` | `[]` |
| `readonly` | 只读：可聚焦不可改选（radiogroup aria-readonly） | `boolean` | — |
| `size` | 尺寸档位 `small` / `medium`（默认）/ `large`；`sm`/`md`/`lg` 为等价别名 | `string` | `medium` |
| `value` | 选中值（缺省选第一项，受控属性） | `string` | — |

#### Property（JS property；是否写回 attribute 见各行说明）

| Property | 说明 | 类型 | 默认值 |
| --- | --- | --- | --- |
| `value` | 当前值：选中项值字符串 | `string` | — |

#### 事件

| 事件 | 说明 |
| --- | --- |
| `oas-change` | 切换，`detail: { value }` |

#### 插槽

| 名称 | 说明 |
| --- | --- |
| `option` | 选项自定义模板：用 `<template slot="option">` 提供（克隆到每个选项 label，`[data-option-label]` 节点绑定选项文本） |

容器 `role="radiogroup"`；每项为原生 `<input type="radio">` 底座（label 自身无 `role` / `aria-checked`，选中态与可访问名由内部原生 radio 承载；`aria-disabled` 状态属性保留）。宿主可经 `aria-label` 命名整组（转发到 radiogroup），也可用 `aria-labelledby` 关联页内元素（引用元素经跨根解析写入组容器：支持 `ariaLabelledByElements` 的引擎写活引用，其余以引用文本快照写组 `aria-label` 兜底——idref 不跨 shadow 边界，纯镜像读屏解析不到；引用缺失时回落宿主 `aria-label` 通道，快照文本不随引用变化自动追踪）。
