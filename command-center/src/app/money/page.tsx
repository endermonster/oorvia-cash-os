import { Suspense } from 'react'
import { vfState } from '@/components/bits'
import { CashCard } from '@/components/CashCard'
import { CapitalCard, ForecastCard, GstCard } from '@/components/MoneyParts'
import { PnlTable } from '@/components/PnlTable'
import { Skeleton } from '@/components/Skeleton'
import { pageFrame, TopBar } from '@/components/TopBar'
import { getData } from '@/lib/data'
import { istNow } from '@/lib/dates'
import { createMetrics } from '@/lib/metrics'
import { readView } from '@/lib/nav'
import { computeForecast, type Baseline } from '@/lib/forecast'
import type { GstResult } from '@/lib/gst'
import { cachedBaselines, cachedCapital, cachedGst, cachedPnl } from '@/lib/cached'
import type { loadCapital } from '@/lib/gst-load'
import type { PnlResult } from '@/lib/pnl'

export default function Page({ searchParams }: PageProps<'/money'>) {
  return (
    <Suspense fallback={<Skeleton />}>
      <Money searchParams={searchParams} />
    </Suspense>
  )
}

/** A failed part shows its own message; the rest of the page still renders. */
async function attempt<T>(what: string, run: () => Promise<T>): Promise<T | null> {
  try {
    return await run()
  } catch (e) {
    console.error(`money ${what}: ${e instanceof Error ? e.message : String(e)}`)
    return null
  }
}

async function Money({ searchParams }: { searchParams: PageProps<'/money'>['searchParams'] }) {
  const d = await getData()
  const m = createMetrics(d)
  const view = readView(await searchParams, d.stores)
  const today = istNow(d.now).today
  const currentMonth = today.slice(0, 7)
  const firstMonth = d.stores.map((s) => s.liveSince.slice(0, 7)).filter(Boolean).sort()[0] ?? currentMonth

  let pnl: PnlResult | null = null
  let pnlError: string | null = null
  let gst: GstResult | null = null
  let capital: Awaited<ReturnType<typeof loadCapital>> | null = null
  let baselines: Baseline[] | null = null
  if (d.source === 'supabase') {
    ;[pnl, gst, capital, baselines] = await Promise.all([
      attempt('pnl', () => cachedPnl(firstMonth, currentMonth, today)),
      attempt('gst', () => cachedGst(today)),
      attempt('capital', () => cachedCapital(today)),
      attempt('baselines', () => cachedBaselines()),
    ])
    if (!pnl) pnlError = 'The P&L could not be loaded. Try again; if it keeps failing, check the server log.'
  }
  const store = view.store === 'all' ? null : view.store
  const storeName = store ? (d.stores.find((s) => s.id === store)?.name ?? store) : 'All VXP'
  const vf = vfState(d.sync, (id) => d.stores.find((s) => s.id === id)?.name ?? id, 3)
  const storeFirst = store ? d.stores.find((s) => s.id === store)?.liveSince.slice(0, 7) || undefined : undefined
  const forecast = pnl && baselines ? computeForecast(pnl, baselines, store, currentMonth, storeFirst) : null

  return (
    <>
      <TopBar tab="money" view={view} d={d} />
      <main className={`${pageFrame} space-y-2 pb-6 pt-2 sm:space-y-3 sm:pt-3`}>
        <h1 className="sr-only">Money</h1>
        {pnl ? <PnlTable pnl={pnl} store={store} currentMonth={currentMonth} />
          : <p className="glass px-5 py-4 text-ink-2">{pnlError ?? 'The P&L reads real data only.'}</p>}
        <div className="grid items-start gap-2 sm:gap-3 md:grid-cols-2 xl:grid-cols-3">
          <CashCard c={m.cash()} store={store ? { id: store, name: storeName } : undefined} vf={vf} />
          <GstCard g={gst} today={today} vf={vf} />
          <CapitalCard c={capital} />
        </div>
        {forecast && <ForecastCard f={forecast} scope={storeName} />}
      </main>
    </>
  )
}
