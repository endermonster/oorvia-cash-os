import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('next/server', () => ({ connection: async () => {} }))
// The page reads settings only against the real database (its getChrome mock says supabase too).
vi.stubEnv('DATA_SOURCE', 'supabase')
vi.useFakeTimers({ now: new Date('2026-12-24T06:00:00Z'), toFake: ['Date'] })
vi.mock('./actions', () => {
  const a = async () => null
  return Object.fromEntries(['addCapital', 'addFixedCost', 'addGstEntry', 'addRepayment', 'deleteBank', 'deleteCapital', 'deleteFixedCost', 'deleteGstCredit', 'deleteGstEntry', 'endFixedCost', 'importVf', 'saveBank', 'saveGstCredit', 'saveRepaid', 'undoMove'].map((k) => [k, a]))
})
vi.mock('@/components/TopBar', () => ({ TopBar: () => null, VF_STALE_DAYS: 2 }))
vi.mock('@/lib/auth/server', () => ({ requireUser: async () => ({ id: 'u' }) }))
vi.mock('@/lib/cached', () => ({ cachedGst: async () => { throw new Error('GST down') } }))
vi.mock('@/lib/data', async () => {
  const { MOCK } = await import('@/lib/mock')
  const d = { ...MOCK, source: 'supabase', now: new Date('2026-12-24T06:00:00Z'), sync: { ...MOCK.sync, vfulfillImportDaysAgo: 0, vfulfillMissingStores: [], vfulfillOverdueOrders: 0, vfulfillOpenShipments: 0 } }
  return { getChrome: async () => d, getData: async () => d }
})
const load = vi.hoisted(() => ({ fail: false }))
vi.mock('@/lib/settings-load', () => ({
  loadSettings: async () => {
    if (load.fail) throw new Error('down')
    return {
      fixedCosts: [{ id: 1, storeId: null, name: 'Shopify plan', amountPaise: 199400, frequency: 'monthly', startDate: '2026-01-05', endDate: null, gstInclusive: false, rcm: false, note: null }],
      bank: [{ amountPaise: 170900, enteredOn: '2026-12-24', note: null }],
      vfRuns: { shipments: { source: 'vf_shipments', finishedAt: '2026-12-23T19:59:00Z', ok: true, saved: true }, transactions: { source: 'vf_transactions', finishedAt: '2026-12-23T19:58:00Z', ok: false, saved: true } },
      gst: { seeds: [{ month: '2026-10', balancePaise: 1990600, note: null }], entries: [] },
      capital: [{ id: 1, kind: 'loan', name: 'Lender', amountPaise: 26500000, receivedOn: '2026-04-21', interestRate: 0, dueOn: '2026-05-31', repaidPaise: 0, note: null }],
    }
  },
}))

import { BankEditor } from '@/components/SettingsEditors'
import Page from './page'

const html = async () => {
  const Settings = (Page({ searchParams: Promise.resolve({}) } as never) as { props: { children: { type: (p: unknown) => Promise<React.ReactNode> } } }).props.children.type
  return renderToStaticMarkup(await Settings({ searchParams: Promise.resolve({}) }))
}
const text = (h: string) => h.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ')

describe('Settings', () => {
  it('leads with what is due, and shows every current value with no form open', async () => {
    const h = await html(), t = text(h)
    expect(t).toContain('November’s GST isn’t marked filed.')
    for (const s of ['₹1,709 entered today', 'Last imported today, 1:29 am. Some rows were skipped.', '₹1,994 a month, before GST', '₹2,65,000 owed to Lender', 'Nothing added', 'Sign out']) expect(t).toContain(s)
    expect(h).not.toMatch(/<input|<table/)
  })
  it('has one lime button, on the job that is due, and keeps the old link targets', async () => {
    const h = await html()
    const lime = [...h.matchAll(/<button[^>]*bg-lime[^>]*>([^<]*)/g)].map((m) => m[1])
    expect(lime).toEqual(['Mark November filed'])
    for (const id of ['bank-h', 'vf-h', 'fixed-h', 'gst-h', 'capital-h']) expect(h).toContain(`id="${id}"`)
  })
  it('keeps earlier bank balances and their notes within reach', () => {
    const recent = [{ amountPaise: 170900, enteredOn: '2026-12-24', note: 'after rent' }, { amountPaise: 5805075, enteredOn: '2026-12-10', note: null }]
    const bank = (r: typeof recent) => text(renderToStaticMarkup(<BankEditor recent={r} cashRest={null} today="2026-12-24" onSaved={() => {}} onCancel={() => {}} />))
    expect(bank(recent)).toMatch(/Last 2 balances 24 Dec: ₹1,709 after rent 10 Dec: ₹58,050.75/)
    expect(bank([])).not.toContain('Last')
  })
  it('says so when settings cannot be read, and still lets him sign out', async () => {
    load.fail = true
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const t = text(await html())
    expect(t).toContain('Settings could not be loaded.')
    expect(t).toContain('Sign out')
  })
})
