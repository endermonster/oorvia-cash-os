import { metaStoreIds } from './accounts'
import { syncAllProducts, type ProductsOutcome } from '../shopify/sync'
import { syncMeta, type MetaResult } from './sync'

/** Meta work stops here (ms after arrival), leaving time to record each run and answer. Routes set maxDuration = 60. */
const DEADLINE_MS = 50_000
/** The product sync's share of that, database work included: past it, Meta starts anyway. */
const PRODUCTS_DEADLINE_MS = 12_000
const REQUEST_TIMEOUT_MS = 20_000
/** Outlives the function (60 s): a run the platform kills frees its store's lock within 2 minutes. */
const LOCK_TTL_MS = 120_000

type StoreOutcome = { store: string; ok: boolean; error?: string; result?: MetaResult }

/**
 * Syncs every store's Shopify products and costs, then its Meta spend, default window (the last 7 days plus today,
 * and hourly rows for today and yesterday), under one shared 50 s budget. Products go first, so a product launched
 * since the last run is set up before its ads are read. Orders arrive by webhook. Shared by the "Sync now" button and the daily cron; callers authenticate.
 *
 * Answers 200 with a per-store summary (a store with no readable account, or an account in the wrong currency or
 * time zone, is `ok: false` with its reasons in `result.skipped`), or 500 if a store's sync threw (network, missing
 * or bad token, database, or a sync of that store already running) or its products failed; the rest still ran.
 */
export async function syncAllStores(): Promise<Response> {
  const started = Date.now()
  const deadlineAt = started + DEADLINE_MS
  const products = await productsWithin(started + PRODUCTS_DEADLINE_MS)
  const stores: StoreOutcome[] = []
  for (const store of metaStoreIds()) {
    try {
      const result = await syncMeta(store, { deadlineAt, requestTimeoutMs: REQUEST_TIMEOUT_MS, lockTtlMs: LOCK_TTL_MS })
      stores.push({ store, ok: result.ok, result })
    } catch (e) {
      console.error(`meta sync ${store}: ${e instanceof Error ? e.message : String(e)}`)
      stores.push({ store, ok: false, error: e instanceof Error ? e.message : String(e) })
    }
  }
  const threw = [...stores, ...products].some((s) => s.error !== undefined)
  return Response.json({ ok: [...stores, ...products].every((s) => s.ok), stores, products }, { status: threw ? 500 : 200 })
}

/** The product sync, given up on (not cancelled: its writes are idempotent) at `deadlineAt`. Never throws. */
async function productsWithin(deadlineAt: number): Promise<ProductsOutcome[]> {
  const failed = (error: string): ProductsOutcome[] => {
    console.error(`product sync: ${error}`)
    return [{ store: 'all', ok: false, error }]
  }
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<ProductsOutcome[]>((resolve) => {
    timer = setTimeout(() => resolve(failed('took too long, try Sync now again')), deadlineAt - Date.now())
  })
  try {
    return await Promise.race([syncAllProducts(deadlineAt), late])
  } catch (e) {
    return failed(e instanceof Error ? e.message : String(e))
  } finally {
    clearTimeout(timer)
  }
}
