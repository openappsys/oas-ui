// @vitest-environment node
/**
 * oas-sidenav 纯渲染内核的 Node 环境断言（无 DOM 依赖证明）。
 *
 * 本文件在 node 环境运行：import render.ts 并执行 renderSidenavHtml /
 * renderSidenavStyleTag / expandedKeysForValue，证明 SSR 构建期（oas-docs 等纯 Node
 * 场景直接 import `@oas-ui/ui/navigation/sidenav/render`）零 DOM 依赖可用。
 */
import { execSync, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { beforeAll, describe, expect, it } from 'vitest'
// 本文件多处断言依赖内置图标名（menu / external-link 等）：渲染内核已改为按需兜底（不再代注册
// 全量图标集），测试按契约「按需使用内置名自行注册一次」显式声明自己的图标依赖
import '@oas-ui/icons/register'
import { lookupIcon, registerIcon } from '@oas-ui/icons/runtime'
import {
  SIDENAV_STYLE,
  collectGroupKeys,
  expandedKeysForValue,
  groupKeyOf,
  normalizeSidenavItems,
  renderSidenavHtml,
  renderSidenavStyleTag,
  sidenavItemsSignature,
  type SidenavItem,
} from './render.js'

const ITEMS: SidenavItem[] = [
  {
    label: '指南',
    icon: 'menu',
    children: [
      { label: '安装', href: '/guide/getting-started' },
      { label: '主题', href: '/guide/tokens', disabled: true },
    ],
  },
  {
    label: '组件',
    value: 'group-components',
    children: [
      {
        label: '数据',
        children: [{ label: '表格', href: '/components/table' }],
      },
      { label: '按钮', href: '/components/button' },
    ],
  },
  {
    label: '外链',
    href: 'https://example.com/docs',
    target: '_blank',
    rel: 'noopener noreferrer',
    icon: 'external-link',
  },
]

describe('renderSidenavHtml（纯 Node，无 DOM）', () => {
  it('node 环境证明：全局无 document/window（防测试环境漂移假绿）', () => {
    expect(typeof document).toBe('undefined')
    expect(typeof window).toBe('undefined')
  })

  it('输出 nav.oas-sidenav-nav > ul.oas-sidenav-list 骨架；默认 aria-label 为内置英文兜底', () => {
    const html = renderSidenavHtml({ items: ITEMS, idPrefix: 'nav1' })
    const sig = sidenavItemsSignature(ITEMS, 'nav1')
    expect(html).toContain(
      `<nav class="oas-sidenav-nav" aria-label="Site navigation" data-id-prefix="nav1" data-items-sig="${sig}">`,
    )
    expect(html).toContain('<ul class="oas-sidenav-list">')
    expect(html.startsWith('<nav class="oas-sidenav-nav"')).toBe(true)
    expect(html.endsWith('</nav>')).toBe(true)
  })

  it('label 选项落到 nav 的 aria-label（宿主可本地化读屏名称）', () => {
    const html = renderSidenavHtml({ items: ITEMS, idPrefix: 'nav1', label: '站点导航' })
    expect(html).toContain('aria-label="站点导航"')
  })

  it('分组结构：按钮与面板相邻兄弟；id 由 idPrefix + 0 起索引路径派生；SSR 不写 inert', () => {
    const html = renderSidenavHtml({ items: ITEMS, idPrefix: 'nav1' })
    // 顶级分组索引路径 0；嵌套分组为 1-0
    expect(html).toContain('<button type="button" class="oas-sidenav-group-btn" id="nav1-btn-0"')
    expect(html).toContain('id="nav1-panel-0"')
    expect(html).toContain('id="nav1-btn-1-0"')
    expect(html).toContain('id="nav1-panel-1-0"')
    // 按钮紧跟面板（相邻兄弟，折叠动画选择器依赖该结构）
    expect(html).toMatch(/<\/button><div class="oas-sidenav-panel"/)
    // SSR 段不写 inert（无 JS 面板可见可点；inert 由升级后增量同步）
    expect(html).not.toContain('inert')
    // M5 无 JS 契约：SSR 串分组按钮统一 aria-expanded="true"（与「全部面板可见」的真实状态一致）；
    // 精确开合值由组件升级后 syncExpanded() 原地改写（oas-sidenav.test.ts 覆盖）
    expect(html).not.toContain('aria-expanded="false"')
    expect((html.match(/aria-expanded="true"/g) ?? []).length).toBe(3)
  })

  it('data-group-key 用 item.value 优先；SSR 串 aria-expanded 恒真、aria-controls 指向自身面板', () => {
    const html = renderSidenavHtml({ items: ITEMS, idPrefix: 'nav1', expanded: ['group-components'] })
    // 顶级分组 0：无 value → key = group-0
    expect(html).toContain('data-group-key="group-0"')
    // 顶级分组 1：item.value 优先 → group-components
    expect(html).toContain('data-group-key="group-components"')
    // SSR 串（无 JS）全部按钮 aria-expanded="true"，与全可见面板一致；精确值升级后同步
    expect(html).not.toContain('aria-expanded="false"')
    expect(html).toMatch(/aria-expanded="true"[^>]*data-group-key="group-components"/)
    expect(html).toMatch(/aria-expanded="true"[^>]*data-group-key="group-0"/)
    expect(html).toContain('aria-controls="nav1-panel-1"')
  })

  it('叶子链接：href/target/rel 转义输出；当前页 aria-current="page" + 内部 data-value 通道', () => {
    const html = renderSidenavHtml({ items: ITEMS, idPrefix: 'nav1', value: '/components/button' })
    expect(html).toContain('<a class="oas-sidenav-link" href="/components/button" aria-current="page"')
    expect(html).toContain('data-value="/components/button"')
    // 至多一个 aria-current
    expect((html.match(/aria-current="page"/g) ?? []).length).toBe(1)
    const ext = renderSidenavHtml({
      items: [{ label: '外链', href: 'https://example.com/a b', target: '_blank', rel: "noopener it's" }],
      idPrefix: 'n',
    })
    expect(ext).toContain('href="https://example.com/a b"')
    expect(ext).toContain('target="_blank"')
    expect(ext).toContain('rel="noopener it&#39;s"')
  })

  it('value 为空串 = 无高亮；不匹配任何叶子 = 无 aria-current', () => {
    const none = renderSidenavHtml({ items: ITEMS, idPrefix: 'n', value: '' })
    expect(none).not.toContain('aria-current')
    const miss = renderSidenavHtml({ items: ITEMS, idPrefix: 'n', value: '/nope' })
    expect(miss).not.toContain('aria-current')
  })

  it('disabled 叶子：aria-disabled="true" + tabindex="-1"；disabled 分组：按钮 disabled', () => {
    const html = renderSidenavHtml({ items: ITEMS, idPrefix: 'n' })
    expect(html).toContain('aria-disabled="true" tabindex="-1"')
    const grouped = renderSidenavHtml({
      items: [{ label: '组', disabled: true, children: [{ label: '页', href: '/a' }] }],
      idPrefix: 'n',
    })
    expect(grouped).toMatch(/class="oas-sidenav-group-btn"[^>]*disabled>/)
  })

  it('safeUrl 拦截：javascript: 等非法协议不输出 href（退化为无 href 锚点）', () => {
    const html = renderSidenavHtml({ items: [{ label: '坏链', href: 'javascript:alert(1)' }], idPrefix: 'n' })
    expect(html).not.toContain('href=')
    expect(html).toContain('<a class="oas-sidenav-link" data-value="javascript:alert(1)">')
    // java\nscript: 协议绕过（控制字符剥离归一）同样拦截
    const sneaky = renderSidenavHtml({ items: [{ label: 'x', href: 'java\nscript:alert(1)' }], idPrefix: 'n' })
    expect(sneaky).not.toContain('href=')
  })

  it('target/rel 仅在字符串提供时输出', () => {
    const withBoth = renderSidenavHtml({
      items: [{ label: 'a', href: '/a', target: '_blank', rel: 'noopener' }],
      idPrefix: 'n',
    })
    expect(withBoth).toContain('target="_blank"')
    expect(withBoth).toContain('rel="noopener"')
    const without = renderSidenavHtml({ items: [{ label: 'b', href: '/b' }], idPrefix: 'n' })
    expect(without).not.toContain('target=')
    expect(without).not.toContain('rel=')
  })

  it('图标按需渲染：分组与叶子都仅有效图标时输出图标槽位；无图标/未知图标不占位', () => {
    const html = renderSidenavHtml({ items: ITEMS, idPrefix: 'n' })
    // 有有效图标：槽位 span + svg
    expect(html).toContain('<span class="oas-sidenav-group-icon" aria-hidden="true"><svg')
    expect(html).toContain('<span class="oas-sidenav-link-icon" aria-hidden="true"><svg')
    // 无图标分组（「组件」组无 icon）：不输出 group-icon 槽位（纯文字组名不占位）
    expect(html).not.toContain('<span class="oas-sidenav-group-icon" aria-hidden="true"></span>')
    const noIcon = renderSidenavHtml({
      items: [{ label: 'g', children: [{ label: 'x', href: '/x' }] }],
      idPrefix: 'n',
    })
    expect(noIcon).not.toContain('oas-sidenav-group-icon')
    // 叶子无图标：不输出叶子图标槽位（避免空槽撑出过深缩进）
    const leafOnly = renderSidenavHtml({ items: [{ label: 'x', href: '/x' }], idPrefix: 'n' })
    expect(leafOnly).not.toContain('oas-sidenav-link-icon')
    // 未知图标名：分组与叶子都不渲染槽位/图形
    const unknown = renderSidenavHtml({
      items: [{ label: 'g', icon: 'no-such-icon', children: [{ label: 'x', icon: 'no-such-icon', href: '/x' }] }],
      idPrefix: 'n',
    })
    expect(unknown).not.toContain('oas-sidenav-group-icon')
    expect(unknown).not.toContain('oas-sidenav-link-icon')
    // iconColor 显式时替换内置 path 的 currentColor
    const colored = renderSidenavHtml({
      items: [{ label: 'x', icon: 'menu', iconColor: 'teal', href: '/x' }],
      idPrefix: 'n',
    })
    expect(colored).toContain('stroke="teal"')
    expect(colored).not.toContain('stroke="currentColor"')
  })

  it('iconColor 含 $& 等替换模式元字符时按字面输出（函数替换，属性值转义后不断裂）', () => {
    const html = renderSidenavHtml({
      items: [{ label: 'x', icon: 'menu', iconColor: 'red$&', href: '/x' }],
      idPrefix: 'n',
    })
    // & 经 escapeAttr 转义为 &amp;；$& 不得被 String.replace 展开为「当前匹配串」
    expect(html).toContain('stroke="red$&amp;"')
    expect(html).not.toContain('stroke="currentColor"')
    // 属性值完整：出现 stroke=" 后直至 " 闭合，无内部断引号
    expect(html).toMatch(/stroke="red\$&amp;"/)
    expect(html).not.toContain('stroke="redstroke')
  })

  it('分组 chevron：内置 chevron-down 路径的 14px svg（收起态 LTR 旋转 -90deg 的 DOM 基础）', () => {
    const html = renderSidenavHtml({ items: ITEMS, idPrefix: 'n' })
    expect(html).toContain('<span class="oas-sidenav-chevron" aria-hidden="true">')
    // 3 个分组（含嵌套「数据」组）各一个 chevron
    expect((html.match(/oas-sidenav-chevron/g) ?? []).length).toBe(3)
    expect(html).toContain('width="14"')
  })

  it('XSS 转义：恶意 label/value 不产生子元素注入', () => {
    const html = renderSidenavHtml({
      items: [{ label: '<img src=x onerror=alert(1)>', href: '/x" onmouseover="alert(1)' }],
      idPrefix: 'n',
    })
    expect(html).not.toContain('<img')
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;')
    expect(html).toContain('href="/x&quot; onmouseover=&quot;alert(1)"')
  })

  it('空 items：输出空列表骨架不抛错', () => {
    const html = renderSidenavHtml({ items: [], idPrefix: 'n' })
    const sig = sidenavItemsSignature([], 'n')
    expect(html).toBe(
      `<nav class="oas-sidenav-nav" aria-label="Site navigation" data-id-prefix="n" data-items-sig="${sig}"><ul class="oas-sidenav-list"></ul></nav>`,
    )
  })

  it('输入容错：items 为 undefined/null/含 null 项时不抛错（归一化后渲染）', () => {
    // undefined（SSR 宿主忘传）→ 空列表骨架
    const undef = renderSidenavHtml({ items: undefined as unknown as SidenavItem[], idPrefix: 'n' })
    expect(undef).toContain('<ul class="oas-sidenav-list"></ul>')
    expect(undef).not.toContain('oas-sidenav-link')
    // null → 空列表骨架
    const nil = renderSidenavHtml({ items: null as unknown as SidenavItem[], idPrefix: 'n' })
    expect(nil).toContain('<ul class="oas-sidenav-list"></ul>')
    // [null, 有效项] → 只渲染有效项，不抛
    const dirty = renderSidenavHtml({
      items: [null, { label: 'ok', href: '/a' }, 'x', 42, [{ label: 'no' }]] as unknown as SidenavItem[],
      idPrefix: 'n',
    })
    expect((dirty.match(/oas-sidenav-link"/g) ?? []).length).toBe(1)
    expect(dirty).toContain('href="/a"')
  })

  it('expanded 省略时默认展开 value 祖先组（与组件 connectedCallback 播种一致）', () => {
    const items: SidenavItem[] = [
      { label: 'A', children: [{ label: 'x', value: 'hit', href: '/x' }] },
      { label: 'B', children: [{ label: 'y', href: '/y' }] },
    ]
    const omitted = renderSidenavHtml({ items, value: 'hit', idPrefix: 'n' })
    const explicit = renderSidenavHtml({
      items,
      value: 'hit',
      expanded: expandedKeysForValue(items, 'hit'),
      idPrefix: 'n',
    })
    // SSR 串的 aria-expanded 恒真（无 JS 契约），expanded 语义由升级后组件同步——
    // 此处锁「省略 === 显式传 expandedKeysForValue(value)」的缺省口径
    expect(omitted).toBe(explicit)
    expect(expandedKeysForValue(items, 'hit')).toEqual(['group-0'])
  })

  it('同名 value 多叶子：aria-current="page" 恰好一个且为文档序首个', () => {
    const items: SidenavItem[] = [
      { label: 'A', children: [{ label: 'x1', value: 'same', href: '/x1' }] },
      { label: 'B', children: [{ label: 'x2', value: 'same', href: '/x2' }] },
    ]
    const html = renderSidenavHtml({ items, value: 'same', idPrefix: 'n' })
    expect((html.match(/aria-current="page"/g) ?? []).length).toBe(1)
    // 文档序首个（/x1）命中，第二个（/x2）不高亮
    expect(html).toContain('<a class="oas-sidenav-link" href="/x1" aria-current="page"')
    expect(html).not.toContain('<a class="oas-sidenav-link" href="/x2" aria-current="page"')
  })
})

describe('groupKeyOf / expandedKeysForValue', () => {
  it('分组 key：item.value 优先，缺省回落 group-<索引路径>', () => {
    expect(groupKeyOf({ label: 'a', value: 'mine' }, '0')).toBe('mine')
    expect(groupKeyOf({ label: 'a' }, '0')).toBe('group-0')
    expect(groupKeyOf({ label: 'a' }, '1-0')).toBe('group-1-0')
  })

  it('命中叶子的全部祖先分组 key（嵌套层级全路径）', () => {
    // 表格（/components/table）路径：group-components(1) → group-1-0(数据) → 叶子
    expect(expandedKeysForValue(ITEMS, '/components/table')).toEqual(['group-components', 'group-1-0'])
    // 顶级叶子（安装）在分组 0 内
    expect(expandedKeysForValue(ITEMS, '/guide/getting-started')).toEqual(['group-0'])
  })

  it('无命中 / 空值返回空数组', () => {
    expect(expandedKeysForValue(ITEMS, '/nope')).toEqual([])
    expect(expandedKeysForValue(ITEMS, '')).toEqual([])
    expect(expandedKeysForValue([], '/x')).toEqual([])
  })

  it('同名 value 多叶子：仅收文档序首个命中叶子的祖先（与 aria-current 首个命中一致）', () => {
    const items: SidenavItem[] = [
      { label: 'A', value: 'g1', children: [{ label: 'x', value: 'same' }] },
      { label: 'B', children: [{ label: 'y', value: 'same' }] },
    ]
    expect(expandedKeysForValue(items, 'same')).toEqual(['g1'])
    // 首个命中的叶子无祖先分组（顶层叶子）时返回空
    const top: SidenavItem[] = [
      { label: 't', value: 'same', href: '/t' },
      { label: 'G', children: [{ label: 'y', value: 'same' }] },
    ]
    expect(expandedKeysForValue(top, 'same')).toEqual([])
  })
})

describe('sidenavItemsSignature / normalizeSidenavItems / collectGroupKeys', () => {
  it('签名：同 idPrefix + 同 items → 同签名；不同 items 或不同前缀 → 不同签名', () => {
    expect(sidenavItemsSignature(ITEMS, 'a')).toBe(sidenavItemsSignature(ITEMS, 'a'))
    expect(sidenavItemsSignature(ITEMS, 'a')).not.toBe(sidenavItemsSignature(ITEMS, 'b'))
    expect(sidenavItemsSignature(ITEMS, 'a')).not.toBe(sidenavItemsSignature([...ITEMS].reverse(), 'a'))
  })

  it('签名：value / expanded / label 不参与（原地增量同步路径不得误触发重建）', () => {
    const base = sidenavItemsSignature(ITEMS, 'a')
    expect(sidenavItemsSignature(ITEMS, 'a')).toBe(base)
    // 归一化等价：脏数据（null 项）过滤后与干净数据同签名
    const dirty = [null, ...ITEMS] as unknown as SidenavItem[]
    expect(sidenavItemsSignature(normalizeSidenavItems(dirty), 'a')).toBe(base)
  })

  it('normalizeSidenavItems：非数组 → []；null/非对象/数组项被过滤', () => {
    expect(normalizeSidenavItems(undefined)).toEqual([])
    expect(normalizeSidenavItems(null)).toEqual([])
    expect(normalizeSidenavItems('x')).toEqual([])
    expect(normalizeSidenavItems({})).toEqual([])
    expect(normalizeSidenavItems([null, { label: 'a' }, 's', 1, [2]])).toEqual([{ label: 'a' }])
  })

  it('collectGroupKeys：收集全部合法分组 key（与 groupKeyOf 公式一致，含嵌套）', () => {
    expect(collectGroupKeys(ITEMS)).toEqual(['group-0', 'group-components', 'group-1-0'])
    expect(collectGroupKeys([{ label: 'x', href: '/x' }])).toEqual([])
    expect(collectGroupKeys([{ label: 'g', value: 'mine', children: [{ label: 'x' }] }])).toEqual(['mine'])
  })
})

describe('样式常量与注入', () => {
  it('renderSidenavStyleTag 输出带 data-oas-sidenav-style 标记的 style 标签', () => {
    const tag = renderSidenavStyleTag()
    expect(tag).toBe(`<style data-oas-sidenav-style>${SIDENAV_STYLE}</style>`)
  })

  it('Light DOM 样式契约：不用 :host / ::part；全部规则以 oas-sidenav 标签限定作用域', () => {
    expect(SIDENAV_STYLE).not.toContain(':host')
    expect(SIDENAV_STYLE).not.toContain('::part')
    // 每个 selector 行都以 oas-sidenav 开头（@media/@keyframes 块内的行除外）
    for (const line of SIDENAV_STYLE.split('\n')) {
      const s = line.trim()
      if (!s || s.startsWith('@media') || s.startsWith('}') || s.startsWith('/*')) continue
      if (/[{,]$/.test(s)) expect(s.startsWith('oas-sidenav')).toBe(true)
    }
  })

  it('分组按钮 hover 反馈：:hover 背景走 --oas-sidenav-group-hover-bg（兜底 --oas-color-bg-hover），禁用态悬停不变', () => {
    expect(SIDENAV_STYLE).toMatch(
      /oas-sidenav \.oas-sidenav-group-btn:hover\s*\{[^}]*background:\s*var\(--oas-sidenav-group-hover-bg,\s*var\(--oas-color-bg-hover\)\)/,
    )
    expect(SIDENAV_STYLE).toMatch(/oas-sidenav \.oas-sidenav-group-btn:disabled:hover\s*\{[^}]*background:\s*none/)
  })

  /** 按「选择器集合完全一致」取规则体（剥离注释；@media 等嵌套块不参与匹配） */
  function ruleBodyOf(selector: string): string | undefined {
    for (const m of SIDENAV_STYLE.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
      const selectors = m[1]!
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .split(',')
        .map((s) => s.trim().replace(/\s+/g, ' '))
        .filter(Boolean)
      if (selectors.length === 1 && selectors[0] === selector) return m[2]!
    }
    return undefined
  }

  it('子列表无竖向导轨线：.oas-sidenav-sublist 只做逻辑起点缩进（margin-block 为 0），无 border/padding-inline-start', () => {
    const body = ruleBodyOf('oas-sidenav .oas-sidenav-sublist')
    expect(typeof body, 'sublist 独立规则块存在').toBe('string')
    expect(body).not.toContain('border-inline-start')
    expect(body).not.toContain('padding-inline-start')
    expect(body).not.toContain('border-left')
    expect(body).toContain('margin-inline-start: var(--oas-sidenav-indent, 16px)')
    // 不设 margin-block / margin-inline-end（共享规则 margin: 0 保证 margin-block 为 0）
    expect(body).not.toMatch(/\bmargin-(block|top|bottom|inline-end)\b/)
    expect(body).not.toContain('padding:')
    expect(body).toContain('min-height: 0')
    expect(body).toContain('overflow: hidden')
    expect(body).toContain('gap: var(--oas-sidenav-item-gap, 2px)')
    // 共享规则同时覆盖 list 与 sublist，margin: 0 / padding: 0 / list-style / flex 列布局仍在
    expect(SIDENAV_STYLE).toMatch(
      /oas-sidenav \.oas-sidenav-list,\noas-sidenav \.oas-sidenav-sublist \{\n\s*list-style: none;[\s\S]*?margin: 0;[\s\S]*?padding: 0;\n\}/,
    )
  })

  it('分组呼吸间距：顶层 .oas-sidenav-list 用 section-gap（10px），子列表兄弟项仍用 item-gap（2px）', () => {
    const listBody = ruleBodyOf('oas-sidenav .oas-sidenav-list')
    expect(typeof listBody).toBe('string')
    expect(listBody).toContain('gap: var(--oas-sidenav-section-gap, 10px)')
    expect(listBody).not.toContain('item-gap')
  })

  it('链接行盒模型：border-box + pad-inline 默认 10px + min-height 默认 32px；组按钮同样 border-box', () => {
    const linkBody = ruleBodyOf('oas-sidenav .oas-sidenav-link')
    expect(typeof linkBody).toBe('string')
    expect(linkBody).toContain('box-sizing: border-box')
    expect(linkBody).toContain('min-height: var(--oas-sidenav-link-min-height, 32px)')
    expect(linkBody).toContain(
      'padding: var(--oas-sidenav-link-pad-block, 5px) var(--oas-sidenav-link-pad-inline, 10px)',
    )
    const btnBody = ruleBodyOf('oas-sidenav .oas-sidenav-group-btn')
    expect(typeof btnBody).toBe('string')
    expect(btnBody).toContain('box-sizing: border-box')
  })

  it('当前页指示条在胶囊内左侧：所有层级链接通用 ::before，3×14px、inset-inline-start 3px', () => {
    const body = ruleBodyOf("oas-sidenav a.oas-sidenav-link[aria-current='page']::before")
    expect(typeof body, '指示条 ::before 规则块存在（不限定 sublist 层级）').toBe('string')
    expect(body).toContain("content: ''")
    expect(body).toContain('position: absolute')
    expect(body).toContain('inset-inline-start: var(--oas-sidenav-indicator-inset, 3px)')
    expect(body).toContain('top: 50%')
    expect(body).toContain('transform: translateY(-50%)')
    expect(body).toContain('width: 3px')
    expect(body).toContain('height: 14px')
    expect(body).toContain('border-radius: 2px')
    expect(body).toContain('background: var(--oas-sidenav-indicator-color, var(--oas-color-primary))')
    // 旧选择器（仅 sublist 内链接 + 压在导轨线上）不再存在
    expect(SIDENAV_STYLE).not.toContain('.oas-sidenav-sublist a.oas-sidenav-link')
    // 连接线只出现在 tree-lines 属性规则里，默认（无属性）子列表无 border-inline-start
    expect(ruleBodyOf('oas-sidenav .oas-sidenav-sublist')).not.toContain('border-inline-start')
  })

  it('tree-lines 属性规则：属性选择器驱动的分组竖向连接线（颜色/padding 走公开变量）', () => {
    const body = ruleBodyOf('oas-sidenav[tree-lines] .oas-sidenav-sublist')
    expect(typeof body, 'tree-lines 子列表规则块存在').toBe('string')
    expect(body).toContain('border-inline-start: 1px solid var(--oas-sidenav-guide-color, var(--oas-color-border))')
    expect(body).toContain('padding-inline-start: var(--oas-sidenav-guide-pad, 8px)')
    // 默认（无 tree-lines）规则不带连接线
    expect(ruleBodyOf('oas-sidenav .oas-sidenav-sublist')).not.toContain('border-inline-start')
    // 连接线不限定层级/不压在选中指示条上：无 sublist 后代的 ::before 覆盖规则
    expect(SIDENAV_STYLE).not.toContain('.oas-sidenav-sublist a.oas-sidenav-link')
  })

  it('导轨线变量只在 tree-lines 规则内消费；已删除的旧变量不回潮', () => {
    expect(SIDENAV_STYLE).toContain('var(--oas-sidenav-guide-color, var(--oas-color-border))')
    expect(SIDENAV_STYLE).toContain('var(--oas-sidenav-guide-pad, 8px)')
    expect(SIDENAV_STYLE).not.toContain('--oas-sidenav-indicator-offset')
  })

  it('死变量自检：样式表中出现的每个 --oas-sidenav-* 变量名都至少有一处被 var() 消费', () => {
    const names = [...new Set([...SIDENAV_STYLE.matchAll(/--oas-sidenav-[a-z0-9-]+/g)].map((m) => m[0]))]
    // 精确锁定，新增 token 须同步本数
    expect(names.length).toBe(29)
    for (const name of names) {
      const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const consumed = new RegExp(`var\\(\\s*${escaped}\\s*[,)]`).test(SIDENAV_STYLE)
      expect(consumed, `变量 ${name} 在样式表出现但无 var() 消费`).toBe(true)
    }
    // 新增的公开变量都在表内
    expect(names).toContain('--oas-sidenav-section-gap')
    expect(names).toContain('--oas-sidenav-indicator-inset')
    expect(names).toContain('--oas-sidenav-guide-color')
    expect(names).toContain('--oas-sidenav-guide-pad')
  })

  it('无 JS 缺省展开：折叠/chevron 旋转只在 .is-enhanced 作用域内定义', () => {
    // 按「选择器块」切分：每个含 rotate( / grid-template-rows 的规则块，选择器必须带 is-enhanced
    const blocks = [...SIDENAV_STYLE.matchAll(/(^oas-sidenav[^{}]*\{[^}]*\})/gm)].map((m) => m[1]!)
    // 精确锁定，新增规则块须同步本数
    expect(blocks.length).toBe(29)
    for (const block of blocks) {
      if (
        block.includes('grid-template-rows') ||
        block.includes('rotate(') ||
        block.includes('transition: transform')
      ) {
        expect(block.split('{')[0], `规则须限升级态：${block.split('{')[0]}`).toContain('is-enhanced')
      }
    }
    // 基础面板样式不得默认收拢（无 JS 时面板可见）
    expect(SIDENAV_STYLE).not.toMatch(/^oas-sidenav \.oas-sidenav-panel \{\s*display: none/m)
  })
})

/** sidenav 渲染内核编译产物与 icons 运行时产物路径（子进程直接 import 真实 dist，不走 vitest alias） */
const RENDER_DIST = resolve(import.meta.dirname, '../../../dist/navigation/sidenav/render.js')
const ICONS_DIST = resolve(import.meta.dirname, '../../../../icons/dist')
const RUNTIME_JS = resolve(ICONS_DIST, 'runtime.js')
const REGISTRY_JS = resolve(ICONS_DIST, 'registry.js')
const CHEVRON_ICON_DIST = resolve(ICONS_DIST, 'icons/chevron-down.js')
const CORE_ESCAPE_DIST = resolve(import.meta.dirname, '../../../../core/dist/escape.js')
const REPO_ROOT = resolve(import.meta.dirname, '../../../../..')

const ICONS_REQUIRED_DIST = [RUNTIME_JS, REGISTRY_JS, CHEVRON_ICON_DIST]
// RENDER_DIST 顶层还经包导出 import '@oas-ui/core/escape'，core dist 也必须在子进程启动前就位
const UI_REQUIRED_DIST = [CORE_ESCAPE_DIST, RENDER_DIST]
const ALL_REQUIRED_DIST = [...ICONS_REQUIRED_DIST, ...UI_REQUIRED_DIST]

const ICONS_BUILD_COMMAND = 'pnpm --filter @oas-ui/icons build'
// ui 声明构建读取 core/i18n 的 dist d.ts，子进程运行时又加载 core dist，单跑 @oas-ui/ui build 在全新 checkout 无法闭环；
// 用根 predev 的拓扑过滤器一次构建 ui 及其全部 workspace 依赖（含 core/i18n/icons），构建后统一复检 fail loud
const UI_BUILD_COMMAND = 'pnpm -r --filter @oas-ui/ui... build'
const ICONS_BUILD_TIMEOUT_MS = 180_000
const UI_BUILD_TIMEOUT_MS = 300_000
const SELF_BUILD_HOOK_TIMEOUT_MS = 360_000

function tailText(value: unknown, maxLength = 2000): string {
  const text = typeof value === 'string' ? value : value == null ? '' : String(value)
  return text.length > maxLength ? text.slice(-maxLength) : text
}

/** 静默执行固定构建命令字符串（无外部输入拼接）；失败仅保留 stderr/stdout 尾部摘要，防日志洪水 */
function runBuildCommand(command: string, timeoutMs: number, extraEnv?: Record<string, string>): void {
  try {
    execSync(command, {
      cwd: REPO_ROOT,
      timeout: timeoutMs,
      stdio: ['ignore', 'pipe', 'pipe'],
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024,
      env: extraEnv ? { ...process.env, ...extraEnv } : process.env,
    })
  } catch (error) {
    const failure = error as {
      code?: string | number
      status?: number | null
      signal?: string | null
      stderr?: unknown
      stdout?: unknown
      message?: string
    }
    const detail =
      [tailText(failure.stderr), tailText(failure.stdout)].filter(Boolean).join('\n') || tailText(failure.message)
    const code = failure.status ?? failure.code ?? 'unknown'
    throw new Error(
      `自动构建命令失败（${command}，退出码=${String(code)}，signal=${String(failure.signal ?? 'none')}）：\n${detail}`,
    )
  }
}

interface EnsureDistOptions {
  exists?: (file: string) => boolean
  execBuild?: (command: string, timeoutMs: number) => void
  log?: (message: string) => void
}

/**
 * 测试前置补齐 dist（CI test 先于 build 执行）：任一必需产物缺失或 OAS_SIDENAV_TEST_FORCE_BUILD=1 时才构建；
 * 产物已齐时只做几次 existsSync，零构建开销。同文件 beforeAll 串行执行一次，且本文件只在 node project 运行，
 * 无跨文件并发触发源，不引入易残留死锁的临时锁文件。
 */
function ensureSidenavDist(options: EnsureDistOptions = {}): void {
  const exists = options.exists ?? existsSync
  const execBuild = options.execBuild ?? runBuildCommand
  const log = options.log ?? ((message: string) => console.info(message))
  const forceBuild = process.env.OAS_SIDENAV_TEST_FORCE_BUILD === '1'

  if (forceBuild || UI_REQUIRED_DIST.some((file) => !exists(file))) {
    log(`[sidenav 自构建] 执行 ${UI_BUILD_COMMAND}`)
    execBuild(UI_BUILD_COMMAND, UI_BUILD_TIMEOUT_MS)
  } else if (ICONS_REQUIRED_DIST.some((file) => !exists(file))) {
    log(`[sidenav 自构建] 执行 ${ICONS_BUILD_COMMAND}`)
    execBuild(ICONS_BUILD_COMMAND, ICONS_BUILD_TIMEOUT_MS)
  }

  for (const file of ALL_REQUIRED_DIST) {
    if (!exists(file)) {
      throw new Error(`缺少构建产物 ${file}（先 build @oas-ui/icons 与 @oas-ui/ui）`)
    }
  }
}

describe('按需图标兜底（渲染内核不再代注册全量图标集）', () => {
  beforeAll(() => {
    ensureSidenavDist()
  }, SELF_BUILD_HOOK_TIMEOUT_MS)

  /** 独立 Node 子进程：globalThis 与 vitest 进程完全隔离，同进程其它测试 import 过全量 register 也不影响结果 */
  function runIsolated(script: string): ReturnType<typeof spawnSync> {
    return spawnSync(process.execPath, ['--input-type=module', '-e', script], {
      encoding: 'utf8',
      timeout: 30000,
      env: {
        ...process.env,
        OAS_ICONS_RUNTIME: pathToFileURL(RUNTIME_JS).href,
        OAS_ICONS_REGISTRY: pathToFileURL(REGISTRY_JS).href,
        OAS_UI_RENDER: pathToFileURL(RENDER_DIST).href,
      },
    })
  }

  it('源码守卫：渲染内核不再 import icons/register 全量注册，改为单图标按需兜底', () => {
    const src = readFileSync(new URL('./render.ts', import.meta.url), 'utf8')
    expect(src).not.toContain('@oas-ui/icons/register')
    expect(src).toContain("from '@oas-ui/icons/icons/chevron-down'")
    expect(src).toContain("registerIcon('chevron-down', chevronDownPath)")
  })

  it('分组 chevron 内部含 svg 与 path（展开箭头必须始终存在）', () => {
    const html = renderSidenavHtml({
      items: [{ label: 'G', children: [{ label: 'x', href: '/x' }] }],
      idPrefix: 'n',
    })
    const m = html.match(/<span class="oas-sidenav-chevron" aria-hidden="true">([\s\S]*?)<\/span>/)
    expect(m?.[1] ?? '').toContain('<svg viewBox="0 0 16 16" width="14"')
    expect(m![1]).toContain('<path')
  })

  it(
    '独立 Node 子进程（隔离 globalThis）：import 渲染产物后 chevron 兜底生效，' +
      '且全量图标集未被灌入（仅存在于 registry 的键查表仍为 undefined）',
    () => {
      // dist 缺失时 fail loud（防假绿）：先构建 icons 与 ui
      for (const f of [RUNTIME_JS, REGISTRY_JS, RENDER_DIST]) {
        expect(existsSync(f), `缺少构建产物 ${f}（先 build @oas-ui/icons 与 @oas-ui/ui）`).toBe(true)
      }
      const r = runIsolated(`
const { lookupIcon } = await import(process.env.OAS_ICONS_RUNTIME)
if (lookupIcon('chevron-down') !== undefined) throw new Error('初始态：chevron-down 不应已注册')
const { iconRegistry } = await import(process.env.OAS_ICONS_REGISTRY)
const probe = Object.keys(iconRegistry).find((k) => k !== 'chevron-down')
if (!probe) throw new Error('iconRegistry 为空')
if (lookupIcon(probe) !== undefined) throw new Error('初始态：全量键 ' + probe + ' 不应已注册')
const { renderSidenavHtml } = await import(process.env.OAS_UI_RENDER)
const html = renderSidenavHtml({ items: [{ label: 'G', children: [{ label: 'x', href: '/x' }] }], idPrefix: 'probe' })
if (!html.includes('oas-sidenav-chevron')) throw new Error('chevron 槽位缺失')
if (!html.includes('<svg') || !html.includes('<path')) throw new Error('chevron svg/path 缺失')
if (lookupIcon('chevron-down') === undefined) throw new Error('兜底注册未生效')
if (lookupIcon(probe) !== undefined) throw new Error('全量图标集被灌入：' + probe)
console.log('OAS_ICON_PROBE_OK probe=' + probe)
`)
      expect(r.status, `子进程失败：${r.stderr}`).toBe(0)
      expect(r.stdout).toContain('OAS_ICON_PROBE_OK')
    },
  )

  it('独立 Node 子进程：宿主先注册自定义 chevron-down 时兜底不覆盖（渲染宿主自定义路径）', () => {
    for (const f of [RUNTIME_JS, RENDER_DIST]) {
      expect(existsSync(f), `缺少构建产物 ${f}（先 build @oas-ui/icons 与 @oas-ui/ui）`).toBe(true)
    }
    const r = runIsolated(`
const { registerIcon } = await import(process.env.OAS_ICONS_RUNTIME)
registerIcon('chevron-down', '<path d="M0 0 HOST_CUSTOM"/>')
const { renderSidenavHtml } = await import(process.env.OAS_UI_RENDER)
const html = renderSidenavHtml({ items: [{ label: 'G', children: [{ label: 'x', href: '/x' }] }], idPrefix: 'probe' })
if (!html.includes('<path d="M0 0 HOST_CUSTOM"/>')) throw new Error('宿主自定义 chevron 被兜底覆盖')
if (html.includes('stroke-width="1.5"')) throw new Error('不应出现内置箭头路径特征（宿主自定义被覆盖）')
console.log('OAS_ICON_PROBE_CUSTOM_OK')
`)
    expect(r.status, `子进程失败：${r.stderr}`).toBe(0)
    expect(r.stdout).toContain('OAS_ICON_PROBE_CUSTOM_OK')
  })

  it('registerIcon 自定义图标后传 item.icon 正常渲染对应 path（单一注册点契约）', () => {
    registerIcon('custom-sidenav-test-icon', '<path d="M1 1 L5 5"/>')
    const html = renderSidenavHtml({
      items: [{ label: 'x', icon: 'custom-sidenav-test-icon', href: '/x' }],
      idPrefix: 'n',
    })
    expect(html).toContain('<span class="oas-sidenav-link-icon" aria-hidden="true">')
    expect(html).toContain('<path d="M1 1 L5 5"/>')
    expect(lookupIcon('custom-sidenav-test-icon')).toBe('<path d="M1 1 L5 5"/>')
  })

  it('未注册图标名：不渲染槽位且不报错（item.icon 按运行时查表，查无即不占位）', () => {
    const html = renderSidenavHtml({
      items: [{ label: 'x', icon: 'definitely-unregistered-icon-xyz', href: '/x' }],
      idPrefix: 'n',
    })
    expect(html).not.toContain('oas-sidenav-link-icon')
    expect(html).toContain('<a class="oas-sidenav-link" href="/x"')
  })
})

describe('sidenav 自构建分支（缺则构建，已有零开销）', () => {
  function withForceBuildEnv<T>(value: string | undefined, run: () => T): T {
    const previous = process.env.OAS_SIDENAV_TEST_FORCE_BUILD
    if (value === undefined) delete process.env.OAS_SIDENAV_TEST_FORCE_BUILD
    else process.env.OAS_SIDENAV_TEST_FORCE_BUILD = value
    try {
      return run()
    } finally {
      if (previous === undefined) delete process.env.OAS_SIDENAV_TEST_FORCE_BUILD
      else process.env.OAS_SIDENAV_TEST_FORCE_BUILD = previous
    }
  }

  it('构建 cwd 锚定仓库根目录', () => {
    expect(existsSync(resolve(REPO_ROOT, 'pnpm-workspace.yaml'))).toBe(true)
    expect(existsSync(resolve(REPO_ROOT, 'package.json'))).toBe(true)
  })

  it('产物齐全且未开启强制开关：不执行任何构建命令（零构建开销）', () => {
    withForceBuildEnv(undefined, () => {
      const calls: string[] = []
      ensureSidenavDist({
        exists: () => true,
        execBuild: (command) => {
          calls.push(command)
        },
      })
      expect(calls).toEqual([])
    })
  })

  it('fresh 缺产物：执行一次含拓扑依赖的 ui 构建命令补齐全部产物（不重复单跑 icons）', () => {
    withForceBuildEnv(undefined, () => {
      const present = new Set<string>()
      const calls: Array<{ command: string; timeoutMs: number }> = []
      ensureSidenavDist({
        exists: (file) => present.has(file),
        execBuild: (command, timeoutMs) => {
          calls.push({ command, timeoutMs })
          for (const file of ALL_REQUIRED_DIST) present.add(file)
        },
        log: () => {},
      })
      expect(calls).toEqual([{ command: UI_BUILD_COMMAND, timeoutMs: UI_BUILD_TIMEOUT_MS }])
      expect(UI_BUILD_COMMAND).toContain('--filter @oas-ui/ui...')
    })
  })

  it('仅 icons 产物缺失而 ui/core 产物已在：只跑 icons 构建命令（180s 超时）', () => {
    withForceBuildEnv(undefined, () => {
      const present = new Set<string>(UI_REQUIRED_DIST)
      const calls: Array<{ command: string; timeoutMs: number }> = []
      ensureSidenavDist({
        exists: (file) => present.has(file),
        execBuild: (command, timeoutMs) => {
          calls.push({ command, timeoutMs })
          for (const file of ICONS_REQUIRED_DIST) present.add(file)
        },
        log: () => {},
      })
      expect(calls).toEqual([{ command: ICONS_BUILD_COMMAND, timeoutMs: ICONS_BUILD_TIMEOUT_MS }])
    })
  })

  it('OAS_SIDENAV_TEST_FORCE_BUILD=1 门控：产物已存在也进入自构建分支；非 1 不强制', () => {
    const forcedCalls: string[] = []
    withForceBuildEnv('1', () => {
      ensureSidenavDist({
        exists: () => true,
        execBuild: (command) => {
          forcedCalls.push(command)
        },
        log: () => {},
      })
    })
    expect(forcedCalls).toEqual([UI_BUILD_COMMAND])

    const nonForcedCalls: string[] = []
    withForceBuildEnv('0', () => {
      ensureSidenavDist({
        exists: () => true,
        execBuild: (command) => {
          nonForcedCalls.push(command)
        },
        log: () => {},
      })
    })
    expect(nonForcedCalls).toEqual([])
  })

  it('FORCE_BUILD 门控 + 真实 execSync 执行链路：子进程真实写出临时产物后复检通过（不触碰仓库 dist）', () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'oas-sidenav-selfbuild-'))
    const markerFile = join(tempDir, 'built.marker')
    const receivedCommands: string[] = []
    try {
      withForceBuildEnv('1', () => {
        ensureSidenavDist({
          exists: () => existsSync(markerFile),
          execBuild: (command, timeoutMs) => {
            receivedCommands.push(command)
            const nodeBin = `"${process.execPath.replaceAll('"', '')}"`
            runBuildCommand(
              `${nodeBin} -e "require('node:fs').writeFileSync(process.env.OAS_TEST_MARKER, 'ok')"`,
              timeoutMs,
              { OAS_TEST_MARKER: markerFile },
            )
          },
          log: () => {},
        })
      })
      expect(receivedCommands).toEqual([UI_BUILD_COMMAND])
      expect(readFileSync(markerFile, 'utf8')).toBe('ok')
    } finally {
      rmSync(tempDir, { recursive: true, force: true })
    }
  })

  it('runBuildCommand 静默执行成功命令，并在非零退出时摘要截断 stderr（保留退出码与尾部）', () => {
    const nodeBin = `"${process.execPath.replaceAll('"', '')}"`
    expect(() => runBuildCommand(`${nodeBin} -e "process.stdout.write('ok')"`, 30_000)).not.toThrow()

    let caught: unknown
    try {
      runBuildCommand(
        `${nodeBin} -e "process.stderr.write('x'.repeat(8000) + 'TAIL_SENTINEL'); process.exit(7)"`,
        30_000,
      )
    } catch (error) {
      caught = error
    }
    expect(caught).toBeInstanceOf(Error)
    const message = (caught as Error).message
    expect(message).toContain('自动构建命令失败')
    expect(message).toContain('退出码=7')
    expect(message).toContain('TAIL_SENTINEL')
    expect(message.length).toBeLessThan(2500)
  })

  it('构建执行后仍缺产物：fail loud 抛出原缺产物报错语义', () => {
    withForceBuildEnv(undefined, () => {
      const calls: string[] = []
      expect(() =>
        ensureSidenavDist({
          exists: (file) => file !== RUNTIME_JS,
          execBuild: (command) => {
            calls.push(command)
          },
          log: () => {},
        }),
      ).toThrowError(`缺少构建产物 ${RUNTIME_JS}（先 build @oas-ui/icons 与 @oas-ui/ui）`)
      expect(calls).toEqual([ICONS_BUILD_COMMAND])
    })
  })

  it('构建命令本身失败：错误原样向外抛出，不吞错也不继续复检假绿', () => {
    withForceBuildEnv(undefined, () => {
      expect(() =>
        ensureSidenavDist({
          exists: () => false,
          execBuild: () => {
            throw new Error('模拟构建非零退出')
          },
          log: () => {},
        }),
      ).toThrowError('模拟构建非零退出')
    })
  })
})
