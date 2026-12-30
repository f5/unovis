<script lang="ts">
  import VisXYContainer from '../../dist/containers/xy-container/xy-container.svelte'
  import VisLine from '../../dist/components/line/line.svelte'

  const data = [1, 2]
  const x = (d: number): number => d
  const events: string[] = []
  const xDomain: [number, number] = [0, 5]
  let height = 200
  let margin: { top?: number; left?: number } = { top: 5, left: 5 }
  let numRenders = 0
  let renderedMargin: unknown

  export function update (action: string): void {
    if (action === 'height') height = 300
    if (action === 'mutate-margin') margin.top = 10
    if (action === 'remove-margin-side') margin = { top: 10 }
    if (action === 'mutate-domain') xDomain[1] = 10
  }

  export function getState (): { numRenders: number; events: string[]; margin: unknown } {
    return { numRenders, events, margin: renderedMargin }
  }
</script>

<!-- The callback updates the state, so the partial `margin` is a new but equal object after every render -->
<VisXYContainer
  {data}
  {height}
  {xDomain}
  margin={{ ...margin, right: numRenders * 0 }}
  onRenderComplete={(_, m) => { renderedMargin = m; numRenders += 1 }}
  on:load={() => events.push('load')}
  on:render={() => events.push('render')}
  on:redraw={() => events.push('redraw')}
>
  <VisLine {x} y={x} duration={0}/>
</VisXYContainer>
