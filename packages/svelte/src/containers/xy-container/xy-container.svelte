<script lang="ts">
  import { XYContainer } from '@unovis/ts/containers/xy-container'
  import type { XYContainerConfigInterface, XYContainerRenderPayload } from '@unovis/ts/containers/xy-container/config'
  import type { XYComponentCore } from '@unovis/ts/core/xy-component'
  import type { Tooltip } from '@unovis/ts/components/tooltip'
  import type { Crosshair } from '@unovis/ts/components/crosshair'
  import type { Axis } from '@unovis/ts/components/axis'
  import type { Annotations } from '@unovis/ts/components/annotations'
  import { cloneDeep, omit } from '@unovis/ts/utils/data'
  import { arePropsEqual } from '../../utils/props'
  import { createEventDispatcher, onMount, setContext } from 'svelte'

  type Datum = $$Generic
  interface $$Props extends XYContainerConfigInterface<Datum> {
    data?: Datum[];
  }

  const dispatch = createEventDispatcher<{
    load: XYContainerRenderPayload;
    render: XYContainerRenderPayload;
    redraw: XYContainerRenderPayload;
  }>()

  let hasLoaded = false
  const handleRenderComplete: XYContainerConfigInterface<Datum>['onRenderComplete'] = (svg, margin, bleed, containerWidth, containerHeight, componentWidth, componentHeight) => {
    const userCallback = $$restProps.onRenderComplete as XYContainerConfigInterface<Datum>['onRenderComplete']
    userCallback?.(svg, margin, bleed, containerWidth, containerHeight, componentWidth, componentHeight)
    const payload: XYContainerRenderPayload = { svg, margin, bleed, containerWidth, containerHeight, componentWidth, componentHeight }
    dispatch('render', payload)
    if (hasLoaded) {
      dispatch('redraw', payload)
    } else {
      hasLoaded = true
      dispatch('load', payload)
    }
  }

  // Props
  export let data: Datum[] = undefined
  export let className = ''
  /**
   * CSS class string. Requires `:global` modifier to take effect. _i.e._
   * ```css
   * div :global(.chart) { }
   * ```
   * @example
   * <div>
   *     <VisXYContainer class='chart'>
   *        ...
   *     <VisXYContainer>
   * </div>
   *
   * @see {@link https://svelte.dev/docs/svelte-components#styles}
  */
  export { className as class }

  let chart: XYContainer<Datum>
  const config: XYContainerConfigInterface<Datum> = {
    components: [],
    crosshair: undefined,
    tooltip: undefined,
    xAxis: undefined,
    yAxis: undefined,
    annotations: undefined,
  }
  let ref: HTMLDivElement

  $: if (data !== undefined) chart?.setData(data)

  let animationFrame = 0
  const scheduleUpdate = (): void => {
    // we can't use animation frames in a non-browser environment
    if (typeof requestAnimationFrame === 'undefined') {
      chart?.updateContainer({
        ...config,
        ...($$restProps as XYContainerConfigInterface<Datum>),
        onRenderComplete: handleRenderComplete,
      })

      return
    }

    if (animationFrame) {
      cancelAnimationFrame(animationFrame)
    }

    // this prevent multiple renders from happening in a single frame
    // when a component is first rendered the components will be pushed 1 by 1
    // so we don't want to rerender every time a component is added
    animationFrame = requestAnimationFrame(() => {
      chart?.updateContainer({
        ...config,
        ...($$restProps as XYContainerConfigInterface<Datum>),
        onRenderComplete: handleRenderComplete,
      })
      animationFrame = 0
    })
  }

  const updateContainer = (): void => {
    // due to the order of events when a component is removed update container can be called
    // while a component is being destroyed. This can lead to an error because we trigger an update
    // with a destroyed component.
    config.components = config.components?.filter((e) => !e.isDestroyed())
    scheduleUpdate()
  }

  $: {
    // Referencing `config` makes this reactive statement re-run when it changes
    // eslint-disable-next-line no-unused-expressions
    config
    updateContainer()
  }

  // `onRenderComplete` is skipped because the chart gets `handleRenderComplete`, which always calls the latest callback
  let prevProps: Record<string, unknown>
  $: props = omit($$restProps, ['onRenderComplete'])
  $: if (!arePropsEqual(prevProps, props)) {
    prevProps = cloneDeep(props)
    updateContainer()
  }

  onMount(() => {
    chart = new XYContainer(ref, { ...config, onRenderComplete: handleRenderComplete }, data)
    return () => chart.destroy()
  })

  // Child components call this after updating their data or config, so the chart re-renders.
  // The render is scheduled on the next animation frame by the core, so multiple updates get batched
  setContext('dirty', () => {
    // eslint-disable-next-line @typescript-eslint/no-floating-promises
    chart?.render()
  })

  setContext('component', () => ({
    update: (c: XYComponentCore<Datum>) => {
      if (config.components?.includes(c)) return
      config.components = [...config.components, c]
    },
    destroy: () => { config.components = config.components.filter(c => !c.isDestroyed()) },
  }))
  setContext('axis', (e: HTMLElement & { __type__?: 'x' | 'y'}) => ({
    update: (c: Axis<Datum>) => {
      if (e.__type__ && e.__type__ !== c.config.type && config[`${e.__type__}Axis`] === c) {
        config[`${e.__type__}Axis`] = undefined
      }
      if (config[`${e.__type__}Axis`] === c) return
      e.__type__ = c.config.type as 'x' | 'y'
      config[`${e.__type__}Axis`] = c
    },
    destroy: () => { config[`${e.__type__}Axis`] = undefined },
  }))
  setContext('crosshair', () => ({
    update: (c: Crosshair<Datum>) => {
      // The container creates the default tooltip based on the crosshair's config, so it has to update when the config changes.
      // Calling `updateContainer` here would cause an infinite loop in Svelte 5 because it changes `config`
      if (config.crosshair === c) scheduleUpdate()
      else config.crosshair = c
    },
    destroy: () => { config.crosshair = undefined },
  }))
  setContext('tooltip', () => ({
    update: (t: Tooltip) => {
      if (config.tooltip === t) return
      config.tooltip = t
    },
    destroy: () => { config.tooltip = undefined },
  }))
  setContext('annotations', () => ({
    update: (a: Annotations) => {
      if (config.annotations === a) return
      config.annotations = a
    },
    destroy: () => { config.annotations = undefined },
  }))
</script>

<vis-xy-container bind:this={ref} class={`unovis-xy-container ${className}`}>
  <slot />
</vis-xy-container>


<style>
  .unovis-xy-container {
    display: block;
    position: relative;
    width: 100%;
  }
</style>
