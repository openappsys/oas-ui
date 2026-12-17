#!/usr/bin/env node
/**
 * RTL 审计门禁自举封装：端口预检 → 自动起静态服务（serve-dist）→ 跑 rtl-audit → 杀服务 → 透传退出码。
 *
 * 用法：pnpm rtl:audit [-- --no-shots] [-- <输出目录>]
 * 前置：docs dist 已构建（pnpm build）；dist 缺失直接报错退出 2。
 * 端口：RTL_AUDIT_PORT 环境变量覆盖（默认 4201）；spawn 前双栈预检端口占用（已占直接退出 1，不动旧服务），
 *       子进程提前退出立即报错；进程退出即杀（强制单进程，不启用 cluster），不留残留。
 */
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createConnection } from 'node:net'
import { resolve } from 'node:path'

const dist = resolve(process.cwd(), 'packages/docs/docs/.vitepress/dist')
if (!existsSync(resolve(dist, 'index.html'))) {
  console.error('[rtl:audit] docs dist 缺失（' + dist + '）——先跑 pnpm build')
  process.exit(2)
}

const port = Number(process.env.RTL_AUDIT_PORT) || 4201
const base = `http://localhost:${port}`

/** 探测指定回环地址是否有监听（连接成功即视为占用；拒绝/不可达/超时视为该族未监听） */
function canConnect(host) {
  return new Promise((resolve) => {
    let socket
    try {
      socket = createConnection({ host, port })
    } catch {
      resolve(false)
      return
    }
    const done = (occupied) => {
      socket.removeAllListeners()
      socket.destroy()
      resolve(occupied)
    }
    socket.setTimeout(500)
    socket.once('connect', () => done(true))
    socket.once('timeout', () => done(false))
    socket.once('error', () => done(false))
  })
}

/** IPv4 与 IPv6 回环双栈预检：任一命中即视为端口被占（覆盖仅 ::1 或仅 127.0.0.1 监听） */
async function isPortOccupied() {
  const results = await Promise.all([canConnect('127.0.0.1'), canConnect('::1')])
  return results.some(Boolean)
}

async function runAudit() {
  if (await isPortOccupied()) {
    throw new Error(
      `静态服务端口 ${port} 预检失败（回环地址已有监听）：` +
        '端口被占用或静态服务启动失败；请清理残留进程或用 RTL_AUDIT_PORT 指定空闲端口',
    )
  }

  const server = spawn(process.execPath, ['scripts/e2e/serve-dist.mjs', dist, String(port)], {
    stdio: ['ignore', 'ignore', 'pipe'],
    detached: false,
    // 强制单进程：外部环境变量若开启 cluster，kill 主进程会残留 worker 占住端口
    env: { ...process.env, E2E_SERVE_WORKERS: '1' },
  })

  let serverExitInfo = null
  let serverStderr = ''
  server.stderr.setEncoding('utf8')
  server.stderr.on('data', (chunk) => {
    serverStderr = (serverStderr + chunk).slice(-2000)
  })
  const serverExited = new Promise((resolve) => {
    server.once('exit', (exitCode, signal) => {
      serverExitInfo = { code: exitCode, signal }
      resolve(serverExitInfo)
    })
    server.once('error', (err) => {
      serverExitInfo = { code: null, signal: null, error: err.message }
      resolve(serverExitInfo)
    })
  })

  const hasStartupFailed = () => serverExitInfo !== null || /EADDRINUSE/.test(serverStderr)

  const describeStartupFailure = () => {
    const reason = serverExitInfo
      ? `子进程提前退出（${serverExitInfo.error ?? `code=${serverExitInfo.code ?? serverExitInfo.signal}`}）`
      : '子进程报告端口占用'
    const errLines = serverStderr
      .trim()
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
    const errLine = errLines.find((l) => /Error\b|EADDRINUSE/.test(l)) ?? errLines[0] ?? ''
    return new Error(
      `静态服务端口 ${port} 启动失败（${reason}${errLine ? `：${errLine}` : ''}）：` +
        '端口被占用或静态服务启动失败；请清理残留进程或用 RTL_AUDIT_PORT 指定空闲端口',
    )
  }

  const waitReady = async () => {
    for (let i = 0; i < 60; i++) {
      if (hasStartupFailed()) throw describeStartupFailure()
      let ok = false
      try {
        const res = await fetch(`${base}/index.html`)
        ok = res.ok
      } catch {
        /* 未就绪 */
      }
      if (hasStartupFailed()) throw describeStartupFailure()
      if (ok) return
      await new Promise((r) => setTimeout(r, 500))
    }
    if (hasStartupFailed()) throw describeStartupFailure()
    throw new Error(`静态服务 ${base} 60 次探测未就绪`)
  }

  try {
    await waitReady()
    const interactive = process.argv.includes('--interactive')
    const script = interactive ? 'scripts/e2e/rtl-audit-interactive.mjs' : 'scripts/e2e/rtl-audit.mjs'
    const rest = process.argv.slice(2).filter((a) => a !== '--interactive')
    const audit = spawn(process.execPath, [script, base, ...rest], {
      stdio: 'inherit',
    })
    return await new Promise((res) => audit.on('exit', (c) => res(c ?? 1)))
  } finally {
    // 幂等回收：已退出/已发信号时不重复 kill；kill 后等子进程真正退出（上限 1s），避免端口残留
    if (server.exitCode === null && server.signalCode === null && !server.killed) {
      try {
        server.kill()
      } catch {
        /* 进程已退出 */
      }
    }
    await Promise.race([serverExited, new Promise((r) => setTimeout(r, 1000))])
  }
}

let code = 1
try {
  code = await runAudit()
} catch (e) {
  console.error('[rtl:audit]', String(e))
}
process.exit(code)
