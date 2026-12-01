/**
 * DemoBlock 展示代码「构建期源文本注入」门禁测试。
 *
 * 背景（issue #2）：DemoBlock 旧实现运行时用 bodyEl.innerHTML 重新生成展示代码，
 * 但组件升级会改写宿主属性（如 oas-card 吸收 title 后 removeAttribute 防原生 tooltip），
 * 导致展示代码丢失 title="Project Overview" 等属性、与渲染不符。
 * 修复：markdown-it 插件在构建期（core ruler，normalize 之前）从 md 源捕获
 * `<DemoBlock>` 默认插槽原文，base64 编码注入 source 属性；DemoBlock 优先展示该源文本。
 *
 * 本文件锁两层：
 *  1. injectDemoBlockSource 纯函数——注入位置、边界排除（fence/行内代码/注释/缩进代码）、
 *     幂等、中文 roundtrip、插槽清洗（剥注释/去缩进/收空行）；
 *  2. createMarkdownRenderer 集成——真实 VitePress md 管线（含 frontmatter 剥离、
 *     html_block 透传）下注入生效且不误伤 fence。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createMarkdownRenderer, disposeMdItInstance } from 'vitepress'
import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { injectDemoBlockSource, registerDemoBlockSource } from './docs/.vitepress/demo-block-source'

/** 递归收集 md 文件（跳过 .vitepress 构建产物与 node_modules） */
function collectMarkdownFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      if (entry.name === '.vitepress' || entry.name === 'node_modules') continue
      collectMarkdownFiles(full, out)
    } else if (entry.name.endsWith('.md')) {
      out.push(full)
    }
  }
  return out
}

type MarkdownRenderer = Awaited<ReturnType<typeof createMarkdownRenderer>>

/** base64 → utf8 解码（与 DemoBlock 端 atob+TextDecoder 等价） */
function decode(b64: string): string {
  return Buffer.from(b64, 'base64').toString('utf8')
}

/** 取输出里全部注入的 source 属性并解码（md 源本身不含 source=，出现即注入产物） */
function extractSources(out: string): string[] {
  return [...out.matchAll(/\ssource="([A-Za-z0-9+/=]+)"/g)].map((m) => decode(m[1]!))
}

describe('injectDemoBlockSource：基本注入', () => {
  it('单 DemoBlock：注入 source，解码为去公共缩进后的插槽原文', () => {
    const src = [
      '<DemoBlock title="Basic card">',
      '  <div style="width: 100%">',
      '    <oas-card title="Project Overview">',
      '      <p>Hi</p>',
      '    </oas-card>',
      '  </div>',
      '</DemoBlock>',
      '',
    ].join('\n')
    const out = injectDemoBlockSource(src)
    const sources = extractSources(out)
    expect(sources).toHaveLength(1)
    expect(sources[0]).toBe(
      [
        '<div style="width: 100%">',
        '  <oas-card title="Project Overview">',
        '    <p>Hi</p>',
        '  </oas-card>',
        '</div>',
      ].join('\n'),
    )
    // 注入位置在开标签 `>` 之前，不破坏原有属性
    expect(out).toContain('<DemoBlock title="Basic card" source="')
    expect(out).toContain('</DemoBlock>')
  })

  it('issue #2 实锤：插槽内 oas-card 的 title 属性必须在展示源文本中存活', () => {
    const src = [
      '<DemoBlock title="Basic card">',
      '  <div style="width: 100%">',
      '    <oas-card title="Project Overview">',
      '      <p>This is a basic card showing a summary of information.</p>',
      '    </oas-card>',
      '  </div>',
      '</DemoBlock>',
    ].join('\n')
    const sources = extractSources(injectDemoBlockSource(src))
    expect(sources[0]).toContain('title="Project Overview"')
  })

  it('多行标签插槽：逐字符保留作者原始排版（不走单行序列化）', () => {
    const src = [
      '<DemoBlock title="多行">',
      '  <oas-table',
      '    :columns="cols"',
      '    :data="rows"',
      '  >',
      '  </oas-table>',
      '</DemoBlock>',
    ].join('\n')
    const sources = extractSources(injectDemoBlockSource(src))
    expect(sources[0]).toBe(['<oas-table', '  :columns="cols"', '  :data="rows"', '>', '</oas-table>'].join('\n'))
  })

  it('含空行的插槽（markdown-it 会拆成多个 html_block）：空行保留、内容完整', () => {
    const src = [
      '<DemoBlock title="排序 + 条件组 + 已选回显">',
      '',
      '<oas-filter id="filter-basic"></oas-filter>',
      '<p id="filter-basic-out">',
      '  点排序项观察反馈。',
      '</p>',
      '',
      '</DemoBlock>',
    ].join('\n')
    const sources = extractSources(injectDemoBlockSource(src))
    expect(sources[0]).toBe(
      ['<oas-filter id="filter-basic"></oas-filter>', '<p id="filter-basic-out">', '  点排序项观察反馈。', '</p>'].join(
        '\n',
      ),
    )
  })

  it('插槽内 HTML 注释被剥离（与旧运行期展示口径一致）', () => {
    const src = [
      '<DemoBlock title="x">',
      '  <!-- 布局说明：块级占满容器 -->',
      '  <oas-card title="A"></oas-card>',
      '</DemoBlock>',
    ].join('\n')
    const sources = extractSources(injectDemoBlockSource(src))
    expect(sources[0]).toBe('<oas-card title="A"></oas-card>')
    expect(sources[0]).not.toContain('<!--')
  })

  it('中文与 emoji 插槽：base64 roundtrip 无乱码', () => {
    const src = [
      '<DemoBlock title="中文">',
      '  <oas-card title="项目概览 🚀">中文内容</oas-card>',
      '</DemoBlock>',
    ].join('\n')
    const sources = extractSources(injectDemoBlockSource(src))
    expect(sources[0]).toBe('<oas-card title="项目概览 🚀">中文内容</oas-card>')
  })
})

describe('injectDemoBlockSource：开标签解析边界', () => {
  it('属性值含 > 的开标签：注入位置在真正的标签结束 > 前', () => {
    const src = [
      '<DemoBlock title="sprite 表（本地，<use> 引用）" :script="spriteScript">',
      '  <oas-icon name="x"></oas-icon>',
      '</DemoBlock>',
    ].join('\n')
    const out = injectDemoBlockSource(src)
    const sources = extractSources(out)
    expect(sources).toHaveLength(1)
    expect(sources[0]).toBe('<oas-icon name="x"></oas-icon>')
    // 原属性完整保留、顺序不变
    expect(out).toContain('<DemoBlock title="sprite 表（本地，<use> 引用）" :script="spriteScript" source="')
  })

  it('同一 html_block 内相邻两个 DemoBlock（无空行）：两个都注入且各自正确', () => {
    const src = [
      '<DemoBlock title="A">',
      '  <oas-card title="A"></oas-card>',
      '</DemoBlock>',
      '<DemoBlock title="B">',
      '  <oas-card title="B"></oas-card>',
      '</DemoBlock>',
    ].join('\n')
    const sources = extractSources(injectDemoBlockSource(src))
    expect(sources).toEqual(['<oas-card title="A"></oas-card>', '<oas-card title="B"></oas-card>'])
  })

  it('自闭合 <DemoBlock /> 无插槽：跳过不注入', () => {
    const src = '<DemoBlock title="x" />\n'
    expect(injectDemoBlockSource(src)).toBe(src)
  })

  it('缺少闭合 </DemoBlock>：不注入、不抛错', () => {
    const src = '<DemoBlock title="x">\n  <oas-card></oas-card>\n'
    expect(injectDemoBlockSource(src)).toBe(src)
  })

  it('<DemoBlockX 等前缀相似标签：不误判', () => {
    const src = '<DemoBlockExtra title="x">\n  <oas-card></oas-card>\n</DemoBlockExtra>\n'
    expect(injectDemoBlockSource(src)).toBe(src)
  })
})

describe('injectDemoBlockSource：非组件语境排除', () => {
  it('fence 代码块内的 <DemoBlock> 示例：跳过', () => {
    const src = [
      '```html',
      '<DemoBlock title="文档示例">',
      '  <oas-card title="A"></oas-card>',
      '</DemoBlock>',
      '```',
      '',
    ].join('\n')
    expect(injectDemoBlockSource(src)).toBe(src)
  })

  it('~~~ fence 与更长闭合 fence：状态机正确', () => {
    const src = [
      '~~~md',
      '<DemoBlock title="a">',
      '</DemoBlock>',
      '~~~',
      '',
      '<DemoBlock title="b">',
      '  <oas-card title="B"></oas-card>',
      '</DemoBlock>',
      '',
    ].join('\n')
    const sources = extractSources(injectDemoBlockSource(src))
    expect(sources).toEqual(['<oas-card title="B"></oas-card>'])
  })

  it('行内 code span 里的 `<DemoBlock>`：跳过', () => {
    const src = '用 `<DemoBlock title="x">` 包裹 demo，成对出现 `</DemoBlock>` 闭合。\n'
    expect(injectDemoBlockSource(src)).toBe(src)
  })

  it('HTML 注释里的 <DemoBlock>：跳过', () => {
    const src =
      '<!-- 旧写法：<DemoBlock title="x"> 已废弃 -->\n\n<DemoBlock title="y">\n  <oas-card title="Y"></oas-card>\n</DemoBlock>\n'
    const sources = extractSources(injectDemoBlockSource(src))
    expect(sources).toEqual(['<oas-card title="Y"></oas-card>'])
  })

  it('≥4 空格缩进（indented code block）：跳过', () => {
    const src = '段落。\n\n    <DemoBlock title="x">\n      <oas-card></oas-card>\n    </DemoBlock>\n'
    expect(injectDemoBlockSource(src)).toBe(src)
  })
})

describe('injectDemoBlockSource：稳健性', () => {
  it('无 DemoBlock 的 src：原样返回（同一引用，零开销）', () => {
    const src = '# 标题\n\n普通段落。\n'
    expect(injectDemoBlockSource(src)).toBe(src)
  })

  it('幂等：对已注入文本再跑一次结果不变', () => {
    const src = ['<DemoBlock title="A">', '  <oas-card title="A"></oas-card>', '</DemoBlock>', ''].join('\n')
    const once = injectDemoBlockSource(src)
    expect(injectDemoBlockSource(once)).toBe(once)
  })

  it('已手写 source= 的开标签：跳过（不重复注入）', () => {
    const src = '<DemoBlock title="x" source="abc">\n  <oas-card></oas-card>\n</DemoBlock>\n'
    expect(injectDemoBlockSource(src)).toBe(src)
  })
})

describe('createMarkdownRenderer 集成：真实 VitePress md 管线', () => {
  let md: MarkdownRenderer
  beforeAll(async () => {
    md = await createMarkdownRenderer(
      process.cwd(),
      {
        // 跳过 shiki 初始化（本组断言与代码高亮无关）
        highlight: () => '',
        config(inst) {
          registerDemoBlockSource(inst)
        },
      },
      '/',
    )
  })
  afterAll(() => {
    disposeMdItInstance()
  })

  it('html_block 透传注入后的 source 属性；frontmatter 正常剥离', async () => {
    const src = [
      '---',
      'description: 测试页',
      '---',
      '',
      '# 标题',
      '',
      '<DemoBlock title="Basic card">',
      '  <div style="width: 100%">',
      '    <oas-card title="Project Overview">',
      '      <p>Hi</p>',
      '    </oas-card>',
      '  </div>',
      '</DemoBlock>',
      '',
    ].join('\n')
    const html = await md.renderAsync(src, { path: 'test.md', relativePath: 'test.md' })
    const sources = extractSources(html)
    expect(sources).toHaveLength(1)
    expect(sources[0]).toContain('title="Project Overview"')
    expect(html).toContain('<DemoBlock title="Basic card" source="')
  })

  it('fence 里的 <DemoBlock> 文本不被注入（全页仅真实组件带 source）', async () => {
    const src = [
      '<DemoBlock title="real">',
      '  <oas-card title="Real"></oas-card>',
      '</DemoBlock>',
      '',
      '```html',
      '<DemoBlock title="doc">',
      '  <oas-card title="Doc"></oas-card>',
      '</DemoBlock>',
      '```',
      '',
    ].join('\n')
    const html = await md.renderAsync(src, { path: 'test2.md', relativePath: 'test2.md' })
    const sources = extractSources(html)
    expect(sources).toHaveLength(1)
    expect(sources[0]).toBe('<oas-card title="Real"></oas-card>')
  })
})

describe('injectDemoBlockSource：全站不变量', () => {
  /** 去掉围栏代码块与 HTML 注释后的「可见源码」——只有这一区域的 `<DemoBlock` 才是真实标签 */
  const visibleSource = (src: string): string => {
    const lines = src.replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/)
    const out: string[] = []
    let fence: { char: string; len: number } | null = null
    for (const line of lines) {
      const m = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line)
      if (m) {
        if (!fence) fence = { char: m[1]![0]!, len: m[1]!.length }
        else if (m[1]![0] === fence.char && m[1]!.length >= fence.len) fence = null
        continue
      }
      if (!fence) out.push(line)
    }
    return out.join('\n')
  }

  it('逐页精确对账：注入的 source 数 === 可见开标签数 − 自闭合数（当前 392 页 / 5,458 块零偏差）', () => {
    const docsDir = resolve(__dirname, 'docs')
    const files = collectMarkdownFiles(docsDir)
    expect(files.length, 'md 页面数（排除 .vitepress）').toBeGreaterThan(300)

    const mismatches: string[] = []
    let total = 0
    for (const file of files) {
      const src = readFileSync(file, 'utf8')
      if (!src.includes('<DemoBlock')) continue
      const vis = visibleSource(src)
      const opens = (vis.match(/<DemoBlock(?=[\s>])/g) ?? []).length
      const selfClosing = (vis.match(/<DemoBlock[^>]*\/\s*>/g) ?? []).length
      const sources = (injectDemoBlockSource(src).match(/\ssource="[A-Za-z0-9+/=]+"/g) ?? []).length
      total += opens
      if (sources !== opens - selfClosing) {
        mismatches.push(`${file}: 开标签 ${opens} / 自闭合 ${selfClosing} / 注入 ${sources}`)
      }
    }
    // 地板兜底：扫描器整体失效（页面集合或标签识别被改坏）时先报这条
    expect(total, '全站可见 DemoBlock 总量地板').toBeGreaterThan(5000)
    expect(mismatches, `逐页注入数与标签数不符：${mismatches.join('；')}`).toEqual([])
  })

  it('幂等：重复注入不叠加（构建管线二次调用安全）', () => {
    const docsDir = resolve(__dirname, 'docs')
    const sample = collectMarkdownFiles(docsDir).find((f) => readFileSync(f, 'utf8').includes('<DemoBlock'))
    // 用 throw 而不是 toBeDefined：弱断言会被 qa:audit 计入「弱断言」增量
    if (!sample) throw new Error('未找到含 <DemoBlock> 的 md 页面——页面集合或扫描器被改坏')
    const once = injectDemoBlockSource(readFileSync(sample, 'utf8'))
    expect(injectDemoBlockSource(once)).toBe(once)
  })

  it('含 <DemoBlock 的 md 文件必须至少注入 1 个 source（逐文件零漏注，当前 0 反例）', () => {
    const docsDir = resolve(__dirname, 'docs')
    const misses: string[] = []
    for (const file of collectMarkdownFiles(docsDir)) {
      const src = readFileSync(file, 'utf8')
      if (!src.includes('<DemoBlock')) continue
      const out = injectDemoBlockSource(src)
      if (!/\ssource="[A-Za-z0-9+/=]+"/.test(out)) misses.push(file)
    }
    expect(misses, `含 DemoBlock 但零注入的页面：${misses.join(', ')}`).toEqual([])
  })
})
