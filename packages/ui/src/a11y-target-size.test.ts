/**
 * WCAG 2.2 delta 修复守卫（vitest，源码级断言）。
 *
 * 背景（全组件审计，SC 2.5.8 Target Size Minimum / 2.4.11 Focus Not Obscured）：
 * 4206 站点全量探针（187 组件页，穿透 shadow 量 getBoundingClientRect + 24px 圆间距例外
 * 自动判定）测得一批 <24×24 的交互目标。凡「视觉规格不变即可修」的（透明 ::before 热区
 * 外扩 / 轨道盒加高负 margin 补偿 / 滚动容器 scroll-padding），本轮以纯 CSS/属性级修复；
 * 修复的强制不变式在此锁定：**对应组件样式表必须包含目标热区规则**——规则被误删即红。
 *
 * 浏览器侧真实几何探针（::before 命中盒并集 ≥24）在 packages/ui/qa-regression/wcag22-delta.spec.ts
 * （playwright，e2e 窗口跑）；此处只锁样式规则存在性（happy-dom 无伪元素排版）。
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))

const src = (...p: string[]): string => readFileSync(join(here, ...p), 'utf8')

/** 断言样式文本含「选择器 + 规则体」：规则体内必须含指定声明子串。
 *  选择器在样式表可能出现多次（尺寸档/媒体查询变体），任一出现处的规则体含全部声明即通过 */
function expectRule(css: string, selector: string, decls: string[], label: string): void {
  let from = 0
  for (;;) {
    const idx = css.indexOf(selector, from)
    if (idx < 0) {
      throw new Error(`${label}: 找不到选择器 ${selector}（含声明 ${decls.join(', ')} 的规则）`)
    }
    const body = css.slice(idx, css.indexOf('}', idx) + 1).replace(/\s+/g, ' ')
    if (decls.every((d) => body.includes(d))) return
    from = idx + selector.length
  }
}

describe('WCAG 2.5.8 目标尺寸热区修复（::before 24×24，视觉零变化）', () => {
  it('oas-tag：关闭钮 × 命中区全指针 ≥24（coarse 44 覆盖保留）', () => {
    const css = src('basic/tag/oas-tag.ts')
    expectRule(css, '.tag button {', ['position: relative'], 'tag')
    expectRule(css, '.tag button::before', ['width: 24px', 'height: 24px'], 'tag')
    // coarse 块在基础规则之后（后写覆盖，44px 触控目标仍生效）
    const tagBaseIdx = css.indexOf('.tag button::before')
    expect(tagBaseIdx).toBeGreaterThan(-1)
    expect(css.indexOf('@media (pointer: coarse)')).toBeGreaterThan(tagBaseIdx)
  })

  it('oas-chips-input：chip 删除 × 命中区 ≥24', () => {
    const css = src('form/chips-input/oas-chips-input.ts')
    expectRule(css, '.chip-remove::before', ['width: 24px', 'height: 24px'], 'chips-input')
  })

  it('oas-dynamic-tags：删除/排序/清空钮命中区 ≥24', () => {
    const css = src('form/dynamic-tags/oas-dynamic-tags.ts')
    expectRule(css, '.tag-remove::before', ['width: 24px', 'height: 24px'], 'dynamic-tags')
    expectRule(css, '.tag-sort::before', ['width: 24px', 'height: 24px'], 'dynamic-tags')
    expectRule(css, '.clear::before', ['width: 24px', 'height: 24px'], 'dynamic-tags')
    // .tag-sort 原本无 position，::before 需要定位锚点
    expectRule(css, '.tag-sort {', ['position: relative'], 'dynamic-tags')
  })

  it('oas-input：清除/密码可见钮命中区 ≥24', () => {
    const css = src('form/input/oas-input.ts')
    expectRule(css, '.clear-btn::before', ['width: 24px', 'height: 24px'], 'input')
    expectRule(css, '.eye-btn::before', ['width: 24px', 'height: 24px'], 'input')
  })

  it('oas-input-number：清除钮命中区 ≥24', () => {
    const css = src('form/input-number/oas-input-number.ts')
    expectRule(css, '.clear-btn::before', ['width: 24px', 'height: 24px'], 'input-number')
  })

  it('oas-select：chip 移除钮 + 清除钮命中区 ≥24', () => {
    const css = src('form/select/oas-select.ts')
    expectRule(css, '.chip button {', ['position: relative'], 'select')
    expectRule(css, '.chip button::before', ['width: 24px', 'height: 24px'], 'select')
    expectRule(css, '.clear-btn {', ['position: relative'], 'select')
    expectRule(css, '.clear-btn::before', ['width: 24px', 'height: 24px'], 'select')
  })

  it('oas-cascader：chip 移除 + 清空钮命中区 ≥24', () => {
    const css = src('form/cascader/oas-cascader.ts')
    expectRule(css, '.chip .remove {', ['position: relative'], 'cascader')
    expectRule(css, '.chip .remove::before', ['width: 24px', 'height: 24px'], 'cascader')
    expectRule(css, '.clear-btn {', ['position: relative'], 'cascader')
    expectRule(css, '.clear-btn::before', ['width: 24px', 'height: 24px'], 'cascader')
  })

  for (const [dir, file, label] of [
    ['auto-complete', 'oas-auto-complete.ts', 'auto-complete'],
    ['combobox', 'oas-combobox.ts', 'combobox'],
    ['date-picker', 'oas-date-picker.ts', 'date-picker'],
    ['mentions', 'oas-mentions.ts', 'mentions'],
    ['time-picker', 'oas-time-picker.ts', 'time-picker'],
  ] as const) {
    it(`oas-${label}：清除钮命中区 ≥24`, () => {
      const css = src('form', dir, file)
      // 清除钮为 absolute 定位（自身即 containing block），仅锁 ::before 热区规则
      expectRule(css, '.clear-btn::before', ['width: 24px', 'height: 24px'], label)
    })
  }

  it('oas-tree-select：节点展开钮命中区 ≥24（面板内 toggle）', () => {
    const css = src('form/tree-select/oas-tree-select.ts')
    expectRule(css, '.toggle {', ['position: relative'], 'tree-select-toggle')
    expectRule(css, '.toggle::before', ['width: 24px', 'height: 24px'], 'tree-select-toggle')
  })

  it('oas-rate：星形命中区 ≥24（嵌入 slider 容器目标，严格判定不可依赖间距例外）', () => {
    const css = src('form/rate/oas-rate.ts')
    expectRule(css, '.star::before', ['width: 24px', 'height: 24px'], 'rate')
    expectRule(css, '.star {', ['position: relative'], 'rate')
  })

  it('oas-carousel：指示圆点/线条指示器命中区 ≥24（居中热区覆盖点/横线/竖线三形态）', () => {
    const css = src('data/carousel/oas-carousel.ts')
    expectRule(css, '.dot {', ['position: relative'], 'carousel')
    expectRule(css, '.dot::before', ['width: 24px', 'height: 24px'], 'carousel')
  })

  it('oas-tree：节点展开钮命中区全指针 ≥24（原 coarse-only 抬升保留）', () => {
    const css = src('data/tree/oas-tree.ts')
    const baseIdx = css.indexOf('.toggle::before')
    const coarseIdx = css.indexOf('@media (pointer: coarse)')
    expect(baseIdx, 'tree 基础 ::before 缺失').toBeGreaterThan(-1)
    // 基础规则在 coarse 块之前，coarse 44px 后写覆盖
    expect(coarseIdx).toBeGreaterThan(baseIdx)
    const baseBody = css.slice(baseIdx, css.indexOf('}', baseIdx) + 1).replace(/\s+/g, ' ')
    expect(baseBody).toContain('inset: -2px')
  })

  it('oas-switch：轨道钮命中区 ≥24×24（按尺寸档 calc 差额外扩）', () => {
    const css = src('form/switch/oas-switch.ts')
    expectRule(
      css,
      'button::before',
      ['inset: calc((24px - var(--track-h)) / -2) calc((24px - var(--track-w)) / -2)'],
      'switch',
    )
  })

  it('oas-splitter：分隔条命中宽 ≥24 + 折叠钮命中区 ≥24', () => {
    const css = src('layout/splitter/oas-splitter.ts')
    expectRule(css, '.splitter::before', ['width: 24px'], 'splitter')
    expectRule(css, ':host([vertical]) .splitter::before', ['height: 24px'], 'splitter-vertical')
    expectRule(css, '.collapse-btn::before', ['inset: -3px'], 'splitter-collapse')
  })

  it('oas-diff-viewer：折叠钮命中高 ≥24', () => {
    const css = src('data/diff-viewer/oas-diff-viewer.ts')
    expectRule(css, '.fold-btn {', ['position: relative'], 'diff-viewer')
    expectRule(css, '.fold-btn::before', ['inset: -2px 0'], 'diff-viewer')
  })

  it('oas-traffic-lights：窗口控制圆点命中区 ≥24', () => {
    const css = src('workbench/titlebar/oas-traffic-lights.ts')
    expectRule(css, '.dot::before', ['width: 24px', 'height: 24px'], 'traffic-lights')
    expectRule(css, '.dot {', ['position: relative'], 'traffic-lights')
  })

  it('oas-index-bar：索引字母命中区 ≥24', () => {
    const css = src('navigation/index-bar/oas-index-bar.ts')
    expectRule(css, '.letter::before', ['inset: -2px'], 'index-bar')
    expectRule(css, '.letter {', ['position: relative'], 'index-bar')
  })
})

describe('WCAG 2.5.8 目标尺寸修复（盒模型档，非 ::before）', () => {
  it('oas-slider：原生 range 输入命中盒 ≥24（透明输入加高，负 margin 补偿布局）', () => {
    const css = src('form/slider/oas-slider.ts')
    // 水平单值：20 → 24 高，负 margin 上下各 -2px 补偿；行轴显式归零——UA 对 range 有 margin:2px，
    // 不归零会让输入整体右移 2px，叠层后自定义滑块与原生拇指错位 2px（真浏览器实测回归）
    expectRule(css, 'input[type="range"] {', ['height: 24px', 'margin: -2px 0'], 'slider')
    // 垂直单值：宽 24。vertical-lr 下块轴=物理横向，基础块的 -2px 自动补横向占位差；
    // 不得再加行轴负 margin（inline 轴映射物理纵向，加会纵向双重偏移、命中盒上移 2px）
    expectRule(css, ':host([data-vertical]) input[type="range"] {', ['width: 24px'], 'slider-v')
    {
      const m = css.match(/\[data-vertical\]\) input\[type="range"\]\s*\{([^}]*)\}/)!
      // 半角冒号锚定声明语法（注释内的文字提及不误撞）
      expect(m[1]).not.toMatch(/margin-inline\s*:/)
    }
    // range/multi 叠层输入：inset 拉伸出 2px，共享 24px 命中盒。
    // ⚠️ absolute 叠层态必须显式归零全部 margin（基础规则的负 margin 与 inset 双算 →
    // used top = -4，命中盒整体上移 2px、原生拇指偏离轨道；行轴不归零则 UA margin 让输入右移）
    expect(css).toMatch(/\[data-range\]\) input\[data-role='range-min'\][^}]*inset:\s*-2px 0;?\s*margin:\s*0/)
    expect(css).toMatch(/\[data-multi\]\) input\[type='range'\]\s*\{[^}]*inset:\s*-2px 0;?\s*margin:\s*0/)
    expect(css).toMatch(/\[data-vertical\]\[data-range\]\)[^}]*inset:\s*0 -2px;?\s*margin:\s*0/)
    expect(css).toMatch(/\[data-vertical\]\[data-multi\]\)[^}]*inset:\s*0 -2px;?\s*margin:\s*0/)
  })

  it('oas-table col-move：fine 隐身策略下 disabled 钮同样隐身（特异性覆盖防淡箭头常驻）', () => {
    const features = src('data/table/style/features.ts')
    const fine = features.slice(features.indexOf('@media (pointer: fine)'))
    expect(fine).toMatch(/\.col-move\s*\{[^}]*opacity:\s*0/)
    // disabled 规则 (0,2,0) 高于 .col-move (0,1,0)：fine 块内必须有同特异性显式覆盖
    expect(fine).toMatch(/\.col-move:disabled\s*\{[^}]*opacity:\s*0/)
    // coarse 触控目标：col-move 22×22 → 44（::before 外扩；th 内空间充足真实可达）
    const coarse = features.slice(features.indexOf('@media (pointer: coarse)'))
    expect(coarse).toMatch(/\.col-move::before\s*\{[^}]*inset:\s*-11px/)
    // 强制色下焦点环回退系统色 outline（col-move 是 R7/R9 键盘通道本体）
    expect(features).toMatch(/\.col-move:focus-visible,/)
  })

  it('oas-sidebar：rail 拖拽把手命中宽 ≥24（splitter 同族交互，6px 视觉零变化）', () => {
    const css = src('layout/sidebar/oas-sidebar.ts')
    expectRule(css, "[part='rail']::before", ['inset-inline-start: -21px'], 'sidebar-rail')
  })

  it('oas-pagination：xs 档钮高 24 直接达标（密集组例外已不再需要——R15 闭环）', () => {
    const css = src('navigation/pagination/oas-pagination.ts')
    // xs 档 --oas-pagination-height 覆盖为 24px（原 20px 钮 + 4px gap 紧排属 R15 登记，
    // 已按档内高度提升修掉）；不得再出现 ::before 假热区
    expect(css).toMatch(/data-size='xs'\]\)\s*\{[^}]*--oas-pagination-height:\s*max\(24px/)
    expect(css).not.toMatch(/\.btn::before\s*\{/)
  })

  it('carousel/index-bar：密集组间距例外成立（R11/R13 闭环——中心距 ≥25）', () => {
    const carousel = src('data/carousel/oas-carousel.ts')
    // 点 12px + gap 13 → 中心距 25 > 24 → 相邻 24px 圆不相交 → Spacing 例外成立
    expect(carousel).toMatch(/\.dots\s*\{[^}]*gap:\s*var\(--oas-carousel-dot-gap,\s*13px\)/)
    const indexBar = src('navigation/index-bar/oas-index-bar.ts')
    // 行框 19.2 + 纵向 6px padding = 25.2 → 中心距 ≥25 → 间距例外成立
    expect(indexBar).toMatch(/\.letter\s*\{[^}]*padding:\s*3px/)
  })

  it('table 勾选格整格委托 + tree 勾选框 label 热区（R2 闭环）', () => {
    const base = src('data/table/style/base.ts')
    // 整格委托的可发现性配套：勾选格 pointer 指针提示（限数据行 td——表头/合计行不可点）
    expect(base).toMatch(/td\.check-cell\s*\{[^}]*cursor:\s*pointer/)
    const tree = src('data/tree/oas-tree.ts')
    // 原生 input 不渲染伪元素——热区挂 label 包裹；13px checkbox + 2×6px 外扩 = 25px ≥24
    expectRule(tree, '.check-wrap::before', ['inset: -6px'], 'tree-check-wrap')
  })

  it('oas-input-number：步进钮三形态目标尺寸（right 横排 24 / both 32 / right-stacked 显式非达标兼容）', () => {
    const css = src('form/input-number/oas-input-number.ts')
    // 默认 right：横排 [-][+] 每钮 24×24（覆盖层高 24）
    expect(css).toMatch(/\.controls\s*\{[^}]*flex-direction:\s*row/)
    expect(css).toMatch(/\.controls button\s*\{[^}]*width:\s*24px/)
    // both：32×控件高（既有）
    expect(css).toMatch(/\[controls-position='both'\]\) \.controls button\s*\{[^}]*width:\s*32px/)
    // right-stacked：显式兼容旧视觉（堆叠不达标——文档声明，白名单）
    expect(css).toMatch(/\[controls-position='right-stacked'\]\) \.controls\s*\{[^}]*flex-direction:\s*column-reverse/)
  })

  it('traffic-lights 间距例外成立 + sidebar rail 定向内扩 24（R12/R16 闭环）', () => {
    const tl = src('workbench/titlebar/oas-traffic-lights.ts')
    // 点 12px + gap 13 → 中心距 25 → 相邻 24px 圆不相交 → Spacing 例外成立（同 carousel R11 收法）
    expect(tl).toMatch(/--oas-traffic-lights-gap:\s*13px/)
    const sidebar = src('layout/sidebar/oas-sidebar.ts')
    // rail 6px（右缘 -3px margin 伸出宿主）→ 定向内扩 21px → 宿主内有效命中 24px
    expectRule(sidebar, "[part='rail']::before", ['inset-inline-start: -21px'], 'sidebar-rail')
  })

  it('可视化组件目标尺寸收口（R3/R4/R5）：scheduler 全钮 ≥24 / resource+gantt 条高 token 24 / gantt 命中带 24', () => {
    const sch = src('data/scheduler/oas-scheduler.ts')
    // 日期钮 / 事件芯片 / 更多钮 / 跨日条 / 时间线资源条：全部 ≥24
    expect(sch).toMatch(/\.num\s*\{[^}]*min-height:\s*24px/)
    expect(sch).toMatch(/\.chip\s*\{[^}]*min-height:\s*24px/)
    expect(sch).toMatch(/\.more\s*\{[^}]*min-height:\s*24px/)
    expect(sch).toMatch(/\.band-span\s*\{[^}]*height:\s*24px/)
    expect(sch).toMatch(/\.res-tl-bar\s*\{[^}]*height:\s*24px/)
    const res = src('data/resource/oas-resource.ts')
    // 条高 token 缺省 24（CSS + JS 同源读取）
    expect(res).toMatch(/--oas-resource-bar-height,\s*24px/)
    const g = src('data/gantt/gantt-style.ts')
    expect(g).toMatch(/height:\s*var\(--oas-gantt-bar-height,\s*24px\)/)
    expectRule(g, 'svg.links .link-hit', ['stroke-width: 24'], 'gantt-link-hit')
    expectRule(g, '.bar.milestone::before', ['inset-inline: -4px'], 'gantt-milestone')
  })

  it('table 列重排单指针替代（2.5.7 收口）：fine 下 hover 列头空白/右缘显形重排钮、标签上保持隐身、disabled 保持隐身', () => {
    const features = src('data/table/style/features.ts')
    const fine = features.slice(features.indexOf('@media (pointer: fine)'))
    // hover 列头空白/右缘显形（单指针非拖拽重排入口——鼠标可见可点）
    expect(fine).toMatch(
      /th:has\(\.col-move\):hover:not\(:has\(\.sort-btn:hover\)\) \.col-move\s*\{[^}]*opacity:\s*1[^}]*pointer-events:\s*auto/,
    )
    // 指针在排序钮（标签）上必须保持隐身：窄列下重排钮会盖住标签，若标签 hover 也显形，
    // 点击标签会被钮劫持 → 排序失灵（demo-coverage 通用探针实测回归）
    expect(fine, '标签上 hover 不显形（点击标签照常排序）').toContain(':not(:has(.sort-btn:hover))')
    // hover 显形特异性高于 disabled 隐身：必须显式保持 disabled 不显形
    expect(fine).toMatch(/th:has\(\.col-move\):hover[^{]*\.col-move:disabled\s*\{[^}]*opacity:\s*0/)
  })

  it('column-settings：列头定位全部走 data-key 属性比对（无模板串拼选择器）', () => {
    const c = src('data/table/oas-table-column-settings.ts')
    // th[data-key="${...}"] 模板串在宿主 columns 含 `"`/`\` 时抛 SyntaxError——必须全部为属性比对
    expect(c).not.toMatch(/querySelector<HTMLElement>\(`th\[data-key="\$\{/)
  })

  it('oas-table：排序钮/展开钮/筛选钮/行拖拽手柄命中区 ≥24', () => {
    const base = src('data/table/style/base.ts')
    const features = src('data/table/style/features.ts')
    expectRule(base, '.sort-btn {', ['position: relative'], 'table-sort')
    expectRule(base, '.sort-btn::before', ['inset: -2px 0'], 'table-sort')
    expectRule(base, '.toggle {', ['position: relative'], 'table-toggle')
    // 展开钮热区必须用 inset 负扩（20+2+2=24）：coarse 块单独覆盖 inset 为 -12px（44px 触控），
    // 若 base 用 width/height+translate，coarse 只换 inset 会把热区整体平移出按钮（回归：
    // 44px 触控失效 + 按钮左上方多出 24×24 误触区）——这里同时断言两种形态互斥
    expectRule(base, '.toggle::before', ['inset: -2px'], 'table-toggle')
    {
      const m = base.match(/\.toggle::before\s*\{([^}]*)\}/)!
      expect(m[1]).not.toMatch(/width:\s*24px|height:\s*24px|translate\(-50%/)
    }
    expectRule(features, '.filter-btn {', ['position: relative'], 'table-filter')
    expectRule(features, '.filter-btn::before', ['inset: -3px'], 'table-filter')
    expectRule(features, '.row-drag-handle {', ['position: relative'], 'table-drag')
    expectRule(features, '.row-drag-handle::before', ['inset: -1px'], 'table-drag')
  })

  it('oas-gantt：行首勾选/展开钮/新增行钮命中区 ≥24', () => {
    const css = src('data/gantt/gantt-style.ts')
    expectRule(css, '.gantt-check::before', ['inset: -5px'], 'gantt-check')
    expectRule(css, '.toggle::before', ['inset: -3px'], 'gantt-toggle')
    expect(css).toMatch(/\.toggle\s*\{[^}]*position:\s*relative/)
    expectRule(css, ':host([creatable]) .row-add::before', ['inset: -5px'], 'gantt-row-add')
  })
})

describe('WCAG 2.4.11 焦点不被遮挡（table 吸顶表头）', () => {
  /** 挂一张最小表并把 thead 高度 stub 成 40px（happy-dom 无排版测量），再触发一次重渲染 */
  async function mountWithStubbedHead(): Promise<HTMLElement & { shadowRoot: ShadowRoot }> {
    const { OASTable } = await import('./data/table/index.js')
    const el = document.createElement('oas-table') as unknown as HTMLElement & { shadowRoot: ShadowRoot }
    el.setAttribute(
      'columns',
      JSON.stringify([
        { key: 'name', title: '姓名' },
        { key: 'age', title: '年龄' },
      ]),
    )
    el.setAttribute(
      'data',
      JSON.stringify([
        { name: '张三', age: 30 },
        { name: '李四', age: 25 },
      ]),
    )
    el.setAttribute('row-key', 'name')
    document.body.appendChild(el)
    const thead = el.shadowRoot.querySelector('thead')!
    Object.defineProperty(thead, 'offsetHeight', { configurable: true, value: 40 })
    el.setAttribute(
      'data',
      JSON.stringify([
        { name: '王五', age: 35 },
        { name: '张三', age: 30 },
        { name: '李四', age: 25 },
      ]),
    )
    return el
  }

  it('oas-table：滚动容器按表头实测高度写 --oas-table-sticky-scroll-pad（键盘导航滚入行时预留表头）', async () => {
    const css = src('data/table/oas-table.ts')
    // 机制存在性：吸顶同步函数内写自定义属性（源码级守卫，防误删）
    expect(css).toContain('--oas-table-sticky-scroll-pad')
    // shade CSS 消费变量（缺省 0）——内联 scroll-padding 通道已废弃（内联会盖宿主 ::part 覆盖）
    expectRule(
      src('data/table/style/base.ts'),
      '.table-scroll {',
      ['scroll-padding-block-start: var(--oas-table-sticky-scroll-pad, 0px)'],
      'table-scroll-pad',
    )
    // 行为：stub 表头高度后重渲染，滚动容器应带表头高度的自定义属性
    const el = await mountWithStubbedHead()
    const scroller = el.shadowRoot.querySelector<HTMLElement>('.table-scroll')!
    expect(scroller.style.getPropertyValue('--oas-table-sticky-scroll-pad')).toBe('40px')
    // 内联 scroll-padding 不再写入（宿主 ::part(scroll) 覆盖通道保持可用）
    expect(scroller.style.scrollPaddingBlockStart).toBe('')
  })

  it('show-header 关闭后清除变量（旧表头高度不残留）', async () => {
    const el = await mountWithStubbedHead()
    const scroller = el.shadowRoot.querySelector<HTMLElement>('.table-scroll')!
    expect(scroller.style.getPropertyValue('--oas-table-sticky-scroll-pad')).toBe('40px')
    el.setAttribute('show-header', 'false')
    // thead 空壳仍在但表头行不铺（无 th）→ 变量清除回缺省 0
    expect(el.shadowRoot.querySelector('thead th')).toBeNull()
    expect(scroller.style.getPropertyValue('--oas-table-sticky-scroll-pad')).toBe('')
  })

  it('测量为 0（无排版 / 隐藏容器）不写入 0 值', async () => {
    const { OASTable } = await import('./data/table/index.js')
    const el = document.createElement('oas-table') as unknown as HTMLElement & { shadowRoot: ShadowRoot }
    el.setAttribute(
      'columns',
      JSON.stringify([
        { key: 'name', title: '姓名' },
        { key: 'age', title: '年龄' },
      ]),
    )
    el.setAttribute('data', JSON.stringify([{ name: '张三', age: 30 }]))
    el.setAttribute('row-key', 'name')
    document.body.appendChild(el)
    const scroller = el.shadowRoot.querySelector<HTMLElement>('.table-scroll')!
    // happy-dom offsetHeight 恒 0：不写 0（更不覆盖既有有效值），变量保持缺省
    expect(el.shadowRoot.querySelectorAll('thead th').length).toBeGreaterThan(0)
    expect(scroller.style.getPropertyValue('--oas-table-sticky-scroll-pad')).toBe('')
  })

  it('容器尺寸恢复后经 ResizeObserver 路径（onWrapResize）补写', async () => {
    const el = await mountWithStubbedHead()
    const scroller = el.shadowRoot.querySelector<HTMLElement>('.table-scroll')!
    // 模拟隐藏期间重测：高度回到 0 → 既有值不被动 0 覆盖
    const thead = el.shadowRoot.querySelector('thead')!
    Object.defineProperty(thead, 'offsetHeight', { configurable: true, value: 0 })
    ;(el as unknown as { onWrapResize(): void }).onWrapResize()
    expect(scroller.style.getPropertyValue('--oas-table-sticky-scroll-pad')).toBe('40px')
    // 恢复可见（高度回真实值）→ ResizeObserver 触发的 onWrapResize 补写新测量值
    Object.defineProperty(thead, 'offsetHeight', { configurable: true, value: 56 })
    ;(el as unknown as { onWrapResize(): void }).onWrapResize()
    expect(scroller.style.getPropertyValue('--oas-table-sticky-scroll-pad')).toBe('56px')
  })
})
