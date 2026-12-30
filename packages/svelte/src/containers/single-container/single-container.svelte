<script lang="ts">
  import { SingleContainer } from '@unovis/ts/containers/single-container'
  import { SingleContainerDefaultConfig } from '@unovis/ts/containers/single-container/config'
  import type { SingleContainerConfigInterface, SingleContainerRenderPayload } from '@unovis/ts/containers/single-container/config'
  import type { ComponentCore } from '@unovis/ts/core/component'
  import type { Tooltip } from '@unovis/ts/components/tooltip'
  import type { Annotations } from '@unovis/ts/components/annotations'
  import { mergeByReference } from '@unovis/ts/utils/data'
  import { arePropsEqual } from '../../utils/props'
  import { createEventDispatcher, onDestroy, setContext } from 'svelte'

  // Generics
  type Data = $$Generic
  interface $$Props extends SingleContainerConfigInterface<Data> {
    data?: Data;
  }

  const dispatch = createEventDispatcher<{
    load: SingleContainerRenderPayload;
    render: SingleContainerRenderPayload;
    redraw: SingleContainerRenderPayload;
  }>()

  let hasLoaded = false
  const handleRenderComplete: SingleContainerConfigInterface<Data>['onRenderComplete'] = (svg, margin, containerWidth, containerHeight, componentWidth, componentHeight) => {
    const userCallback = $$restProps.onRenderComplete as SingleContainerConfigInterface<Data>['onRenderComplete']
    userCallback?.(svg, margin, containerWidth, containerHeight, componentWidth, componentHeight)
    const payload: SingleContainerRenderPayload = { svg, margin, containerWidth, containerHeight, componentWidth, componentHeight }
    dispatch('render', payload)
    if (hasLoaded) {
      dispatch('redraw', payload)
    } else {
      hasLoaded = true
      dispatch('load', payload)
    }
  }

  // Internal variables
  let chart: SingleContainer<Data> | undefined
  let ref: HTMLDivElement
  let component: ComponentCore<Data>
  let tooltip: Tooltip
  let annotations: Annotations

  // Props
  export let data: Data = undefined
  export let className = ''
  /**
   * CSS class string. Requires `:global` modifier to take effect. _i.e._
   * ```css
   * div :global(.chart) { }
   * ```
   * @example
   * <div>
   *     <VisSingleContainer class='chart'>
   *        ...
   *     </VisSingleContainer>
   * </div>
   *
   * @see {@link https://svelte.dev/docs/svelte-components#styles}
  */
  export { className as class }
  let config: SingleContainerConfigInterface<Data>
  $: props = $$restProps as SingleContainerConfigInterface<Data>
  $: config = { component, tooltip, annotations, ...props, onRenderComplete: handleRenderComplete }

  // Helpers
  function initChart () {
    chart = new SingleContainer<Data>(ref, config, data)
  }
  function updateChart (forceUpdate = false) {
    if (forceUpdate) chart?.update(config, null, data)
    else if (shouldUpdate) chart?.updateContainer(config)
    shouldUpdate = false
  }

  // Reactive statements
  $: if (data !== undefined) chart?.setData(data)
  // The chart merges its config with the defaults, so the props need the same merge for partial objects (e.g. `margin`) to compare equal
  $: mergedProps = mergeByReference(SingleContainerDefaultConfig, props) as Record<string, unknown>
  // `onRenderComplete` is skipped because the chart gets `handleRenderComplete`, which always calls the latest callback
  $: shouldUpdate = Object.keys(props).some(k => k !== 'onRenderComplete' && !arePropsEqual((chart?.config as Record<string, unknown>)?.[k], mergedProps[k]))
  $: if (shouldUpdate) updateChart()
  $: if (component) chart === undefined ? initChart() : updateChart(true)

  // Lifecycle and contexts
  // Child components call this after updating their data or config, so the chart re-renders.
  // The render is scheduled on the next animation frame by the core, so multiple updates get batched
  setContext('dirty', () => {
    // eslint-disable-next-line @typescript-eslint/no-floating-promises
    chart?.render()
  })

  setContext('tooltip', () => ({
    update: (t: Tooltip) => { tooltip = t },
    destroy: () => { tooltip = undefined },
  }))

  setContext('component', () => ({
    update: (c: ComponentCore<Data>) => { component = c },
    destroy: () => { component = undefined },
  }))

  setContext('annotations', () => ({
    update: (a: Annotations) => { annotations = a },
    destroy: () => { annotations = undefined },
  }))

  onDestroy(() => chart?.destroy())
</script>

<vis-single-container bind:this={ref} class={`unovis-single-container ${className}`}>
  <slot/>
</vis-single-container>


<style>
  .unovis-single-container {
    display: block;
    position: relative;
    width: 100%;
  }
</style>
