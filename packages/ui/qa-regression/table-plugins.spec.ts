import { expect, test, type Page } from '@playwright/test'

// table 插件机制（`.plugins` 实例注入）真实浏览器回归。
// 覆盖契约：晚 set diff（移除 / 新增 / 其余不重 setup）、setup 抛错单插件隔离、
// cleanup 逆序、断开全量 cleanup + 重连重 setup、仲裁（同名能力拒绝 / defaultPrevented）、
// SSR 结构保证（property 注入不产生 attribute → 属性-only 快照不含插件）与水合接管路径。
//
// happy-dom 下已由 oas-table-plugins.test.ts 覆盖同一契约的机制层；本 spec 只验证
// 真实浏览器里的升级/连接时序、真实事件链与水合 DOM 身份保持。

const COLUMNS = JSON.stringify([
  { key: 'name', title: '姓名', sortable: true },
  { key: 'age', title: '年龄' },
])
const DATA = JSON.stringify([
  { name: '张三', age: 30 },
  { name: '李四', age: 25 },
  { name: '王五', age: 35 },
])

async function gotoTablePage(page: Page): Promise<void> {
  await page.goto('/components/table.html', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => customElements.get('oas-table') != null, null, { timeout: 15000 })
}

function collectConsoleIssues(page: Page): string[] {
  const issues: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error' || (m.type() === 'warning' && m.text().includes('[oas-')))
      issues.push(`${m.type()}: ${m.text()}`)
  })
  page.on('pageerror', (e) => issues.push(`pageerror: ${e.message}`))
  return issues
}

/** 页内日志与插件工厂（插件对象含函数，只能在页面上下文里构造） */
const installHarness = (): void => {
  const w = window as unknown as {
    __pluginLog: string[]
    __makePlugin: (name: string, boom?: boolean) => unknown
  }
  w.__pluginLog = []
  w.__makePlugin = (name: string, boom = false) => ({
    name,
    setup: () => {
      w.__pluginLog.push(`setup:${name}`)
      if (boom) throw new Error('plugin-boom')
      return () => w.__pluginLog.push(`cleanup:${name}`)
    },
  })
}

const takeLog = async (page: Page): Promise<string[]> => {
  const log = await page.evaluate(() => [...(window as unknown as { __pluginLog: string[] }).__pluginLog])
  await page.evaluate(() => {
    ;(window as unknown as { __pluginLog: string[] }).__pluginLog.length = 0
  })
  return log
}

test('plugins：晚 set diff / setup 隔离 / cleanup 逆序 / 断开重连 / 仲裁', async ({ page }) => {
  const issues = collectConsoleIssues(page)
  await gotoTablePage(page)
  await page.evaluate(installHarness)

  // 挂载空表（插件全部走「已连接晚 set」路径）
  await page.evaluate(
    ({ columns, data }) => {
      const el = document.createElement('oas-table')
      el.id = 'qa-plugin-table'
      el.setAttribute('columns', columns)
      el.setAttribute('data', data)
      document.body.appendChild(el)
      ;(window as unknown as { __pluginEl: HTMLElement }).__pluginEl = el
    },
    { columns: COLUMNS, data: DATA },
  )
  await page.waitForFunction(
    () => document.querySelector('#qa-plugin-table')?.shadowRoot?.querySelectorAll('[part="row"]').length === 3,
  )

  const setPlugins = (names: string[], boom?: string): Promise<void> =>
    page.evaluate(
      ({ names, boom }) => {
        const w = window as unknown as {
          __pluginEl: HTMLElement & { plugins: unknown[] }
          __makePlugin: (name: string, boom?: boolean) => unknown
        }
        w.__pluginEl.plugins = names.map((name) => w.__makePlugin(name, name === boom))
      },
      { names, boom },
    )

  // 1) 已连接晚 set：按数组顺序 setup
  await setPlugins(['a', 'b'])
  expect(await takeLog(page)).toEqual(['setup:a', 'setup:b'])

  // 2) name diff：b 保留（不重 setup）、a 移除（cleanup）、c 新增（setup）
  await setPlugins(['b', 'c'])
  expect(await takeLog(page)).toEqual(['cleanup:a', 'setup:c'])

  // 3) setup 抛错：单插件隔离（后续插件照常 setup）
  await setPlugins(['bad', 'good', 'c'], 'bad')
  expect(await takeLog(page)).toEqual(['cleanup:b', 'setup:bad', 'setup:good'])
  // 注：devWarn 在文档站生产构建里被 NODE_ENV 静态剔除（库的既定口径），告警文案断言在单测覆盖。

  // 4) 断开：全量 cleanup 逆序（最后 setup 的 good 最先 cleanup；失败插件无 cleanup 可执行）
  await page.evaluate(() => {
    ;(window as unknown as { __pluginEl: HTMLElement }).__pluginEl.remove()
  })
  expect(await takeLog(page)).toEqual(['cleanup:good', 'cleanup:c'])

  // 5) 重连：重新 setup（新连接 = 新注入，失败插件重新尝试一次）；随后替换列表按 diff 生效
  await page.evaluate(() => {
    ;(window as unknown as { __pluginEl: HTMLElement }).__pluginEl.remove()
    ;(window as unknown as { __pluginLog: string[] }).__pluginLog.length = 0
    document.body.appendChild((window as unknown as { __pluginEl: HTMLElement }).__pluginEl)
  })
  expect(await takeLog(page)).toEqual(['setup:bad', 'setup:good', 'setup:c'])
  await page.evaluate(() => {
    const w = window as unknown as {
      __pluginEl: HTMLElement & { plugins: unknown[] }
      __makePlugin: (name: string) => unknown
    }
    w.__pluginEl.plugins = [w.__makePlugin('persist')]
  })
  expect(await takeLog(page)).toEqual(['cleanup:c', 'cleanup:good', 'setup:persist'])
  await page.evaluate(() => {
    ;(window as unknown as { __pluginEl: HTMLElement }).__pluginEl.remove()
  })
  expect(await takeLog(page)).toEqual(['cleanup:persist'])

  // 6) 仲裁：与官方能力同名拒绝 setup；defaultPrevented 优先（emit 返回 false）
  const arbitration = await page.evaluate(() => {
    const w = window as unknown as {
      __pluginEl: HTMLElement & { plugins: unknown[] }
      __makePlugin: (name: string) => unknown
      __pluginLog: string[]
    }
    document.body.appendChild(w.__pluginEl)
    w.__pluginLog.length = 0
    let prevented: boolean | null = null
    const veto = {
      name: 'veto',
      setup: (api: unknown) => {
        const channel = api as {
          on: (type: string, fn: (event: Event) => void) => void
          emit: (name: string, detail?: unknown, options?: { cancelable?: boolean }) => boolean
        }
        channel.on('oas-probe', (event) => event.preventDefault())
        prevented = channel.emit('probe', { ok: 1 }, { cancelable: true })
      },
    }
    w.__pluginEl.plugins = [w.__makePlugin('edit'), w.__makePlugin('range'), w.__makePlugin('mine'), veto]
    return { prevented, log: [...w.__pluginLog] }
  })
  expect(arbitration.prevented, '被 preventDefault 的 cancelable 事件返回 false').toBe(false)
  // 重连后 append 会先 setup:persist（随后被日志清空），再按新列表 diff：persist 移除 → cleanup
  expect(arbitration.log, '同名能力的 edit / range 未 setup，自定义插件照常').toEqual(['cleanup:persist', 'setup:mine'])

  // 收线：清掉页内元素，页面上不留任何带插件的表格
  await page.evaluate(() => {
    ;(window as unknown as { __pluginEl: HTMLElement }).__pluginEl.remove()
  })
  expect(issues, 'console error / pageerror 零新增').toEqual([])
})

test('plugins × SSR：属性-only 快照不含插件；DSD 水合接管且连接前注入仍生效', async ({ page }) => {
  const issues = collectConsoleIssues(page)
  await gotoTablePage(page)

  const result = await page.evaluate(
    ({ columns, data }) => {
      // 1) 属性-only 快照：插件是 property 通道，永远不产生 attribute
      const el = document.createElement('oas-table')
      el.setAttribute('columns', columns)
      el.setAttribute('data', data)
      document.body.appendChild(el)
      let setups = 0
      ;(el as unknown as { plugins: unknown[] }).plugins = [
        {
          name: 'snapshot-probe',
          setup: () => {
            setups++
          },
        },
      ]
      const attributeOnly = {
        hasPluginsAttr: el.hasAttribute('plugins'),
        outerHtmlHasName: el.outerHTML.includes('snapshot-probe'),
        setups,
      }
      el.remove()

      // 2) DSD 水合：属性-only 快照 → 连接前注入插件 → hydrate 接管不重建 shadow
      const snap = document.createElement('oas-table') as HTMLElement & { shadowRoot: ShadowRoot }
      snap.setAttribute('columns', columns)
      snap.setAttribute('data', data)
      snap.shadowRoot.innerHTML = `
        <meta data-oas-ssr="oas-table" data-oas-ssr-v="1">
        <style>.probe-style { color: rgb(1, 2, 3); }</style>
        <div class="table-scroll" part="scroll" tabindex="0">
          <table part="table"><thead part="head"></thead><tbody part="body"></tbody></table>
        </div>`
      const anchorBefore = snap.shadowRoot.querySelector('.table-scroll')
      let hydrateSetups = 0
      ;(snap as unknown as { plugins: unknown[] }).plugins = [
        {
          name: 'hydrate-probe',
          setup: (api: unknown) => {
            hydrateSetups++
            const channel = api as { props: { rowClass: unknown } }
            channel.props.rowClass = () => 'plugin-row'
          },
        },
      ]
      document.body.appendChild(snap)
      const hydrated = {
        // 水合接管（shadow 未重建）：静态 <style> 已置换为共享 sheet、锚点容器节点保持同一对象
        styleIdentity:
          snap.shadowRoot.querySelector('style') === null &&
          snap.shadowRoot.adoptedStyleSheets.length > 0 &&
          snap.shadowRoot.querySelector('.table-scroll') === anchorBefore,
        setups: hydrateSetups,
        // rowClass 会把行 part 变成 `row <token>`，按 tbody tr 计数（避免 part 精确匹配失效）
        rows: snap.shadowRoot.querySelectorAll('tbody tr').length,
        hasPluginsAttr: snap.hasAttribute('plugins'),
      }
      const decorated = snap.shadowRoot.querySelector('tbody tr')?.className ?? ''
      snap.remove()
      return { attributeOnly, hydrated, decorated }
    },
    { columns: COLUMNS, data: DATA },
  )

  expect(result.attributeOnly.hasPluginsAttr, '插件不反射 attribute').toBe(false)
  expect(result.attributeOnly.outerHtmlHasName, '快照外不含插件痕迹').toBe(false)
  expect(result.attributeOnly.setups, '连接状态下赋值即时 setup').toBe(1)
  expect(result.hydrated.styleIdentity, 'DSD 水合接管（shadow 未重建）').toBe(true)
  expect(result.hydrated.setups, '连接前注入：水合前 setup 一次').toBe(1)
  expect(result.hydrated.rows, '水合后属性驱动渲染照常').toBe(3)
  expect(result.hydrated.hasPluginsAttr, '水合后可访问插件但无 attribute').toBe(false)
  expect(result.decorated, '插件装饰在水合后的 update 落位').toContain('plugin-row')
  expect(issues, 'console/pageerror 零新增').toEqual([])
})

test('plugins：api.props 写入触发真实重渲（连接后注入插件，排序生效）', async ({ page }) => {
  const issues = collectConsoleIssues(page)
  await gotoTablePage(page)

  // 两阶段证明「重渲」而非「首渲读到已写入态」：先等首渲落地（自然序首行，值由 DATA 派生），
  // 再注入插件（晚 set diff 路径）写 sortKey/sortOrder，首行变为最大值只能来自写入触发的重渲。
  const result = await page.evaluate(
    ({ columns, data }) => {
      const el = document.createElement('oas-table')
      el.setAttribute('columns', columns)
      el.setAttribute('data', data)
      el.style.cssText = 'position:fixed;left:0;top:0;width:720px;z-index:60;background:#fff'
      document.body.appendChild(el)

      const firstAge = (): string => el.shadowRoot!.querySelector('tbody tr.row td[data-col="age"]')?.textContent ?? ''
      const until = (pred: () => boolean, ms = 3000): Promise<void> =>
        new Promise((resolve, reject) => {
          const t0 = performance.now()
          const tick = (): void => {
            if (pred()) return resolve()
            if (performance.now() - t0 > ms) return reject(new Error('until: 等待超时'))
            requestAnimationFrame(tick)
          }
          tick()
        })

      return (async () => {
        const ages = (JSON.parse(data) as Array<{ age: number }>).map((r) => r.age)
        const naturalFirst = String(ages[0]!)
        const maxAge = String(Math.max(...ages))
        await until(() => firstAge() === naturalFirst)
        const before = firstAge()
        const logs: string[] = []
        ;(el as unknown as { plugins: unknown[] }).plugins = [
          {
            name: 'sort-by-age-desc',
            setup: (api: { props: { sortKey: string; sortOrder: string } }) => {
              api.props.sortKey = 'age'
              api.props.sortOrder = 'desc'
              logs.push('setup:sort-by-age-desc')
            },
          },
        ]
        await until(() => firstAge() === maxAge)
        return {
          before,
          after: firstAge(),
          naturalFirst,
          maxAge,
          rowCount: el.shadowRoot!.querySelectorAll('tbody tr.row').length,
          expectedRows: (JSON.parse(data) as unknown[]).length,
          logs,
        }
      })()
    },
    { columns: COLUMNS, data: DATA },
  )

  expect(result.logs, '插件 setup 被调用').toEqual(['setup:sort-by-age-desc'])
  expect(result.before, '注入插件前首行为自然序首行').toBe(result.naturalFirst)
  expect(result.after, '插件写 sortKey/sortOrder 触发重渲：首行变为最大值（降序）').toBe(result.maxAge)
  expect(result.rowCount, '数据行全渲染（与注入数据长度一致）').toBe(result.expectedRows)
  expect(issues, 'console/pageerror 零新增').toEqual([])
})
