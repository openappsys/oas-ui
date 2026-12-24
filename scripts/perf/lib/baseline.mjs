/**
 * 性能基线共享助手：docs/perf-baseline.json 的读写与格式化工具。
 *
 * - size.mjs / render-bench.mjs 各自写入自己的 section，互不覆盖
 *   （load → merge → save），因此可以先后独立运行刷新。
 * - docs/perf-baseline.json 是生成物（基准数据 + 断言结果），
 *   对比口径与对照见 docs/perf-baseline.md。
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'

export const ROOT = resolve(import.meta.dirname, '../../..')
export const BASELINE_PATH = resolve(ROOT, 'docs/perf-baseline.json')

// 仓库 biome 的 JSON 口径：纯量数组放得下 120 列就并单行（fileList 单元素即单行），
// 放不下才展开——手写序列化对不齐这个判定边界（前缀键宽参与算列），落盘统一经
// biome stdin 格式化（与 scripts/i18n/gen-slices.mjs 同模式），保证与 `pnpm format`
// 后产物逐字节一致：刷新基线后 format:check 直接绿、复跑幂等。
const BIOME_BIN = join(ROOT, 'node_modules', '@biomejs', 'biome', 'bin', 'biome')

/** 经 biome 格式化（stdin-file-path 指向真实路径以套用仓库 biome.json 配置），失败即抛 */
function biomeFormat(content) {
  const res = spawnSync(process.execPath, [BIOME_BIN, 'format', `--stdin-file-path=${BASELINE_PATH}`], {
    input: content,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
    cwd: ROOT,
  })
  if (res.status !== 0 || typeof res.stdout !== 'string') {
    throw new Error(`[perf] 基线 biome 格式化失败：${res.stderr || res.status}`)
  }
  return res.stdout
}

/** 读取现有基线（文件不存在则空对象），供 merge 后写回 */
export function loadBaseline() {
  try {
    return JSON.parse(readFileSync(BASELINE_PATH, 'utf8'))
  } catch {
    return {}
  }
}

/** 写回基线（保持已有 section 不动，仅替换传入的 section；落盘为 biome 格式化形态） */
export function saveBaseline(next) {
  mkdirSync(dirname(BASELINE_PATH), { recursive: true })
  // 入参必须先 2 空格 pretty 打印再交给 biome：直接喂单行 JSON 时 biome 会把小对象内联压行，
  // 与库内既有基线形态漂移（大面积风格 diff）；pretty 输入 + biome 格式化 = 与已提交文件逐字节一致。
  writeFileSync(BASELINE_PATH, biomeFormat(JSON.stringify(next, null, 2)))
}

/** 合并某个 section（如 size / render）进基线文件 */
export function writeSection(key, value) {
  const baseline = loadBaseline()
  baseline[key] = value
  saveBaseline(baseline)
}

/** 本地日期 YYYY-MM-DD（基线时间戳用本地日，避免 UTC 跨日偏差） */
export function today() {
  const d = new Date()
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${mm}-${dd}`
}

/** 字节 → KB 文本（保留 1 位小数） */
export function fmtKB(bytes) {
  return `${(bytes / 1024).toFixed(1)} KB`
}

/** 字节 → MB 文本（保留 2 位小数） */
export function fmtMB(bytes) {
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`
}

/** 字节 → 人类可读（自动选 KB/MB） */
export function fmtBytes(bytes) {
  return bytes >= 1024 * 1024 ? fmtMB(bytes) : fmtKB(bytes)
}
