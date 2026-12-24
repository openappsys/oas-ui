// @vitest-environment node
/**
 * 文档 demo 内联 HTML 与渲染内核的防漂移锁（M6）。
 *
 * sidenav.md（zh/en）第一个 demo 的内联 `<nav>` 子树是 `renderSidenavHtml` 的真实产物；
 * 本测试读取两份 md 的第一个 `<oas-sidenav ...>...</oas-sidenav>` 块，解析其
 * items/value/expanded/id 属性并用同一渲染函数重算，两侧做「去掉标签间空白后的逐字节
 * 相等」断言——内联 HTML 与渲染函数任何一侧漂移都会在此 RED。
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { renderSidenavHtml, type SidenavItem } from './render.js'

/** 去掉标签间空白（两侧同一归一化口径：demo 内联 HTML 允许标签间换行缩进） */
const norm = (s: string): string => s.replace(/>\s+</g, '><').trim()

function extractFirstDemo(mdPath: string): { inner: string; html: string } {
  const md = readFileSync(mdPath, 'utf8')
  // 跳过 ts 代码围栏里的示例片段，锁定第一个 DemoBlock 内的真实 demo 块
  const demoStart = md.indexOf('<DemoBlock')
  if (demoStart < 0) throw new Error(`${mdPath}：未找到 DemoBlock`)
  const start = md.indexOf('<oas-sidenav ', demoStart)
  if (start < 0) throw new Error(`${mdPath}：未找到 <oas-sidenav demo 块`)
  const openEnd = md.indexOf('>', start)
  const close = md.indexOf('</oas-sidenav>', openEnd)
  if (openEnd < 0 || close < 0) throw new Error(`${mdPath}：demo 块未闭合`)
  const openTag = md.slice(start, openEnd + 1)
  const inner = md.slice(openEnd + 1, close)
  const itemsM = /items='([^']*)'/.exec(openTag)
  if (!itemsM) throw new Error(`${mdPath}：demo 块缺 items 属性`)
  const items = JSON.parse(itemsM[1]!) as SidenavItem[]
  const value = /value="([^"]*)"/.exec(openTag)?.[1] ?? ''
  const expandedRaw = /expanded='([^']*)'/.exec(openTag)?.[1]
  const idPrefix = /id="([^"]*)"/.exec(openTag)?.[1] ?? 'n'
  const html = renderSidenavHtml({
    items,
    value,
    expanded: expandedRaw ? (JSON.parse(expandedRaw) as string[]) : undefined,
    idPrefix,
  })
  return { inner, html }
}

describe('sidenav 文档 demo 内联 HTML 与 renderSidenavHtml 防漂移锁', () => {
  for (const rel of ['packages/docs/docs/components/sidenav.md', 'packages/docs/docs/en/components/sidenav.md']) {
    it(`${rel} 第一个 demo 的 <nav> 子树与渲染输出逐字节一致（归一化后）`, () => {
      const { inner, html } = extractFirstDemo(join(process.cwd(), rel))
      expect(norm(inner), '内联 HTML 与 renderSidenavHtml 输出漂移——用生成脚本重出 demo 内联块').toBe(norm(html))
    })
  }
})
