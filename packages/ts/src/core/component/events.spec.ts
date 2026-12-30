import { describe, expect, it, vi } from 'vitest'
import { select } from 'd3-selection'

// Core
import { ComponentCore } from '@/core/component'
import { ComponentConfigInterface } from '@/core/component/config'

class Dots extends ComponentCore<number[]> {
  _render (): void {
    select(this.element as SVGGElement)
      .selectAll<SVGCircleElement, number>('.dot')
      .data(this.datamodel.data ?? [])
      .join('circle')
      .attr('class', 'dot')
  }
}

function setUp (): { dots: Dots; onClick: ReturnType<typeof vi.fn> } {
  const onClick = vi.fn()
  const dots = new Dots()
  dots.setConfig({ duration: 0, events: { dot: { click: onClick } } } as ComponentConfigInterface)
  return { dots, onClick }
}

function renderData (dots: Dots, data: number[]): void {
  dots.setData(data)
  dots.render()
}

function clickLastDot (dots: Dots): void {
  dots.element.querySelector('.dot:last-child').dispatchEvent(new MouseEvent('click'))
}

describe('Component events', () => {
  it('call the handler right after the first render', () => {
    const { dots, onClick } = setUp()
    renderData(dots, [1])

    clickLastDot(dots)

    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('call the handler when the data arrives right after an empty render', () => {
    const { dots, onClick } = setUp()
    renderData(dots, [])
    renderData(dots, [1])

    clickLastDot(dots)

    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('call the handler for an element added by a quick re-render', () => {
    const { dots, onClick } = setUp()
    renderData(dots, [1])
    renderData(dots, [1, 2])

    clickLastDot(dots)

    expect(onClick).toHaveBeenCalledTimes(1)
  })
})
