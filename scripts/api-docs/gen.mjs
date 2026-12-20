#!/usr/bin/env node
/**
 * API 表生成器（manifest + 语料 → 组件文档 API 章节）
 *
 * 合并两份产物：
 *   - docs/api-manifest.json              结构元数据（attrs/events/slots/props，来自 AST 扫描）
 *   - docs/api-descriptions.{zh,en}.json  说明文案语料（来自现有手写 API 表收割 + 人工补录）
 * 重写 packages/docs/docs/components/*.md（中文）与 docs/en/components/*.md（英文）每页的
 * `## API` 章节为统一版式。此后：
 *   - 改说明文案 → 改 descriptions JSON，重跑本脚本
 *   - 改结构（属性/事件/插槽）→ 改组件源码，先重跑 scan.mjs 再重跑本脚本
 *
 * 替换策略（不丢信息）：
 *   - 把原 API 章节解析为块序列（标题/表格/段落/围栏/空行），识别"属性表/事件表/插槽表"
 *     三类块为"待替换"，其余块（方法表/字段表/组件说明表/段落/脚本等）原样保留；
 *     手写部件表（Parts）原地保留，并按 manifest.parts[].visualProps 补「视觉属性」列
 *     （该组件部件无 visualProps 标注时原样不动）。
 *   - CSS 变量表过滤 visibility=private 内部变量，派生变量在变量名后标「派生」。
 *   - 在首个待替换块位置插入统一版式的生成内容，后续待替换块丢弃；
 *     未识别任何待替换表的页面整页跳过（宁可跳过不可损毁）。
 *   - 属性/事件/插槽行 = manifest ∪ descriptions（并集，防止扫描盲区丢行）；
 *     类型/默认值取自 manifest（缺失填 —）；说明取自 descriptions（缺失填 — 并列入报告）。
 *
 * 用法：
 *   node scripts/api-docs/gen.mjs          # 实写
 *   node scripts/api-docs/gen.mjs --dry    # 只输出计划改动统计，不写文件
 *   node scripts/api-docs/gen.mjs --check  # 与现有文件比对，有漂移则非零退出并列出漂移文件
 */
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs'
import { execSync } from 'node:child_process'
import { join, dirname, resolve, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MANUAL_METHODS_PAGE_FILES } from './manual-pages.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(SCRIPT_DIR, '..', '..')
const DESC_ZH_PATH = join(ROOT, 'docs', 'api-descriptions.zh.json')
const DESC_EN_PATH = join(ROOT, 'docs', 'api-descriptions.en.json')
// 文档目录支持环境变量覆盖，供隔离测试注入临时目录（未设置时行为不变）
const ZH_DIR = process.env.OAS_API_DOCS_ZH_DIR || join(ROOT, 'packages', 'docs', 'docs', 'components')
const EN_DIR = process.env.OAS_API_DOCS_EN_DIR || join(ROOT, 'packages', 'docs', 'docs', 'en', 'components')

const MODE = process.argv.includes('--dry') ? 'dry' : process.argv.includes('--check') ? 'check' : 'write'
// --write-missing：收集缺失键并以 TODO 占位补进语料（不写 md；作者只需替换占位文案）
const WRITE_MISSING = process.argv.includes('--write-missing')

// ---------- 表头词表（与 harvest.mjs 保持一致） ----------
const HEADER = {
  attr: new Set(['属性', 'attribute', 'attributes', 'prop', 'props', 'property', 'properties']),
  component: new Set(['组件', 'component', 'components']),
  event: new Set(['事件', 'event', 'events']),
  slot: new Set(['插槽', '名称', 'name', 'slot', 'slots']),
  field: new Set(['字段', 'field', 'fields']),
  method: new Set(['方法', 'method', 'methods']),
  part: new Set(['部件', 'part', 'parts']),
  desc: new Set(['说明', 'description', 'desc', 'details']),
  cssVar: new Set(['css 变量', 'css variable', 'css variables', '变量', 'variable']),
}
// 会被生成内容取代的分组标题（### 属性 / ### Props 等，仅当其后紧跟可替换表时丢弃）
const GROUP_HEADINGS = new Set([
  '属性',
  '事件',
  '插槽',
  'props',
  '方法',
  'methods',
  'attributes',
  'events',
  'slots',
  'css 变量',
  'css variables',
])
// 语料扩展小节（反例 / 无障碍矩阵）：生成器拥有这两个小节，重跑时连同其内容整段替换。
// 与 GROUP_HEADINGS 的差别：反例是列表、无障碍矩阵是专用四列表格（classifyTable 判 skip），
// 不能复用「其后是非 skip 表才丢弃」的规则，单独识别并精确消费（见 rewriteSection）。
const ANTI_PATTERN_HEADINGS = new Set(['反例与边界', 'anti-patterns & boundaries'])
const ACCESSIBILITY_HEADINGS = new Set(['无障碍状态与对比度', 'accessibility states & contrast'])

const TAG_RE = /^oas-[a-z0-9-]+$/

// 这些页面含按 tag 分组的手工 Methods 表；保留手工表，生成器只维护 attrs/events/slots。
const MANUAL_METHODS_PAGES = new Set(MANUAL_METHODS_PAGE_FILES)

/**
 * 已人工复核的「仅语料」插槽（扫描器在源码找不到、但确属该组件公开 API 的条目）。
 * 这些组件的默认槽是「宿主子节点内容」——由组件/父组件直接读 light DOM
 * （textContent / children 遍历 / 动态建槽），不走 shadow <slot>，故不在 manifest。
 * 记录在此后盲区清单只剩「待人工核对」的新增项，避免长期噪音淹没真问题。
 *
 * 收录原则：**只收宿主可写的公开插槽**。组件内部管线用的插槽（组件自动分配、
 * 宿主无需设置，如 splitter 按索引自动打 slot="pane-N"）一律不写进文档。
 */
const SLOT_BLIND_OK = new Set([
  'oas-dropdown-item.slots: (默认)',
  'oas-dropdown-group.slots: (默认)',
  'oas-dropdown-divider.slots: (默认)',
  'oas-context-menu-item.slots: (默认)',
  'oas-context-menu-group.slots: (默认)',
  'oas-context-menu-divider.slots: (默认)',
  'oas-list-item.slots: (默认)',
  'oas-rate.slots: icon-${i}',
  'oas-command.slots: view-${view}',
  // questionnaire 的面板插槽按 `step-<key>` / `step-<index>` 动态命名 createElement 建（键随 steps 数据变化，
  // 无法写成静态 <slot name>），AST 扫不到——已人工复核为宿主可写的公开插槽
  'oas-questionnaire.slots: step-<key>',
  'oas-questionnaire.slots: step-<index>',
])

// ---------- 基础工具 ----------
function normHeader(cell) {
  return cell
    .replace(/^`+|`+$/g, '')
    .trim()
    .toLowerCase()
}
function cleanKey(cell) {
  return cell.replace(/^`+|`+$/g, '').trim()
}
function splitRow(line) {
  const body = line.trim().replace(/^\|/, '').replace(/\|$/, '')
  return body.split(/(?<!\\)\|/).map((c) => c.replace(/\\\|/g, '|').trim())
}
function isSeparator(line) {
  return /^\|[\s\-:|]+$/.test((line ?? '').trim())
}
/** 表格单元格转义：竖线 → \| */
function esc(s) {
  return s.replace(/\|/g, '\\|')
}

/** 表格分类（与 harvest 一致）：attr（可含 merged）/ event / slot / skip */
function classifyTable(headerCells) {
  const norm = headerCells.map(normHeader)
  const first = norm[0] ?? ''
  const second = norm[1] ?? ''

  if (HEADER.event.has(first)) return { type: 'event' }
  if (HEADER.slot.has(first)) return { type: 'slot' }
  if (HEADER.attr.has(first)) return { type: 'attr', merged: false }
  if (HEADER.cssVar.has(first)) return { type: 'cssVar' }

  if (HEADER.component.has(first)) {
    if (HEADER.attr.has(second)) return { type: 'attr', merged: true }
    return { type: 'skip', reason: '组件说明/映射表（首列组件/Component）' }
  }
  if (HEADER.field.has(first)) return { type: 'skip', reason: '字段表' }
  if (HEADER.method.has(first)) return { type: 'method' }
  if (HEADER.part.has(first)) return { type: 'part' }
  return { type: 'skip', reason: `表头不识别：${headerCells.join(' | ')}` }
}

// ---------- API 章节块解析 ----------
/**
 * 把 API 章节的行数组解析为块序列：
 *   { kind: 'blank' }                    空行（连续合并）
 *   { kind: 'heading', level, text }     标题
 *   { kind: 'table', headerCells, rows, cls }  表格（含分隔行，已消费数据行）
 *   { kind: 'text', lines }              其他文本行（连续合并，含代码围栏与 <script>）
 */
function parseBlocks(lines) {
  const blocks = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]

    if (line.trim() === '') {
      const start = i
      while (i < lines.length && lines[i].trim() === '') i++
      blocks.push({ kind: 'blank', lines: lines.slice(start, i) })
      continue
    }

    if (/^```/.test(line.trim())) {
      const start = i
      i++
      while (i < lines.length && !/^```/.test(lines[i].trim())) i++
      if (i < lines.length) i++ // 闭合围栏
      blocks.push({ kind: 'text', lines: lines.slice(start, i) })
      continue
    }

    if (/^#{1,6}\s/.test(line)) {
      const m = line.match(/^(#+)\s+(.*)$/)
      blocks.push({ kind: 'heading', level: m[1].length, text: m[2].trim(), lines: [line] })
      i++
      continue
    }

    if (line.trim().startsWith('|') && isSeparator(lines[i + 1])) {
      const start = i
      const headerCells = splitRow(line)
      i += 2 // 表头 + 分隔行
      const rows = []
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        if (!isSeparator(lines[i])) rows.push(splitRow(lines[i]))
        i++
      }
      blocks.push({
        kind: 'table',
        headerCells,
        rows,
        cls: classifyTable(headerCells),
        lines: lines.slice(start, i),
      })
      continue
    }

    const start = i
    while (i < lines.length) {
      const l = lines[i]
      if (l.trim() === '') break
      if (/^#{1,6}\s/.test(l)) break
      if (/^```/.test(l.trim())) break
      if (l.trim().startsWith('|') && isSeparator(lines[i + 1])) break
      i++
    }
    blocks.push({ kind: 'text', lines: lines.slice(start, i) })
  }
  return blocks
}

// ---------- 页面 tag 集合 ----------
/** 收集页面需要生成的 tag（manifest 内存在者），主 tag 在前，其次按出现顺序 */
function collectPageTags(blocks, primaryTag, manifest) {
  const tags = []
  const seen = new Set()
  const add = (t) => {
    if (!t || !manifest[t] || seen.has(t)) return
    seen.add(t)
    tags.push(t)
  }
  add(primaryTag)
  for (const b of blocks) {
    if (b.kind === 'heading' && b.level === 3 && TAG_RE.test(b.text)) {
      add(b.text)
      continue
    }
    if (b.kind !== 'table') continue
    const n0 = normHeader(b.headerCells[0] ?? '')
    // 合并属性表 / 组件说明表：首列是组件 tag
    if (HEADER.component.has(n0)) {
      for (const row of b.rows) {
        const t = cleanKey(row[0] ?? '')
        if (TAG_RE.test(t)) add(t)
      }
    }
    // 非属性/事件/插槽表（如 typography 的「组件|标签|属性」映射表）：扫全部单元格
    if (b.cls.type === 'skip') {
      for (const row of b.rows) {
        for (const cell of row) {
          const t = cleanKey(cell)
          if (TAG_RE.test(t)) add(t)
        }
      }
    }
  }
  return tags
}

const MANIFEST_DIR = join(ROOT, 'docs', 'api-manifest')

// ---------- 单 tag 行数据（manifest ∪ descriptions） ----------
// manifest 按组件拆分（docs/api-manifest/<tag>.json + index.json 顺序），合并成完整 manifest
const MANIFEST = loadManifest()
const DESC_ZH = JSON.parse(readFileSync(DESC_ZH_PATH, 'utf8'))
const DESC_EN = JSON.parse(readFileSync(DESC_EN_PATH, 'utf8'))

function loadManifest() {
  const out = {}
  const orderFile = join(MANIFEST_DIR, 'index.json')
  const order = existsSync(orderFile) ? JSON.parse(readFileSync(orderFile, 'utf8')) : []
  for (const tag of order) {
    const f = join(MANIFEST_DIR, `${tag}.json`)
    if (existsSync(f)) out[tag] = JSON.parse(readFileSync(f, 'utf8'))
  }
  return out
}

const missingDesc = new Set() // tag:group:name —— 说明缺失清单
const blindSpots = new Set() // tag:name —— 语料有但 manifest 无（扫描盲区，需人工核对）

function tagRows(tag, lang) {
  const man = MANIFEST[tag] ?? { attrs: [], events: [], slots: [], props: [] }
  const descRaw = (lang === 'zh' ? DESC_ZH : DESC_EN)[tag] ?? { attrs: {}, events: {}, slots: {} }
  // 空安全：语料可能只有部分分组（如 oas-highlight 无插槽语料）——缺省组按空表处理
  const desc = {
    props: {},
    ...descRaw,
    attrs: descRaw.attrs ?? {},
    events: descRaw.events ?? {},
    slots: descRaw.slots ?? {},
  }
  const missing = (group, name) => missingDesc.add(`${tag}.${group}: ${name}`)

  // attrs：manifest attrs ∪ 语料 attrs；type 优先 manifest attr，其次同名的 prop 类型
  const attrNames = new Set(man.attrs.map((a) => a.name))
  for (const k of Object.keys(desc.attrs)) {
    if (!attrNames.has(k)) blindSpots.add(`${tag}.attrs: ${k}`)
    attrNames.add(k)
  }
  const attrs = [...attrNames].sort().map((name) => {
    const a = man.attrs.find((x) => x.name === name)
    // attr(kebab) 与 prop(camel) 规范化互配：model-value ↔ modelValue
    const camel = name.replace(/-([a-z])/g, (_, c) => c.toUpperCase())
    const prop = man.props.find((p) => p.name === name || p.name === camel)
    const d = desc.attrs[name] ?? null
    if (d === null) missing('attrs', name)
    let def = a?.default
    if (def === undefined || def === '' || /this\.|\(|String\(/.test(def)) {
      // attr 无可靠默认值 → 回退同名 property 的字面量初始值（如 virtual-list 的
      // items 默认 `[]`）；property 也无则保持 —
      def = prop?.default ?? null
    }
    return {
      name,
      desc: d,
      type: a?.type ?? prop?.type ?? null,
      default: def,
    }
  })

  // props：manifest 中带 @apiProperty 标记的公开 property ∪ 语料 props（并集）。
  // 语料键不在标记集合 → 盲区（提示源码补 @apiProperty 或核对键名）
  const descProps = desc.props ?? {}
  const apiProps = (man.props ?? []).filter((p) => p.api)
  const propNames = new Set(apiProps.map((p) => p.name))
  for (const k of Object.keys(descProps)) {
    if (!propNames.has(k)) blindSpots.add(`${tag}.props: ${k}`)
    propNames.add(k)
  }
  const props = [...propNames].sort().map((name) => {
    const p = apiProps.find((x) => x.name === name)
    const d = descProps[name] ?? null
    if (d === null) missing('props', name)
    return { name, desc: d, type: p?.type ?? null, default: p?.default ?? null }
  })

  // methods：manifest 单源（public + JSDoc 方法）；说明优先语料覆盖，否则用源码 JSDoc 首行
  const descMethods = desc.methods ?? {}
  const methods = (man.methods ?? []).map((m) => ({
    name: m.name,
    signature: m.signature ?? `${m.name}()`,
    desc: descMethods[m.name] ?? m.description ?? null,
  }))

  // events：manifest ∪ 语料；detail 若 manifest 有而说明没有，追加到说明末尾
  const eventNames = new Set(man.events.map((e) => e.name))
  for (const k of Object.keys(desc.events)) eventNames.add(k)
  const events = [...eventNames].sort().map((name) => {
    const ev = man.events.find((e) => e.name === name)
    let d = desc.events[name] ?? null
    if (d === null) missing('events', name)
    if (d !== null && ev?.detail) {
      const body = ev.detail.replace(/^\{/, '').replace(/\}$/, '').trim()
      if (!d.includes('detail') && !(body && d.includes(body))) {
        d = d + (lang === 'zh' ? '，' : ', ') + '`detail: ' + ev.detail + '`'
      }
    }
    return { name, desc: d }
  })

  // slots：manifest ∪ 语料；默认插槽 key 为 ''
  const slotNames = new Set(man.slots.map((s) => s.name))
  for (const k of Object.keys(desc.slots)) {
    if (!slotNames.has(k)) {
      const blindKey = `${tag}.slots: ${k || '(默认)'}`
      if (!SLOT_BLIND_OK.has(blindKey)) blindSpots.add(blindKey)
    }
    slotNames.add(k)
  }
  const slots = [...slotNames]
    .sort((a, b) => (a === '' ? -1 : b === '' ? 1 : a < b ? -1 : 1))
    .map((name) => {
      const d = desc.slots[name] ?? null
      if (d === null) missing('slots', name === '' ? '(默认)' : name)
      return { name, desc: d }
    })

  // cssVars：组件出口（manifest 单源；默认值取自代码 fallback/声明；说明可选，来自 descriptions）
  // visibility=private 的内部中间变量不进公开文档表；derived 保留公式供「派生」标识渲染
  const cssVars = (man.cssVars ?? [])
    .filter((v) => v.visibility !== 'private')
    .slice()
    .sort((a, b) => (a.name < b.name ? -1 : 1))
    .map((v) => ({
      name: v.name,
      default: v.default ?? null,
      desc: (desc.cssVars ?? {})[v.name] ?? null,
      derived: v.derived === true,
      formula: v.formula ?? null,
      defaultToken: v.defaultToken ?? null,
    }))

  // 扩展语料（可选，均为纯语料字段，不参与 manifest 并集/盲区判定）：
  // antiPatterns: string[]；accessibilityMatrix: { target, criterion, ratio, states }[]
  // 缺省/非法形态按空处理 → 不填的组件输出零变化
  const antiPatterns = Array.isArray(descRaw.antiPatterns)
    ? descRaw.antiPatterns.map((s) => String(s ?? '').trim()).filter(Boolean)
    : []
  const accessibilityMatrix = Array.isArray(descRaw.accessibilityMatrix)
    ? descRaw.accessibilityMatrix.filter((r) => r && typeof r === 'object' && String(r.target ?? '').trim())
    : []

  return { attrs, props, methods, events, slots, cssVars, antiPatterns, accessibilityMatrix }
}

// ---------- markdown 渲染 ----------
function mdTable(header, rows) {
  const lines = [`| ${header.join(' | ')} |`, `| ${header.map(() => '---').join(' | ')} |`]
  for (const r of rows) lines.push(`| ${r.join(' | ')} |`)
  return lines.join('\n')
}

function renderAttrTable(rows, lang) {
  const header = lang === 'zh' ? ['属性', '说明', '类型', '默认值'] : ['Attribute', 'Description', 'Type', 'Default']
  return mdTable(
    header,
    rows.map((r) => [
      `\`${esc(r.name)}\``,
      esc(r.desc ?? '—'),
      r.type ? `\`${esc(r.type)}\`` : '—',
      r.default ? `\`${esc(r.default)}\`` : '—',
    ]),
  )
}
function renderPropTable(rows, lang) {
  const header = lang === 'zh' ? ['Property', '说明', '类型', '默认值'] : ['Property', 'Description', 'Type', 'Default']
  return mdTable(
    header,
    rows.map((r) => [
      `\`${esc(r.name)}\``,
      esc(r.desc ?? '—'),
      r.type ? `\`${esc(r.type)}\`` : '—',
      r.default ? `\`${esc(r.default)}\`` : '—',
    ]),
  )
}
function renderMethodTable(rows, lang) {
  const header = lang === 'zh' ? ['方法', '签名', '说明'] : ['Method', 'Signature', 'Description']
  return mdTable(
    header,
    rows.map((r) => [`\`${esc(r.name)}\``, `\`${esc(r.signature)}\``, esc(r.desc ?? '—')]),
  )
}
function renderEventTable(rows, lang) {
  const header = lang === 'zh' ? ['事件', '说明'] : ['Event', 'Description']
  return mdTable(
    header,
    rows.map((r) => [`\`${esc(r.name)}\``, esc(r.desc ?? '—')]),
  )
}
function renderSlotTable(rows, lang) {
  const header = lang === 'zh' ? ['名称', '说明'] : ['Name', 'Description']
  return mdTable(
    header,
    rows.map((r) => {
      const name = r.name === '' ? (lang === 'zh' ? '默认' : 'default') : `\`${esc(r.name)}\``
      return [name, esc(r.desc ?? '—')]
    }),
  )
}
function renderCssVarTable(rows, lang) {
  // 说明列按需出现：该表有任一描述才渲染（避免全库铺满 —）
  const withDesc = rows.some((r) => r.desc)
  // 派生变量在变量名后加「派生」标识（默认值列保留完整公式表达式）
  const varCell = (r) => {
    const name = `\`${esc(r.name)}\``
    if (!r.derived) return name
    return lang === 'zh' ? `${name}（派生）` : `${name} (derived)`
  }
  const header =
    lang === 'zh'
      ? withDesc
        ? ['CSS 变量', '说明', '默认值']
        : ['CSS 变量', '默认值']
      : withDesc
        ? ['CSS Variable', 'Description', 'Default']
        : ['CSS Variable', 'Default']
  return mdTable(
    header,
    rows.map((r) =>
      withDesc
        ? [varCell(r), esc(r.desc ?? '—'), r.default ? `\`${esc(r.default)}\`` : '—']
        : [varCell(r), r.default ? `\`${esc(r.default)}\`` : '—'],
    ),
  )
}

/** 部件表视觉属性列（表头识别与旧列剥离用，中英双语） */
const PART_VISUAL_HEADERS = new Set(['视觉属性', 'visual props', 'visual properties'])

/**
 * 为页面内已有的手写 Parts 表补「视觉属性」列（manifest.parts[].visualProps 单源）。
 * 该组件所有部件都无 visualProps 时原样返回（未标注组件零漂移）；已含视觉属性列的旧表
 * 先剥离旧列再重算，保证重复生成幂等。
 */
function enrichPartTable(block, partData, lang) {
  const visualHeader = lang === 'zh' ? '视觉属性' : 'Visual props'
  const headerNorm = block.headerCells.map(normHeader)
  const existingIdx = headerNorm.findIndex((h) => PART_VISUAL_HEADERS.has(h))
  const headerCells =
    existingIdx === -1 ? block.headerCells.slice() : block.headerCells.filter((_, i) => i !== existingIdx)
  const rows = block.rows.map((row) => (existingIdx === -1 ? row.slice() : row.filter((_, i) => i !== existingIdx)))

  const entries = rows.map((row) => {
    const key = cleanKey(row[0] ?? '')
    return { row, visual: partData.get(key) ?? [] }
  })
  if (!entries.some((e) => e.visual.length > 0)) {
    // 无标注：还原为不含视觉属性列的原始表（若原本就无该列，行为与旧版完全一致）
    if (existingIdx === -1) return null
    return mdTable(
      headerCells,
      rows.map((r) => r.map(esc)),
    )
  }
  headerCells.push(visualHeader)
  const lines = mdTable(
    headerCells,
    entries.map(({ row, visual }) => [
      ...row.map(esc),
      visual.length ? visual.map((v) => `\`${esc(v)}\``).join(' / ') : '—',
    ]),
  )
  return lines
}

/** 无障碍矩阵状态单元：字符串原样，`{ name, exempt: true }` 标注豁免（不编造比值） */
function formatState(state, lang) {
  if (typeof state === 'string') return state
  const name = String(state?.name ?? '').trim()
  if (!name) return ''
  if (state?.exempt) return lang === 'zh' ? `${name}（豁免）` : `${name} (exempt)`
  return name
}

/** 反例列表：无序列表，逐项转义竖线避免与相邻表格语境混淆 */
function renderAntiPatterns(items) {
  return items.map((s) => `- ${esc(String(s))}`).join('\n')
}

/** 无障碍状态与对比度表：目标 | 准则 | 要求 | 覆盖状态（中英表头） */
function renderAccessibilityMatrix(rows, lang) {
  const header = lang === 'zh' ? ['目标', '准则', '要求', '覆盖状态'] : ['Target', 'Criterion', 'Requirement', 'States']
  return mdTable(
    header,
    rows.map((r) => {
      const ratio = r.ratio == null || String(r.ratio).trim() === '' ? '—' : String(r.ratio).trim()
      const states = Array.isArray(r.states)
        ? r.states
            .map((s) => formatState(s, lang))
            .filter(Boolean)
            .join(' / ')
        : ''
      return [esc(String(r.target ?? '—')), esc(String(r.criterion ?? '—')), esc(ratio), esc(states || '—')]
    }),
  )
}

/** 单个 tag 的小节渲染（无任何内容返回 null → 不输出该 tag，保持无数据组件零变化） */
function buildTagSection(tag, g, lang) {
  const headings = {
    attrs: lang === 'zh' ? '属性' : 'Attributes',
    props:
      lang === 'zh'
        ? 'Property（JS property；是否写回 attribute 见各行说明）'
        : 'Property (JS property; see each row for attribute reflection)',
    methods: lang === 'zh' ? '方法' : 'Methods',
    events: lang === 'zh' ? '事件' : 'Events',
    slots: lang === 'zh' ? '插槽' : 'Slots',
    cssVars: lang === 'zh' ? 'CSS 变量' : 'CSS Variables',
  }
  const antiPatterns = g.antiPatterns ?? []
  const matrix = g.accessibilityMatrix ?? []
  if (
    !g.attrs.length &&
    !g.props.length &&
    !g.methods.length &&
    !g.events.length &&
    !g.slots.length &&
    !(g.cssVars ?? []).length &&
    !antiPatterns.length &&
    !matrix.length
  )
    return null
  const blocks = []
  if (g.attrs.length) blocks.push(`#### ${headings.attrs}\n\n${renderAttrTable(g.attrs, lang)}`)
  if (g.props.length) blocks.push(`#### ${headings.props}\n\n${renderPropTable(g.props, lang)}`)
  if (g.methods.length) blocks.push(`#### ${headings.methods}\n\n${renderMethodTable(g.methods, lang)}`)
  if (g.events.length) blocks.push(`#### ${headings.events}\n\n${renderEventTable(g.events, lang)}`)
  if (g.slots.length) blocks.push(`#### ${headings.slots}\n\n${renderSlotTable(g.slots, lang)}`)
  if ((g.cssVars ?? []).length) blocks.push(`#### ${headings.cssVars}\n\n${renderCssVarTable(g.cssVars, lang)}`)
  // 扩展小节固定排在所有 API 表格之后：反例（列表）→ 无障碍状态与对比度（四列表格）
  if (antiPatterns.length) {
    const title = lang === 'zh' ? '反例与边界' : 'Anti-patterns & boundaries'
    blocks.push(`#### ${title}\n\n${renderAntiPatterns(antiPatterns)}`)
  }
  if (matrix.length) {
    const title = lang === 'zh' ? '无障碍状态与对比度' : 'Accessibility states & contrast'
    blocks.push(`#### ${title}\n\n${renderAccessibilityMatrix(matrix, lang)}`)
  }
  return `### ${tag}\n\n${blocks.join('\n\n')}`
}

/** 生成统一版式的 `## API` 章节内容（不含 `## API` 标题行） */
function buildGenerated(tags, lang) {
  // 统一版式：每个 tag 一个 ### 小节，tag 下按 #### 属性 / #### Property / #### 事件 / #### 插槽 / #### CSS 变量
  // 以及可选的 #### 反例与边界 / #### 无障碍状态与对比度 分组
  const parts = []
  for (const tag of tags) {
    const section = buildTagSection(tag, tagRows(tag, lang), lang)
    if (section) parts.push(section)
  }
  return parts.join('\n\n')
}

// ---------- 单页处理 ----------
// 生成的 Property 分组标题带括号注记（zh/en 各一版），按前缀消费保证幂等
const GROUP_HEADING_PREFIXES = ['property']

function isGroupHeading(b) {
  // h3：单 tag 页的分组标题（### 属性）；h4：多 tag 页 tag 下的分组标题（#### 属性）
  if (!(b.kind === 'heading' && (b.level === 3 || b.level === 4))) return false
  const t = b.text.trim().toLowerCase()
  return GROUP_HEADINGS.has(t) || GROUP_HEADING_PREFIXES.some((p) => t.startsWith(p))
}

/** 块是否被"生成内容"取代（部件表不取代，交给视觉属性列增强原地保留） */
function isConsumed(b, blocks, i, pageTags) {
  if (b.kind === 'table' && b.cls.type !== 'skip' && b.cls.type !== 'part') return true
  if (isGroupHeading(b)) {
    // 分组标题（### 属性 等）仅当其后的非空块是待替换表时才丢弃（幂等：生成内容再次跑也不重复）
    for (let j = i + 1; j < blocks.length; j++) {
      if (blocks[j].kind === 'blank') continue
      return blocks[j].kind === 'table' && blocks[j].cls.type !== 'skip'
    }
    return false
  }
  if (b.kind === 'heading' && b.level === 3 && TAG_RE.test(b.text) && pageTags.includes(b.text)) return true
  return false
}

/** 生成器拥有的扩展小节标题（反例 / 无障碍矩阵），中英双语识别 */
function extraHeadingKind(b) {
  if (!(b.kind === 'heading' && (b.level === 3 || b.level === 4))) return null
  const t = b.text.trim().toLowerCase()
  if (ANTI_PATTERN_HEADINGS.has(t)) return 'antiPatterns'
  if (ACCESSIBILITY_HEADINGS.has(t)) return 'accessibility'
  return null
}

/** 反例列表块：文本块且每个非空行均以 `- ` 开头 */
function isAntiPatternList(b) {
  if (b.kind !== 'text') return false
  const content = b.lines.filter((l) => l.trim() !== '')
  return content.length > 0 && content.every((l) => l.startsWith('- '))
}

/**
 * 扩展小节整段消费：返回 [headingIndex, endExclusive)。
 * 标题 + 其后空行 + 紧随的目标内容块（反例=列表文本块；无障碍=表格）一并消费；
 * 只吃生成器自己的内容形态，后续手写小节（任意标题/段落）不受影响。
 */
function extraSectionEnd(blocks, i, kind) {
  let k = i + 1
  while (k < blocks.length && blocks[k].kind === 'blank') k++
  if (kind === 'antiPatterns' && k < blocks.length && isAntiPatternList(blocks[k])) return k + 1
  if (kind === 'accessibility' && k < blocks.length && blocks[k].kind === 'table') return k + 1
  return i + 1
}

/**
 * 用生成内容重写 API 章节的块序列（纯函数，便于单测幂等性）。
 * 返回归一化后的输出行数组。
 */
function rewriteSection(sectionLines, tags, generated, lang = 'zh') {
  const blocks = parseBlocks(sectionLines)
  const outBlocks = []
  let inserted = false
  let currentTag = tags[0] ?? null
  const insertGenerated = () => {
    if (inserted) return
    inserted = true
    if (generated) outBlocks.push({ kind: 'gen', lines: generated.split('\n') })
  }
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i]
    if (b.kind === 'heading' && b.level === 3 && TAG_RE.test(b.text)) currentTag = b.text
    const extraKind = extraHeadingKind(b)
    if (extraKind) {
      insertGenerated()
      i = extraSectionEnd(blocks, i, extraKind) - 1
      continue
    }
    if (isConsumed(b, blocks, i, tags)) {
      insertGenerated()
      continue
    }
    // 手写部件表：按 manifest.parts[].visualProps 原地补视觉属性列（无标注零漂移）
    if (b.kind === 'table' && b.cls.type === 'part' && currentTag) {
      const partData = new Map((MANIFEST[currentTag]?.parts ?? []).map((p) => [p.name, p.visualProps ?? []]))
      const enhanced = enrichPartTable(b, partData, lang)
      if (enhanced !== null) {
        outBlocks.push({ kind: 'table', lines: enhanced.split('\n') })
        continue
      }
    }
    outBlocks.push(b)
  }

  // 归一化：去掉首尾空行块、连续空行块只留一个
  const norm = []
  for (const b of outBlocks) {
    if (b.kind === 'blank') {
      if (norm.length && norm[norm.length - 1].kind !== 'blank') norm.push(b)
      continue
    }
    norm.push(b)
  }
  while (norm.length && norm[norm.length - 1].kind === 'blank') norm.pop()
  while (norm.length && norm[0].kind === 'blank') norm.shift()

  const sectionOut = []
  for (const b of norm) {
    const first = b.lines[0] ?? ''
    // 相邻非空块之间补一个空行分隔（空行块自带间距）
    if (sectionOut.length && sectionOut[sectionOut.length - 1] !== '' && first !== '') {
      sectionOut.push('')
    }
    sectionOut.push(...b.lines)
  }
  return sectionOut
}

/**
 * 处理一个页面。返回：
 *   { status: 'skip', reason }  整页跳过
 *   { status: 'nochange' }      章节无需改动
 *   { status: 'changed', newLines, oldSectionLines, newSectionLines }  需要重写
 */
function processPage(file, lang) {
  // 这 5 页的 Methods 表按 tag 手工分组；生成器暂整页跳过，避免生成表与手工表重复。
  // 债务：这些页的 attrs/events/slots 漂移仍靠人工/后续矩阵校验。
  if (MANUAL_METHODS_PAGES.has(file)) return { status: 'skip', reason: '手工 Methods 表页面' }
  const dir = lang === 'zh' ? ZH_DIR : EN_DIR
  const path = join(dir, file)
  const text = readFileSync(path, 'utf8')
  const lines = text.split(/\r?\n/)
  if (lines.length && lines[lines.length - 1] === '') lines.pop() // 去掉末尾空行（join 时补回）

  const apiIdx = lines.findIndex((l) => l.trim().startsWith('## API'))
  if (apiIdx === -1) return { status: 'skip', reason: '无 ## API 章节' }

  let endIdx = lines.length
  for (let i = apiIdx + 1; i < lines.length; i++) {
    if (/^##\s+/.test(lines[i]) && !lines[i].trim().startsWith('## API')) {
      endIdx = i
      break
    }
  }
  const sectionLines = lines.slice(apiIdx + 1, endIdx)

  const blocks = parseBlocks(sectionLines)
  // 可替换块：属性/事件/插槽等表，或生成器拥有的扩展小节（反例/无障碍矩阵）
  const hasGenBlocks = blocks.some(
    (b) => (b.kind === 'table' && b.cls.type !== 'skip' && b.cls.type !== 'part') || extraHeadingKind(b) !== null,
  )
  if (!hasGenBlocks) return { status: 'skip', reason: '无可替换的属性/事件/插槽表' }

  const primaryTag = `oas-${file.replace(/\.md$/, '')}`
  const tags = collectPageTags(blocks, primaryTag, MANIFEST)
  if (tags.length === 0) return { status: 'skip', reason: `无法归属 tag（primary ${primaryTag} 不在 manifest）` }

  const generated = buildGenerated(tags, lang)
  const sectionOut = rewriteSection(sectionLines, tags, generated, lang)

  // 组装新文件
  const newLines = [...lines.slice(0, apiIdx + 1), '', ...sectionOut]
  if (endIdx < lines.length) newLines.push('', ...lines.slice(endIdx))
  const newText = newLines.join('\n').replace(/\n+$/, '') + '\n'

  if (newText === text) return { status: 'nochange' }
  return {
    status: 'changed',
    newText,
    oldSection: sectionLines.join('\n'),
    newSection: sectionOut.join('\n'),
  }
}

// ---------- 行级 diff（LCS，仅统计 +/-） ----------
function diffStats(oldLines, newLines) {
  const a = oldLines.split('\n')
  const b = newLines.split('\n')
  const n = a.length
  const m = b.length
  // DP 求 LCS 长度矩阵（n,m 数百级别，O(n*m) 可接受）
  const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])
    }
  }
  return { add: m - dp[0][0], del: n - dp[0][0] }
}

function sourceHasWip(sourceFile) {
  try {
    execSync(`git diff --quiet HEAD -- "${sourceFile}"`, { stdio: 'ignore', cwd: ROOT })
    return false
  } catch {
    return true
  }
}

// ---------- 主流程 ----------
function main() {
  const stats = { changed: 0, skip: [], diffs: [] }
  const changedFiles = []

  for (const lang of ['zh', 'en']) {
    const dir = lang === 'zh' ? ZH_DIR : EN_DIR
    const files = readdirSync(dir)
      .filter((f) => f.endsWith('.md'))
      .sort()
    for (const file of files) {
      const rel = `${lang === 'zh' ? 'components' : 'en/components'}/${file}`
      const primaryTag = `oas-${file.replace(/\.md$/, '')}`
      // check 模式：组件源码有在途 WIP（未提交改动）→ 跳过该页 md 校验（它不属于本次发布，提交时再重生成）
      const srcFile = MANIFEST[primaryTag]?.sourceFile
      if (MODE === 'check' && typeof srcFile === 'string' && sourceHasWip(srcFile)) {
        stats.skip.push(`${rel}（组件源码有在途 WIP，跳过）`)
        continue
      }
      const res = processPage(file, lang)
      if (res.status === 'changed') {
        stats.changed++
        const diff = diffStats(res.oldSection, res.newSection)
        stats.diffs.push({ file: rel, ...diff })
        changedFiles.push({ lang, file, text: res.newText })
      } else if (res.status === 'skip') {
        stats.skip.push(`${rel}（${res.reason}）`)
      }
      // nochange 不记录
    }
  }

  const missingList = [...missingDesc].sort()
  const blindList = [...blindSpots].sort()

  // ---------- 输出报告 ----------
  const line = '─'.repeat(72)
  if (MODE === 'dry') {
    console.log(`[api:gen --dry] 计划改动 ${stats.changed} 页，跳过 ${stats.skip.length} 页（不写文件）`)
  } else if (MODE === 'check') {
    console.log(`[api:gen --check] 生成内容与现有文件比对：${stats.changed} 页有漂移`)
  } else {
    console.log(`[api:gen] 已改写 ${stats.changed} 页，跳过 ${stats.skip.length} 页`)
  }

  console.log(line)
  console.log('--- 每页 diff（新增/删除） ---')
  for (const d of stats.diffs) {
    console.log(`  +${String(d.add).padStart(4)} -${String(d.del).padStart(4)}  ${d.file}`)
  }
  if (!stats.diffs.length) console.log('  （无）')

  console.log(line)
  console.log(`--- 说明缺失清单（${missingList.length} 条，渲染为 —） ---`)
  if (missingList.length) {
    for (const m of missingList) console.log(`  - ${m}`)
  } else {
    console.log('  （无）')
  }

  if (blindList.length) {
    console.log(line)
    console.log(`--- 语料行但 manifest 缺失（${blindList.length} 条，扫描盲区，行已保留需人工核对） ---`)
    for (const b of blindList) console.log(`  - ${b}`)
  }

  console.log(line)
  console.log(`--- 整页跳过清单（${stats.skip.length} 页） ---`)
  if (stats.skip.length) {
    for (const s of stats.skip) console.log(`  - ${s}`)
  } else {
    console.log('  （无）')
  }

  // ---------- 实写 / check 退出 ----------
  if (WRITE_MISSING) {
    writeMissingDescriptions()
    return
  }
  if (MODE === 'write') {
    for (const c of changedFiles) {
      const path = join(c.lang === 'zh' ? ZH_DIR : EN_DIR, c.file)
      writeFileSync(path, c.text, 'utf8')
    }
    console.log(`=> 已写入 ${stats.changed} 个文件（${relative(ROOT, ZH_DIR)} / ${relative(ROOT, EN_DIR)}）`)
  } else if (MODE === 'check') {
    // WIP 跳过页显著汇总：这些页的双向缺口本次未检，不能以「全绿」推断它们也通过
    const wipSkipped = stats.skip.filter((s) => s.includes('在途 WIP'))
    if (wipSkipped.length) {
      console.error(`\n⚠ ${wipSkipped.length} 页因组件源码在途 WIP 被跳过校验（这些页的双向缺口本次未检）：`)
      for (const s of wipSkipped) console.error(`  - ${s}`)
    }
    const problems = []
    if (stats.changed > 0) {
      problems.push(
        `- 漂移：${stats.changed} 个 md 与生成内容不一致（上方 diff 列表）→ 跑 \`node scripts/api-docs/gen.mjs\` 重写`,
      )
    }
    if (missingList.length) {
      problems.push(
        `- 正向缺口 ${missingList.length} 条：manifest 有条目而语料无说明（上方清单）→ 补 \`docs/api-descriptions.{zh,en}.json\` 对应键，或跑 \`--write-missing\` 生成 TODO 占位`,
      )
    }
    if (blindList.length) {
      problems.push(
        `- 反向缺口 ${blindList.length} 条：语料有行而 manifest 无条目（上方清单）→ 核对键名/源码扫描边界；若是误留的失效行，删语料行并记 CHANGELOG`,
      )
    }
    if (problems.length) {
      console.error(`\n[api:gen --check] 双向 0 门禁未过（${problems.length} 类问题）：`)
      for (const p of problems) console.error(p)
      process.exit(1)
    }
    console.log('[api:gen --check] 双向 0（说明缺失 0 / 语料未匹配 0），全部文件与生成内容一致 ✅')
  }
}

// ---------- --write-missing：把缺失键以 TODO 占位写进语料 ----------
// 只处理正向缺口（说明缺失）；反向盲区可能是误留键，不盲目固化，仍需人工核对。
function writeMissingDescriptions() {
  const langs = [
    ['zh', DESC_ZH_PATH, DESC_ZH],
    ['en', DESC_EN_PATH, DESC_EN],
  ]
  let total = 0
  for (const entry of [...missingDesc].sort()) {
    const dot = entry.indexOf('.')
    const colon = entry.indexOf(': ')
    const tag = entry.slice(0, dot)
    const group = entry.slice(dot + 1, colon)
    // slots 默认插槽的展示名还原为键 ''
    const name = group === 'slots' && entry.slice(colon + 2) === '(默认)' ? '' : entry.slice(colon + 2)
    for (const [, , data] of langs) {
      if (!data[tag]) data[tag] = { attrs: {}, events: {}, slots: {} }
      const t = data[tag]
      if (!t[group]) t[group] = {}
      if (!(name in t[group])) {
        t[group][name] = 'TODO'
        total++
      }
    }
  }
  for (const [, path, data] of langs) {
    writeFileSync(path, JSON.stringify(data, null, 2) + '\n', 'utf8')
  }
  console.log(`[api:gen --write-missing] 已写入 ${total} 条 TODO 占位（zh + en，键已齐、文案待替换）`)
}

// ---------- 入口 ----------
if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  main()
}

export {
  processPage,
  diffStats,
  buildGenerated,
  buildTagSection,
  formatState,
  renderAntiPatterns,
  renderAccessibilityMatrix,
  rewriteSection,
  tagRows,
}
