import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { Axis } from '@/components/axis'
import { AxisType } from '@/components/axis/types'
import { Plotband } from '@/components/plotband'
import { PlotbandLabelPosition } from '@/components/plotband/types'
import { XYContainer } from '@/containers/xy-container'
import { Position } from '@/types/position'
import * as textMeasure from '@/utils/text-measure'
import { Plotline } from './index'
import { PlotlineLabelPosition } from './types'

describe.each(['line', 'band'] as const)('Plot%s label overflow', (kind) => {
  let host: HTMLDivElement
  let chart: XYContainer<unknown>

  beforeEach(() => {
    vi.spyOn(textMeasure, 'getPreciseStringLengthPx').mockReturnValue(30)
    host = document.createElement('div')
    document.body.append(host)
  })

  afterEach(() => {
    chart?.destroy()
    host.remove()
    vi.restoreAllMocks()
  })

  it('honors an outward offset in a free margin and keeps the geometry clipped', async () => {
    const config = { axis: AxisType.X, labelText: 'Today', labelOffsetY: -24 }
    const mark = kind === 'line'
      ? new Plotline({ ...config, value: 5, labelPosition: PlotlineLabelPosition.Top })
      : new Plotband({ ...config, from: 4, to: 6, labelPosition: PlotbandLabelPosition.TopOutside })
    const geometry = mark instanceof Plotline ? mark.plotline.node() : mark.plotband.node()
    const containerConfig = { components: [mark], width: 400, height: 200, xDomain: [0, 10] }
    chart = new XYContainer(host, containerConfig)

    await chart.render(0)
    expect(mark.labelGroup.attr('transform')).toBe('translate(200,0) rotate(0)')

    chart.updateContainer({ ...containerConfig, margin: { top: 32 } }, true)
    await chart.render(0)
    expect(mark.labelGroup.attr('transform')).toBe('translate(200,-24) rotate(0)')
    const clipSelector = '[style*="clip-path"], [clip-path]'
    const clippedGeometry = geometry.closest<SVGElement>(clipSelector)
    expect(clippedGeometry?.getAttribute('clip-path') ?? clippedGeometry?.style.clipPath).toMatch(/^url\(/)
    expect(mark.labelGroup.node().closest(clipSelector)).toBeNull()

    chart.updateContainer({ ...containerConfig, margin: { top: 16 } }, true)
    await chart.render(0)
    expect(mark.labelGroup.attr('transform')).toBe('translate(200,-16) rotate(0)')

    chart.updateContainer(containerConfig, true)
    await chart.render(0)
    expect(mark.labelGroup.attr('transform')).toBe('translate(200,0) rotate(0)')

    chart.updateContainer({
      ...containerConfig,
      autoMargin: false,
      margin: { top: 32 },
      xAxis: new Axis({ position: Position.Top }),
    }, true)
    await chart.render(0)
    expect(mark.labelGroup.attr('transform')).toBe('translate(200,0) rotate(0)')

    vi.mocked(textMeasure.getPreciseStringLengthPx).mockReturnValue(450)
    chart.updateContainer({ ...containerConfig, margin: { top: 32 } }, true)
    await chart.render(0)
    expect(mark.labelGroup.attr('transform')).toBe('translate(225,0) rotate(0)')
    expect(mark.labelGroup.node().closest(clipSelector)).toBe(mark.element)
  })

  it('preserves the label gap at the right edge while using a top margin', async () => {
    const config = { axis: AxisType.X, labelText: 'Today', labelOffsetY: -24 }
    const mark = kind === 'line'
      ? new Plotline({ ...config, value: 9.75, labelPosition: PlotlineLabelPosition.TopRight })
      : new Plotband({ ...config, from: 9, to: 9.75, labelPosition: PlotbandLabelPosition.TopRightOutside })
    chart = new XYContainer(host, {
      components: [mark],
      width: 400,
      height: 200,
      xDomain: [0, 10],
      margin: { top: 32 },
    })

    await chart.render(0)
    const geometryRight = mark instanceof Plotline
      ? Number(mark.plotline.attr('x1'))
      : Number(mark.plotband.attr('x')) + Number(mark.plotband.attr('width'))
    const labelTransform = mark.labelGroup.attr('transform')
    const labelX = Number(labelTransform.replace(/^translate\(([^,]+),.*$/, '$1'))
    expect(labelTransform).toMatch(/,-24\) rotate\(0\)$/)
    expect(mark.label.attr('text-anchor')).toBe('start')
    expect(labelX - geometryRight).toBeCloseTo(14)
  })
})
