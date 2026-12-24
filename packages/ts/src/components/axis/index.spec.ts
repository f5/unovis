import { describe, expect, it } from 'vitest'

import { XYContainer } from '@/containers/xy-container'
import { Axis } from '@/components/axis'
import { Line } from '@/components/line'
import { AxisConfigInterface } from '@/components/axis/config'

type Datum = { x: number; y: number }
type XYContainerInternals = { _preRender: () => void; _render: (duration?: number) => void }

const data: Datum[] = [{ x: 0, y: 10 }, { x: 5, y: 40 }, { x: 10, y: 25 }]

/** Renders a chart with the axis. jsdom has no `getBBox`, so the chart only renders when the axis size is computed without it */
function renderAxis (config: AxisConfigInterface<Datum>): Axis<Datum> {
  const axis = new Axis<Datum>(config)
  const container = new XYContainer<Datum>(document.createElement('div'), {
    components: [new Line<Datum>({ x: d => d.x, y: d => d.y })],
    [config.type === 'y' ? 'yAxis' : 'xAxis']: axis,
    width: 600,
    height: 300,
    duration: 0,
  }, data) as unknown as XYContainerInternals

  container._preRender()
  container._render(0)
  return axis
}

describe('Axis (jsdom)', () => {
  it('makes room for the tick labels without measuring the DOM', () => {
    const axis = renderAxis({ type: 'x' })

    expect(axis.getRequiredMargin().bottom).toBeGreaterThan(0)
  })

  it('makes room for the label next to the tick labels', () => {
    const withoutLabel = renderAxis({ type: 'y' }).getRequiredMargin().left
    const withLabel = renderAxis({ type: 'y', label: 'Revenue' }).getRequiredMargin().left

    expect(withLabel).toBeGreaterThan(withoutLabel)
  })

  it('renders the label next to the axis', () => {
    const axis = renderAxis({ type: 'x', label: 'Time' })

    expect(axis.g.select('text[transform]').text()).toBe('Time')
  })
})
