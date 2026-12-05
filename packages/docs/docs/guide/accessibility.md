---
description: OAS-UI 以 WCAG 2.2 AA 为目标（2.1 AA 全量覆盖，2.2 delta 已完成全组件审计与机械修复），并有持续的 axe 自动化审计。
---

# 无障碍（A11y）

OAS-UI 以 WCAG 2.2 AA 为目标（2.1 AA 全量覆盖，2.2 delta 已完成全组件审计与机械修复），并有持续的 axe 自动化审计。

## 自动化审计

Playwright + axe-core 对每个组件 demo 页执行审计，零严重违规为通过标准：

```bash
pnpm test:e2e
```

审计范围覆盖 `wcag2a` / `wcag2aa` / `wcag21aa` 规则集：组件页检查 demo 区域（`.demo-block`），guide 页检查页面主体（`.vp-doc`，含正文、代码块与配方 demo）。

此外还有两条补充通道：

- **交互态审计**：静态扫描只看页面默认态——`interactive-a11y.spec` 逐 demo 真实点击（打开浮层、选中、触发校验错误）后对点击态 DOM 重扫同一套规则，light/dark 双主题，感知对比度三档硬闸（<60/<45/<30 零容忍）。
- **真实读屏（本地 opt-in）**：NVDA + Guidepup 驱动真实读屏器，41 个场景命令式断言（名称/角色/状态播报、对话框焦点陷阱与归还、live region、虚拟列表 activedescendant 等），含 zh 页中文 i18n
- **WCAG 2.2 delta 门禁**：目标尺寸全站巡检（187 页穿透 shadow 采样）+ 源码守卫 + 全组件人工审计（详见[无障碍声明](/guide/accessibility-statement)）
- **AX 树快照审计（本地 opt-in）**：`pnpm test:ax` 读浏览器实际吐给辅助技术的 AX 树，约 400 页交互角色可访问名 ratchet + 关键组件角色契约 aria-label 抽验。CI runner 无读屏器，该通道不进 CI。

## 键盘流回归矩阵

| 组件                                          | 键盘行为                           | 角色/ARIA                           |
| --------------------------------------------- | ---------------------------------- | ----------------------------------- |
| Button                                        | Enter/Space 触发                   | `button`                            |
| Input / Textarea                              | 原生输入                           | `textbox` + `label`                 |
| Checkbox / Radio / Switch                     | Space 切换、方向键（Radio）        | `checkbox` / `radio` / `switch`     |
| Slider                                        | 方向键 + Home/End                  | `slider`（`aria-valuenow`）         |
| InputNumber                                   | 方向键增减、Home/End               | `spinbutton`                        |
| Rate                                          | 方向键、Home/End（无 Enter）       | `slider`（`aria-valuenow`）         |
| Select / AutoComplete / Cascader / TreeSelect | 方向键导航、Enter 选择、Esc 关闭   | `combobox` + `listbox`/`tree`       |
| Menu / Dropdown / ContextMenu                 | 方向键、Home/End、Enter            | `menu` + `menuitem`（动作项）/ `menuitemradio`（选项组） |
| Tabs                                          | 方向键循环切换                     | `tablist` + `tab` + `aria-selected` |
| Tree                                          | 方向键 + 左右展开/收起             | `tree` + `treeitem`                 |
| Modal / Drawer / Confirm                      | Tab 焦点困在对话框、Esc 关闭       | `dialog` + `aria-modal`             |
| Tooltip / Popover                             | Esc 关闭                           | `tooltip` / `dialog`                |
| HoverCard                                     | 悬停/焦点移出关闭                  | 无 role（`aria-hidden` 控制显隐）   |
| Pagination                                    | Tab 到页码按钮                     | 语义按钮 + `aria-current`           |
| Carousel                                      | 指示器可 Tab 聚焦                  | `role="tablist"` + `role="tab"`     |
| Collapse                                      | 表头可 Tab 聚焦 + Enter/Space 展开 | 按钮语义                            |
| Splitter                                      | 方向键调整                         | `separator` + `aria-orientation`    |
| Questionnaire                                 | 头部项 Enter/Space 跳步、原生按钮  | `progressbar` + `aria-current="step"` + `aria-live` 播报 |

## 语义原则

- 表单控件均有可访问名称（`aria-label` 或关联 label）
- 弹层类组件提供 `role` + `aria-modal` + Esc 关闭
- 动态区域（loading / 弹窗打开）提供 `aria-live` 或焦点管理
- 颜色原则上仅用语义 token（个别极值/预设除外），确保明暗主题下对比度达标
