import { Selection } from 'd3-selection'
import { scaleLinear } from 'd3-scale'

// Core
import { ComponentCore } from '@/core/component'
import { SeriesDataModel } from '@/data-models/series'

// Utils
import { filterDataByRange, getExtent, isArray } from '@/utils/data'
import { getRectFitTranslation } from '@/utils/misc'

// Types
import { NumericAccessor } from '@/types/accessor'
import type { Rect } from '@/types/misc'
import { ContinuousScale } from '@/types/scale'
import type { Spacing } from '@/types/spacing'
import { ScaleDimension } from '@/types/scale-dimension'

// Config
import { XYComponentDefaultConfig, XYComponentConfigInterface } from './config'

export class XYComponentCore<
  Datum,
  ConfigInterface extends Partial<XYComponentConfigInterface<Datum>> = Partial<XYComponentConfigInterface<Datum>>,
> extends ComponentCore<Datum[], ConfigInterface> {
  public declare element: SVGGraphicsElement
  public declare g: Selection<SVGGElement, unknown, null, undefined>
  public declare config: ConfigInterface
  public declare prevConfig: ConfigInterface
  public datamodel: SeriesDataModel<Datum> = new SeriesDataModel()

  /** Clippable components can be affected by a clipping path (set up in the container) */
  public clippable = true

  /** Identifies whether the component displayed stacked data (eg StackedBar, Area) */
  public stacked = false

  protected _defaultConfig: ConfigInterface = XYComponentDefaultConfig as ConfigInterface

  protected _clipPathTarget: Selection<SVGGElement, unknown, null, undefined> | undefined

  private _plotClipPath: string | null = null
  private _plotLabelMargin: Spacing = {}
  private _xScale: ContinuousScale = scaleLinear()
  private _yScale: ContinuousScale = scaleLinear()

  get xScale (): ContinuousScale {
    return this.config.xScale || this._xScale
  }

  get yScale (): ContinuousScale {
    return this.config.yScale || this._yScale
  }

  /** @internal Sets the configured margins available to plot labels. */
  setPlotLabelMargin (margin: Spacing): void {
    this._plotLabelMargin = margin
  }

  protected _fitPlotLabel (labelBounds: Rect, isYAxis: boolean): { dx: number; dy: number } {
    const { top = 0, bottom = 0, left = 0, right = 0 } = this._plotLabelMargin
    const plotBounds = { x: 0, y: 0, width: this._width, height: this._height }

    // Along the scale axis, the component's bleed keeps the label clear of its geometry.
    const marginBounds = isYAxis
      ? { ...plotBounds, x: -left, width: this._width + left + right }
      : { ...plotBounds, y: -top, height: this._height + top + bottom }
    const hasMargin = isYAxis ? left + right > 0 : top + bottom > 0
    const fitsMarginBounds = labelBounds.width <= marginBounds.width && labelBounds.height <= marginBounds.height
    const useMargin = hasMargin && fitsMarginBounds

    const labelClipPath = useMargin ? null : this._plotClipPath
    this.g.style('clip-path', labelClipPath).style('-webkit-clip-path', labelClipPath)
    return getRectFitTranslation(labelBounds, useMargin ? marginBounds : plotBounds)
  }

  setClipPath (clipPath: string | null): void {
    const target = this._clipPathTarget ?? this.g
    if (target !== this.g && clipPath !== this._plotClipPath) {
      this.g.style('clip-path', null).style('-webkit-clip-path', null)
    }
    this._plotClipPath = clipPath
    target.style('clip-path', clipPath).style('-webkit-clip-path', clipPath)
  }

  setConfig (config: ConfigInterface): void {
    // We don't allow changing scales after the component has been initialized
    if (config) {
      if (this.config?.xScale) config.xScale = this.config.xScale
      if (this.config?.yScale) config.yScale = this.config.yScale
    }

    super.setConfig(config)
  }

  setScaleDomain (dimension: ScaleDimension, domain: number[]): void {
    if (dimension === ScaleDimension.X) this._xScale?.domain(domain)
    if (dimension === ScaleDimension.Y) this._yScale?.domain(domain)
  }

  setScaleRange (dimension: ScaleDimension, range: number[]): void {
    if (dimension === ScaleDimension.X) this._xScale?.range(range)
    if (dimension === ScaleDimension.Y) this._yScale?.range(range)
  }

  setScale (dimension: ScaleDimension, scale: ContinuousScale): void {
    if (scale && (dimension === ScaleDimension.X)) this._xScale = scale
    if (scale && (dimension === ScaleDimension.Y)) this._yScale = scale
  }

  getDataExtent (dimension: ScaleDimension, scaleByVisibleData: boolean): number[] {
    const { config, datamodel } = this

    switch (dimension) {
      case ScaleDimension.X: return this.getXDataExtent()
      case ScaleDimension.Y: return this.getYDataExtent(scaleByVisibleData)
      default: return getExtent(datamodel.data, config[dimension])
    }
  }

  getXDataExtent (): number[] {
    const { config, datamodel } = this
    return getExtent(datamodel.data, config.x)
  }

  /** Components that render their data relative to a baseline (e.g. Area) override this method,
   * so that containers can pass the baseline accessor to other components (e.g. Crosshair)
   * without knowing the concrete component types */
  getBaselineAccessor (): NumericAccessor<Datum> | undefined {
    return undefined
  }

  /** Some components override this method to provide custom data extent calculation */
  getYDataExtent (scaleByVisibleData: boolean): number[] {
    const { config, datamodel } = this

    const xDomain = this.xScale.domain() as [number, number]
    const data = scaleByVisibleData ? filterDataByRange(datamodel.data, xDomain, config.x, true) : datamodel.data
    const yAccessors = (isArray(config.y) ? config.y : [config.y]) as NumericAccessor<Datum>[]
    return getExtent(data, ...yAccessors)
  }
}
