import { OASResource } from './index.js'
import type { ResourceItem } from './index.js'

export function mount(attrs: Record<string, string> = {}): OASResource {
  const el = new OASResource()
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  document.body.appendChild(el)
  return el
}

export function shadowOf(el: OASResource): ShadowRoot {
  return el.shadowRoot!
}

export function laneOf(el: OASResource, resourceId: string): HTMLElement {
  return shadowOf(el).querySelector<HTMLElement>(`.lane[data-resource-id="${resourceId}"]`)!
}

export function barsOf(el: OASResource, resourceId: string): HTMLElement[] {
  return [...shadowOf(el).querySelectorAll<HTMLElement>(`.lane[data-resource-id="${resourceId}"] .bar`)]
}

export function barOf(el: OASResource, taskId: string, resourceId: string): HTMLElement {
  return shadowOf(el).querySelector<HTMLElement>(
    `.lane[data-resource-id="${resourceId}"] .bar[data-task-id="${taskId}"]`,
  )!
}

export function pillarsOf(el: OASResource, resourceId: string): HTMLElement[] {
  return [...shadowOf(el).querySelectorAll<HTMLElement>(`.load[data-resource-id="${resourceId}"] .pillar`)]
}

export function tickTexts(el: OASResource): string[] {
  return [...shadowOf(el).querySelectorAll<HTMLElement>('.ticks .tick')].map((t) => t.textContent ?? '')
}

export const RES: ResourceItem[] = [
  { id: 'r1', name: '前端组' },
  { id: 'r2', name: '后端组' },
]

export const RES_JSON = JSON.stringify(RES)
