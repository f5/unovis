import { Component, ViewChild, ElementRef, AfterViewInit, EventEmitter, Input, OnDestroy, Output, SimpleChanges, ContentChild } from '@angular/core'

// Vis
import { SingleContainer } from '@unovis/ts/containers/single-container'
import { SingleContainerConfigInterface, SingleContainerRenderPayload } from '@unovis/ts/containers/single-container/config'
import { ComponentCore } from '@unovis/ts/core/component'
import { Tooltip } from '@unovis/ts/components/tooltip'
import { Annotations } from '@unovis/ts/components/annotations'
import { Spacing } from '@unovis/ts/types/spacing'
import { Sizing } from '@unovis/ts/types/component'
import { ColorFunction } from '@unovis/ts/types/accessor'
import { VisCoreComponent } from '../../core'
import { VisTooltipComponent } from '../../components/tooltip/tooltip.component'
import { VisAnnotationsComponent } from '../../components/annotations/annotations.component'

@Component({
  selector: 'vis-single-container',
  template: `<div #container class="unovis-single-container">
    <ng-content></ng-content>
  </div>`,
  styles: ['.unovis-single-container { width: 100%; height: 100%; position: relative; }'],
  standalone: false,
})
export class VisSingleContainerComponent<Data = unknown, C extends ComponentCore<Data> = ComponentCore<Data>> implements AfterViewInit, OnDestroy {
  @ViewChild('container', { static: false }) containerRef: ElementRef
  @ContentChild(VisCoreComponent) visComponent: VisCoreComponent
  @ContentChild(VisTooltipComponent) tooltipComponent: VisTooltipComponent
  @ContentChild(VisAnnotationsComponent) annotationsComponent: VisAnnotationsComponent

  /** Width in pixels or in CSS units.
   * Percentage units `"%"` are not supported here. If you want to set `width` as a percentage, do it via `style` or `class`
   * of the corresponding DOM element.
   * Default: `undefined`
  */
  @Input() width?: number
  /** Height in pixels or in CSS units.
   * Percentage units `"%"` are not supported here. If you want to set `height` as a percentage, do it via `style` or `class`
   * of the corresponding DOM element.
   * Default: `undefined`
  */
  @Input() height?: number

  /** Margins. Default: `{ top: 0, bottom: 0, left: 0, right: 0 }` */
  @Input() margin?: Spacing = { top: 0, bottom: 0, left: 0, right: 0 }
  /** Animation duration of all the components within the container. Default: `undefined` */
  @Input() duration?: number
  /** Alternative text description of the chart for accessibility purposes. It will be applied as an
   * `aria-label` attribute to the div element containing your chart. Default: `undefined`.
  */
  @Input() ariaLabel?: string | null | undefined
  /** Custom SVG defs available to all the components within the container. Default: `undefined`. */
  @Input() svgDefs?: string
  /** Defines whether components should fit into the container or the container should expand to fit to the component's size.
   * Works with a limited set of components. Default: `Sizing.Fit` */
  @Input() sizing?: Sizing | string
  /** A custom color function to be used for all the components within the container.
   * Maps indices or data color keys (when `colorKeys` are provided to components) to colors.
   * Default: `undefined`
  */
  @Input() colorFunction?: ColorFunction
  /** Data to be passed to the component. Default: `undefined`. */
  @Input() data?: Data

  /** Emitted once after the chart's first render completes. */
  @Output() load = new EventEmitter<SingleContainerRenderPayload>()
  /** Emitted after every render of the chart, including the first. */
  @Output() render = new EventEmitter<SingleContainerRenderPayload>()
  /** Emitted after every render except the first. */
  @Output() redraw = new EventEmitter<SingleContainerRenderPayload>()

  chart: SingleContainer<Data>
  private _hasLoaded = false

  private _onRenderComplete: SingleContainerConfigInterface<Data>['onRenderComplete'] = (svg, margin, containerWidth, containerHeight, componentWidth, componentHeight) => {
    const payload: SingleContainerRenderPayload = { svg, margin, containerWidth, containerHeight, componentWidth, componentHeight }
    this.render.emit(payload)
    if (this._hasLoaded) {
      this.redraw.emit(payload)
    } else {
      this._hasLoaded = true
      this.load.emit(payload)
    }
  }

  ngAfterViewInit (): void {
    this.chart = new SingleContainer<Data>(this.containerRef.nativeElement, this.getConfig(), this.data)
    // We pass the container for the component to trigger re-render if the data has changed
    this.visComponent.componentContainer = this.chart
  }

  ngOnChanges (changes: SimpleChanges): void {
    // Set new Data without re-render
    if (changes.data && this.data !== undefined) {
      this.chart?.setData(this.data, true)
      delete changes.data
    }

    // Update Container and render
    this.chart?.updateContainer(this.getConfig())
  }

  getConfig (): SingleContainerConfigInterface<Data> {
    const { width, height, duration, margin, ariaLabel, svgDefs, sizing, colorFunction } = this

    const component = this.visComponent?.component as C
    const tooltip = this.tooltipComponent?.component as Tooltip
    const annotations = this.annotationsComponent?.component as Annotations

    return { width, height, duration, margin, component, tooltip, ariaLabel, annotations, svgDefs, sizing, colorFunction, onRenderComplete: this._onRenderComplete }
  }

  ngOnDestroy (): void {
    this.chart.destroy()
  }
}
