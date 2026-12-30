import { expect, it, vi } from 'vitest'

// Core
import { StackedBar } from '@/components/stacked-bar'

// Types
import { ScaleDimension } from '@/types/scale'

type Datum = { x: number }

function countAccessorCalls (numPoints: number): number {
  const x = vi.fn((d: Datum) => d.x)
  const bar = new StackedBar<Datum>({ x, y: [() => 1, () => 2], duration: 0 })
  bar.setData(Array.from({ length: numPoints }, (_, i) => ({ x: i })))
  bar.setSize(500, 300, 500, 300)
  bar.setScaleDomain(ScaleDimension.X, [0, numPoints - 1])
  bar.setScaleRange(ScaleDimension.X, [0, 500])
  bar.setScaleDomain(ScaleDimension.Y, [0, 3])
  bar.setScaleRange(ScaleDimension.Y, [300, 0])
  expect(bar.bleed.top).toBe(0) // Reading `bleed` updates the visible data

  x.mockClear()
  bar.render(0)
  expect(bar.element.querySelectorAll('path').length).toBe(numPoints * 2)
  return x.mock.calls.length
}

it('reads the data a number of times proportional to its size on render', () => {
  expect(countAccessorCalls(200)).toBeLessThanOrEqual(countAccessorCalls(100) * 2)
})
