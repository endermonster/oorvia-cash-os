import { beforeEach, describe, expect, it, vi } from 'vitest'

/** A few tables in memory, answering the calls the actions make. */
type Row = Record<string, unknown>
const h = vi.hoisted(() => ({ db: {} as Record<string, Record<string, unknown>[]>, nextId: 100, signedIn: true }))
vi.mock('server-only', () => ({}))
vi.mock('next/cache', () => ({ refresh: () => {}, updateTag: () => {}, revalidateTag: () => {}, cacheLife: () => {}, cacheTag: () => {} }))
vi.mock('@/lib/auth/server', () => ({ allowedUser: async () => (h.signedIn ? { id: 'u' } : null) }))
vi.mock('@/lib/supabase', () => {
  const from = (table: string) => {
    const rows = () => (h.db[table] ??= [])
    const filters: ((r: Row) => boolean)[] = []
    let op: 'select' | 'insert' | 'update' | 'delete' = 'select', patch: Row = {}, one = false, from = 0, to = Infinity
    const q = {
      select: () => q, order: () => q, range: (a: number, b: number) => { from = a; to = b + 1; return q }, limit: (n: number) => { to = n; return q },
      eq: (k: string, v: unknown) => { filters.push((r) => r[k] === v); return q },
      is: (k: string, v: unknown) => { filters.push((r) => r[k] === v); return q },
      insert: (v: Row) => { op = 'insert'; patch = { id: h.nextId++, ...v }; return q },
      upsert: (v: Row, o?: { ignoreDuplicates?: boolean }) => { if (o?.ignoreDuplicates && rows().some((r) => r.month === v.month)) { op = 'select'; filters.push(() => false); return q } h.db[table] = rows().filter((r) => r.month !== v.month); op = 'insert'; patch = v; return q },
      update: (v: Row) => { op = 'update'; patch = v; return q },
      delete: () => { op = 'delete'; return q },
      single: () => { one = true; return q }, maybeSingle: () => { one = true; return q },
      then: (ok: (r: { data: unknown; error: null }) => unknown) => {
        let hit = rows().filter((r) => filters.every((f) => f(r))).slice(from, to)
        if (op === 'insert') { rows().push(patch); hit = [patch] }
        if (op === 'update') hit.forEach((r) => Object.assign(r, patch))
        if (op === 'delete') h.db[table] = rows().filter((r) => !hit.includes(r))
        return Promise.resolve({ data: one ? hit[0] ?? null : hit, error: null }).then(ok)
      },
    }
    return q
  }
  return { supabase: () => ({ from }) }
})

import * as actions from './actions'

const form = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f }
const undo = (r: actions.ActionState) => actions[r!.undo!.action](null, form(r!.undo!.fields))
/** The rows without what a re-insert changes. */
const bare = (t: string) => h.db[t].map((r) => ({ ...r, id: undefined }))

const COST = { id: 1, store_id: 'kaiven', name: 'Shopify plan', amount_paise: 199450, frequency: 'monthly', start_date: '2026-03-07', end_date: null, gst_inclusive: false, rcm: true, note: 'offer' }
const LOAN = { id: 1, kind: 'loan', name: 'Lender', amount_paise: 26500000, received_on: '2026-04-21', interest_rate: 0.125, due_on: '2026-05-31', repaid_paise: 1000000, note: null }
const GST = { id: 1, month: '2026-10-01', kind: 'itc', source: 'Amazon Business', description: 'tape', taxable_paise: 100000, rate: 18, gst_paise: 18000, note: null }
beforeEach(() => {
  h.signedIn = true
  h.db = {
    cc_stores: [{ id: 'kaiven' }], cc_bank_balances: [], cc_fixed_costs: [{ ...COST }], cc_capital: [{ ...LOAN }], cc_gst_entries: [{ ...GST }],
    cc_gst_credit: [{ month: '2026-10-01', balance_paise: 1990600, note: 'first' }],
  }
})

describe('Undo puts back exactly what was there', () => {
  it.each([
    ['cc_fixed_costs', () => actions.deleteFixedCost(null, form({ id: '1' }))],
    ['cc_fixed_costs', () => actions.endFixedCost(null, form({ id: '1', end: '2026-06-30' }))],
    ['cc_fixed_costs', () => actions.addFixedCost(null, form({ store: '', name: 'Claude', amount: '1986', frequency: 'monthly', start: '2026-06-30' }))],
    ['cc_capital', () => actions.deleteCapital(null, form({ id: '1' }))],
    ['cc_capital', () => actions.addRepayment(null, form({ id: '1', paid: '50,000' }))],
    ['cc_capital', () => actions.addCapital(null, form({ kind: 'partner', name: 'P', amount: '100', received: '2026-06-01' }))],
    ['cc_gst_entries', () => actions.deleteGstEntry(null, form({ id: '1' }))],
    ['cc_gst_entries', () => actions.addGstEntry(null, form({ month: '2026-11', kind: 'rcm', source: 'App', taxable: '10', rate: '18' }))],
    ['cc_gst_credit', () => actions.deleteGstCredit(null, form({ month: '2026-10' }))],
    ['cc_gst_credit', () => actions.saveGstCredit(null, form({ month: '2026-10', igst: '5', cgst: '', sgst: '' }))],
    ['cc_gst_credit', () => actions.saveGstCredit(null, form({ month: '2026-09', balance: '5' }))],
    ['cc_bank_balances', () => actions.saveBank(null, form({ amount: '-58,050.75', date: '2026-06-01' }))],
  ])('%s #%#', async (table, save) => {
    const before = bare(table)
    const r = await save()
    expect(r).toMatchObject({ ok: true })
    expect(bare(table)).not.toEqual(before)
    expect(await undo(r)).toMatchObject({ ok: true })
    expect(bare(table)).toEqual(before)
  })
})

describe('Undo leaves something newer alone', () => {
  it.each([
    ['a second repayment', 'cc_capital', () => actions.addRepayment(null, form({ id: '1', paid: '50000' })), () => actions.addRepayment(null, form({ id: '1', paid: '1' }))],
    ['a corrected balance', 'cc_gst_credit', () => actions.saveGstCredit(null, form({ month: '2026-10', balance: '5' })), () => actions.saveGstCredit(null, form({ month: '2026-10', balance: '6' }))],
    ['a corrected first balance', 'cc_gst_credit', () => actions.saveGstCredit(null, form({ month: '2026-09', balance: '5' })), () => actions.saveGstCredit(null, form({ month: '2026-09', balance: '6' }))],
    ['a month marked again', 'cc_gst_credit', () => actions.deleteGstCredit(null, form({ month: '2026-10' })), () => actions.saveGstCredit(null, form({ month: '2026-10', balance: '6' }))],
    ['a corrected note', 'cc_gst_credit', () => actions.saveGstCredit(null, form({ month: '2026-10', balance: '5' })), () => actions.saveGstCredit(null, form({ month: '2026-10', balance: '5', note: 'new' }))],
    ['a note on a first balance', 'cc_gst_credit', () => actions.saveGstCredit(null, form({ month: '2026-09', balance: '5', note: 'a' })), () => actions.saveGstCredit(null, form({ month: '2026-09', balance: '5', note: 'b' }))],
    ['a repayment on a new loan', 'cc_capital', () => actions.addCapital(null, form({ kind: 'loan', name: 'New', amount: '100', received: '2026-06-01' })), () => actions.addRepayment(null, form({ id: String(h.db.cc_capital[1].id), paid: '40' }))],
    ['a last day on a new cost', 'cc_fixed_costs', () => actions.addFixedCost(null, form({ store: '', name: 'Claude', amount: '1986', frequency: 'monthly', start: '2026-06-01' })), () => actions.endFixedCost(null, form({ id: String(h.db.cc_fixed_costs[1].id), end: '2026-07-31' }))],
    ['another last day', 'cc_fixed_costs', () => actions.endFixedCost(null, form({ id: '1', end: '2026-06-30' })), () => actions.endFixedCost(null, form({ id: '1', end: '2026-07-31' }))],
  ])('%s', async (_name, table, first, second) => {
    const r = await first()
    expect(await second()).toMatchObject({ ok: true })
    const after = bare(table)
    expect(await undo(r)).toMatchObject({ ok: false, message: 'This was changed since, so it was left alone.' })
    expect(bare(table)).toEqual(after)
  })
})

describe('repayments', () => {
  it('a wrong total can be corrected on a repaid loan, and that can be undone', async () => {
    h.db.cc_capital[0].repaid_paise = 26500000
    const r = await actions.saveRepaid(null, form({ id: '1', repaid: '5000', was: '265000.00' }))
    expect(r).toMatchObject({ ok: true, message: 'Total repaid is now ₹5,000.' })
    expect(await actions.saveRepaid(null, form({ id: '1', repaid: '9', was: '265000.00' }))).toMatchObject({ ok: false })
    await undo(r)
    expect(h.db.cc_capital[0].repaid_paise).toBe(26500000)
  })
  it('add to what was already repaid, never past the loan', async () => {
    expect(await actions.addRepayment(null, form({ id: '1', paid: '50000' }))).toMatchObject({ ok: true, message: 'Saved. ₹60,000 of ₹2,65,000 repaid to Lender.' })
    expect(h.db.cc_capital[0].repaid_paise).toBe(6000000)
    expect(await actions.addRepayment(null, form({ id: '1', paid: '205001' }))).toMatchObject({ ok: false, message: 'That is more than the ₹2,05,000 left to repay.' })
    expect(await actions.addRepayment(null, form({ id: '1', paid: '205000' }))).toMatchObject({ ok: true, message: 'Saved. Lender is repaid in full.' })
  })
})

it('nothing is written without a session', async () => {
  h.signedIn = false
  const before = structuredClone(h.db)
  for (const a of [actions.saveBank, actions.deleteBank, actions.addRepayment, actions.deleteCapital, actions.deleteFixedCost, actions.deleteGstCredit, actions.deleteGstEntry]) {
    expect(await a(null, form({ id: '1', month: '2026-10', amount: '1', paid: '1', date: '2026-06-01' }))).toMatchObject({ ok: false })
  }
  expect(h.db).toEqual(before)
})
