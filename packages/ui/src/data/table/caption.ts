/**
 * 表题同步（WCAG 1.3.1）：caption 插槽（富内容，优先）→ caption 属性（纯文本兜底）。
 * 从 oas-table.ts 外置（核文件行数基线机制鼓励新逻辑独立成模块）。
 *
 * - 两者皆空时不渲染 caption（hidden，不占位）；变化独立于渲染签名（不整表重建、不丢焦点）。
 * - 「宿主是否提供 caption 槽内容」直接用宿主 children 判定——不要用
 *   slot.assignedNodes({ flatten: true })：flatten 会把 slot 自身的 fallback 算作 slotted，
 *   与本函数「无 slotted 时插 fallback」互相驱动成无限循环（实测 5s 内 5.5 万次调用、页面卡死）。
 * - re-entrancy guard（WeakSet）：fallback 写入可能触发 Chromium 的 slotchange → 回调再同步。
 * - 同值不写：hidden 每次写会经 ResizeObserver（滚动容器）→ 窗口重算 → 再同步的反馈环。
 */
const syncing = new WeakSet<HTMLElement>()

export function syncTableCaption(host: HTMLElement & { shadowRoot: ShadowRoot | null }): void {
  if (syncing.has(host)) return
  syncing.add(host)
  try {
    const cap = host.shadowRoot?.querySelector<HTMLElement>('[part="caption"]')
    if (!cap) return
    const slot = cap.querySelector('slot') as HTMLSlotElement | null
    const attrText = host.getAttribute('caption')?.trim() ?? ''
    const hasSlotted = [...host.children].some((c) => c.getAttribute('slot') === 'caption')
    // 快速意图判断：无 caption 属性且宿主 light DOM 无槽内容 → 直接收起（绝大多数表秒过）
    if (attrText === '' && !hasSlotted) {
      if (cap.hidden !== true) cap.hidden = true
      return
    }
    // 无宿主槽内容时以属性文本作 slot fallback（文本节点挂在 slot 内；同值不写）
    if (slot) {
      const fallback = slot.querySelector('.caption-fallback')
      if (!hasSlotted && attrText) {
        if (fallback) {
          if (fallback.textContent !== attrText) fallback.textContent = attrText
        } else {
          const span = document.createElement('span')
          span.className = 'caption-fallback'
          span.textContent = attrText
          slot.appendChild(span)
        }
      } else if (fallback) {
        fallback.remove()
      }
    }
    const wantHidden = !hasSlotted && attrText === ''
    if (cap.hidden !== wantHidden) cap.hidden = wantHidden
  } finally {
    syncing.delete(host)
  }
}
