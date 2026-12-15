import { css } from '@/styles/css'
import { extent, merge as mergeArrays } from 'd3-array'
import { Selection } from 'd3-selection'

// Global CSS variables (side effects import)
import '@/styles/index'

// Core
import { ContainerCore } from '@/core/container'
import { XYComponentCore } from '@/core/xy-component'
import { XYComponentConfigInterface } from '@/core/xy-component/config'

// Components
import type { Tooltip } from '@/components/tooltip'
import { CrosshairDefaultConfig } from '@/components/crosshair/config'

// Data Model
import { CoreDataModel } from '@/data-models/core'

// Types
import { Spacing } from '@/types/spacing'
import { AxisType } from '@/components/axis/types'
import { ScaleDimension } from '@/types/scale-dimension'
import { Direction } from '@/types/direction'
import { Position } from '@/types/position'

// Utils
import { clamp, clean, flatten, isFunction } from '@/utils/data'
import { guid } from '@/utils/misc'
import { isFontFaceUsedBy } from '@/utils/text-measure'

// Config
import { XYContainerDefaultConfig, XYContainerConfigInterface } from './config'

/** Configuration of any XY component. All fields are optional because `updateComponents` merges partial updates.
 * Concrete component config interfaces (e.g. `LineConfigInterface`) extend the base one,
 * so they can all be passed where this type is expected */
export type XYConfigInterface<Datum> = Partial<XYComponentConfigInterface<Datum>>

export class XYContainer<Datum> extends ContainerCore {
  protected _defaultConfig = XYContainerDefaultConfig as XYContainerConfigInterface<Datum>
  protected declare _svgDefs: Selection<SVGDefsElement, unknown, null, undefined>
  public datamodel: CoreDataModel<Datum[]> = new CoreDataModel()
  public config: XYContainerConfigInterface<Datum> = this._defaultConfig
  private _clipPath: Selection<SVGClipPathElement, unknown, null, undefined>
  private _clipPathId = guid()
  private _axisMargin: Spacing = { top: 0, bottom: 0, left: 0, right: 0 }
  private _componentsBleed: Spacing = { top: 0, bottom: 0, left: 0, right: 0 }
  private _firstRender = true
  private _defaultTooltip: Tooltip | undefined
  // Tick labels change size when a web font loads, so we re-render to recalculate the margins.
  // Font faces that the chart's text doesn't use (e.g. a bolder weight loaded for a tooltip) can't change them
  private _onFontsLoaded = (event?: Event): void => {
    if (this._firstRender) return
    const fontfaces = (event as FontFaceSetLoadEvent | undefined)?.fontfaces
    if (!fontfaces?.length || isFontFaceUsedBy(this.element, fontfaces)) this.render()
  }

  constructor (element: HTMLElement, config?: XYContainerConfigInterface<Datum>, data?: Datum[]) {
    super(element)

    this._clipPath = this.svg.append('clipPath')
      .attr('id', this._clipPathId)
    this._clipPath.append('rect')

    // When the base tag is specified on the HTML head,
    //  Safari fails to find the corresponding filter URL.
    //  We have to provide tull url in order to fix that
    const highlightFilterId = 'saturate'
    const baseUrl = window.location.href.replace(window.location.hash, '')
    this.svg.classed(css`
      --highlight-filter-id: url(${baseUrl}#${highlightFilterId}); // defining a css variable
    `, true)

    this._svgDefs.append('filter')
      .attr('id', highlightFilterId)
      .attr('filterUnits', 'objectBoundingBox')
      .html('<feColorMatrix type="saturate" in="SourceGraphic" values="1.35"/>')

    if (config) {
      this.updateContainer(config, true)
    }

    if (data) {
      this.setData(data, true)
    }

    // Render if there are axes or components with data
    if (
      this.config.xAxis ||
      this.config.yAxis ||
      this.components?.some(c => c.datamodel.data)
    ) {
      this.render()
    }

    document.fonts?.addEventListener('loadingdone', this._onFontsLoaded)
  }

  get components (): XYComponentCore<Datum>[] {
    return this.config.components
  }

  // Overriding ContainerCore default get width method to work with axis auto margin
  get width (): number {
    const margin = this._getMargin()
    return clamp(this.containerWidth - margin.left - margin.right, 0, Number.POSITIVE_INFINITY)
  }

  // Overriding ContainerCore default get height method to work with axis auto margin
  get height (): number {
    const margin = this._getMargin()

    return clamp(this.containerHeight - margin.top - margin.bottom, 0, Number.POSITIVE_INFINITY)
  }

  public setData (data: Datum[], preventRender?: boolean): void {
    const { components, config } = this
    if (!data) return

    const hasDataUpdated = this.datamodel.data !== data
    this.datamodel.data = data

    // Components that already hold this exact data instance are skipped: this makes
    // re-running `setData` from `updateContainer` cheap when only new components need the data
    components.forEach((c) => {
      if (c.datamodel.data !== data) c.setData(data)
    })

    if (config.crosshair && config.crosshair.datamodel.data !== data) config.crosshair.setData(data)
    if (config.xAxis && config.xAxis.datamodel.data !== data) config.xAxis.setData(data)
    if (config.yAxis && config.yAxis.datamodel.data !== data) config.yAxis.setData(data)

    // Hide tooltip and crosshair if the data has changed
    // Important: We still want to do `setData` for the components above even if the data hasn't changed
    // because calling `updateContainer` may add new components and we need to pass them the data
    if (hasDataUpdated) {
      config.tooltip?.hide()
      // Before the first render there's nothing to hide, and `hide()` would render the crosshair before it gets the fallback accessors
      if (!this._firstRender) config.crosshair?.hide()
    }

    if (!preventRender) this.render()
  }

  public updateContainer (containerConfig: XYContainerConfigInterface<Datum>, preventRender?: boolean): void {
    super.updateContainer(containerConfig)

    const crosshair = containerConfig.crosshair
    const providedTooltip = containerConfig.tooltip === this._defaultTooltip ? undefined : containerConfig.tooltip
    const needsDefaultTooltip = !providedTooltip && !crosshair?.config.tooltip &&
      crosshair?.config.template && crosshair.config.template !== CrosshairDefaultConfig.template
    if (needsDefaultTooltip) {
      this._defaultTooltip ??= crosshair.createTooltip()
    } else {
      this._defaultTooltip?.destroy()
      this._defaultTooltip = undefined
    }
    this.config.tooltip = providedTooltip ?? this._defaultTooltip

    // If there were any new components added we need to pass them data
    this.setData(this.datamodel.data, true)

    // Set up the axes
    if (containerConfig.xAxis) this.config.xAxis.config.type = AxisType.X
    if (containerConfig.yAxis) this.config.yAxis.config.type = AxisType.Y

    // Set up the tooltip
    const tooltip = this.config.tooltip
    if (tooltip) {
      if (!tooltip.hasContainer()) tooltip.setContainer(this._container)
      tooltip.setComponents(this.components)
    }

    // Set up the crosshair
    if (crosshair) {
      crosshair.setContainer(this.svg)
      crosshair.tooltip = tooltip
    }

    // Sync the SVG children (clipping path, defs, axes, components, crosshair and annotations)
    // with the updated configuration, touching only the elements that changed.
    // The clipping path and defs go first: Safari lays out SVG children in document order, so an element placed
    // before its <clipPath> caches bounds from the clip rect's previous (initially empty) size and isn't painted with `duration: 0`
    this._reconcileChildren([
      this._clipPath.node(),
      this._svgDefs.node(),
      this._svgDefsExternal.node(),
      containerConfig.xAxis?.element,
      containerConfig.yAxis?.element,
      ...this.components.map(c => c.element),
      crosshair?.element,
      containerConfig.annotations?.element,
    ])

    // Rendering
    if (!preventRender) this.render()
  }

  public updateComponents<C extends XYConfigInterface<Datum>> (componentConfigs: C[], preventRender?: boolean): void {
    // Configs are matched to components by array index
    if (componentConfigs && componentConfigs.length !== this.components.length) {
      console.warn('Unovis | XY Container: The number of provided component configs doesn\'t match the number of components. Configs are matched to components by index, so some components won\'t be updated')
    }

    this.components.forEach((c, i) => {
      const componentConfig = componentConfigs[i]
      if (componentConfig) {
        c.setConfig(componentConfigs[i])
      }
    })

    // The scales will be updated in `_preRender` during the scheduled render
    if (!preventRender) this.render()
  }

  public update<C extends XYConfigInterface<Datum>> (containerConfig: XYContainerConfigInterface<Datum>, componentConfigs?: C[], data?: Datum[]): void {
    if (data) this.datamodel.data = data // Just updating the data model because the `updateContainer` method has the `setData` step inside
    if (containerConfig) this.updateContainer(containerConfig, true)
    if (componentConfigs) this.updateComponents(componentConfigs, true)
    this.render()
  }

  protected _preRender (): void {
    const { config } = this
    super._preRender()

    // Set the scales and update their domains once per render cycle
    // (the domains depend only on the data and the configuration, not on the sizing steps below)
    const scaledComponents = clean([...this.components, config.xAxis, config.yAxis, config.crosshair])
    this._setScales(...scaledComponents)
    this._updateScalesDomain(...scaledComponents)

    // Calculate extra margin required to fit the axes
    if (config.autoMargin) {
      this._setAutoMargin()
    }

    // Pass size, margin, and the color function to the components
    const components = clean([...this.components, config.xAxis, config.yAxis, config.crosshair, config.annotations])
    this._propagateSizeAndStyleToComponents(components, this._getMargin())

    // Update the scale ranges to the final size and margin
    this._updateScalesRange(...scaledComponents)
  }

  protected _render (customDuration?: number): void {
    const { config } = this
    super._render()

    // Get chart total margin after auto margin calculations
    const margin = this._getMargin()

    // Only use explicitly reserved margin on sides without an axis.
    const xAxisPosition = config.xAxis?.getPosition()
    const yAxisPosition = config.yAxis?.getPosition()
    const plotLabelMargin: Spacing = {
      top: xAxisPosition === Position.Top ? 0 : Math.max(0, config.margin?.top ?? 0),
      bottom: xAxisPosition === Position.Bottom ? 0 : Math.max(0, config.margin?.bottom ?? 0),
      left: yAxisPosition === Position.Left ? 0 : Math.max(0, config.margin?.left ?? 0),
      right: yAxisPosition === Position.Right ? 0 : Math.max(0, config.margin?.right ?? 0),
    }

    // Render components
    for (const c of this.components) {
      c.g.attr('transform', `translate(${margin.left},${margin.top})`)
      c.setPlotLabelMargin(plotLabelMargin)
      c.setClipPath(c.clippable ? `url(#${this._clipPathId})` : null)
      c.render(customDuration)
    }

    this._renderAxes(this._firstRender ? 0 : customDuration)

    // Clip Rect
    // Extending the clipping path to allow small overflow (e.g. Line will looks better that way when it touches the edges)
    const clipPathExtension = config.clipPathExtend
    this._clipPath.select('rect')
      .attr('x', -clipPathExtension)
      .attr('y', -clipPathExtension)
      .attr('width', this.width + 2 * clipPathExtension)
      .attr('height', this.height + 2 * clipPathExtension)

    // Tooltip
    config.tooltip?.update() // Re-bind events

    // Crosshair
    const crosshair = config.crosshair
    // Let a touch drag move the Tooltip or the Crosshair instead of scrolling the page (see their `followTouchMove` options)
    const followTouchMove = crosshair?.config.followTouchMove || config.tooltip?.followsTouchMove()
    this.svg.style('touch-action', followTouchMove ? 'pinch-zoom' : null)
    if (crosshair) {
      const nonStackedComponents = this.components.filter(c => !c.stacked)
      const stackedComponents = this.components.filter(c => c.stacked)
      // Pass accessors
      const yAccessors = nonStackedComponents.map(c => c.config.y)
      const yStackedAccessors = stackedComponents.map(c => c.config.y)
      const baselineAccessor = this.components.map(c => c.getBaselineAccessor()).find(Boolean)

      // Setting up fallback accessors for the crosshair to be used if they are not configured explicitly
      crosshair.accessors = {
        x: this.components[0]?.config.x,
        y: flatten(yAccessors),
        yStacked: flatten(yStackedAccessors),
        baseline: baselineAccessor,
      }

      // One color key per `y` accessor, in the order of the Crosshair circles: stacked first, then regular
      const colorKeys = [...stackedComponents, ...nonStackedComponents]
        .flatMap(c => flatten([c.config.y]).map((_, i) => c.config.colorKeys?.[i]))

      crosshair.colorKeys = colorKeys
      // The crosshair is not clipped, so its circles can overflow into the container margins
      // on the sides where it doesn't request bleed (see `Crosshair.bleed`)
      crosshair.g.attr('transform', `translate(${margin.left},${margin.top})`)
      crosshair.render()
    }

    config.annotations?.g.attr('transform', `translate(${margin.left},${margin.top})`)
    config.annotations?.render()

    this._firstRender = false
    config.onRenderComplete?.(this.svg.node(), margin, this._componentsBleed, this.containerWidth, this.containerHeight, this.width, this.height)
  }

  private _setScales<T extends XYComponentCore<Datum>> (...components: T[]): void {
    const { config } = this
    if (!components) return

    // Set the X and Y scales
    if (config.xScale) components.forEach(c => c.setScale(ScaleDimension.X, config.xScale))
    if (config.yScale) components.forEach(c => c.setScale(ScaleDimension.Y, config.yScale))
  }

  private _updateScalesDomain<T extends XYComponentCore<Datum>> (...components: T[]): void {
    const { config } = this
    if (!components) return

    const componentsWithDomain = components.filter(c => !c.config.excludeFromDomainCalculation)

    // Loop over all the dimensions
    Object.values(ScaleDimension).forEach((dimension: ScaleDimension) => {
      const [min, max] = extent(
        mergeArrays(
          componentsWithDomain.map(c => c.getDataExtent(dimension, config.scaleByDomain))
        ) as number[]
      ) // Components with undefined dimension accessors will return [undefined, undefined] but d3.extent will take care of that

      const configuredDomain = dimension === ScaleDimension.Y ? config.yDomain : config.xDomain
      const configuredDomainMinConstraint = dimension === ScaleDimension.Y ? config.yDomainMinConstraint : config.xDomainMinConstraint
      const configuredDomainMaxConstraint = dimension === ScaleDimension.Y ? config.yDomainMaxConstraint : config.xDomainMaxConstraint
      const domainMin = configuredDomain?.[0] ?? min ?? 0
      const domainMax = configuredDomain?.[1] ?? max ?? 1
      const domain = [
        clamp(domainMin, configuredDomainMinConstraint?.[0] ?? Number.NEGATIVE_INFINITY, configuredDomainMinConstraint?.[1] ?? Number.POSITIVE_INFINITY),
        clamp(domainMax, configuredDomainMaxConstraint?.[0] ?? Number.NEGATIVE_INFINITY, configuredDomainMaxConstraint?.[1] ?? Number.POSITIVE_INFINITY),
      ]

      // Extend the X and Y domains if they're empty and `preventEmptyDomain` was explicitly set to `true`
      // or just the X domain if there is no data provided and `preventEmptyDomain` set to `null`
      if (domain[0] === domain[1]) {
        const hasDataProvided = componentsWithDomain.some(c => c.datamodel.data?.length > 0)
        if (config.preventEmptyDomain || (config.preventEmptyDomain === null && (!hasDataProvided || dimension === ScaleDimension.Y))) {
          domain[1] = domain[0] + 1
        }
      }

      components.forEach(c => c.setScaleDomain(dimension, domain))
    })
  }

  private _updateScalesRange<T extends XYComponentCore<Datum>> (...components: T[]): void {
    const { config } = this
    if (!components) return

    // Set initial scale range
    const isYDirectionSouth = config.yDirection === Direction.South
    const xRange: [number, number] = [config.padding.left ?? 0, this.width - (config.padding.right ?? 0)]
    const yRange: [number, number] = [this.height - (config.padding.bottom ?? 0), config.padding.top ?? 0]
    if (isYDirectionSouth) yRange.reverse()

    for (const c of components) {
      c.setSize(this.width, this.height, this.containerWidth, this.containerHeight)
      c.setScaleRange(ScaleDimension.X, config.xRange ?? xRange)
      c.setScaleRange(ScaleDimension.Y, config.yRange ?? yRange)
    }

    // Get and combine bleed. The bleed of the final `_updateScalesRange` call of the render
    // cycle is stored, so `_render` can pass it to `onRenderComplete` without recomputing
    const bleed = this._getBleed(components)
    this._componentsBleed = bleed

    // Update scale range
    for (const c of components) {
      c.setScaleRange(ScaleDimension.X, [xRange[0] + bleed.left, xRange[1] - bleed.right])
      c.setScaleRange(
        ScaleDimension.Y,
        isYDirectionSouth
          ? [yRange[0] + bleed.top, yRange[1] - bleed.bottom] // if Y axis is directed downwards
          : [yRange[0] - bleed.bottom, yRange[1] + bleed.top] // if Y axis is directed upwards
      )
    }
  }

  private _renderAxes (duration: number): void {
    const { config: { xAxis, yAxis } } = this
    const margin = this._getMargin()

    const axes = clean([xAxis, yAxis])
    axes.forEach(axis => {
      const offset = axis.getOffset(margin)
      axis.g.attr('transform', `translate(${offset.left},${offset.top})`)
      axis.render(duration)
    })
  }

  private _setAutoMargin (): void {
    const { config: { xAxis, yAxis } } = this
    const components = clean([...this.components, xAxis, yAxis])

    // Calculate margin required by the axes. The scale domains have been updated in `_preRender`
    // We do two iterations on the first render, because the amount and size of ticks can change
    //    after new margin are calculated and applied (axes dimensions will change).
    //    That's needed for correct label placement.
    const numIterations = this._firstRender ? 2 : 1
    for (let i = 0; i < numIterations; i += 1) {
      const axisMargin: Spacing = { top: 0, bottom: 0, left: 0, right: 0 }
      this._updateScalesRange(...components)
      const axes = clean([xAxis, yAxis])
      axes.forEach(axis => {
        axis.preRender()

        const m = axis.getRequiredMargin()
        if (axisMargin.top < m.top) axisMargin.top = m.top
        if (axisMargin.bottom < m.bottom) axisMargin.bottom = m.bottom
        if (axisMargin.left < m.left) axisMargin.left = m.left
        if (axisMargin.right < m.right) axisMargin.right = m.right
      })
      this._axisMargin = axisMargin
    }
  }

  private _getMargin (): Spacing {
    const { config: { margin } } = this
    const defaultMargin = { top: 0, bottom: 0, left: 0, right: 0 }
    const m = margin || defaultMargin

    return {
      top: (m.top || 0) + this._axisMargin.top,
      bottom: (m.bottom || 0) + this._axisMargin.bottom,
      left: (m.left || 0) + this._axisMargin.left,
      right: (m.right || 0) + this._axisMargin.right,
    }
  }

  protected _onResize (): void {
    const { config } = this
    super._onResize()

    // Hide the tooltip and crosshair on resize to prevent them from rendering at a stale position
    config.tooltip?.hide()
    config.crosshair?.hide()
  }

  private _getBleed<T extends XYComponentCore<Datum>> (components: T[]): Spacing {
    // We request the components' bleed even when the configured `bleed` overrides the result,
    // because some components prepare their internal rendering state in the `bleed` getter
    const calculatedBleed = components.map(c => c.bleed).reduce((bleed, b) => {
      for (const key of Object.keys(bleed)) {
        const k = key as keyof Spacing
        if (bleed[k] < b[k]) bleed[k] = b[k]
      }
      return bleed
    }, { top: 0, bottom: 0, left: 0, right: 0 })

    const configuredBleed = isFunction(this.config.bleed) ? this.config.bleed(components) : this.config.bleed
    if (configuredBleed) {
      return {
        top: configuredBleed.top ?? calculatedBleed.top,
        bottom: configuredBleed.bottom ?? calculatedBleed.bottom,
        left: configuredBleed.left ?? calculatedBleed.left,
        right: configuredBleed.right ?? calculatedBleed.right,
      }
    }

    return calculatedBleed
  }

  public destroy (): void {
    const { components, config: { tooltip, crosshair, annotations, xAxis, yAxis } } = this
    super.destroy()
    document.fonts?.removeEventListener('loadingdone', this._onFontsLoaded)

    for (const c of components) c?.destroy()
    tooltip?.destroy()
    crosshair?.destroy()
    annotations?.destroy()
    xAxis?.destroy()
    yAxis?.destroy()
  }
}
