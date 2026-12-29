import { select } from 'd3-selection'
import { Transition } from 'd3-transition'
import { CurveFactoryLineOnly, Line as LineGenInterface, line } from 'd3-shape'

// Core
import { XYComponentCore } from '@/core/xy-component'

// Utils
import { interpolatePath } from '@/utils/interpolate-path'
import { getNumber, getSeriesKeys, getString, getValue, isArray, isNumber } from '@/utils/data'
import { smartTransition, seriesJoinKey, setAttrIfChanged, UNOVIS_SERIES_KEY_ATTR } from '@/utils/d3'
import { getColor } from '@/utils/color'
import { getPattern, getLinePatternValue, UNOVIS_PATTERN_INDEX_ATTR } from '@/utils/pattern'
import { hasSamePathStructure } from '@/utils/path'

// Types
import { NumericAccessor } from '@/types/accessor'
import { Spacing } from '@/types/spacing'
import { Curve, CurveType } from '@/types/curve'
import { Direction } from '@/types/direction'

// Local Types
import { LineData, LineDatum } from './types'

// Local Utils
import { getThinnedMarkerPath } from './marker'

// Config
import { LineDefaultConfig, LineConfigInterface } from './config'

// Styles
import * as s from './style'

export class Line<Datum> extends XYComponentCore<Datum, LineConfigInterface<Datum>> {
  static selectors = s
  protected _defaultConfig = LineDefaultConfig as LineConfigInterface<Datum>
  public config: LineConfigInterface<Datum> = this._defaultConfig
  lineGen: LineGenInterface<{ x: number; y: number; defined: boolean }>
  curve: CurveFactoryLineOnly = Curve[CurveType.MonotoneX]
  events = {
    [Line.selectors.line]: {
      mouseover: this._highlight.bind(this),
      mouseleave: this._resetHighlight.bind(this),
    },
  }

  constructor (config?: LineConfigInterface<Datum>) {
    super()
    this.setConfig(config)
  }

  get bleed (): Spacing {
    const { config: { lineWidth } } = this
    const yDomain = this.yScale.domain() as [number, number]
    const yDirection = this.yScale.range()[0] > this.yScale.range()[1]
      ? Direction.North
      : Direction.South
    const isYDirectionSouth = yDirection === Direction.South

    const isLineThick = lineWidth > 3
    const isLineVeryThick = lineWidth >= 10
    return {
      top: !isLineVeryThick && (
        (!isYDirectionSouth && (yDomain[1] === 0)) || (isYDirectionSouth && (yDomain[0] === 0))
      ) ? 0 : lineWidth / 2,
      bottom: !isLineVeryThick && (
        (!isYDirectionSouth && (yDomain[0] === 0)) || (isYDirectionSouth && (yDomain[1] === 0))
      ) ? 0 : lineWidth / 2,
      left: isLineThick ? lineWidth / 2 : 0,
      right: isLineThick ? lineWidth / 2 : 0,
    }
  }

  _render (customDuration?: number): void {
    super._render(customDuration)
    const { config, datamodel: { data } } = this
    const duration = isNumber(customDuration) ? customDuration : config.duration
    const colorOptions = { colorFn: this._colorFunction }

    this.curve = Curve[config.curveType]
    this.lineGen = line<{ x: number; y: number; defined: boolean }>()
      .x(d => d.x)
      .y(d => d.y)
      .defined(d => d.defined)
      .curve(this.curve)

    const yAccessors = (isArray(config.y) ? config.y : [config.y]) as NumericAccessor<Datum>[]
    const lineDataX = data.map((d, i) => this.xScale(getNumber(d, config.x, i)))
    const lineData: LineData[] = yAccessors.map(a => {
      const ld: LineDatum[] = data.map((d, i) => {
        const rawValue = getNumber(d, a, i)

        // If `rawValue` is not numerical or if it's not finite (`NaN`, `undefined`, ...), we replace it with `config.fallbackValue`
        const value = (isNumber(rawValue) || (rawValue === null)) && isFinite(rawValue) ? rawValue : config.fallbackValue
        const defined = config.interpolateMissingData
          ? (isNumber(rawValue) || (rawValue === null)) && isFinite(rawValue)
          : isFinite(value)

        return {
          x: lineDataX[i],
          y: this.yScale(value ?? 0),
          defined,
          value,
        }
      })
      const defined = ld.reduce((def, d) => (d.defined || def), false)

      let validGap = false
      const gaps = ld.reduce((acc, d, i) => {
        // Gaps include fallback values if configured.
        if (!d.defined && isFinite(config.fallbackValue)) {
          acc.push({ ...d, defined: true })
        }

        if (!d.defined && !validGap) validGap = true

        const isEndpoint = (i > 0 && !ld[i - 1].defined) || (i < ld.length - 1 && !ld[i + 1].defined)
        if (d.defined && isEndpoint) {
          // If no undefined points have been found since the last endpoint, we insert one to enforce breaks between adjacent gaps.
          if (!validGap) acc.push({ ...d, defined: false })
          acc.push(d)
          validGap = false
        }
        return acc
      }, [])

      // If the line consists only of `null` values, we'll still render it but it'll be invisible.
      // Such trick allows us to have better animated transitions.
      const visible = defined && ld.some(d => d.value !== null)
      return {
        values: ld,
        defined,
        gaps,
        visible,
      }
    })

    const seriesKeys = getSeriesKeys(yAccessors.length, config.colorKeys)
    const getSeriesKey = (d: LineData, i: number): string => seriesKeys[i]
    const lines = this.g
      .selectAll<SVGGElement, LineData>(`.${s.line}`)
      .data(lineData, seriesJoinKey(getSeriesKey))

    const linesEnter = lines.enter().append('g')
      .attr('class', s.line)

    linesEnter
      .append('path')
      .attr('class', s.linePath)
      .attr(UNOVIS_PATTERN_INDEX_ATTR, (d, i) => i)
      .attr('stroke', (d, i) => getColor(data, config.color, i, config.colorKeys?.[i], colorOptions))
      .attr('stroke-opacity', 0)
      .attr('stroke-width', config.lineWidth)

    linesEnter
      .append('path')
      .attr('class', s.lineSelectionHelper)
      .attr('d', this._emptyPath())

    linesEnter.append('path')
      .attr('class', s.interpolatedPath)
      .attr('d', this._emptyPath())
      .style('opacity', 0)

    linesEnter.append('path')
      .attr('class', s.markerPath)

    const linesMerged = linesEnter.merge(lines).order()
      .attr(UNOVIS_SERIES_KEY_ATTR, getSeriesKey)
    // A line re-entering mid exit fade: stop the exit and let the CSS transition bring its opacity back
    linesMerged.filter((d, i, els) => !!els[i].style.opacity).interrupt().style('opacity', null)
    linesMerged.style('cursor', (d, i) => getString(data, config.cursor, i))
    linesMerged.each((d, i, elements) => {
      const group = select(elements[i])
      const linePath = group.select<SVGPathElement>(`.${s.linePath}`)
      const lineSelectionHelper = group.select(`.${s.lineSelectionHelper}`)
      const lineGaps = group.select(`.${s.interpolatedPath}`)
      const markerPath = group.select(`.${s.markerPath}`)

      const isLineVisible = d.visible
      const lineColor = getColor(data, config.color, i, config.colorKeys?.[i], colorOptions)
      const linePattern = getLinePatternValue(getPattern(data, config.pattern, i), lineColor, linePath.node())
      // Explicit `lineDashArray` takes precedence over the resolved pattern's dash array
      const explicitDashArray = getValue<Datum[], number[]>(data, config.lineDashArray, i)
      const dashArray = explicitDashArray?.join(' ') ?? linePattern?.dashArray ?? null
      // With `markerSpacing` the markers move to their own thinned out path, so the line itself
      // doesn't get one per point
      const markerWidth = Math.abs(this.xScale.range()[1] - this.xScale.range()[0])
      const thinnedMarkers = linePattern?.marker
        ? getThinnedMarkerPath(d.values, markerWidth, config.markerSpacing)
        : null
      linePath
        .call(setAttrIfChanged, UNOVIS_PATTERN_INDEX_ATTR, () => i)
        .style('marker', thinnedMarkers ? null : (linePattern?.marker ?? null))
      markerPath
        .attr('d', thinnedMarkers)
        .attr('stroke', thinnedMarkers ? lineColor : null)
        .style('marker', thinnedMarkers ? linePattern?.marker ?? null : null)
      const transition = smartTransition(linePath, duration)
        .attr('stroke', lineColor)
        .attr('stroke-width', config.lineWidth)
        .attr('stroke-opacity', isLineVisible ? 1 : 0)
        .style('stroke-dasharray', dashArray) // We use `.style` because there's also a default CSS-variable for stroke-dasharray

      const hasUndefinedSegments = d.values.some(d => !d.defined)
      const svgPathD = this.lineGen(d.values)

      if (duration && !hasUndefinedSegments) {
        const previous = linePath.attr('d') || this._emptyPath()
        const next = svgPathD || this._emptyPath()
        const t = transition as Transition<SVGPathElement, LineData, SVGGElement, LineData>
        t.attrTween('d', () => interpolatePath(previous, next))
      } else if (d.visible) {
        // A path with gaps is only tweened when its structure stays the same (e.g. not when the curve type
        // or the gaps change), otherwise the interpolation would draw garbage until the transition ends
        if (duration && hasSamePathStructure(linePath.attr('d'), svgPathD)) transition.attr('d', svgPathD)
        else linePath.attr('d', svgPathD)
      }

      lineSelectionHelper
        .attr('d', svgPathD)
        .attr('visibility', isLineVisible ? null : 'hidden')

      if (hasUndefinedSegments && config.interpolateMissingData) {
        const gapsPathD = this.lineGen(d.gaps)
        if (!hasSamePathStructure(lineGaps.attr('d'), gapsPathD)) lineGaps.attr('d', gapsPathD)
        smartTransition(lineGaps, duration)
          .attr('d', gapsPathD)
          .attr('stroke', getColor(data, config.color, i, config.colorKeys?.[i], colorOptions))
          .attr('stroke-width', config.lineWidth - 1)
          .style('opacity', 1)
      } else {
        lineGaps.transition()
          .duration(duration)
          .style('opacity', 0)
      }
    })

    smartTransition(lines.exit(), duration)
      .style('opacity', 0)
      .remove()
  }

  /** A `moveto`-only path that carries the pattern's marker, with roughly one marker per
   * `markerSpacing` pixels of the chart's width. Returns `null` when the markers should stay on the
   * line itself: without a spacing, without a marker, or when the line has fewer points than pixels —
   * a smoothing `curveType` doesn't pass through the data points, and at that density the gap shows */
  private _emptyPath (): string {
    const xRange = this.xScale.range()
    const yRange = this.yScale.range()
    return `M${xRange[0]},${yRange[0]} L${xRange[1]},${yRange[0]}`
  }

  private _highlight (datum: Datum): void {
    const { config } = this

    if (config.highlightOnHover) {
      this.g
        .selectAll(`.${s.line}`)
        .classed(s.dim, d => d !== datum)
    }
  }

  private _resetHighlight (): void {
    const { config } = this

    if (config.highlightOnHover) {
      this.g
        .selectAll(`.${s.line}`)
        .classed(s.dim, false)
    }
  }
}
