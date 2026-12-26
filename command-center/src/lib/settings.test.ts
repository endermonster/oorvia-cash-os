import { describe, expect, it } from 'vitest'
import { isoDate, isoMonth, parseBank, parseCapital, parseCogs, parseEnd, parseFixedCost, parseGstCredit, parseGstEntry, parseMove, parsePayment, parseRepaid, parseStage, parseUnmove, rupeesToPaise, type StagedProduct } from './settings'

const form = (o: Record<string, string>) => ({ get: (k: string) => (k in o ? o[k] : null) })
const PRODUCTS = [{ storeId: 'kaiven', sku: 'KV-DHS', stage: 'testing' as const }]
const STORES = ['kaiven', 'oorvia', 'selnova']

describe('rupeesToPaise', () => {
  it('reads rupees with commas, ₹ and paise', () => {
    expect(rupeesToPaise('58,050.75')).toBe(5805075)
    expect(rupeesToPaise('₹ 300')).toBe(30000)
    expect(rupeesToPaise('0.1')).toBe(10)
  })
  it('refuses junk, three decimals and negatives unless allowed', () => {
    for (const v of ['', 'abc', '1.234', '1e5', '-5']) expect(rupeesToPaise(v)).toBeNull()
    expect(rupeesToPaise('-5', { allowNegative: true })).toBe(-500)
    expect(rupeesToPaise(null)).toBeNull()
  })
})

describe('isoDate', () => {
  it('needs a real calendar day', () => {
    expect(isoDate('2026-02-28')).toBe('2026-02-28')
    expect(isoDate('2026-02-30')).toBeNull()
    expect(isoDate('21/11/2026')).toBeNull()
  })
})

describe('parseBank', () => {
  it('saves an overdraft but not a future date', () => {
    expect(parseBank(form({ amount: '-1200', date: '2026-11-21' }), '2026-11-21')).toEqual({ ok: true, value: { amount_paise: -120000, entered_on: '2026-11-21', note: null } })
    expect(parseBank(form({ amount: '100', date: '2026-11-22' }), '2026-11-21').ok).toBe(false)
  })
})

describe('parseMove and parseUnmove', () => {
  const at = (o: Partial<StagedProduct> = {}): StagedProduct[] => [{ storeId: 'kaiven', sku: 'KV-DHS', stage: 'testing', shipsFrom: null, indianSupplier: false, ...o }]
  const move = (to: string, p = at(), o: Record<string, string> = {}) => parseMove(form({ store: 'kaiven', sku: 'KV-DHS', stage: to, was: p[0].stage, ...o }), p, '2026-12-27')

  it('changes the stage alone and keeps the saved ships-from date', () => {
    expect(move('out_of_stock', at({ stage: 'live', shipsFrom: '2026-12-15' }))).toEqual({ ok: true, value: { store_id: 'kaiven', sku: 'KV-DHS', stage: 'out_of_stock', live_since: '2026-12-15', was: 'live', wasShips: '2026-12-15', india: false } })
    expect(move('passed')).toMatchObject({ value: { live_since: null } })
  })
  it('asks for a date only when a product goes live for the first time', () => {
    expect(move('live')).toEqual({ ok: false, error: 'Pick the day its orders start shipping' })
    expect(move('live', at(), { ships: '2026-12-30' })).toMatchObject({ value: { live_since: '2026-12-30' } })
    expect(move('live', at({ indianSupplier: true }))).toMatchObject({ value: { live_since: null, india: true } })
    // Back in stock with no date: its past orders shipped, and a date now would turn them into tests.
    expect(move('live', at({ stage: 'out_of_stock' }), { ships: '2026-12-27' })).toMatchObject({ value: { live_since: null } })
  })
  it('a test that ends without shipping keeps its orders as tests, and Undo takes that date off again', () => {
    expect(move('failed')).toMatchObject({ value: { live_since: '2026-12-28', wasShips: null } })
    expect(parseUnmove(form({ store: 'kaiven', sku: 'KV-DHS', stage: 'testing', ships: '', was: 'failed', wasShips: '2026-12-28' }))).toEqual({ ok: true, value: { store_id: 'kaiven', sku: 'KV-DHS', stage: 'testing', live_since: null, was: 'failed', wasShips: '2026-12-28', india: false } })
    expect(parseUnmove(form({ store: 'kaiven', sku: 'KV-DHS', stage: 'testing', ships: 'soon', was: 'failed' })).ok).toBe(false)
  })
  it('refuses a card that moved since the page loaded', () => {
    expect(move('failed', at(), { was: 'live' })).toMatchObject({ error: expect.stringMatching(/already in Testing/) })
    expect(move('shipped').ok).toBe(false)
  })
})

describe('parseCogs and parseStage', () => {
  it('only for a product that exists', () => {
    expect(parseCogs(form({ store: 'kaiven', sku: 'KV-DHS', cogs: '312.50', from: '2026-11-21' }), PRODUCTS))
      .toEqual({ ok: true, value: { store_id: 'kaiven', sku: 'KV-DHS', cogs_paise: 31250, effective_from: '2026-11-21' } })
    expect(parseCogs(form({ store: 'oorvia', sku: 'KV-DHS', cogs: '300', from: '2026-11-21' }), PRODUCTS).ok).toBe(false)
    const stage = (o: Record<string, string>, products: Parameters<typeof parseStage>[1] = PRODUCTS) => {
      const r = parseStage(form({ store: 'kaiven', sku: 'KV-DHS', ...o }), products, '2026-12-24')
      return r.ok ? r.value.live_since : r.error
    }
    expect(stage({ stage: 'live', ships: '2026-12-20' })).toBe('2026-12-20')
    expect(stage({ stage: 'live' })).toMatch(/needs the date/)
    expect(stage({ stage: 'live', ships: '2026-02-30' })).toMatch(/real date/)
    expect(stage({ stage: 'testing' })).toBeNull()
    expect(stage({ stage: 'paused' })).toBe('Unknown stage')
    expect(stage({ stage: 'failed' })).toBe('2026-12-25') // a test that never shipped: its orders stay tests
    expect(stage({ stage: 'failed' }, [{ storeId: 'kaiven', sku: 'KV-DHS', stage: 'live' }])).toBeNull()
    expect(stage({ stage: 'passed' })).toBeNull() // still waiting for stock
    expect(stage({ stage: 'out_of_stock' }, [{ storeId: 'kaiven', sku: 'KV-DHS', stage: 'passed' }])).toBe('2026-12-25')
    // An Indian supplier ships from the start: no date to give, and no order to keep as a test.
    expect(stage({ stage: 'live', india: 'on' })).toBeNull()
    expect(stage({ stage: 'failed', india: 'on' })).toBeNull()
    expect(parseStage(form({ store: 'kaiven', sku: 'KV-DHS', stage: 'testing', india: 'on' }), PRODUCTS, '2026-12-24')).toMatchObject({ value: { stage: 'testing', indian_supplier: true } })
  })
})

describe('parseFixedCost', () => {
  const base = { name: 'Shopify plan', store: 'kaiven', amount: '1994', frequency: 'monthly', start: '2027-03-07' }
  it('a monthly store cost, GST ticked', () => {
    expect(parseFixedCost(form({ ...base, gst: 'on', end: '2027-12-06' }), STORES)).toEqual({
      ok: true,
      value: { store_id: 'kaiven', name: 'Shopify plan', amount_paise: 199400, frequency: 'monthly', start_date: '2027-03-07', end_date: '2027-12-06', gst_inclusive: true, rcm: false, note: null },
    })
  })
  it('a shared cost has no store; a one-time cost drops any end date', () => {
    const r = parseFixedCost(form({ ...base, store: '', frequency: 'one-time', end: '2027-04-01' }), STORES)
    expect(r.ok && r.value.store_id).toBeNull()
    expect(r.ok && r.value.end_date).toBeNull()
  })
  it('refuses an unknown store, zero, an end before the start', () => {
    expect(parseFixedCost(form({ ...base, store: 'avesto' }), STORES).ok).toBe(false)
    expect(parseFixedCost(form({ ...base, amount: '0' }), STORES).ok).toBe(false)
    expect(parseFixedCost(form({ ...base, end: '2027-03-06' }), STORES)).toEqual({ ok: false, error: 'End date is before the start date' })
  })
  it('a quarterly cost keeps its end date', () => {
    const r = parseFixedCost(form({ ...base, frequency: 'quarterly', end: '2027-12-06' }), STORES)
    expect(r.ok && [r.value.frequency, r.value.end_date]).toEqual(['quarterly', '2027-12-06'])
    expect(parseFixedCost(form({ ...base, frequency: 'yearly' }), STORES).ok).toBe(false)
  })
  it('flags a foreign bill as RCM, never with GST inside it', () => {
    const r = parseFixedCost(form({ ...base, store: '', rcm: 'on' }), STORES)
    expect(r.ok && r.value.rcm).toBe(true)
    expect(parseFixedCost(form({ ...base, rcm: 'on', gst: 'on' }), STORES).ok).toBe(false)
  })
})

describe('parseEnd', () => {
  it('needs a positive id and a date', () => {
    expect(parseEnd(form({ id: '7', end: '2026-12-31' }))).toEqual({ ok: true, value: { id: 7, end_date: '2026-12-31' } })
    expect(parseEnd(form({ id: '0', end: '2026-12-31' })).ok).toBe(false)
    expect(parseEnd(form({ id: '7', end: '' })).ok).toBe(false)
    expect(parseEnd(form({ id: '7', open: 'on' }))).toEqual({ ok: true, value: { id: 7, end_date: null } })
  })
})

describe('GST inputs', () => {
  it('isoMonth needs a real month', () => {
    expect(isoMonth('2026-11')).toBe('2026-11')
    expect(isoMonth('2026-13')).toBeNull()
    expect(isoMonth('2026-11-01')).toBeNull()
  })
  it('an entry works its GST out from taxable × rate', () => {
    expect(parseGstEntry(form({ month: '2026-11', kind: 'itc', source: 'Amazon', taxable: '1000.50', rate: '18' }))).toEqual({
      ok: true, value: { month: '2026-11-01', kind: 'itc', source: 'Amazon', description: null, taxable_paise: 100050, rate: 18, gst_paise: 18009, note: null },
    })
    expect(parseGstEntry(form({ month: '2026-11', kind: 'refund', source: 'x', taxable: '1', rate: '18' })).ok).toBe(false)
    expect(parseGstEntry(form({ month: '2026-11', kind: 'itc', source: '', taxable: '1', rate: '18' })).ok).toBe(false)
    expect(parseGstEntry(form({ month: '2026-11', kind: 'itc', source: 'x', taxable: '1', rate: '118' })).ok).toBe(false)
  })
  it('a credit ledger balance is for a month already over', () => {
    expect(parseGstCredit(form({ month: '2026-10', balance: '17,369.99' }), '2026-11')).toEqual({ ok: true, value: { month: '2026-10-01', balance_paise: 1736999, note: null } })
    expect(parseGstCredit(form({ month: '2026-11', balance: '1' }), '2026-11').ok).toBe(false)
  })
  it('the credit balance can come as the portal shows it: three heads, a blank one is 0', () => {
    const r = parseGstCredit(form({ month: '2026-10', igst: '₹17,369.99', cgst: '10.01', sgst: '' }), '2026-11')
    expect(r.ok && r.value.balance_paise).toBe(1738000)
    expect(parseGstCredit(form({ month: '2026-10', igst: '0' }), '2026-11').ok).toBe(true)
    expect(parseGstCredit(form({ month: '2026-10', igst: '', cgst: '', sgst: '' }), '2026-11').ok).toBe(false)
    expect(parseGstCredit(form({ month: '2026-10', igst: '100', cgst: 'x' }), '2026-11').ok).toBe(false)
  })
})

describe('capital inputs', () => {
  const loan = { kind: 'loan', name: 'Laxman Khemani', amount: '265000', received: '2026-04-21', due: '2026-05-31' }
  it('a loan keeps interest as a fraction (blank is none) and a due date; partner capital has neither', () => {
    expect(parseCapital(form({ ...loan, rate: '' }))).toEqual({
      ok: true, value: { kind: 'loan', name: 'Laxman Khemani', amount_paise: 26500000, received_on: '2026-04-21', interest_rate: 0, due_on: '2026-05-31', repaid_paise: 0, note: null },
    })
    const r = parseCapital(form({ ...loan, rate: '12' }))
    expect(r.ok && r.value.interest_rate).toBe(0.12)
    const p = parseCapital(form({ ...loan, kind: 'partner', rate: '12' }))
    expect(p.ok && [p.value.interest_rate, p.value.due_on]).toEqual([null, null])
  })
  it('refuses a due date before the money came in, and junk repaid amounts', () => {
    expect(parseCapital(form({ ...loan, due: '2026-04-01' })).ok).toBe(false)
    expect(parseRepaid(form({ id: '1', repaid: '50,000' }))).toEqual({ ok: true, value: { id: 1, repaid_paise: 5000000 } })
    expect(parseRepaid(form({ id: '1', repaid: '-5' })).ok).toBe(false)
  })
  it('a restored entry keeps what was repaid; a repayment must be above zero', () => {
    const r = parseCapital(form({ ...loan, repaid: '50000.00' }))
    expect(r.ok && r.value.repaid_paise).toBe(5000000)
    expect(parseCapital(form({ ...loan, repaid: '265001' })).ok).toBe(false)
    expect(parsePayment(form({ id: '1', paid: '₹50,000' }))).toEqual({ ok: true, value: { id: 1, paid_paise: 5000000 } })
    expect(parsePayment(form({ id: '1', paid: '0' })).ok).toBe(false)
  })
})
