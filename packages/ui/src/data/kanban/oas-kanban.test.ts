import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { setLocale } from '@oas-ui/i18n'
import en from '@oas-ui/i18n/en'
import '@oas-ui/i18n'
import { OASKanban } from './index.js'

import { readShadowStyleText } from '@oas-ui/core/styles'
// oas-kanban 看板组件：columns/cards JSON 双通道 + HTML5 DnD 拖拽换列/列内排序 +
// oas-change { id, from, to, index } + 触屏移动菜单 + renderCard 自定义渲染。
// 二期：列拖拽重排（oas-column-reorder）+ WIP 限制（limit / data-over-limit）+
// 卡片多选（Ctrl/Shift 点击 + 多选拖拽 ids）+ 泳道（swimlane-by 分带 + 折叠 + 跨带拖拽）。
//
// happy-dom 限制（与 table 行拖拽测试同口径）：
// - 无排版测量（getBoundingClientRect 全 0）→ dragover 的上/下半按 clientY（列按 clientX）显式给值；
// - DragEvent 是裸 Event（不带 clientY/dataTransfer）→ 拖拽测试用 MouseEvent 补齐，
//   实现内部持有拖拽源 id，不依赖 dataTransfer。

const COLUMNS = [
  { key: 'todo', title: '待办' },
  { key: 'doing', title: '进行中' },
  { key: 'done', title: '已完成' },
]
const CARDS = [
  { id: 'c1', column: 'todo', title: '任务一' },
  { id: 'c2', column: 'todo', title: '任务二' },
  { id: 'c3', column: 'doing', title: '任务三' },
]

function mount(attrs: Record<string, string> = {}): OASKanban {
  const el = new OASKanban()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  if (!('columns' in attrs)) el.setAttribute('columns', JSON.stringify(COLUMNS))
  if (!('cards' in attrs)) el.setAttribute('cards', JSON.stringify(CARDS))
  // 遗留单测原位路径（移动菜单 portal 流由真浏览器 e2e 覆盖）
  el.setAttribute('portal', 'off')
  document.body.appendChild(el)
  return el
}

function shadow(el: OASKanban): ShadowRoot {
  return el.shadowRoot!
}

/** 各列容器（.column），按 columns 顺序 */
function columnEls(el: OASKanban): HTMLElement[] {
  return [...shadow(el).querySelectorAll<HTMLElement>('.column[data-key]')]
}

/** 按 columns 定义序取列 key 对应的列容器 */
function columnOf(el: OASKanban, key: string): HTMLElement {
  return shadow(el).querySelector<HTMLElement>(`.column[data-key="${key}"]`)!
}

/** 列内卡片元素（按展示顺序） */
function cardsOf(el: OASKanban, key: string): HTMLElement[] {
  return [...columnOf(el, key).querySelectorAll<HTMLElement>('.card[data-id]')]
}

function cardOf(el: OASKanban, id: string): HTMLElement {
  return shadow(el).querySelector<HTMLElement>(`.card[data-id="${id}"]`)!
}

/** happy-dom 拖拽事件：MouseEvent 补 clientY（DragEvent 为裸 Event） */
function dragEvent(type: string, init: MouseEventInit = {}): Event {
  return new MouseEvent(type, { bubbles: true, composed: true, ...init })
}

/** 收集 oas-change 事件 */
function trackChange(el: OASKanban): CustomEvent[] {
  const events: CustomEvent[] = []
  el.addEventListener('oas-change', (e) => events.push(e as CustomEvent))
  return events
}

/** 完整拖放：dragstart → dragover → drop → dragend */
function dragDrop(el: OASKanban, fromId: string, target: HTMLElement, clientY: number): void {
  cardOf(el, fromId)!.dispatchEvent(dragEvent('dragstart'))
  target.dispatchEvent(dragEvent('dragover', { clientY }))
  target.dispatchEvent(dragEvent('drop', { clientY }))
  cardOf(el, fromId)!.dispatchEvent(dragEvent('dragend'))
}

/** 泳道测试数据：prio 字段分带——high（s1,s4）/ low（s2）/（空）（s3、s5，首现序） */
const SWIM_COLUMNS = [
  { key: 'todo', title: '待办' },
  { key: 'doing', title: '进行中' },
]
const SWIM_CARDS = [
  { id: 's1', column: 'todo', title: '高优一', prio: 'high' },
  { id: 's2', column: 'doing', title: '低优一', prio: 'low' },
  { id: 's3', column: 'todo', title: '无值' },
  { id: 's4', column: 'doing', title: '高优二', prio: 'high' },
  { id: 's5', column: 'todo', title: '空串', prio: '' },
]

function mountSwim(attrs: Record<string, string> = {}): OASKanban {
  return mount({
    'swimlane-by': 'prio',
    columns: JSON.stringify(SWIM_COLUMNS),
    cards: JSON.stringify(SWIM_CARDS),
    ...attrs,
  })
}

/** 泳道带（.lane），按 data-lane 原值查找 */
function laneOf(el: OASKanban, lane: string): HTMLElement {
  return [...shadow(el).querySelectorAll<HTMLElement>('.lane[data-lane]')].find(
    (l) => l.getAttribute('data-lane') === lane,
  )!
}

/** 泳道带 × 列 = 单元格 */
function cellOf(el: OASKanban, lane: string, key: string): HTMLElement {
  return [...shadow(el).querySelectorAll<HTMLElement>('.lane-cell[data-column]')].find(
    (c) => c.getAttribute('data-column') === key && c.closest('.lane')?.getAttribute('data-lane') === lane,
  )!
}

/** 单元格内卡片元素 */
function cardsInCell(el: OASKanban, lane: string, key: string): HTMLElement[] {
  return [...cellOf(el, lane, key).querySelectorAll<HTMLElement>('.card[data-id]')]
}

/** 列头（两种模式统一携带 data-key） */
function headOf(el: OASKanban, key: string): HTMLElement {
  return shadow(el).querySelector<HTMLElement>(`.column-head[data-key="${key}"]`)!
}

/** 列头拖拽手柄 */
function handleOf(el: OASKanban, key: string): HTMLElement {
  return headOf(el, key).querySelector<HTMLElement>('.column-drag')!
}

/** 完整列拖放：手柄 dragstart → 目标列头 dragover（clientX 定前/后半）→ drop → dragend */
function columnDragDrop(el: OASKanban, fromKey: string, toKey: string, clientX: number): void {
  handleOf(el, fromKey).dispatchEvent(dragEvent('dragstart'))
  headOf(el, toKey).dispatchEvent(dragEvent('dragover', { clientX }))
  headOf(el, toKey).dispatchEvent(dragEvent('drop', { clientX }))
  handleOf(el, fromKey).dispatchEvent(dragEvent('dragend'))
}

/** 收集 oas-column-reorder 事件 */
function trackColumnReorder(el: OASKanban): CustomEvent[] {
  const events: CustomEvent[] = []
  el.addEventListener('oas-column-reorder', (e) => events.push(e as CustomEvent))
  return events
}

/** 点击卡片（可带修饰键） */
function clickCard(el: OASKanban, id: string, init: MouseEventInit = {}): void {
  cardOf(el, id).dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, ...init }))
}

/** 当前带 data-selected 的卡片 id */
function selectedIds(el: OASKanban): string[] {
  return [...shadow(el).querySelectorAll<HTMLElement>('.card[data-selected]')].map((c) => c.getAttribute('data-id')!)
}

describe('OASKanban', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  describe('渲染', () => {
    it('按 columns 渲染列容器与列头标题', () => {
      const el = mount()
      const cols = columnEls(el)
      expect(cols.length).toBe(3)
      expect(cols.map((c) => c.getAttribute('data-key'))).toEqual(['todo', 'doing', 'done'])
      const titles = cols.map((c) => c.querySelector<HTMLElement>('.column-title')!.textContent)
      expect(titles).toEqual(['待办', '进行中', '已完成'])
    })

    it('卡片按 column 字段分组渲染，卡片渲染 title', () => {
      const el = mount()
      expect(cardsOf(el, 'todo').map((c) => c.getAttribute('data-id'))).toEqual(['c1', 'c2'])
      expect(cardsOf(el, 'doing').map((c) => c.getAttribute('data-id'))).toEqual(['c3'])
      expect(cardsOf(el, 'done')).toEqual([])
      expect(cardOf(el, 'c1')!.querySelector<HTMLElement>('.card-title')!.textContent).toBe('任务一')
    })

    it('列头显示卡片计数', () => {
      const el = mount()
      const count = (key: string) => columnOf(el, key).querySelector<HTMLElement>('.column-count')!.textContent
      expect(count('todo')).toBe('2')
      expect(count('doing')).toBe('1')
      expect(count('done')).toBe('0')
    })

    it('键盘可达：卡片 tabindex=0 + listitem 语义；非空列体 role=list + aria-label 列名（空列无 list 语义）', () => {
      const el = mount()
      for (const card of shadow(el).querySelectorAll<HTMLElement>('.card')) {
        expect(card.getAttribute('tabindex')).toBe('0')
        expect(card.getAttribute('role')).toBe('listitem')
      }
      for (const col of columnEls(el)) {
        const body = col.querySelector<HTMLElement>('.column-body')!
        const hasCards = body.querySelector('.card') !== null
        if (hasCards) {
          expect(body.getAttribute('role')).toBe('list')
          expect(body.getAttribute('aria-label')).toBe(col.querySelector<HTMLElement>('.column-title')!.textContent)
        } else {
          // 空列不设 role=list（axe aria-required-children：list 必有 listitem 子元素）
          expect(body.getAttribute('role')).toBeNull()
          expect(body.querySelectorAll('.empty-column').length, '空列占位在').toBe(1)
        }
      }
    })

    it('卡片 aria-posinset/aria-setsize：列内 1 基绝对位次 + 列全量卡数（读屏总量口径）', () => {
      const el = mount()
      const todo = cardsOf(el, 'todo')
      expect(todo.map((c) => c.getAttribute('aria-posinset'))).toEqual(['1', '2'])
      expect(todo.map((c) => c.getAttribute('aria-setsize'))).toEqual(['2', '2'])
      const doing = cardsOf(el, 'doing')
      expect(doing.map((c) => c.getAttribute('aria-posinset'))).toEqual(['1'])
      expect(doing.map((c) => c.getAttribute('aria-setsize'))).toEqual(['1'])
    })

    it('column 字段不在 columns 中的卡片忽略（不渲染）', () => {
      const el = mount({ cards: JSON.stringify([...CARDS, { id: 'cx', column: 'nope', title: '游卡' }]) })
      expect(cardOf(el, 'cx')).toBeNull()
      expect(shadow(el).querySelectorAll('.card').length).toBe(3)
    })

    it('空列显示占位文案（i18n zh-CN）', () => {
      const el = mount()
      const empty = columnOf(el, 'done').querySelector<HTMLElement>('.empty-column')!
      expect(empty.textContent).toBe('拖拽卡片到此处')
      // 非空列无占位
      expect(columnOf(el, 'todo').querySelector('.empty-column')).toBeNull()
    })

    it('locale 切换：占位文案随 setLocale 翻译', () => {
      const el = mount({ cards: '[]' })
      expect(columnOf(el, 'todo').querySelector<HTMLElement>('.empty-column')!.textContent).toBe('拖拽卡片到此处')
      setLocale(en)
      expect(columnOf(el, 'todo').querySelector<HTMLElement>('.empty-column')!.textContent).toBe('Drag cards here')
    })

    it('empty-column-text 属性覆盖占位文案', () => {
      const el = mount({ 'empty-column-text': '把任务拖进来' })
      expect(columnOf(el, 'done').querySelector<HTMLElement>('.empty-column')!.textContent).toBe('把任务拖进来')
    })

    it('columns 空数组：无列容器不炸；cards 空数组：全部空列占位', () => {
      const noCols = mount({ columns: '[]', cards: '[]' })
      expect(columnEls(noCols).length).toBe(0)
      const noCards = mount({ cards: '[]' })
      for (const col of columnEls(noCards)) {
        expect(col.querySelectorAll('.empty-column').length).toBe(1)
      }
    })

    it('非法 JSON 属性：回退空数组不抛异常', () => {
      const el = mount({ columns: '{bad', cards: 'not-json' })
      expect(columnEls(el).length).toBe(0)
    })
  })

  describe('数据双通道（attribute JSON + property）', () => {
    it('cards property setter 反射回 attribute，getter 返回数组', () => {
      const el = mount({ cards: '[]' })
      const next = [{ id: 'p1', column: 'todo', title: '属性卡' }]
      el.cards = next
      expect(JSON.parse(el.getAttribute('cards')!)).toEqual(next)
      expect(el.cards).toEqual(next)
      expect(cardsOf(el, 'todo').length).toBe(1)
    })

    it('columns property setter 反射回 attribute', () => {
      const el = mount({ columns: '[]', cards: '[]' })
      el.columns = [{ key: 'a', title: '甲列' }]
      expect(JSON.parse(el.getAttribute('columns')!)).toEqual([{ key: 'a', title: '甲列' }])
      expect(columnEls(el).length).toBe(1)
    })
  })

  describe('拖拽换列（HTML5 DnD）', () => {
    it('dragstart 标记源卡淡化；dragend/drop 后清除标记', () => {
      const el = mount()
      cardOf(el, 'c1').dispatchEvent(dragEvent('dragstart'))
      expect(cardOf(el, 'c1').classList.contains('drag-source')).toBe(true)
      cardOf(el, 'c1').dispatchEvent(dragEvent('dragend'))
      expect(cardOf(el, 'c1').classList.contains('drag-source')).toBe(false)
    })

    it('dragover 期间源卡淡化保持（落点标记清除不连带源淡化）', () => {
      const el = mount()
      cardOf(el, 'c1').dispatchEvent(dragEvent('dragstart'))
      // 多次 dragover（落点标记反复清除重画）：源卡淡化必须全程保持
      cardOf(el, 'c3').dispatchEvent(dragEvent('dragover', { clientY: -10 }))
      expect(cardOf(el, 'c1').classList.contains('drag-source')).toBe(true)
      cardOf(el, 'c2').dispatchEvent(dragEvent('dragover', { clientY: 10 }))
      expect(cardOf(el, 'c1').classList.contains('drag-source')).toBe(true)
      cardOf(el, 'c1').dispatchEvent(dragEvent('dragend'))
      expect(cardOf(el, 'c1').classList.contains('drag-source')).toBe(false)
    })

    it('非卡片发起的 dragstart 不进入拖拽态', () => {
      const el = mount()
      columnOf(el, 'todo').dispatchEvent(dragEvent('dragstart'))
      expect(shadow(el).querySelector('.drag-source')).toBeNull()
    })

    it('dragover 目标卡上半/下半显示插入指示线（before/after）', () => {
      const el = mount()
      cardOf(el, 'c1').dispatchEvent(dragEvent('dragstart'))
      const c3 = cardOf(el, 'c3')
      c3.dispatchEvent(dragEvent('dragover', { clientY: -10 }))
      expect(c3.classList.contains('drop-before')).toBe(true)
      expect(c3.classList.contains('drop-after')).toBe(false)
      c3.dispatchEvent(dragEvent('dragover', { clientY: 10 }))
      expect(c3.classList.contains('drop-before')).toBe(false)
      expect(c3.classList.contains('drop-after')).toBe(true)
      cardOf(el, 'c1').dispatchEvent(dragEvent('dragend'))
      expect(c3.classList.contains('drop-after')).toBe(false)
    })

    it('dragover 空列/列尾：列体显示落点标记', () => {
      const el = mount()
      cardOf(el, 'c1').dispatchEvent(dragEvent('dragstart'))
      const emptyBody = columnOf(el, 'done').querySelector<HTMLElement>('.column-body')!
      emptyBody.dispatchEvent(dragEvent('dragover', { clientY: 0 }))
      expect(emptyBody.classList.contains('drop-tail')).toBe(true)
      cardOf(el, 'c1').dispatchEvent(dragEvent('dragend'))
      expect(emptyBody.classList.contains('drop-tail')).toBe(false)
    })

    it('跨列拖放：派发 oas-change { id, from, to, index }，回写 cards attribute（column 更新）', () => {
      const el = mount()
      const events = trackChange(el)
      dragDrop(el, 'c2', cardOf(el, 'c3'), -10) // todo 的 c2 → doing 的 c3 上方（index 0）
      expect(events).toHaveLength(1)
      expect(events[0]!.detail).toEqual({ id: 'c2', from: 'todo', to: 'doing', index: 0 })
      expect(events[0]!.bubbles).toBe(true)
      expect(events[0]!.composed).toBe(true)
      const cards = JSON.parse(el.getAttribute('cards')!) as Array<Record<string, unknown>>
      const moved = cards.find((c) => c.id === 'c2')!
      expect(moved.column).toBe('doing')
      // 重渲染后分组正确
      expect(cardsOf(el, 'doing').map((c) => c.getAttribute('data-id'))).toEqual(['c2', 'c3'])
      expect(cardsOf(el, 'todo').map((c) => c.getAttribute('data-id'))).toEqual(['c1'])
    })

    it('跨列拖到列尾/空列：index = 目标列卡数', () => {
      const el = mount()
      const events = trackChange(el)
      dragDrop(el, 'c1', columnOf(el, 'done').querySelector<HTMLElement>('.column-body')!, 0)
      expect(events).toHaveLength(1)
      expect(events[0]!.detail).toEqual({ id: 'c1', from: 'todo', to: 'done', index: 0 })
    })

    it('跨列插入目标列中间：before 目标卡 index=其位次，after 则 +1', () => {
      const el = mount({
        cards: JSON.stringify([
          { id: 'a', column: 'todo', title: 'A' },
          { id: 'x', column: 'doing', title: 'X' },
          { id: 'y', column: 'doing', title: 'Y' },
        ]),
      })
      const events = trackChange(el)
      dragDrop(el, 'a', cardOf(el, 'y'), -10) // doing 的 Y 上方 → index 1（X 之后）
      expect(events[0]!.detail).toEqual({ id: 'a', from: 'todo', to: 'doing', index: 1 })
      expect(cardsOf(el, 'doing').map((c) => c.getAttribute('data-id'))).toEqual(['x', 'a', 'y'])
    })

    it('同列排序：index 为移除自身后的插入位；cards 数组顺序更新', () => {
      const el = mount()
      const events = trackChange(el)
      // c2（todo[1]）拖到 c1（todo[0]）上半 → 移除自身后插入位 0
      dragDrop(el, 'c2', cardOf(el, 'c1'), -10)
      expect(events).toHaveLength(1)
      expect(events[0]!.detail).toEqual({ id: 'c2', from: 'todo', to: 'todo', index: 0 })
      expect(cardsOf(el, 'todo').map((c) => c.getAttribute('data-id'))).toEqual(['c2', 'c1'])
      const cards = JSON.parse(el.getAttribute('cards')!) as Array<Record<string, unknown>>
      expect(cards.map((c) => c.id)).toEqual(['c2', 'c1', 'c3'])
    })

    it('拖回原位：不派发 oas-change、attribute 不变', () => {
      const el = mount()
      const before = el.getAttribute('cards')
      const events = trackChange(el)
      // c1（todo[0]）拖到 c2（todo[1]）上半：视觉位 1 == 原位 0 的下方（紧贴自身）→ 原位
      dragDrop(el, 'c1', cardOf(el, 'c2'), -10)
      // c2（todo[1]）拖到 c1（todo[0]）下半：视觉位 1 == 原位 → 原位
      dragDrop(el, 'c2', cardOf(el, 'c1'), 10)
      expect(events).toHaveLength(0)
      expect(el.getAttribute('cards')).toBe(before)
    })

    it('未经过 dragover 的 drop：零操作', () => {
      const el = mount()
      const before = el.getAttribute('cards')
      const events = trackChange(el)
      cardOf(el, 'c1').dispatchEvent(dragEvent('dragstart'))
      columnOf(el, 'done').dispatchEvent(dragEvent('drop', { clientY: 0 }))
      expect(events).toHaveLength(0)
      expect(el.getAttribute('cards')).toBe(before)
    })

    it('drop 后指示线全部清除（无孤儿标记）', () => {
      const el = mount()
      cardOf(el, 'c1').dispatchEvent(dragEvent('dragstart'))
      cardOf(el, 'c3').dispatchEvent(dragEvent('dragover', { clientY: -10 }))
      cardOf(el, 'c3').dispatchEvent(dragEvent('drop', { clientY: -10 }))
      expect(shadow(el).querySelector('.drop-before, .drop-after, .drop-tail, .drag-source')).toBeNull()
    })
  })

  describe('触屏移动菜单', () => {
    function moveBtn(el: OASKanban, id: string): HTMLButtonElement {
      return cardOf(el, id).querySelector<HTMLButtonElement>('.card-move')!
    }

    function openMenu(el: OASKanban, id: string): HTMLElement {
      moveBtn(el, id).dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
      return shadow(el).querySelector<HTMLElement>('.move-menu')!
    }

    it('每张卡片带移动按钮（aria-label + haspopup）', () => {
      const el = mount()
      const btn = moveBtn(el, 'c1')
      expect(btn.getAttribute('aria-label')).toBe('移动卡片')
      expect(btn.getAttribute('aria-haspopup')).toBe('menu')
    })

    it('点击按钮打开菜单：上移/下移/其它列名；aria-expanded 同步', () => {
      const el = mount()
      const menu = openMenu(el, 'c2')
      expect(menu.getAttribute('role')).toBe('menu')
      const items = [...menu.querySelectorAll<HTMLElement>('[role="menuitem"]')]
      const labels = items.map((i) => i.textContent)
      expect(labels[0]).toBe('上移')
      expect(labels[1]).toBe('下移')
      expect(labels.slice(2)).toEqual(['进行中', '已完成']) // 其它列（排除当前列 todo）
      expect(moveBtn(el, 'c2').getAttribute('aria-expanded')).toBe('true')
    })

    it('首卡上移禁用、末卡下移禁用（aria-disabled）', () => {
      const el = mount()
      openMenu(el, 'c1')
      const items = [...shadow(el).querySelectorAll<HTMLElement>('.move-menu [role="menuitem"]')]
      expect(items[0]!.getAttribute('aria-disabled')).toBe('true')
      expect(items[1]!.getAttribute('aria-disabled')).not.toBe('true')
      // 关掉再开末卡（同列末张 c2）
      shadow(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }))
      openMenu(el, 'c2')
      const items2 = [...shadow(el).querySelectorAll<HTMLElement>('.move-menu [role="menuitem"]')]
      expect(items2[0]!.getAttribute('aria-disabled')).not.toBe('true')
      expect(items2[1]!.getAttribute('aria-disabled')).toBe('true')
    })

    it('点击「上移」：同列 index-1，派发 oas-change 并关菜单', () => {
      const el = mount()
      const events = trackChange(el)
      openMenu(el, 'c2')
      const up = shadow(el).querySelector<HTMLElement>('.move-menu [role="menuitem"]')!
      up.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
      expect(events).toHaveLength(1)
      expect(events[0]!.detail).toEqual({ id: 'c2', from: 'todo', to: 'todo', index: 0 })
      expect(cardsOf(el, 'todo').map((c) => c.getAttribute('data-id'))).toEqual(['c2', 'c1'])
      expect(shadow(el).querySelector('.move-menu')).toBeNull()
    })

    it('点击「下移」：同列下移一位（index 经原位判定换算后正确落位），派发 oas-change——回归（旧版 idx+1 被原位判定静默吞掉恒为死按钮）', () => {
      const el = mount()
      const events = trackChange(el)
      // 中间卡下移：c1（todo 首位）→ 移到第二位
      openMenu(el, 'c1')
      const down = [...shadow(el).querySelectorAll<HTMLElement>('.move-menu [role="menuitem"]')].find(
        (i) => i.textContent === '下移',
      )!
      down.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
      expect(events, '下移必须派发事件（旧版恒零操作）').toHaveLength(1)
      expect(events[0]!.detail).toEqual({ id: 'c1', from: 'todo', to: 'todo', index: 1 })
      expect(cardsOf(el, 'todo').map((c) => c.getAttribute('data-id'))).toEqual(['c2', 'c1'])
      // 换一张卡（c2，此时在首位）下移：回到原序，事件 index=1
      openMenu(el, 'c2')
      const down2 = [...shadow(el).querySelectorAll<HTMLElement>('.move-menu [role="menuitem"]')].find(
        (i) => i.textContent === '下移',
      )!
      down2.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
      expect(events).toHaveLength(2)
      expect(events[1]!.detail).toEqual({ id: 'c2', from: 'todo', to: 'todo', index: 1 })
      expect(cardsOf(el, 'todo').map((c) => c.getAttribute('data-id'))).toEqual(['c1', 'c2'])
    })

    it('菜单自身滚动豁免：composedPath 含 .move-menu 的 document scroll 不关菜单，外部滚动关闭', () => {
      const el = mount()
      openMenu(el, 'c1')
      const menu = shadow(el).querySelector('.move-menu') as HTMLElement
      // 菜单内部滚动（composedPath 含 .move-menu）：豁免，菜单保持打开
      menu.dispatchEvent(new Event('scroll', { bubbles: true, composed: true }))
      expect(shadow(el).querySelectorAll('.move-menu').length, '菜单自身滚动豁免').toBe(1)
      // 外部滚动（document 级，path 不含菜单）：关闭
      document.body.dispatchEvent(new Event('scroll', { bubbles: true, composed: true }))
      expect(shadow(el).querySelector('.move-menu'), '外部滚动关菜单').toBeNull()
    })

    it('菜单关闭后重开：document 监听幂等重挂（断开重连场景的外点关闭仍可用）', () => {
      const el = mount()
      openMenu(el, 'c1')
      expect(shadow(el).querySelectorAll('.move-menu').length).toBe(1)
      // 外点关闭
      document.body.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
      expect(shadow(el).querySelector('.move-menu')).toBeNull()
      // 重开后外点仍可关闭（监听随菜单生命周期幂等重挂）
      openMenu(el, 'c1')
      expect(shadow(el).querySelectorAll('.move-menu').length).toBe(1)
      document.body.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
      expect(shadow(el).querySelector('.move-menu')).toBeNull()
    })

    it('点击列名项：跨列移动', () => {
      const el = mount()
      const events = trackChange(el)
      openMenu(el, 'c1')
      const done = [...shadow(el).querySelectorAll<HTMLElement>('.move-menu [role="menuitem"]')].find(
        (i) => i.textContent === '已完成',
      )!
      done.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
      expect(events[0]!.detail).toEqual({ id: 'c1', from: 'todo', to: 'done', index: 0 })
      expect(cardsOf(el, 'done').map((c) => c.getAttribute('data-id'))).toEqual(['c1'])
    })

    it('Esc 与点击外部关闭菜单', () => {
      const el = mount()
      openMenu(el, 'c1')
      expect(shadow(el).querySelectorAll('.move-menu').length).toBe(1)
      shadow(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }))
      expect(shadow(el).querySelector('.move-menu')).toBeNull()
      openMenu(el, 'c1')
      el.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
      expect(shadow(el).querySelector('.move-menu')).toBeNull()
    })

    it('aria-disabled 的菜单项点击不生效', () => {
      const el = mount()
      const before = el.getAttribute('cards')
      const events = trackChange(el)
      openMenu(el, 'c1')
      const up = shadow(el).querySelector<HTMLElement>('.move-menu [role="menuitem"]')!
      up.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
      expect(events).toHaveLength(0)
      expect(el.getAttribute('cards')).toBe(before)
      expect(shadow(el).querySelectorAll('.move-menu').length).toBe(1)
    })
  })

  describe('renderCard 自定义渲染（property 函数通道）', () => {
    it('返回 Node 直接挂载', () => {
      const el = mount()
      el.renderCard = () => {
        const badge = document.createElement('oas-tag')
        badge.textContent = '高优'
        return badge
      }
      const card = cardOf(el, 'c1')!
      expect(card.querySelectorAll('oas-tag').length).toBe(1)
      expect(card.querySelector('oas-tag')!.textContent).toBe('高优')
      expect(card.querySelector('.card-title')).toBeNull()
    })

    it('返回字符串按 textContent 渲染（防注入，不解析 HTML）', () => {
      const el = mount()
      el.renderCard = (card) => `<b>${String(card.title)}</b>`
      const card = cardOf(el, 'c1')!
      expect(card.textContent).toBe('<b>任务一</b>')
      expect(card.querySelector('b')).toBeNull()
    })

    it('函数在场时拖放只更新内存数据，不反射 cards attribute', () => {
      const el = mount()
      const before = el.getAttribute('cards')
      el.renderCard = (card) => String(card.title)
      const events = trackChange(el)
      dragDrop(el, 'c1', columnOf(el, 'done').querySelector<HTMLElement>('.column-body')!, 0)
      expect(events).toHaveLength(1)
      expect(events[0]!.detail).toEqual({ id: 'c1', from: 'todo', to: 'done', index: 0 })
      expect(el.getAttribute('cards')).toBe(before) // attribute 保持原值
      expect(el.cards.find((c) => c.id === 'c1')!.column).toBe('done')
      // 渲染跟随内存数据
      expect(cardsOf(el, 'done').length).toBe(1)
    })

    it('非函数赋值静默忽略（回落默认 title 渲染）', () => {
      const el = mount()
      el.renderCard = 'not-a-function' as unknown as (card: Record<string, unknown>) => Node | string
      expect(cardOf(el, 'c1')!.querySelectorAll('.card-title').length).toBe(1)
    })

    it('触屏移动按钮在自定义渲染下保留', () => {
      const el = mount()
      el.renderCard = (card) => String(card.title)
      expect(cardOf(el, 'c1')!.querySelectorAll('.card-move').length).toBe(1)
    })

    it('renderCard 先于连接赋值：首帧 cards 仍解析（面板非空）——回归', () => {
      // 框架桥接层常见时序：property 在 appendChild 前赋值。旧版 parse() 按 renderCard
      // 在场一刀切跳过 cards 解析 → 首帧空板且无告警
      const el = new OASKanban()
      el.setAttribute('columns', JSON.stringify(COLUMNS))
      el.setAttribute('cards', JSON.stringify(CARDS))
      el.renderCard = (card) => String(card.title)
      document.body.appendChild(el)
      expect(el.cards.length, 'cards 首帧解析（不被 renderCard 阻断）').toBe(CARDS.length)
      expect(shadow(el).querySelectorAll('.card').length, '面板渲染卡片').toBe(3)
    })

    it('renderCard 置 null 后：内存态（拖拽成果）保留，恢复默认 title 渲染', () => {
      const el = mount()
      el.renderCard = (card) => String(card.title)
      dragDrop(el, 'c1', columnOf(el, 'done').querySelector<HTMLElement>('.column-body')!, 0)
      el.renderCard = null
      // 修复后：parse 按 attribute 原文变化判定——attribute 未变（renderCard 路径不反射），
      // 内存态保留（拖拽成果不丢），渲染回落默认 title
      expect(el.cards.find((c) => c.id === 'c1')!.column).toBe('done')
      expect(cardsOf(el, 'done').length).toBe(1)
      expect(cardsOf(el, 'done')[0]!.querySelectorAll('.card-title').length).toBe(1)
    })
  })

  describe('列拖拽重排', () => {
    it('列头带拖拽手柄：draggable=true + aria-label（i18n）', () => {
      const el = mount()
      for (const col of columnEls(el)) {
        const handle = col.querySelector<HTMLElement>('.column-drag')!
        expect(handle.getAttribute('draggable')).toBe('true')
        expect(handle.getAttribute('aria-label')).toBe('拖拽调整列顺序')
      }
    })

    it('手柄拖拽换序：派发 oas-column-reorder { from, to, keys }，回写 columns，DOM 列序更新，cards 不动', () => {
      const el = mount()
      const cardsBefore = el.getAttribute('cards')
      const events = trackColumnReorder(el)
      columnDragDrop(el, 'todo', 'done', -10) // done 头左半 = 插在 done 之前 → 新位次 1
      expect(events).toHaveLength(1)
      expect(events[0]!.detail).toEqual({ from: 0, to: 1, keys: ['doing', 'todo', 'done'] })
      expect(events[0]!.bubbles).toBe(true)
      expect(events[0]!.composed).toBe(true)
      expect(JSON.parse(el.getAttribute('columns')!).map((c: { key: string }) => c.key)).toEqual([
        'doing',
        'todo',
        'done',
      ])
      expect(columnEls(el).map((c) => c.getAttribute('data-key'))).toEqual(['doing', 'todo', 'done'])
      expect(el.getAttribute('cards')).toBe(cardsBefore)
    })

    it('拖到紧邻位置零操作：不派发、columns 不变、无落点指示残留', () => {
      const el = mount()
      const before = el.getAttribute('columns')
      const events = trackColumnReorder(el)
      // doing(1) 拖到 done 头左半 → 视觉位 2 → 移除后插入位 1 === 原位 → 零操作
      columnDragDrop(el, 'doing', 'done', -10)
      expect(events).toHaveLength(0)
      expect(el.getAttribute('columns')).toBe(before)
      expect(shadow(el).querySelector('.drop-before, .drop-after')).toBeNull()
    })

    it('拖到列头右半 = 之后落点（from 末位移到中间）', () => {
      const el = mount()
      const events = trackColumnReorder(el)
      columnDragDrop(el, 'done', 'todo', 10) // done(2) 拖到 todo 头右半 → 视觉位 1 → 新位次 1
      expect(events[0]!.detail).toEqual({ from: 2, to: 1, keys: ['todo', 'done', 'doing'] })
      expect(columnEls(el).map((c) => c.getAttribute('data-key'))).toEqual(['todo', 'done', 'doing'])
    })

    it('dragend 清除手柄淡化与落点指示（取消路径无孤儿标记）', () => {
      const el = mount()
      handleOf(el, 'todo').dispatchEvent(dragEvent('dragstart'))
      expect(headOf(el, 'todo').classList.contains('drag-source')).toBe(true)
      headOf(el, 'done').dispatchEvent(dragEvent('dragover', { clientX: -10 }))
      expect(headOf(el, 'done').classList.contains('drop-before')).toBe(true)
      handleOf(el, 'todo').dispatchEvent(dragEvent('dragend'))
      expect(shadow(el).querySelector('.drag-source, .drop-before, .drop-after')).toBeNull()
    })

    it('列头落点指示：目标头左半 drop-before / 右半 drop-after（列间插入线）', () => {
      const el = mount()
      handleOf(el, 'todo').dispatchEvent(dragEvent('dragstart'))
      headOf(el, 'done').dispatchEvent(dragEvent('dragover', { clientX: -10 }))
      expect(headOf(el, 'done').classList.contains('drop-before')).toBe(true)
      headOf(el, 'done').dispatchEvent(dragEvent('dragover', { clientX: 10 }))
      expect(headOf(el, 'done').classList.contains('drop-after')).toBe(true)
      expect(headOf(el, 'done').classList.contains('drop-before')).toBe(false)
      handleOf(el, 'todo').dispatchEvent(dragEvent('dragend'))
    })

    it('触屏列移动按钮：coarse 降级——边界 aria-disabled，点击换序派发事件', () => {
      const el = mount()
      const prev = headOf(el, 'todo').querySelector<HTMLButtonElement>('.column-nav[data-nav="prev"]')!
      const next = headOf(el, 'todo').querySelector<HTMLButtonElement>('.column-nav[data-nav="next"]')!
      expect(prev.getAttribute('aria-label')).toBe('列左移')
      expect(next.getAttribute('aria-label')).toBe('列右移')
      expect(prev.getAttribute('aria-disabled')).toBe('true') // 首列左移禁用
      expect(next.getAttribute('aria-disabled')).not.toBe('true')
      expect(
        headOf(el, 'done')
          .querySelector<HTMLButtonElement>('.column-nav[data-nav="next"]')!
          .getAttribute('aria-disabled'),
      ).toBe('true') // 末列右移禁用
      const events = trackColumnReorder(el)
      next.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
      expect(events).toHaveLength(1)
      expect(events[0]!.detail).toEqual({ from: 0, to: 1, keys: ['doing', 'todo', 'done'] })
      // aria-disabled 项点击零操作
      prev.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
      expect(events).toHaveLength(1)
    })

    it('手柄键盘 ←/→ 换序（键盘可达；边界零操作）', () => {
      const el = mount()
      const events = trackColumnReorder(el)
      handleOf(el, 'done').dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, composed: true }),
      )
      expect(events).toHaveLength(1)
      expect(events[0]!.detail).toEqual({ from: 2, to: 1, keys: ['todo', 'done', 'doing'] })
      handleOf(el, 'todo').dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, composed: true }),
      )
      expect(events).toHaveLength(1) // 首列左移零操作
      handleOf(el, 'todo').dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true }),
      )
      expect(events).toHaveLength(2)
      expect(events[1]!.detail).toEqual({ from: 0, to: 1, keys: ['done', 'todo', 'doing'] })
    })

    it('泳道模式下列重排：各带内单元格列序跟随新列序，带序不变', () => {
      const el = mountSwim()
      const events = trackColumnReorder(el)
      columnDragDrop(el, 'todo', 'doing', 10) // todo(0) → doing 头右半 → 视觉位 1 → 新位次 1
      expect(events[0]!.detail).toEqual({ from: 0, to: 1, keys: ['doing', 'todo'] })
      // high 带内单元格：doing 在前
      const highBody = laneOf(el, 'high').querySelector<HTMLElement>('.lane-body')!
      expect(
        [...highBody.querySelectorAll<HTMLElement>('.lane-cell')].map((c) => c.getAttribute('data-column')),
      ).toEqual(['doing', 'todo'])
      // 带序不变
      expect(
        [...shadow(el).querySelectorAll<HTMLElement>('.lane[data-lane]')].map((l) => l.getAttribute('data-lane')),
      ).toEqual(['high', 'low', ''])
    })
  })

  describe('WIP 限制', () => {
    it('无 limit：不标 data-over-limit，计数无 over-limit 类', () => {
      const el = mount()
      for (const col of columnEls(el)) {
        expect(col.hasAttribute('data-over-limit')).toBe(false)
        expect(col.querySelector('.column-count')!.classList.contains('over-limit')).toBe(false)
      }
    })

    it('超限：列容器 data-over-limit + 列头计数 warning 类', () => {
      const el = mount({
        columns: JSON.stringify([
          { key: 'todo', title: '待办', limit: 1 },
          { key: 'doing', title: '进行中' },
          { key: 'done', title: '已完成' },
        ]),
      })
      expect(columnOf(el, 'todo').hasAttribute('data-over-limit')).toBe(true)
      expect(columnOf(el, 'todo').querySelector('.column-count')!.classList.contains('over-limit')).toBe(true)
      expect(columnOf(el, 'doing').hasAttribute('data-over-limit')).toBe(false)
      expect(columnOf(el, 'done').hasAttribute('data-over-limit')).toBe(false)
    })

    it('恰好等于 limit：不标记（超限才标）', () => {
      const el = mount({
        columns: JSON.stringify([
          { key: 'todo', title: '待办', limit: 2 },
          { key: 'doing', title: '进行中' },
          { key: 'done', title: '已完成' },
        ]),
      })
      expect(columnOf(el, 'todo').hasAttribute('data-over-limit')).toBe(false)
    })

    it('limit 0 / 负数 = 不限制', () => {
      for (const limit of [0, -1]) {
        const el = mount({
          columns: JSON.stringify([
            { key: 'todo', title: '待办', limit },
            { key: 'doing', title: '进行中' },
            { key: 'done', title: '已完成' },
          ]),
        })
        expect(columnOf(el, 'todo').hasAttribute('data-over-limit')).toBe(false)
      }
    })

    it('拖入超限列正常落定（提示语义非阻断）：事件照发、数据落定、标记保持', () => {
      const el = mount({
        columns: JSON.stringify([
          { key: 'todo', title: '待办', limit: 1 },
          { key: 'doing', title: '进行中' },
          { key: 'done', title: '已完成' },
        ]),
      })
      const events = trackChange(el)
      dragDrop(el, 'c3', columnOf(el, 'todo').querySelector<HTMLElement>('.column-body')!, 0)
      expect(events).toHaveLength(1)
      expect(events[0]!.detail).toEqual({ id: 'c3', from: 'doing', to: 'todo', index: 2 })
      expect(JSON.parse(el.getAttribute('cards')!).find((c: { id: string }) => c.id === 'c3').column).toBe('todo')
      expect(columnOf(el, 'todo').hasAttribute('data-over-limit')).toBe(true)
    })

    it('宿主更新数据解除超限', () => {
      const columns = JSON.stringify([
        { key: 'todo', title: '待办', limit: 1 },
        { key: 'doing', title: '进行中' },
        { key: 'done', title: '已完成' },
      ])
      const el = mount({ columns })
      expect(columnOf(el, 'todo').hasAttribute('data-over-limit')).toBe(true)
      el.cards = [{ id: 'c1', column: 'todo', title: '任务一' }]
      expect(columnOf(el, 'todo').hasAttribute('data-over-limit')).toBe(false)
      expect(columnOf(el, 'todo').querySelector('.column-count')!.classList.contains('over-limit')).toBe(false)
    })

    it('泳道下按列聚合判定（跨带合计）', () => {
      const el = mountSwim({
        columns: JSON.stringify([{ key: 'todo', title: '待办', limit: 2 }, ...SWIM_COLUMNS.slice(1)]),
      })
      // todo 列跨带合计 s1/s3/s5 = 3 > 2
      expect(headOf(el, 'todo').hasAttribute('data-over-limit')).toBe(true)
      expect(headOf(el, 'todo').querySelector('.column-count')!.classList.contains('over-limit')).toBe(true)
      for (const lane of ['high', 'low', '']) {
        expect(cellOf(el, lane, 'todo').hasAttribute('data-over-limit')).toBe(true)
      }
      expect(headOf(el, 'doing').hasAttribute('data-over-limit')).toBe(false)
      expect(cellOf(el, 'low', 'doing').hasAttribute('data-over-limit')).toBe(false)
    })
  })

  describe('卡片多选', () => {
    it('Ctrl+点击逐枚切换选中（data-selected）', () => {
      const el = mount()
      clickCard(el, 'c1', { ctrlKey: true })
      expect(selectedIds(el)).toEqual(['c1'])
      clickCard(el, 'c2', { ctrlKey: true })
      expect(selectedIds(el).sort()).toEqual(['c1', 'c2'])
      clickCard(el, 'c1', { ctrlKey: true })
      expect(selectedIds(el)).toEqual(['c2'])
    })

    it('Cmd+点击同 Ctrl（metaKey）', () => {
      const el = mount()
      clickCard(el, 'c1', { metaKey: true })
      expect(selectedIds(el)).toEqual(['c1'])
    })

    it('Shift+点击同列范围选（锚点到最后点击）', () => {
      const el = mount()
      clickCard(el, 'c1') // 锚点 c1
      clickCard(el, 'c2', { shiftKey: true })
      expect(selectedIds(el)).toEqual(['c1', 'c2'])
      // 新锚点为 c2：shift 回点 c1 → 仍是整段
      clickCard(el, 'c1', { shiftKey: true })
      expect(selectedIds(el)).toEqual(['c1', 'c2'])
    })

    it('Shift+点击跨列（跨单元格）退化为单选该枚', () => {
      const el = mount()
      clickCard(el, 'c1')
      clickCard(el, 'c3', { shiftKey: true })
      expect(selectedIds(el)).toEqual(['c3'])
    })

    it('普通点击清空多选选中该枚', () => {
      const el = mount()
      clickCard(el, 'c1', { ctrlKey: true })
      clickCard(el, 'c2', { ctrlKey: true })
      expect(selectedIds(el).length).toBe(2)
      clickCard(el, 'c3')
      expect(selectedIds(el)).toEqual(['c3'])
    })

    it('空白处点击（列体空白）清空多选', () => {
      const el = mount()
      clickCard(el, 'c1', { ctrlKey: true })
      clickCard(el, 'c2', { ctrlKey: true })
      columnOf(el, 'done')
        .querySelector<HTMLElement>('.column-body')!
        .dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
      expect(selectedIds(el)).toEqual([])
    })

    it('Esc 清空多选（菜单未开时）', () => {
      const el = mount()
      clickCard(el, 'c1', { ctrlKey: true })
      expect(selectedIds(el).length).toBe(1)
      shadow(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }))
      expect(selectedIds(el)).toEqual([])
    })

    it('多选拖拽：移动全部选中卡到落点列——一条 oas-change，detail 含 ids（id 为首枚），落定后清空选中', () => {
      const el = mount()
      clickCard(el, 'c1', { ctrlKey: true })
      clickCard(el, 'c2', { ctrlKey: true })
      const events = trackChange(el)
      dragDrop(el, 'c1', cardOf(el, 'c3'), 10) // 拖 c1 到 doing 的 c3 下半
      expect(events).toHaveLength(1)
      expect(events[0]!.detail).toEqual({ id: 'c1', from: 'todo', to: 'doing', index: 1, ids: ['c1', 'c2'] })
      expect(cardsOf(el, 'doing').map((c) => c.getAttribute('data-id'))).toEqual(['c3', 'c1', 'c2'])
      expect(cardsOf(el, 'todo')).toEqual([])
      const cards = JSON.parse(el.getAttribute('cards')!) as Array<Record<string, unknown>>
      expect(cards.find((c) => c.id === 'c1')!.column).toBe('doing')
      expect(cards.find((c) => c.id === 'c2')!.column).toBe('doing')
      expect(selectedIds(el)).toEqual([])
    })

    it('多选拖拽 index 为移除选中卡后的插入位', () => {
      const el = mount()
      clickCard(el, 'c1', { ctrlKey: true })
      clickCard(el, 'c2', { ctrlKey: true })
      const events = trackChange(el)
      dragDrop(el, 'c1', cardOf(el, 'c3'), -10) // c3 上半：视觉位 0 → 移除后插入位 0
      expect(events[0]!.detail).toEqual({ id: 'c1', from: 'todo', to: 'doing', index: 0, ids: ['c1', 'c2'] })
      expect(cardsOf(el, 'doing').map((c) => c.getAttribute('data-id'))).toEqual(['c1', 'c2', 'c3'])
    })

    it('选中卡跨列时 from 取首枚列，全部选中卡换列', () => {
      const el = mount()
      clickCard(el, 'c1', { ctrlKey: true }) // todo
      clickCard(el, 'c3', { ctrlKey: true }) // doing
      const events = trackChange(el)
      dragDrop(el, 'c1', columnOf(el, 'done').querySelector<HTMLElement>('.column-body')!, 0)
      expect(events[0]!.detail).toEqual({ id: 'c1', from: 'todo', to: 'done', index: 0, ids: ['c1', 'c3'] })
      expect(cardsOf(el, 'done').map((c) => c.getAttribute('data-id'))).toEqual(['c1', 'c3'])
    })

    it('单枚选中拖拽保持单卡契约（detail 无 ids 字段）', () => {
      const el = mount()
      clickCard(el, 'c1') // 普通点击 = 单选
      const events = trackChange(el)
      dragDrop(el, 'c1', columnOf(el, 'done').querySelector<HTMLElement>('.column-body')!, 0)
      expect(events).toHaveLength(1)
      expect(Object.keys(events[0]!.detail).sort()).toEqual(['from', 'id', 'index', 'to'])
      expect(events[0]!.detail).toEqual({ id: 'c1', from: 'todo', to: 'done', index: 0 })
    })

    it('拖拽未选中卡只动该卡（其余选中保持）', () => {
      const el = mount()
      clickCard(el, 'c1', { ctrlKey: true })
      clickCard(el, 'c2', { ctrlKey: true })
      const events = trackChange(el)
      dragDrop(el, 'c3', columnOf(el, 'done').querySelector<HTMLElement>('.column-body')!, 0)
      expect(events[0]!.detail).toEqual({ id: 'c3', from: 'doing', to: 'done', index: 0 })
      expect(cardsOf(el, 'done').map((c) => c.getAttribute('data-id'))).toEqual(['c3'])
      expect(cardsOf(el, 'todo').map((c) => c.getAttribute('data-id'))).toEqual(['c1', 'c2'])
    })

    it('触屏菜单移动不受多选影响：菜单只作用于按钮所在卡（第一期语义）', () => {
      const el = mount()
      clickCard(el, 'c1', { ctrlKey: true })
      clickCard(el, 'c2', { ctrlKey: true })
      const events = trackChange(el)
      cardOf(el, 'c1')
        .querySelector<HTMLButtonElement>('.card-move')!
        .dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
      const done = [...shadow(el).querySelectorAll<HTMLElement>('.move-menu [role="menuitem"]')].find(
        (i) => i.textContent === '已完成',
      )!
      done.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
      expect(events).toHaveLength(1)
      expect(Object.keys(events[0]!.detail).sort()).toEqual(['from', 'id', 'index', 'to'])
      expect(events[0]!.detail).toEqual({ id: 'c1', from: 'todo', to: 'done', index: 0 })
      // c2 留在 todo（未被带动）
      expect(cardsOf(el, 'todo').map((c) => c.getAttribute('data-id'))).toEqual(['c2'])
    })

    it('泳道下 Shift 范围选限同一单元格（跨带退化单选）', () => {
      const el = mountSwim()
      clickCard(el, 's1') // high-todo 锚点
      clickCard(el, 's5', { shiftKey: true }) // （空）-todo：不同单元格
      expect(selectedIds(el)).toEqual(['s5'])
    })

    it('多选拖拽 × 泳道：全部选中卡改写泳道字段，detail 含 ids + swimlane（首枚口径）', () => {
      const el = mountSwim()
      clickCard(el, 's1', { ctrlKey: true }) // high-todo
      clickCard(el, 's5', { ctrlKey: true }) // （空）-todo
      const events = trackChange(el)
      dragDrop(el, 's1', cardOf(el, 's2'), 10) // 拖到 low-doing 的 s2 下半
      expect(events).toHaveLength(1)
      expect(events[0]!.detail).toEqual({
        id: 's1',
        from: 'todo',
        to: 'doing',
        index: 1,
        ids: ['s1', 's5'],
        swimlane: { from: 'high', to: 'low' },
      })
      const cards = JSON.parse(el.getAttribute('cards')!) as Array<Record<string, unknown>>
      expect(cards.find((c) => c.id === 's1')!.prio).toBe('low')
      expect(cards.find((c) => c.id === 's5')!.prio).toBe('low')
      expect(cardsInCell(el, 'low', 'doing').map((c) => c.getAttribute('data-id'))).toEqual(['s2', 's1', 's5'])
    })
  })

  describe('泳道（swimlane-by）', () => {
    it('按字段值横向分带：带序为首次出现序，带头含字段值 + 计数 + 折叠箭头', () => {
      const el = mountSwim()
      const lanes = [...shadow(el).querySelectorAll<HTMLElement>('.lane[data-lane]')]
      expect(lanes.map((l) => l.getAttribute('data-lane'))).toEqual(['high', 'low', ''])
      expect(laneOf(el, 'high').querySelector<HTMLElement>('.lane-label')!.textContent).toBe('high')
      expect(laneOf(el, 'high').querySelector<HTMLElement>('.lane-count')!.textContent).toBe('2')
      expect(laneOf(el, 'low').querySelector<HTMLElement>('.lane-count')!.textContent).toBe('1')
      const toggle = laneOf(el, 'high').querySelector<HTMLButtonElement>('.lane-toggle')!
      expect(toggle.getAttribute('aria-label')).toBe('展开/收起泳道')
      expect(toggle.getAttribute('aria-expanded')).toBe('true') // 默认全展开
    })

    it('字段值缺失/空归「（空）」泳道（i18n，table.groupEmpty 同语义）', () => {
      const el = mountSwim()
      expect(laneOf(el, '').querySelector<HTMLElement>('.lane-label')!.textContent).toBe('（空）')
      expect(laneOf(el, '').querySelector<HTMLElement>('.lane-count')!.textContent).toBe('2')
    })

    it('泳道内卡片按列分组渲染（带 × 列 = 单元格矩阵）', () => {
      const el = mountSwim()
      expect(cardsInCell(el, 'high', 'todo').map((c) => c.getAttribute('data-id'))).toEqual(['s1'])
      expect(cardsInCell(el, 'high', 'doing').map((c) => c.getAttribute('data-id'))).toEqual(['s4'])
      expect(cardsInCell(el, 'low', 'doing').map((c) => c.getAttribute('data-id'))).toEqual(['s2'])
      expect(cardsInCell(el, '', 'todo').map((c) => c.getAttribute('data-id'))).toEqual(['s3', 's5'])
      expect(cellOf(el, 'low', 'todo').querySelector('.card')).toBeNull()
    })

    it('无 swimlane-by：保持原列结构（无 .lane）', () => {
      const el = mount()
      expect(shadow(el).querySelector('.lane')).toBeNull()
      expect(columnEls(el).length).toBe(3)
    })

    it('空单元格显示占位文案（复用空列占位 i18n / empty-column-text 覆盖）', () => {
      const el = mountSwim()
      expect(cellOf(el, 'low', 'todo').querySelector<HTMLElement>('.empty-cell')!.textContent).toBe('拖拽卡片到此处')
      const el2 = mountSwim({ 'empty-column-text': '这里空着' })
      expect(cellOf(el2, 'low', 'todo').querySelector<HTMLElement>('.empty-cell')!.textContent).toBe('这里空着')
    })

    it('点击折叠/展开：aria-expanded 同步 + 带体显隐', () => {
      const el = mountSwim()
      const toggle = laneOf(el, 'high').querySelector<HTMLButtonElement>('.lane-toggle')!
      toggle.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
      expect(laneOf(el, 'high').classList.contains('lane-collapsed')).toBe(true)
      expect(toggle.getAttribute('aria-expanded')).toBe('false')
      toggle.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
      expect(laneOf(el, 'high').classList.contains('lane-collapsed')).toBe(false)
      expect(toggle.getAttribute('aria-expanded')).toBe('true')
    })

    it('折叠状态在数据变化（重渲染）时保留', () => {
      const el = mountSwim()
      laneOf(el, 'high')
        .querySelector<HTMLButtonElement>('.lane-toggle')!
        .dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
      // 同单元格内排序触发数据变化重渲染
      dragDrop(el, 's5', cardOf(el, 's3'), -10)
      expect(laneOf(el, 'high').classList.contains('lane-collapsed')).toBe(true)
    })

    it('swimlane-by 变化清空折叠残留', () => {
      const el = mountSwim()
      laneOf(el, 'high')
        .querySelector<HTMLButtonElement>('.lane-toggle')!
        .dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
      expect(laneOf(el, 'high').classList.contains('lane-collapsed')).toBe(true)
      el.setAttribute('swimlane-by', 'owner')
      expect(shadow(el).querySelector('.lane-collapsed')).toBeNull()
    })

    it('跨泳道拖拽 = 改泳道字段值：oas-change detail 加 swimlane { from, to }，数据回写', () => {
      const el = mountSwim()
      const events = trackChange(el)
      dragDrop(el, 's1', cardOf(el, 's2'), 10) // high-todo → low-doing 的 s2 下半
      expect(events).toHaveLength(1)
      expect(events[0]!.detail).toEqual({
        id: 's1',
        from: 'todo',
        to: 'doing',
        index: 1,
        swimlane: { from: 'high', to: 'low' },
      })
      const cards = JSON.parse(el.getAttribute('cards')!) as Array<Record<string, unknown>>
      expect(cards.find((c) => c.id === 's1')!.prio).toBe('low')
      expect(cards.find((c) => c.id === 's1')!.column).toBe('doing')
      // 重渲染后落入 low 带
      expect(cardsInCell(el, 'low', 'doing').map((c) => c.getAttribute('data-id'))).toEqual(['s2', 's1'])
    })

    it('同带拖拽（跨列）不派发 swimlane 字段、字段值不变', () => {
      const el = mountSwim()
      const events = trackChange(el)
      dragDrop(el, 's1', cardOf(el, 's4'), 10) // high-todo → high-doing
      expect(events).toHaveLength(1)
      expect(Object.keys(events[0]!.detail).sort()).toEqual(['from', 'id', 'index', 'to'])
      expect(events[0]!.detail).toEqual({ id: 's1', from: 'todo', to: 'doing', index: 1 })
      expect(JSON.parse(el.getAttribute('cards')!).find((c: { id: string }) => c.id === 's1').prio).toBe('high')
    })

    it('拖到「（空）」泳道：字段值写空串，swimlane.to 为空串', () => {
      const el = mountSwim()
      const events = trackChange(el)
      dragDrop(el, 's1', cardOf(el, 's3'), 10) // high-todo → （空）-todo 的 s3 下半
      expect(events[0]!.detail).toEqual({
        id: 's1',
        from: 'todo',
        to: 'todo',
        index: 1,
        swimlane: { from: 'high', to: '' },
      })
      expect(JSON.parse(el.getAttribute('cards')!).find((c: { id: string }) => c.id === 's1').prio).toBe('')
    })

    it('拖拽悬停折叠带头自动展开（只切类不重建，drop 可正常落定）', () => {
      const el = mountSwim()
      laneOf(el, 'low')
        .querySelector<HTMLButtonElement>('.lane-toggle')!
        .dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
      expect(laneOf(el, 'low').classList.contains('lane-collapsed')).toBe(true)
      cardOf(el, 's1').dispatchEvent(dragEvent('dragstart'))
      laneOf(el, 'low').dispatchEvent(dragEvent('dragover', { clientY: 0 }))
      expect(laneOf(el, 'low').classList.contains('lane-collapsed')).toBe(false)
      // 展开后可正常拖入
      dragDrop(el, 's1', cardOf(el, 's2'), 10)
      expect(cardsInCell(el, 'low', 'doing').map((c) => c.getAttribute('data-id'))).toEqual(['s2', 's1'])
    })

    it('泳道下菜单移动保持泳道不变（菜单作用于所在单元格）', () => {
      const el = mountSwim()
      const events = trackChange(el)
      cardOf(el, 's1')
        .querySelector<HTMLButtonElement>('.card-move')!
        .dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
      const doing = [...shadow(el).querySelectorAll<HTMLElement>('.move-menu [role="menuitem"]')].find(
        (i) => i.textContent === '进行中',
      )!
      doing.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
      expect(events).toHaveLength(1)
      // 目标列同带（high）内已有 s4 → index 1；泳道字段不变、无 swimlane 字段
      expect(events[0]!.detail).toEqual({ id: 's1', from: 'todo', to: 'doing', index: 1 })
      expect(JSON.parse(el.getAttribute('cards')!).find((c: { id: string }) => c.id === 's1').prio).toBe('high')
      expect(cardsInCell(el, 'high', 'doing').map((c) => c.getAttribute('data-id'))).toEqual(['s4', 's1'])
    })

    it('泳道单元格卡片 aria-posinset/aria-setsize 为单元格内口径', () => {
      const el = mountSwim()
      const cellCards = cardsInCell(el, '', 'todo')
      expect(cellCards.map((c) => c.getAttribute('data-id'))).toEqual(['s3', 's5'])
      expect(cellCards.map((c) => c.getAttribute('aria-posinset'))).toEqual(['1', '2'])
      expect(cellCards.map((c) => c.getAttribute('aria-setsize'))).toEqual(['2', '2'])
    })

    it('DSD 真水合兼容泳道结构（.lane 快照接管不重建）', () => {
      const el = new OASKanban()
      el.setAttribute('swimlane-by', 'prio')
      el.setAttribute('columns', JSON.stringify(SWIM_COLUMNS))
      el.setAttribute('cards', JSON.stringify(SWIM_CARDS))
      // 泳道结构快照（与 update() 产物同构）
      el.shadowRoot!.innerHTML =
        '<meta data-oas-ssr="oas-kanban" data-oas-ssr-v="1"><div class="kanban swimlane"><div class="lane-header"></div><div class="lane" data-lane="high"><div class="lane-body"><div class="lane-cell" data-column="todo"></div></div></div></div>'
      document.body.appendChild(el)
      // 水合接管成功：render() 未跑（shadow 无新增 <style>，只有 update() 重建板体内容）
      expect(el.shadowRoot!.querySelector('style'), '水合路径不重建 shadow（无新 <style>）').toBeNull()
      expect(el.shadowRoot!.querySelector('meta[data-oas-ssr]')).toBeNull()
      expect(el.shadowRoot!.querySelectorAll('.card').length, '水合后 update 正常填充卡片').toBe(5)
    })

    it('DSD 真水合兼容旧列结构（.column 快照接管不重建）', () => {
      const el = new OASKanban()
      el.setAttribute('columns', JSON.stringify(COLUMNS))
      el.setAttribute('cards', JSON.stringify(CARDS))
      el.shadowRoot!.innerHTML =
        '<meta data-oas-ssr="oas-kanban" data-oas-ssr-v="1"><div class="kanban"><div class="column" data-key="todo"><div class="column-head"></div><div class="column-body"></div></div></div>'
      document.body.appendChild(el)
      expect(el.shadowRoot!.querySelector('style'), '水合路径不重建 shadow（无新 <style>）').toBeNull()
      expect(el.shadowRoot!.querySelector('meta[data-oas-ssr]')).toBeNull()
      expect(el.shadowRoot!.querySelectorAll('.card').length, '水合后 update 正常填充卡片').toBe(3)
    })
  })

  // ===== 列折叠（collapsible 在场布尔，默认关） =====

  describe('列折叠（collapsible）', () => {
    it('默认关：无折叠按钮、无窄条（默认视觉零变化）', () => {
      const el = mount()
      expect(shadow(el).querySelector('.column-collapse'), '默认无折叠按钮').toBeNull()
      expect(shadow(el).querySelector('.column-rail'), '默认无窄条').toBeNull()
      expect(columnEls(el).length, '普通列结构不变').toBe(3)
    })

    it('collapsible 开启：列头出现折叠按钮（aria-expanded=true + aria-label i18n），无窄条', () => {
      const el = mount({ collapsible: '' })
      const TITLES: Record<string, string> = { todo: '待办', doing: '进行中', done: '已完成' }
      for (const col of columnEls(el)) {
        const btn = col.querySelector<HTMLButtonElement>('.column-collapse')!
        expect(btn, `列 ${col.getAttribute('data-key')} 有折叠按钮`).toBeInstanceOf(HTMLButtonElement)
        expect(btn.getAttribute('aria-expanded')).toBe('true')
        expect(btn.getAttribute('aria-label')).toBe(`收起列：${TITLES[col.getAttribute('data-key')!]}`)
        expect(btn.getAttribute('type')).toBe('button')
      }
      expect(shadow(el).querySelector('.column-rail'), '初始全展开无窄条').toBeNull()
    })

    it('点击折叠：该列渲染为窄条（纵向列名 + 卡片数）+ 派发 oas-collapse-change { columnId, collapsed: true }', () => {
      const el = mount({ collapsible: '' })
      const events: CustomEvent[] = []
      el.addEventListener('oas-collapse-change', (e) => events.push(e as CustomEvent))
      headOf(el, 'todo')
        .querySelector<HTMLButtonElement>('.column-collapse')!
        .dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
      expect(events).toHaveLength(1)
      expect(events[0]!.detail).toEqual({ columnId: 'todo', collapsed: true })
      expect(events[0]!.bubbles).toBe(true)
      expect(events[0]!.composed).toBe(true)
      // todo 列变窄条：列容器消失、窄条在场（纵向列名 + 卡片数）
      expect(columnOf(el, 'todo'), '折叠列不再渲染普通列容器').toBeNull()
      const rail = shadow(el).querySelector<HTMLElement>('.column-rail[data-key="todo"]')!
      expect(rail).toBeInstanceOf(HTMLElement)
      expect(rail.getAttribute('aria-expanded')).toBe('false')
      expect(rail.getAttribute('aria-label')).toBe('展开列：待办')
      expect(rail.querySelector<HTMLElement>('.rail-title')!.textContent).toBe('待办')
      expect(rail.querySelector<HTMLElement>('.rail-count')!.textContent).toBe('2')
      // 其余列保持普通结构
      expect(columnOf(el, 'doing').getAttribute('data-key'), 'doing 列容器保持').toBe('doing')
      expect(columnOf(el, 'done').getAttribute('data-key'), 'done 列容器保持').toBe('done')
      expect(cardsOf(el, 'doing').length).toBe(1)
    })

    it('点击窄条展开：恢复列容器 + detail { collapsed: false }（焦点回折叠按钮）', () => {
      const el = mount({ collapsible: '' })
      const events: CustomEvent[] = []
      el.addEventListener('oas-collapse-change', (e) => events.push(e as CustomEvent))
      headOf(el, 'todo')
        .querySelector<HTMLButtonElement>('.column-collapse')!
        .dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
      shadow(el)
        .querySelector<HTMLElement>('.column-rail[data-key="todo"]')!
        .dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
      expect(events).toHaveLength(2)
      expect(events[1]!.detail).toEqual({ columnId: 'todo', collapsed: false })
      expect(columnOf(el, 'todo'), '展开后恢复列容器').toBeInstanceOf(HTMLElement)
      expect(shadow(el).querySelector('.column-rail')).toBeNull()
      expect(cardsOf(el, 'todo').length, '展开后卡片照常渲染').toBe(2)
      // 展开后焦点回该列折叠按钮（键盘可达不跌落 body）
      const focusBtn = shadow(el).querySelector<HTMLElement>('.column-head[data-key="todo"] .column-collapse')
      expect(focusBtn).toBeInstanceOf(HTMLElement)
      expect((shadow(el).activeElement as HTMLElement | null)?.classList.contains('column-collapse')).toBe(true)
      // 展开后按钮态复位
      expect(focusBtn!.getAttribute('aria-expanded')).toBe('true')
    })

    it('折叠状态在数据变化（重渲染）时保留', () => {
      const el = mount({ collapsible: '' })
      headOf(el, 'todo')
        .querySelector<HTMLButtonElement>('.column-collapse')!
        .dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
      expect(shadow(el).querySelector('.column-rail[data-key="todo"]')).toBeInstanceOf(HTMLElement)
      // 拖拽落定回写 cards 触发整板重建（用未折叠列的卡片：折叠列不渲染卡片不可拖）
      dragDrop(el, 'c3', columnOf(el, 'done').querySelector<HTMLElement>('.column-body')!, 0)
      expect(shadow(el).querySelector('.column-rail[data-key="todo"]'), '重建后窄条保留').toBeInstanceOf(HTMLElement)
    })

    it('移除 collapsible：窄条与折叠按钮消失（关闭后零折叠标记），卡片数据不受影响', () => {
      const el = mount({ collapsible: '' })
      headOf(el, 'todo')
        .querySelector<HTMLButtonElement>('.column-collapse')!
        .dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
      expect(shadow(el).querySelector('.column-rail')).toBeInstanceOf(HTMLElement)
      el.removeAttribute('collapsible')
      expect(shadow(el).querySelector('.column-collapse')).toBeNull()
      expect(shadow(el).querySelector('.column-rail')).toBeNull()
      expect(columnEls(el).length).toBe(3)
      expect(cardsOf(el, 'todo').length).toBe(2)
    })

    it('多列各自独立折叠：折 todo 不影响 doing', () => {
      const el = mount({ collapsible: '' })
      headOf(el, 'todo')
        .querySelector<HTMLButtonElement>('.column-collapse')!
        .dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
      expect(shadow(el).querySelector('.column-rail[data-key="doing"]')).toBeNull()
      headOf(el, 'doing')
        .querySelector<HTMLButtonElement>('.column-collapse')!
        .dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
      expect(shadow(el).querySelectorAll('.column-rail').length).toBe(2)
      expect(columnEls(el).length).toBe(1)
    })

    it('泳道模式：collapsible 不渲染列折叠按钮与窄条（列折叠仅普通模式，带矩阵无窄条形态）', () => {
      const el = mountSwim({ collapsible: '' })
      expect(shadow(el).querySelector('.column-collapse')).toBeNull()
      expect(shadow(el).querySelector('.column-rail')).toBeNull()
      expect(shadow(el).querySelectorAll('.lane-toggle').length, '泳道折叠不受影响').toBe(3)
    })

    it('窄条为原生 button：click()（键盘 Enter/Space 激活路径）展开', () => {
      const el = mount({ collapsible: '' })
      headOf(el, 'todo')
        .querySelector<HTMLButtonElement>('.column-collapse')!
        .dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
      const rail = shadow(el).querySelector<HTMLButtonElement>('.column-rail[data-key="todo"]')!
      rail.click()
      expect(columnOf(el, 'todo'), 'button.click() 展开列').toBeInstanceOf(HTMLElement)
    })
  })

  // ===== collapsed-columns 受控属性（宿主受控折叠集合） =====
  // PRD「未发布：P1/P2 组件能力批」①「折叠态持久化不做（宿主受控：collapsed-columns 属性/事件）」。
  // 受控口径（pull-refresh refreshing 同款先例）：属性为受控输入通道——宿主写属性 → 解析进折叠
  // 集合并重建；用户折叠/展开交互只派发 oas-collapse-change，不写回 attribute（零属性写回）。

  describe('collapsed-columns 受控属性', () => {
    it('属性解析：JSON 字符串数组 → 对应列渲染为窄条，其余列普通', () => {
      const el = mount({ collapsible: '', 'collapsed-columns': '["todo"]' })
      expect(columnOf(el, 'todo'), '受控折叠列不渲染普通列容器').toBeNull()
      expect(shadow(el).querySelector('.column-rail[data-key="todo"]')).toBeInstanceOf(HTMLElement)
      expect(columnOf(el, 'doing'), '其余列保持普通结构').toBeInstanceOf(HTMLElement)
      expect(columnOf(el, 'done')).toBeInstanceOf(HTMLElement)
    })

    it('受控写回：宿主改属性 → 折叠集重建（窄条 ↔ 普通列跟随）', () => {
      const el = mount({ collapsible: '', 'collapsed-columns': '["todo"]' })
      expect(shadow(el).querySelector('.column-rail[data-key="todo"]')).toBeInstanceOf(HTMLElement)
      el.setAttribute('collapsed-columns', '[]')
      expect(columnOf(el, 'todo'), '清空后恢复普通列').toBeInstanceOf(HTMLElement)
      el.setAttribute('collapsed-columns', '["doing","done"]')
      expect(columnOf(el, 'doing')).toBeNull()
      expect(columnOf(el, 'done')).toBeNull()
      expect(columnOf(el, 'todo')).toBeInstanceOf(HTMLElement)
    })

    it('用户交互只发事件不写回 attribute（受控输入通道）：折叠/展开后 attribute 原值不变', () => {
      const el = mount({ collapsible: '', 'collapsed-columns': '[]' })
      const events: CustomEvent[] = []
      el.addEventListener('oas-collapse-change', (e) => events.push(e as CustomEvent))
      headOf(el, 'todo')
        .querySelector<HTMLButtonElement>('.column-collapse')!
        .dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
      expect(events).toHaveLength(1)
      expect(events[0]!.detail).toEqual({ columnId: 'todo', collapsed: true })
      expect(el.getAttribute('collapsed-columns'), 'attribute 不被写回').toBe('[]')
      expect(shadow(el).querySelector('.column-rail[data-key="todo"]'), '视觉照常折叠').toBeInstanceOf(HTMLElement)
      // 展开同样不写回
      shadow(el)
        .querySelector<HTMLElement>('.column-rail[data-key="todo"]')!
        .dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
      expect(events).toHaveLength(2)
      expect(events[1]!.detail).toEqual({ columnId: 'todo', collapsed: false })
      expect(el.getAttribute('collapsed-columns')).toBe('[]')
    })

    it('属性缺席时用户折叠：attribute 保持缺席（null），内部态照常工作', () => {
      const el = mount({ collapsible: '' })
      headOf(el, 'todo')
        .querySelector<HTMLButtonElement>('.column-collapse')!
        .dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
      expect(el.hasAttribute('collapsed-columns'), '零属性写回').toBe(false)
      expect(shadow(el).querySelector('.column-rail[data-key="todo"]')).toBeInstanceOf(HTMLElement)
    })

    it('用户交互后的内部态在数据变化（重渲染）时保留（属性原文未变不重解析）', () => {
      const el = mount({ collapsible: '', 'collapsed-columns': '[]' })
      headOf(el, 'todo')
        .querySelector<HTMLButtonElement>('.column-collapse')!
        .dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
      // 拖拽落定回写 cards 触发整板重建（用未折叠列的卡片）
      dragDrop(el, 'c3', columnOf(el, 'done').querySelector<HTMLElement>('.column-body')!, 0)
      expect(
        shadow(el).querySelector('.column-rail[data-key="todo"]'),
        '重建后用户折叠态保留（attribute 未变不重解析）',
      ).toBeInstanceOf(HTMLElement)
    })

    it('非法 JSON：静默回退空集 + 一次 devWarn（合法值解析成功重置告警标志）', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
      try {
        const el = mount({ collapsible: '', 'collapsed-columns': '{bad' })
        expect(columnEls(el).length, '非法 JSON 回退空集').toBe(3)
        el.setAttribute('collapsed-columns', '{worse')
        expect(columnEls(el).length).toBe(3)
        expect(warnSpy).toHaveBeenCalledTimes(1)
        // 合法值解析成功 → 重置标志：再次非法再告一次
        el.setAttribute('collapsed-columns', '["todo"]')
        expect(shadow(el).querySelector('.column-rail[data-key="todo"]')).toBeInstanceOf(HTMLElement)
        el.setAttribute('collapsed-columns', '[oops')
        expect(columnEls(el).length).toBe(3)
        expect(warnSpy).toHaveBeenCalledTimes(2)
      } finally {
        warnSpy.mockRestore()
      }
    })

    it('JSON 合法但非数组（对象）同样回退空集并计入一次告警', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
      try {
        const el = mount({ collapsible: '', 'collapsed-columns': '{"todo":1}' })
        expect(columnEls(el).length).toBe(3)
        expect(warnSpy).toHaveBeenCalledTimes(1)
        expect(String(warnSpy.mock.calls[0]?.[0])).toContain('collapsed-columns')
      } finally {
        warnSpy.mockRestore()
      }
    })

    it('非字符串成员过滤（数字/null 忽略）；空白属性视同未设置（空集不告警）', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
      try {
        const el = mount({ collapsible: '', 'collapsed-columns': '["todo",42,null]' })
        expect(shadow(el).querySelector('.column-rail[data-key="todo"]')).toBeInstanceOf(HTMLElement)
        expect(columnOf(el, 'doing')).toBeInstanceOf(HTMLElement)
        const el2 = mount({ collapsible: '', 'collapsed-columns': '  ' })
        expect(columnEls(el2).length).toBe(3)
        expect(warnSpy).not.toHaveBeenCalled()
      } finally {
        warnSpy.mockRestore()
      }
    })

    it('collapsible 关闭：collapsed-columns 不产生折叠形态（全普通列）', () => {
      const el = mount({ 'collapsed-columns': '["todo"]' })
      expect(shadow(el).querySelector('.column-rail')).toBeNull()
      expect(shadow(el).querySelector('.column-collapse')).toBeNull()
      expect(columnEls(el).length).toBe(3)
    })

    it('泳道模式：collapsed-columns 无效果（带矩阵无窄条形态）', () => {
      const el = mountSwim({ collapsible: '', 'collapsed-columns': '["todo"]' })
      expect(shadow(el).querySelector('.column-rail')).toBeNull()
      expect(shadow(el).querySelectorAll('.lane[data-lane]').length, '泳道不受影响').toBe(3)
    })

    it('受控回显（echo）：宿主回写相同内容不重建整板、窄条节点与键盘焦点保持（复审 A2 回归）', () => {
      const el = mount({ collapsible: '', 'collapsed-columns': '[]' })
      // 受控回显链：用户折叠 → 焦点回窄条 → 宿主监听 oas-collapse-change 同步回写相同内容
      headOf(el, 'todo')
        .querySelector<HTMLButtonElement>('.column-collapse')!
        .dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
      const rail = shadow(el).querySelector<HTMLElement>('.column-rail[data-key="todo"]')!
      expect(shadow(el).activeElement, '折叠后焦点在窄条').toBe(rail)
      const paintsBefore = windowPaints(el)
      el.setAttribute('collapsed-columns', '["todo"]') // echo：内容与内部集合相等
      expect(windowPaints(el), 'echo 不触发整板重建（重建会销毁聚焦窄条）').toBe(paintsBefore)
      expect(shadow(el).querySelector('.column-rail[data-key="todo"]'), '窄条节点未销毁').toBe(rail)
      expect(shadow(el).activeElement, '焦点保持在窄条不跌 body').toBe(rail)
    })

    it('宿主原文真变化（内容不等）：照常整板重建（echo 短路不破坏受控写回语义）', () => {
      const el = mount({ collapsible: '', 'collapsed-columns': '["todo"]' })
      const paintsBefore = windowPaints(el)
      el.setAttribute('collapsed-columns', '["doing"]') // 内容真变化
      expect(windowPaints(el), '真变化触发重建').toBeGreaterThan(paintsBefore)
      expect(shadow(el).querySelector('.column-rail[data-key="doing"]')).toBeInstanceOf(HTMLElement)
      expect(shadow(el).querySelector('.column-rail[data-key="todo"]')).toBeNull()
    })
  })

  // ===== 列合计（列定义 summary 数值 → 列底合计行） =====

  describe('列合计（summary）', () => {
    const SUMMARY_COLUMNS = JSON.stringify([
      { key: 'todo', title: '待办', summary: 120 },
      { key: 'doing', title: '进行中', summary: 45 },
      { key: 'done', title: '已完成' },
    ])

    it('列定义带 summary：列底渲染合计行（label i18n 合计 + 数值）；缺席列不渲染', () => {
      const el = mount({ columns: SUMMARY_COLUMNS })
      const summary = columnOf(el, 'todo').querySelector<HTMLElement>('.column-summary')!
      expect(summary, 'todo 列底合计行').toBeInstanceOf(HTMLElement)
      expect(summary.querySelector<HTMLElement>('.summary-label')!.textContent).toBe('合计')
      expect(summary.querySelector<HTMLElement>('.summary-value')!.textContent).toBe('120')
      const doing = columnOf(el, 'doing').querySelector<HTMLElement>('.column-summary')!
      expect(doing, 'doing 列各自独立渲染').toBeInstanceOf(HTMLElement)
      expect(doing.querySelector<HTMLElement>('.summary-value')!.textContent).toBe('45')
      expect(columnOf(el, 'done').querySelector('.column-summary'), 'summary 缺席列不渲染').toBeNull()
    })

    it('summary 随数据更新重算（重渲染显示新值），合计与 collapsible 无关（默认关也渲染）', () => {
      const el = mount({ columns: SUMMARY_COLUMNS })
      expect(columnOf(el, 'todo').querySelector('.column-summary')).toBeInstanceOf(HTMLElement)
      el.setAttribute(
        'columns',
        JSON.stringify([
          { key: 'todo', title: '待办', summary: 300 },
          { key: 'doing', title: '进行中', summary: 45 },
          { key: 'done', title: '已完成' },
        ]),
      )
      expect(columnOf(el, 'todo').querySelector<HTMLElement>('.summary-value')!.textContent).toBe('300')
    })

    it('summary 非法值（null/对象/非有限数值字符串）不渲染；数字字符串与 0 渲染', () => {
      const el = mount({
        columns: JSON.stringify([
          { key: 'a', title: '甲', summary: null },
          { key: 'b', title: '乙', summary: 'abc' },
          { key: 'c', title: '丙', summary: { bad: true } },
          { key: 'd', title: '丁', summary: '42' },
          { key: 'e', title: '戊', summary: 0 },
        ]),
        cards: '[]',
      })
      for (const bad of ['a', 'b', 'c']) {
        expect(columnOf(el, bad).querySelector('.column-summary'), `${bad} 列非法 summary 不渲染`).toBeNull()
      }
      expect(columnOf(el, 'd').querySelector<HTMLElement>('.summary-value')!.textContent).toBe('42')
      expect(columnOf(el, 'e').querySelector<HTMLElement>('.summary-value')!.textContent).toBe('0')
    })

    it('合计 label 随 locale 翻译', () => {
      const el = mount({ columns: SUMMARY_COLUMNS })
      expect(columnOf(el, 'todo').querySelector<HTMLElement>('.summary-label')!.textContent).toBe('合计')
      setLocale(en)
      expect(columnOf(el, 'todo').querySelector<HTMLElement>('.summary-label')!.textContent).toBe('Total')
    })

    it('泳道模式：不渲染合计行（列已拆入带，无列底形态）', () => {
      const el = mountSwim({
        columns: JSON.stringify([
          { key: 'todo', title: '待办', summary: 9 },
          { key: 'doing', title: '进行中' },
        ]),
      })
      expect(shadow(el).querySelector('.column-summary')).toBeNull()
    })
  })
})

describe('断开重连 onReconnect 重绑（core 重连架构接线）', () => {
  it('断开重连后拖拽/点击委托恢复且不双挂：dragstart 设置 dragId、applyMove 只触发一次', () => {
    const el = mount()
    // 断开重连两次（bind 跑三次）——shadow 根委托若双挂会重复触发 applyMove
    const parent = el.parentElement!
    el.remove()
    parent.appendChild(el)
    el.remove()
    parent.appendChild(el)
    // 拖拽换列：dragId 设置（shadow 根 dragstart 委托恢复）+ 落定只移动一次
    const events = trackChange(el)
    dragDrop(el, 'c1', columnOf(el, 'done').querySelector<HTMLElement>('.column-body')!, 0)
    expect(events, '重连后拖拽派发一次 oas-change（委托不双挂）').toHaveLength(1)
    expect(events[0]!.detail).toEqual({ id: 'c1', from: 'todo', to: 'done', index: 0 })
    expect(cardsOf(el, 'done').map((c) => c.getAttribute('data-id'))).toEqual(['c1'])
  })

  it('断开重连后 applyMove 只被调用一次（spy 直接锁「不双挂」——零操作判定兜底会让 events=1 的假绿无处遁形）', () => {
    const el = mount()
    const parent = el.parentElement!
    el.remove()
    parent.appendChild(el)
    el.remove()
    parent.appendChild(el)
    // 双挂时 drop 委托触发 N 次 → applyMove 被调 N 次（事件层的零操作判定虽兜住派发，
    // 但调用次数暴露双挂本体）——spy 直接数调用
    type WithApplyMove = { applyMove(id: string, toKey: string, visualIndex: number, targetLane?: string): void }
    const host = el as unknown as WithApplyMove
    const original = host.applyMove.bind(el)
    let calls = 0
    host.applyMove = ((...args: Parameters<WithApplyMove['applyMove']>) => {
      calls++
      return original(...args)
    }) as WithApplyMove['applyMove']
    dragDrop(el, 'c1', columnOf(el, 'done').querySelector<HTMLElement>('.column-body')!, 0)
    expect(calls, 'applyMove 只被调用一次（重连两次 bind 后委托不双挂）').toBe(1)
  })
})

describe('键盘多选与移动（Space 切换 + Alt+方向键，5b 键盘可达补全）', () => {
  it('Space 切换聚焦卡选中（多选键盘路径）；再按退选', () => {
    const el = mount()
    const c1 = cardOf(el, 'c1')!
    c1.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, composed: true }))
    expect(c1.hasAttribute('data-selected'), 'Space 选中').toBe(true)
    c1.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, composed: true }))
    expect(c1.hasAttribute('data-selected'), '再按退选').toBe(false)
  })

  it('Alt+→ 换列到邻列尾部（事件同拖拽契约；Alt+↑ 列内上移）', () => {
    const el = mount()
    const events = trackChange(el)
    const c1 = cardOf(el, 'c1')!
    c1.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true, bubbles: true, composed: true }))
    expect(events, 'Alt+→ 换列派发 oas-change').toHaveLength(1)
    expect(events[0]!.detail).toEqual({ id: 'c1', from: 'todo', to: 'doing', index: 1 })
    expect(cardsOf(el, 'doing').map((c) => c.getAttribute('data-id'))).toContain('c1')
    // Alt+↑ 列内上移（doing 列 c3 在首位，c1 移到其后——c1 当前在 doing 尾部）
    const c1Now = cardsOf(el, 'doing').find((c) => c.getAttribute('data-id') === 'c1')!
    c1Now.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', altKey: true, bubbles: true, composed: true }))
    expect(events, 'Alt+↑ 列内移动派发').toHaveLength(2)
    expect(events[1]!.detail).toEqual({ id: 'c1', from: 'doing', to: 'doing', index: 0 })
  })

  it('选中集 Alt+→：批量移动一条 oas-change 带 ids（多选键盘移动契约）', () => {
    const el = mount()
    const events = trackChange(el)
    // Ctrl 选两枚
    cardOf(el, 'c1')!.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, ctrlKey: true }))
    cardOf(el, 'c2')!.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, ctrlKey: true }))
    cardOf(el, 'c1')!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true, bubbles: true, composed: true }),
    )
    expect(events, '批量移动一条事件').toHaveLength(1)
    expect(events[0]!.detail).toEqual({ id: 'c1', from: 'todo', to: 'doing', index: 1, ids: ['c1', 'c2'] })
  })
})

describe('RTL 逻辑方向化（列重排/键盘/触屏按钮镜像）', () => {
  beforeEach(() => {
    document.documentElement.dir = 'rtl'
  })
  afterEach(() => {
    document.documentElement.dir = ''
  })

  it('dir=rtl 时 data-rtl 同步 + Alt+→ 为 DOM 前移（视觉 end 方向镜像）', () => {
    const el = mount()
    expect(el.hasAttribute('data-rtl'), 'update 同步 data-rtl').toBe(true)
    const events = trackChange(el)
    const c1 = cardOf(el, 'c1')!
    c1.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true, bubbles: true, composed: true }))
    // RTL 下 Alt+→ = 视觉 end 方向 = DOM 前移：todo（首位列）的前一列不存在 → 零操作不派发
    expect(events, 'RTL Alt+→ 在首列前界零操作').toHaveLength(0)
    // 反向验证：Alt+←（RTL 视觉 start）= DOM 后移到 doing
    c1.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', altKey: true, bubbles: true, composed: true }))
    expect(events, 'RTL Alt+← = DOM 后移派发').toHaveLength(1)
    expect(events[0]!.detail).toEqual({ id: 'c1', from: 'todo', to: 'doing', index: 1 })
  })
})

describe('Alt 移动后焦点回焦（键盘移动的焦点不滞留游离节点）', () => {
  it('Alt+→ 换列后 activeElement 落在同 id 新卡上', () => {
    const el = mount()
    const c1 = cardOf(el, 'c1')!
    c1.focus()
    c1.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true, bubbles: true, composed: true }))
    const active = el.shadowRoot!.activeElement as HTMLElement | null
    expect(active?.getAttribute('data-id'), '移动后焦点回同 id 新卡').toBe('c1')
    expect(active?.closest('.column')?.getAttribute('data-key'), '焦点卡已在新列').toBe('doing')
  })
})

describe('RTL 触屏列移动按钮（图标/执行/读屏三者一致 + 边界对齐）', () => {
  beforeEach(() => {
    document.documentElement.dir = 'rtl'
  })
  afterEach(() => {
    document.documentElement.dir = ''
  })

  it('RTL 下 prev = DOM 前移（视觉右移向 inline-start）；DOM 首位列 prev 禁用、末位列 next 禁用', () => {
    const el = mount()
    const events: string[] = []
    el.addEventListener('oas-column-reorder', () => events.push('reorder'))
    const heads = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.column-head')]
    // DOM 首位列（todo，RTL 视觉最右）：prev（向 start=视觉右移）应禁用（idx<=0 边界）
    const firstPrev = heads[0]!.querySelector<HTMLElement>('.column-nav[data-nav="prev"]')!
    expect(firstPrev.getAttribute('aria-disabled'), 'DOM 首位列 prev 禁用（RTL 视觉最右即边界）').toBe('true')
    // DOM 第二列（doing）：prev = DOM 前移（视觉右移向 start）→ todo 前插入
    const doingPrev = heads[1]!.querySelector<HTMLElement>('.column-nav[data-nav="prev"]')!
    expect(doingPrev.getAttribute('aria-disabled'), 'DOM 第二列 prev 可用').toBe('false')
    expect(doingPrev.getAttribute('aria-label'), 'RTL 下 prev 读「列右移」（执行方向=读屏一致）').toBe('列右移')
    doingPrev.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
    expect(events, 'prev 点击执行 DOM 前移（视觉右移）').toHaveLength(1)
    const keys = (JSON.parse(el.getAttribute('columns') ?? '[]') as Array<{ key: string }>).map((c) => c.key)
    expect(keys[0], 'doing 移到 todo 前（DOM 前移）').toBe('doing')
    // next 的 DOM 末位（done，RTL 视觉最左）：next 禁用（idx>=len-1 边界）
    const lastNext = heads[2]!.querySelector<HTMLElement>('.column-nav[data-nav="next"]')!
    expect(lastNext.getAttribute('aria-disabled'), 'DOM 末位列 next 禁用（RTL 视觉最左即边界）').toBe('true')
  })
})

// 列体虚拟化：单列几千张卡时只渲染可视窗口（上下占位撑起全量高度）。
//
// happy-dom 无排版（clientHeight/scrollHeight 恒 0）→ 实现按「视口不可测」回落全量渲染，
// 故这里用原型 getter stub 模拟「列体是滚动视口」：clientHeight = 可视高、scrollHeight 远大于它。
// 预估步距 68px = 卡高 60 + 列内 gap 8（--oas-space-2）；缓冲 6 张。
const CLIENT_HEIGHT_DESC = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight')
const SCROLL_HEIGHT_DESC = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollHeight')

/** 模拟「列体是真滚动视口」（可视高 height、内容远高） */
function stubScrollViewport(height: number): void {
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => height })
  Object.defineProperty(HTMLElement.prototype, 'scrollHeight', {
    configurable: true,
    get: () => height + 1_000_000,
  })
}

/** 还原 happy-dom 的 clientHeight/scrollHeight（stub 泄漏到其他用例会污染断言） */
function restoreViewport(): void {
  if (CLIENT_HEIGHT_DESC) Object.defineProperty(HTMLElement.prototype, 'clientHeight', CLIENT_HEIGHT_DESC)
  if (SCROLL_HEIGHT_DESC) Object.defineProperty(HTMLElement.prototype, 'scrollHeight', SCROLL_HEIGHT_DESC)
}

const BIG_COLUMNS = JSON.stringify([{ key: 'todo', title: '待办' }])
const bigCards = (n: number): Array<Record<string, unknown>> =>
  Array.from({ length: n }, (_, i) => ({ id: `k${i}`, column: 'todo', title: `卡 ${i}` }))

/** 大列看板（单列 n 张卡） */
function mountBig(n: number, attrs: Record<string, string> = {}): OASKanban {
  return mount({ columns: BIG_COLUMNS, cards: JSON.stringify(bigCards(n)), ...attrs })
}

/** 大列看板 + 宿主内联 CSS 变量（变量缓存在首次 update() 读取——须在连接前设好） */
function mountBigWithVar(n: number, cssStep: string, attrs: Record<string, string> = {}): OASKanban {
  const el = new OASKanban()
  el.setAttribute('columns', BIG_COLUMNS)
  el.setAttribute('cards', JSON.stringify(bigCards(n)))
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  el.style.setProperty('--oas-kanban-card-step', cssStep)
  document.body.appendChild(el)
  return el
}

/** 列内容总高校验口径：顶部占位 + 窗口卡 × 步距 + 底部占位（= 全量卡 × 步距，滚动范围一致） */
function estSum(el: OASKanban, step: number): number {
  const body = bigBody(el)
  const top = body.querySelector<HTMLElement>('.vpad-top')!
  const bottom = body.querySelector<HTMLElement>('.vpad-bottom')!
  const rendered = body.querySelectorAll('.card[data-index]').length
  return Number.parseFloat(top.style.height) + rendered * step + Number.parseFloat(bottom.style.height)
}

function bigBody(el: OASKanban, key = 'todo'): HTMLElement {
  return columnOf(el, key).querySelector<HTMLElement>('.column-body')!
}

/** 已渲染卡片的 data-index（升序） */
function renderedIndexes(el: OASKanban, key = 'todo'): number[] {
  return [...bigBody(el, key).querySelectorAll<HTMLElement>('.card[data-index]')].map((c) =>
    Number(c.getAttribute('data-index')),
  )
}

const flushRaf = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))

/** 诊断计数：列体窗口实际重建次数（窗口未变的滚动不增） */
function windowPaints(el: OASKanban): number {
  return (el as unknown as { columnWindowPaints: number }).columnWindowPaints
}

/** 诊断计数（仅内部诊断）：索引视图取卡次数（断言滚动帧 O(窗口)、不随卡总量增长） */
function columnScans(el: OASKanban): number {
  return (el as unknown as { columnWindowScans: number }).columnWindowScans
}

describe('列体虚拟化（大列只渲染可视窗口）', () => {
  beforeEach(() => {
    stubScrollViewport(400)
  })
  afterEach(() => {
    restoreViewport()
  })

  it('5000 卡列：渲染卡数有上界（≈窗口+缓冲）；上下占位撑起全量高度（滚动范围不变）', () => {
    const el = mountBig(5000)
    const body = bigBody(el)
    const rendered = [...body.querySelectorAll<HTMLElement>('.card[data-index]')]
    expect(rendered.length, '渲染卡数远小于总数（有上界）').toBeLessThanOrEqual(40)
    expect(rendered.length).toBeLessThan(5000)
    expect(rendered[0]!.getAttribute('data-index'), '窗口从第 0 张开始').toBe('0')
    // 占位 + 窗口内卡片步距 = 全量卡片步距总和 → 列内滚动范围与全量渲染一致
    const top = body.querySelector<HTMLElement>('.vpad-top')!
    const bottom = body.querySelector<HTMLElement>('.vpad-bottom')!
    expect(Number.parseFloat(top.style.height)).toBe(0)
    expect(top.style.marginTop, '占位用负 margin 抵消列内 flex gap').toBe('-8px')
    const sum = Number.parseFloat(top.style.height) + rendered.length * 68 + Number.parseFloat(bottom.style.height)
    expect(sum, '列内容总高 = 全量 5000 张的步距总和').toBe(5000 * 68)
  })

  it('滚到中部：窗口覆盖中部卡片（data-index 连续、与数据一致），占位随滚动平移', () => {
    const el = mountBig(5000)
    const body = bigBody(el)
    body.scrollTop = 100_000
    body.dispatchEvent(new Event('scroll'))
    return flushRaf().then(() => {
      const rendered = [...body.querySelectorAll<HTMLElement>('.card[data-index]')]
      const first = Number(rendered[0]!.getAttribute('data-index'))
      const last = Number(rendered[rendered.length - 1]!.getAttribute('data-index'))
      expect(rendered.length, '渲染卡数仍有上界').toBeLessThanOrEqual(40)
      expect(first, '窗口已滚到中部（不再是第 0 张）').toBeGreaterThan(1000)
      expect(last, '窗口覆盖一段连续卡片').toBeGreaterThan(first + 5)
      // 窗口内卡片与数据一一对应（不是过期的旧窗口）
      expect(rendered[0]!.getAttribute('data-id')).toBe(`k${first}`)
      expect(rendered.filter((c) => Number(c.getAttribute('data-index')) !== first + rendered.indexOf(c))).toEqual([])
      // 顶部占位高度 = 窗口首张之前的步距总和 → 滚动位置与卡片偏移一致
      expect(Number.parseFloat(body.querySelector<HTMLElement>('.vpad-top')!.style.height)).toBe(first * 68)
    })
  })

  it('窗口未变则跳过重渲染；窗口变化才重建（诊断计数）', async () => {
    const el = mountBig(5000)
    const body = bigBody(el)
    await flushRaf() // 收尾首帧后的校正（窗口未变 → 不重建）
    const before = windowPaints(el)
    const domBefore = body.querySelector('.card[data-id="k0"]')
    // 同一滚动位置的滚动事件：窗口不变 → 不重建 DOM（节点身份保持）
    body.dispatchEvent(new Event('scroll'))
    await flushRaf()
    expect(windowPaints(el), '窗口未变不重建').toBe(before)
    expect(body.querySelector('.card[data-id="k0"]'), '节点未被重建（同一节点身份）').toBe(domBefore)
    // 滚到新位置：窗口变化 → 重建一次
    body.scrollTop = 100_000
    body.dispatchEvent(new Event('scroll'))
    await flushRaf()
    expect(windowPaints(el), '窗口变化后重建').toBe(before + 1)
  })

  it('程序化跳滚同步回正：scrollTop 大步跳变后同一事件内窗口即与视口一致（回归：scroll→rAF 合帧曾把重算推迟一帧，跳滚后按旧窗口上屏视口整帧空白）', async () => {
    const el = mountBig(5000)
    await flushRaf() // 收尾首帧后的校正，基线干净
    const body = bigBody(el)
    // 大步跳变 1：0 → 20000。估算步距 68 均一口径：首可见 294（offsetOf(295)=20060 首次越过
    // 20000）、视口 400 → 末可见 300、缓冲 6 → 窗口 [288, 306)（18 张）
    body.scrollTop = 20_000
    body.dispatchEvent(new Event('scroll'))
    expect(renderedIndexes(el), '跳滚后窗口立即就位（不等 rAF，无空白帧）').toEqual(
      Array.from({ length: 18 }, (_, i) => 288 + i),
    )
    expect(
      Number.parseFloat(body.querySelector<HTMLElement>('.vpad-top')!.style.height),
      '顶部占位 = 窗口首张之前的步距总和（19584 = 288×68）',
    ).toBe(288 * 68)
    // 大步跳变 2：→ 100000（首可见 1470、窗口 [1464, 1483) 19 张）——重复大步跳变不积压
    body.scrollTop = 100_000
    body.dispatchEvent(new Event('scroll'))
    expect(renderedIndexes(el), '第二次跳变同样立即就位（无旧窗口残留）').toEqual(
      Array.from({ length: 19 }, (_, i) => 1464 + i),
    )
    await flushRaf()
    expect(
      (el as unknown as { pendingVirtualColumns: Set<string> }).pendingVirtualColumns.size,
      '合帧待处理集不积压',
    ).toBe(0)
    // 已同步的窗口再收 rAF 不重复重建（诊断计数不增）
    const paints = windowPaints(el)
    body.dispatchEvent(new Event('scroll'))
    await flushRaf()
    expect(windowPaints(el), '窗口未变的滚动不重建').toBe(paints)
  })

  it('空列/单卡零异常：窗口覆盖全部时不加占位（不破坏空列与 list 语义）', () => {
    const el = mount({
      columns: JSON.stringify([
        { key: 'todo', title: '待办' },
        { key: 'done', title: '已完成' },
      ]),
      cards: JSON.stringify([{ id: 'only', column: 'todo', title: '唯一' }]),
    })
    const body = bigBody(el)
    expect(body.querySelectorAll('.card[data-index]').length).toBe(1)
    expect(body.querySelector('.vpad-top'), '窗口覆盖全部 → 无占位').toBeNull()
    expect(body.querySelector('.vpad-bottom'), '窗口覆盖全部 → 无占位').toBeNull()
    expect(body.getAttribute('role'), 'list 语义保持').toBe('list')
    expect(columnOf(el, 'done').querySelectorAll('.empty-column').length, '空列占位保持').toBe(1)
  })

  it('视口不可测（happy-dom/列体未布局）→ 回落全量渲染（既有行为零变化）', () => {
    restoreViewport()
    const el = mountBig(120)
    const body = bigBody(el)
    expect(body.querySelectorAll('.card[data-index]').length, '全量渲染').toBe(120)
    expect(body.querySelector('.vpad-top'), '回落全量时不加占位').toBeNull()
  })

  it('列体内容不溢出（宿主无高度约束，列体按内容自长）→ 回落全量渲染，不留占位', () => {
    // clientHeight 可测但与内容等高（滚动视口不成立）——占位撑高没有可滚动目标
    Object.defineProperty(HTMLElement.prototype, 'scrollHeight', { configurable: true, get: () => 400 })
    const el = mountBig(200)
    const body = bigBody(el)
    expect(body.querySelectorAll('.card[data-index]').length, '回落全量渲染').toBe(200)
    expect(body.querySelector('.vpad-top')).toBeNull()
  })

  it('列头计数与 WIP 超限按全量卡数（虚拟化不影响提示语义）', () => {
    const el = mountBig(5000, {
      columns: JSON.stringify([{ key: 'todo', title: '待办', limit: 100 }]),
    })
    expect(columnOf(el, 'todo').querySelector<HTMLElement>('.column-count')!.textContent).toBe('5000')
    expect(columnOf(el, 'todo').hasAttribute('data-over-limit'), '超限标记按全量卡数').toBe(true)
  })

  it('虚拟化下列内拖拽落点用绝对位次：拖第 0 张到第 3 张上半 → index 2（窗口外卡片不参与 DOM 序也不漏判）', () => {
    const el = mountBig(200)
    const events = trackChange(el)
    const target = [...bigBody(el).querySelectorAll<HTMLElement>('.card[data-index]')][3]!
    expect(target.getAttribute('data-index')).toBe('3')
    dragDrop(el, 'k0', target, -10)
    expect(events).toHaveLength(1)
    expect(events[0]!.detail).toEqual({ id: 'k0', from: 'todo', to: 'todo', index: 2 })
    const ids = (JSON.parse(el.getAttribute('cards')!) as Array<{ id: string }>).map((c) => c.id)
    expect(ids.slice(0, 4)).toEqual(['k1', 'k2', 'k0', 'k3'])
  })

  it('虚拟化下拖到列尾：落点 = 容器总数（data-count）而非已渲染卡数', () => {
    const el = mountBig(200)
    const events = trackChange(el)
    const body = bigBody(el)
    expect(body.getAttribute('data-count'), '容器带全量卡数').toBe('200')
    expect(body.querySelectorAll('.card').length, '仅渲染窗口').toBeLessThan(40)
    // 悬在列体空白（clientY 极大 → 无下方卡片）→ 落点为容器尾
    cardOf(el, 'k0').dispatchEvent(dragEvent('dragstart'))
    body.dispatchEvent(dragEvent('dragover', { clientY: 1e6 }))
    body.dispatchEvent(dragEvent('drop', { clientY: 1e6 }))
    // 落定后整板重建（旧 body 已脱离文档）→ 在新列体上收尾 dragend
    bigBody(el).dispatchEvent(dragEvent('dragend'))
    expect(events).toHaveLength(1)
    expect(events[0]!.detail, 'index = 总数-1（移除自身后的插入位）').toEqual({
      id: 'k0',
      from: 'todo',
      to: 'todo',
      index: 199,
    })
    const ids = (JSON.parse(el.getAttribute('cards')!) as Array<{ id: string }>).map((c) => c.id)
    expect(ids[ids.length - 1], '卡片落在列尾').toBe('k0')
  })

  it('滚动重渲染不丢焦点：同 data-id 卡片重建后回焦', async () => {
    const el = mountBig(200)
    const body = bigBody(el)
    const first = body.querySelector<HTMLElement>('.card[data-id="k0"]')!
    first.focus()
    expect((el.shadowRoot!.activeElement as HTMLElement | null)?.getAttribute('data-id')).toBe('k0')
    body.scrollTop = 40 // 小滚动：k0 仍在窗口内（缓冲 6 张）
    body.dispatchEvent(new Event('scroll'))
    await flushRaf()
    const active = el.shadowRoot!.activeElement as HTMLElement | null
    expect(active?.getAttribute('data-id'), '滚动后焦点仍在同 id 卡片上').toBe('k0')
  })

  it('拖拽期间跳过窗口重算（列体自动滚动不重建 DOM），dragend 补做回正', async () => {
    const el = mountBig(200)
    const body = bigBody(el)
    await flushRaf()
    const before = windowPaints(el)
    cardOf(el, 'k0').dispatchEvent(dragEvent('dragstart'))
    body.scrollTop = 5000
    body.dispatchEvent(new Event('scroll'))
    await flushRaf()
    expect(windowPaints(el), '拖拽期间滚动不重建窗口').toBe(before)
    body.dispatchEvent(dragEvent('dragend'))
    await flushRaf()
    expect(windowPaints(el), 'dragend 后补做一次窗口重算').toBe(before + 1)
    expect(renderedIndexes(el)[0], '窗口已按新滚动位置回正（floor(5000/68)−6）').toBe(67)
  })

  it('键盘 Alt+→ 移入大列尾部：目标卡落在渲染窗口外也回焦（列体滚到该卡，不丢键盘焦点）', () => {
    const el = mount({
      columns: JSON.stringify([
        { key: 'todo', title: '待办' },
        { key: 'doing', title: '进行中' },
      ]),
      cards: JSON.stringify([
        { id: 'head', column: 'todo', title: '待移动' },
        ...Array.from({ length: 500 }, (_, i) => ({ id: `d${i}`, column: 'doing', title: `乙 ${i}` })),
      ]),
    })
    const events = trackChange(el)
    const src = cardOf(el, 'head')
    src.focus()
    src.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true, bubbles: true, composed: true }))
    const active = el.shadowRoot!.activeElement as HTMLElement | null
    expect(active?.getAttribute('data-id'), '回焦移动后的卡（窗口外也不例外）').toBe('head')
    expect(active?.closest('.column')?.getAttribute('data-key'), '焦点卡在目标列').toBe('doing')
    expect(renderedIndexes(el, 'doing'), '目标列窗口已滚到该卡').toContain(500)
    expect(bigBody(el, 'doing').scrollTop, '目标列已离开顶部（对齐第 500 张卡）').toBe(33660)
    expect((events[0]!.detail as { index: number }).index, '落点为目标列尾部').toBe(500)
  })

  it('拖拽期间只冻结拖拽源列：目标列自动滚动照常重建出卡', async () => {
    const el = mount({
      columns: JSON.stringify([
        { key: 'todo', title: '待办' },
        { key: 'doing', title: '进行中' },
      ]),
      cards: JSON.stringify([
        ...Array.from({ length: 100 }, (_, i) => ({ id: `a${i}`, column: 'todo', title: `甲 ${i}` })),
        ...Array.from({ length: 100 }, (_, i) => ({ id: `b${i}`, column: 'doing', title: `乙 ${i}` })),
      ]),
    })
    const srcBody = bigBody(el, 'todo')
    const tgtBody = bigBody(el, 'doing')
    await flushRaf()
    const before = windowPaints(el)
    cardOf(el, 'a0').dispatchEvent(dragEvent('dragstart'))
    // 源列滚动：冻结（不重建）；目标列滚动：重建（自动滚动继续出卡）
    srcBody.scrollTop = 5000
    srcBody.dispatchEvent(new Event('scroll'))
    tgtBody.scrollTop = 5000
    tgtBody.dispatchEvent(new Event('scroll'))
    await flushRaf()
    expect(windowPaints(el), '仅目标列重建一次').toBe(before + 1)
    expect(renderedIndexes(el, 'todo')[0], '源列窗口冻结').toBe(0)
    expect(renderedIndexes(el, 'doing')[0], '目标列窗口随滚动前移').toBe(67)
    // dragend 后源列补做回正
    srcBody.dispatchEvent(dragEvent('dragend'))
    await flushRaf()
    expect(renderedIndexes(el, 'todo')[0], 'dragend 后源列窗口回正').toBe(67)
  })

  it('数据变更后重建：滚动位置保留（拖拽落定不把列体滚回顶部）', async () => {
    const el = mountBig(200)
    const body = bigBody(el)
    body.scrollTop = 5000
    body.dispatchEvent(new Event('scroll'))
    await flushRaf()
    const first = renderedIndexes(el)[0]!
    expect(first).toBe(67)
    // 回写数据触发整板重建：重建后窗口仍落在滚动位置附近（不跳回顶部）
    el.setAttribute('cards', JSON.stringify(bigCards(200)))
    const bodyAfter = bigBody(el)
    expect(bodyAfter, '整板重建换了列体节点').not.toBe(body)
    expect(renderedIndexes(el)[0], '重建后窗口不在顶部（滚动位置已恢复）').toBe(67)
  })

  it('滚动帧按索引切片：5 帧取卡诊断计数有上界且不随卡量增长（回归：每滚动帧对 _cards 全量 filter）', async () => {
    // 滚 5 帧（每帧换滚动位置 → 窗口必变 → 必重建），返回这 5 帧的索引取卡增量
    const scansAfterScrolls = async (n: number): Promise<number> => {
      const el = mountBig(n)
      const body = bigBody(el)
      await flushRaf() // 收尾首帧后的校正，基线干净
      const before = columnScans(el)
      for (let f = 1; f <= 5; f++) {
        body.scrollTop = 1000 * f
        body.dispatchEvent(new Event('scroll'))
        await flushRaf()
      }
      return columnScans(el) - before
    }
    const big = await scansAfterScrolls(5000)
    const small = await scansAfterScrolls(500)
    // 诊断计数随滚动帧的窗口桶大小变化，无稳定精确契约值；下界 1 证明索引取卡路径确实生效。
    expect(big, '索引取卡确在发生（未退化回全量数组路径——反证：退化则增量为 0）').toBeGreaterThanOrEqual(1)
    // 上界与卡量无关：窗口 ≈ 可视(≈6) + 上下缓冲(6×2) ≈ 18 张，5 帧 × 上界 40 = 200，写 400 留裕度
    expect(big, '5000 卡：5 帧取卡数有上界（旧实现每帧全量 filter = 5000×5 = 25000）').toBeLessThanOrEqual(400)
    expect(small, '卡量降 10 倍上界不变（计数不随卡总量增长）').toBeLessThanOrEqual(400)
  })

  it('虚拟化窗口内卡片 aria-posinset 为列内绝对位次、aria-setsize 为列全量数（滚到中部不变）——回归', async () => {
    const el = mountBig(5000)
    const body = bigBody(el)
    const firstCard = body.querySelector<HTMLElement>('.card[data-index="0"]')!
    expect(firstCard.getAttribute('aria-posinset'), '首屏第 0 张 posinset=1（1 基）').toBe('1')
    expect(firstCard.getAttribute('aria-setsize'), 'setsize=列全量 5000').toBe('5000')
    body.scrollTop = 100_000
    body.dispatchEvent(new Event('scroll'))
    await flushRaf()
    const rendered = [...body.querySelectorAll<HTMLElement>('.card[data-index]')]
    const first = Number(rendered[0]!.getAttribute('data-index'))
    expect(first, '已滚到中部').toBeGreaterThan(1000)
    for (const card of rendered) {
      const idx = Number(card.getAttribute('data-index'))
      expect(card.getAttribute('aria-posinset'), `posinset 为列内绝对位次（data-index=${idx}，非窗口内相对序）`).toBe(
        String(idx + 1),
      )
      expect(card.getAttribute('aria-setsize'), 'setsize 仍为列全量').toBe('5000')
    }
  })

  // ===== card-estimate 预估步距可配置（card-estimate 属性 > --oas-kanban-card-step 变量 > 默认 68） =====
  // 未实测卡片的预估步进：宿主可按真实卡片密度校准，首帧窗口/占位更准；
  // 实测回写（ResizeObserver/等价路径）后仍收敛到真值，估算值只影响未测区。

  it('card-estimate 缺省（无属性/无变量）：未测区按默认 68 估算（既有行为零变化）', () => {
    const el = mountBig(3000)
    expect(estSum(el, 68), '默认 68 步距下的列内容总高').toBe(3000 * 68)
  })

  it('card-estimate="120"：未测区按 120 估算；实测回写后收敛（已测真值 + 未测 120）', () => {
    const el = mountBig(5000, { 'card-estimate': '120' })
    expect(estSum(el, 120), '未测区按 120 步距估算（总高 = 5000×120，非默认 68）').toBe(5000 * 120)
    // 实测回写（走 handleCardResize 真实路径，等价 ResizeObserver 回调）：首卡真实步距 50（卡高 42 + gap 8）
    const first = bigBody(el).querySelector<HTMLElement>('.card[data-index="0"]')!
    ;(el as unknown as { handleCardResize: (entries: unknown) => void }).handleCardResize([
      { target: first, borderBoxSize: [{ blockSize: 42 }] },
    ])
    // 收敛：总高 = 首卡真值 50 + 其余 4999 张 × 120；窗口/占位按新高度表重排
    const body2 = bigBody(el)
    const rendered2 = body2.querySelectorAll('.card[data-index]').length
    const top2 = Number.parseFloat(body2.querySelector<HTMLElement>('.vpad-top')!.style.height)
    const bottom2 = Number.parseFloat(body2.querySelector<HTMLElement>('.vpad-bottom')!.style.height)
    expect(
      top2 + 50 + (rendered2 - 1) * 120 + bottom2,
      '实测后总高 = 真值 50 + 4999×120（不再整列 120、也不回 68）',
    ).toBe(50 + 4999 * 120)
  })

  it('仅设 CSS 变量 --oas-kanban-card-step:100px（属性缺席）：按 100 估算', () => {
    const el = mountBigWithVar(3000, '100px')
    expect(estSum(el, 100), '变量兜底生效（3000×100）').toBe(3000 * 100)
  })

  it('CSS 变量非法值（abc）：回落 68', () => {
    const el = mountBigWithVar(2000, 'abc')
    expect(estSum(el, 68), '非法变量回落默认').toBe(2000 * 68)
  })

  it('属性优先于变量：card-estimate="90" 与变量 100px 同设，按属性 90 估算', () => {
    const el = mountBigWithVar(3000, '100px', { 'card-estimate': '90' })
    expect(estSum(el, 90), '属性优先（3000×90，非变量的 100）').toBe(3000 * 90)
  })

  it('属性非法值（0 / -5 / abc）：回落 68', () => {
    for (const bad of ['0', '-5', 'abc']) {
      const el = mountBig(2000, { 'card-estimate': bad })
      expect(estSum(el, 68), `card-estimate="${bad}" 回落默认 68`).toBe(2000 * 68)
    }
  })

  it('运行时改属性：走 update 路径重算（68 → 150 总高变化）；改回非法值回落 68', () => {
    const el = mountBig(2000)
    expect(estSum(el, 68), '初始按默认 68').toBe(2000 * 68)
    el.setAttribute('card-estimate', '150')
    expect(estSum(el, 150), '运行时改属性后总高按 150 重算').toBe(2000 * 150)
    el.setAttribute('card-estimate', '-5')
    expect(estSum(el, 68), '运行时改非法值回落 68').toBe(2000 * 68)
  })

  it('运行时设 CSS 变量 + 任一属性变更触发 update：变量兜底生效（变量无内建变更通知，走既有 update 路径重算）', () => {
    const el = mountBig(2000)
    expect(estSum(el, 68), '初始按默认 68').toBe(2000 * 68)
    el.style.setProperty('--oas-kanban-card-step', '90px')
    el.setAttribute('empty-column-text', '拖进来') // 任意 observed attribute 变更 → update() → 重读变量缓存
    expect(estSum(el, 90), '变量兜底在后续 update 生效（2000×90）').toBe(2000 * 90)
  })
})

// ===== 优先级强调色（可选数据字段 color）=====
// 需求：卡片/列可经数据字段 color 指定强调色（CSS 颜色或 token）；缺省零视觉变化（无变量/无额外节点）。
// 颜色是装饰（不承载唯一信息），不改 aria；虚拟化窗口/数据回写后颜色必须跟随数据（移除时清干净）。

const CARD_COLOR_VAR = '--oas-kanban-card-color'
const COLUMN_COLOR_VAR = '--oas-kanban-column-color'

const COLOR_COLUMNS = [
  { key: 'todo', title: '待办', color: 'var(--oas-color-danger)' },
  { key: 'doing', title: '进行中' },
]
const COLOR_CARDS = [
  { id: 'p1', column: 'todo', title: '紧急', color: 'var(--oas-color-danger)' },
  { id: 'p2', column: 'todo', title: '普通' },
  { id: 'p3', column: 'doing', title: '低优', color: 'rgb(1, 2, 3)' },
]

function mountColor(attrs: Record<string, string> = {}): OASKanban {
  return mount({ columns: JSON.stringify(COLOR_COLUMNS), cards: JSON.stringify(COLOR_CARDS), ...attrs })
}

/** 卡片是否完全无内联强调色（无 style 属性 = 零额外标记） */
function cardHasNoAccent(card: HTMLElement): boolean {
  return card.style.getPropertyValue(CARD_COLOR_VAR) === '' && !card.hasAttribute('style')
}

describe('优先级强调色（可选 color）', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })
  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('卡片带 color：写内联 --oas-kanban-card-color；无 color：不写变量且无 style 属性', () => {
    const el = mountColor()
    expect(cardOf(el, 'p1').style.getPropertyValue(CARD_COLOR_VAR)).toBe('var(--oas-color-danger)')
    expect(cardOf(el, 'p3').style.getPropertyValue(CARD_COLOR_VAR)).toBe('rgb(1, 2, 3)')
    expect(cardHasNoAccent(cardOf(el, 'p2')), '无 color 的卡片零额外标记').toBe(true)
    // 颜色不承载唯一信息：现有 aria 语义不变
    expect(cardOf(el, 'p1').getAttribute('aria-label')).toBe('紧急')
    expect(cardOf(el, 'p1').getAttribute('role')).toBe('listitem')
  })

  it('列带 color：列容器与列头写内联 --oas-kanban-column-color；无 color：不写变量且无 style 属性', () => {
    const el = mountColor()
    expect(columnOf(el, 'todo').style.getPropertyValue(COLUMN_COLOR_VAR)).toBe('var(--oas-color-danger)')
    expect(headOf(el, 'todo').style.getPropertyValue(COLUMN_COLOR_VAR)).toBe('var(--oas-color-danger)')
    expect(columnOf(el, 'doing').hasAttribute('style'), '无 color 的列零额外标记').toBe(false)
    expect(headOf(el, 'doing').hasAttribute('style'), '无 color 的列头零额外标记').toBe(false)
  })

  it('泳道模式：列头（无 .column 祖先）自带列强调色变量', () => {
    const el = mount({
      'swimlane-by': 'prio',
      columns: JSON.stringify([
        { key: 'todo', title: '待办', color: 'var(--oas-color-warning)' },
        { key: 'doing', title: '进行中' },
      ]),
      cards: JSON.stringify(SWIM_CARDS.map((c, i) => (i === 0 ? { ...c, color: '#ff0000' } : c))),
    })
    expect(headOf(el, 'todo').style.getPropertyValue(COLUMN_COLOR_VAR)).toBe('var(--oas-color-warning)')
    expect(headOf(el, 'doing').hasAttribute('style')).toBe(false)
    // 泳道单元格内的卡片同样按 color 写变量
    expect(cardOf(el, 's1').style.getPropertyValue(CARD_COLOR_VAR)).toBe('#ff0000')
  })

  it('运行时换色：复用/重建节点与数据同步（新色生效）', () => {
    const el = mountColor()
    expect(cardOf(el, 'p2').style.getPropertyValue(CARD_COLOR_VAR)).toBe('')
    el.cards = [
      { id: 'p1', column: 'todo', title: '紧急', color: '#123456' },
      { id: 'p2', column: 'todo', title: '普通', color: 'var(--oas-color-success)' },
      { id: 'p3', column: 'doing', title: '低优' },
    ]
    expect(cardOf(el, 'p1').style.getPropertyValue(CARD_COLOR_VAR)).toBe('#123456')
    expect(cardOf(el, 'p2').style.getPropertyValue(CARD_COLOR_VAR)).toBe('var(--oas-color-success)')
    expect(cardHasNoAccent(cardOf(el, 'p3')), '移除 color 后变量清干净').toBe(true)
  })

  it('运行时移除列 color：列与列头变量同步清除', () => {
    const el = mountColor()
    el.columns = [
      { key: 'todo', title: '待办' },
      { key: 'doing', title: '进行中' },
    ]
    expect(columnOf(el, 'todo').style.getPropertyValue(COLUMN_COLOR_VAR)).toBe('')
    expect(columnOf(el, 'todo').hasAttribute('style')).toBe(false)
    expect(headOf(el, 'todo').style.getPropertyValue(COLUMN_COLOR_VAR)).toBe('')
    expect(headOf(el, 'todo').hasAttribute('style')).toBe(false)
  })

  it('数据回写保留 color：拖拽落定后卡片颜色与数据字段都不丢（无白名单过滤）', () => {
    const el = mountColor()
    dragDrop(el, 'p1', cardOf(el, 'p2'), 10)
    const moved = el.cards.find((c) => c.id === 'p1')!
    expect(moved.color, '回写数据保留自定义 color 键').toBe('var(--oas-color-danger)')
    const written = JSON.parse(el.getAttribute('cards')!).find((c: { id: string }) => c.id === 'p1')
    expect(written.color, 'attribute 回写保留 color').toBe('var(--oas-color-danger)')
    expect(cardOf(el, 'p1').style.getPropertyValue(CARD_COLOR_VAR), '落定后渲染仍带色').toBe('var(--oas-color-danger)')
  })

  it('默认数据（无 color）：全部卡片/列/列头均无强调色变量（零视觉变化）', () => {
    const el = mount()
    for (const card of shadow(el).querySelectorAll<HTMLElement>('.card')) {
      expect(cardHasNoAccent(card)).toBe(true)
    }
    for (const col of columnEls(el)) {
      expect(col.style.getPropertyValue(COLUMN_COLOR_VAR)).toBe('')
      expect(col.querySelector<HTMLElement>('.column-head')!.style.getPropertyValue(COLUMN_COLOR_VAR)).toBe('')
    }
  })

  it('非字符串 color（数字/对象）忽略：不写变量、不抛异常', () => {
    const el = mount({
      columns: JSON.stringify([{ key: 'todo', title: '待办', color: 123 }]),
      cards: JSON.stringify([{ id: 'x', column: 'todo', title: 'x', color: { bad: true } }]),
    })
    expect(columnOf(el, 'todo').hasAttribute('style')).toBe(false)
    expect(cardHasNoAccent(cardOf(el, 'x'))).toBe(true)
  })

  it('样式含卡片/列强调色伪元素规则：逻辑属性、透明兜底、3px、不参与命中', () => {
    const el = mount()
    const css = readShadowStyleText(shadow(el)).replace(/\s+/g, ' ')
    expect(css, '卡片伪元素').toContain('.card::before')
    expect(css, '卡片强调色变量').toContain(`var(${CARD_COLOR_VAR}, transparent)`)
    expect(css, '卡片竖条走逻辑起点（RTL 自动镜像）').toMatch(/\.card::before \{[^}]*inset-inline-start: 0/)
    expect(css, '卡片竖条上下贴边').toMatch(/\.card::before \{[^}]*top: 0;[^}]*bottom: 0;/)
    expect(css, '卡片竖条 3px 宽').toMatch(/\.card::before \{[^}]*width: 3px/)
    expect(css, '列头伪元素').toContain('.column-head::before')
    expect(css, '列强调色变量').toContain(`var(${COLUMN_COLOR_VAR}, transparent)`)
    expect(css, '列头横条横贯逻辑两侧').toMatch(/\.column-head::before \{[^}]*inset-inline: 0/)
    expect(css, '列头横条 3px 高').toMatch(/\.column-head::before \{[^}]*height: 3px/)
    expect(css, '伪元素不参与命中').toMatch(/\.card::before \{[^}]*pointer-events: none/)
    expect(css, '列头伪元素不参与命中').toMatch(/\.column-head::before \{[^}]*pointer-events: none/)
    // 不整卡/整列改背景色（只走伪元素强调条）
    expect(css).not.toContain(`.card { background: var(${CARD_COLOR_VAR})`)
  })

  it('大列虚拟化：滚动窗口卡片的颜色随数据更新（换色生效/移除清干净）', async () => {
    stubScrollViewport(400)
    try {
      const base = Array.from({ length: 400 }, (_, i) => ({ id: `vc${i}`, column: 'todo', title: `卡 ${i}` }))
      const el = mount({ columns: BIG_COLUMNS, cards: JSON.stringify(base) })
      const body = bigBody(el)
      body.scrollTop = 8000
      body.dispatchEvent(new Event('scroll'))
      await flushRaf()
      const win0 = [...body.querySelectorAll<HTMLElement>('.card[data-index]')]
      expect(win0.length, '窗口有渲染卡片').toBe(19)
      expect(
        win0.every((c) => cardHasNoAccent(c)),
        '无 color 时窗口卡片零变量',
      ).toBe(true)

      el.cards = base.map((c) => ({ ...c, color: '#00ff00' }))
      const body2 = bigBody(el)
      const win1 = [...body2.querySelectorAll<HTMLElement>('.card[data-index]')]
      expect(win1.length).toBe(19)
      expect(
        win1.every((c) => c.style.getPropertyValue(CARD_COLOR_VAR) === '#00ff00'),
        '换色后窗口卡片全部生效',
      ).toBe(true)

      el.cards = base
      const body3 = bigBody(el)
      const win2 = [...body3.querySelectorAll<HTMLElement>('.card[data-index]')]
      expect(win2.length).toBe(19)
      expect(
        win2.every((c) => cardHasNoAccent(c)),
        '移除 color 后窗口卡片变量清干净',
      ).toBe(true)
    } finally {
      restoreViewport()
    }
  })
})

// ===== 属性-方法撞名回归（observedAttributes 的 camelCase 与原型方法同名） =====
//
// 机制：宿主框架按 camelCase 做 property 桥接或用户 JS 写 `el.xxx = ...` 会在实例上
// 建自有属性遮蔽原型同名方法，组件内部 `this.xxx()` 随后抛 TypeError。
// 私有方法已改名（emptyColumnText → emptyColumnTextValue / cardEstimate → cardEstimatePx）。
describe('OASKanban 属性-方法撞名回归', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setLocale('zh-CN')
  })

  it('property 写入 emptyColumnText 后空列文案路径不抛错', () => {
    const el = mount()
    ;(el as unknown as Record<string, unknown>).emptyColumnText = 'x'
    expect(() => el.setAttribute('empty-column-text', '暂无卡片')).not.toThrow()
    expect(shadow(el).querySelector('[part="empty-column"]')!.textContent).toBe('暂无卡片')
  })
})
