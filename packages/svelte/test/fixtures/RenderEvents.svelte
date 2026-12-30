<script lang="ts">
  import VisSingleContainer from '../../dist/containers/single-container/single-container.svelte'
  import VisDonut from '../../dist/components/donut/donut.svelte'

  const data = [1, 2]
  const value = (d: number): number => d
  const events: string[] = []
  let height = 200
  let numRenders = 0

  export function update (): void {
    height = 300
  }

  export function getState (): { numRenders: number; events: string[] } {
    return { numRenders, events }
  }
</script>

<!-- The callback updates the state, so `margin` is a new but equal object after every render -->
<VisSingleContainer
  {data}
  {height}
  margin={{ top: numRenders * 0, bottom: 0, left: 0, right: 0 }}
  onRenderComplete={() => { numRenders += 1 }}
  on:load={() => events.push('load')}
  on:render={() => events.push('render')}
  on:redraw={() => events.push('redraw')}
>
  <VisDonut {value} duration={0}/>
</VisSingleContainer>
