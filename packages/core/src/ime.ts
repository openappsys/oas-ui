/** 输入法组合态事件最小结构（兼容 KeyboardEvent / InputEvent / 框架合成事件） */
export interface ImeKeyEventLike {
  isComposing?: boolean
  keyCode?: number
}

/** 判定键盘/输入事件是否处于输入法组合态（isComposing 或旧引擎 keyCode 229） */
export function isImeKeyEvent(e: ImeKeyEventLike): boolean {
  return Boolean(e.isComposing) || e.keyCode === 229
}
