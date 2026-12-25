/**
 * oas-sidenav 样式模块（Light-DOM：全部选择器以 oas-sidenav 标签限定作用域，不用 :host / ::part）。
 *
 * 拆出独立 `*-style.ts` 样式模块是仓库约定：api:scan 的组件源闭包收割（cssVars / parts）
 * 按同目录 `*-style.ts` 覆盖——公开 `--oas-sidenav-*` 定制变量随本模块进 manifest 与 API 表。
 *
 * 作用域与降级契约：
 * - 无 JS（无 `.is-enhanced`）：面板为普通块全部展开可见，组名/链接字色与字号已生效（走 token）；
 *   折叠动画、chevron 旋转只在升级态定义；
 * - 颜色只引用 `var(--oas-color-*)` 主题 token 与本组件 `--oas-sidenav-*` 定制变量（含暗色变体）；
 * - 间距全部 `var(--oas-sidenav-*, <px>)` 包裹（QA magicSpacing 门禁口径）；
 * - RTL 用 `:dir(rtl)` 判定（组件继承宿主方向，属性钩子不可靠）。
 */
export const SIDENAV_STYLE = `
oas-sidenav {
  display: block;
  font-family: inherit;
}
oas-sidenav .oas-sidenav-list,
oas-sidenav .oas-sidenav-sublist {
  list-style: none;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  margin: 0;
  padding: 0;
}
/* 顶层分组之间呼吸间距（分组块之间 10px；组内兄弟链接仍走 item-gap 2px） */
oas-sidenav .oas-sidenav-list {
  gap: var(--oas-sidenav-section-gap, 10px);
}
/* 子列表只做逻辑起点缩进（默认 16px：纯文字组名在按钮左 +8px，子链接盒子在 +16px、
   链接文字在 +26px，形成清晰层级；默认无竖向导轨线，tree-lines 属性开启时见下方规则）；
   margin-block 继承共享规则 margin: 0；min-height/overflow 供面板 grid 0fr 收拢动画压到 0 高 */
oas-sidenav .oas-sidenav-sublist {
  gap: var(--oas-sidenav-item-gap, 2px);
  margin-inline-start: var(--oas-sidenav-indent, 16px);
  min-height: 0;
  overflow: hidden;
}
/* 可选分组竖向连接线（tree-lines 属性开启，默认关闭）：纯样式属性选择器驱动，无 JS 时同样
   生效；border-inline-start 画在子列表逻辑起点（RTL 自动镜像），padding-inline-start 给连接线
   与链接留出间隙。特异性 (0,2,1) 高于共享规则 padding: 0（(0,1,1)）与基础 sublist 规则 */
oas-sidenav[tree-lines] .oas-sidenav-sublist {
  border-inline-start: 1px solid var(--oas-sidenav-guide-color, var(--oas-color-border));
  padding-inline-start: var(--oas-sidenav-guide-pad, 8px);
}
oas-sidenav .oas-sidenav-group-btn {
  display: flex;
  align-items: center;
  gap: var(--oas-sidenav-group-gap, 8px);
  box-sizing: border-box;
  width: 100%;
  border: none;
  background: none;
  cursor: pointer;
  text-align: start;
  padding: var(--oas-sidenav-group-pad-block, 6px) var(--oas-sidenav-group-pad-inline, 8px);
  border-radius: var(--oas-sidenav-item-radius, 6px);
  font-family: inherit;
  font-size: var(--oas-sidenav-group-font-size, 13px);
  font-weight: 600;
  line-height: 1.4;
  color: var(--oas-sidenav-group-color, var(--oas-color-text-primary));
}
oas-sidenav .oas-sidenav-group-btn:hover {
  background: var(--oas-sidenav-group-hover-bg, var(--oas-color-bg-hover));
}
oas-sidenav .oas-sidenav-group-btn:focus-visible {
  outline: 2px solid var(--oas-color-primary);
  outline-offset: -2px;
}
oas-sidenav .oas-sidenav-group-btn:disabled {
  cursor: not-allowed;
  opacity: 0.6;
  color: var(--oas-color-text-disabled);
}
oas-sidenav .oas-sidenav-group-btn:disabled:hover {
  background: none;
  color: var(--oas-color-text-disabled);
}
oas-sidenav .oas-sidenav-group-icon {
  display: inline-flex;
  flex: none;
  width: var(--oas-sidenav-group-icon-size, 16px);
  height: var(--oas-sidenav-group-icon-size, 16px);
  align-items: center;
  justify-content: center;
  color: var(--oas-sidenav-icon-color, var(--oas-color-text-secondary));
}
oas-sidenav .oas-sidenav-link-icon {
  display: inline-flex;
  flex: none;
  width: 16px;
  height: 16px;
  align-items: center;
  justify-content: center;
  color: var(--oas-sidenav-icon-color, var(--oas-color-text-secondary));
}
/* 图标/chevron 的 svg 块级化：消除 inline 基线间隙，组名垂直对齐稳定 */
oas-sidenav .oas-sidenav-group-icon svg,
oas-sidenav .oas-sidenav-link-icon svg,
oas-sidenav .oas-sidenav-chevron svg {
  display: block;
}
oas-sidenav .oas-sidenav-chevron {
  display: inline-flex;
  flex: none;
  margin-inline-start: auto;
  color: var(--oas-sidenav-icon-color, var(--oas-color-text-secondary));
}
oas-sidenav .oas-sidenav-link {
  display: flex;
  align-items: center;
  gap: var(--oas-sidenav-link-gap, 8px);
  position: relative;
  box-sizing: border-box;
  min-height: var(--oas-sidenav-link-min-height, 32px);
  padding: var(--oas-sidenav-link-pad-block, 5px) var(--oas-sidenav-link-pad-inline, 10px);
  border-radius: var(--oas-sidenav-item-radius, 6px);
  font-size: var(--oas-sidenav-link-font-size, 14px);
  line-height: 1.45;
  color: var(--oas-sidenav-link-color, var(--oas-color-text-secondary));
  text-decoration: none;
}
oas-sidenav a.oas-sidenav-link:visited {
  color: var(--oas-sidenav-link-color, var(--oas-color-text-secondary));
}
oas-sidenav a.oas-sidenav-link:hover {
  background: var(--oas-sidenav-link-hover-bg, var(--oas-color-bg-hover));
  color: var(--oas-sidenav-link-hover-color, var(--oas-color-text-primary));
}
oas-sidenav a.oas-sidenav-link:focus-visible {
  outline: 2px solid var(--oas-color-primary);
  outline-offset: -2px;
}
oas-sidenav a.oas-sidenav-link[aria-current='page'] {
  background: var(--oas-sidenav-active-bg, color-mix(in srgb, var(--oas-color-primary) 10%, transparent));
  color: var(--oas-sidenav-active-color, var(--oas-color-primary-text));
  font-weight: 600;
}
oas-sidenav a.oas-sidenav-link[aria-current='page']:hover {
  background: var(--oas-sidenav-active-hover-bg, color-mix(in srgb, var(--oas-color-primary) 14%, transparent));
}
/* 当前页指示条：胶囊内左侧 3×14px 短竖条（所有层级当前页链接通用）——占 3..6px，
   链接文字自 padding-inline 10px 起，距指示条 4px 且不因选中态移动；RTL 下随逻辑起点镜像 */
oas-sidenav a.oas-sidenav-link[aria-current='page']::before {
  content: '';
  position: absolute;
  inset-inline-start: var(--oas-sidenav-indicator-inset, 3px);
  top: 50%;
  transform: translateY(-50%);
  width: 3px;
  height: 14px;
  border-radius: 2px;
  background: var(--oas-sidenav-indicator-color, var(--oas-color-primary));
}
oas-sidenav a.oas-sidenav-link[aria-disabled='true'] {
  cursor: not-allowed;
  opacity: 0.6;
  color: var(--oas-color-text-disabled);
}
oas-sidenav a.oas-sidenav-link[aria-disabled='true']:hover {
  background: none;
  color: var(--oas-color-text-disabled);
}
/* 折叠/chevron 旋转只在升级态（.is-enhanced）启用：无 JS 时面板恒展开可见 */
oas-sidenav.is-enhanced .oas-sidenav-panel {
  display: grid;
  grid-template-rows: 0fr;
  overflow: hidden;
  transition: grid-template-rows var(--oas-sidenav-collapse-duration, 0.2s) var(--oas-sidenav-collapse-ease, ease-out);
}
oas-sidenav.is-enhanced .oas-sidenav-group-btn[aria-expanded='true'] + .oas-sidenav-panel {
  grid-template-rows: 1fr;
}
oas-sidenav.is-enhanced .oas-sidenav-chevron {
  transform: rotate(-90deg);
  transition: transform var(--oas-sidenav-collapse-duration, 0.2s) var(--oas-sidenav-collapse-ease, ease-out);
}
oas-sidenav.is-enhanced .oas-sidenav-group-btn[aria-expanded='true'] .oas-sidenav-chevron {
  transform: rotate(0deg);
}
oas-sidenav.is-enhanced .oas-sidenav-group-btn:dir(rtl) .oas-sidenav-chevron {
  transform: rotate(90deg);
}
oas-sidenav.is-enhanced .oas-sidenav-group-btn[aria-expanded='true']:dir(rtl) .oas-sidenav-chevron {
  transform: rotate(0deg);
}
@media (prefers-reduced-motion: reduce) {
  oas-sidenav.is-enhanced .oas-sidenav-panel,
  oas-sidenav.is-enhanced .oas-sidenav-chevron {
    transition: none;
  }
}
@media (forced-colors: active) {
  oas-sidenav .oas-sidenav-group-btn:focus-visible,
  oas-sidenav a.oas-sidenav-link:focus-visible {
    outline: 1px solid CanvasText;
    outline-offset: -2px;
  }
}
`
