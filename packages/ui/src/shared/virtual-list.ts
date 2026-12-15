/**
 * 虚拟列表激活判定：下拉面板打开 + `virtual` 属性声明 + vlist 已挂载且未隐藏。
 *
 * 回答「虚拟列表是否正在承载可见选项」（loading/空态/分组回退时 vlist 隐藏，
 * 同树列表可读，无需跨 shadow 读屏通道）。select / tree-select / auto-complete /
 * combobox 四处原先各自持有一份同义谓词，收敛为单一实现；
 * 开态口径差异留在组件侧由 `open` 参数传入：select / tree-select / auto-complete
 * 读内部 openState（非受控开合不反射 open 属性），combobox 读 open attribute。
 *
 * 纯函数（零 DOM）：vlist 仅需 hidden 字段（Pick 收窄，测试桩无需构造完整元素）。
 * 内部共享模块，不进 vite 公开入口（对齐 shared/listbox.ts）。
 */
import type { OASVirtualList } from '../data/virtual-list/index.js'

export function isVirtualListCarrying(
  open: boolean,
  virtualAttr: boolean,
  vlist: Pick<OASVirtualList, 'hidden'> | null,
): boolean {
  return open && virtualAttr && vlist !== null && !vlist.hidden
}
