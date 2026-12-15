import { select, Selection } from 'd3-selection'

// Core
import { ComponentCore } from '@/core/component'

// Types
import { Sizing } from '@/types/component'
import { Spacing } from '@/types/spacing'

// Utils
import { isEqual, clamp, mergeByReference } from '@/utils/data'
import { getPixelValue } from '@/utils/misc'

// Config
import { ContainerDefaultConfig, ContainerConfigInterface } from './config'

// Styles
import * as s from './style'

export class ContainerCore {
  public svg: Selection<SVGSVGElement, unknown, null, undefined>
  public element: SVGSVGElement
  public prevConfig: ContainerConfigInterface
  public config: ContainerConfigInterface

  protected _defaultConfig: ContainerConfigInterface = ContainerDefaultConfig
  protected _container: HTMLElement
  protected _renderAnimationFrameId: number
  protected _isFirstRender = true
  protected _resizeObserver: ResizeObserver | undefined
  protected _resizeObserverAnimationFrameId: number
  protected _svgDefs: Selection<SVGDefsElement, unknown, null, undefined>
  protected _svgDefsExternal: Selection<SVGDefsElement, unknown, null, undefined>
  private _containerSize: { width: number; height: number }
  private _batchedContainerSize: { width: number; height: number } | null = null
  private _frameContainerSize: { width: number; height: number } | null = null
  private _fitSvgToContainer = false
  private _renderPromise: Promise<void> | null = null
  private _renderPromiseResolve: (() => void) | null = null

  // eslint-disable-next-line @typescript-eslint/naming-convention
  static DEFAULT_CONTAINER_HEIGHT = 300

  // Containers waiting for a render frame, measured together before any of them renders
  private static _scheduledContainers = new Set<ContainerCore>()
  private static _measuredFrameTime: number | undefined

  constructor (element: HTMLElement) {
    this._renderAnimationFrameId = null
    this._container = element

    // Setting `role` attribute to `image` to make the container accessible
    const container = select(this._container)
    container.attr('role', 'figure')

    // Create SVG element for visualizations
    this.svg = container.append('svg')
      .classed(s.root, true)
      // We set `display` to `block` because inline elements have an invisible
      //   inline space that adds 4px to the height of the container
      .style('display', 'block')
      .attr('xmlns', 'http://www.w3.org/2000/svg')
      .attr('height', ContainerCore.DEFAULT_CONTAINER_HEIGHT) // Overriding default SVG height of 150
      .attr('aria-hidden', true)

    this._svgDefs = this.svg.append('defs')
    this._svgDefsExternal = this.svg.append('defs')
    this.element = this.svg.node()
  }

  public updateContainer<T extends ContainerConfigInterface> (config: T): void {
    // eslint-disable-next-line @typescript-eslint/naming-convention
    this.prevConfig = this.config
    this.config = mergeByReference(this._defaultConfig, config)

    // Add `svgDefs` if provided in the config
    if (config?.svgDefs !== this.prevConfig?.svgDefs) {
      this._svgDefsExternal.selectAll('*').remove()
      this._svgDefsExternal.html(config.svgDefs)
    }
  }

  // The `_preRender` step should be used to perform some actions before rendering.
  // For example, calculating scales, setting component sizes, etc ...
  // eslint-disable-next-line @typescript-eslint/no-empty-function
  protected _preRender (): void {}

  /** Propagates the container's size, margin, and color function to the provided components.
   * Containers call this during `_preRender` */
  protected _propagateSizeAndStyleToComponents (components: (ComponentCore<unknown> | undefined)[], margin: Spacing): void {
    for (const c of components) {
      if (!c) continue
      c.setSize(this.width, this.height, this.containerWidth, this.containerHeight)
      c.setContainerMargin(margin)
      c.setColorFunction(this.config.colorFunction)
    }
  }

  // The `_render` step should be used to perform the actual rendering
  protected _render (duration?: number): void {
    const { config } = this

    // Apply the `aria-label` attribute
    select(this._container)
      .attr('aria-label', config.ariaLabel)

    this._isFirstRender = false
  }

  // Warning: Some Containers (i.e. Single Container) may override this method, so if you introduce any changes here,
  // make sure to check that other containers didn't break after them.
  public render (duration = this.config.duration): Promise<void> {
    this._setSvgSize()
    return this._scheduleRender(duration, true)
  }

  /** Sets the configured SVG size and, when provided, falls back to the measured container size.
   * We set the configured size in `render()` instead of `_render()`, because the size values in pixels will become
   * available only in the next animation when being accessed via `element.clientWidth` and `element.clientHeight`,
   * and we rely on those values when setting width and size of the components. The measured size is set in the
   * render frame (see `_scheduleRender`) to avoid reading the layout right after other charts have updated the DOM */
  protected _setSvgSize (measuredSize?: { width: number; height: number }): void {
    const { width, height } = this.config
    // Setting an attribute invalidates the layout even when its value doesn't change, so we skip unchanged values
    const setAttr = (name: string, value: number | string): void => {
      if (this.svg.attr(name) !== String(value)) this.svg.attr(name, value)
    }
    if (width || measuredSize) setAttr('width', width || measuredSize.width)
    if (height || measuredSize) setAttr('height', height || measuredSize.height)
  }

  /** Sets up the resize observer and schedules `_preRender` + `_render` in the next animation frame.
   * When `fitSvgToContainer` is `true`, the SVG gets the measured container size in that frame.
   * Returns a promise that resolves once the scheduled render has completed */
  protected _scheduleRender (duration?: number, fitSvgToContainer = false): Promise<void> {
    // Set up Resize Observer. We do it here (and not in the constructor) to capture container size change
    // if it happened in the next animation frame after the initial `render` was called.
    if (!this._resizeObserver) this._setUpResizeObserver()

    // Schedule the actual rendering in the next frame. Multiple `render()` calls within
    // one frame are batched and share a single completion promise
    cancelAnimationFrame(this._renderAnimationFrameId)
    if (!this._renderPromise) {
      this._renderPromise = new Promise(resolve => { this._renderPromiseResolve = resolve })
    }

    this._fitSvgToContainer = fitSvgToContainer
    ContainerCore._scheduledContainers.add(this)
    this._renderAnimationFrameId = requestAnimationFrame(time => {
      // The size getters are accessed many times during rendering, and reading the DOM after it has been updated
      // forces a synchronous layout. So the first container rendering in a frame measures all the scheduled ones
      // before any of them updates the DOM, and each container then uses its measurement for the whole frame
      if (time !== ContainerCore._measuredFrameTime) ContainerCore._measureScheduledContainers(time)
      const batchedContainerSize = this._batchedContainerSize
      this._batchedContainerSize = null
      this._frameContainerSize = batchedContainerSize ?? this._measureContainerSize()
      if (!batchedContainerSize && this._fitSvgToContainer) this._setSvgSize(this._frameContainerSize)
      try {
        this._preRender()
        this._render(duration)
      } finally {
        this._frameContainerSize = null
      }
      this._resolveRenderPromise()
    })

    return this._renderPromise
  }

  private _resolveRenderPromise (): void {
    this._renderPromiseResolve?.()
    this._renderPromise = null
    this._renderPromiseResolve = null
  }

  get containerWidth (): number {
    return (this._frameContainerSize ?? this._measureContainerSize()).width
  }

  get containerHeight (): number {
    return (this._frameContainerSize ?? this._measureContainerSize()).height
  }

  private static _measureScheduledContainers (time: number): void {
    ContainerCore._measuredFrameTime = time
    const containers = Array.from(ContainerCore._scheduledContainers)
    ContainerCore._scheduledContainers.clear()

    for (const container of containers) {
      container._batchedContainerSize = container._measureContainerSize()
    }

    // Updating the SVG sizes only after all the measurements, so that reads and writes don't interleave
    for (const container of containers) {
      if (container._fitSvgToContainer) container._setSvgSize(container._batchedContainerSize)
    }
  }

  private _measureContainerSize (): { width: number; height: number } {
    const { config } = this
    // Falling back to the configured value when `clientWidth` is 0 (e.g. detached
    // containers or non-layouting environments like jsdom / SSR)
    const width = config.width
      ? (this.element.clientWidth || getPixelValue(config.width) || 0)
      : (this._container.clientWidth || this._container.getBoundingClientRect().width)
    const height = config.height
      ? (this.element.clientHeight || getPixelValue(config.height) || 0)
      : (this._container.clientHeight || this._container.getBoundingClientRect().height || ContainerCore.DEFAULT_CONTAINER_HEIGHT)
    return { width, height }
  }

  get width (): number {
    return clamp(this.containerWidth - this.config.margin.left - this.config.margin.right, 0, Number.POSITIVE_INFINITY)
  }

  get height (): number {
    return clamp(this.containerHeight - this.config.margin.top - this.config.margin.bottom, 0, Number.POSITIVE_INFINITY)
  }

  protected _removeAllChildren (): void {
    while (this.element.firstChild) {
      this.element.removeChild(this.element.firstChild)
    }
  }

  /** Reconciles the direct children of the container's SVG element with the provided list:
   * only inserts / moves elements that are missing or out of order and removes the ones
   * that are no longer present. Unlike a full detach + re-append, this doesn't interrupt
   * CSS transitions or reset the internal state of unaffected elements */
  protected _reconcileChildren (desiredChildren: (Element | null | undefined)[]): void {
    const desired = desiredChildren.filter(Boolean)
    const desiredSet = new Set(desired)

    // Remove the children that are no longer present
    let child = this.element.firstChild
    while (child) {
      const next = child.nextSibling
      if (!desiredSet.has(child as Element)) this.element.removeChild(child)
      child = next
    }

    // Insert or move elements only when their current position doesn't match the desired one
    let cursor = this.element.firstChild
    for (const el of desired) {
      if (el === cursor) {
        cursor = cursor.nextSibling
      } else {
        this.element.insertBefore(el, cursor)
      }
    }
  }

  /** Sizing mode that is actually applied. Containers can override it if they don't support some of the modes */
  protected _getEffectiveSizing (): Sizing | string {
    return this.config.sizing
  }

  protected _onResize (): void {
    const sizing = this._getEffectiveSizing()
    const redrawOnResize = sizing === Sizing.Fit || sizing === Sizing.FitWidth
    if (redrawOnResize) this.render(0)
  }

  protected _setUpResizeObserver (): void {
    // Environments without ResizeObserver (e.g. jsdom) render without resizing
    if (this._resizeObserver || !globalThis.ResizeObserver) return

    const containerRect = this._container.getBoundingClientRect()
    this._containerSize = { width: containerRect.width, height: containerRect.height }

    this._resizeObserver = new ResizeObserver((entries, observer) => {
      // Using request animation frame to avoid multiple resize events when scrollbars appear/disappear
      // See more: https://developer.mozilla.org/en-US/docs/Web/API/ResizeObserver#observation_errors
      cancelAnimationFrame(this._resizeObserverAnimationFrameId)
      this._resizeObserverAnimationFrameId = requestAnimationFrame(() => {
        const resizedContainerRect = this._container.getBoundingClientRect()
        const resizedContainerSize = { width: resizedContainerRect.width, height: resizedContainerRect.height }
        const hasSizeChanged = !isEqual(this._containerSize, resizedContainerSize)
        // Do resize only if element is attached to the DOM
        // will come in useful when some ancestor of container becomes detached
        if (hasSizeChanged && resizedContainerSize.width && resizedContainerSize.height) {
          this._containerSize = resizedContainerSize
          this._onResize()
        }
      })
    })
    this._resizeObserver.observe(this._container)
  }

  public destroy (): void {
    cancelAnimationFrame(this._renderAnimationFrameId)
    cancelAnimationFrame(this._resizeObserverAnimationFrameId)
    this._resizeObserver?.disconnect()
    ContainerCore._scheduledContainers.delete(this)
    this.svg.remove()

    // Resolve the pending render promise (if any) so awaiting callers don't hang forever
    this._resolveRenderPromise()
  }
}
