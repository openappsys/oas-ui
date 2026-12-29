---
description: 点击触发器展开菜单，浮层定位到触发元素旁。
---

# Dropdown 下拉菜单

点击触发器展开菜单，浮层定位到触发元素旁。

## 基础用法

<DemoBlock title="点击触发">
  <oas-dropdown items='[{"label":"编辑","value":"edit","kind":"action"},{"label":"复制","value":"copy","kind":"action"},{"label":"删除","value":"delete","kind":"action"}]' placement="bottom">
    <oas-button type="primary">操作</oas-button>
  </oas-dropdown>
</DemoBlock>

## 触发方式

`trigger` 控制触发方式：`click`（默认）/ `hover` / `focus`，可空格分隔多选（如 `"click hover"`）。hover 触发时 `hover-delay` / `hover-hide-delay` 控制开合防抖延时（默认 150 / 100ms，无延时 hover 会闪开闪关）；悬停区域为触发器 + 浮层面板（跨间隙移动不闪关）。

<DemoBlock title="悬停触发">
  <oas-dropdown trigger="hover" items='[{"label":"编辑","value":"edit","kind":"action"},{"label":"复制","value":"copy","kind":"action"},{"label":"删除","value":"delete","kind":"action"}]'>
    <oas-button>悬停打开</oas-button>
  </oas-dropdown>
</DemoBlock>

<DemoBlock title="聚焦触发">
  <oas-dropdown trigger="focus" items='[{"label":"编辑","value":"edit","kind":"action"},{"label":"复制","value":"copy","kind":"action"},{"label":"删除","value":"delete","kind":"action"}]'>
    <oas-button>聚焦打开（Tab 或点击聚焦）</oas-button>
  </oas-dropdown>
</DemoBlock>

<DemoBlock title="多触发（click + hover）">
  <oas-dropdown trigger="click hover" items='[{"label":"编辑","value":"edit","kind":"action"},{"label":"复制","value":"copy","kind":"action"},{"label":"删除","value":"delete","kind":"action"}]'>
    <oas-button>点击或悬停</oas-button>
  </oas-dropdown>
</DemoBlock>

<DemoBlock title="自定义开合延时">
  <oas-space size="small">
    <oas-dropdown trigger="hover" hover-delay="400" items='[{"label":"编辑","value":"edit","kind":"action"}]'>
      <oas-button>hover-delay=400</oas-button>
    </oas-dropdown>
    <oas-dropdown trigger="hover" hover-hide-delay="400" items='[{"label":"编辑","value":"edit","kind":"action"}]'>
      <oas-button>hover-hide-delay=400</oas-button>
    </oas-dropdown>
  </oas-space>
</DemoBlock>

### 触屏降级（coarse pointer 自动生效）

触屏设备（`pointer: coarse`，如手机 / 平板）没有稳定的 hover 语义：点按会同时合成 hover 与 click，若沿用桌面行为会出现「刚展开即收起」。当 `trigger` 含 `hover` 时，触屏下 hover 通道自动停用、降级为**点按切换**——点按触发器展开、再点按收起、点按菜单外部关闭（外点关闭替代 hover-out）；fine pointer（桌面鼠标）行为完全不变，与受控 `open` 兼容。

<DemoBlock title="触屏点按切换（触屏设备自动生效）">
  <oas-dropdown id="dd-coarse-tap" trigger="hover" items='[{"label":"编辑","value":"edit","kind":"action"},{"label":"复制","value":"copy","kind":"action"},{"label":"删除","value":"delete","kind":"action"}]'>
    <oas-button>触屏点我</oas-button>
  </oas-dropdown>
</DemoBlock>

## 放置方向

<DemoBlock title="四个方向">
  <oas-dropdown placement="top" items='[{"label":"编辑","value":"edit","kind":"action"},{"label":"删除","value":"delete","kind":"action"}]'>
    <oas-button>上</oas-button>
  </oas-dropdown>
  <oas-dropdown placement="bottom" items='[{"label":"编辑","value":"edit","kind":"action"},{"label":"删除","value":"delete","kind":"action"}]'>
    <oas-button>下</oas-button>
  </oas-dropdown>
  <oas-dropdown placement="left" items='[{"label":"编辑","value":"edit","kind":"action"},{"label":"删除","value":"delete","kind":"action"}]'>
    <oas-button>左</oas-button>
  </oas-dropdown>
  <oas-dropdown placement="right" items='[{"label":"编辑","value":"edit","kind":"action"},{"label":"删除","value":"delete","kind":"action"}]'>
    <oas-button>右</oas-button>
  </oas-dropdown>
</DemoBlock>

## 12 向放置

`placement` 支持 12 向：四基向 `top / bottom / left / right` 各配 `-start` / `-end` 交叉轴对齐（`bottom-start` 面板左缘对齐触发器左缘，是最常见形态）。空间不足沿主轴翻转时对齐后缀保留（`bottom-start` → `top-start`），对齐后仍做视口夹取。

<DemoBlock title="12 向放置">
  <oas-space size="small">
    <oas-dropdown placement="bottom-start" items='[{"label":"编辑","value":"edit","kind":"action"},{"label":"删除","value":"delete","kind":"action"}]'>
      <oas-button>bottom-start</oas-button>
    </oas-dropdown>
    <oas-dropdown placement="bottom-end" items='[{"label":"编辑","value":"edit","kind":"action"},{"label":"删除","value":"delete","kind":"action"}]'>
      <oas-button>bottom-end</oas-button>
    </oas-dropdown>
    <oas-dropdown placement="right-start" items='[{"label":"编辑","value":"edit","kind":"action"},{"label":"删除","value":"delete","kind":"action"}]'>
      <oas-button>right-start</oas-button>
    </oas-dropdown>
    <oas-dropdown placement="top-end" items='[{"label":"编辑","value":"edit","kind":"action"},{"label":"删除","value":"delete","kind":"action"}]'>
      <oas-button>top-end</oas-button>
    </oas-dropdown>
  </oas-space>
</DemoBlock>

## 多级子菜单

items 项支持 `children` 数组级联子菜单（任意层级），hover / 点击展开，选中叶子项后自动收回并关闭；浮层菜单复用了 `oas-menu` 渲染，多级子菜单贴近视口边缘时自动向左 / 向上翻转保证完整可见。

<DemoBlock title="多级子菜单">
  <oas-dropdown items='[{"label":"文件","value":"file","children":[{"label":"新建","value":"new","children":[{"label":"文件","value":"new-file","kind":"action"},{"label":"窗口","value":"new-window","kind":"action"}]},{"label":"打开","value":"open","kind":"action"}]},{"label":"编辑","value":"edit","kind":"action"}]'>
    <oas-button>更多操作</oas-button>
  </oas-dropdown>
</DemoBlock>

## 禁用项

<DemoBlock title="禁用项">
  <oas-dropdown items='[{"label":"编辑","value":"edit","kind":"action"},{"label":"删除","value":"delete","kind":"action","disabled":true}]'>
    <oas-button>操作</oas-button>
  </oas-dropdown>
</DemoBlock>

## 整体禁用

`disabled` 禁用整个下拉：点击 / 悬停 / 聚焦均不响应，拆分箭头按钮置灰，宿主降饱和（opacity .6）并同步 `aria-disabled`。

<DemoBlock title="整体禁用">
  <oas-space size="small">
    <oas-dropdown disabled items='[{"label":"编辑","value":"edit","kind":"action"},{"label":"删除","value":"delete","kind":"action"}]'>
      <oas-button>禁用（click）</oas-button>
    </oas-dropdown>
    <oas-dropdown disabled split items='[{"label":"编辑","value":"edit","kind":"action"},{"label":"删除","value":"delete","kind":"action"}]'>
      <oas-button>禁用（split）</oas-button>
    </oas-dropdown>
  </oas-space>
</DemoBlock>

## 箭头

菜单面板带指向触发元素的箭头。箭头默认始终对准触发器中心在面板边上的投影，并按面板安全边距做边缘夹取——即使 `placement` 采用 `-start`/`-end` 后缀对齐或面板被视口避让偏移后，箭头仍跟随触发器中心。`arrow` 属性控制显隐（默认显示，`arrow="false"` 隐藏）；`arrow-point-at-center` 为兼容保留属性（默认即上述跟随行为，设与不设效果一致）；`auto-adjust-overflow` 控制视口空间不足时是否自动翻转/避让（默认开启，`auto-adjust-overflow="false"` 关闭）。

<DemoBlock title="带箭头">
  <oas-dropdown id="dd-arrow" placement="bottom" items='[{"label":"编辑","value":"edit","kind":"action"},{"label":"删除","value":"delete","kind":"action"}]'>
    <oas-button type="primary">带箭头</oas-button>
  </oas-dropdown>
</DemoBlock>

<DemoBlock title="箭头显隐">
  <oas-space size="small">
    <oas-dropdown items='[{"label":"编辑","value":"edit","kind":"action"}]'>
      <oas-button>默认（箭头）</oas-button>
    </oas-dropdown>
    <oas-dropdown id="dd-arrow-none" arrow="false" items='[{"label":"编辑","value":"edit","kind":"action"}]'>
      <oas-button>arrow="false"</oas-button>
    </oas-dropdown>
  </oas-space>
</DemoBlock>

<DemoBlock title="箭头跟随与关闭翻转">
  <oas-space size="small">
    <oas-dropdown placement="bottom-end" items='[{"label":"编辑当前项目的基础配置","value":"edit","kind":"action"},{"label":"复制完整配置到其他工作区","value":"copy","kind":"action"}]'>
      <oas-button>示例</oas-button>
    </oas-dropdown>
    <oas-dropdown auto-adjust-overflow="false" items='[{"label":"编辑","value":"edit","kind":"action"}]'>
      <oas-button>auto-adjust-overflow="false"</oas-button>
    </oas-dropdown>
    <oas-dropdown arrow-point-at-center placement="bottom-end" items='[{"label":"编辑当前项目的基础配置","value":"edit2","kind":"action"},{"label":"复制完整配置到其他工作区","value":"copy2","kind":"action"}]'>
      <oas-button>arrow-point-at-center（兼容）</oas-button>
    </oas-dropdown>
  </oas-space>
</DemoBlock>

## 选择事件

<DemoBlock title="选择事件">
  <oas-dropdown id="dd-event" onoas-select="ddLog(event)" items='[{"label":"编辑","value":"edit","kind":"action"},{"label":"复制","value":"copy","kind":"action"},{"label":"删除","value":"delete","kind":"action"}]'>
    <oas-button>选择操作</oas-button>
  </oas-dropdown>
  <oas-tag id="dd-result" type="info">尚未选择</oas-tag>
</DemoBlock>

## 选中不关闭

`hide-on-click` 控制选中菜单项后是否关闭（默认 `true` 选中即关；`"false"` 时保持打开，适合多选 / 勾选场景）。

<DemoBlock title="选中不关闭">
  <oas-dropdown id="dd-keep" hide-on-click="false" items='[{"label":"编辑","value":"edit","kind":"action"},{"label":"复制","value":"copy","kind":"action"},{"label":"删除","value":"delete","kind":"action"}]'>
    <oas-button>选中不关闭</oas-button>
  </oas-dropdown>
  <oas-tag id="dd-keep-result" type="info">尚未选择</oas-tag>
</DemoBlock>

## 受控显示

`open` 属性受控：外部按钮设置 / 移除 `open` 控制菜单显隐（点击外部 / Esc / 选择后仍会关闭）。

<DemoBlock title="受控显示（open 属性）">
  <oas-space size="small">
    <oas-button type="primary" size="small" onclick="event.stopPropagation; ddOpen(true)">打开</oas-button>
    <oas-button size="small" onclick="event.stopPropagation; ddOpen(false)">关闭</oas-button>
    <oas-tag id="dd-open-status" type="info">open: false</oas-tag>
  </oas-space>
  <oas-dropdown id="dd-ctrl" items='[{"label":"编辑","value":"edit","kind":"action"},{"label":"删除","value":"delete","kind":"action"}]'>
    <oas-button>触发元素</oas-button>
  </oas-dropdown>
</DemoBlock>

## 开合事件反馈

组件自己开关（点击 / 悬停 / 聚焦 / Esc / 外部点击 / 选中）都会派发 `oas-open-change`（`detail: { open }`），受控模式下宿主据此同步状态；宿主直接写 `open` 属性吸收状态时静默不回派（host 已知，避免双向绑定回环），与 tooltip / popover / combobox 等浮层口径一致。

<DemoBlock title="oas-open-change 事件">
  <oas-space size="small">
    <oas-dropdown id="dd-open-change" trigger="click hover" onoas-open-change="ddOpenChange(event)" items='[{"label":"编辑","value":"edit","kind":"action"},{"label":"删除","value":"delete","kind":"action"}]'>
      <oas-button>点击或悬停试试</oas-button>
    </oas-dropdown>
    <oas-tag id="dd-open-change-status" type="info">open: false</oas-tag>
  </oas-space>
</DemoBlock>

## 偏移与滚动

`offset` 调整浮层与触发器的间距（默认 8px）。页面滚动时浮层默认跟随触发器重算位置（fixed 定位与页面脱节修复）；`close-on-scroll` 改为滚动即关闭。

<DemoBlock title="偏移（offset）">
  <oas-space size="small">
    <oas-dropdown placement="bottom-start" items='[{"label":"编辑","value":"edit","kind":"action"}]'>
      <oas-button>默认（8px）</oas-button>
    </oas-dropdown>
    <oas-dropdown placement="bottom-start" offset="16" items='[{"label":"编辑","value":"edit","kind":"action"}]'>
      <oas-button>offset=16</oas-button>
    </oas-dropdown>
  </oas-space>
</DemoBlock>

<DemoBlock title="滚动关闭（close-on-scroll）">
  <oas-dropdown id="dd-scroll" close-on-scroll items='[{"label":"编辑","value":"edit","kind":"action"},{"label":"删除","value":"delete","kind":"action"}]'>
    <oas-button>打开后滚动页面试试</oas-button>
  </oas-dropdown>
</DemoBlock>

## 受控选中项

`value` 属性受控：外部设置 `value` 指定选中项（缺省 radio 形态，选中项在菜单内带 ✓ 与高亮标识、`aria-checked="true"`；触发器不回显当前值，示例用标签实时回显）；选择菜单项同样会更新 `value` 并派发 `oas-select`。

<DemoBlock title="受控选中（value 属性）">
  <oas-space size="small">
    <oas-button size="small" onclick="ddValue('edit')">选中「编辑」</oas-button>
    <oas-button size="small" onclick="ddValue('copy')">选中「复制」</oas-button>
    <oas-button size="small" onclick="ddValue('')">清除</oas-button>
    <oas-tag id="dd-value-status" type="info">value: -</oas-tag>
  </oas-space>
  <oas-dropdown id="dd-value" onoas-select="ddValueLog(event)" items='[{"label":"编辑","value":"edit"},{"label":"复制","value":"copy"},{"label":"删除","value":"delete"}]'>
    <oas-button>选择操作</oas-button>
  </oas-dropdown>
</DemoBlock>

## 动作菜单与选项菜单（ARIA 语义）

叶子项语义由 `kind` 决定，读屏角色随之三分：**命令列表**（编辑 / 删除等动作）声明 `kind: "action"` → `menuitem`，无勾选态、点击即执行；**单选互斥选项组**（缺省 `radio`）→ `menuitemradio` + `aria-checked`（选中项 ✓ 高亮，配合 `value` 受控）；**多选勾选**（`kind: "checkbox"`）→ `menuitemcheckbox` + `aria-checked`。`menuitemradio` 只应出现在真正的选项组——把命令项留成缺省 radio 会被读屏读成「未选中的选项」（WCAG 4.1.2）。菜单可访问名自动取触发按钮文本（APG menu button 惯例），也可用宿主 `aria-label` / `aria-labelledby` 显式指定，不再回落导航文案。

<DemoBlock title="动作菜单（kind: action → menuitem，无勾选态）">
  <oas-dropdown items='[{"label":"复制","value":"copy","kind":"action"},{"label":"粘贴","value":"paste","kind":"action"},{"label":"删除","value":"delete","kind":"action","danger":true}]'>
    <oas-button>动作菜单</oas-button>
  </oas-dropdown>
</DemoBlock>

<DemoBlock title="选项组（缺省 radio → menuitemradio + aria-checked 如实）">
  <oas-dropdown value='{"freq":"weekly"}' items='[{"type":"group","label":"推送频率","value":"freq","children":[{"label":"每天","value":"daily","kind":"radio"},{"label":"每周","value":"weekly","kind":"radio"},{"label":"每月","value":"monthly","kind":"radio"}]}]'>
    <oas-button>选项组</oas-button>
  </oas-dropdown>
</DemoBlock>

## 拆分下拉按钮

`split` 属性开启下拉按钮模式：主按钮 + 拆分箭头按钮。点箭头展开菜单，点主按钮派发 `oas-action`（绑定执行主操作，如保存）；菜单选择仍走 `oas-select`。

<DemoBlock title="拆分下拉按钮">
  <oas-dropdown split items='[{"label":"编辑","value":"edit","kind":"action"},{"label":"复制","value":"copy","kind":"action"},{"label":"删除","value":"delete","kind":"action"}]'>
    <oas-button type="primary">保存并提交</oas-button>
  </oas-dropdown>
</DemoBlock>

<DemoBlock title="主按钮动作事件">
  <oas-space size="small">
    <oas-dropdown id="dd-split" split onoas-action="ddSplitAction(event)" items='[{"label":"编辑","value":"edit","kind":"action"},{"label":"删除","value":"delete","kind":"action"}]'>
      <oas-button>更多操作</oas-button>
    </oas-dropdown>
    <oas-tag id="dd-split-result" type="info">尚未点击</oas-tag>
  </oas-space>
</DemoBlock>

## 加载中菜单项

菜单项配置 `loading: true` 即进入加载态：该项显示旋转 spinner、禁点（点击 / 键盘 / hover 均拦截），异步完成后更新 `items` 移除 `loading` 即恢复。下面的异步演示：选择「保存」后该项转圈禁点约 1.5 秒，随后恢复。

<DemoBlock title="loading 菜单项">
  <oas-dropdown items='[{"label":"保存","value":"save","kind":"action"},{"label":"同步中…","value":"syncing","kind":"action","loading":true},{"label":"删除","value":"delete","kind":"action"}]'>
    <oas-button>操作</oas-button>
  </oas-dropdown>
</DemoBlock>

<DemoBlock title="异步操作演示">
  <oas-space size="small">
    <oas-dropdown id="dd-async" onoas-select="ddAsyncLog(event)" items='[{"label":"保存","value":"save","kind":"action"},{"label":"另存为","value":"save-as","kind":"action"},{"label":"删除","value":"delete","kind":"action"}]'>
      <oas-button>选择操作</oas-button>
    </oas-dropdown>
    <oas-tag id="dd-async-status" type="info">尚未选择</oas-tag>
  </oas-space>
</DemoBlock>

## 子元素声明式通道

除 `items` JSON 外，可用 `<oas-dropdown-item>` / `<oas-dropdown-group>` / `<oas-dropdown-divider>` 子元素声明式书写菜单（`items` 属性**显式设置时优先**，未设置时解析子元素收敛到同一渲染路径）。默认插槽文本为 label，属性对齐 `items` 字段：`value` / `disabled` / `loading` / `icon` / `kind` / `danger` / `href` / `target` / `rel`；`<oas-dropdown-item>` 内直接嵌套子元素即递归为子菜单，`<oas-dropdown-group>` 的 `label` 属性为组标题（`value` 可作 radio 组 id），组内子元素平铺同层。子元素增删、属性与文本变化会自动重渲染（MutationObserver）。

<DemoBlock title="子元素声明式（分组 / 分隔线 / 嵌套 / checkbox / danger / href）">
  <oas-dropdown id="dd-decl" onoas-select="ddDeclLog(event)" placement="bottom-start">
    <oas-button type="primary">操作</oas-button>
    <oas-dropdown-group label="导航">
      <oas-dropdown-item value="home" kind="action">首页</oas-dropdown-item>
      <oas-dropdown-item value="docs" kind="action" href="/components/" target="_blank" rel="noopener">组件文档</oas-dropdown-item>
    </oas-dropdown-group>
    <oas-dropdown-divider></oas-dropdown-divider>
    <oas-dropdown-item value="edit">编辑
      <oas-dropdown-item value="copy" kind="action">复制</oas-dropdown-item>
      <oas-dropdown-item value="cut" kind="action">剪切</oas-dropdown-item>
    </oas-dropdown-item>
    <oas-dropdown-item value="grid" kind="checkbox">显示网格线</oas-dropdown-item>
    <oas-dropdown-divider></oas-dropdown-divider>
    <oas-dropdown-item value="delete" kind="action" danger>删除</oas-dropdown-item>
  </oas-dropdown>
  <oas-tag id="dd-decl-result" type="info">尚未选择</oas-tag>
</DemoBlock>

<DemoBlock title="动态增删（MutationObserver 自动刷新）">
  <oas-space size="small">
    <oas-button size="small" onclick="ddDeclAdd()">追加一项</oas-button>
  </oas-space>
  <oas-dropdown id="dd-decl-dyn" placement="bottom-start">
    <oas-button>动态菜单</oas-button>
    <oas-dropdown-item value="home" kind="action">首页</oas-dropdown-item>
    <oas-dropdown-item value="settings" kind="action">设置</oas-dropdown-item>
  </oas-dropdown>
</DemoBlock>

### 前置媒体（slot="leading"）

菜单项支持前置媒体插槽：在 `<oas-dropdown-item>`（与 `<oas-menu-item>` 通用）内放 `<template slot="leading">` 或带 `slot="leading"` 的直接子元素，内容渲染在 label 前、优先于 `icon` 图标（同时给时 icon 不渲染）；`loading` 加载态时 spinner 替换前置媒体位。适合头像、色块等任意富前置内容（`items` JSON 通道不支持——仅子元素声明式通道可用）。

<DemoBlock title="头像前置媒体（avatar 例）">
  <oas-dropdown id="dd-leading" placement="bottom-start">
    <oas-button>切换账号</oas-button>
    <oas-dropdown-item value="lin">林晓雨<template slot="leading"><oas-avatar size="small">林</oas-avatar></template></oas-dropdown-item>
    <oas-dropdown-item value="chen">陈以宁<template slot="leading"><oas-avatar size="small" color="success">陈</oas-avatar></template></oas-dropdown-item>
    <oas-dropdown-item value="zhao">赵启铭<template slot="leading"><oas-avatar size="small" color="warning">赵</oas-avatar></template></oas-dropdown-item>
    <oas-dropdown-divider></oas-dropdown-divider>
    <oas-dropdown-item value="logout" icon="close">退出登录</oas-dropdown-item>
  </oas-dropdown>
</DemoBlock>

<script setup>
import { onMounted } from 'vue'
onMounted(() => {
  window.ddLog = (e) => {
    const tag = document.getElementById('dd-result')
    if (tag) tag.textContent = `已选择：${e.detail.value}`
  }

  // reserve-width demo：切换选中项后显示当前值与触发器宽度（对比两颗按钮）
  const reserveOut = document.getElementById('dd-reserve-out')
  const reserveEl = document.getElementById('dd-reserve')
  if (reserveEl && reserveOut) {
    reserveEl.addEventListener('oas-select', (e) => {
      reserveOut.textContent = `已选：${e.detail.value}（触发器宽 ${Math.round(reserveEl.getBoundingClientRect().width)}px，不抖动）`
    })
  }

  const ctrl = document.getElementById('dd-ctrl')
  const openStatus = document.getElementById('dd-open-status')
  if (ctrl && openStatus) {
    const syncOpen = () => {
      openStatus.textContent = `open: ${ctrl.hasAttribute('open')}`
    }
    window.ddOpen = (open) => {
      if (open) ctrl.setAttribute('open', '')
      else ctrl.removeAttribute('open')
    }
    syncOpen
    // 点击外部 / Esc / 选择后由组件移除 open，用 MutationObserver 保持状态同步
    new MutationObserver(syncOpen).observe(ctrl, { attributes: true, attributeFilter: ['open'] })
  }

  const val = document.getElementById('dd-value')
  const valueStatus = document.getElementById('dd-value-status')
  if (val && valueStatus) {
    const syncValue = () => {
      valueStatus.textContent = `value: ${val.getAttribute('value') || '-'}`
    }
    window.ddValue = (v) => {
      if (v) val.setAttribute('value', v)
      else val.removeAttribute('value')
    }
    window.ddValueLog = (e) => {
      val.setAttribute('value', e.detail.value)
    }
    syncValue
    // 选择菜单项由组件更新 value，用 MutationObserver 保持状态同步
    new MutationObserver(syncValue).observe(val, { attributes: true, attributeFilter: ['value'] })
  }

  window.ddSplitAction = (e) => {
    const tag = document.getElementById('dd-split-result')
    if (tag) tag.textContent = `主按钮已点击（${e.type}）`
  }

  const keepDd = document.getElementById('dd-keep')
  const keepResult = document.getElementById('dd-keep-result')
  if (keepDd && keepResult) {
    keepDd.addEventListener('oas-select', (e) => {
      keepResult.textContent = `已选择：${e.detail.value}（菜单保持打开）`
    })
  }

  const openChangeDd = document.getElementById('dd-open-change')
  const openChangeStatus = document.getElementById('dd-open-change-status')
  if (openChangeDd && openChangeStatus) {
    window.ddOpenChange = (e) => {
      openChangeStatus.textContent = `open: ${e.detail.open}`
    }
  }

  const asyncDd = document.getElementById('dd-async')
  const asyncStatus = document.getElementById('dd-async-status')
  if (asyncDd && asyncStatus) {
    window.ddAsyncLog = (e) => {
      asyncStatus.textContent = `已选择：${e.detail.value}`
      if (e.detail.value !== 'save') return
      // 模拟异步：选中「保存」→ 该项转圈禁点 1.5s，随后恢复（菜单保持打开可观察）
      const mark = (loading) => {
        const items = JSON.parse(asyncDd.getAttribute('items') || '[]')
        const target = items.find((i) => i.value === 'save')
        if (!target) return
        if (loading) {
          target.loading = true
          asyncDd.setAttribute('items', JSON.stringify(items))
          // 组件在 select 转发后同步关闭菜单，下一帧再重开以展示 loading 态
          window.setTimeout(() => asyncDd.setAttribute('open', ''), 0)
        } else {
          delete target.loading
          asyncDd.setAttribute('items', JSON.stringify(items))
        }
      }
      mark(true)
      window.setTimeout(() => mark(false), 1500)
    }
  }

  // 子元素声明式通道：选中回显 + 运行时追加一项（MutationObserver 自动重渲染）
  window.ddDeclLog = (e) => {
    const tag = document.getElementById('dd-decl-result')
    if (tag) tag.textContent = `已选择：${e.detail.value}（子元素声明式通道）`
  }
  const declDyn = document.getElementById('dd-decl-dyn')
  if (declDyn) {
    window.ddDeclAdd = () => {
      const n = declDyn.querySelectorAll('oas-dropdown-item').length
      const item = document.createElement('oas-dropdown-item')
      item.setAttribute('value', `extra-${n}`)
      item.setAttribute('kind', 'action') // 动态项同为命令语义（menuitem，无勾选态）
      item.textContent = `动态项 ${n}`
      declDyn.appendChild(item)
    }
  }
})
</script>

## 触发器尺寸与类型

`size`（xs / small / medium / large / xl 五档，`sm/md/lg` 别名等价）与 `type`（对齐 oas-button 类型词汇）**透传到触发器 `oas-button`**（直系子级）：未设置的维度以触发器按钮自身属性为准；触发器不是 `oas-button` 时透传静默失效。非法 `size` 归一化回落 medium 并告警一次。

<DemoBlock title="size 五档透传">
  <oas-space size="small">
    <oas-dropdown size="xs" items='[{"label":"编辑","value":"edit","kind":"action"}]'><oas-button>xs</oas-button></oas-dropdown>
    <oas-dropdown size="small" items='[{"label":"编辑","value":"edit","kind":"action"}]'><oas-button>small</oas-button></oas-dropdown>
    <oas-dropdown size="medium" items='[{"label":"编辑","value":"edit","kind":"action"}]'><oas-button>medium</oas-button></oas-dropdown>
    <oas-dropdown size="large" items='[{"label":"编辑","value":"edit","kind":"action"}]'><oas-button>large</oas-button></oas-dropdown>
    <oas-dropdown size="xl" items='[{"label":"编辑","value":"edit","kind":"action"}]'><oas-button>xl</oas-button></oas-dropdown>
  </oas-space>
</DemoBlock>

<DemoBlock title="type 透传（对齐 button type）">
  <oas-space size="small">
    <oas-dropdown type="primary" items='[{"label":"编辑","value":"edit","kind":"action"}]'><oas-button>primary 触发器</oas-button></oas-dropdown>
    <oas-dropdown type="danger" items='[{"label":"编辑","value":"edit","kind":"action"}]'><oas-button>danger 触发器</oas-button></oas-dropdown>
  </oas-space>
</DemoBlock>

## 面板限高滚动

`max-height` 限制菜单面板最大高度（数字按 px，转发内层 `oas-menu` 同名通道），超出部分面板内部滚动，适合长菜单。

<DemoBlock title="max-height=120（面板内部滚动）">
  <oas-dropdown max-height="120" items='[{"label":"首页","value":"home","kind":"action"},{"label":"产品","value":"products","kind":"action"},{"label":"解决方案","value":"solutions","kind":"action"},{"label":"文档","value":"docs","kind":"action"},{"label":"博客","value":"blog","kind":"action"},{"label":"关于我们","value":"about","kind":"action"},{"label":"加入我们","value":"jobs","kind":"action"},{"label":"联系我们","value":"contact","kind":"action"}]'>
    <oas-button>长菜单（限高 120px）</oas-button>
  </oas-dropdown>
</DemoBlock>

## 触发器预留最宽选项（reserve-width）

<DemoBlock title="reserve-width：切值不抖（点开下拉切换选中项对比两颗按钮）">
  <div style="display: flex; gap: 12px; align-items: center; flex-wrap: wrap;">
    <oas-dropdown id="dd-reserve" reserve-width value="a" items='[{"label":"左对齐","value":"a"},{"label":"居中对齐","value":"b"},{"label":"两端对齐并自动换行","value":"c"}]'>
      <oas-button>对齐方式</oas-button>
    </oas-dropdown>
    <oas-dropdown id="dd-narrow" value="a" items='[{"label":"左对齐","value":"a"},{"label":"居中对齐","value":"b"},{"label":"两端对齐并自动换行","value":"c"}]'>
      <oas-button>对照（无预留）</oas-button>
    </oas-dropdown>
    <span id="dd-reserve-out" style="color: var(--oas-color-text-secondary); font-size: var(--oas-font-size-sm)"></span>
  </div>
</DemoBlock>

`reserve-width`（opt-in）量测全部菜单项 label 的最大文本宽，写入触发器 `min-width`：切换选中值时触发器尺寸不抖动（工具栏/筛选器高频切值场景）。`items` 属性与子元素声明式通道都参与量测，内容变化自动重测；移除属性恢复触发器原宽度。量测为近似值（触发器余量经 CSS 变量 `--oas-dropdown-reserve-pad` 调整，默认 40px）。上方第一颗按钮已开预留（三条选项中最宽者撑起），第二颗为对照；点开菜单切换选中项即可对比。

## API

### oas-dropdown

#### 属性

| 属性 | 说明 | 类型 | 默认值 |
| --- | --- | --- | --- |
| `arrow` | 是否显示指向触发元素的箭头（`arrow="false"` 隐藏，骨架保留） | `string` | `true` |
| `arrow-point-at-center` | 箭头始终对准触发器中心投影并做面板边缘安全夹取（视口避让偏移或 `-start`/`-end` 后缀对齐后仍跟随触发器）；本属性为兼容保留，设与不设行为一致 | — | — |
| `auto-adjust-overflow` | 视口空间不足时自动翻转/避让（`auto-adjust-overflow="false"` 关闭，面板可越出视口） | `string` | `true` |
| `close-on-scroll` | 页面滚动时关闭浮层（默认重定位跟随；true 时滚动即关） | `boolean` | — |
| `disabled` | 整体禁用：不响应任何触发 | `boolean` | — |
| `hide-on-click` | 选中项后是否关闭（默认 true；false 时选中不关闭，多选/勾选场景） | `string` | `true` |
| `hover-delay` | hover 触发时展开延迟毫秒数（默认 150） | — | — |
| `hover-hide-delay` | hover 触发时收起延迟毫秒数（默认 100） | — | — |
| `items` | 菜单项 JSON 数组（显式设置本属性时优先于子元素声明式通道，即使值为空数组；非法 JSON 或非数组回落 `[]`）。项 schema：`[{ value, label?, type?, kind?, disabled?, loading?, icon?, iconColor?, danger?, href?, target?, rel?, shortcut?, children? }]`——顶层每项须含字符串 `value`（解析按 `typeof value === 'string'` 过滤，分隔线/分组在 JSON 顶层同样须给 `value`）；`type` 取 `item`（默认）/`group`/`divider`，`kind` 取 `radio`（默认）/`action`/`checkbox`；`children` 递归嵌套子菜单项；`leading` 富前置媒体不经 JSON 传入（用子项 `slot="leading"`） | `string` | `[]` |
| `max-height` | 菜单面板限高滚动（数字补 px） | `string` | — |
| `offset` | 浮层与触发器的间距像素（默认 8） | — | — |
| `open` | 受控显示（布尔属性，存在即展开） | `boolean` | — |
| `placement` | 浮层位置（12 向，默认 `bottom`）：四基向 `top`/`bottom`/`left`/`right` 加可选交叉轴逻辑对齐后缀 `-start`/`-end`（如 `bottom-start`；`-start`/`-end` 为逻辑起止侧，RTL 下按书写方向镜像）；非法值回落 `bottom`。默认 `auto-adjust-overflow` 开启时空间不足沿主轴翻转（保留对齐后缀）并做视口避让；设为 `"false"` 时严格按请求位置不翻转不避让 | `string` | `bottom` |
| `portal` | 菜单面板挂载：默认 `on`——打开时菜单随锚点壳 portal 到 body 级宿主（规避 transform / filter / backdrop-filter / contain 祖先的 fixed 包含块捕获）；`off` 回退原位（宿主 shadow 内）。变量/主题经设施转发 | `string` | `on` |
| `reserve-width` | 触发器预留最宽选项宽（opt-in）：量测全部菜单项 label 的最大文本宽写入触发器 min-width，切换选中值时触发器尺寸不抖动；items/子元素变化自动重测；移除属性恢复触发器原宽度 | `boolean` | — |
| `size` | 透传触发器 oas-button 尺寸五档（别名归一，非法回落 medium） | `string` | — |
| `split` | 拆分下拉按钮（布尔属性）：主按钮 + 箭头按钮，点箭头开菜单、主按钮派发 oas-action | `boolean` | — |
| `trigger` | 触发方式：`click`（默认）/ `hover` / `focus`，空格分隔可多选（如 `"click hover"`）。含 `hover` 时触屏（coarse pointer）自动降级为点按切换：点按展开、再点按/外点关闭，桌面 hover 行为不变 | `string` | `click` |
| `type` | 透传触发器 oas-button 类型词汇 | `string` | — |
| `value` | 当前选中值 | `string` | — |

#### 事件

| 事件 | 说明 |
| --- | --- |
| `oas-action` | 拆分模式下点击主按钮，`detail: { originalEvent }` |
| `oas-open-change` | 内部交互导致的开合派发，`detail: { open: boolean }`；宿主直接写 open 属性静默不回派 |
| `oas-select` | 选择某项，`detail: { value }` |

#### 插槽

| 名称 | 说明 |
| --- | --- |
| 默认 | 触发器内容：默认槽位于内部 split 触发器容器（`.split-group`）内，放触发元素（首个直系子元素作为定位/交互锚点，如 oas-button）；`split` 时与右侧箭头按钮并排，非 `split` 时容器为 `display: contents`、箭头隐藏。`<oas-dropdown-item>` / `<oas-dropdown-group>` / `<oas-dropdown-divider>` 是 `display: none` 的菜单数据载体（不在此槽渲染，由组件解析进浮层 `oas-menu`；显式设置 `items` 时子项数据被忽略） |

#### CSS 变量

| CSS 变量 | 默认值 |
| --- | --- |
| `--oas-dropdown-arrow-height` | `12px` |
| `--oas-dropdown-arrow-radius` | `0` |
| `--oas-dropdown-arrow-width` | `12px` |
| `--oas-glass-blur` | `none` |
| `--oas-glass-ring` | `transparent` |
| `--oas-origin-x` | `center` |
| `--oas-origin-y` | `center` |

### oas-dropdown-item

#### 属性

| 属性 | 说明 | 类型 | 默认值 |
| --- | --- | --- | --- |
| `danger` | 破坏性项：红色语义（删除/退出等危险操作） | — | — |
| `disabled` | 禁用该项 | — | — |
| `href` | 链接地址：有 href 时渲染为原生 `<a>`（真实跳转 + 照常派发 `oas-select`） | — | — |
| `icon` | 前置图标（`@oas-ui/icons` 内置图标名） | — | — |
| `icon-color` | 图标颜色：样式固定为该色（覆盖选中/禁用态默认色），缺省 currentColor 跟随文字色（仅 items JSON 通道生效；子元素通道不解析该属性） | — | — |
| `kind` | 叶子项语义：`radio`（默认，可勾选）/ `action`（动作项，无勾选态、不写回 value）/ `checkbox`（多选勾选，value 数组勾选集） | — | — |
| `loading` | 加载中：渲染 spinner、禁点，由数据驱动恢复 | — | — |
| `rel` | 链接 rel（配合 href） | — | — |
| `shortcut` | 最右侧快捷键注释（kbd 视觉，与 menubar/menu shortcut 契约一致）（仅 items JSON 通道生效；子元素通道不解析该属性） | — | — |
| `target` | 链接 target（配合 href） | — | — |
| `value` | 选中值（子元素声明式通道的数据载体字段） | — | — |

#### 插槽

| 名称 | 说明 |
| --- | --- |
| 默认 | 下拉菜单项 label 内容（默认插槽文本）；直接子元素 `<oas-dropdown-item>` 递归为子菜单 children |
| `leading` | 前置媒体：在数据载体子项内放 `<template slot="leading">` 或直接子元素加 `slot="leading"`（内容克隆渲染在 label 前、优先于 icon 图标；loading 态由 spinner 替换；仅子元素声明式通道可用，items JSON 不支持） |

### oas-dropdown-group

#### 属性

| 属性 | 说明 | 类型 | 默认值 |
| --- | --- | --- | --- |
| `label` | 分组标题（组标题小字、次要色、不可点） | — | — |
| `value` | radio 组 id（组内点选只更新该组选中值） | — | — |

#### 插槽

| 名称 | 说明 |
| --- | --- |
| 默认 | 组内菜单项：子元素 `<oas-dropdown-item>` 平铺同层 |

### oas-dropdown-divider

#### 插槽

| 名称 | 说明 |
| --- | --- |
| 默认 | 分隔线数据载体（无属性，宿主解析为 `type: "divider"`） |

点击触发器切换显隐，点击外部 / 按 Esc / 选择后关闭；浮层为内层 `oas-menu`（`role="menu"`），支持多级级联子菜单与键盘导航。可访问性：菜单可访问名自动取触发按钮文本（APG menu button 惯例），或用宿主 `aria-label` / `aria-labelledby` 显式指定；叶子项 role 按语义三分——动作项（`kind: "action"`）为 `menuitem`（无勾选态）、选项项（缺省 `radio`）为 `menuitemradio` + `aria-checked`（选中态如实）、勾选项（`kind: "checkbox"`）为 `menuitemcheckbox` + `aria-checked`，带子菜单的父项为 `menuitem` + `aria-haspopup` / `aria-expanded`。
