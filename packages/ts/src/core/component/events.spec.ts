import { afterEach, describe, expect, it, vi } from 'vitest'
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

function setUp (onClick: () => void): Dots {
  const dots = new Dots()
  dots.setConfig({ duration: 0, events: { dot: { click: onClick } } } as ComponentConfigInterface)
  return dots
}

const clickLastDot = (dots: Dots): void => {
  const nodes = dots.element.querySelectorAll('.dot')
  nodes[nodes.length - 1].dispatchEvent(new MouseEvent('click'))
}

describe('Component events', () => {
  afterEach(() => { vi.restoreAllMocks() })

  it('reach the handler right after the first render', () => {
    const onClick = vi.fn()
    const dots = setUp(onClick)
    dots.setData([1])
    dots.render()
    clickLastDot(dots)

    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('reach the handler right after the data arrives, when the first render was empty', () => {
    const onClick = vi.fn()
    const dots = setUp(onClick)
    dots.render()
    dots.setData([1])
    dots.render()
    clickLastDot(dots)

    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('reach the handler of elements added by a quick re-render', () => {
    const onClick = vi.fn()
    const dots = setUp(onClick)
    dots.setData([1])
    dots.render()
    dots.setData([1, 2])
    dots.render()
    clickLastDot(dots)

    expect(onClick).toHaveBeenCalledTimes(1)
  })
})
