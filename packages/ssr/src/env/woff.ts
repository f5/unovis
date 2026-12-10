/** WOFF 1.0 → TTF/OTF conversion.
 *
 * resvg only reads TTF/OTF, while `@fontsource/inter` ships WOFF. A WOFF file
 * is an sfnt with each table optionally zlib-compressed, so unpacking it is
 * just inflating the tables and rewriting the table directory.
 * https://www.w3.org/TR/WOFF/
 */
import { inflateSync } from 'node:zlib'

import {
  WOFF_SIGNATURE,
  WOFF_HEADER_SIZE,
  WOFF_TABLE_ENTRY_SIZE,
  SFNT_HEADER_SIZE,
  SFNT_TABLE_ENTRY_SIZE,
  NAME_TAG,
  NAME_HEADER_SIZE,
  NAME_RECORD_SIZE,
  NAME_ID_FAMILY,
  PLATFORM_MAC,
} from './constants.js'

interface SfntTable { tag: number; checksum: number; data: Buffer }

/** OpenType table checksum: the sum of big-endian uint32 words, zero-padded */
const tableChecksum = (data: Buffer): number => {
  const padded = Buffer.alloc(Math.ceil(data.length / 4) * 4)
  data.copy(padded)
  let sum = 0
  for (let i = 0; i < padded.length; i += 4) sum = (sum + padded.readUInt32BE(i)) >>> 0
  return sum
}

/** Rewrite the family name (name ID 1) of a `name` table */
function renameFamily (name: Buffer, family: string): Buffer {
  const count = name.readUInt16BE(2)
  const stringsStart = name.readUInt16BE(4)
  const records = Array.from({ length: count }, (_, i) => {
    const record = NAME_HEADER_SIZE + i * NAME_RECORD_SIZE
    const platform = name.readUInt16BE(record)
    const nameId = name.readUInt16BE(record + 6)
    const start = stringsStart + name.readUInt16BE(record + 10)
    const value = nameId !== NAME_ID_FAMILY
      ? name.subarray(start, start + name.readUInt16BE(record + 8))
      // Mac records are single-byte; Unicode and Windows records are UTF-16BE
      : platform === PLATFORM_MAC ? Buffer.from(family, 'latin1') : Buffer.from(family, 'utf16le').swap16()
    return { meta: name.subarray(record, record + 8), value }
  })

  const header = Buffer.alloc(NAME_HEADER_SIZE + count * NAME_RECORD_SIZE)
  header.writeUInt16BE(0, 0)
  header.writeUInt16BE(count, 2)
  header.writeUInt16BE(header.length, 4)
  let stringOffset = 0
  records.forEach(({ meta, value }, i) => {
    const record = NAME_HEADER_SIZE + i * NAME_RECORD_SIZE
    meta.copy(header, record)
    header.writeUInt16BE(value.length, record + 8)
    header.writeUInt16BE(stringOffset, record + 10)
    stringOffset += value.length
  })
  return Buffer.concat([header, ...records.map(r => r.value)])
}

/** Convert WOFF to sfnt. `family` renames the font family, e.g. to group
 * fontsource's "Inter Medium" and "Inter SemiBold" faces under "Inter":
 * resvg snaps weights within a family, so a weight that lives in its own
 * family is replaced by the nearest one that doesn't. */
export function woffToSfnt (woff: Buffer, family?: string): Buffer {
  if (woff.readUInt32BE(0) !== WOFF_SIGNATURE) throw new Error('not a WOFF 1.0 file')

  const flavor = woff.readUInt32BE(4)
  const numTables = woff.readUInt16BE(12)
  const tables: SfntTable[] = Array.from({ length: numTables }, (_, i) => {
    const entry = WOFF_HEADER_SIZE + i * WOFF_TABLE_ENTRY_SIZE
    const tag = woff.readUInt32BE(entry)
    const offset = woff.readUInt32BE(entry + 4)
    const compLength = woff.readUInt32BE(entry + 8)
    const origLength = woff.readUInt32BE(entry + 12)
    const raw = woff.subarray(offset, offset + compLength)
    const data = compLength < origLength ? inflateSync(raw) : raw
    if (data.length !== origLength) throw new Error('corrupt WOFF table')
    if (family && tag === NAME_TAG) {
      const renamed = renameFamily(data, family)
      return { tag, checksum: tableChecksum(renamed), data: renamed }
    }
    return { tag, checksum: woff.readUInt32BE(entry + 16), data }
  })

  // Binary-search hints required by the sfnt table directory
  const searchPow = Math.floor(Math.log2(numTables))
  const searchRange = 2 ** searchPow * SFNT_TABLE_ENTRY_SIZE
  const header = Buffer.alloc(SFNT_HEADER_SIZE + numTables * SFNT_TABLE_ENTRY_SIZE)
  header.writeUInt32BE(flavor, 0)
  header.writeUInt16BE(numTables, 4)
  header.writeUInt16BE(searchRange, 6)
  header.writeUInt16BE(searchPow, 8)
  header.writeUInt16BE(numTables * SFNT_TABLE_ENTRY_SIZE - searchRange, 10)

  const chunks = [header]
  let offset = header.length
  tables.forEach((table, i) => {
    const entry = SFNT_HEADER_SIZE + i * SFNT_TABLE_ENTRY_SIZE
    header.writeUInt32BE(table.tag, entry)
    header.writeUInt32BE(table.checksum, entry + 4)
    header.writeUInt32BE(offset, entry + 8)
    header.writeUInt32BE(table.data.length, entry + 12)
    // Tables are 4-byte aligned
    const padded = Buffer.alloc(Math.ceil(table.data.length / 4) * 4)
    table.data.copy(padded)
    chunks.push(padded)
    offset += padded.length
  })
  return Buffer.concat(chunks)
}
