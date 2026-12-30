import { select, Selection, ValueFn } from 'd3-selection'
import { Transition } from 'd3-transition'

// Core
import { CoreDataModel } from '@/data-models/core'

// Utils
import { mergeByReference, throttle } from '@/utils/data'
import { guid } from '@/utils/misc'

// Types
import { ComponentType, Sizing } from '@/types/component'
import { Spacing } from '@/types/spacing'
import { ColorFunction } from '@/types/accessor'

// Local Types
import { VisEventCallback, VisEventType } from './types'

// Config
import { ComponentDefaultConfig, ComponentConfigInterface } from './config'

export class ComponentCore<
  CoreDatum,
  ConfigInterface extends ComponentConfigInterface = ComponentConfigInterface,
> {
  public element: SVGGElement | HTMLElement
  public type: ComponentType = ComponentType.SVG
  public g: Selection<SVGGElement, unknown, null, undefined> | Selection<HTMLElement, unknown, null, undefined>
  public config: ConfigInterface
  public prevConfig: ConfigInterface
  public datamodel: CoreDataModel<CoreDatum> = new CoreDataModel()
  public sizing: Sizing | string = Sizing.Fit // Supported by SingleContainer and a subset of components only (Sankey, Heatmap)
  public uid: string

  protected events: {
    [selector: string]: {
      [eventType in VisEventType]?: VisEventCallback;
    };
  } = {}

  /** Default configuration */
  protected _defaultConfig: ConfigInterface = ComponentDefaultConfig as ConfigInterface
  /** Component width in pixels. This property is set automatically by the container. */
  protected _width = 400
  /** Component height in pixels. This property is set automatically by the container. */
  protected _height = 200
  /** Container width in pixels. This property is set automatically by the container. */
  protected _containerWidth: number | undefined = undefined
  /** Container height in pixels. This property is set automatically by the container. */
  protected _containerHeight: number | undefined = undefined
  /** Container margin in pixels. This property is set automatically by the container. */
  protected _containerMargin: Spacing = { top: 0, bottom: 0, left: 0, right: 0 }
  /** Color scale for the component. This property is set automatically by the container. */
  protected _colorFunction: ColorFunction | undefined = undefined

  /** Re-binds the component's event listeners so that newly rendered elements get them too.
   * Throttled because the components that render a lot of elements call it on every frame of a
   * pan / zoom / layout interaction (see Graph, LeafletMap and TopoJSONMap). Delaying a re-bind
   * does not delay a configuration change: `_bindEvents` resolves the callbacks at dispatch time. */
  _setUpComponentEventsThrottled = throttle(this._setUpComponentEvents, 500)

  /** Set the container margin. Called automatically by containers. */
  setContainerMargin (margin: Spacing): void {
    this._containerMargin = margin
  }

  /** Set the color scale for the component. Called automatically by containers. */
  setColorFunction (colorFunction: ColorFunction): void {
    this._colorFunction = colorFunction
  }

  /** Set the sizing mode. Called automatically by containers. */
  setSizing (sizing: Sizing | string): void {
    this.sizing = sizing
  }

  _setCustomAttributesThrottled = throttle(this._setCustomAttributes, 500)

  constructor (type = ComponentType.SVG) {
    if (type === ComponentType.SVG) {
      this.element = document.createElementNS('http://www.w3.org/2000/svg', 'g')
    } else {
      this.element = document.createElement('div')
    }
    this.uid = guid()
    this.g = select(this.element) as Selection<SVGGElement, unknown, null, undefined> | Selection<HTMLElement, unknown, null, undefined>

    // Setting the root class if available
    // eslint-disable-next-line @typescript-eslint/ban-ts-comment
    // @ts-ignore
    // eslint-disable-next-line dot-notation
    const rootClass = this.constructor?.['selectors']?.root as string
    if (rootClass) this.g.attr('class', rootClass)
  }

  setConfig (config: ConfigInterface): void {
    this.prevConfig = this.config // Store the previous config instance
    this.config = mergeByReference(this._defaultConfig, config)
  }

  setData (data: CoreDatum): void {
    this.datamodel.data = data
  }

  setSize (width: number, height: number, containerWidth: number, containerHeight: number): void {
    if (isFinite(width)) this._width = width
    if (isFinite(height)) this._height = height
    if (isFinite(containerWidth)) this._containerWidth = containerWidth
    if (isFinite(containerHeight)) this._containerHeight = containerHeight
  }

  render (duration = this.config.duration): void {
    this._render(duration)

    // While transition is in progress, we add the 'animating' attribute to the component's SVG group
    const ANIMATING_ATTR = 'animating'
    if (duration) {
      this.g.attr(ANIMATING_ATTR, '')
      const transition = this.g
        .transition(ANIMATING_ATTR)
        .duration(duration) as Transition<SVGGElement | HTMLElement, unknown, null, undefined>

      transition.on('end interrupt', () => {
        this.g.attr(ANIMATING_ATTR, null)
      })
    }
    this._setUpComponentEventsThrottled()
    this._setUpNewElementsEvents()
    this._setCustomAttributesThrottled()
  }

  get bleed (): Spacing {
    return { top: 0, bottom: 0, left: 0, right: 0 }
  }

  // eslint-disable-next-line @typescript-eslint/no-empty-function
  _render (duration = this.config.duration): void {
  }

  private _setCustomAttributes (): void {
    const attributeMap = this.config.attributes

    Object.keys(attributeMap).forEach(className => {
      Object.keys(attributeMap[className]).forEach(attr => {
        const selection = (this.g as Selection<SVGGElement | HTMLElement, unknown, null, undefined>)
          .selectAll<SVGGElement | HTMLElement, unknown>(`.${className}`)

        selection.attr(attr, attributeMap[className][attr] as ValueFn<SVGGElement | HTMLElement, unknown, string | number | boolean>)
      })
    })
  }

  private _setUpComponentEvents (): void {
    // Set up default events
    this._bindEvents(() => this.events)

    // Set up user-defined events
    this._bindEvents(() => this.config.events, '.user')
  }

  /** Binds the events of the elements that don't have them yet, without waiting for the throttled
   * re-bind. Skipping the already bound elements keeps frequent re-renders of large charts cheap. */
  protected _setUpNewElementsEvents (): void {
    this._bindEvents(() => this.events, '', true)
    this._bindEvents(() => this.config.events, '.user', true)
  }

  // Sometimes we don't want to pass the original data and/or index to the event handler.
  // This method can be overridden by components to implement a custom mapping.
  // See Stacked Bar and Scatter for examples.
  protected _mapEventDatum (datum: unknown, index: number): { datum: unknown; index: number } {
    return { datum, index }
  }

  /** Attaches a listener for every selector / event type of the provided events map.
   * The map is passed as a getter and the callback is resolved when the event fires instead of
   * being captured here: `setConfig` replaces `this.config` with a newly merged object, so a
   * captured map would keep invoking the callbacks of an outdated configuration until the next
   * re-bind — which `render()` throttles by 500ms. */
  private _bindEvents (getEvents: () => ComponentConfigInterface['events'], suffix = '', newElementsOnly = false): void {
    const events = getEvents() ?? {}
    Object.keys(events).forEach(className => {
      Object.keys(events[className]).forEach(eventType => {
        const selection = (this.g as Selection<SVGGElement | HTMLElement, unknown, null, undefined>)
          .selectAll<SVGGElement | HTMLElement, unknown>(`.${className}`)

        // Snapshot the matched elements once at bind time (events are re-bound after every render)
        // instead of re-querying the DOM on every dispatched event
        const els = selection.nodes()
        const target = newElementsOnly
          ? selection.filter((_, i, nodes) => !select(nodes[i]).on(eventType + suffix))
          : selection
        target.on(eventType + suffix, (event: MouseEvent & WheelEvent & PointerEvent & TouchEvent, d) => {
          const eventFunction = getEvents()?.[className]?.[eventType as VisEventType]
          if (!eventFunction) return

          const i = els.indexOf(event.currentTarget as SVGGElement | HTMLElement)
          const { datum, index } = this._mapEventDatum(d, i)
          return eventFunction(datum, event, index, els)
        })
      })
    })
  }

  /** Override to release component-specific resources (timers, animation frames, global event
   * listeners, observers). Called by `destroy()` before the component's DOM node is removed. */
  // eslint-disable-next-line @typescript-eslint/no-empty-function
  protected _onDestroy (): void {}

  public destroy (): void {
    if (this.isDestroyed()) return

    this._setUpComponentEventsThrottled.cancel()
    this._setCustomAttributesThrottled.cancel()
    this._onDestroy()
    this.g?.remove()
    this.element = undefined
  }

  public isDestroyed (): boolean {
    return !this.element
  }
}
