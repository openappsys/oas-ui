import { OASElement } from '@oas-ui/core/oas-element'

const TARGET_STYLE = `
:host {
  display: block;
}
:host([hidden]) {
  display: none;
}
`

/** AnchorTarget 目标标记组件：`<oas-anchor-target id="x">` 包裹真实多级标题，
 *  作为锚点项的滚动定位目标（id 同步到内部 part=target 元素）。
 *  独立文件：组件源码扫描按文件归属收集 part / CSS 变量，与 oas-anchor 分文件
 *  避免彼此的 API 面互相串扰 */
export class OASAnchorTarget extends OASElement {
  static override get observedAttributes(): string[] {
    return ['id']
  }

  private template(): string {
    return `<style>${TARGET_STYLE}</style><div part="target" class="target"><slot></slot></div>`
  }

  protected override render(): void {
    this.shadow.innerHTML = this.template()
    this.syncId()
  }

  protected override hydrate(): boolean {
    if (!this.shadow.querySelector('.target')) return false
    this.syncId()
    return true
  }

  protected override update(): void {
    this.syncId()
  }

  private syncId(): void {
    const target = this.shadow.querySelector<HTMLElement>('.target')
    if (!target) return
    const id = this.getAttribute('id')
    if (id) target.setAttribute('id', id)
    else target.removeAttribute('id')
  }
}
