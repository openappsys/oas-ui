import { registerDefaultMessages } from '@oas-ui/i18n/registry'
import { dataMessages } from '@oas-ui/i18n/slices/data'
registerDefaultMessages(dataMessages)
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
