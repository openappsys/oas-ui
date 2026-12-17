import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { OASUpload } from './index.js'
import { OASForm } from '../form/index.js'
import '../form-item/index.js'

function mount(attrs: Record<string, string> = {}): OASUpload {
  const el = new OASUpload()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  // 遗留单测原位路径（预览/裁剪浮层的 portal 流由真浏览器 e2e 覆盖）
  el.setAttribute('portal', 'off')
  document.body.appendChild(el)
  return el
}

function makeFile(name: string, type = 'text/plain', size = 1024): File {
  return new File([new ArrayBuffer(size)], name, { type })
}

function inputOf(el: OASUpload): HTMLInputElement {
  return el.shadowRoot!.querySelector<HTMLInputElement>('.file-input')!
}

function pick(el: OASUpload, files: File[]): void {
  Object.defineProperty(inputOf(el), 'files', { value: files, configurable: true })
  inputOf(el).dispatchEvent(new Event('change'))
}

describe('OASUpload', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('渲染拖拽区（role=button）与空态', async () => {
    const el = mount()
    await Promise.resolve()
    const zone = el.shadowRoot!.querySelector('.zone')!
    expect(zone.getAttribute('role')).toBe('button')
    expect(zone.getAttribute('aria-disabled')).toBe('false')
    expect(el.shadowRoot!.textContent).toContain('暂无文件')
  })

  it('files property 直接设置后渲染列表（名称/大小/进度）', () => {
    const el = mount()
    el.files = [makeFile('a.txt'), makeFile('b.png', 'image/png', 2048)]
    const items = el.shadowRoot!.querySelectorAll('.item')
    expect(items.length).toBe(2)
    expect(items[0]!.textContent).toContain('a.txt')
    expect(items[1]!.textContent).toContain('b.png')
    // Task 9C：文件大小显示由旧 `KB` 文案迁移为 IEC `KiB`（用户批准的可见变化，进制仍是 1024）
    expect(items[1]!.textContent).toContain('2.0 KiB')
    expect(el.shadowRoot!.querySelectorAll('[part="progress"]').length).toBe(2)
  })

  it('文件大小显示走 IEC 单位（B / KiB / MiB）与原有 1 位小数精度', () => {
    const el = mount()
    el.files = [
      makeFile('small.txt', 'text/plain', 512),
      makeFile('kib.txt', 'text/plain', 1536),
      makeFile('mib.txt', 'text/plain', 1024 * 1024 * 2.5),
    ]
    const sizes = [...el.shadowRoot!.querySelectorAll('.item .size')].map((n) => n.textContent)
    expect(sizes).toEqual(['512 B', '1.5 KiB', '2.5 MiB'])
  })

  it('选择文件（input change）追加并派发 oas-change', () => {
    const el = mount()
    let detail: unknown
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail))
    pick(el, [makeFile('a.txt')])
    expect(el.files.length).toBe(1)
    // 加法口径：files 语义不变，另带可提交元数据 value（与 oas-form 的 upload 读取器同串）
    expect(detail).toEqual({
      files: [expect.any(File)],
      value: JSON.stringify([{ name: 'a.txt', size: 1024, type: 'text/plain' }]),
    })
  })

  it('max 限制文件数量', () => {
    const el = mount({ max: '2', multiple: '' })
    pick(el, [makeFile('a.txt'), makeFile('b.txt'), makeFile('c.txt')])
    expect(el.files.length).toBe(2)
  })

  it('accept 过滤不匹配的文件', () => {
    const el = mount({ accept: '.png' })
    pick(el, [makeFile('a.txt'), makeFile('b.png', 'image/png')])
    expect(el.files.length).toBe(1)
    expect(el.files[0]!.name).toBe('b.png')
  })

  it('非 multiple 时只保留一个文件', () => {
    const el = mount()
    pick(el, [makeFile('a.txt'), makeFile('b.txt')])
    expect(el.files.length).toBe(1)
  })

  it('删除按钮移除文件并派发 oas-remove / oas-change', () => {
    const el = mount()
    pick(el, [makeFile('a.txt')])
    let remove: unknown
    let change: unknown
    el.addEventListener('oas-remove', (e: Event) => (remove = (e as CustomEvent).detail))
    el.addEventListener('oas-change', (e: Event) => (change = (e as CustomEvent).detail))
    const rm = el.shadowRoot!.querySelector<HTMLButtonElement>('.remove')!
    expect(rm.getAttribute('aria-label')).toContain('移除')
    rm.click()
    expect(el.files.length).toBe(0)
    expect(remove).toEqual({ file: expect.any(File), index: 0 })
    expect(change).toEqual({ files: [], value: '' })
  })

  it('auto-upload：添加文件后自动模拟上传并派发 oas-upload（done）', () => {
    vi.useFakeTimers()
    try {
      const el = mount({ 'auto-upload': '' })
      pick(el, [makeFile('a.txt')])
      const uploads: unknown[] = []
      el.addEventListener('oas-upload', (e: Event) => uploads.push((e as CustomEvent).detail))
      vi.advanceTimersByTime(120 * 5 + 50)
      expect(uploads.length, '5 个进度节点（20→100）各派发一次').toBe(5)
      const last = uploads[uploads.length - 1] as { percent: number; status: string }
      expect(last.percent).toBe(100)
      expect(last.status).toBe('done')
    } finally {
      vi.useRealTimers()
    }
  })

  it('手动 startUpload 也能推进进度', () => {
    vi.useFakeTimers()
    try {
      const el = mount()
      pick(el, [makeFile('a.txt')])
      const uploads: unknown[] = []
      el.addEventListener('oas-upload', (e: Event) => uploads.push((e as CustomEvent).detail))
      el.startUpload()
      vi.advanceTimersByTime(120 * 3 + 10)
      expect(uploads.length, '3 个进度节点（20/40/60）').toBe(3)
    } finally {
      vi.useRealTimers()
    }
  })

  it('disabled 时拖拽区 aria-disabled 且不可接收文件', () => {
    const el = mount({ disabled: '' })
    expect(el.shadowRoot!.querySelector('.zone')!.getAttribute('aria-disabled')).toBe('true')
    const before = el.files.length
    pick(el, [makeFile('a.txt')])
    expect(el.files.length).toBe(before)
  })
})

// ---- 拖拽缺口补全 ----
describe('OASUpload 拖拽', () => {
  function zoneOf(el: OASUpload): HTMLElement {
    return el.shadowRoot!.querySelector('.zone')!
  }

  function fireDrag(el: OASUpload, type: string, files: File[] | null = null): Event {
    const e = new Event(type, { bubbles: true, cancelable: true })
    if (files) Object.defineProperty(e, 'dataTransfer', { value: { files } })
    zoneOf(el).dispatchEvent(e)
    return e
  }

  it('dragover preventDefault 允许 drop', () => {
    const el = mount()
    expect(fireDrag(el, 'dragover').defaultPrevented).toBe(true)
  })

  it('disabled 时 dragover 不 preventDefault（浏览器默认禁止 drop，防止松开后打开文件）', () => {
    const el = mount({ disabled: '' })
    expect(fireDrag(el, 'dragover').defaultPrevented).toBe(false)
  })

  it('dragenter 加 dragging 高亮、dragleave 移除', () => {
    const el = mount()
    fireDrag(el, 'dragenter')
    expect(zoneOf(el).classList.contains('dragging')).toBe(true)
    fireDrag(el, 'dragleave')
    expect(zoneOf(el).classList.contains('dragging')).toBe(false)
  })

  it('drop 添加文件、移除高亮、preventDefault', () => {
    const el = mount()
    fireDrag(el, 'dragenter')
    const e = fireDrag(el, 'drop', [makeFile('a.txt')])
    expect(e.defaultPrevented).toBe(true)
    expect(zoneOf(el).classList.contains('dragging')).toBe(false)
    expect(el.files.length).toBe(1)
  })

  it('disabled 时 drop 不收文件且不产生 dragging 高亮', () => {
    const el = mount({ disabled: '' })
    fireDrag(el, 'dragenter')
    expect(zoneOf(el).classList.contains('dragging')).toBe(false)
    fireDrag(el, 'drop', [makeFile('a.txt')])
    expect(el.files.length).toBe(0)
  })
})

// ---- list-type（list / picture / picture-card）----
describe('OASUpload list-type', () => {
  beforeEach(() => {
    // happy-dom 不保证实现 createObjectURL/revokeObjectURL，统一 mock
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: vi.fn(() => 'blob:mock-url'),
      revokeObjectURL: vi.fn(),
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('默认 list：文本列表无缩略图', () => {
    const el = mount()
    el.files = [makeFile('a.png', 'image/png')]
    expect(el.shadowRoot!.querySelectorAll('.card').length).toBe(0)
    expect(el.shadowRoot!.querySelector('.item img')).toBeNull()
  })

  it('picture-card：图片渲染缩略图（blob objectURL）', () => {
    const el = mount({ 'list-type': 'picture-card' })
    el.files = [makeFile('a.png', 'image/png')]
    const img = el.shadowRoot!.querySelector<HTMLImageElement>('.card .thumb img')!
    expect(img.src).toContain('blob:')
    expect(img.alt).toBe('a.png')
  })

  it('picture-card：非图片渲染图标占位 + 文件名', () => {
    const el = mount({ 'list-type': 'picture-card' })
    el.files = [makeFile('a.txt')]
    const thumb = el.shadowRoot!.querySelector('.card .thumb')!
    expect(thumb.querySelectorAll('oas-icon').length).toBe(1)
    expect(thumb.querySelector('img')).toBeNull()
    expect(thumb.textContent).toContain('a.txt')
  })

  it('picture-card：点击缩略图派发 oas-preview（file + url）并打开浮层', () => {
    const el = mount({ 'list-type': 'picture-card' })
    el.files = [makeFile('a.png', 'image/png')]
    let detail: unknown
    el.addEventListener('oas-preview', (e: Event) => (detail = (e as CustomEvent).detail))
    ;(el.shadowRoot!.querySelector('.card .thumb') as HTMLElement).click()
    expect(detail).toEqual({ file: expect.any(File), url: 'blob:mock-url' })
    const mask = el.shadowRoot!.querySelector<HTMLElement>('.preview-mask')!
    expect(mask.hasAttribute('hidden')).toBe(false)
  })

  it('picture-card：透明 hover 操作区不拦截指针事件，缩略图始终可点', () => {
    const el = mount({ 'list-type': 'picture-card' })
    el.files = [makeFile('a.png', 'image/png')]
    const css = el.shadowRoot!.querySelector('style')!.textContent!
    // 防回归：.actions 覆盖层（hover 态也）不得拦截指针——否则鼠标移动触发 hover 后，
    // 整卡被透明操作区吞掉点击，缩略图 oas-preview 失效；仅 .act 按钮在 hover 时可命中
    const actionsBlock = css.match(/\.card \.actions \{([^}]*)\}/)?.[1] ?? ''
    const removeBlock = css.match(/\.card \.remove \{([^}]*)\}/)?.[1] ?? ''
    const hoverBlock = css.match(/\.card:hover \.actions\s*,[^}]*\}/)?.[0] ?? ''
    const actBaseBlock = css.match(/\.card \.actions \.act \{([^}]*)\}/)?.[1] ?? ''
    const actHoverBlock = css.match(/\.card:hover \.actions \.act\s*,[^}]*\}/)?.[0] ?? ''
    expect(actionsBlock).toMatch(/pointer-events:\s*none/)
    expect(hoverBlock).not.toMatch(/pointer-events:\s*auto/)
    expect(removeBlock).toMatch(/pointer-events:\s*none/)
    expect(actBaseBlock).toMatch(/pointer-events:\s*none/)
    expect(actHoverBlock).toMatch(/pointer-events:\s*auto/)
  })

  it('picture-card：删除×徽标底色/字色成对取 text-primary+bg（暗色下反转，× 在深色缩略图上可读）', () => {
    const el = mount({ 'list-type': 'picture-card' })
    const css = el.shadowRoot!.querySelector('style')!.textContent!
    const removeBlock = css.match(/\.card \.remove \{([^}]*)\}/)?.[1] ?? ''
    // 徽标底色与字色用同一对反转 token：light 深底白字、dark 浅底深字，
    // 不再用 color-overlay（双主题均为深色半透明）配 bg 字色——dark 下 × 与底融为一体
    expect(removeBlock).toMatch(/background:\s*var\(--oas-color-text-primary\)/)
    expect(removeBlock).toMatch(/color:\s*var\(--oas-color-bg\)/)
  })

  it('preview 浮层：Esc 关闭并还原焦点', () => {
    const el = mount({ 'list-type': 'picture-card' })
    el.files = [makeFile('a.png', 'image/png')]
    ;(el.shadowRoot!.querySelector('.card .thumb') as HTMLElement).click()
    const mask = el.shadowRoot!.querySelector<HTMLElement>('.preview-mask')!
    expect(mask.hasAttribute('hidden')).toBe(false)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(mask.hasAttribute('hidden')).toBe(true)
  })

  it('picture-card：右上角删除按钮移除文件并派发 oas-remove', () => {
    const el = mount({ 'list-type': 'picture-card' })
    el.files = [makeFile('a.png', 'image/png')]
    const rm = el.shadowRoot!.querySelector<HTMLButtonElement>('.card .remove')!
    expect(rm.getAttribute('aria-label')).toContain('移除')
    rm.click()
    expect(el.files.length).toBe(0)
    expect(el.shadowRoot!.querySelectorAll('.card').length).toBe(0)
  })

  it('picture-card：disabled 时删除按钮禁用', () => {
    const el = mount({ 'list-type': 'picture-card', disabled: '' })
    el.files = [makeFile('a.png', 'image/png')]
    expect(el.shadowRoot!.querySelector<HTMLButtonElement>('.card .remove')!.disabled).toBe(true)
  })

  it('picture：列表带小缩略图，图片用 img、非图片用图标', () => {
    const el = mount({ 'list-type': 'picture' })
    el.files = [makeFile('a.png', 'image/png'), makeFile('b.txt')]
    const items = el.shadowRoot!.querySelectorAll('.item-picture')
    expect(items.length).toBe(2)
    expect(el.shadowRoot!.querySelectorAll('.item-picture .item-thumb img').length).toBe(1)
    expect(el.shadowRoot!.querySelectorAll('.item-picture .item-thumb oas-icon').length).toBe(1)
    expect(items[0]!.querySelector('.meta .name')!.textContent).toBe('a.png')
  })

  it('objectURL 生命周期：删除文件时 revoke、断开连接时 revoke 全部', () => {
    const el = mount({ 'list-type': 'picture-card' })
    el.files = [makeFile('a.png', 'image/png'), makeFile('b.png', 'image/png')]
    const revoke = vi.mocked(URL.revokeObjectURL)
    ;(el.shadowRoot!.querySelector('.card .remove') as HTMLElement).click()
    expect(revoke).toHaveBeenCalledTimes(1)
    document.body.removeChild(el)
    expect(revoke).toHaveBeenCalledTimes(2)
  })

  it('list-type 运行时切换立即重渲染为对应模式', () => {
    const el = mount()
    el.files = [makeFile('a.png', 'image/png')]
    el.setAttribute('list-type', 'picture-card')
    expect(el.shadowRoot!.querySelectorAll('.card').length).toBe(1)
    el.setAttribute('list-type', 'picture')
    expect(el.shadowRoot!.querySelectorAll('.item-picture').length).toBe(1)
  })

  it('listType property 写入不抛：写 list-type attribute 并驱动渲染（非法值容忍回落 list）', () => {
    const el = mount()
    el.files = [makeFile('a.png', 'image/png')]
    const rec = el as unknown as Record<string, unknown>
    // 修复前只有 getter、无 setter：Vue/React property 写入抛 TypeError
    expect(() => {
      rec.listType = 'picture-card'
    }).not.toThrow()
    expect(el.getAttribute('list-type')).toBe('picture-card')
    expect(el.shadowRoot!.querySelectorAll('.card').length).toBe(1)
    // 非法值运行时容忍（交属性通道，渲染按 list 回落）
    expect(() => {
      rec.listType = 'card'
    }).not.toThrow()
    expect(el.getAttribute('list-type')).toBe('card')
    expect(el.shadowRoot!.querySelectorAll('.card').length).toBe(0)
    expect(el.shadowRoot!.querySelectorAll('.item-picture').length).toBe(0)
  })
})

// ---- 数量超限 ----
describe('OASUpload 数量超限', () => {
  it('超过 max 时拒绝多余文件并派发 oas-exceed（detail 含 files/max/total）', () => {
    const el = mount({ max: '1' })
    let detail: unknown
    el.addEventListener('oas-exceed', (e: Event) => (detail = (e as CustomEvent).detail))
    pick(el, [makeFile('a.txt'), makeFile('b.txt')])
    expect(el.files.length).toBe(1)
    expect(el.files[0]!.name).toBe('a.txt')
    expect(detail).toEqual({ files: [expect.any(File)], max: 1, total: 1 })
  })
})

// ---- 真实上传通道（action + XHR / custom-request） ----
/** fake XHR：单测不发起真网络，捕获请求元数据并手动驱动进度/成功/失败/中止 */
class FakeUploadXHR {
  static instances: FakeUploadXHR[] = []
  static reset(): void {
    FakeUploadXHR.instances = []
  }
  method = ''
  url = ''
  withCredentials = false
  headers: Record<string, string> = {}
  body: FormData | null = null
  status = 0
  responseText = ''
  upload: {
    onprogress: ((e: { lengthComputable: boolean; loaded: number; total: number }) => void) | null
  } = {
    onprogress: null,
  }
  onabort: (() => void) | null = null
  onerror: (() => void) | null = null
  onload: (() => void) | null = null
  constructor() {
    FakeUploadXHR.instances.push(this)
  }
  open(method: string, url: string): void {
    this.method = method
    this.url = url
  }
  setRequestHeader(k: string, v: string): void {
    this.headers[k] = v
  }
  send(body?: FormData | null): void {
    this.body = body ?? null
  }
  abort(): void {
    this.onabort?.()
  }
  progress(loaded: number, total: number): void {
    this.upload.onprogress?.({ lengthComputable: total > 0, loaded, total })
  }
  respond(status: number, text = ''): void {
    this.status = status
    this.responseText = text
    this.onload?.()
  }
  fail(): void {
    this.onerror?.()
  }
}

describe('OASUpload 真实上传通道（action + XHR）', () => {
  beforeEach(() => {
    vi.stubGlobal('XMLHttpRequest', FakeUploadXHR)
    FakeUploadXHR.reset()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('action + auto-upload：发起 XHR，FormData 携带文件（name 字段）与 data 附加字段', () => {
    const el = mount({
      action: '/upload',
      name: 'avatar',
      data: '{"uid":42}',
      'auto-upload': '',
    })
    pick(el, [makeFile('a.txt')])
    const xhr = FakeUploadXHR.instances[0]!
    expect(xhr.method).toBe('POST')
    expect(xhr.url).toBe('/upload')
    expect(xhr.body).toBeInstanceOf(FormData)
    expect(xhr.body!.get('avatar')).toBeInstanceOf(File)
    expect(xhr.body!.get('uid')).toBe('42')
  })

  it('method / headers / with-credentials 透传到 XHR', () => {
    const el = mount({
      action: '/upload',
      method: 'PUT',
      headers: '{"X-Token":"t1"}',
      'with-credentials': '',
      'auto-upload': '',
    })
    pick(el, [makeFile('a.txt')])
    const xhr = FakeUploadXHR.instances[0]!
    expect(xhr.method).toBe('PUT')
    expect(xhr.headers['X-Token']).toBe('t1')
    expect(xhr.withCredentials).toBe(true)
  })

  it('真实进度推进 percent 并派发 oas-upload；2xx 后派发 oas-success 且状态 done', () => {
    const el = mount({ action: '/upload', 'auto-upload': '' })
    const uploads: unknown[] = []
    const successes: unknown[] = []
    el.addEventListener('oas-upload', (e: Event) => uploads.push((e as CustomEvent).detail))
    el.addEventListener('oas-success', (e: Event) => successes.push((e as CustomEvent).detail))
    pick(el, [makeFile('a.txt')])
    const xhr = FakeUploadXHR.instances[0]!
    xhr.progress(50, 100)
    expect((uploads.at(-1) as { percent: number }).percent).toBe(50)
    xhr.respond(200, '{"ok":true}')
    expect(successes).toEqual([{ file: expect.any(File), response: { ok: true } }])
    expect((uploads.at(-1) as { percent: number; status: string }).percent).toBe(100)
    expect((uploads.at(-1) as { status: string }).status).toBe('done')
    expect(el.shadowRoot!.querySelector('.item.is-error')).toBeNull()
  })

  it('非 2xx 进入 error 态并派发 oas-error；retry 按钮重新发起请求（oas-retry）', () => {
    const el = mount({ action: '/upload', 'auto-upload': '' })
    const errors: unknown[] = []
    const retries: unknown[] = []
    el.addEventListener('oas-error', (e: Event) => errors.push((e as CustomEvent).detail))
    el.addEventListener('oas-retry', (e: Event) => retries.push((e as CustomEvent).detail))
    pick(el, [makeFile('a.txt')])
    FakeUploadXHR.instances[0]!.respond(500, 'boom')
    expect(el.shadowRoot!.querySelector('.item')!.classList.contains('is-error')).toBe(true)
    expect(errors[0]).toEqual({ file: expect.any(File), response: 'boom', status: 500 })
    const retry = el.shadowRoot!.querySelector<HTMLButtonElement>('.item .retry')!
    retry.click()
    expect(retries.length).toBe(1)
    expect(FakeUploadXHR.instances.length).toBe(2)
  })

  it('uploading 态取消按钮 abort 请求：派发 oas-cancel、状态回 pending', () => {
    const el = mount({ action: '/upload', 'auto-upload': '' })
    const cancels: unknown[] = []
    el.addEventListener('oas-cancel', (e: Event) => cancels.push((e as CustomEvent).detail))
    pick(el, [makeFile('a.txt')])
    expect(el.shadowRoot!.querySelectorAll('.item .cancel').length).toBe(1)
    ;(el.shadowRoot!.querySelector('.item .cancel') as HTMLElement).click()
    expect(cancels).toEqual([{ file: expect.any(File) }])
    expect(el.shadowRoot!.querySelector('.item')!.classList.contains('is-error')).toBe(false)
    expect(el.shadowRoot!.querySelector('.item .cancel')).toBeNull()
  })

  it('submit() 是 startUpload 的等价别名；abort() 无参取消全部进行中的上传', () => {
    const el = mount({ action: '/upload', multiple: '' })
    const cancels: unknown[] = []
    el.addEventListener('oas-cancel', (e: Event) => cancels.push((e as CustomEvent).detail))
    pick(el, [makeFile('a.txt'), makeFile('b.txt')])
    el.submit()
    expect(FakeUploadXHR.instances.length).toBe(2)
    el.abort()
    expect(cancels.length).toBe(2)
    expect(el.shadowRoot!.querySelectorAll('.item .cancel').length).toBe(0)
  })

  it('删除上传中的文件：先静默中止请求（不派发 oas-cancel）再移除', () => {
    const el = mount({ action: '/upload', 'auto-upload': '' })
    const cancels: unknown[] = []
    el.addEventListener('oas-cancel', (e: Event) => cancels.push((e as CustomEvent).detail))
    pick(el, [makeFile('a.txt')])
    ;(el.shadowRoot!.querySelector('.item .remove') as HTMLElement).click()
    expect(el.files.length).toBe(0)
    expect(cancels.length).toBe(0)
  })

  it('无 action 且无 custom-request 时不发起 XHR（回落模拟进度）', () => {
    vi.useFakeTimers()
    try {
      const el = mount({ 'auto-upload': '' })
      const uploads: unknown[] = []
      el.addEventListener('oas-upload', (e: Event) => uploads.push((e as CustomEvent).detail))
      pick(el, [makeFile('a.txt')])
      expect(FakeUploadXHR.instances.length).toBe(0)
      vi.advanceTimersByTime(120 * 5 + 50)
      expect((uploads.at(-1) as { status: string }).status).toBe('done')
    } finally {
      vi.useRealTimers()
    }
  })

  it('custom-request 逃生舱：接管请求通道（进度/成功/abort）', () => {
    const el = mount({ multiple: '', 'auto-upload': '' })
    let prog: ((e: { percent: number }) => void) | null = null
    let succ: ((response: unknown) => void) | null = null
    const abort = vi.fn()
    el.customRequest = (opts) => {
      prog = opts.onProgress
      succ = opts.onSuccess
      return { abort }
    }
    const successes: unknown[] = []
    el.addEventListener('oas-success', (e: Event) => successes.push((e as CustomEvent).detail))
    pick(el, [makeFile('a.txt')])
    expect(FakeUploadXHR.instances.length).toBe(0)
    prog!({ percent: 60 })
    succ!({ url: 'https://x/1' })
    expect(successes).toEqual([{ file: expect.any(File), response: { url: 'https://x/1' } }])
    pick(el, [makeFile('b.txt')])
    // 首个文件已完成（无 cancel），唯一 uploading 行的取消按钮即第二个文件
    const cancelBtn = el.shadowRoot!.querySelector('.item .cancel') as HTMLElement
    cancelBtn.click()
    expect(abort).toHaveBeenCalled()
    expect(el.shadowRoot!.querySelectorAll('.item')[1]!.classList.contains('is-error')).toBe(false)
  })
})

// ---- before-upload 钩子 ----
describe('OASUpload before-upload', () => {
  it('返回 false 拒绝文件（不进列表、不派发 oas-change）', () => {
    const el = mount()
    let changed = false
    el.addEventListener('oas-change', () => (changed = true))
    el.beforeUpload = () => false
    pick(el, [makeFile('a.txt')])
    expect(el.files.length).toBe(0)
    expect(changed).toBe(false)
  })

  it('返回 File 转换文件（transform 语义）', async () => {
    const el = mount()
    el.beforeUpload = () => new File(['x'], 'renamed.txt', { type: 'text/plain' })
    pick(el, [makeFile('a.txt')])
    await new Promise((r) => setTimeout(r, 0))
    expect(el.files.length).toBe(1)
    expect(el.files[0]!.name).toBe('renamed.txt')
  })

  it('异步 Promise 拒绝/放行', async () => {
    const el = mount()
    el.beforeUpload = async (f) => f.name.endsWith('.png')
    pick(el, [makeFile('a.txt'), makeFile('b.png', 'image/png')])
    await new Promise((r) => setTimeout(r, 0))
    expect(el.files.length).toBe(1)
    expect(el.files[0]!.name).toBe('b.png')
  })

  it('before-upload 抛异常视同拒绝', async () => {
    const el = mount()
    el.beforeUpload = () => {
      throw new Error('bad')
    }
    pick(el, [makeFile('a.txt')])
    await new Promise((r) => setTimeout(r, 0))
    expect(el.files.length).toBe(0)
  })
})

// ---- max-size 大小限制 ----
describe('OASUpload max-size', () => {
  it('超过 max-size（字节）拒绝并派发 oas-exceed（type: size）', () => {
    const el = mount({ 'max-size': '1024' })
    let detail: unknown
    el.addEventListener('oas-exceed', (e: Event) => (detail = (e as CustomEvent).detail))
    pick(el, [makeFile('big.txt', 'text/plain', 2048)])
    expect(el.files.length).toBe(0)
    expect(detail).toEqual({
      files: [expect.any(File)],
      type: 'size',
      maxSize: 1024,
      total: 0,
    })
  })

  it('max-size 支持单位解析（2KB = 2048 字节）', () => {
    const el = mount({ 'max-size': '2KB' })
    let detail: any
    el.addEventListener('oas-exceed', (e: Event) => (detail = (e as CustomEvent).detail))
    pick(el, [makeFile('big.txt', 'text/plain', 2049)])
    expect(detail.maxSize).toBe(2048)
  })

  it('max-size 支持 IEC 写法（2KiB = 2048 字节、2TB = 2×1024⁴）', () => {
    // 用户照新的显示文案写 `2KiB` 时不能被静默当成「无限制」
    const kib = mount({ 'max-size': '2KiB' })
    let kibDetail: any
    kib.addEventListener('oas-exceed', (e: Event) => (kibDetail = (e as CustomEvent).detail))
    pick(kib, [makeFile('big.bin', 'application/octet-stream', 3 * 1024)])
    expect(kib.files.length).toBe(0)
    expect(kibDetail).toEqual({
      files: [expect.any(File)],
      type: 'size',
      maxSize: 2048,
      total: 0,
    })

    const tib = mount({ 'max-size': '2TB' })
    let tibDetail: any
    tib.addEventListener('oas-exceed', (e: Event) => (tibDetail = (e as CustomEvent).detail))
    // 不真实分配 TB 级内存：fixture 只覆写 size（组件只读 File.size）
    const huge = makeFile('huge.bin', 'application/octet-stream')
    Object.defineProperty(huge, 'size', { value: 2 * 1024 ** 4 + 1 })
    pick(tib, [huge])
    expect(tibDetail.maxSize).toBe(2 * 1024 ** 4)
  })

  it('max-size 支持 TiB / PiB / EiB（均按 1024 进制，1.5TiB = 1.5×1024⁴）', () => {
    const tib = mount({ 'max-size': '1.5TiB' })
    let tibDetail: any
    tib.addEventListener('oas-exceed', (e: Event) => (tibDetail = (e as CustomEvent).detail))
    // 不真实分配 TB 级内存：fixture 只覆写 size（组件只读 File.size）
    const over = makeFile('over.bin', 'application/octet-stream')
    Object.defineProperty(over, 'size', { value: 1.5 * 1024 ** 4 + 1 })
    pick(tib, [over])
    expect(tib.files.length).toBe(0)
    expect(tibDetail?.maxSize).toBe(1.5 * 1024 ** 4)

    const pib = mount({ 'max-size': '2PiB' })
    let pibDetail: any
    pib.addEventListener('oas-exceed', (e: Event) => (pibDetail = (e as CustomEvent).detail))
    const over2 = makeFile('over2.bin', 'application/octet-stream')
    Object.defineProperty(over2, 'size', { value: 2 * 1024 ** 5 + 1 })
    pick(pib, [over2])
    expect(pibDetail?.maxSize).toBe(2 * 1024 ** 5)

    const eib = mount({ 'max-size': '1EiB' })
    let eibDetail: any
    eib.addEventListener('oas-exceed', (e: Event) => (eibDetail = (e as CustomEvent).detail))
    const over3 = makeFile('over3.bin', 'application/octet-stream')
    // 2^60 精确可表示，但 +1 超出该量级 ULP=256：用 2 EiB 作为超限样本
    Object.defineProperty(over3, 'size', { value: 2 * 1024 ** 6 })
    pick(eib, [over3])
    expect(eibDetail?.maxSize).toBe(1024 ** 6)
  })

  it('max-size 乘积溢出（极大数字 × TB → Infinity）夹到 MAX_SAFE_INTEGER，不变成「不限制」', () => {
    // 1e308 本身是有限数，×1024⁴ 后超出双精度范围 → 旧实现 Math.round(Infinity) 让上限失效
    const el = mount({ 'max-size': `${'1'}${'0'.repeat(308)}TB` })
    let detail: any
    el.addEventListener('oas-exceed', (e: Event) => (detail = (e as CustomEvent).detail))
    const huge = makeFile('huge.bin', 'application/octet-stream')
    Object.defineProperty(huge, 'size', { value: 1e20 })
    pick(el, [huge])
    expect(el.files.length, '上限溢出不应退化为无限制').toBe(0)
    expect(detail?.maxSize).toBe(Number.MAX_SAFE_INTEGER)
  })

  it('max-size 解析层溢出（≥309 位数字 → parseFloat 得 Infinity）同样夹到 MAX_SAFE_INTEGER', () => {
    // 400 位纯数字超出双精度范围：parseFloat 直接返回 Infinity，旧实现按「非法」放行为不限制
    const el = mount({ 'max-size': '9'.repeat(400) })
    let detail: any
    el.addEventListener('oas-exceed', (e: Event) => (detail = (e as CustomEvent).detail))
    // 2^60 字节（1 EiB）超过 MAX_SAFE_INTEGER：夹取后必须被拒，不能退化成「不限制」
    const huge = makeFile('huge.bin', 'application/octet-stream')
    Object.defineProperty(huge, 'size', { value: 2 ** 60 })
    pick(el, [huge])
    expect(el.files.length, '解析层溢出不应退化为无限制').toBe(0)
    expect(detail?.maxSize).toBe(Number.MAX_SAFE_INTEGER)
  })

  it('max-size 解析层溢出夹取后，上限内的普通文件仍正常通过', () => {
    // 夹到 8 PiB 级别的有限上限：2 字节文件本就在上限内，与「不限制」的区别是超限文件会被拒
    const el = mount({ 'max-size': '9'.repeat(400) })
    pick(el, [makeFile('two.bin', 'application/octet-stream', 2)])
    expect(el.files.length).toBe(1)
  })

  it('max-size 显式空值 / 纯空白仍为「不限制」', () => {
    const empty = mount({ 'max-size': '' })
    pick(empty, [makeFile('ok.bin', 'application/octet-stream', 1024)])
    expect(empty.files.length, '空属性仍表示不限制').toBe(1)

    const blank = mount({ 'max-size': '   ' })
    pick(blank, [makeFile('ok2.bin', 'application/octet-stream', 1024)])
    expect(blank.files.length, '纯空白仍表示不限制').toBe(1)
  })

  it('max-size 舍入到 0（0.4B）按 1 字节生效；显式 0 仍是「不限制」', () => {
    const sub = mount({ 'max-size': '0.4B' })
    let detail: any
    sub.addEventListener('oas-exceed', (e: Event) => (detail = (e as CustomEvent).detail))
    // 1 字节正好等于按 1 字节处理后的上限，不应被拒
    pick(sub, [makeFile('one.bin', 'application/octet-stream', 1)])
    expect(sub.files.length).toBe(1)
    pick(sub, [makeFile('two.bin', 'application/octet-stream', 2)])
    expect(sub.files.length, '0.4B 不应退化为无限制').toBe(1)
    expect(detail?.maxSize).toBe(1)

    const zero = mount({ 'max-size': '0' })
    pick(zero, [makeFile('ok.bin', 'application/octet-stream', 1024)])
    expect(zero.files.length, '显式 0 仍表示不限制').toBe(1)
  })

  it('max-size 无法解析时 devWarn 一次（不静默放行），语义明确为「不限制」', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const el = mount({ 'max-size': '2ZB', multiple: '' })
      pick(el, [makeFile('a.bin')])
      pick(el, [makeFile('b.bin')])
      // 非法 = 不限制（不误判为某个字节上限）；但必须显式告警，不能静默降级
      expect(el.files.length).toBe(2)
      const calls = warn.mock.calls.filter((c) => String(c[0]).includes('max-size'))
      expect(calls.length, '同一非法值只告警一次，避免逐次选文件刷屏').toBe(1)
      expect(String(calls[0]![0])).toContain('2ZB')
      expect(String(calls[0]![0])).toContain('不限制')
    } finally {
      warn.mockRestore()
    }
  })

  it('未超限文件正常进入列表', () => {
    const el = mount({ 'max-size': '1MB' })
    pick(el, [makeFile('ok.txt', 'text/plain', 1024 * 512)])
    expect(el.files.length).toBe(1)
  })
})

// ---- directory / paste / show-file-list ----
describe('OASUpload directory / paste / show-file-list', () => {
  it('directory：input 落 webkitdirectory，列表显示相对路径', () => {
    const el = mount({ directory: '' })
    expect((inputOf(el) as unknown as { webkitdirectory: boolean }).webkitdirectory).toBe(true)
    const f = makeFile('a.txt')
    Object.defineProperty(f, 'webkitRelativePath', { value: 'docs/a.txt' })
    pick(el, [f])
    expect(el.shadowRoot!.querySelector('.item .name')!.textContent).toContain('docs/a.txt')
  })

  it('paste：组件上粘贴文件进列表（preventDefault）', () => {
    const el = mount({ paste: '' })
    const e = new Event('paste', { bubbles: true, cancelable: true })
    Object.defineProperty(e, 'clipboardData', {
      value: { files: [makeFile('p.png', 'image/png')] },
    })
    el.dispatchEvent(e)
    expect(el.files.length).toBe(1)
    expect(e.defaultPrevented).toBe(true)
  })

  it('未开 paste 时粘贴不拦截', () => {
    const el = mount()
    const e = new Event('paste', { bubbles: true, cancelable: true })
    Object.defineProperty(e, 'clipboardData', {
      value: { files: [makeFile('p.png', 'image/png')] },
    })
    el.dispatchEvent(e)
    expect(el.files.length).toBe(0)
    expect(e.defaultPrevented).toBe(false)
  })

  it('show-file-list="false"：隐藏列表只留触发区', () => {
    const el = mount({ 'show-file-list': 'false' })
    pick(el, [makeFile('a.txt')])
    const list = el.shadowRoot!.querySelector<HTMLElement>('.list')!
    expect(list.hidden).toBe(true)
    expect(el.files.length).toBe(1)
  })
})

// ---- capture（移动端直调相机：透传 file input 的 capture；桌面浏览器按规范忽略）----
describe('OASUpload capture', () => {
  it('缺省：input 不带 capture 属性', () => {
    const el = mount()
    expect(inputOf(el).hasAttribute('capture')).toBe(false)
  })

  it('布尔在场（无值）：input.capture = user', () => {
    const el = mount({ capture: '' })
    expect(inputOf(el).getAttribute('capture')).toBe('user')
  })

  it('capture="user" / "environment" 原样透传到 input', () => {
    const front = mount({ capture: 'user' })
    expect(inputOf(front).getAttribute('capture')).toBe('user')
    const back = mount({ capture: 'environment' })
    expect(inputOf(back).getAttribute('capture')).toBe('environment')
  })

  it('capture="false"：显式关闭不输出（input 无 capture）', () => {
    const el = mount({ capture: 'false' })
    expect(inputOf(el).hasAttribute('capture')).toBe(false)
  })

  it('运行时增删即时同步', () => {
    const el = mount()
    expect(inputOf(el).hasAttribute('capture')).toBe(false)
    el.setAttribute('capture', 'environment')
    expect(inputOf(el).getAttribute('capture')).toBe('environment')
    el.removeAttribute('capture')
    expect(inputOf(el).hasAttribute('capture')).toBe(false)
  })
})

// ---- tip / trigger / item 插槽 ----
describe('OASUpload 插槽（tip / trigger / item）', () => {
  it('tip 属性渲染提示文案', () => {
    const el = mount({ tip: '只能上传 jpg/png，不超过 500KB' })
    const tip = el.shadowRoot!.querySelector<HTMLElement>('.tip')!
    expect(tip.textContent).toBe('只能上传 jpg/png，不超过 500KB')
    expect(tip.hidden).toBe(false)
  })

  it('template[slot="tip"] 克隆渲染（属性缺席时）', () => {
    const el = mount()
    const tpl = document.createElement('template')
    tpl.setAttribute('slot', 'tip')
    tpl.innerHTML = '<b>拖拽或粘贴截图</b>'
    el.appendChild(tpl)
    el.setAttribute('accept', '.png') // 触发 update 重渲
    expect(el.shadowRoot!.querySelector('.tip')!.textContent).toBe('拖拽或粘贴截图')
  })

  it('trigger 插槽替换默认拖拽区内容，点击仍打开文件选择', async () => {
    const el = mount()
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.setAttribute('slot', 'trigger')
    btn.textContent = '选择文件'
    el.appendChild(btn)
    await new Promise((r) => setTimeout(r, 0))
    // 具名插槽接管：slot 有分配节点（默认 icon/hint 为 fallback 不再渲染）
    const slot = el.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="trigger"]')!
    expect(slot.assignedNodes().length).toBe(1)
    const zone = el.shadowRoot!.querySelector<HTMLElement>('.zone')!
    expect(zone.getAttribute('role')).toBe('button')
    const input = inputOf(el)
    const clickSpy = vi.spyOn(input, 'click')
    btn.click()
    expect(clickSpy).toHaveBeenCalled()
  })

  it('template[slot="trigger"] 克隆渲染（native slot 对 template 元素不生效——会整块空白，需显式克隆通道）', async () => {
    const el = mount()
    const tpl = document.createElement('template')
    tpl.setAttribute('slot', 'trigger')
    tpl.innerHTML = '<img class="my-avatar" alt="头像预览"><span class="my-hint">点击或拖拽上传头像</span>'
    el.appendChild(tpl)
    el.setAttribute('accept', 'image/*') // 触发 update 重渲（静态 demo 模板在 connect 前已存在，同一通道）
    await new Promise((r) => setTimeout(r, 0))
    const slot = el.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="trigger"]')!
    // template 元素被分配到 slot 也渲染不出内容（inert）→ 克隆通道接管：slot 隐藏、克隆容器显示
    expect(slot.hidden).toBe(true)
    const cloneBox = el.shadowRoot!.querySelector<HTMLElement>('.trigger-tpl')!
    expect(cloneBox.hidden).toBe(false)
    expect(cloneBox.querySelectorAll('.my-avatar').length).toBe(1)
    expect(cloneBox.querySelector('.my-hint')?.textContent).toBe('点击或拖拽上传头像')
    // 克隆内容在 shadow 内 → zone 点击路径开文件选择（不依赖 light DOM 冒泡转发）
    const input = inputOf(el)
    const clickSpy = vi.spyOn(input, 'click')
    cloneBox.querySelector('.my-hint')!.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(clickSpy).toHaveBeenCalled()
  })

  it('template[slot="item"] 克隆进每行，[data-item-name]/[data-item-size] 绑定', () => {
    const el = mount()
    const tpl = document.createElement('template')
    tpl.setAttribute('slot', 'item')
    tpl.innerHTML = '<span class="row-badge">📄</span><b data-item-name></b><i data-item-size></i>'
    el.appendChild(tpl)
    el.files = [makeFile('a.txt', 'text/plain', 2048)]
    const item = el.shadowRoot!.querySelector('.item')!
    expect(item.querySelectorAll('.row-badge').length).toBe(1)
    expect(item.querySelector('[data-item-name]')!.textContent).toBe('a.txt')
    // Task 9C：模板绑定同样跟随 IEC 单位（旧断言 `2.0 KB` 按新契约重算）
    expect(item.querySelector('[data-item-size]')!.textContent).toBe('2.0 KiB')
  })
})

// ---- list/picture 模式预览入口 ----
describe('OASUpload list/picture 预览入口与回显初值', () => {
  beforeEach(() => {
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: vi.fn(() => 'blob:mock-url'),
      revokeObjectURL: vi.fn(),
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('list 模式点文件名打开预览浮层并派发 oas-preview', () => {
    const el = mount()
    el.files = [makeFile('a.png', 'image/png')]
    let detail: unknown
    el.addEventListener('oas-preview', (e: Event) => (detail = (e as CustomEvent).detail))
    const nameBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('.item .name-btn')!
    nameBtn.click()
    expect(detail).toEqual({ file: expect.any(File), url: 'blob:mock-url' })
    expect(el.shadowRoot!.querySelector<HTMLElement>('.preview-mask')!.hidden).toBe(false)
  })

  it('picture 模式同样有文件名预览入口', () => {
    const el = mount({ 'list-type': 'picture' })
    el.files = [makeFile('a.png', 'image/png')]
    const nameBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('.item-picture .name-btn')!
    nameBtn.click()
    expect(el.shadowRoot!.querySelector<HTMLElement>('.preview-mask')!.hidden).toBe(false)
  })

  it('非图片预览浮层显示 IEC 大小（KiB）', () => {
    const el = mount()
    el.files = [makeFile('a.txt', 'text/plain', 1536)]
    el.shadowRoot!.querySelector<HTMLButtonElement>('.item .name-btn')!.click()
    expect(el.shadowRoot!.querySelector('.preview-size')!.textContent).toBe('1.5 KiB')
  })

  it('回显初值 {name,url}：渲染 done 态行，预览走远程 url', () => {
    const el = mount()
    let detail: unknown
    el.addEventListener('oas-preview', (e: Event) => (detail = (e as CustomEvent).detail))
    el.files = [{ name: 'logo.png', url: 'https://cdn.example.com/logo.png' }]
    const item = el.shadowRoot!.querySelector('.item')!
    expect(item.textContent).toContain('logo.png')
    expect(item.classList.contains('is-error')).toBe(false)
    const progress = item.querySelector('[part="progress"]')!
    expect(progress.getAttribute('percent')).toBe('100')
    ;(item.querySelector('.name-btn') as HTMLElement).click()
    expect(detail).toEqual({
      file: { name: 'logo.png', url: 'https://cdn.example.com/logo.png' },
      url: 'https://cdn.example.com/logo.png',
    })
  })

  it('defaultFiles property 同样支持回显初值', () => {
    const el = mount()
    el.defaultFiles = [{ name: 'a.txt', url: 'https://x/a.txt' }]
    expect(el.files.length).toBe(1)
    expect(el.shadowRoot!.querySelector('.item')!.textContent).toContain('a.txt')
  })
})

// ---- replace 替换语义 ----
describe('OASUpload replace', () => {
  it('max=1 + replace：新文件替换旧文件（派发 oas-remove）', () => {
    const el = mount({ max: '1', replace: '' })
    const removes: unknown[] = []
    el.addEventListener('oas-remove', (e: Event) => removes.push((e as CustomEvent).detail))
    pick(el, [makeFile('a.txt')])
    pick(el, [makeFile('b.txt')])
    expect(el.files.length).toBe(1)
    expect(el.files[0]!.name).toBe('b.txt')
    expect(removes.length).toBe(1)
    expect((removes[0] as { file: File }).file.name).toBe('a.txt')
  })

  it('非 multiple + replace：单选场景同样替换', () => {
    const el = mount({ replace: '' })
    pick(el, [makeFile('a.txt')])
    pick(el, [makeFile('b.txt')])
    expect(el.files.length).toBe(1)
    expect(el.files[0]!.name).toBe('b.txt')
  })

  it('无 replace 时维持拒绝语义（不替换）', () => {
    const el = mount({ max: '1' })
    pick(el, [makeFile('a.txt')])
    pick(el, [makeFile('b.txt')])
    expect(el.files[0]!.name).toBe('a.txt')
  })
})

// ---- picture-card error 态 ----
describe('OASUpload picture-card error 态', () => {
  beforeEach(() => {
    vi.stubGlobal('XMLHttpRequest', FakeUploadXHR)
    FakeUploadXHR.reset()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('失败卡片进入 is-error 并提供重试按钮', () => {
    const el = mount({ action: '/upload', 'list-type': 'picture-card', 'auto-upload': '' })
    pick(el, [makeFile('a.png', 'image/png')])
    FakeUploadXHR.instances[0]!.respond(500, 'boom')
    const card = el.shadowRoot!.querySelector('.card')!
    expect(card.classList.contains('is-error')).toBe(true)
    expect(card.querySelectorAll('.act.retry').length).toBe(1)
    ;(card.querySelector('.act.retry') as HTMLElement).click()
    expect(FakeUploadXHR.instances.length).toBe(2)
  })
})

// ---- picture-card 触屏适配（pointer: coarse 无 hover，操作层须常显 + 触控热区 ≥44px）----
describe('OASUpload picture-card 触屏', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('样式表包含 coarse 规则：删除×常显、失败/上传中操作层常显、操作钮 44px 热区', () => {
    const el = mount({ 'list-type': 'picture-card' })
    el.files = [makeFile('a.png', 'image/png')]
    const css = el.shadowRoot!.querySelector('style')!.textContent!
    expect(css).toContain('@media (pointer: coarse)')
    expect(css).toContain('var(--oas-touch-target-min, 44px)')
    // 删除×触屏常显（无 hover 可依赖）
    expect(css).toContain('.card.is-error .actions')
    expect(css).toContain('.card.is-uploading .actions')
    // 删除×/操作钮视觉尺寸不动，::after 透明扩展出 ≥44px 热区（token 驱动）
    expect(css).toContain('calc((20px - var(--oas-touch-target-min, 44px)) / 2)')
    expect(css).toContain('calc((28px - var(--oas-touch-target-min, 44px)) / 2)')
  })

  it('上传中卡片带 is-uploading 类名（触屏操作遮罩常显的定位锚）', () => {
    const el = mount({ 'list-type': 'picture-card' })
    el.files = [makeFile('a.png', 'image/png')]
    el.startUpload() // 无 action/custom-request → 模拟通道，立即进入 uploading
    const card = el.shadowRoot!.querySelector('.card')!
    expect(card.classList.contains('is-uploading')).toBe(true)
  })
})

// ---- form-associated（原生表单集成）----
describe('OASUpload form-associated（原生表单集成）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function zoneOf(el: OASUpload): HTMLElement {
    return el.shadowRoot!.querySelector('.zone')!
  }

  /** happy-dom 不支持 attachInternals → 替身注入验证 plumbing；真实原生关联走浏览器 e2e */
  function mountWithFake(attrs: Record<string, string> = {}): {
    el: OASUpload
    fake: { setFormValue: ReturnType<typeof vi.fn>; setValidity: ReturnType<typeof vi.fn> }
  } {
    const el = new OASUpload()
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    el.setAttribute('portal', 'off') // 原位路径（同 mount 守卫）
    const fake = { setFormValue: vi.fn(), setValidity: vi.fn(), labels: null, form: null }
    ;(el as unknown as { internals_: unknown }).internals_ = fake
    document.body.appendChild(el)
    return { el, fake }
  }

  it('静态声明 formAssociated = true；required/name 进入 observedAttributes；无 ElementInternals 环境降级', () => {
    expect((OASUpload as unknown as { formAssociated: boolean }).formAssociated).toBe(true)
    expect(OASUpload.observedAttributes).toEqual(expect.arrayContaining(['required', 'name']))
    const el = mount()
    expect(el.labels).toBeNull()
    expect(el.form).toBeNull()
  })

  it('单文件：FormData 一条 File entry（key 取 name 属性）；无文件提交 null', () => {
    const { el, fake } = mountWithFake({ name: 'attachment' })
    pick(el, [makeFile('a.txt')])
    const arg = fake.setFormValue.mock.calls.at(-1)?.[0]
    expect(arg).toBeInstanceOf(FormData)
    const entries = (arg as FormData).getAll('attachment')
    expect(entries.length).toBe(1)
    expect(entries[0]).toBeInstanceOf(File)
    expect((entries[0] as File).name).toBe('a.txt')

    const empty = mountWithFake({ name: 'attachment' })
    empty.el.setAttribute('tip', 'x') // 触发 update → 同步 FormData
    expect(empty.fake.setFormValue).toHaveBeenLastCalledWith(null)
  })

  it('多文件：同名多条 File entry（原生多文件提交语义）', () => {
    const { el, fake } = mountWithFake({ name: 'files', multiple: '' })
    pick(el, [makeFile('a.txt'), makeFile('b.txt')])
    const arg = fake.setFormValue.mock.calls.at(-1)?.[0]
    expect(arg).toBeInstanceOf(FormData)
    const entries = (arg as FormData).getAll('files') as File[]
    expect(entries.map((f) => f.name)).toEqual(['a.txt', 'b.txt'])
  })

  it('回显记录（{name,url}）不进 FormData（全部为回显时提交 null）', () => {
    const { el, fake } = mountWithFake({ name: 'logo' })
    el.files = [{ name: 'logo.png', url: 'https://cdn.example.com/logo.png' }]
    expect(fake.setFormValue).toHaveBeenLastCalledWith(null)
  })

  it('移除文件后同步：FormData 跟随列表减少；清空后为 null', () => {
    const { el, fake } = mountWithFake({ name: 'files', multiple: '' })
    pick(el, [makeFile('a.txt'), makeFile('b.txt')])
    el.shadowRoot!.querySelector<HTMLButtonElement>('.remove')!.click()
    const arg = fake.setFormValue.mock.calls.at(-1)?.[0] as FormData
    expect(arg).toBeInstanceOf(FormData)
    expect((arg.getAll('files') as File[]).map((f) => f.name)).toEqual(['b.txt'])
    // 受控清空（files = []）→ FormData 不含此项
    el.files = []
    expect(fake.setFormValue).toHaveBeenLastCalledWith(null)
  })

  it('formResetCallback：恢复初始 defaultFiles 基线，不派发事件，FormData 回基线', () => {
    const { el, fake } = mountWithFake({ name: 'files', multiple: '' })
    el.defaultFiles = [makeFile('base.txt')]
    let changes = 0
    el.addEventListener('oas-change', () => changes++)
    pick(el, [makeFile('a.txt')])
    expect(el.files.map((f) => f.name)).toEqual(['base.txt', 'a.txt'])
    el.formResetCallback()
    expect(el.files.map((f) => f.name)).toEqual(['base.txt'])
    const arg = fake.setFormValue.mock.calls.at(-1)?.[0] as FormData
    expect((arg.getAll('files') as File[]).map((f) => f.name)).toEqual(['base.txt'])
    // 计数 = 1 全部来自 pick；reset 本身不再派发（与原生 reset 一致）
    expect(changes, 'reset 不派发 oas-change').toBe(1)
  })

  it('required：无文件 valueMissing（message 非空），选文件后恢复合法', () => {
    const { el, fake } = mountWithFake({ required: '', name: 'files' })
    el.setAttribute('tip', 'x') // 触发 update → 校验链同步
    // flag 为 true 时 message 按 Chromium 契约必须非空
    const missing = fake.setValidity.mock.calls.at(-1)
    expect(missing?.[0]).toEqual({ valueMissing: true })
    expect(typeof missing?.[1]).toBe('string')
    expect(missing?.[1] as string).toMatch(/\S/)
    pick(el, [makeFile('a.txt')])
    expect(fake.setValidity).toHaveBeenLastCalledWith({})
  })

  it('formDisabledCallback：表单链路禁用并入（不回写 disabled 属性防自锁），解除后恢复', () => {
    const el = mount()
    el.formDisabledCallback(true)
    expect(el.hasAttribute('disabled'), '不回写 disabled 属性（自锁防线）').toBe(false)
    expect(zoneOf(el).getAttribute('aria-disabled')).toBe('true')
    expect(inputOf(el).disabled).toBe(true)
    el.formDisabledCallback(false)
    expect(zoneOf(el).getAttribute('aria-disabled')).toBe('false')
    expect(inputOf(el).disabled).toBe(false)
  })

  it('label 点击（派到宿主的合成 click）打开文件选择器；disabled 拦截', () => {
    const el = mount()
    const spy = vi.spyOn(inputOf(el), 'click')
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(spy).toHaveBeenCalledTimes(1)

    const disabled = mount({ disabled: '' })
    const spyDisabled = vi.spyOn(inputOf(disabled), 'click')
    disabled.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(spyDisabled).not.toHaveBeenCalled()
  })

  it('shadow 内 zone 点击不重复激活（composedPath 起点≠宿主时跳过，防双开文件对话框）', () => {
    const el = mount()
    const spy = vi.spyOn(inputOf(el), 'click')
    zoneOf(el).click()
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('focus() 转递到 shadow 内触发区（zone）', () => {
    const el = mount()
    const spy = vi.spyOn(zoneOf(el), 'focus')
    el.focus()
    expect(spy).toHaveBeenCalledTimes(1)
  })
})

describe('OASUpload oas-progress（进度事件通道，PRD P2）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('模拟上传通道：oas-progress 随 percent 推进派发，detail { file, percent }，收尾 100', () => {
    vi.useFakeTimers()
    try {
      const el = mount({ 'auto-upload': '' })
      const progresses: Array<{ file: unknown; percent: number }> = []
      el.addEventListener('oas-progress', (e: Event) => progresses.push((e as CustomEvent).detail))
      pick(el, [makeFile('a.txt')])
      vi.advanceTimersByTime(120 * 5 + 50)
      expect(progresses.length, '5 个进度节点（20→100）').toBe(5)
      expect(progresses[0]!.file).toBeInstanceOf(File)
      expect(progresses[0]!.percent).toBe(20)
      expect(progresses.at(-1)!.percent).toBe(100)
      // 单调不回退
      const mono = progresses.every((p, i) => i === 0 || p.percent >= progresses[i - 1]!.percent)
      expect(mono).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it('真实 XHR 通道：onProgress 派发 oas-progress；成功收尾派发 percent=100', () => {
    vi.stubGlobal('XMLHttpRequest', FakeUploadXHR)
    FakeUploadXHR.reset()
    try {
      const el = mount({ action: '/upload', 'auto-upload': '' })
      const progresses: Array<{ file: unknown; percent: number }> = []
      el.addEventListener('oas-progress', (e: Event) => progresses.push((e as CustomEvent).detail))
      pick(el, [makeFile('a.txt')])
      FakeUploadXHR.instances[0]!.progress(50, 100)
      expect(progresses.length).toBe(1)
      expect(progresses[0]).toEqual({ file: expect.any(File), percent: 50 })
      FakeUploadXHR.instances[0]!.respond(200, '{"ok":true}')
      expect(progresses.at(-1)!.percent).toBe(100)
      expect(progresses.length).toBe(2)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('custom-request 通道：onProgress 回调派发 oas-progress', () => {
    const el = mount({ 'auto-upload': '' })
    const progresses: Array<{ file: unknown; percent: number }> = []
    el.addEventListener('oas-progress', (e: Event) => progresses.push((e as CustomEvent).detail))
    el.customRequest = ({ onProgress, onSuccess }) => {
      onProgress({ percent: 40 })
      onProgress({ percent: 80 })
      onSuccess({ ok: true })
      return { abort: () => {} }
    }
    pick(el, [makeFile('a.txt')])
    expect(
      progresses.map((p) => p.percent),
      'onProgress 逐步派发，onSuccess 收尾 100',
    ).toEqual([40, 80, 100])
    expect(progresses[0]!.file).toBeInstanceOf(File)
  })
})

describe('crop 裁剪（picture/picture-card + accept 图片）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  function cropMask(el: OASUpload): HTMLElement {
    return el.shadowRoot!.querySelector<HTMLElement>('.crop-mask')!
  }

  function cropDialog(el: OASUpload): HTMLElement {
    return el.shadowRoot!.querySelector<HTMLElement>('.crop-dialog')!
  }

  function cropFrame(el: OASUpload): HTMLElement {
    return el.shadowRoot!.querySelector<HTMLElement>('.crop-frame')!
  }

  function zoomText(el: OASUpload): string {
    return el.shadowRoot!.querySelector<HTMLElement>('.crop-zoom-text')!.textContent ?? ''
  }

  /** 确认导出走 toBlob 桩：同步回调，产出可断言的 png Blob */
  function stubToBlob(blob: Blob): void {
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(((cb: (b: Blob | null) => void) => {
      cb(blob)
    }) as HTMLCanvasElement['toBlob'])
  }

  async function flush(): Promise<void> {
    await new Promise((r) => setTimeout(r, 0))
  }

  it('crop 激活条件：crop + picture 形态 + accept 图片——picture-card 下选择先弹裁剪、不入列', () => {
    const el = mount({ crop: '', 'list-type': 'picture-card', accept: 'image/*' })
    pick(el, [makeFile('a.png', 'image/png')])
    expect(cropMask(el).hasAttribute('hidden'), '裁剪对话框打开').toBe(false)
    expect(cropDialog(el).getAttribute('role')).toBe('dialog')
    expect(cropDialog(el).getAttribute('aria-modal')).toBe('true')
    expect(el.files.length, '确认前不入列').toBe(0)
  })

  it('list-type=list 时 crop 不激活（直通入列，无对话框）', () => {
    const el = mount({ crop: '', accept: 'image/*' })
    pick(el, [makeFile('a.png', 'image/png')])
    expect(cropMask(el).hasAttribute('hidden')).toBe(true)
    expect(el.files.length).toBe(1)
  })

  it('crop 开但 accept 无图片 / 未设 accept 时不激活（直通入列）', () => {
    const elNoImage = mount({ crop: '', 'list-type': 'picture-card', accept: '.pdf' })
    pick(elNoImage, [makeFile('b.pdf', 'application/pdf')])
    expect(cropMask(elNoImage).hasAttribute('hidden')).toBe(true)
    expect(elNoImage.files.length).toBe(1)

    const elNoAccept = mount({ crop: '', 'list-type': 'picture-card' })
    pick(elNoAccept, [makeFile('c.png', 'image/png')])
    expect(cropMask(elNoAccept).hasAttribute('hidden')).toBe(true)
    expect(elNoAccept.files.length).toBe(1)
  })

  it('accept 混合（图片 + 非图片）：图片走裁剪，非图片直通入列', () => {
    const el = mount({ crop: '', 'list-type': 'picture-card', accept: 'image/*,.pdf' })
    pick(el, [makeFile('d.pdf', 'application/pdf'), makeFile('e.png', 'image/png')])
    expect(cropMask(el).hasAttribute('hidden'), '图片弹裁剪').toBe(false)
    expect(
      el.files.map((f) => f.name),
      '非图片已直通入列',
    ).toEqual(['d.pdf'])
  })

  it('confirm：canvas 离屏结果（Blob→File）入列代替原图 + oas-crop { file, blob } + oas-change', async () => {
    stubToBlob(new Blob(['cropped-bytes'], { type: 'image/png' }))
    const el = mount({ crop: '', 'list-type': 'picture-card', accept: 'image/*' })
    const original = makeFile('photo.png', 'image/png', 2048)
    const crops: Array<{ file: unknown; blob: unknown }> = []
    const changes: unknown[] = []
    el.addEventListener('oas-crop', (e) => crops.push((e as CustomEvent).detail))
    el.addEventListener('oas-change', (e) => changes.push((e as CustomEvent).detail))
    pick(el, [original])
    el.shadowRoot!.querySelector<HTMLButtonElement>('.crop-ok')!.click()
    await flush()
    expect(crops.length, 'oas-crop 派发').toBe(1)
    expect(crops[0]!.file).toBe(original)
    expect(crops[0]!.blob).toBeInstanceOf(Blob)
    expect(el.files.length).toBe(1)
    expect(el.files[0]!.name, '裁剪结果入列（扩展名跟随导出 MIME）').toBe('photo.png')
    expect((el.files[0] as File).type).toBe('image/png')
    expect(changes.length, '入列后派发 oas-change').toBe(1)
    expect(cropMask(el).hasAttribute('hidden'), '确认后对话框关闭').toBe(true)
  })

  it('导出 MIME 与原名扩展不一致时改名跟随（gif→png）', async () => {
    stubToBlob(new Blob(['x'], { type: 'image/png' }))
    const el = mount({ crop: '', 'list-type': 'picture', accept: 'image/*' })
    pick(el, [makeFile('anim.gif', 'image/gif')])
    el.shadowRoot!.querySelector<HTMLButtonElement>('.crop-ok')!.click()
    await flush()
    expect(el.files[0]!.name).toBe('anim.png')
    expect((el.files[0] as File).type).toBe('image/png')
  })

  it('cancel：不入列、不派发 oas-change，对话框关闭（队列中后续文件继续）', () => {
    const el = mount({ crop: '', 'list-type': 'picture-card', accept: 'image/*' })
    const changes: unknown[] = []
    el.addEventListener('oas-change', (e) => changes.push((e as CustomEvent).detail))
    pick(el, [makeFile('a.png', 'image/png')])
    el.shadowRoot!.querySelector<HTMLButtonElement>('.crop-cancel')!.click()
    expect(el.files.length, '取消不入列').toBe(0)
    expect(changes.length).toBe(0)
    expect(cropMask(el).hasAttribute('hidden')).toBe(true)
  })

  it('Esc 取消裁剪（不入列）', () => {
    const el = mount({ crop: '', 'list-type': 'picture-card', accept: 'image/*' })
    pick(el, [makeFile('a.png', 'image/png')])
    expect(cropMask(el).hasAttribute('hidden')).toBe(false)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(cropMask(el).hasAttribute('hidden')).toBe(true)
    expect(el.files.length).toBe(0)
  })

  it('批量多选：逐张裁剪（确认第一张后第二张对话框继续）', async () => {
    stubToBlob(new Blob(['x'], { type: 'image/png' }))
    const el = mount({ crop: '', 'list-type': 'picture-card', accept: 'image/*', multiple: '' })
    pick(el, [makeFile('1.png', 'image/png'), makeFile('2.png', 'image/png')])
    expect(cropMask(el).hasAttribute('hidden'), '第一张对话框').toBe(false)
    el.shadowRoot!.querySelector<HTMLButtonElement>('.crop-ok')!.click()
    await flush()
    expect(el.files.length, '第一张已入列').toBe(1)
    expect(cropMask(el).hasAttribute('hidden'), '第二张对话框自动接续').toBe(false)
    el.shadowRoot!.querySelector<HTMLButtonElement>('.crop-ok')!.click()
    await flush()
    expect(el.files.length).toBe(2)
    expect(cropMask(el).hasAttribute('hidden'), '全部处理完关闭').toBe(true)
  })

  it('crop-aspect 固定比例：裁剪框标记 data-crop-aspect；缺省（自由比例）无标记', () => {
    const fixed = mount({ crop: '', 'crop-aspect': '1:1', 'list-type': 'picture-card', accept: 'image/*' })
    pick(fixed, [makeFile('a.png', 'image/png')])
    expect(cropFrame(fixed).getAttribute('data-crop-aspect')).toBe('1:1')

    const free = mount({ crop: '', 'list-type': 'picture-card', accept: 'image/*' })
    pick(free, [makeFile('b.png', 'image/png')])
    expect(cropFrame(free).hasAttribute('data-crop-aspect')).toBe(false)
  })

  it('缩放：放大/缩小按钮与滚轮更新百分比读数（100% 基准，夹紧上下限）', () => {
    const el = mount({ crop: '', 'list-type': 'picture-card', accept: 'image/*' })
    pick(el, [makeFile('a.png', 'image/png')])
    expect(zoomText(el)).toBe('100%')
    const down = el.shadowRoot!.querySelector<HTMLButtonElement>('.crop-zoom-btn[data-zoom="out"]')!
    const up = el.shadowRoot!.querySelector<HTMLButtonElement>('.crop-zoom-btn[data-zoom="in"]')!
    // 下限夹紧：100% 再缩不下去
    down.click()
    expect(zoomText(el)).toBe('100%')
    up.click()
    expect(zoomText(el)).toBe('125%')
    up.click()
    expect(zoomText(el)).toBe('156%')
    // 滚轮：向上滚放大
    el.shadowRoot!.querySelector<HTMLElement>('.crop-stage')!.dispatchEvent(
      new WheelEvent('wheel', { deltaY: -120, cancelable: true, bubbles: true }),
    )
    expect(zoomText(el)).toBe('195%')
    // 大幅放大触发上限夹紧（8× = 800%）
    for (let i = 0; i < 30; i++) up.click()
    expect(zoomText(el)).toBe('800%')
  })

  it('缩放按钮内含可视图标（缩小 minus / 放大 plus），非空白方框；图标不拦截指针', () => {
    const el = mount({ crop: '', 'list-type': 'picture-card', accept: 'image/*' })
    pick(el, [makeFile('a.png', 'image/png')])
    const down = el.shadowRoot!.querySelector<HTMLButtonElement>('.crop-zoom-btn[data-zoom="out"]')!
    const up = el.shadowRoot!.querySelector<HTMLButtonElement>('.crop-zoom-btn[data-zoom="in"]')!
    expect(down.childElementCount, '缩小按钮恰含一个图标子元素').toBe(1)
    expect(up.childElementCount, '放大按钮恰含一个图标子元素').toBe(1)
    expect(down.querySelector('oas-icon')?.getAttribute('name'), '缩小按钮图标名').toBe('minus')
    expect(up.querySelector('oas-icon')?.getAttribute('name'), '放大按钮图标名').toBe('plus')
    expect(down.querySelector('oas-icon')?.getAttribute('size'), '缩小按钮图标尺寸').toBe('14')
    expect(up.querySelector('oas-icon')?.getAttribute('size'), '放大按钮图标尺寸').toBe('14')
    // 图标不吞点击（点击落点始终是按钮本身）
    const css = el.shadowRoot!.querySelector('style')!.textContent!
    const iconBlock = css.match(/\.crop-zoom-btn\s+oas-icon\s*\{([^}]*)\}/)?.[1] ?? ''
    expect(iconBlock).toMatch(/pointer-events:\s*none/)
  })

  it('图片加载完成前 confirm 仍可用（未解码图片按 1×1 兜底矩形导出，不阻塞流程）', async () => {
    stubToBlob(new Blob(['x'], { type: 'image/png' }))
    const el = mount({ crop: '', 'list-type': 'picture-card', accept: 'image/*' })
    pick(el, [makeFile('a.png', 'image/png')])
    // happy-dom 下 Image 不解码（img.onload 不触发）：confirm 必须依然走完导出入列
    el.shadowRoot!.querySelector<HTMLButtonElement>('.crop-ok')!.click()
    await flush()
    expect(el.files.length).toBe(1)
  })
})

describe('crop 纯函数', () => {
  it('resolveCropAspect："1:1"/"16:9" → 宽高比；free/缺失/非法 → null（自由比例）', async () => {
    const { resolveCropAspect } = await import('./oas-upload.js')
    expect(resolveCropAspect('1:1')).toBe(1)
    expect(resolveCropAspect('16:9')).toBeCloseTo(16 / 9, 12)
    expect(resolveCropAspect(' 4 : 3 ')).toBeCloseTo(4 / 3, 12)
    expect(resolveCropAspect('free')).toBe(null)
    expect(resolveCropAspect('')).toBe(null)
    expect(resolveCropAspect(null)).toBe(null)
    expect(resolveCropAspect('abc')).toBe(null)
    expect(resolveCropAspect('1:0')).toBe(null)
    expect(resolveCropAspect('0:1')).toBe(null)
    expect(resolveCropAspect('-1:2')).toBe(null)
    expect(resolveCropAspect('16')).toBe(null)
  })

  it('cropFileName：扩展名跟随导出 MIME，基名保留（含无扩展名兜底）', async () => {
    const { cropFileName } = await import('./oas-upload.js')
    expect(cropFileName('photo.png', 'image/png')).toBe('photo.png')
    expect(cropFileName('photo.gif', 'image/png')).toBe('photo.png')
    expect(cropFileName('photo.jpeg', 'image/jpeg')).toBe('photo.jpg')
    expect(cropFileName('photo.webp', 'image/webp')).toBe('photo.webp')
    expect(cropFileName('noext', 'image/jpeg')).toBe('noext.jpg')
    expect(cropFileName('.png', 'image/png')).toBe('image.png')
  })
})

describe('OASUpload value property（公开读/写通道）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('get value 返回 File 列表（等价 getFormValue 语义）：初值空数组、选择文件后有值；回显记录不计入', () => {
    const el = mount()
    expect(el.value).toEqual([])
    pick(el, [makeFile('a.txt')])
    expect(el.value.length).toBe(1)
    expect(el.value[0]!.name).toBe('a.txt')
    el.files = [{ name: 'e.png', url: 'https://example.com/e.png' }]
    expect(el.value).toEqual([]) // {name,url} 回显记录无文件体，不进表单值
  })

  it('set value 整体替换文件列表（受控通道），零事件；null/空数组清空', () => {
    const el = mount()
    el.value = [makeFile('a.txt')]
    expect(el.files.map((f) => (f instanceof File ? f.name : ''))).toEqual(['a.txt'])
    expect(el.shadowRoot!.querySelectorAll('.item').length).toBe(1)
    let fired = 0
    for (const ev of ['oas-change', 'oas-remove', 'oas-upload', 'oas-error']) {
      el.addEventListener(ev, () => fired++)
    }
    el.value = [makeFile('b.txt'), makeFile('c.txt')]
    expect(el.value.map((f) => f.name)).toEqual(['b.txt', 'c.txt'])
    expect(el.shadowRoot!.querySelectorAll('.item').length).toBe(2)
    el.value = null
    expect(el.files).toEqual([])
    expect(el.shadowRoot!.querySelectorAll('.item').length).toBe(0)
    expect(fired).toBe(0)
  })

  it("'value' in el === true（访问器在原型上、非实例 expando）", () => {
    const el = mount()
    expect('value' in el).toBe(true)
    const desc = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')
    expect(desc).toBeDefined()
    expect(typeof desc!.get).toBe('function')
    expect(typeof desc!.set).toBe('function')
    el.value = [makeFile('a.txt')]
    expect(Object.hasOwn(el, 'value')).toBe(false)
  })
})

// ---------- storage-key：opt-in 文件列表元数据持久化 ----------
interface StoredFile {
  name: string
  size?: number
  type?: string
  status: string
  url?: string
}
interface StoredSnapshot {
  v: number
  files: StoredFile[]
}

describe('OASUpload storage-key（opt-in 文件列表持久化）', () => {
  const KEY = 'oas-upload-test'
  const ALT = 'oas-upload-test-alt'

  beforeEach(() => {
    document.body.innerHTML = ''
    window.localStorage.clear()
  })
  afterEach(() => {
    document.body.innerHTML = ''
    window.localStorage.clear()
  })

  function stored(key = KEY): StoredSnapshot | null {
    const raw = window.localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as StoredSnapshot) : null
  }

  function namesOf(el: OASUpload): string[] {
    return el.files.map((entry) => (entry instanceof File ? entry.name : entry.name))
  }

  function itemsOf(el: OASUpload): HTMLElement[] {
    return [...el.shadowRoot!.querySelectorAll<HTMLElement>('.item')]
  }

  it('storage-key 进 observedAttributes；无 key 时不读写存储（opt-in 默认零变化）', async () => {
    expect(OASUpload.observedAttributes).toContain('storage-key')
    const get = vi.spyOn(window.localStorage, 'getItem')
    const set = vi.spyOn(window.localStorage, 'setItem')
    try {
      const el = mount()
      pick(el, [makeFile('a.txt')])
      await Promise.resolve()
      expect(get).not.toHaveBeenCalled()
      expect(set).not.toHaveBeenCalled()
    } finally {
      get.mockRestore()
      set.mockRestore()
    }
  })

  it('选择文件后写入元数据快照（v / name / size / type / status），不含文件内容', () => {
    const el = mount({ 'storage-key': KEY })
    pick(el, [makeFile('a.txt', 'text/plain', 2048)])
    expect(stored()).toEqual({
      v: 1,
      files: [{ name: 'a.txt', size: 2048, type: 'text/plain', status: 'pending' }],
    })
  })

  it('真实通道：成功写 status=done + 服务端 url，失败写 status=error', () => {
    vi.stubGlobal('XMLHttpRequest', FakeUploadXHR)
    FakeUploadXHR.reset()
    try {
      const el = mount({ 'storage-key': KEY, action: '/upload', 'auto-upload': '', multiple: '' })
      pick(el, [makeFile('a.txt'), makeFile('b.txt')])
      FakeUploadXHR.instances[0]!.respond(200, '{"url":"https://cdn.example.com/a.txt"}')
      FakeUploadXHR.instances[1]!.respond(500, 'boom')
      expect(stored()).toEqual({
        v: 1,
        files: [
          { name: 'a.txt', size: 1024, type: 'text/plain', status: 'done', url: 'https://cdn.example.com/a.txt' },
          { name: 'b.txt', size: 1024, type: 'text/plain', status: 'error' },
        ],
      })
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('刷新恢复：done 回显为已完成（无文件体不可提交、无重试钮），hover 有「已持久化」提示', async () => {
    window.localStorage.setItem(
      KEY,
      JSON.stringify({
        v: 1,
        files: [{ name: 'a.png', size: 2048, type: 'image/png', status: 'done', url: 'https://cdn.example.com/a.png' }],
      }),
    )
    const el = mount({ 'storage-key': KEY, name: 'files' })
    await Promise.resolve()
    expect(namesOf(el)).toEqual(['a.png'])
    expect(el.value, '恢复条目无文件体（不可提交）').toEqual([])
    const item = itemsOf(el)[0]!
    expect(item.textContent).toContain('a.png')
    expect(item.textContent).toContain('2.0 KiB')
    expect(item.getAttribute('title')).toContain('已持久化')
    expect(item.classList.contains('is-error')).toBe(false)
    expect(item.querySelector('.act-inline.retry'), 'done 恢复条目不可重传').toBeNull()
    expect(el.shadowRoot!.querySelector('[part="progress"]')!.getAttribute('percent')).toBe('100')
  })

  it('刷新恢复：error / ready 回退为待处理态，并派发一次 oas-change 让宿主知情', async () => {
    window.localStorage.setItem(
      KEY,
      JSON.stringify({
        v: 1,
        files: [
          { name: 'a.txt', size: 10, status: 'error' },
          { name: 'b.txt', size: 20, status: 'pending' },
          { name: 'c.txt', size: 30, status: 'done' },
        ],
      }),
    )
    const el = mount({ 'storage-key': KEY })
    const changes: unknown[] = []
    el.addEventListener('oas-change', (e: Event) => changes.push((e as CustomEvent).detail))
    await Promise.resolve()
    expect(changes.length).toBe(1)
    expect(namesOf(el)).toEqual(['a.txt', 'b.txt', 'c.txt'])
    const items = itemsOf(el)
    expect(items.map((item) => item.classList.contains('is-error'))).toEqual([false, false, false])
    const percents = [...el.shadowRoot!.querySelectorAll('[part="progress"]')].map((p) => p.getAttribute('percent'))
    expect(percents).toEqual(['0', '0', '100'])
  })

  it('仅 done 恢复不派发 oas-change（无待处理项）；恢复后 submit 不发起上传（不可重传）', async () => {
    vi.useFakeTimers()
    try {
      window.localStorage.setItem(KEY, JSON.stringify({ v: 1, files: [{ name: 'a.txt', size: 10, status: 'done' }] }))
      const el = mount({ 'storage-key': KEY, 'auto-upload': '' })
      const changes: unknown[] = []
      const uploads: unknown[] = []
      el.addEventListener('oas-change', (e: Event) => changes.push((e as CustomEvent).detail))
      el.addEventListener('oas-upload', (e: Event) => uploads.push((e as CustomEvent).detail))
      await Promise.resolve()
      el.submit()
      vi.advanceTimersByTime(120 * 5 + 50)
      expect(changes.length).toBe(0)
      expect(uploads.length).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })

  it('坏 JSON / 版本不符 / 形状不符：静默忽略（不崩溃、不覆盖既有列表）', async () => {
    window.localStorage.setItem(KEY, '{oops')
    const broken = mount({ 'storage-key': KEY })
    await Promise.resolve()
    expect(broken.files).toEqual([])
    expect(broken.shadowRoot!.textContent).toContain('暂无文件')

    window.localStorage.clear()
    window.localStorage.setItem(KEY, JSON.stringify({ v: 9, files: [{ name: 'x.txt', status: 'done' }] }))
    const wrongVersion = mount({ 'storage-key': KEY })
    await Promise.resolve()
    expect(wrongVersion.files).toEqual([])

    window.localStorage.clear()
    window.localStorage.setItem(KEY, JSON.stringify(['not-an-object']))
    const wrongShape = mount({ 'storage-key': KEY })
    await Promise.resolve()
    expect(wrongShape.files).toEqual([])
  })

  it('storage-key 变更即时重载新键；移除后停止持久化', async () => {
    window.localStorage.setItem(ALT, JSON.stringify({ v: 1, files: [{ name: 'saved.txt', size: 5, status: 'done' }] }))
    const el = mount({ 'storage-key': KEY, multiple: '' })
    pick(el, [makeFile('a.txt')])
    expect(stored()?.files.map((f) => f.name)).toEqual(['a.txt'])

    el.setAttribute('storage-key', ALT)
    expect(namesOf(el), '改 key 即时重载新键内容').toEqual(['saved.txt'])
    expect(itemsOf(el).length).toBe(1)

    el.removeAttribute('storage-key')
    pick(el, [makeFile('b.txt')])
    expect(
      stored(ALT)?.files.map((f) => f.name),
      '移除 key 后不再写入',
    ).toEqual(['saved.txt'])
    expect(namesOf(el)).toEqual(['saved.txt', 'b.txt'])
  })

  it('移除恢复条目后快照同步（持久化列表跟随删除）', async () => {
    window.localStorage.setItem(KEY, JSON.stringify({ v: 1, files: [{ name: 'a.txt', size: 10, status: 'done' }] }))
    const el = mount({ 'storage-key': KEY })
    await Promise.resolve()
    el.shadowRoot!.querySelector<HTMLButtonElement>('.remove')!.click()
    expect(el.files).toEqual([])
    expect(stored()?.files).toEqual([])
  })

  it('恢复的图片条目无服务端 url 时缩略图回落图标（不渲染破图）；有 url 时仍渲染缩略图', async () => {
    window.localStorage.setItem(
      KEY,
      JSON.stringify({
        v: 1,
        files: [
          { name: 'no-url.png', size: 10, type: 'image/png', status: 'done' },
          { name: 'with-url.png', size: 20, type: 'image/png', status: 'done', url: 'https://cdn.example.com/x.png' },
        ],
      }),
    )
    const el = mount({ 'storage-key': KEY, 'list-type': 'picture' })
    await Promise.resolve()
    const thumbs = [...el.shadowRoot!.querySelectorAll('.item-thumb')]
    expect(thumbs.length).toBe(2)
    expect(thumbs[0]!.querySelector('img')).toBeNull()
    expect(thumbs[0]!.querySelector('oas-icon')).toBeInstanceOf(HTMLElement)
    expect(thumbs[1]!.querySelector('img')!.getAttribute('src')).toBe('https://cdn.example.com/x.png')
  })

  it('SSR 运行时不读写存储（shim 阶段跳过持久化通道）', async () => {
    const w = window as Window & { __OAS_SSR__?: boolean }
    w.__OAS_SSR__ = true
    try {
      window.localStorage.setItem(KEY, JSON.stringify({ v: 1, files: [{ name: 'srv.txt', size: 1, status: 'done' }] }))
      const el = mount({ 'storage-key': KEY })
      await Promise.resolve()
      expect(el.files, 'SSR 阶段不恢复').toEqual([])
      pick(el, [makeFile('a.txt')])
      expect(
        stored()?.files.map((f) => f.name),
        'SSR 阶段不写入',
      ).toEqual(['srv.txt'])
    } finally {
      delete w.__OAS_SSR__
    }
  })
})

// ---------- 错误汇总：失败摘要条 + 批量重试 / 清除 ----------
describe('OASUpload 错误汇总（失败摘要条）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  /** 第 1 次尝试失败、第 2 次起成功（驱动「重试全部」的可观测结果） */
  function failOnceThenSucceed(el: OASUpload): Map<string, number> {
    const attempts = new Map<string, number>()
    el.customRequest = ({ file, onSuccess, onError }) => {
      const attempt = (attempts.get(file.name) ?? 0) + 1
      attempts.set(file.name, attempt)
      if (attempt === 1) onError({ status: 500 })
      else onSuccess({ url: `https://cdn.example.com/${file.name}` })
    }
    return attempts
  }

  function barOf(el: OASUpload): HTMLElement | null {
    return el.shadowRoot!.querySelector<HTMLElement>('.error-bar')
  }

  /** 摘要条是常驻节点：可见性 = 无 hidden 属性 */
  function barVisible(el: OASUpload): boolean {
    const bar = barOf(el)
    return bar !== null && !bar.hasAttribute('hidden')
  }

  it('无失败文件时不渲染摘要条；有失败时渲染 N 个失败 + 重试全部 + 清除错误', () => {
    const el = mount({ 'auto-upload': '', multiple: '' })
    pick(el, [makeFile('ok.txt')])
    expect(barVisible(el), '全部成功时摘要条收起').toBe(false)

    failOnceThenSucceed(el)
    pick(el, [makeFile('a.txt'), makeFile('b.txt')])
    expect(barVisible(el)).toBe(true)
    const bar = barOf(el)!
    // 活区只包文案节点：role=status 落 .error-bar-text，摘要条容器与两个按钮都在活区外
    //（否则「重试全部 / 清除错误」会被当成状态文本一起播报）
    expect(bar.hasAttribute('role'), '摘要条容器不再是活区').toBe(false)
    const status = bar.querySelector<HTMLElement>('.error-bar-text')!
    expect(status.getAttribute('role'), '文案节点独享 role=status').toBe('status')
    expect(status.textContent).toContain('2 个文件上传失败')
    const buttons = [...bar.querySelectorAll('button')]
    expect(
      buttons.every((b) => !b.closest('[role="status"]')),
      '操作按钮在活区外',
    ).toBe(true)
    expect(buttons.map((b) => b.textContent)).toEqual(['重试全部', '清除错误'])
  })

  it('重试全部：逐文件走既有上传通道（各派发一次 oas-retry），全部成功后摘要条消失', () => {
    const el = mount({ 'auto-upload': '', multiple: '' })
    const attempts = failOnceThenSucceed(el)
    pick(el, [makeFile('a.txt'), makeFile('b.txt')])
    const retries: string[] = []
    el.addEventListener('oas-retry', (e: Event) => retries.push((e as CustomEvent).detail.file.name))
    expect(barVisible(el)).toBe(true)
    el.shadowRoot!.querySelector<HTMLButtonElement>('.error-bar .retry-all')!.click()
    expect(retries).toEqual(['a.txt', 'b.txt'])
    expect([...attempts.entries()]).toEqual([
      ['a.txt', 2],
      ['b.txt', 2],
    ])
    expect(barVisible(el), '全部成功后摘要条收起').toBe(false)
    expect(el.shadowRoot!.querySelectorAll('.item.is-error').length).toBe(0)
  })

  it('清除错误：移除失败条目（逐条 oas-remove + 一次 oas-change），成功条目保留', () => {
    const el = mount({ 'auto-upload': '', multiple: '' })
    const attempts = new Map<string, number>()
    el.customRequest = ({ file, onSuccess, onError }) => {
      if (file.name === 'bad.txt') onError({ status: 500 })
      else onSuccess({ url: `https://cdn.example.com/${file.name}` })
      attempts.set(file.name, (attempts.get(file.name) ?? 0) + 1)
    }
    pick(el, [makeFile('bad.txt'), makeFile('good.txt')])
    const removed: Array<{ name: string; index: number }> = []
    const changes: unknown[] = []
    el.addEventListener('oas-remove', (e: Event) => {
      const detail = (e as CustomEvent).detail as { file: File; index: number }
      removed.push({ name: detail.file.name, index: detail.index })
    })
    el.addEventListener('oas-change', (e: Event) => changes.push((e as CustomEvent).detail))
    el.shadowRoot!.querySelector<HTMLButtonElement>('.error-bar .clear-errors')!.click()
    expect(removed).toEqual([{ name: 'bad.txt', index: 0 }])
    expect(changes).toEqual([
      {
        files: [expect.any(File)],
        value: JSON.stringify([{ name: 'good.txt', size: 1024, type: 'text/plain' }]),
      },
    ])
    expect(el.files.map((f) => (f instanceof File ? f.name : f.name))).toEqual(['good.txt'])
    expect(barVisible(el), '失败项清空后摘要条收起').toBe(false)
  })

  it('公开方法 retryAll / clearErrors 可用（按钮与宿主脚本同通道）', () => {
    const el = mount({ 'auto-upload': '', multiple: '' })
    expect(typeof el.retryAll).toBe('function')
    expect(typeof el.clearErrors).toBe('function')
    const attempts = failOnceThenSucceed(el)
    pick(el, [makeFile('a.txt')])
    el.retryAll()
    expect(attempts.get('a.txt')).toBe(2)
    el.customRequest = ({ onError }) => onError({ status: 502 })
    pick(el, [makeFile('c.txt')])
    el.clearErrors()
    expect(el.files.map((f) => f.name)).toEqual(['a.txt'])
  })

  it('picture-card 形态同样渲染摘要条（列表上方常驻节点，条件显隐）', () => {
    const el = mount({ 'auto-upload': '', 'list-type': 'picture-card' })
    el.customRequest = ({ onError }) => onError({ status: 500 })
    pick(el, [makeFile('a.png', 'image/png')])
    const bar = el.shadowRoot!.querySelector('.error-bar')!
    expect(bar.hasAttribute('hidden')).toBe(false)
    expect(bar.textContent).toContain('1 个文件上传失败')
    expect(el.shadowRoot!.querySelector('.card.is-error')).not.toBe(null)
  })

  it('show-file-list="false" 时摘要条随列表一并隐藏（只留触发区）', () => {
    const el = mount({ 'auto-upload': '', 'show-file-list': 'false' })
    el.customRequest = ({ onError }) => onError({ status: 500 })
    pick(el, [makeFile('a.txt')])
    expect(el.files.map((f) => (f instanceof File ? f.name : f.name))).toEqual(['a.txt'])
    expect(el.shadowRoot!.querySelector('.error-bar')!.hasAttribute('hidden')).toBe(true)
  })
})

// ---------- oas-change detail.value：可提交文件元数据（表单级 values-change 的前提） ----------
describe('OASUpload oas-change detail.value（表单值口径）', () => {
  const KEY = 'oas-upload-value-key'

  beforeEach(() => {
    document.body.innerHTML = ''
    window.localStorage.clear()
  })

  afterEach(() => {
    document.body.innerHTML = ''
    window.localStorage.clear()
  })

  /** 元数据 JSON 口径：仅 File 条目、name 取 webkitRelativePath（与 oas-form 读取器一致） */
  function metaJSON(list: Array<{ name: string; size: number; type: string }>): string {
    return JSON.stringify(list)
  }

  it('多文件：value 是 [{name,size,type}] 序列化，files 键保持原样', () => {
    const el = mount({ multiple: '' })
    let detail: { files: unknown[]; value: string } | null = null
    el.addEventListener('oas-change', (e: Event) => {
      detail = (e as CustomEvent).detail as { files: unknown[]; value: string }
    })
    pick(el, [makeFile('a.txt', 'text/plain', 2048), makeFile('b.png', 'image/png', 4096)])
    expect(detail!.files.length).toBe(2)
    expect(detail!.files.every((f) => f instanceof File)).toBe(true)
    expect(detail!.value).toBe(
      metaJSON([
        { name: 'a.txt', size: 2048, type: 'text/plain' },
        { name: 'b.png', size: 4096, type: 'image/png' },
      ]),
    )
  })

  it('清空列表：value 为空串（与 form 读取器的空值口径一致）', () => {
    const el = mount()
    pick(el, [makeFile('a.txt')])
    const values: string[] = []
    el.addEventListener('oas-change', (e: Event) => values.push((e as CustomEvent).detail.value as string))
    el.shadowRoot!.querySelector<HTMLButtonElement>('.remove')!.click()
    expect(values).toEqual([''])
  })

  it('value 与 form 读取器同口径：目录上传取 webkitRelativePath', () => {
    const el = mount({ directory: '' })
    const file = makeFile('a.txt')
    Object.defineProperty(file, 'webkitRelativePath', { value: 'photos/a.txt', configurable: true })
    let detail: { value: string } | null = null
    el.addEventListener('oas-change', (e: Event) => (detail = (e as CustomEvent).detail as { value: string }))
    pick(el, [file])
    expect(detail!.value).toBe(metaJSON([{ name: 'photos/a.txt', size: 1024, type: 'text/plain' }]))
  })

  it('持久化恢复（pending/error）：恰一次 oas-change 且带 value 键（回显记录无文件体 → 空串）', async () => {
    window.localStorage.setItem(KEY, JSON.stringify({ v: 1, files: [{ name: 'a.txt', size: 10, status: 'error' }] }))
    const el = mount({ 'storage-key': KEY })
    const changes: Array<{ files: unknown[]; value?: string }> = []
    el.addEventListener('oas-change', (e: Event) => changes.push((e as CustomEvent).detail))
    await Promise.resolve()
    expect(el.files.map((f) => f.name)).toEqual(['a.txt'])
    expect(changes.length, '恢复恰一次 oas-change').toBe(1)
    expect('value' in changes[0]!, '恢复路径同样带 value 键').toBe(true)
    expect(changes[0]!.value, '回显记录不是 File → 空串').toBe('')
  })

  it('仅 done 恢复仍零事件（value 键不改变既有静默语义）', async () => {
    window.localStorage.setItem(KEY, JSON.stringify({ v: 1, files: [{ name: 'a.txt', size: 10, status: 'done' }] }))
    const el = mount({ 'storage-key': KEY })
    const changes: unknown[] = []
    el.addEventListener('oas-change', (e: Event) => changes.push((e as CustomEvent).detail))
    await Promise.resolve()
    expect(changes.length).toBe(0)
  })
})

// ---------- 表单集成：upload 作为 oas-form 的一等公民控件 ----------
describe('OASUpload 表单集成（oas-form 控件）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  function mountForm(inner: string): OASForm {
    const form = new OASForm()
    form.innerHTML = inner
    document.body.appendChild(form)
    return form
  }

  function uploadOf(form: OASForm): OASUpload {
    return form.querySelector<OASUpload>('oas-upload')!
  }

  it('getValues：upload 值为可提交文件元数据 JSON（name / size / type）', () => {
    const form = mountForm('<oas-upload name="attachments" multiple></oas-upload>')
    const upload = uploadOf(form)
    pick(upload, [makeFile('a.txt', 'text/plain', 2048), makeFile('b.png', 'image/png', 4096)])
    expect(form.getValues()).toEqual({
      attachments: JSON.stringify([
        { name: 'a.txt', size: 2048, type: 'text/plain' },
        { name: 'b.png', size: 4096, type: 'image/png' },
      ]),
    })
    upload.files = []
    expect(form.getValues(), '空列表值为空串（required 规则判空依据）').toEqual({ attachments: '' })
  })

  it('required 规则：无文件表单级错误，选文件后提交通过并携带元数据 values', () => {
    const form = mountForm('<oas-upload name="attachments"></oas-upload>')
    const upload = uploadOf(form)
    form.rules = { attachments: [{ required: true, message: '请上传附件' }] }
    const fails: Array<{ errors: Record<string, string>; values: Record<string, unknown> }> = []
    const submits: Array<{ values: Record<string, unknown> }> = []
    form.addEventListener('oas-validate-fail', (e: Event) => fails.push((e as CustomEvent).detail))
    form.addEventListener('oas-submit', (e: Event) => submits.push((e as CustomEvent).detail))
    form.submit()
    expect(fails[0]!.errors).toEqual({ attachments: '请上传附件' })
    expect(upload.hasAttribute('aria-invalid')).toBe(true)

    pick(upload, [makeFile('a.txt')])
    form.submit()
    expect(fails.length).toBe(1)
    expect(submits[0]!.values).toEqual({
      attachments: JSON.stringify([{ name: 'a.txt', size: 1024, type: 'text/plain' }]),
    })
    expect(upload.hasAttribute('aria-invalid')).toBe(false)
  })

  it('validator 校验数量与大小：违规即表单级错误并写入 form-item 错误位', () => {
    const form = mountForm(
      '<oas-form-item label="附件"><oas-upload name="attachments" multiple></oas-upload></oas-form-item>',
    )
    const upload = uploadOf(form)
    form.rules = {
      attachments: [
        {
          validator: (raw) => {
            const list = JSON.parse(raw || '[]') as Array<{ size: number }>
            if (list.length > 2) return '最多 2 个文件'
            if (list.some((item) => item.size > 4096)) return '单个文件不超过 4KiB'
            return true
          },
        },
      ],
    }
    pick(upload, [makeFile('a.txt'), makeFile('b.txt'), makeFile('c.txt')])
    let error = ''
    form.addEventListener('oas-validate-fail', (e: Event) => {
      error = (e as CustomEvent<{ errors: Record<string, string> }>).detail.errors.attachments!
    })
    form.submit()
    expect(error).toBe('最多 2 个文件')
    const item = form.querySelector('oas-form-item')!
    const errorText = item.shadowRoot!.querySelector('.error-text')!
    expect(errorText.hasAttribute('hidden')).toBe(false)
    expect(errorText.textContent).toContain('最多 2 个文件')
    expect(upload.hasAttribute('aria-invalid')).toBe(true)
  })

  it('initial-values / reset：回显记录（name + url）经写通道生效并作为 reset 基线', () => {
    const form = mountForm('<oas-upload name="attachments" multiple></oas-upload>')
    form.initialValues = {
      attachments: [{ name: 'logo.png', url: 'https://cdn.example.com/logo.png', size: 120 }],
    }
    const upload = uploadOf(form)
    expect(upload.files.map((f) => (f instanceof File ? f.name : f.name))).toEqual(['logo.png'])

    pick(upload, [makeFile('a.txt')])
    expect(upload.files.map((f) => (f instanceof File ? f.name : f.name))).toEqual(['logo.png', 'a.txt'])
    form.reset()
    expect(upload.files.map((f) => (f instanceof File ? f.name : f.name))).toEqual(['logo.png'])
  })

  it('oas-values-change：选文件后派发，detail 的 name / value / values 与表单读取同口径', () => {
    const form = mountForm('<oas-upload name="attachments" multiple></oas-upload>')
    const upload = uploadOf(form)
    const changes: Array<{ name: string; value: string; values: Record<string, unknown> }> = []
    form.addEventListener('oas-values-change', (e: Event) => {
      changes.push((e as CustomEvent).detail as { name: string; value: string; values: Record<string, unknown> })
    })
    pick(upload, [makeFile('a.txt', 'text/plain', 2048)])

    const expected = JSON.stringify([{ name: 'a.txt', size: 2048, type: 'text/plain' }])
    expect(changes.length, '表单级 values-change 派发一次').toBe(1)
    expect(changes[0]!.name).toBe('attachments')
    expect(changes[0]!.value).toBe(expected)
    expect(changes[0]!.values).toEqual({ attachments: expected })
    expect(form.getValues(), 'detail.value 与表单取值同串').toEqual({ attachments: expected })
  })

  it('oas-values-change：清除文件后 value 为空串', () => {
    const form = mountForm('<oas-upload name="attachments"></oas-upload>')
    const upload = uploadOf(form)
    pick(upload, [makeFile('a.txt')])
    const changes: Array<{ value: string; values: Record<string, unknown> }> = []
    form.addEventListener('oas-values-change', (e: Event) => {
      changes.push((e as CustomEvent).detail as { value: string; values: Record<string, unknown> })
    })
    upload.shadowRoot!.querySelector<HTMLButtonElement>('.remove')!.click()
    expect(changes.length).toBe(1)
    expect(changes[0]!.value).toBe('')
    expect(changes[0]!.values).toEqual({ attachments: '' })
  })

  it('无回环：单次变化只派一次 upload oas-change，列表不被回写清空，宿主不留 value 属性', () => {
    const form = mountForm('<oas-upload name="attachments" multiple></oas-upload>')
    const upload = uploadOf(form)
    let rawChanges = 0
    let valuesChanges = 0
    upload.addEventListener('oas-change', () => rawChanges++)
    form.addEventListener('oas-values-change', () => valuesChanges++)

    pick(upload, [makeFile('a.txt'), makeFile('b.png', 'image/png')])

    expect(rawChanges, 'upload 自身 oas-change 只派一次（无自写回环）').toBe(1)
    expect(valuesChanges, '表单级 values-change 也只派一次').toBe(1)
    expect(upload.files.length, '表单回写通道不消费 upload 的派生值（元数据无 url，写回会清空列表）').toBe(2)
    expect(upload.hasAttribute('value'), '派生只读值不回写宿主 value 属性').toBe(false)
  })

  it('回显记录（{name,url}）不计入 detail.value：只有 File 条目可提交', () => {
    const form = mountForm('<oas-upload name="attachments" multiple></oas-upload>')
    form.initialValues = {
      attachments: [{ name: 'logo.png', url: 'https://cdn.example.com/logo.png', size: 120 }],
    }
    const upload = uploadOf(form)
    const changes: Array<{ value: string; values: Record<string, unknown> }> = []
    form.addEventListener('oas-values-change', (e: Event) => {
      changes.push((e as CustomEvent).detail as { value: string; values: Record<string, unknown> })
    })
    pick(upload, [makeFile('a.txt')])

    const expected = JSON.stringify([{ name: 'a.txt', size: 1024, type: 'text/plain' }])
    expect(upload.files.length, '列表里回显记录 + 新选文件共存').toBe(2)
    expect(changes[0]!.value).toBe(expected)
    expect(changes[0]!.values).toEqual({ attachments: expected })
  })

  it('持久化恢复（pending）：恰一次 oas-change，且表单同样派发一次 values-change（无回环）', async () => {
    const key = 'oas-upload-form-restore'
    window.localStorage.setItem(key, JSON.stringify({ v: 1, files: [{ name: 'a.txt', size: 10, status: 'error' }] }))
    try {
      const form = mountForm(`<oas-upload name="attachments" storage-key="${key}"></oas-upload>`)
      const upload = uploadOf(form)
      const raw: Array<{ files: unknown[]; value?: string }> = []
      const values: Array<{ name: string; value: string }> = []
      upload.addEventListener('oas-change', (e: Event) => raw.push((e as CustomEvent).detail))
      form.addEventListener('oas-values-change', (e: Event) => {
        values.push((e as CustomEvent).detail as { name: string; value: string })
      })
      await Promise.resolve()

      expect(upload.files.map((f) => f.name)).toEqual(['a.txt'])
      expect(raw.length, '恢复恰一次 upload oas-change').toBe(1)
      expect(raw[0]!.value, '回显记录无文件体 → 空串').toBe('')
      expect(values.length, '表单级 values-change 也恰一次').toBe(1)
      expect(values[0]!.name).toBe('attachments')
      expect(values[0]!.value).toBe('')
    } finally {
      window.localStorage.clear()
    }
  })
})

// ---------- oas-form.reset()：表单基线能还原 upload 的 File 体（元数据 JSON 无法承载文件） ----------
describe('OASUpload × oas-form.reset()（基线恢复）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })
  afterEach(() => {
    document.body.innerHTML = ''
  })

  function mountForm(inner: string): OASForm {
    const form = new OASForm()
    form.innerHTML = inner
    document.body.appendChild(form)
    return form
  }

  function uploadOf(form: OASForm): OASUpload {
    return form.querySelector<OASUpload>('oas-upload')!
  }

  it('property 预置的 File 列表在 reset 后按原 File 体恢复（不被 writer 清空）', () => {
    const form = mountForm('<oas-upload name="attachments" multiple></oas-upload>')
    const upload = uploadOf(form)
    const preset = makeFile('preset.txt', 'text/plain', 2048)
    upload.files = [preset]
    // 用户交互追加（置脏）后 reset：基线仍是预置列表
    pick(upload, [makeFile('extra.txt')])
    expect(upload.files.map((f) => f.name)).toEqual(['preset.txt', 'extra.txt'])

    let events = 0
    form.addEventListener('oas-change', () => events++)
    form.addEventListener('oas-values-change', () => events++)

    form.reset()
    const files = upload.files
    expect(files.length, 'reset 恢复预置的 1 个文件').toBe(1)
    expect(files[0], '恢复的是原 File 引用（文件体/可提交性不能丢）').toBe(preset)
    expect((files[0] as File).name).toBe('preset.txt')
    expect((files[0] as File).size).toBe(2048)
    expect(form.getValues(), '表单值同口径回到基线元数据').toEqual({
      attachments: JSON.stringify([{ name: 'preset.txt', size: 2048, type: 'text/plain' }]),
    })
    expect(events, 'reset 不派发 change / values-change').toBe(0)
  })

  it('无预置文件时 reset 保持空列表（空态不抛错）', () => {
    const form = mountForm('<oas-upload name="attachments"></oas-upload>')
    const upload = uploadOf(form)
    pick(upload, [makeFile('a.txt')])
    form.reset()
    expect(upload.files).toEqual([])
    expect(form.getValues()).toEqual({ attachments: '' })
  })

  it('连续 reset 幂等：列表与 File 引用都不漂移', () => {
    const form = mountForm('<oas-upload name="attachments" multiple></oas-upload>')
    const upload = uploadOf(form)
    const preset = makeFile('preset.txt')
    upload.files = [preset]
    pick(upload, [makeFile('extra.txt')])

    form.reset()
    const first = upload.files
    form.reset()
    const second = upload.files
    expect(second.map((f) => f.name)).toEqual(first.map((f) => f.name))
    expect(second[0]).toBe(preset)
    expect(upload.files.length).toBe(1)
  })

  it('initial-values 回显记录（无 File 体）reset 后形态不变（仍是 {name,url,size} 记录）', () => {
    const form = mountForm('<oas-upload name="attachments" multiple></oas-upload>')
    form.initialValues = {
      attachments: [{ name: 'logo.png', url: 'https://cdn.example.com/logo.png', size: 120 }],
    }
    const upload = uploadOf(form)
    pick(upload, [makeFile('a.txt')])
    form.reset()
    expect(upload.files).toEqual([{ name: 'logo.png', url: 'https://cdn.example.com/logo.png', size: 120 }])
    expect(upload.files[0]).not.toBeInstanceOf(File)
  })

  it('property 预置的回显记录（无 File 体）reset 后同样不变形（委托通道不重建对象）', () => {
    const form = mountForm('<oas-upload name="attachments" multiple></oas-upload>')
    const upload = uploadOf(form)
    upload.files = [{ name: 'logo.png', url: 'https://cdn.example.com/logo.png', size: 120 }]
    pick(upload, [makeFile('a.txt')])
    form.reset()
    expect(upload.files).toEqual([{ name: 'logo.png', url: 'https://cdn.example.com/logo.png', size: 120 }])
  })

  it('initial-values 显式基线优先：交互后 reset 回 initial-values 而非字段自身基线', () => {
    const form = mountForm('<oas-upload name="attachments" multiple></oas-upload>')
    const upload = uploadOf(form)
    upload.files = [makeFile('preset.txt')]
    pick(upload, [makeFile('extra.txt')])
    // 置脏后再下发 initial-values：表单级基线（回显记录）是 reset 的权威来源
    form.initialValues = {
      attachments: [{ name: 'logo.png', url: 'https://cdn.example.com/logo.png' }],
    }
    form.reset()
    const expected = [{ name: 'logo.png', url: 'https://cdn.example.com/logo.png', size: undefined }]
    expect(upload.files).toEqual(expected)
    pick(upload, [makeFile('later.txt')])
    form.reset()
    expect(upload.files, '连续 reset 仍回显记录基线').toEqual(expected)
  })

  it('upload 不在 form 内：form.reset() 不触碰其文件列表', () => {
    const upload = document.createElement('oas-upload') as OASUpload
    upload.setAttribute('name', 'attachments')
    document.body.appendChild(upload)
    const preset = makeFile('outside.txt')
    upload.files = [preset]

    const form = mountForm('<oas-input name="name"></oas-input>')
    form.reset()
    expect(upload.files.length).toBe(1)
    expect(upload.files[0]).toBe(preset)
  })
})

// ---- 预览/裁剪浮层 portal 与窄容器舞台缩放 ----
describe('OASUpload 浮层 portal 与窄容器裁剪缩放', () => {
  let roCallbacks: Array<() => void>

  beforeEach(() => {
    document.body.innerHTML = ''
    roCallbacks = []
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: vi.fn(() => 'blob:mock-url'),
      revokeObjectURL: vi.fn(),
    })
    class FakeResizeObserver {
      constructor(cb: ResizeObserverCallback) {
        roCallbacks.push(() => cb([], this as unknown as ResizeObserver))
      }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
  })

  afterEach(() => {
    document.body.innerHTML = ''
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  function mountDefault(attrs: Record<string, string> = {}): OASUpload {
    const el = new OASUpload()
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    document.body.appendChild(el)
    return el
  }

  function stubClientWidth(el: HTMLElement, width: number): void {
    Object.defineProperty(el, 'clientWidth', { configurable: true, value: width })
  }

  function openPreviewOf(el: OASUpload): void {
    el.files = [makeFile('a.png', 'image/png')]
    const trigger =
      el.shadowRoot!.querySelector<HTMLElement>('.item .name-btn') ??
      el.shadowRoot!.querySelector<HTMLElement>('.card .thumb')!
    trigger.click()
  }

  function openCropOf(el: OASUpload): void {
    pick(el, [makeFile('a.png', 'image/png')])
  }

  function portalHost(cls: string): HTMLElement | null {
    return document.querySelector<HTMLElement>(`.${cls}`)
  }

  function requirePortalHost(cls: string): HTMLElement {
    const host = portalHost(cls)
    if (!host) throw new Error(`应存在 portal 宿主 .${cls}`)
    return host
  }

  function shadowMask(el: OASUpload, sel: string): HTMLElement | null {
    return el.shadowRoot!.querySelector<HTMLElement>(sel)
  }

  it('portal 进 observedAttributes；缺省 on 打开预览挂入 .oas-portal-upload-preview，关闭还原原位', () => {
    expect(OASUpload.observedAttributes).toContain('portal')
    const el = mountDefault()
    openPreviewOf(el)

    const host = requirePortalHost('oas-portal-upload-preview')
    expect(host.parentElement).toBe(document.body)
    const mask = host.shadowRoot!.querySelector<HTMLElement>('.preview-mask')!
    expect(mask.hasAttribute('hidden')).toBe(false)
    expect(shadowMask(el, '.preview-mask'), '打开期间遮罩不在组件 shadow').toBeNull()
    expect(host.shadowRoot!.activeElement?.classList.contains('preview-close'), '聚焦关闭钮').toBe(true)

    host.shadowRoot!.querySelector<HTMLButtonElement>('.preview-close')!.click()
    expect(portalHost('oas-portal-upload-preview'), '关闭后回收宿主').toBeNull()
    const restored = shadowMask(el, '.preview-mask')!
    expect(restored.hasAttribute('hidden')).toBe(true)
    expect(restored.previousElementSibling?.classList.contains('list'), '还原到 .list 与 .crop-mask 之间').toBe(true)
    expect(restored.nextElementSibling?.classList.contains('crop-mask')).toBe(true)
  })

  it('预览 portal 态：Esc 与遮罩点击关闭均回收宿主并还原', () => {
    const el = mountDefault()
    openPreviewOf(el)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(portalHost('oas-portal-upload-preview')).toBeNull()
    expect(shadowMask(el, '.preview-mask')!.hasAttribute('hidden')).toBe(true)

    openPreviewOf(el)
    const mask = requirePortalHost('oas-portal-upload-preview').shadowRoot!.querySelector<HTMLElement>('.preview-mask')!
    mask.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(portalHost('oas-portal-upload-preview')).toBeNull()
    expect(shadowMask(el, '.preview-mask')!.hasAttribute('hidden')).toBe(true)
  })

  it('portal="off" 打开预览驻留组件 shadow；开态切 portal="off" 立即拆回且保持打开', () => {
    const offEl = mountDefault({ portal: 'off' })
    openPreviewOf(offEl)
    expect(portalHost('oas-portal-upload-preview')).toBeNull()
    expect(shadowMask(offEl, '.preview-mask')!.hasAttribute('hidden')).toBe(false)

    const el = mountDefault()
    openPreviewOf(el)
    expect(requirePortalHost('oas-portal-upload-preview').isConnected).toBe(true)
    el.setAttribute('portal', 'off')
    expect(portalHost('oas-portal-upload-preview'), '开态切 off 立即拆会话').toBeNull()
    const inPlace = shadowMask(el, '.preview-mask')!
    expect(inPlace.hasAttribute('hidden'), '拆回后预览仍保持打开').toBe(false)
    // 再切回 on：开态立即迁入 portal
    el.setAttribute('portal', 'on')
    expect(portalHost('oas-portal-upload-preview')?.shadowRoot?.contains(inPlace)).toBe(true)
  })

  it('缺省打开裁剪挂入 .oas-portal-upload-crop；取消/确认/Esc 关闭还原原位', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(((cb: (b: Blob | null) => void) => {
      cb(new Blob(['x'], { type: 'image/png' }))
    }) as HTMLCanvasElement['toBlob'])
    const el = mountDefault({ crop: '', 'list-type': 'picture-card', accept: 'image/*' })
    openCropOf(el)

    const host = requirePortalHost('oas-portal-upload-crop')
    const mask = host.shadowRoot!.querySelector<HTMLElement>('.crop-mask')!
    expect(mask.hasAttribute('hidden')).toBe(false)
    expect(shadowMask(el, '.crop-mask')).toBeNull()
    expect(host.shadowRoot!.activeElement?.classList.contains('crop-ok'), '聚焦确认钮').toBe(true)

    host.shadowRoot!.querySelector<HTMLButtonElement>('.crop-cancel')!.click()
    expect(portalHost('oas-portal-upload-crop')).toBeNull()
    expect(shadowMask(el, '.crop-mask')!.hasAttribute('hidden')).toBe(true)

    // Esc 路径
    openCropOf(el)
    expect(requirePortalHost('oas-portal-upload-crop').isConnected).toBe(true)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(portalHost('oas-portal-upload-crop')).toBeNull()

    // 确认路径
    openCropOf(el)
    requirePortalHost('oas-portal-upload-crop').shadowRoot!.querySelector<HTMLButtonElement>('.crop-ok')!.click()
    await Promise.resolve()
    expect(portalHost('oas-portal-upload-crop')).toBeNull()
    expect(shadowMask(el, '.crop-mask')!.hasAttribute('hidden')).toBe(true)
    expect(el.files.map((f) => f.name)).toEqual(['a.png'])
  })

  it('开态切 portal="off" 裁剪立即拆回 shadow 且保持打开', () => {
    const el = mountDefault({ crop: '', 'list-type': 'picture-card', accept: 'image/*' })
    openCropOf(el)
    expect(requirePortalHost('oas-portal-upload-crop').isConnected).toBe(true)
    el.setAttribute('portal', 'off')
    expect(portalHost('oas-portal-upload-crop')).toBeNull()
    expect(shadowMask(el, '.crop-mask')!.hasAttribute('hidden')).toBe(false)
    expect(el.shadowRoot!.querySelector('.crop-dialog')?.getAttribute('role')).toBe('dialog')
  })

  it('窄宿主宽度分档：≤340 → xs、341~400 → sm、>400 移除；0（无布局）不覆写默认', () => {
    const cases: Array<[number, string | null]> = [
      [320, 'xs'],
      [340, 'xs'],
      [341, 'sm'],
      [360, 'sm'],
      [400, 'sm'],
      [401, null],
      [0, null],
    ]
    for (const [w, expected] of cases) {
      const el = mountDefault({ crop: '', 'list-type': 'picture-card', accept: 'image/*' })
      stubClientWidth(el, w)
      openCropOf(el)
      expect(el.getAttribute('data-crop-scale'), `宽 ${w} 宿主分档`).toBe(expected)
      const host = requirePortalHost('oas-portal-upload-crop')
      expect(host.getAttribute('data-crop-scale'), `宽 ${w} 镜像到 portal 宿主`).toBe(expected)
      el.remove()
    }
  })

  it('裁剪开态宿主宽度变化经 ResizeObserver 重算并同步镜像到 portal 宿主；断连回收无孤儿', () => {
    const el = mountDefault({ crop: '', 'list-type': 'picture-card', accept: 'image/*' })
    stubClientWidth(el, 360)
    openCropOf(el)
    expect(el.getAttribute('data-crop-scale')).toBe('sm')
    expect(requirePortalHost('oas-portal-upload-crop').getAttribute('data-crop-scale')).toBe('sm')

    stubClientWidth(el, 320)
    for (const fire of roCallbacks) fire()
    expect(el.getAttribute('data-crop-scale')).toBe('xs')
    expect(requirePortalHost('oas-portal-upload-crop').getAttribute('data-crop-scale')).toBe('xs')

    el.remove()
    expect(portalHost('oas-portal-upload-crop'), '断连回收裁剪宿主').toBeNull()
    expect(portalHost('oas-portal-upload-preview'), '断连无预览孤儿').toBeNull()
    expect(shadowMask(el, '.crop-mask')!.hasAttribute('hidden')).toBe(true)

    // 预览开态断连同样无孤儿且遮罩复位隐藏，重连不复活
    document.body.appendChild(el)
    openPreviewOf(el)
    expect(requirePortalHost('oas-portal-upload-preview').isConnected).toBe(true)
    el.remove()
    expect(portalHost('oas-portal-upload-preview')).toBeNull()
    expect(shadowMask(el, '.preview-mask')!.hasAttribute('hidden')).toBe(true)
    document.body.appendChild(el)
    expect(portalHost('oas-portal-upload-preview'), '重连后不残留开态浮层').toBeNull()
  })

  it('内嵌他组件 shadow（getRootNode() !== document）时恒原位', () => {
    const outer = document.createElement('div')
    const outerShadow = outer.attachShadow({ mode: 'open' })
    document.body.appendChild(outer)
    const el = new OASUpload()
    outerShadow.appendChild(el)
    openPreviewOf(el)
    expect(portalHost('oas-portal-upload-preview')).toBeNull()
    expect(el.shadowRoot!.querySelector('.preview-mask')!.hasAttribute('hidden')).toBe(false)
  })

  it('样式表保留 @container 并补 :host([data-crop-scale]) 同档规则', () => {
    const el = mountDefault()
    const css = el.shadowRoot!.querySelector('style')!.textContent!
    expect(css).toContain('@container oas-upload (max-width: 400px)')
    expect(css).toContain('@container oas-upload (max-width: 340px)')
    expect(css).toMatch(/:host\(\[data-crop-scale='sm'\]\)\s+\.crop-dialog\s*\{[^}]*padding:\s*var\(--oas-space-2\)/)
    expect(css).toMatch(/:host\(\[data-crop-scale='sm'\]\)\s+\.crop-stage\s*\{[^}]*zoom:\s*0\.85/)
    expect(css).toMatch(/:host\(\[data-crop-scale='xs'\]\)\s+\.crop-stage\s*\{[^}]*zoom:\s*0\.75/)
  })
})

// ---- picture-card 缩略图键盘可达与预览焦点归还 ----
describe('OASUpload picture-card 缩略图可访问性', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: vi.fn(() => 'blob:mock-url'),
      revokeObjectURL: vi.fn(),
    })
  })

  afterEach(() => {
    document.body.innerHTML = ''
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  function mountCards(attrs: Record<string, string> = {}): OASUpload {
    const el = new OASUpload()
    el.setAttribute('list-type', 'picture-card')
    el.setAttribute('portal', 'off')
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    document.body.appendChild(el)
    el.files = [makeFile('a.png', 'image/png')]
    return el
  }

  function thumbOf(el: OASUpload): HTMLElement {
    return el.shadowRoot!.querySelector<HTMLElement>('.card .thumb')!
  }

  function pressKey(target: HTMLElement, key: string): KeyboardEvent {
    const ev = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, composed: true })
    target.dispatchEvent(ev)
    return ev
  }

  it('非禁用缩略图带 tabindex=0 + role=button + 可访问名，Enter/Space 打开预览，Esc 关闭归还焦点到该缩略图', () => {
    const el = mountCards()
    const thumb = thumbOf(el)
    expect(thumb.getAttribute('tabindex')).toBe('0')
    expect(thumb.getAttribute('role')).toBe('button')
    expect(thumb.getAttribute('aria-label')).toContain('a.png')

    const previews: string[] = []
    el.addEventListener('oas-preview', (e) => previews.push((e as CustomEvent<{ file: File }>).detail.file.name))

    // Enter 打开
    thumb.focus()
    const enterEv = pressKey(thumb, 'Enter')
    expect(enterEv.defaultPrevented).toBe(true)
    expect(el.shadowRoot!.querySelector('.preview-mask')!.hasAttribute('hidden')).toBe(false)
    expect(previews).toEqual(['a.png'])
    expect(el.shadowRoot!.activeElement?.classList.contains('preview-close')).toBe(true)

    // Esc 关闭：焦点归还触发缩略图而非 body / 上传区
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(el.shadowRoot!.querySelector('.preview-mask')!.hasAttribute('hidden')).toBe(true)
    expect(el.shadowRoot!.activeElement).toBe(thumb)

    // Space 打开（阻止页面滚动默认行为），关闭按钮关闭同样归还焦点
    pressKey(thumb, ' ')
    expect(previews).toEqual(['a.png', 'a.png'])
    el.shadowRoot!.querySelector<HTMLButtonElement>('.preview-close')!.click()
    expect(el.shadowRoot!.activeElement).toBe(thumb)
  })

  it('鼠标点击缩略图（焦点原本在 body）打开预览，关闭后焦点归还该缩略图', () => {
    const el = mountCards()
    const thumb = thumbOf(el)
    ;(document.activeElement as HTMLElement | null)?.blur?.()
    expect(document.activeElement).toBe(document.body)

    thumb.click()
    expect(el.shadowRoot!.querySelector('.preview-mask')!.hasAttribute('hidden')).toBe(false)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(el.shadowRoot!.activeElement, '鼠标点击未先聚焦时也应按触发元素归还焦点').toBe(thumb)
  })

  it('disabled 初始与动态切换：不挂 tabindex/role，点击与 Enter/Space 均不打开预览', () => {
    const el = mountCards({ disabled: '' })
    const thumb = thumbOf(el)
    expect(thumb.hasAttribute('tabindex')).toBe(false)
    expect(thumb.hasAttribute('role')).toBe(false)
    thumb.click()
    pressKey(thumb, 'Enter')
    pressKey(thumb, ' ')
    expect(el.shadowRoot!.querySelector('.preview-mask')!.hasAttribute('hidden')).toBe(true)

    // 动态解除 disabled → 恢复可聚焦与键盘激活；再禁用 → 移除
    el.removeAttribute('disabled')
    const enabledThumb = thumbOf(el)
    expect(enabledThumb.getAttribute('tabindex')).toBe('0')
    expect(enabledThumb.getAttribute('role')).toBe('button')
    el.setAttribute('disabled', '')
    const reDisabledThumb = thumbOf(el)
    expect(reDisabledThumb.hasAttribute('tabindex')).toBe(false)
    expect(reDisabledThumb.hasAttribute('role')).toBe(false)
    pressKey(reDisabledThumb, 'Enter')
    expect(el.shadowRoot!.querySelector('.preview-mask')!.hasAttribute('hidden')).toBe(true)
  })

  it('焦点环样式复用 --oas-focus-ring（inset 防卡片 overflow 裁切）并含 forced-colors 回退', () => {
    const el = mountCards()
    const css = el.shadowRoot!.querySelector('style')!.textContent!
    expect(css).toMatch(/\.card \.thumb:focus-visible\s*\{[^}]*box-shadow:\s*inset var\(--oas-focus-ring\)/)
    const forcedBlock = css.slice(css.indexOf('@media (forced-colors: active)'))
    expect(forcedBlock).toContain('.card .thumb:focus-visible')
    expect(forcedBlock).toMatch(/\.card \.thumb:focus-visible\s*\{[^}]*outline:\s*1px solid CanvasText/)
  })
})

// ---- 浮层互斥、portal 容器复位、预览触发源补全与焦点归还兜底 ----
describe('OASUpload 浮层互斥、portal 容器复位与焦点归还兜底', () => {
  let roCallbacks: Array<() => void>

  beforeEach(() => {
    document.body.innerHTML = ''
    roCallbacks = []
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: vi.fn(() => 'blob:mock-url'),
      revokeObjectURL: vi.fn(),
    })
    class FakeResizeObserver {
      constructor(cb: ResizeObserverCallback) {
        roCallbacks.push(() => cb([], this as unknown as ResizeObserver))
      }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
  })

  afterEach(() => {
    document.body.innerHTML = ''
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  function mountUpload(attrs: Record<string, string> = {}): OASUpload {
    const el = new OASUpload()
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    document.body.appendChild(el)
    return el
  }

  function stubClientWidth(el: HTMLElement, width: number): void {
    Object.defineProperty(el, 'clientWidth', { configurable: true, value: width })
  }

  function previewMaskOf(el: OASUpload): HTMLElement {
    const mask =
      el.shadowRoot!.querySelector<HTMLElement>('.preview-mask') ??
      document
        .querySelector<HTMLElement>('.oas-portal-upload-preview')
        ?.shadowRoot?.querySelector<HTMLElement>('.preview-mask')
    if (!mask) throw new Error('未找到预览遮罩')
    return mask
  }

  function cropMaskOf(el: OASUpload): HTMLElement {
    const mask =
      el.shadowRoot!.querySelector<HTMLElement>('.crop-mask') ??
      document
        .querySelector<HTMLElement>('.oas-portal-upload-crop')
        ?.shadowRoot?.querySelector<HTMLElement>('.crop-mask')
    if (!mask) throw new Error('未找到裁剪遮罩')
    return mask
  }

  it('portal 宿主复位 container（简写 none 或等价 longhand）：@container oas-upload 不误命中视口宽的 portal 宿主', () => {
    const el = mountUpload()
    const css = el.shadowRoot!.querySelector('style')!.textContent!
    const resetBlock =
      css.match(/:host\(\.oas-portal-upload-preview\)\s*,\s*:host\(\.oas-portal-upload-crop\)\s*\{([^}]*)\}/)?.[1] ?? ''
    expect(resetBlock, '缺 :host(.oas-portal-upload-preview), :host(.oas-portal-upload-crop) 复位规则').not.toBe('')
    const resetsByShorthand = /(?:^|[;\s])container:\s*none(?:\s*;|$)/.test(resetBlock)
    const resetsByLonghand = /container-type:\s*normal/.test(resetBlock) && /container-name:\s*none/.test(resetBlock)
    expect(
      resetsByShorthand || resetsByLonghand,
      'portal 宿主需复位 container（简写 container: none 或 container-type: normal + container-name: none）',
    ).toBe(true)
  })

  it('Esc 互斥（portal=off / on）：预览开态上再开裁剪，第一次 Esc 只取消裁剪，第二次 Esc 才关预览', () => {
    for (const portal of ['off', 'on']) {
      const el = mountUpload({ crop: '', 'list-type': 'picture-card', accept: 'image/*', portal })
      el.files = [makeFile('a.png', 'image/png')]
      el.shadowRoot!.querySelector<HTMLElement>('.card .thumb')!.click()
      expect(previewMaskOf(el).hasAttribute('hidden'), `portal=${portal} 预览已打开`).toBe(false)

      pick(el, [makeFile('b.png', 'image/png')])
      expect(cropMaskOf(el).hasAttribute('hidden'), `portal=${portal} 裁剪在预览之上打开`).toBe(false)
      expect(previewMaskOf(el).hasAttribute('hidden')).toBe(false)

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      expect(cropMaskOf(el).hasAttribute('hidden'), `portal=${portal} 第一次 Esc 取消裁剪`).toBe(true)
      expect(previewMaskOf(el).hasAttribute('hidden'), `portal=${portal} 第一次 Esc 不关下层预览`).toBe(false)

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      expect(previewMaskOf(el).hasAttribute('hidden'), `portal=${portal} 第二次 Esc 关闭预览`).toBe(true)
      el.remove()
    }
  })

  it('触发源补全：list 的 .name-btn 与卡片操作区 .act 在未先聚焦点击打开预览时，关闭归还触发按钮', () => {
    const listEl = mountUpload({ portal: 'off' })
    listEl.files = [makeFile('doc.png', 'image/png')]
    const nameBtn = listEl.shadowRoot!.querySelector<HTMLElement>('.item .name-btn')!
    ;(document.activeElement as HTMLElement | null)?.blur?.()
    expect(document.activeElement).toBe(document.body)
    nameBtn.click()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(listEl.shadowRoot!.activeElement, 'list 文件名按钮打开后焦点归还 .name-btn').toBe(nameBtn)
    listEl.remove()

    const cardEl = mountUpload({ 'list-type': 'picture-card' })
    cardEl.files = [makeFile('pic.png', 'image/png')]
    const actBtn = cardEl.shadowRoot!.querySelector<HTMLElement>('.card .actions .act')!
    ;(document.activeElement as HTMLElement | null)?.blur?.()
    actBtn.click()
    expect(previewMaskOf(cardEl).hasAttribute('hidden')).toBe(false)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(document.querySelectorAll('.oas-portal-upload-preview')).toHaveLength(0)
    expect(cardEl.shadowRoot!.activeElement, '卡片操作按钮打开后焦点归还 .act').toBe(actBtn)
  })

  it('触发源被上传进度刷新移除（renderList 重建缩略图）：关闭预览焦点回退 .zone 而非 body', () => {
    const el = mountUpload({ 'list-type': 'picture-card' })
    el.customRequest = () => ({ abort() {} })
    el.files = [makeFile('up.png', 'image/png')]
    const oldThumb = el.shadowRoot!.querySelector<HTMLElement>('.card .thumb')!
    oldThumb.click()
    expect(previewMaskOf(el).hasAttribute('hidden')).toBe(false)

    el.startUpload()
    expect(oldThumb.isConnected, '前置：上传刷新已重建列表，原触发缩略图已断连').toBe(false)
    expect(el.shadowRoot!.querySelector<HTMLElement>('.card .thumb')).not.toBe(oldThumb)

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(document.querySelector('.oas-portal-upload-preview')).toBeNull()
    expect(document.activeElement, '焦点落在 oas-upload 宿主而非 body').toBe(el)
    expect(el.shadowRoot!.activeElement?.classList.contains('zone'), '焦点回退到上传区 .zone').toBe(true)
    el.remove()
  })

  it('裁剪开态宿主宽度 320 → 500 → 360：data-crop-scale 在宿主与 portal 宿主同步 xs → 移除 → sm', () => {
    const el = mountUpload({ crop: '', 'list-type': 'picture-card', accept: 'image/*' })
    stubClientWidth(el, 320)
    pick(el, [makeFile('a.png', 'image/png')])
    const host = document.querySelector('.oas-portal-upload-crop') as HTMLElement
    expect(document.querySelectorAll('.oas-portal-upload-crop')).toHaveLength(1)
    expect(el.getAttribute('data-crop-scale')).toBe('xs')
    expect(host.getAttribute('data-crop-scale')).toBe('xs')

    stubClientWidth(el, 500)
    for (const fire of roCallbacks) fire()
    expect(el.hasAttribute('data-crop-scale'), '宽 500 宿主移除降档标记').toBe(false)
    expect(host.hasAttribute('data-crop-scale'), '宽 500 portal 宿主同步移除').toBe(false)

    stubClientWidth(el, 360)
    for (const fire of roCallbacks) fire()
    expect(el.getAttribute('data-crop-scale')).toBe('sm')
    expect(host.getAttribute('data-crop-scale')).toBe('sm')
  })
})
