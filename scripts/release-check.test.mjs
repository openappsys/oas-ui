/**
 * Release 同 SHA 质量门禁的自测（node:test，无第三方依赖）。
 *
 * 证明的不是「读一遍真仓库恰好一致」，而是判定行为本身：
 * - `release-gate.mjs` 纯函数：同 SHA 完整 CI 绿放行；其他 SHA / pending / failure /
 *   cancelled / 空结果 / 非 CI workflow / 异仓库 head 一律 fail closed；
 * - `release-check.mjs` CLI（可控 fixture git 仓库 + 子进程跑真实脚本）：
 *   CI 严格模式（`--require-tag-head`）下 lightweight/annotated tag 均正确解引用、
 *   tag 验证后移动阻断、HEAD ≠ GITHUB_SHA 阻断、tag 缺失阻断；
 *   本地模式保持原 warning 兼容（tag ≠ HEAD 不拦截）；版本 / CHANGELOG / 非 semver 阻断；
 *   `--verify-ci` 以假 gh 可执行文件（PATH 注入）做集成 mock：成功 JSON 放行、
 *   workflow_runs 形状异常 fail closed、gh 缺失 fail closed；
 * - `.github/workflows/release.yml` 静态断言：verify-quality → publish 依赖、
 *   checkout 固定验证 SHA + 完整历史、严格 release:check 先于 build/api:check/发布、
 *   两 job 权限各自最小（verify 不给 publish 额外权限）、两 job 均带 server_url 守卫（Gitea 整体跳过）。
 *
 * 运行：`node --test scripts/release-check.test.mjs`（已接入 `pnpm release:check:test`）。
 */
import assert from 'node:assert/strict'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { after, test } from 'node:test'
import http from 'node:http'
import { normalizeGiteaRun } from './release-gate.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SCRIPT = join(ROOT, 'scripts', 'release-check.mjs')
const RELEASE_YML = join(ROOT, '.github', 'workflows', 'release.yml')

// ---------- fixture：可控 git 仓库（临时目录，after 统一清理） ----------

const FIXTURE_VERSION = '2.6.5'
const MAIN_PACKAGES = ['core', 'icons', 'theme', 'i18n', 'ssr', 'ui']
const createdDirs = []

function git(dir, ...args) {
  return execFileSync('git', args, { cwd: dir, encoding: 'utf8' })
}

const revParse = (dir, ref) => git(dir, 'rev-parse', ref).trim()

function writeRepoFiles(dir, { version = FIXTURE_VERSION, changelog = true } = {}) {
  for (const p of [...MAIN_PACKAGES, 'next', 'nuxt']) {
    mkdirSync(join(dir, 'packages', p), { recursive: true })
    writeFileSync(join(dir, 'packages', p, 'package.json'), JSON.stringify({ name: `@oas-ui/${p}`, version }))
  }
  writeFileSync(
    join(dir, 'CHANGELOG.md'),
    changelog ? `# Changelog\n\n## [${FIXTURE_VERSION}] - 2026-10-28\n\n### 修复\n\n- x\n` : '# Changelog\n',
  )
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'oas-ui', private: true }))
  // 定版文档同步检查（release-check.mjs 第 3.5 步）的 fixture：ROADMAP / PRD / deprecations.json
  // 三件齐全且口径 = 目标版本——否则既有用例会被新检查全红
  mkdirSync(join(dir, 'docs'), { recursive: true })
  writeFileSync(join(dir, 'docs', 'ROADMAP.md'), `# Roadmap\n\n## v${version}（2026-01-01 发布）\n\n- x\n`)
  writeFileSync(join(dir, 'docs', 'PRD.md'), `# PRD\n\n## v${version}：示例批次\n\n- x\n`)
  writeFileSync(join(dir, 'docs', 'deprecations.json'), JSON.stringify({ schemaVersion: 1, currentVersion: version }))
}

function initRepo(opts = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'release-check-fixture-'))
  createdDirs.push(dir)
  git(dir, 'init', '-q', '-b', 'main')
  git(dir, 'config', 'user.email', 'fixture@example.com')
  git(dir, 'config', 'user.name', 'fixture')
  writeRepoFiles(dir, opts)
  git(dir, 'add', '-A')
  git(dir, 'commit', '-q', '-m', 'a')
  return dir
}

function commitMore(dir) {
  writeFileSync(join(dir, 'extra.txt'), 'b\n')
  git(dir, 'add', '-A')
  git(dir, 'commit', '-q', '-m', 'b')
}

/** 子进程跑真实脚本，捕获退出码与输出（绝不改真实仓库：cwd 恒为 fixture；spawnSync 同时拿 stdout/stderr）。
 * 默认剥离 GITHUB_SHA / GITHUB_REPOSITORY、Gitea 判定的三个信号变量（GITEA_ACTIONS /
 * GITHUB_SERVER_URL / GITHUB_API_URL），以及 runner 额外注入的 API base 与令牌变量
 * （GITEA_API_URL / GITEA_TOKEN / GITHUB_TOKEN）：GitHub Actions 与 Gitea runner 会向所有步骤注入它们，
 * 泄漏进 fixture 子进程会让「应落哪个分支」等用例随宿主环境漂移，或让夹具走真实网络 / 鉴权分支
 * （显式传值的用例经 env 叠加不受影响）。 */
function scriptEnv(env = {}) {
  const inherited = { ...process.env }
  for (const k of [
    'GITHUB_SHA',
    'GITHUB_REPOSITORY',
    'GITEA_ACTIONS',
    'GITHUB_SERVER_URL',
    'GITHUB_API_URL',
    'GITEA_API_URL',
    'GITEA_TOKEN',
    'GITHUB_TOKEN',
  ]) {
    delete inherited[k]
  }
  return { ...inherited, ...env }
}

function runScript(args, { dir, env = {} } = {}) {
  const r = spawnSync(process.execPath, [SCRIPT, ...args], {
    cwd: dir ?? ROOT,
    env: scriptEnv(env),
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  return { status: r.status ?? 1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' }
}

/**
 * 异步版（本地 HTTP mock 专用）：mock server 跑在测试进程里，spawnSync 会阻塞事件循环
 * → 子进程的 fetch 永远等不到响应（实测 30s 超时假失败）。必须让出事件循环。
 */
function runScriptAsync(args, { dir, env = {} } = {}) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [SCRIPT, ...args], {
      cwd: dir ?? ROOT,
      env: scriptEnv(env),
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (d) => (stdout += String(d)))
    child.stderr.on('data', (d) => (stderr += String(d)))
    child.on('close', (code) => resolve({ status: code ?? 1, stdout, stderr }))
  })
}

after(() => {
  for (const d of createdDirs) rmSync(d, { recursive: true, force: true })
})

// ---------- release-gate.mjs：CI run 判定矩阵（纯函数，fixture 注入） ----------

const REPO = 'oas-ui/oas-ui'
const WORKFLOW = '.github/workflows/ci.yml'
const SHA = 'a'.repeat(40)
const SHA_OTHER = 'b'.repeat(40)

/** 一条「同仓库 + 目标 SHA + ci.yml + completed+success」的标准绿 run */
const greenRun = (over = {}) => ({
  id: 7,
  name: 'CI',
  event: 'push',
  path: WORKFLOW,
  head_sha: SHA,
  head_repository: { full_name: REPO },
  status: 'completed',
  conclusion: 'success',
  run_number: 3,
  html_url: `https://github.com/${REPO}/actions/runs/7`,
  ...over,
})

const loadGate = () => import('./release-gate.mjs')

test('同仓库同 SHA 的 ci.yml completed+success run → 放行并给出 run 引用', async () => {
  const { evaluateCiRuns } = await loadGate()
  const r = evaluateCiRuns({ runs: [greenRun()], sha: SHA, repo: REPO })
  assert.equal(r.ok, true)
  assert.equal(r.run.id, 7)
})

test('pending / in_progress / queued（未 completed）→ fail closed', async () => {
  const { evaluateCiRuns } = await loadGate()
  for (const status of ['pending', 'in_progress', 'queued', 'requested', 'waiting']) {
    const r = evaluateCiRuns({ runs: [greenRun({ status, conclusion: null })], sha: SHA, repo: REPO })
    assert.equal(r.ok, false, `status=${status} 不应放行`)
    assert.ok(r.reasons.join('\n').includes('completed+success'), `status=${status} 的原因应说明未 completed`)
  }
})

test('completed 但 failure / cancelled / timed_out → fail closed', async () => {
  const { evaluateCiRuns } = await loadGate()
  for (const conclusion of ['failure', 'cancelled', 'timed_out']) {
    const r = evaluateCiRuns({ runs: [greenRun({ conclusion })], sha: SHA, repo: REPO })
    assert.equal(r.ok, false, `conclusion=${conclusion} 不应放行`)
    assert.ok(r.reasons.join('\n').includes(conclusion))
  }
})

test('空结果 / 非数组 → fail closed（查不到证据不放行）', async () => {
  const { evaluateCiRuns } = await loadGate()
  for (const runs of [[], undefined, null, 'nope']) {
    const r = evaluateCiRuns({ runs, sha: SHA, repo: REPO })
    assert.equal(r.ok, false)
    assert.ok(r.reasons.join('\n').includes('空'))
  }
})

test('其他 workflow（release.yml / deploy）的成功 run 不算完整 CI → fail closed', async () => {
  const { evaluateCiRuns } = await loadGate()
  const r = evaluateCiRuns({
    runs: [greenRun({ path: '.github/workflows/release.yml' }), greenRun({ path: '.github/workflows/deploy.yml' })],
    sha: SHA,
    repo: REPO,
  })
  assert.equal(r.ok, false)
  assert.ok(r.reasons.join('\n').includes(WORKFLOW))
})

test('其他 SHA 的成功 run（tag 验证后指向了没跑过 CI 的提交）→ fail closed', async () => {
  const { evaluateCiRuns } = await loadGate()
  const r = evaluateCiRuns({ runs: [greenRun({ head_sha: SHA_OTHER })], sha: SHA, repo: REPO })
  assert.equal(r.ok, false)
  assert.ok(r.reasons.join('\n').includes(SHA_OTHER.slice(0, 8)))
})

test('异仓库 head（fork 的 run）→ fail closed', async () => {
  const { evaluateCiRuns } = await loadGate()
  const r = evaluateCiRuns({
    runs: [greenRun({ head_repository: { full_name: 'forker/oas-ui' } })],
    sha: SHA,
    repo: REPO,
  })
  assert.equal(r.ok, false)
})

test('release:check 的版本解析：v 前缀可带可不带；非 x.y.z（含 prerelease/短版本/文本）一律拒绝', async () => {
  const { parseReleaseVersion } = await loadGate()
  assert.equal(parseReleaseVersion('v2.6.5'), '2.6.5')
  assert.equal(parseReleaseVersion('2.6.5'), '2.6.5')
  for (const bad of ['2.6', 'abc', '2.6.5-beta.1', 'v', '', 'v2.6.5.1', null, undefined]) {
    assert.equal(parseReleaseVersion(bad), null, `${String(bad)} 应拒绝`)
  }
})

// ---------- release-check.mjs CLI：严格 tag=HEAD 模式与本地兼容（fixture 仓库 + 子进程） ----------

test('CI 严格模式：lightweight tag 指向验证 SHA（GITHUB_SHA）→ 放行', () => {
  const dir = initRepo()
  commitMore(dir)
  const head = revParse(dir, 'HEAD')
  git(dir, 'tag', `v${FIXTURE_VERSION}`)
  const r = runScript([FIXTURE_VERSION, '--require-tag-head'], { dir, env: { GITHUB_SHA: head } })
  assert.equal(r.status, 0, `应放行：\n${r.stderr}`)
  assert.match(r.stdout, /通过/)
  assert.match(r.stdout, /指向验证/)
})

test('CI 严格模式：annotated tag 正确解引用到同一提交 → 放行', () => {
  const dir = initRepo()
  commitMore(dir)
  const head = revParse(dir, 'HEAD')
  git(dir, 'tag', '-a', `v${FIXTURE_VERSION}`, '-m', `v${FIXTURE_VERSION}`)
  const r = runScript([FIXTURE_VERSION, '--require-tag-head'], { dir, env: { GITHUB_SHA: head } })
  assert.equal(r.status, 0, `annotated tag 应解引用放行：\n${r.stderr}`)
  assert.match(r.stdout, /通过/)
})

test('CI 严格模式：tag 验证后移动到其他提交 → 阻断；本地模式保持原 warning 兼容', () => {
  const dir = initRepo()
  commitMore(dir)
  git(dir, 'tag', `v${FIXTURE_VERSION}`)
  assert.equal(runScript([FIXTURE_VERSION, '--require-tag-head'], { dir }).status, 0, '移动前应放行')
  // 验证后把 tag 移到第一个提交（旧提交，未跑过该 release 的任何验证）
  const first = revParse(dir, 'HEAD~1')
  git(dir, 'tag', '-f', `v${FIXTURE_VERSION}`, first)
  const strict = runScript([FIXTURE_VERSION, '--require-tag-head'], { dir })
  assert.notEqual(strict.status, 0, '严格模式必须阻断被移动过的 tag')
  assert.match(strict.stderr, /tag v2\.6\.5/)
  assert.match(strict.stderr, /HEAD/)
  // 本地模式（无 flag）兼容原行为：仅警告、不拦截
  const local = runScript([FIXTURE_VERSION], { dir })
  assert.equal(local.status, 0, '本地模式不应被 tag≠HEAD 阻断（原 warning 语义）')
  assert.match(local.stderr, /⚠/)
  assert.match(local.stderr, /非 HEAD/)
})

test('CI 严格模式：HEAD ≠ GITHUB_SHA（checkout 未固定在验证 SHA）→ 阻断', () => {
  const dir = initRepo()
  commitMore(dir)
  git(dir, 'tag', `v${FIXTURE_VERSION}`)
  const r = runScript([FIXTURE_VERSION, '--require-tag-head'], { dir, env: { GITHUB_SHA: SHA_OTHER } })
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /GITHUB_SHA/)
})

test('CI 严格模式：tag 不存在 → fail closed；本地打 tag 前流程不受影响', () => {
  const dir = initRepo()
  const strict = runScript([FIXTURE_VERSION, '--require-tag-head'], { dir })
  assert.notEqual(strict.status, 0, 'CI 严格模式下 tag 必须已存在')
  assert.match(strict.stderr, /不存在/)
  const local = runScript([FIXTURE_VERSION], { dir })
  assert.equal(local.status, 0, '本地「打 tag 前跑 release:check」的旧流程必须继续可用')
})

test('发布包版本与目标不一致 → 阻断（两种模式一致）', () => {
  const dir = initRepo()
  for (const args of [[FIXTURE_VERSION], [FIXTURE_VERSION, '--require-tag-head']]) {
    const r = runScript(['2.6.4', ...args.slice(1)], { dir })
    assert.notEqual(r.status, 0, `目标 2.6.4 ≠ 包版本 ${FIXTURE_VERSION} 应阻断`)
    assert.match(r.stderr, /≠ 目标/)
  }
})

test('CHANGELOG 缺目标段 → 阻断', () => {
  const dir = initRepo({ changelog: false })
  const r = runScript([FIXTURE_VERSION], { dir })
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /CHANGELOG/)
})

// ---------- 定版文档同步检查（docs 三件：ROADMAP / PRD / deprecations.json） ----------

test('定版检查：docs 三件齐全 → 通过（全部既有用例因此补上 docs fixture）', () => {
  const dir = initRepo()
  const r = runScript([FIXTURE_VERSION], { dir })
  assert.equal(r.status, 0, `docs 三件齐全且口径一致应放行：\n${r.stderr}`)
})

test('定版检查：ROADMAP 残留「未发布」→ 阻断并给出行号与定版提示', () => {
  const dir = initRepo()
  writeFileSync(
    join(dir, 'docs', 'ROADMAP.md'),
    `# Roadmap\n\n## v${FIXTURE_VERSION}（2026-01-01 发布）\n\n| x | （未发布） |\n| y | （未发布） |\n`,
  )
  const r = runScript([FIXTURE_VERSION], { dir })
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /ROADMAP\.md 残留 2 处「未发布」/)
  assert.match(r.stderr, /ROADMAP\.md:5/, '应给出第一处残留的行号')
  assert.match(r.stderr, /v2\.6\.5/, '应提示同步为 v<版本>')
})

test('定版检查：PRD 缺版本二级标题 → 阻断', () => {
  const dir = initRepo()
  writeFileSync(join(dir, 'docs', 'PRD.md'), '# PRD\n\n## 其他版本段\n\n- x\n')
  const r = runScript([FIXTURE_VERSION], { dir })
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /PRD\.md 缺「## v2\.6\.5」二级标题/)
})

test('定版检查：deprecations.json currentVersion 不符 / JSON 损坏 → 阻断', () => {
  const dir = initRepo()
  writeFileSync(join(dir, 'docs', 'deprecations.json'), JSON.stringify({ currentVersion: '2.6.4' }))
  const r = runScript([FIXTURE_VERSION], { dir })
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /currentVersion（2\.6\.4）≠ 目标 2\.6\.5/)

  const dir2 = initRepo()
  writeFileSync(join(dir2, 'docs', 'deprecations.json'), '{oops')
  const r2 = runScript([FIXTURE_VERSION], { dir: dir2 })
  assert.notEqual(r2.status, 0)
  assert.match(r2.stderr, /deprecations\.json 缺失或 JSON 损坏/)
})

test('定版检查：docs 文件缺失 → fail closed', () => {
  const dir = initRepo()
  rmSync(join(dir, 'docs', 'ROADMAP.md'))
  const r = runScript([FIXTURE_VERSION], { dir })
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /docs\/ROADMAP\.md 缺失/)
})

test('定版检查：目标版本标题为「计划」态 → 阻断；已发布/日期/批次态 → 放行', () => {
  const dir = initRepo()
  writeFileSync(join(dir, 'docs', 'ROADMAP.md'), `# Roadmap\n\n## v${FIXTURE_VERSION}（计划）\n\n- x\n`)
  const r = runScript([FIXTURE_VERSION], { dir })
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /计划态/)
  assert.match(r.stderr, /ROADMAP\.md:3/, '应给出计划态标题的行号')

  for (const okHeading of [`## v${FIXTURE_VERSION}（已发布）`, `## v${FIXTURE_VERSION}（2026-10-31 发布）`]) {
    const d = initRepo()
    writeFileSync(join(d, 'docs', 'ROADMAP.md'), `# Roadmap\n\n${okHeading}\n\n- x\n`)
    const rr = runScript([FIXTURE_VERSION], { dir: d })
    assert.equal(rr.status, 0, `标题「${okHeading}」应放行：\n${rr.stderr}`)
  }
})

// ---------- --ref <committish>：核 tag 树而非工作树（v2.6.5 事故形态的核心拦截） ----------

test('--ref 核心：磁盘已定版 + tag 树残留「未发布」→ --ref tag 提交必须失败且原因是「未发布」', () => {
  const dir = initRepo() // 树 A：定版
  // 树 B：ROADMAP 残留「未发布」（v2.6.5 实发事故形态），tag 打在这棵树
  writeFileSync(
    join(dir, 'docs', 'ROADMAP.md'),
    `# Roadmap\n\n## v${FIXTURE_VERSION}（2026-01-01 发布）\n\n| x | （未发布） |\n`,
  )
  git(dir, 'add', '-A')
  git(dir, 'commit', '-q', '-m', 'dirty-docs')
  git(dir, 'tag', `v${FIXTURE_VERSION}`)
  // 树 C：磁盘恢复定版（工作树干净、口径正确）
  writeFileSync(join(dir, 'docs', 'ROADMAP.md'), `# Roadmap\n\n## v${FIXTURE_VERSION}（2026-01-01 发布）\n\n- x\n`)
  git(dir, 'add', '-A')
  git(dir, 'commit', '-q', '-m', 'fixup-docs')

  // 对照：磁盘模式只看工作树 → 放行（这正是钩子必须用 --ref 的原因）
  const disk = runScript([FIXTURE_VERSION], { dir })
  assert.equal(disk.status, 0, `磁盘已定版应放行：\n${disk.stderr}`)
  // 核心：--ref tag 提交 → 核 tag 树 → 必须拦下，且失败原因是「未发布」
  const tagTree = revParse(dir, `v${FIXTURE_VERSION}^{commit}`)
  const r = runScript([FIXTURE_VERSION, '--ref', tagTree], { dir })
  assert.notEqual(r.status, 0, '--ref 核 tag 树必须拦下残留「未发布」')
  assert.match(r.stderr, /未发布/)
  assert.match(r.stderr, /ROADMAP\.md/)
})

test('--ref：tag 树干净 → 放行（磁盘推进到新提交不影响 ref 树核对）', () => {
  const dir = initRepo()
  git(dir, 'tag', `v${FIXTURE_VERSION}`) // tag 打在定版树 A
  commitMore(dir) // 磁盘推进到 B（与本 release 无关的新工作）
  const r = runScript([FIXTURE_VERSION, '--ref', revParse(dir, `v${FIXTURE_VERSION}^{commit}`)], { dir })
  assert.equal(r.status, 0, `tag 树干净应放行：\n${r.stderr}`)
})

test('--ref 与 tag 指向不一致 → 失败（防「核 A 树、推 B tag」）', () => {
  const dir = initRepo() // A
  commitMore(dir) // B
  git(dir, 'tag', `v${FIXTURE_VERSION}`) // tag 打在 B
  const r = runScript([FIXTURE_VERSION, '--ref', revParse(dir, 'HEAD~1')], { dir }) // ref = A ≠ tag B
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /≠ --ref/)
})

test('--ref：非法 ref / 值缺失 / 形状非法 → fail closed', () => {
  const dir = initRepo()
  const missing = runScript([FIXTURE_VERSION, '--ref', 'no-such-ref'], { dir })
  assert.notEqual(missing.status, 0)
  assert.match(missing.stderr, /无法解析为提交/)
  const shape = runScript([FIXTURE_VERSION, '--ref', 'bad sha'], { dir })
  assert.notEqual(shape.status, 0)
  assert.match(shape.stderr, /形状非法/)
  const noValue = runScript([FIXTURE_VERSION, '--ref'], { dir })
  assert.notEqual(noValue.status, 0)
  assert.match(noValue.stderr, /需要一个 committish/)
})

test('--ref：ref 树缺文件（docs/deprecations.json 被删）→ fail closed', () => {
  const dir = initRepo()
  git(dir, 'rm', '-q', 'docs/deprecations.json')
  git(dir, 'commit', '-q', '-m', 'rm-deprecations')
  const r = runScript([FIXTURE_VERSION, '--ref', 'HEAD'], { dir })
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /deprecations\.json 缺失或 JSON 损坏/)
})

test('非 semver 版本直接失败（含 prerelease / 短版本 / 任意文本），并给出明确原因', () => {
  const dir = initRepo()
  for (const bad of ['2.6', 'abc', '2.6.5-beta.1', 'v2.6.5-extra']) {
    const r = runScript([bad], { dir })
    assert.notEqual(r.status, 0, `非 x.y.z 目标「${bad}」应直接失败`)
    assert.match(r.stderr, /不是合法的 x\.y\.z 目标版本/, `「${bad}」应有明确拒绝原因，而非只打印用法`)
  }
})

// ---------- 适配层（next/nuxt）「有源码改动未 bump」硬拦与 --ref 树读取 ----------

function setPkgVersion(dir, pkg, version) {
  const file = join(dir, 'packages', pkg, 'package.json')
  const j = JSON.parse(readFileSync(file, 'utf8'))
  writeFileSync(file, JSON.stringify({ ...j, version }))
}

function writePkgFile(dir, pkg, rel, content) {
  const file = join(dir, 'packages', pkg, rel)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, content)
}

/** 造「基线 release tag v2.6.4（nuxt 2.4.3 / next 2.4.2）」仓库；主包与定版文档已是 2.6.5 就绪态 */
function initAdapterBaseline() {
  const dir = initRepo()
  setPkgVersion(dir, 'nuxt', '2.4.3')
  setPkgVersion(dir, 'next', '2.4.2')
  git(dir, 'add', '-A')
  git(dir, 'commit', '-q', '-m', 'baseline adapters')
  git(dir, 'tag', 'v2.6.4')
  return dir
}

function commitAll(dir, message) {
  git(dir, 'add', '-A')
  git(dir, 'commit', '-q', '-m', message)
}

test('适配层硬拦：源码改动未 bump → exit 1（非警告）；bump 后放行且逐适配层判定不误伤', () => {
  const dir = initAdapterBaseline()
  writePkgFile(dir, 'nuxt', 'src/module.ts', 'export const x = 1\n')
  commitAll(dir, 'nuxt source change')

  const stale = runScript([FIXTURE_VERSION], { dir })
  assert.equal(stale.status, 1, `适配层未 bump 必须硬拦 exit 1：\n${stale.stderr}`)
  assert.match(stale.stderr, /适配层自 v2\.6\.4 以来有改动但版本未 bump：nuxt/)
  assert.doesNotMatch(stale.stderr, /未 bump：[^\n]*next/, 'next 未改动不得误报')
  assert.doesNotMatch(stale.stderr, /⚠ \[release-check\] 适配层/, '不得再停留在 warn 通道')
  assert.match(stale.stderr, /禁止打 tag\/发布/)
  assert.doesNotMatch(stale.stdout, /通过/, '硬拦时不得打印通过')

  setPkgVersion(dir, 'nuxt', '2.4.4')
  commitAll(dir, 'bump nuxt')
  const bumped = runScript([FIXTURE_VERSION], { dir })
  assert.equal(bumped.status, 0, `bump 后应放行：\n${bumped.stderr}`)
  assert.match(bumped.stdout, /通过/)
})

test('适配层既有排除口径保留：仅 *.test.ts 改动未 bump 不触发', () => {
  const dir = initAdapterBaseline()
  writePkgFile(dir, 'nuxt', 'src/module.test.ts', 'test only\n')
  commitAll(dir, 'nuxt test only change')
  const r = runScript([FIXTURE_VERSION], { dir })
  assert.equal(r.status, 0, `仅测试文件改动不应拦：\n${r.stderr}`)
})

test('适配层硬拦不被前序失败提前 exit 掩盖：主检查已失败仍报告适配层原因', () => {
  const dir = initAdapterBaseline()
  writePkgFile(dir, 'nuxt', 'src/ssr.ts', 'export const y = 2\n')
  commitAll(dir, 'nuxt source change')
  writeFileSync(join(dir, 'CHANGELOG.md'), '# Changelog\n')
  const r = runScript([FIXTURE_VERSION], { dir })
  assert.equal(r.status, 1)
  assert.match(r.stderr, /CHANGELOG\.md 缺 \[2\.6\.5\] 段/, '前序失败原因仍应打印')
  assert.match(r.stderr, /适配层自 v2\.6\.4 以来有改动但版本未 bump：nuxt/, '适配层失败原因不得被提前 exit 吞掉')
})

test('适配层 --ref 读 tag 树 package.json：工作树未提交造假 bump 与 tag 后 HEAD 补 bump 均拦', () => {
  const dir = initAdapterBaseline()
  writePkgFile(dir, 'nuxt', 'src/module.ts', 'export const x = 1\n')
  commitAll(dir, 'nuxt source change')
  git(dir, 'tag', `v${FIXTURE_VERSION}`) // 目标 tag 打在未 bump 提交上
  const tagSha = revParse(dir, `v${FIXTURE_VERSION}^{commit}`)

  // 1) 工作树未提交造假 bump（磁盘 nuxt 已改 2.4.4，tag 树仍 2.4.3）
  setPkgVersion(dir, 'nuxt', '2.4.4')
  const dirty = runScript([FIXTURE_VERSION, '--ref', tagSha], { dir })
  assert.equal(dirty.status, 1, `--ref 不得读工作树 package.json：\n${dirty.stderr}`)
  assert.match(dirty.stderr, /适配层自 v2\.6\.4 以来有改动但版本未 bump：nuxt/)
  const diskOnly = runScript([FIXTURE_VERSION], { dir })
  assert.equal(diskOnly.status, 0, `对照：无 --ref 读工作树 2.4.4 应过适配层（tag≠HEAD 仅警告）：\n${diskOnly.stderr}`)

  // 2) bump 提交到 tag 之后的分支 HEAD，--ref tag 提交仍须拦 tag 树
  commitAll(dir, 'bump after tag')
  const afterTag = runScript([FIXTURE_VERSION, '--ref', tagSha], { dir })
  assert.equal(afterTag.status, 1, `--ref 不得读 HEAD 上后补的 bump：\n${afterTag.stderr}`)
  assert.match(afterTag.stderr, /未 bump：nuxt/)

  // 3) 反向：tag 树已 bump，工作树改回旧版本 → --ref 读 tag 树放行适配层
  const dir2 = initAdapterBaseline()
  writePkgFile(dir2, 'nuxt', 'src/module.ts', 'export const x = 1\n')
  setPkgVersion(dir2, 'nuxt', '2.4.4')
  commitAll(dir2, 'nuxt change with bump')
  git(dir2, 'tag', `v${FIXTURE_VERSION}`)
  const tagSha2 = revParse(dir2, `v${FIXTURE_VERSION}^{commit}`)
  setPkgVersion(dir2, 'nuxt', '2.4.3') // 工作树改回旧版本（不提交）
  const refOk = runScript([FIXTURE_VERSION, '--ref', tagSha2], { dir: dir2 })
  assert.equal(refOk.status, 0, `--ref 应读 tag 树的已 bump 版本而非工作树：\n${refOk.stderr}`)
})

test('适配层 --ref diff 终点为 ref 提交而非 HEAD：tag 之后分支上的未 bump 改动不误伤已打 tag', () => {
  const dir = initAdapterBaseline()
  commitMore(dir) // 基线 tag 与目标 tag 之间的非适配层提交，保证 v<目标>^ 可解析到 v2.6.4
  git(dir, 'tag', `v${FIXTURE_VERSION}`)
  const tagSha = revParse(dir, `v${FIXTURE_VERSION}^{commit}`)
  writePkgFile(dir, 'nuxt', 'src/after-tag.ts', 'export const z = 3\n')
  commitAll(dir, 'nuxt change after tag')

  const headCheck = runScript([FIXTURE_VERSION], { dir })
  assert.equal(headCheck.status, 1, '本地无 --ref 应核 HEAD：HEAD 有未 bump 改动须拦')
  assert.match(headCheck.stderr, /未 bump：nuxt/)

  const refCheck = runScript([FIXTURE_VERSION, '--ref', tagSha], { dir })
  assert.equal(refCheck.status, 0, `--ref 只核 ref 树范围（v2.6.4..ref），tag 后新工作不误伤：\n${refCheck.stderr}`)
})

// ---------- release-check.mjs CLI：--verify-ci 环境契约（fail closed） ----------

test('--verify-ci：缺 GITHUB_REPOSITORY / GITHUB_SHA → fail closed', () => {
  const dir = initRepo()
  const r = runScript(['--verify-ci'], { dir, env: { GITHUB_REPOSITORY: '', GITHUB_SHA: '' } })
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /GITHUB_REPOSITORY/)
})

test('--verify-ci：gh 不可用 → fail closed（查不到证据不放行）', () => {
  const dir = initRepo()
  const r = runScript(['--verify-ci'], {
    dir,
    env: { GITHUB_REPOSITORY: REPO, GITHUB_SHA: SHA, PATH: '' },
  })
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /gh/)
})

// ---------- release-check.mjs CLI：--verify-ci 假 gh 集成 mock（PATH 注入，覆盖 CLI 胶水） ----------

/**
 * 在临时目录写一个假 gh（Windows 走 gh.cmd——无 shell 的 spawn 在 Windows 只找 gh.exe，
 * 生产实现经 shell 解析 gh 以兼容 gh.cmd shim；POSIX 走带执行位的 sh 脚本）。
 * 假 gh 把收到的参数原样写入 gh-args.txt（供断言 URL 胶水），再输出 fixture.json。
 */
function writeFakeGh(binDir, fixtureObj) {
  writeFileSync(join(binDir, 'fixture.json'), JSON.stringify(fixtureObj))
  writeFileSync(
    join(binDir, 'gh.cmd'),
    ['@echo off', '(echo %*)>"%~dp0gh-args.txt"', 'type "%~dp0fixture.json"', ''].join('\r\n'),
  )
  const sh = [
    '#!/bin/sh',
    'printf \'%s\\n\' "$*" > "$(dirname "$0")/gh-args.txt"',
    'cat "$(dirname "$0")/fixture.json"',
    '',
  ].join('\n')
  writeFileSync(join(binDir, 'gh'), sh, { mode: 0o755 })
}

test('--verify-ci 集成：假 gh 返回同 SHA 完整 CI 绿 JSON → 放行，且查询 URL 带对 repo 与 SHA', () => {
  const dir = initRepo()
  const bin = mkdtempSync(join(tmpdir(), 'fake-gh-'))
  createdDirs.push(bin)
  writeFakeGh(bin, { workflow_runs: [greenRun()] })
  const r = runScript(['--verify-ci'], {
    dir,
    env: {
      GITHUB_REPOSITORY: REPO,
      GITHUB_SHA: SHA,
      PATH: `${bin}${delimiter}${process.env.PATH ?? ''}`,
    },
  })
  assert.equal(r.status, 0, `假 gh 的成功 JSON 应放行：\nstdout=${r.stdout}\nstderr=${r.stderr}`)
  assert.match(r.stdout, /已跑绿/)
  assert.match(r.stdout, /放行/)
  const args = readFileSync(join(bin, 'gh-args.txt'), 'utf8')
  assert.ok(args.includes(`repos/${REPO}/actions/runs`), `URL 应指向本仓库：${args}`)
  assert.ok(args.includes(`head_sha=${SHA}&per_page=100`), `查询串必须完整（跨 shell 不截断）：${args}`)
})

test('--verify-ci 集成：workflow_runs 缺字段 / 形状异常 / 条目缺字段 → fail closed', () => {
  const dir = initRepo()
  const bin = mkdtempSync(join(tmpdir(), 'fake-gh-'))
  createdDirs.push(bin)
  for (const [label, bad] of [
    ['缺 workflow_runs 字段', {}],
    ['workflow_runs 非数组', { workflow_runs: 'ci-green' }],
    ['run 条目缺字段', { workflow_runs: [{}] }],
  ]) {
    writeFakeGh(bin, bad)
    const r = runScript(['--verify-ci'], {
      dir,
      env: {
        GITHUB_REPOSITORY: REPO,
        GITHUB_SHA: SHA,
        PATH: `${bin}${delimiter}${process.env.PATH ?? ''}`,
      },
    })
    assert.notEqual(r.status, 0, `「${label}」不应放行`)
    assert.match(
      r.stderr,
      /空|没有任何/,
      `「${label}」应给出判定原因，而非只报 gh 调用失败（stderr=${r.stderr.slice(0, 120)}）`,
    )
  }
})

// ---------- .github/workflows/release.yml：静态行为断言 ----------

/** 取 2 空格缩进 job 的 body（到下一个同级 job 或文件尾） */
function jobBlock(text, name) {
  const lines = text.split(/\r?\n/)
  const start = lines.findIndex((l) => l === `  ${name}:`)
  assert.ok(start !== -1, `release.yml 缺 job「${name}」`)
  const body = []
  for (let i = start + 1; i < lines.length; i++) {
    if (/^  \S/.test(lines[i])) break
    body.push(lines[i])
  }
  return body.join('\n')
}

test('release.yml：publish 依赖 verify-quality（先行 CI 证据门禁）', () => {
  const yml = readReleaseYml()
  assert.match(jobBlock(yml, 'publish'), /^ {4}needs: verify-quality$/m)
  assert.match(jobBlock(yml, 'verify-quality'), /--verify-ci/)
})

test('release.yml：publish checkout 固定验证 SHA 且完整历史（供 tag 解引用）', () => {
  const publish = jobBlock(readReleaseYml(), 'publish')
  assert.ok(publish.includes('ref: ${{ github.sha }}'), 'checkout 必须固定在验证通过的 SHA，而不是 tag ref')
  assert.ok(publish.includes('fetch-depth: 0'), '必须完整 checkout：tag 解引用需要全部历史')
})

test('release.yml：严格 release:check 在 build / api:check / 发布之前', () => {
  const publish = jobBlock(readReleaseYml(), 'publish')
  const idx = (s) => publish.indexOf(s)
  const strict = idx('--require-tag-head')
  assert.ok(strict !== -1, 'publish 必须以 --require-tag-head 跑 release:check')
  assert.ok(idx('pnpm release:check') !== -1 || idx('release-check.mjs') !== -1, '必须经 release:check 门禁')
  assert.ok(strict < idx('pnpm build'), '严格 release:check 必须先于 build')
  assert.ok(strict < idx('pnpm api:check'), '严格 release:check 必须先于 api:check')
  assert.ok(strict < idx('publish-skip-existing'), '严格 release:check 必须先于发布步骤')
})

test('release.yml：权限最小——verify 只有读权限；publish 无 actions 读权限（不因 verify 扩权）', () => {
  const yml = readReleaseYml()
  const verify = jobBlock(yml, 'verify-quality')
  const publish = jobBlock(yml, 'publish')
  assert.match(verify, /actions: read/, 'verify 查询 CI run 需要 actions: read')
  assert.match(verify, /contents: read/, 'verify checkout 只需 contents: read')
  assert.doesNotMatch(verify, /contents: write/, 'verify 不得有写权限')
  assert.doesNotMatch(verify, /id-token/, 'verify 不得有 OIDC 权限')
  assert.match(publish, /contents: write/, 'publish 创建 Release 需要 contents: write')
  assert.match(publish, /id-token: write/, 'publish 走 OIDC Trusted Publishing')
  assert.doesNotMatch(publish, /actions:/, 'publish 不得因 verify 获得 actions 权限')
  const top = yml.slice(0, yml.indexOf('jobs:'))
  assert.match(top, /^permissions: \{\}/m, '顶层默认零权限，各 job 自行声明')
})

test('release.yml：token 经 secrets.* 注入（跨平台）；两 job 均带 server_url 守卫（Gitea 整体跳过）', () => {
  const yml = readReleaseYml()
  const verify = jobBlock(yml, 'verify-quality')
  const publish = jobBlock(yml, 'publish')
  // verify-quality 的 token 必须经 secrets.* 注入：github.token 上下文在 Gitea Actions 未实现；
  // secrets.GITEA_TOKEN 在 GitHub 未配置时为空，两平台都安全（脚本侧 GITHUB_TOKEN || GITEA_TOKEN）
  assert.match(verify, /GITHUB_TOKEN: \$\{\{ secrets\.GITHUB_TOKEN \}\}/, 'verify 应用 secrets.GITHUB_TOKEN')
  assert.match(
    verify,
    /GITEA_TOKEN: \$\{\{ secrets\.GITEA_TOKEN \}\}/,
    'verify 应用 secrets.GITEA_TOKEN（Gitea 作业令牌）',
  )
  // 只查代码行（剥离 # 注释——注释里解释「为何不用该上下文」是合法的）
  const verifyCode = verify
    .split('\n')
    .filter((l) => !/^\s*#/.test(l))
    .join('\n')
  assert.doesNotMatch(verifyCode, /github\.token/, '不得用 github.token 上下文（Gitea 不支持）')
  // 发布单一真源 = GitHub：Gitea 侧整个 workflow 跳过（不占 runner、不产生红），
  // verify-quality 与 publish 必须带同一 server_url 守卫
  assert.match(
    verify,
    /^ {4}if: github\.server_url == 'https:\/\/github\.com'$/m,
    'verify-quality 必须带 server_url 跳过守卫',
  )
  assert.match(
    publish,
    /^ {4}if: github\.server_url == 'https:\/\/github\.com'$/m,
    'publish 必须带 server_url 跳过守卫',
  )
})

function readReleaseYml() {
  return readFileSync(RELEASE_YML, 'utf8')
}

// ---------- Gitea Actions 兼容：run 归一化 + CLI 分支（本地 HTTP mock，不触外网） ----------

test('normalizeGiteaRun：Gitea 单值状态映射成 GitHub 的 status+conclusion', () => {
  const run = (over) => ({ name: 'CI', path: WORKFLOW, head_sha: SHA, ...over })
  const pair = (over) => {
    const { status, conclusion } = normalizeGiteaRun(run(over), REPO)
    return { status, conclusion }
  }
  assert.deepEqual(pair({ status: 'success' }), { status: 'completed', conclusion: 'success' })
  for (const state of ['failure', 'cancelled', 'skipped']) {
    assert.deepEqual(pair({ status: state }), { status: 'completed', conclusion: state })
  }
  assert.deepEqual(pair({ status: 'running' }), { status: 'in_progress', conclusion: null })
  for (const state of ['waiting', 'queued', 'pending']) {
    assert.deepEqual(pair({ status: state }), { status: 'queued', conclusion: null })
  }
  // 未知状态不会被误判成 success（fail closed 靠它兜底）
  assert.deepEqual(pair({ status: 'weird' }), { status: 'completed', conclusion: 'weird' })
  // 缺 head 仓库信息时按查询仓库补齐（API 本身按 repo 作用域）；path / head_sha 原样透传
  const r = normalizeGiteaRun(run({}), REPO)
  assert.equal(r.head_repository.full_name, REPO)
  assert.equal(r.path, WORKFLOW)
  assert.equal(r.head_sha, SHA)
})

/** 起一个只服务单次请求的本地 HTTP server（模拟 Gitea API），跑完即关 */
async function withGiteaMock(handler, fn) {
  const server = http.createServer(handler)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  try {
    return await fn(`http://127.0.0.1:${port}`)
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
}

test('--verify-ci（Gitea Actions）：同 SHA 的 run 绿 → 放行，且请求打到 GITHUB_API_URL', async () => {
  const dir = initRepo()
  let seenUrl = ''
  await withGiteaMock(
    (req, res) => {
      seenUrl = req.url ?? ''
      res.setHeader('content-type', 'application/json')
      res.end(
        JSON.stringify({
          workflow_runs: [
            {
              name: 'CI',
              path: WORKFLOW,
              head_sha: SHA,
              status: 'success',
              run_number: 3,
              html_url: 'http://gitea.local/oas-ui/oas-ui/actions/runs/3',
            },
          ],
        }),
      )
    },
    async (api) => {
      const r = await runScriptAsync(['--verify-ci'], {
        dir,
        env: { GITHUB_REPOSITORY: REPO, GITHUB_SHA: SHA, GITEA_ACTIONS: 'true', GITHUB_API_URL: api },
      })
      assert.equal(r.status, 0, `gitea 绿应该放行：\nstdout=${r.stdout}\nstderr=${r.stderr}`)
      assert.match(r.stdout, /已跑绿/)
    },
  )
  assert.ok(seenUrl.includes(`/repos/${REPO}/actions/runs`), `应查询本仓库 Actions runs：${seenUrl}`)
  assert.ok(seenUrl.includes(`head_sha=${SHA}`), `查询串应带目标 SHA：${seenUrl}`)
})

test('--verify-ci（Gitea Actions）：run 未完成 / API 报错 / 响应形状异常 → fail closed', async () => {
  const dir = initRepo()
  const cases = [
    {
      label: 'run 仍在跑',
      handler: (req, res) => {
        res.setHeader('content-type', 'application/json')
        res.end(JSON.stringify({ workflow_runs: [{ name: 'CI', path: WORKFLOW, head_sha: SHA, status: 'running' }] }))
      },
      expect: /未到达 completed\+success|pending\/queued/,
    },
    {
      label: 'API 500',
      handler: (req, res) => {
        res.statusCode = 500
        res.end('boom')
      },
      expect: /gitea api 失败|HTTP 500/,
    },
    {
      label: '形状异常',
      handler: (req, res) => {
        res.setHeader('content-type', 'application/json')
        res.end(JSON.stringify({ unexpected: true }))
      },
      expect: /workflow_runs/,
    },
  ]
  for (const c of cases) {
    await withGiteaMock(c.handler, async (api) => {
      const r = await runScriptAsync(['--verify-ci'], {
        dir,
        env: { GITHUB_REPOSITORY: REPO, GITHUB_SHA: SHA, GITEA_ACTIONS: 'true', GITHUB_API_URL: api },
      })
      assert.notEqual(r.status, 0, `「${c.label}」应 fail closed：stdout=${r.stdout}`)
      assert.match(r.stderr, c.expect, `「${c.label}」失败原因应对得上：${r.stderr.slice(0, 200)}`)
    })
  }
})

// ---------- scriptEnv 封闭性：宿主注入的 API base / token 不得泄漏进夹具子进程 ----------

test('scriptEnv 封闭性：宿主注入 GITEA_API_URL / GITEA_TOKEN / GITHUB_TOKEN 时不泄漏进夹具子进程', () => {
  const KEYS = ['GITEA_API_URL', 'GITEA_TOKEN', 'GITHUB_TOKEN']
  const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]))
  try {
    process.env.GITEA_API_URL = 'http://127.0.0.1:9/api/v1'
    process.env.GITEA_TOKEN = 'ambient-gitea-token'
    process.env.GITHUB_TOKEN = 'ambient-github-token'

    const stripped = scriptEnv()
    for (const k of ['GITEA_API_URL', 'GITEA_TOKEN', 'GITHUB_TOKEN', 'GITHUB_API_URL', 'GITEA_ACTIONS']) {
      assert.equal(stripped[k], undefined, `应剥离宿主注入的 ${k}`)
    }
    const explicit = scriptEnv({ GITEA_API_URL: 'http://127.0.0.1:8080/api/v1' })
    assert.equal(explicit.GITEA_API_URL, 'http://127.0.0.1:8080/api/v1', '显式传值应保留')

    // 端到端：宿主已注入 GITEA_API_URL 时，「仅 GITEA_ACTIONS=true」仍须落缺参分支，不得真实请求
    const r = runScript(['--verify-ci'], {
      dir: initRepo(),
      env: { ...NO_GH_ENV, GITEA_ACTIONS: 'true' },
    })
    assert.notEqual(r.status, 0, '缺 API base 应 fail closed')
    assert.match(r.stderr, /缺少 GITHUB_API_URL/, `应报缺 API base 而非走真实请求：${r.stderr}`)
    assert.doesNotMatch(r.stderr, /HTTP 404/, '不得拿宿主注入的 API base 真实请求')
  } finally {
    for (const k of KEYS) {
      if (saved[k] === undefined) delete process.env[k]
      else process.env[k] = saved[k]
    }
  }
})

// ---------- Gitea 环境判定矩阵：GITEA_ACTIONS / GITHUB_SERVER_URL / GITHUB_API_URL 多信号 ----------

/**
 * 分支选择没有直接出口，用「失败前缀」当探针：脚本走哪个查询分支，错误信息里就是哪个来源
 * （gh api 失败 / gitea api 失败）。每个用例的 env 经 scriptEnv 组装后一次性传给子进程
 * （spawnSync env 是拷贝），不读写测试进程的 process.env——用例之间、与宿主环境之间天然无污染。
 * PATH 置空保证「误落 gh 分支」必现 gh api 失败（判定正确性由此可观测）。
 */
const BRANCH_GITEA = /无法查询 CI run（gitea api 失败）/
const BRANCH_GITHUB = /无法查询 CI run（gh api 失败）/
const NO_GH_ENV = { GITHUB_REPOSITORY: REPO, GITHUB_SHA: SHA, PATH: '' }

test('判定矩阵：仅 GITEA_ACTIONS=true → 落 gitea api 分支（不再误入 gh ENOENT）', () => {
  const dir = initRepo()
  const r = runScript(['--verify-ci'], { dir, env: { ...NO_GH_ENV, GITEA_ACTIONS: 'true' } })
  assert.notEqual(r.status, 0, '缺 API base 应 fail closed')
  assert.match(r.stderr, BRANCH_GITEA, `应落 gitea api 分支：${r.stderr}`)
  assert.match(r.stderr, /缺少 GITHUB_API_URL/, 'gitea 分支失败原因应是缺 API base')
  assert.doesNotMatch(r.stderr, /ENOENT/, '不得再出现 gh 分支的 spawnSync gh ENOENT')
})

test('判定矩阵：仅 GITHUB_SERVER_URL 主机非 github.com → 落 gitea api 分支', () => {
  const dir = initRepo()
  const r = runScript(['--verify-ci'], {
    dir,
    env: { ...NO_GH_ENV, GITHUB_SERVER_URL: 'https://gitea.example.com/zandy/oas-ui' },
  })
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, BRANCH_GITEA, `server_url 主机非 github.com 应判为 Gitea：${r.stderr}`)
})

test('判定矩阵：仅 GITHUB_API_URL 主机非 api.github.com → 落 gitea api 分支（本地 mock 401，不触外网）', async () => {
  const dir = initRepo()
  await withGiteaMock(
    (req, res) => {
      res.statusCode = 401
      res.end('unauthorized')
    },
    async (api) => {
      const r = await runScriptAsync(['--verify-ci'], {
        dir,
        env: { GITHUB_REPOSITORY: REPO, GITHUB_SHA: SHA, GITHUB_API_URL: api },
      })
      assert.notEqual(r.status, 0, 'mock 401 应 fail closed')
      assert.match(r.stderr, BRANCH_GITEA, `api_url 主机非 api.github.com 应判为 Gitea：${r.stderr}`)
      assert.match(r.stderr, /HTTP 401/, '失败详情应是 mock 返回的 HTTP 401')
    },
  )
})

test('判定矩阵：SERVER/API URL 均为 GitHub 官方主机且无 GITEA_ACTIONS → 落 gh api 分支', () => {
  const dir = initRepo()
  const r = runScript(['--verify-ci'], {
    dir,
    env: {
      ...NO_GH_ENV,
      GITHUB_SERVER_URL: 'https://github.com/zandy/oas-ui',
      GITHUB_API_URL: 'https://api.github.com',
    },
  })
  assert.notEqual(r.status, 0, 'PATH 空 → gh 不可用应 fail closed')
  assert.match(r.stderr, BRANCH_GITHUB, `GitHub 官方主机不应误判为 Gitea：${r.stderr}`)
})

test('判定矩阵：三个信号变量全无 → 维持 GitHub 分支默认', () => {
  const dir = initRepo()
  const r = runScript(['--verify-ci'], { dir, env: { ...NO_GH_ENV } })
  assert.notEqual(r.status, 0, 'PATH 空 → gh 不可用应 fail closed')
  assert.match(r.stderr, BRANCH_GITHUB, `无信号默认应为 gh api 分支：${r.stderr}`)
})

test('判定矩阵：URL 信号为非法字符串 → 判定不抛错、继续下一信号，按 GitHub 分支 fail closed', () => {
  const dir = initRepo()
  for (const [label, env] of [
    ['GITHUB_SERVER_URL 非法', { GITHUB_SERVER_URL: 'not-a-url' }],
    ['GITHUB_API_URL 非法', { GITHUB_API_URL: 'not-a-url' }],
    ['两个 URL 都非法', { GITHUB_SERVER_URL: 'not-a-url', GITHUB_API_URL: '::::' }],
  ]) {
    const r = runScript(['--verify-ci'], { dir, env: { ...NO_GH_ENV, ...env } })
    assert.notEqual(r.status, 0, `「${label}」应 fail closed（gh 缺失）`)
    assert.doesNotMatch(r.stderr, /未捕获异常/, `「${label}」不得因 URL 解析抛错崩溃：${r.stderr.slice(0, 160)}`)
    assert.match(r.stderr, BRANCH_GITHUB, `「${label}」非法信号不成立 → gh api 分支`)
  }
})
