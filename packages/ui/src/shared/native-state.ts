/**
 * 原生表单控件实时值与 HTML 内容属性同步（表单/交易组件共用）。
 * 浏览器与 happy-dom 都不会把 `.value` / `.checked` 等 IDL 实时状态序列化为内容属性，
 * 选项重建产生的新节点也需同时落属性；统一在此写 defaultValue/defaultChecked（反射对应
 * 内容属性）与实时 IDL 值，保证 SSR 快照与组件 update() 后 DOM 的属性一致、无 JS 初值可见。
 */
export function syncInputValue(el: HTMLInputElement | HTMLTextAreaElement | null, value: string): void {
  if (!el) return
  el.value = el.defaultValue = value
}

export function syncInputChecked(el: HTMLInputElement | null, checked: boolean): void {
  if (!el) return
  el.checked = el.defaultChecked = checked
}

/** 仅支持单选 `<select>`：multiple 多选下 select.value 只反映首项，会误标/误清其余选中项（当前调用方均为单选，无 multiple 调用方） */
export function syncOptionsSelected(select: HTMLSelectElement | null): void {
  if (!select) return
  for (const opt of select.options) opt.toggleAttribute('selected', opt.value === select.value)
}
