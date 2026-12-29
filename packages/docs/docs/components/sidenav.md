---
description: 站点导航链接树：Light-DOM 增强型文档/站点侧边导航。服务端直出无 JS 可用的链接树，浏览器加载后原位接管折叠开合与当前页高亮
---

# Sidenav 站点导航

**Light-DOM 增强型 Web Component**：`<oas-sidenav>` 直接扩展 `HTMLElement`（无 Shadow DOM），DOM 子树、类名与 CSS 变量全部公开。定位是站点/文档站的**链接导航树**——分组可折叠、当前页高亮、无 JS 可用。与其他导航件的分工：`oas-menu` 是应用内操作菜单（选中命令、子面板浮层）；`oas-sidebar` 是应用外壳侧栏（折叠/抽屉/调宽等容器布局能力）；`oas-tree` 是展示型数据树（选择/勾选/异步加载）。链接导航树场景选 `oas-sidenav`。

## 预渲染（SSR / 渐进增强）

服务端或构建期用纯渲染出口直出（裸 Node 可执行，零 DOM 依赖）：

```ts
// 服务端先注册 items 用到的 item 图标（如 menu / organization）：renderSidenavHtml 按图标运行时查表，
// 未注册的图标名不渲染图标位；客户端升级按 items 签名原位接管（签名一致不重建 DOM），SSR 缺的图标升级后也不会补
import '@oas-ui/icons/register'

import { renderSidenavHtml, renderSidenavStyleTag, type SidenavItem } from '@oas-ui/ui/navigation/sidenav/render'

// items / expanded 由宿主提供（此处仅作类型声明），序列化为 attribute 随导航子树一起进入 SSR 输出流
declare const items: SidenavItem[]
declare const expanded: string[]

const html =
  `<oas-sidenav items='${JSON.stringify(items)}' value="sidenav" expanded='${JSON.stringify(expanded)}'>` +
  renderSidenavHtml({ items, value: 'sidenav', expanded, idPrefix: 'sidenav-ssr' }) +
  `</oas-sidenav>` +
  renderSidenavStyleTag()
```

下面 demo 的 `<nav>` 子树就是 `renderSidenavHtml` 的真实产物（构建期直出）：

<DemoBlock title="预渲染子树 + 客户端原位接管">
  <div style="width: 240px">
    <oas-sidenav id="sidenav-ssr" items='[{"label":"指南","icon":"menu","children":[{"label":"安装","value":"install","href":"#install"},{"label":"主题与 Token","value":"tokens","href":"#tokens"}]},{"label":"组件","value":"group-components","children":[{"label":"按钮","value":"button","href":"#button"},{"label":"站点导航","value":"sidenav","href":"#sidenav"}]}]' value="sidenav" expanded='["group-0","group-components"]'>
      <nav class="oas-sidenav-nav" aria-label="Site navigation" data-id-prefix="sidenav-ssr" data-items-sig="wjgbpi">
        <ul class="oas-sidenav-list">
          <li class="oas-sidenav-group" data-group-key="group-0">
            <button type="button" class="oas-sidenav-group-btn" id="sidenav-ssr-btn-0" aria-expanded="true" aria-controls="sidenav-ssr-panel-0" data-group-key="group-0">
              <span class="oas-sidenav-group-icon" aria-hidden="true"><svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" focusable="false"><path d="M3 4.5 H13 M3 8 H13 M3 11.5 H13" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></span><span class="oas-sidenav-group-label">指南</span><span class="oas-sidenav-chevron" aria-hidden="true"><svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" focusable="false"><path d="M4 6 L8 10 L12 6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
            </button>
            <div class="oas-sidenav-panel" id="sidenav-ssr-panel-0">
              <ul class="oas-sidenav-sublist">
                <li class="oas-sidenav-item">
                  <a class="oas-sidenav-link" href="#install" data-value="install"><span class="oas-sidenav-link-label">安装</span></a>
                </li>
                <li class="oas-sidenav-item">
                  <a class="oas-sidenav-link" href="#tokens" data-value="tokens"><span class="oas-sidenav-link-label">主题与 Token</span></a>
                </li>
              </ul>
            </div>
          </li>
          <li class="oas-sidenav-group" data-group-key="group-components">
            <button type="button" class="oas-sidenav-group-btn" id="sidenav-ssr-btn-1" aria-expanded="true" aria-controls="sidenav-ssr-panel-1" data-group-key="group-components">
              <span class="oas-sidenav-group-label">组件</span><span class="oas-sidenav-chevron" aria-hidden="true"><svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" focusable="false"><path d="M4 6 L8 10 L12 6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
            </button>
            <div class="oas-sidenav-panel" id="sidenav-ssr-panel-1">
              <ul class="oas-sidenav-sublist">
                <li class="oas-sidenav-item">
                  <a class="oas-sidenav-link" href="#button" data-value="button"><span class="oas-sidenav-link-label">按钮</span></a>
                </li>
                <li class="oas-sidenav-item">
                  <a class="oas-sidenav-link" href="#sidenav" aria-current="page" data-value="sidenav"><span class="oas-sidenav-link-label">站点导航</span></a>
                </li>
              </ul>
            </div>
          </li>
        </ul>
      </nav>
    </oas-sidenav>
  </div>
  <div style="flex: 1; min-width: 220px; display: grid; gap: var(--oas-space-3)">
    <div id="install" style="scroll-margin-top: calc(var(--vp-nav-height, 64px) + 16px); padding: var(--oas-space-3); border: 1px solid var(--oas-color-border); border-radius: var(--oas-radius-md); background: var(--oas-color-bg)">
      <strong style="font-size: var(--oas-font-size-sm)">安装</strong>
      <p style="margin: var(--oas-space-1) 0 0; font-size: var(--oas-font-size-sm); color: var(--oas-color-text-secondary)">落点块 #install：点击侧边导航中指向该锚点的链接（如上方「安装」）即滚动到这里。</p>
    </div>
    <div id="tokens" style="scroll-margin-top: calc(var(--vp-nav-height, 64px) + 16px); padding: var(--oas-space-3); border: 1px solid var(--oas-color-border); border-radius: var(--oas-radius-md); background: var(--oas-color-bg)">
      <strong style="font-size: var(--oas-font-size-sm)">主题与 Token</strong>
      <p style="margin: var(--oas-space-1) 0 0; font-size: var(--oas-font-size-sm); color: var(--oas-color-text-secondary)">落点块 #tokens：点击指向该锚点的「主题与 Token」链接即滚动到这里。</p>
    </div>
    <div id="button" style="scroll-margin-top: calc(var(--vp-nav-height, 64px) + 16px); padding: var(--oas-space-3); border: 1px solid var(--oas-color-border); border-radius: var(--oas-radius-md); background: var(--oas-color-bg)">
      <strong style="font-size: var(--oas-font-size-sm)">按钮</strong>
      <p style="margin: var(--oas-space-1) 0 0; font-size: var(--oas-font-size-sm); color: var(--oas-color-text-secondary)">落点块 #button：点击指向该锚点的「按钮」链接即滚动到这里。</p>
    </div>
    <div id="sidenav" style="scroll-margin-top: calc(var(--vp-nav-height, 64px) + 16px); padding: var(--oas-space-3); border: 1px solid var(--oas-color-border); border-radius: var(--oas-radius-md); background: var(--oas-color-bg)">
      <strong style="font-size: var(--oas-font-size-sm)">站点导航</strong>
      <p style="margin: var(--oas-space-1) 0 0; font-size: var(--oas-font-size-sm); color: var(--oas-color-text-secondary)">落点块 #sidenav：当前页高亮项「站点导航」对应的演示落地锚点。</p>
    </div>
  </div>
</DemoBlock>

组件加载后**原位接管**：不重建 DOM、节点身份不变；挂 `.is-enhanced` 升级类启用折叠动画与 chevron 旋转，收起面板补 `inert`，样式 `<style data-oas-sidenav-style>` 全文档只注入一份。无 JS 时所有面板展开可见、链接原生可点——导航功能完整。

## 数据驱动（CSR）

只写空标签 + `items` 属性时，首次连接在客户端渲染同一模板（SSR 与 CSR 结构完全一致）：

<DemoBlock title="items 数据驱动（文档目录分组 + 图标）">
  <div style="width: 260px">
    <oas-sidenav id="sidenav-csr" items='[{"label":"指南","icon":"menu","children":[{"label":"安装","value":"install","href":"/guide/getting-started"},{"label":"主题与 Token","value":"tokens","href":"/guide/tokens"},{"label":"国际化","value":"i18n","href":"/guide/faq#国际化-i18n"}]},{"label":"组件","value":"group-components","icon":"organization","children":[{"label":"导航","children":[{"label":"菜单","value":"menu","href":"/components/menu"},{"label":"站点导航 Sidenav","value":"sidenav","href":"/components/sidenav"},{"label":"面包屑","value":"breadcrumb","href":"/components/breadcrumb"}]},{"label":"数据表格","value":"table","href":"/components/table"}]},{"label":"发布日志","value":"changelog","href":"https://oas-ui.dev/changelog","target":"_blank","rel":"noopener noreferrer","icon":"external-link"}]' value="sidenav" expanded='["group-0","group-components","group-components-0"]'></oas-sidenav>
  </div>
</DemoBlock>

`items` 条目字段：`{ label, value?, href?, target?, rel?, icon?, iconColor?, disabled?, children? }`。带 `children` 的条目即分组；分组 key 取 `item.value`，缺省回落 `group-<索引路径>`（同一份 items 内稳定，如 `group-0`、`group-1-0`）。

## 受控 value / expanded

`value` 控制当前页高亮（叶子匹配值 = `item.value` 缺省回落 `href`；空串 = 无高亮）；`expanded` 是展开分组 key 的 JSON 数组。外部程序化改属性时组件**原地增量同步**——只移动 `aria-current` / 更新 `aria-expanded` 与面板 `inert`，不重建节点、不派发事件；仅用户点击分组开合才派发 `oas-expand-change`（`detail: { expanded }`）。`expanded` 属性缺席时，首次连接按当前 `value` 命中叶子的祖先分组自动播种。

<DemoBlock title="外部按钮切换高亮与展开集合">
  <div style="width: 260px">
    <div style="display:flex;gap:var(--oas-space-2);margin-bottom:var(--oas-space-2);flex-wrap:wrap">
      <oas-button size="small" id="sidenav-ctrl-highlight">高亮「主题」</oas-button>
      <oas-button size="small" id="sidenav-ctrl-clear">清除高亮</oas-button>
      <oas-button size="small" id="sidenav-ctrl-collapse">全部收起</oas-button>
    </div>
    <oas-sidenav id="sidenav-ctrl" label="文档导航" items='[{"label":"指南","icon":"menu","children":[{"label":"安装","value":"install","href":"#install"},{"label":"主题与 Token","value":"tokens","href":"#tokens"}]},{"label":"组件","value":"group-components","children":[{"label":"按钮","value":"button","href":"#button"},{"label":"站点导航","value":"sidenav","href":"#sidenav"}]}]' value="sidenav" expanded='["group-0","group-components"]'></oas-sidenav>
    <p id="sidenav-ctrl-output" style="color:var(--oas-color-text-secondary);font-size:var(--oas-font-size-sm);margin:var(--oas-space-2) 0 0"></p>
  </div>
</DemoBlock>

程序化写 `value` / `expanded` 属性即原地同步（输出行实时显示属性镜像）；点击分组按钮则派发 `oas-expand-change`，输出行显示事件 detail。

<script setup>
import { onMounted } from 'vue'
onMounted(async () => {
  // import 须在 onMounted 内：顶层 await import 会在 vitepress 构建期 SSR 求值（Node 无 HTMLElement）
  await import('@oas-ui/ui')
  const ctrl = document.getElementById('sidenav-ctrl')
  const out = document.getElementById('sidenav-ctrl-output')
  if (!ctrl || !out) return
  const report = () => {
    out.textContent = `value=${ctrl.getAttribute('value') || '（无）'}；expanded=${ctrl.getAttribute('expanded')}`
  }
  document.getElementById('sidenav-ctrl-highlight')?.addEventListener('oas-click', () => {
    ctrl.setAttribute('value', 'tokens')
    report()
  })
  document.getElementById('sidenav-ctrl-clear')?.addEventListener('oas-click', () => {
    ctrl.removeAttribute('value')
    report()
  })
  document.getElementById('sidenav-ctrl-collapse')?.addEventListener('oas-click', () => {
    ctrl.setAttribute('expanded', '[]')
    report()
  })
  ctrl.addEventListener('oas-expand-change', (e) => {
    out.textContent = `oas-expand-change：expanded=${JSON.stringify(e.detail.expanded)}`
  })
  report()
  window.sidenavCtrlReady = true
})
</script>

## 多级嵌套 / 禁用项 / 外链

<DemoBlock title="三层嵌套 + 禁用叶子 + 新窗口外链">
  <div style="width: 260px">
    <oas-sidenav id="sidenav-nested" tree-lines items='[{"label":"一级分组","children":[{"label":"二级分组","children":[{"label":"三级页面","value":"level-3-a","href":"#level-3-a"},{"label":"禁用页面","value":"level-3-x","href":"#level-3-x","disabled":true}]},{"label":"二级页面","value":"level-2-b","href":"#level-2-b"}]},{"label":"外链（新窗口）","value":"ext","href":"https://oas-ui.dev/","target":"_blank","rel":"noopener noreferrer"}]' value="level-3-a" expanded='["group-0","group-0-0"]'></oas-sidenav>
  </div>
</DemoBlock>

本例开启 `tree-lines` 展示分组竖向连接线（默认关闭）。

- 禁用叶子：`aria-disabled="true"` + `tabindex="-1"`，点击拦截默认导航（`href` 仍保留，左键 `preventDefault`；中键/右键原生行为不劫持）；
- 禁用分组：按钮 `disabled` 只禁止用户开合；若当前 `value` 命中其内部叶子，首次连接仍会初始展开（数据归属不被禁用阻断）；
- 外链建议 `target="_blank"` 配 `rel="noopener noreferrer"`；`javascript:` 等可执行协议经安全过滤后**不输出 `href`**（退化为无 href 锚点）；
- 嵌套子列表逐级缩进（`--oas-sidenav-indent`，默认纯缩进无竖向导轨线；设置布尔属性 `tree-lines`（或 property `treeLines = true`）开启分组竖向连接线，纯样式驱动、无 JS 时同样生效，颜色与间隙由 `--oas-sidenav-guide-color` / `--oas-sidenav-guide-pad` 定制）；当前页链接为淡底胶囊 + 胶囊内左侧短指示条；顶层分组之间默认 10px 呼吸间距；
- `id` 前缀在首次连接时确定（宿主 `id` 优先）：连接后再改宿主 `id` 不会重写已有节点 id，宿主需保证同文档 `id` 唯一。

## 无 JS 可用性（渐进增强契约）

- **无 JS**：所有面板展开可见、链接原生可点，样式由 `renderSidenavStyleTag()` 提供——导航功能完整。渐进增强约定：SSR 直出串的分组按钮统一 `aria-expanded="true"`（与「全部面板可见」的真实状态一致），组件升级后由 `syncExpanded()` 原地改写为精确开合值，同一同步任务完成、无闪烁；
- **JS 升级**：面板按 `expanded` 收拢（`inert` 收敛焦点）、chevron 旋转、`aria-current="page"` 高亮与 `oas-expand-change` 事件生效；
- 图标走图标运行时查表（内置集已随全量入口注册；按需引入时 `import '@oas-ui/icons/register'` 一次），无图标或未注册的图标名不渲染图标位（不占位，纯文字组名更紧凑）。

## 主题定制（公开 CSS 变量）

DOM 与样式都在 light DOM：宿主直接用 CSS 变量定制即可，**无需 shadow 注入**。

<DemoBlock title="--oas-sidenav-* 变量定制（绿色系高亮 + 胶囊圆角）">
  <div style="width: 260px">
    <oas-sidenav id="sidenav-themed" style="--oas-sidenav-indent: 20px; --oas-sidenav-item-radius: 999px; --oas-sidenav-active-bg: transparent; --oas-sidenav-active-color: var(--oas-color-success-text); --oas-sidenav-indicator-color: var(--oas-color-success); --oas-sidenav-section-gap: 16px" items='[{"label":"指南","icon":"menu","children":[{"label":"安装","value":"install","href":"#install"},{"label":"主题与 Token","value":"tokens","href":"#tokens"}]},{"label":"组件","value":"group-components","children":[{"label":"按钮","value":"button","href":"#button"},{"label":"站点导航","value":"sidenav","href":"#sidenav"}]}]' value="sidenav" expanded='["group-0","group-components"]'></oas-sidenav>
  </div>
</DemoBlock>

## Light DOM 架构说明

- 组件直接 `extends HTMLElement`，无 Shadow DOM：`<nav class="oas-sidenav-nav">` 子树就是宿主文档的一部分，全局 CSS 与 CSS 变量直接作用，类名公开可覆写；
- 样式注入：组件连接时检测 `style[data-oas-sidenav-style]`，缺失才注入（文档级一份；宿主在 ShadowRoot 内则注入到该根，同样去重）；
- 无障碍：内部不使用 `role="menu"` / `menuitem` 语义（导航链接树不是菜单），链接天然在 Tab 序里；分组按钮 `aria-expanded` / `aria-controls` 与面板 `inert` 同步；`nav` 带可读名称（`label` 属性或宿主 `aria-label`，缺省 `Site navigation`）；
- id 唯一性：全部 id 由 id 前缀（宿主 `id`，无 id 时内部唯一 id）+ 0 起索引路径派生，同文档多实例不冲突；
- 事件契约：仅用户点击分组开合派发 `oas-expand-change`（bubbles + composed）；程序化写 `expanded` 属性只同步不派发。叶子链接的 click 不拦截，原生 `<a>` 行为保留（宿主 router 接管）。

## API

### oas-sidenav

#### 属性

| 属性 | 说明 | 类型 | 默认值 |
| --- | --- | --- | --- |
| `expanded` | 展开的分组 key 集合（JSON 数组 attribute）：缺席时首次连接按当前 value 命中叶子的祖先分组播种回写；程序化设置原地同步组按钮 aria-expanded 与面板 inert，不派发事件（仅用户点击开合派发）；分组 key = item.value 缺省回落 `group-<索引路径>` | `string[] \| string \| null` | — |
| `items` | 条目数据（JSON attribute + property 双通道）：`[{label, value?, href?, target?, rel?, icon?, iconColor?, disabled?, children?}]`。带 children 的条目为分组（分组 key = value，缺省回落 `group-<索引路径>`）；叶子为链接（当前页匹配值 = value，缺省回落 href）；label 为纯文本转义渲染；icon 走图标运行时查表（无图标或未注册名不渲染图标位，不占位）；href 经协议白名单过滤（`javascript:` 等不输出 href） | `SidenavItem[] \| string \| null` | — |
| `label` | 内部 nav 的可读名称（aria-label）：非空 label 优先；缺省回落宿主 aria-label；两者都未给时保留 SSR 已渲染名称（仍缺失才写内置英文兜底）；连接后动态更新（原地同步，不重建 DOM） | — | — |
| `tree-lines` | 分组竖向连接线开关（布尔 presence 属性）：开启后子列表沿逻辑起点绘制 1px 连接细线并让出 `--oas-sidenav-guide-pad` 内距；默认关闭为纯缩进无竖线；纯样式属性选择器驱动，动态切换即时生效、不重建 DOM | `boolean` | — |
| `value` | 当前页路由/当前值：命中的叶子标 `aria-current="page"`（至多一个；空串或不匹配全部移除）。程序化设置原地增量同步——不重建节点、不改展开集合、不派发事件 | `string \| null` | — |

#### Property（JS property；是否写回 attribute 见各行说明）

| Property | 说明 | 类型 | 默认值 |
| --- | --- | --- | --- |
| `expanded` | property 通道（string[] 数组直赋或 JSON 字符串容错）：赋值回写 expanded 属性并同步开合；null 移除属性（= 全部收起） | `string[] \| string \| null` | — |
| `items` | property 通道（SidenavItem[] 数组直赋或 JSON 字符串容错）：赋值回写 items 属性并重建内部 DOM（宿主 id 作 id 前缀，多实例 id 不冲突）；null 移除属性（渲染空导航） | `SidenavItem[] \| string \| null` | — |
| `treeLines` | property 通道（boolean）：赋 true 写入 tree-lines 属性开启分组竖向连接线，赋 false 移除属性（默认关闭）；读写均映射属性 presence，切换不重建 DOM | `boolean` | — |
| `value` | property 通道（string）：赋值回写 value 属性并原地同步高亮；null 移除属性 | `string \| null` | — |

#### 事件

| 事件 | 说明 |
| --- | --- |
| `oas-expand-change` | 用户点击分组按钮开合后派发，detail { expanded: string[] }（bubbles + composed）；程序化 setAttribute("expanded") 不派发 |

#### CSS 变量

| CSS 变量 | 说明 | 默认值 |
| --- | --- | --- |
| `--oas-sidenav-active-bg`（派生） | 当前页背景 | `color-mix(in srgb, var(--oas-color-primary) 10%, transparent)` |
| `--oas-sidenav-active-color`（派生） | 当前页文字颜色 | `var(--oas-color-primary-text)` |
| `--oas-sidenav-active-hover-bg`（派生） | 当前页悬停背景 | `color-mix(in srgb, var(--oas-color-primary) 14%, transparent)` |
| `--oas-sidenav-collapse-duration` | 折叠动画时长（仅升级态生效） | `0.2s` |
| `--oas-sidenav-collapse-ease` | 折叠动画缓动（仅升级态生效） | `ease-out` |
| `--oas-sidenav-group-color`（派生） | 组名文字颜色 | `var(--oas-color-text-primary)` |
| `--oas-sidenav-group-font-size` | 组名字号 | `13px` |
| `--oas-sidenav-group-gap` | 组按钮内图标/文字/chevron 间距 | `8px` |
| `--oas-sidenav-group-hover-bg`（派生） | 组按钮悬停背景 | `var(--oas-color-bg-hover)` |
| `--oas-sidenav-group-icon-size` | 分组图标槽位尺寸（仅有效图标时渲染） | `16px` |
| `--oas-sidenav-group-pad-block` | 组按钮纵向内边距 | `6px` |
| `--oas-sidenav-group-pad-inline` | 组按钮横向内边距 | `8px` |
| `--oas-sidenav-guide-color`（派生） | 分组竖向连接线颜色（仅 tree-lines 开启时生效） | `var(--oas-color-border)` |
| `--oas-sidenav-guide-pad` | 分组竖向连接线与子项之间的横向间隙（仅 tree-lines 开启时生效） | `8px` |
| `--oas-sidenav-icon-color`（派生） | 组图标与 chevron 颜色 | `var(--oas-color-text-secondary)` |
| `--oas-sidenav-indent` | 子列表相对分组行的缩进（逻辑起点外距） | `16px` |
| `--oas-sidenav-indicator-color`（派生） | 当前页指示条颜色 | `var(--oas-color-primary)` |
| `--oas-sidenav-indicator-inset` | 当前页指示条相对胶囊左缘内缩（胶囊内左侧短指示条） | `3px` |
| `--oas-sidenav-item-gap` | 子列表内兄弟条目纵向呼吸间距 | `2px` |
| `--oas-sidenav-item-radius` | 组按钮与链接行圆角 | `6px` |
| `--oas-sidenav-link-color`（派生） | 链接文字颜色（:visited 同色） | `var(--oas-color-text-secondary)` |
| `--oas-sidenav-link-font-size` | 链接字号 | `14px` |
| `--oas-sidenav-link-gap` | 链接行内图标/文字间距 | `8px` |
| `--oas-sidenav-link-hover-bg`（派生） | 链接悬停背景 | `var(--oas-color-bg-hover)` |
| `--oas-sidenav-link-hover-color`（派生） | 链接悬停文字颜色 | `var(--oas-color-text-primary)` |
| `--oas-sidenav-link-min-height` | 链接行最小高度 | `32px` |
| `--oas-sidenav-link-pad-block` | 链接行纵向内边距 | `5px` |
| `--oas-sidenav-link-pad-inline` | 链接行横向内边距 | `10px` |
| `--oas-sidenav-section-gap` | 顶层分组之间纵向呼吸间距 | `10px` |
