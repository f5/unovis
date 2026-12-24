import { afterEach, describe, expect, it, vi } from 'vitest'

// Core
import { ContainerCore } from '@/core/container'
import { setContainerRenderBudget } from '@/core/container/render-scheduler'
import { DEFAULT_CONTAINER_RENDER_BUDGET_MS } from '@/core/container/constants'
import { XYContainer } from '@/containers/xy-container'
import { XYContainerConfigInterface } from '@/containers/xy-container/config'
import { SingleContainer } from '@/containers/single-container'
import { Line } from '@/components/line'
import { Tooltip } from '@/components/tooltip'
import { Donut } from '@/components/donut'
import { Scatter } from '@/components/scatter'

// Styles
import * as s from './style'

type Datum = { x: number; y: number }
const data: Datum[] = [{ x: 0, y: 1 }, { x: 1, y: 2 }]
const nextFrame = (): Promise<void> => new Promise(resolve => requestAnimationFrame(() => resolve()))

describe('container resize observer (jsdom)', () => {
  let element: HTMLDivElement

  afterEach(() => {
    vi.unstubAllGlobals()
    element?.remove()
  })

  const renderLine = (): XYContainer<Datum> => {
    element = document.createElement('div')
    document.body.appendChild(element)
    const line = new Line<Datum>({ x: d => d.x, y: d => d.y })
    return new XYContainer(element, { components: [line] }, data)
  }

  it('renders and destroys without ResizeObserver', async () => {
    vi.stubGlobal('ResizeObserver', undefined)
    const container = renderLine()
    await nextFrame()

    expect(element.querySelector('path')).not.toBeNull()
    expect(() => container.destroy()).not.toThrow()
  })

  it('observes the container and disconnects on destroy', () => {
    const observe = vi.fn()
    const disconnect = vi.fn()
    vi.stubGlobal('ResizeObserver', class {
      observe = observe
      disconnect = disconnect
    })
    const container = renderLine()
    container.destroy()

    expect(observe).toHaveBeenCalledWith(element)
    expect(disconnect).toHaveBeenCalledTimes(1)
  })

  describe('container size', () => {
    // Renders a Line in a container with a mutable size and records every DOM size read
    const renderMeasurableLine = (config: Partial<XYContainerConfigInterface<Datum>> = {}): {
      container: XYContainer<Datum>;
      measureDom: ReturnType<typeof vi.fn>;
      resizeTo: (width: number, height: number) => void;
    } => {
      let size = { width: 640, height: 320 }
      const measureDom = vi.fn()
      element = document.createElement('div')
      Object.defineProperty(element, 'clientWidth', { get: () => { measureDom(); return size.width } })
      Object.defineProperty(element, 'clientHeight', { get: () => { measureDom(); return size.height } })
      document.body.appendChild(element)

      const line = new Line<Datum>({ x: d => d.x, y: d => d.y })
      const container = new XYContainer(element, { components: [line], ...config }, data)
      const resizeTo = (width: number, height: number): void => { size = { width, height } }
      return { container, measureDom, resizeTo }
    }

    it('measures the DOM once per render frame however many times the size is accessed', async () => {
      const { container, measureDom } = renderMeasurableLine()
      const rendered = container.render(0)
      measureDom.mockClear()

      await rendered

      expect(measureDom).toHaveBeenCalledTimes(2)
      container.destroy()
    })

    it('skips measuring the DOM when a render is requested', () => {
      const { container, measureDom } = renderMeasurableLine()
      measureDom.mockClear()

      const rendered = container.render(0)

      expect(measureDom).not.toHaveBeenCalled()
      container.destroy()
      return rendered
    })

    it('measures all containers scheduled for a frame before any of them renders', async () => {
      const events: string[] = []
      const createContainer = (name: string): XYContainer<Datum> => {
        const el = document.createElement('div')
        Object.defineProperty(el, 'clientWidth', { get: () => { events.push(`measure ${name}`); return 640 } })
        document.body.appendChild(el)
        const line = new Line<Datum>({ x: d => d.x, y: d => d.y })
        return new XYContainer(el, { components: [line], onRenderComplete: () => events.push(`render ${name}`) }, data)
      }
      // Without a frame budget, so that a slow render doesn't move the second container to the next frame
      setContainerRenderBudget(0)
      const [first, second] = [createContainer('first'), createContainer('second')]
      const rendered = Promise.all([first.render(0), second.render(0)])
      events.length = 0

      await rendered

      expect(events).toEqual(['measure first', 'measure second', 'render first', 'render second'])
      first.destroy()
      second.destroy()
      setContainerRenderBudget(DEFAULT_CONTAINER_RENDER_BUDGET_MS)
    })

    it('renders with the size the container has in the render frame', async () => {
      const onRenderComplete = vi.fn()
      const { container, resizeTo } = renderMeasurableLine({ onRenderComplete })
      const rendered = container.render(0)

      resizeTo(800, 400)
      await rendered

      expect(onRenderComplete).toHaveBeenLastCalledWith(expect.anything(), expect.anything(), expect.anything(), 800, 400, expect.any(Number), expect.any(Number))
      container.destroy()
    })

    it('reports the current size when accessed outside of a render frame', async () => {
      const { container, resizeTo } = renderMeasurableLine()
      await container.render(0)

      resizeTo(800, 400)

      expect([container.containerWidth, container.containerHeight]).toEqual([800, 400])
      container.destroy()
    })

    it('reports the laid-out SVG size when the configured size is relative', () => {
      const { container } = renderMeasurableLine({ width: '100%' })
      Object.defineProperty(container.element, 'clientWidth', { get: () => 900 })

      const width = container.containerWidth

      expect(width).toBe(900)
      container.destroy()
    })
  })
})

describe('Container styles (jsdom)', () => {
  it('prevents text selection on touch screens, keeping the XY container\'s own class', () => {
    const element = document.createElement('div')
    document.body.appendChild(element)
    const container = new XYContainer(element, { components: [] })
    const svg = container.svg.node() as SVGSVGElement

    expect(svg.classList).toContain(s.root)
    expect(svg.classList.length).toBe(2)

    // The style runtime inserts the rules through the CSSOM, so read them back from the sheet
    // (jsdom drops the properties it doesn't know, like `-webkit-touch-callout`)
    const css = [...document.querySelectorAll('style')]
      .flatMap(style => Array.from(style.sheet?.cssRules ?? [], rule => rule.cssText)).join('').replace(/\s/g, '')
    const touchRule = css.match(new RegExp(`@media\\(hover:none\\)and\\(pointer:coarse\\){\\.${s.root}{([^}]*)}}`))?.[1]
    expect(touchRule).toContain('-webkit-user-select:none')
    expect(touchRule).toContain('user-select:none')
    container.destroy()
  })

  describe('touch-action', () => {
    function renderAndGetTouchAction (container: ContainerCore): string {
      container.render(0)
      vi.advanceTimersToNextFrame()
      return (container.svg.node() as SVGSVGElement).style.touchAction
    }

    it('lets a touch drag move the Tooltip when it has triggers, unless `followTouchMove` is `false`', () => {
      vi.useFakeTimers()
      const element = document.createElement('div')
      document.body.appendChild(element)
      const tooltip = new Tooltip({ triggers: { [Scatter.selectors.point]: () => 'Point' } })
      const container = new XYContainer<number>(element, { components: [], tooltip }, [1, 2])
      expect(renderAndGetTouchAction(container)).toBe('pinch-zoom')

      tooltip.setConfig({ ...tooltip.config, followTouchMove: false })
      expect(renderAndGetTouchAction(container)).toBe('')

      // A Tooltip without triggers (e.g. the one that only displays the Crosshair's content) doesn't follow touches itself
      container.updateContainer({ components: [], tooltip: new Tooltip() })
      expect(renderAndGetTouchAction(container)).toBe('')

      container.destroy()
      vi.useRealTimers()
    })

    it('does the same in Single Container', () => {
      vi.useFakeTimers()
      const element = document.createElement('div')
      document.body.appendChild(element)
      const tooltip = new Tooltip({ triggers: { [Donut.selectors.segment]: () => 'Segment' } })
      const container = new SingleContainer<number[]>(element, { component: new Donut<number>({ value: d => d }), tooltip }, [1, 2])
      expect(renderAndGetTouchAction(container)).toBe('pinch-zoom')

      container.updateContainer({ component: container.config.component, tooltip: undefined })
      expect(renderAndGetTouchAction(container)).toBe('')

      container.destroy()
      vi.useRealTimers()
    })
  })
})

describe('XYContainer web fonts (jsdom)', () => {
  // Stubs `document.fonts` and returns a function that fires `loadingdone` with the given faces
  function stubFontSet (): (fontfaces: FontFace[]) => void {
    const listeners: ((event: FontFaceSetLoadEvent) => void)[] = []
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: { addEventListener: (_: string, l: (event: FontFaceSetLoadEvent) => void) => listeners.push(l), removeEventListener: vi.fn(), forEach: vi.fn() },
    })
    return fontfaces => listeners.forEach(l => l({ fontfaces } as unknown as FontFaceSetLoadEvent))
  }

  const renderLineWithFontSet = async (): Promise<{ container: XYContainer<Datum>; loadFonts: (fontfaces: FontFace[]) => void }> => {
    const loadFonts = stubFontSet()
    const el = document.createElement('div')
    document.body.appendChild(el)
    const container = new XYContainer(el, { components: [new Line<Datum>({ x: d => d.x, y: d => d.y })] }, data)
    await container.render(0)
    return { container, loadFonts }
  }

  afterEach(() => { delete (document as { fonts?: unknown }).fonts })

  it('skips re-rendering when the loaded font faces aren\'t used by the chart', async () => {
    const { container, loadFonts } = await renderLineWithFontSet()
    const render = vi.spyOn(container, 'render')

    loadFonts([{ family: 'Some Unused Font', weight: '400', style: 'normal' } as FontFace])

    expect(render).not.toHaveBeenCalled()
    container.destroy()
  })

  it('re-renders when the browser doesn\'t report which font faces were loaded', async () => {
    const { container, loadFonts } = await renderLineWithFontSet()
    const render = vi.spyOn(container, 'render')

    loadFonts([])

    expect(render).toHaveBeenCalledTimes(1)
    container.destroy()
  })
})
