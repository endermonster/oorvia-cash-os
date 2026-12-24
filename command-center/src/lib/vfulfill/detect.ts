import { parseCsv } from '../csv'
import { SHIPMENT_COLUMNS } from './shipments'
import { TXN_COLUMNS } from './transactions'

/** Which vFulfill export a file is, from its header row alone. Null: neither. Pure, so the browser runs it too. */
export function vfFileKind(text: string): 'shipments' | 'transactions' | null {
  let header: string[]
  try {
    header = parseCsv(text.split(/\r?\n/, 1)[0])[0] ?? []
  } catch {
    return null
  }
  const has = (columns: string[]) => columns.every((c) => header.includes(c))
  return has(SHIPMENT_COLUMNS) ? 'shipments' : has(TXN_COLUMNS) ? 'transactions' : null
}
