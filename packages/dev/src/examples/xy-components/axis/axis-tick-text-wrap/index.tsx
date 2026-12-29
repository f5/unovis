import React from 'react'
import { VisXYContainer, VisLine, VisAxis } from '@unovis/react'
import { ExampleViewerDurationProps } from '@src/components/ExampleViewer/index'

export const title = 'Tick Text Wrap'
export const subTitle = 'Wrapped multi-word tick labels keep their spaces'

type DataRecord = { x: Date; y: number }

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const pad = (n: number): string => `${n}`.padStart(2, '0')

/** Formats UTC time so the label is the same in every timezone, e.g. `Sep 20 04:53 PM` */
const formatTick = (tick: number | Date): string => {
  const date = new Date(+tick)
  const hours = date.getUTCHours()
  return `${MONTHS[date.getUTCMonth()]} ${pad(date.getUTCDate())} ${pad(hours % 12 || 12)}:${pad(date.getUTCMinutes())} ${hours < 12 ? 'AM' : 'PM'}`
}

const start = Date.UTC(2026, 8, 20, 16, 50)
const tickValues = [0, 3, 6, 9].map(h => start + h * 60 * 60 * 1000)
const data: DataRecord[] = Array.from({ length: 8 }, (_, i) => ({
  x: new Date(start + i * 90 * 60 * 1000),
  y: 20 + ((i * 37) % 50),
}))

export const component = (props: ExampleViewerDurationProps): React.ReactNode => {
  return (<>
    <p style={{ fontSize: 18 }}>
      The tick labels below are narrower than their text, so each one wraps onto two lines at the space.
      The rendered text should still read exactly like the string returned by <code>tickFormat</code>,
      for example <code>Sep 20 04:50 PM</code>.
    </p>
    <VisXYContainer<DataRecord> data={data} margin={{ top: 5, left: 5 }} height={180}>
      <VisLine x={(d: DataRecord) => d.x} y={(d: DataRecord) => d.y} duration={props.duration}/>
      <VisAxis type='x' tickValues={tickValues} tickTextWidth={60} tickFormat={formatTick} duration={props.duration}/>
      <VisAxis type='y' numTicks={4} duration={props.duration}/>
    </VisXYContainer>
  </>
  )
}
