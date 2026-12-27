import { describe, expect, it } from 'vitest'
import type { SettingsFixedCost } from './settings-load'
import { checkedLines, dayText, filing, groupCosts, importedText, money, settingsDue, txnState, whenText, whole } from './settings-view'

const TODAY = '2026-12-24'
const seed = (month: string) => ({ month })
const vf = { stale: false, phrase: 'was last imported today' }

describe('filing', () => {
  it('asks for the month after the latest one marked, and knows when it is late', () => {
    expect(filing([seed('2026-10'), seed('2026-09')], TODAY)).toEqual({
      through: '2026-10', todo: { month: '2026-11', due: '2026-12-20', late: true }, next: { month: '2026-12', due: '2027-01-20' },
    })
    expect(filing([seed('2026-10')], '2026-12-20').todo?.late).toBe(false)
  })
  it('takes missed months in order, asks nothing once caught up, and starts at last month when none is marked', () => {
    expect(filing([seed('2026-08')], TODAY).todo?.month).toBe('2026-09')
    expect(filing([seed('2026-11')], TODAY).todo).toBeNull()
    expect(filing([], TODAY)).toMatchObject({ through: null, todo: { month: '2026-11' } })
  })
  it('crosses the year', () => {
    expect(filing([seed('2026-11')], '2027-01-02').todo).toEqual({ month: '2026-12', due: '2027-01-20', late: false })
  })
})

describe('settingsDue', () => {
  const late = filing([seed('2026-10')], TODAY), filed = filing([seed('2026-11')], TODAY)
  it('names a late return, and nothing when all three are current', () => {
    expect(settingsDue({ gst: late, bankOn: TODAY, vf, txn: vf, today: TODAY })).toEqual(['gst'])
    expect(settingsDue({ gst: filed, bankOn: '2026-12-17', vf, txn: vf, today: TODAY })).toEqual([])
  })
  it('ranks a return not due yet after data that is already wrong', () => {
    expect(settingsDue({ gst: filing([seed('2026-10')], '2026-12-05'), bankOn: '2026-11-20', vf: { stale: true }, txn: vf, today: '2026-12-05' })).toEqual(['vf', 'bank', 'gst'])
  })
  it('asks for the files while the transactions are old, failed or missing', () => {
    const run = (finishedAt: string, saved = true) => txnState({ source: 'vf_transactions', finishedAt, ok: false, saved }, TODAY, 2)
    const due = (txn: ReturnType<typeof run>) => settingsDue({ gst: filed, bankOn: TODAY, vf, txn, today: TODAY })
    expect(due(run('2026-12-22T06:00:00Z'))).toEqual([])
    for (const x of [run('2026-12-21T06:00:00Z'), run('2026-12-24T01:00:00Z', false), txnState(null, TODAY, 2)]) expect(due(x)).toEqual(['vf'])
  })
  it('asks for a first balance and a first return', () => {
    expect(settingsDue({ gst: filing([], TODAY), bankOn: null, vf, txn: vf, today: TODAY })).toEqual(['gst', 'bank'])
  })
})

describe('groupCosts', () => {
  const cost = (id: number, o: Partial<SettingsFixedCost>): SettingsFixedCost => ({ id, storeId: null, name: `c${id}`, amountPaise: 100000, frequency: 'monthly', startDate: '2026-05-01', endDate: null, gstInclusive: false, rcm: false, note: null, ...o })
  it('puts every cost in exactly one group, biggest per month first', () => {
    const g = groupCosts([
      cost(1, {}), cost(2, { frequency: 'quarterly', amountPaise: 4237300 }), cost(3, { startDate: '2027-03-07' }), cost(4, { endDate: '2026-05-30' }),
      cost(5, { frequency: 'one-time' }), cost(6, { endDate: TODAY }), cost(7, { frequency: 'one-time', startDate: '2027-01-01' }),
    ], TODAY)
    expect([g.now, g.later, g.old].map((x) => x.map((c) => c.id))).toEqual([[2, 1, 6], [7, 3], [4, 5]])
  })
})

describe('words', () => {
  it('money, days and moments', () => {
    expect([money(5805075), money(170900), money(-5000), whole(1983767)]).toEqual(['₹58,050.75', '₹1,709', '−₹50', '₹19,838'])
    expect([dayText('2026-12-20', TODAY), dayText('2027-03-07', TODAY)]).toEqual(['20 Dec', '7 Mar 2027'])
    expect([whenText('2026-12-23T19:59:00Z', TODAY), whenText('2026-12-23T07:00:00Z', TODAY)]).toEqual(['today, 1:29 am', 'yesterday, 12:30 pm'])
  })
  it('what a check found and what an import did', () => {
    const s = { shipments: { new: 1, changed: 4 }, transactions: { new: 31, changed: 0, walletPaise: 5652259 } }
    expect(checkedLines(s)).toEqual(['Shipments: 1 new, 4 with a new status', 'Transactions: 31 new'])
    expect(importedText(s)).toBe('Imported 1 new shipment, 4 new statuses and 31 new transactions. The vFulfill wallet is ₹56,522.59.')
    expect(checkedLines({ shipments: { new: 0, changed: 0 } })).toEqual(['Shipments: nothing new'])
    expect(importedText({ shipments: { new: 0, changed: 0 } })).toBe('Imported 0 new shipments.')
  })
})
