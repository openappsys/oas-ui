---
description: OAS-UI 的动效语言：4 个过渡与缓动 token 的语义与用法、减弱动效（prefers-reduced-motion）适配约定，以及宿主自定义动画如何与组件同节奏。
---

# 动效（Motion）

动效统一由 CSS 过渡承载——库内没有动效框架或时间线 API。页面与自定义元素想和组件「同节奏」，复用同一组 token 即可，不需要引入任何运行时。

> 本页是**专题指南**（学语义与用法）；全量 token 的**索引与取值**见[设计 Token](/guide/tokens)。

## 设计原则

- **常量即语言**：时长只有两档（120 / 180ms）、缓动只有两条曲线（出场 / 过渡）——组件之间的节奏差异来自语义，而不是随手取值。
- **过渡只做状态切换**：hover / focus-visible / 展开收起 / 选中 / 加载态走 `transition`；不做装饰性编排（错峰、级联、循环呼吸），界面在无人操作时保持静止。
- **可中断**：一律用 CSS 过渡（天然可中断、跟随交互状态），不排队播放。
- **位移与透明度优先**：动 `transform` / `opacity` / 颜色，不动 `width` / `height` / `top` 等触发布局的属性。
- **尊重系统偏好**：`prefers-reduced-motion: reduce` 下时长收敛（见下节）。

## 四个 token

| token / 值                                   | 语义与典型用法                            |
| -------------------------------------------- | ----------------------------------------- |
| `--oas-transition-fast`<br>`120ms`           | 指针反馈：hover 变色、按下、图标微移      |
| `--oas-transition-base`<br>`180ms`           | 状态切换：展开/收起、面板滑入、主题色切换 |
| `--oas-ease-out`<br>`cubic-bezier(.2,0,.2,1)` | 出场：元素出现（先快后缓，收尾柔和）    |
| `--oas-ease-in-out`<br>`cubic-bezier(.4,0,.2,1)` | 过渡：两个稳定态之间往返（开合、位移） |

使用约定：

- 时长与缓动配对使用：`transition: background-color var(--oas-transition-fast) var(--oas-ease-out)`。
- **不要给 `all` 加过渡**——逐属性声明（`color` / `background-color` / `border-color` / `box-shadow` / `transform` / `opacity`），避免布局属性被意外动画化。
- 库内组件的持续动画只出现在语义本身就是持续过程的组件（`oas-spin`、`oas-skeleton`、`oas-loading-bar`、`oas-marquee`、`oas-barrage`、`oas-number-animation` 等），且全部受减弱动效约束。

## 减弱动效

库内置 `prefers-reduced-motion: reduce` 支持：主题层对文档内容统一把过渡/动画时长压到 `0.01ms`（**状态切换瞬时到位，而不是取消状态反馈**），组件内部各自声明减弱动效分支——位移/滑动类改为瞬时落定，持续动画类静态降级（如跑马灯静止、弹幕停驻）。

宿主自定义动画时遵循同一约定：

```css
@media (prefers-reduced-motion: reduce) {
  .my-panel {
    transition-duration: 0.01ms;
    transform: none;
  }
}
```

约定要点：

- **缩短而不是移除**：选中态、开合结果仍然立刻可见，只是不再有时长与位移。
- **不要用动画承载唯一信息**：加载 / 成功 / 失败必须有非动画的可见表达（文字、图标、颜色），减弱动效下才不丢语义。

## 宿主复用示例

```css
.my-panel {
  opacity: 0;
  transform: translateY(4px);
  transition:
    opacity var(--oas-transition-base) var(--oas-ease-in-out),
    transform var(--oas-transition-base) var(--oas-ease-in-out);
}

.my-panel[data-open] {
  opacity: 1;
  transform: none;
}

/* 与 oas-drawer / oas-popover 同节奏：180ms + ease-in-out，宿主面板与组件浮层同时落定 */
@media (prefers-reduced-motion: reduce) {
  .my-panel {
    transition-duration: 0.01ms;
    transform: none;
  }
}
```

同节奏的价值在组合场景里最明显：宿主自绘的抽屉与 `oas-drawer` 并排打开时，不会出现「组件先到、页面后到」的错位。

> 规范依据：`docs/ui-spec.md §1.6` 动效 token。
