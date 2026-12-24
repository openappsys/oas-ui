import { registerDefaultMessages } from '@oas-ui/i18n/registry'
// data 域切片：按需链只携带 chart 域键，不携带 data 全量聚合片（覆盖性由
// i18n-entry-registration 静态测试与 scripts/i18n/gen-slices.mjs 域映射共同守卫）
import { chartMessages } from '@oas-ui/i18n/slices/data/chart'
registerDefaultMessages(chartMessages)
import { OASChart } from './oas-chart.js'

if (!customElements.get('oas-chart')) {
  customElements.define('oas-chart', OASChart)
}

export { OASChart }
export type {
  ChartType,
  ChartDatum,
  ChartSeries,
  ChartData,
  ChartOptions,
  ChartTooltipContext,
  ChartLabelOptions,
  ChartLabelPosition,
} from './oas-chart.js'
