import 'server-only'
import { loadCapitalRows, loadGstInputs } from './gst-load'
import { selectAll } from './paged'
import { supabase } from './supabase'
import type { ProductStage } from './types'

type Num = number | string

export type SettingsProduct = {
  storeId: string; sku: string; name: string; pricePaise: number; stage: ProductStage
  /** Orders before this day are tests; null when no date is set. */
  shipsFrom: string | null
  indianSupplier: boolean
  /** Oldest first. */
  costs: { cogsPaise: number; effectiveFrom: string }[]
}
export type SettingsFixedCost = {
  id: number; storeId: string | null; name: string; amountPaise: number; frequency: 'monthly' | 'quarterly' | 'one-time'
  startDate: string; endDate: string | null; gstInclusive: boolean; rcm: boolean; note: string | null
}
/** `ok`: the whole file went in. `saved`: rows were saved, though some may have been skipped (vFulfill lists pending ones). */
export type SettingsRun = { source: string; finishedAt: string; ok: boolean; saved: boolean }

/** A run's detail is JSON text: the import's counts, or `{ error }` when it stopped. */
function savedRows(detail: string | null): boolean {
  try {
    return Number(JSON.parse(detail ?? '{}').written) > 0
  } catch {
    return false
  }
}

/** Products with their stage, ships-from date and cost history, for /products. */
export async function loadProducts(): Promise<SettingsProduct[]> {
  const sb = supabase()
  const [products, costs] = await Promise.all([
    selectAll<{ store_id: string; sku: string; name: string; price_paise: Num; stage: ProductStage; live_since: string | null; indian_supplier: boolean }>(
      () => sb.from('cc_products').select('store_id, sku, name, price_paise, stage, live_since, indian_supplier').order('store_id').order('sku')),
    selectAll<{ store_id: string; sku: string; cogs_paise: Num; effective_from: string }>(
      () => sb.from('cc_cogs_history').select('store_id, sku, cogs_paise, effective_from').order('store_id').order('sku').order('effective_from')),
  ])
  return products.map((p) => ({
    storeId: p.store_id, sku: p.sku, name: p.name, pricePaise: Number(p.price_paise), stage: p.stage, shipsFrom: p.live_since, indianSupplier: p.indian_supplier,
    costs: costs.filter((c) => c.store_id === p.store_id && c.sku === p.sku).map((c) => ({ cogsPaise: Number(c.cogs_paise), effectiveFrom: c.effective_from })),
  }))
}

/** Units ordered since `sinceIso` by the SKU of each line (`store:sku`), so an add-on counts for itself. Cancelled and test-tagged orders left out. */
export async function loadUnitsSince(sinceIso: string): Promise<Record<string, number>> {
  const rows = await selectAll<{ store_id: string; sku: string; qty: Num }>(
    () => supabase().from('cc_order_lines').select('store_id, sku, qty, cc_orders!inner(placed_at)')
      .not('sku', 'is', null).gte('cc_orders.placed_at', sinceIso).is('cc_orders.cancelled_at', null).eq('cc_orders.is_test', false)
      .order('store_id').order('order_name').order('line_no'),
  )
  const out: Record<string, number> = {}
  for (const r of rows) out[`${r.store_id}:${r.sku}`] = (out[`${r.store_id}:${r.sku}`] ?? 0) + Number(r.qty)
  return out
}

/** Everything /settings lists: fixed costs, recent bank entries, last vFulfill imports, GST entries and credit balances, capital & loans. */
export async function loadSettings() {
  const sb = supabase()
  const [fixed, bank, runs, gst, capital] = await Promise.all([
    selectAll<{ id: Num; store_id: string | null; name: string; amount_paise: Num; frequency: 'monthly' | 'quarterly' | 'one-time'; start_date: string; end_date: string | null; gst_inclusive: boolean; rcm: boolean; note: string | null }>(
      () => sb.from('cc_fixed_costs').select('id, store_id, name, amount_paise, frequency, start_date, end_date, gst_inclusive, rcm, note').order('start_date', { ascending: false }).order('id')),
    sb.from('cc_bank_balances').select('amount_paise, entered_on, note').order('entered_on', { ascending: false }).order('created_at', { ascending: false }).limit(5)
      .then(({ data, error }) => {
        if (error) throw new Error(`cc_bank_balances: ${error.message}`)
        return (data ?? []) as { amount_paise: Num; entered_on: string; note: string | null }[]
      }),
    // The newest finished run of each vFulfill source, read separately so many imports of one can't hide the other.
    Promise.all(['vf_shipments', 'vf_transactions'].map((source) =>
      sb.from('cc_sync_runs').select('source, finished_at, ok, detail').eq('source', source).not('finished_at', 'is', null)
        .order('finished_at', { ascending: false }).limit(1)
        .then(({ data, error }) => {
          if (error) throw new Error(`cc_sync_runs: ${error.message}`)
          return ((data ?? []) as { source: string; finished_at: string; ok: boolean; detail: string | null }[])[0] ?? null
        }))),
    loadGstInputs(),
    loadCapitalRows(),
  ])

  const lastRun = new Map<string, SettingsRun>()
  for (const r of runs) if (r) lastRun.set(r.source, { source: r.source, finishedAt: r.finished_at, ok: r.ok, saved: r.ok || savedRows(r.detail) })

  return {
    fixedCosts: fixed.map((f): SettingsFixedCost => ({
      id: Number(f.id), storeId: f.store_id, name: f.name, amountPaise: Number(f.amount_paise), frequency: f.frequency,
      startDate: f.start_date, endDate: f.end_date, gstInclusive: f.gst_inclusive, rcm: f.rcm, note: f.note,
    })),
    bank: bank.map((b) => ({ amountPaise: Number(b.amount_paise), enteredOn: b.entered_on, note: b.note })),
    gst,
    capital,
    vfRuns: { shipments: lastRun.get('vf_shipments') ?? null, transactions: lastRun.get('vf_transactions') ?? null },
  }
}
