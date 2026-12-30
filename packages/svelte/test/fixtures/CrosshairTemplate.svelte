<script lang="ts">
  import VisXYContainer from '../../dist/containers/xy-container/xy-container.svelte'
  import VisLine from '../../dist/components/line/line.svelte'
  import VisCrosshair from '../../dist/components/crosshair/crosshair.svelte'

  const data = [1, 2]
  const x = (d: number): number => d
  let template: ((d: number) => string) | undefined
  let numRenders = 0

  export function update (): void {
    template = d => `Value: ${d}`
  }

  export function getState (): { numRenders: number } {
    return { numRenders }
  }
</script>

<VisXYContainer {data} height={200} onRenderComplete={() => { numRenders += 1 }}>
  <VisLine {x} y={x} duration={0}/>
  <VisCrosshair {x} y={x} {template}/>
</VisXYContainer>
