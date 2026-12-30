import { describe, expect, it, vi } from 'vitest'

// Core
import { StackedBar } from '@/components/stacked-bar'

// Types
import { ScaleDimension } from '@/types/scale'

type Datum = { x: number }

function renderBars (numPoints: number): { numBars: number; numAccessorCalls: number } {
  const x = vi.fn((d: Datum) => d.x)
  const bar = new StackedBar<Datum>({ x, y: [() => 1, () => 2], duration: 0 })
  bar.setData(Array.from({ length: numPoints }, (_, i) => ({ x: i })))
  bar.setScaleDomain(ScaleDimension.X, [0, numPoints - 1])
  Reflect.get(bar, 'bleed') // The containers read `bleed` before rendering, which updates the visible data

  x.mockClear()
  bar.render()

  return {
    numBars: bar.element.querySelectorAll(`.${StackedBar.selectors.bar}`).length,
    numAccessorCalls: x.mock.calls.length,
  }
}

describe('StackedBar', () => {
  it('at most doubles the `x` accessor calls when the number of points doubles', () => {
    const small = renderBars(100)
    const large = renderBars(200)

    expect([small.numBars, large.numBars]).toEqual([200, 400])
    expect(large.numAccessorCalls).toBeLessThanOrEqual(small.numAccessorCalls * 2)
  })
})
