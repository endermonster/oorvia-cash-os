import { describe, expect, it } from 'vitest'
import { vfFileKind } from './detect'
import { SHIPMENT_COLUMNS } from './shipments'
import { TXN_COLUMNS } from './transactions'

describe('vfFileKind', () => {
  it('reads the header row only, whatever the order, quotes, BOM or line ends', () => {
    expect(vfFileKind(`\ufeff"AWB","${[...SHIPMENT_COLUMNS].reverse().join('","')}"\r\n"cut off mid`)).toBe('shipments')
    expect(vfFileKind(`${TXN_COLUMNS.join(',')},Payment Type\n1,2`)).toBe('transactions')
  })
  it('refuses anything else', () => {
    expect([vfFileKind(''), vfFileKind('Name,Email\na,b'), vfFileKind('"unclosed'), vfFileKind(SHIPMENT_COLUMNS.slice(1).join(','))]).toEqual([null, null, null, null])
  })
})
