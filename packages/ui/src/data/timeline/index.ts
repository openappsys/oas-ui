import { registerDefaultMessages } from '@oas-ui/i18n/registry'
// data 域切片（core 域）：小前缀键随 core 域切片按需携带，不携带 data 全量聚合片
// （覆盖性由 i18n-entry-registration 静态测试与 scripts/i18n/gen-slices.mjs 域映射共同守卫）
import { coreMessages } from '@oas-ui/i18n/slices/data/core'
registerDefaultMessages(coreMessages)
import '../../basic/icon/index.js' // 副作用：确保 oas-icon 已注册（icon 属性内部渲染 <oas-icon>）
import { OASTimeline } from './oas-timeline.js'
import { OASTimelineItem } from './oas-timeline-item.js'

if (!customElements.get('oas-timeline')) {
  customElements.define('oas-timeline', OASTimeline)
}
if (!customElements.get('oas-timeline-item')) {
  customElements.define('oas-timeline-item', OASTimelineItem)
}

export { OASTimeline, OASTimelineItem }
