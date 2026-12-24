import Link from 'next/link'
import { connection } from 'next/server'
import { Suspense } from 'react'
import { vfState } from '@/components/bits'
import { SettingsList } from '@/components/SettingsList'
import { Skeleton } from '@/components/Skeleton'
import { TopBar, VF_STALE_DAYS } from '@/components/TopBar'
import { requireUser } from '@/lib/auth/server'
import { cachedGst } from '@/lib/cached'
import { capitalSummary } from '@/lib/capital'
import { getChrome, getData } from '@/lib/data'
import { istNow } from '@/lib/dates'
import { createMetrics } from '@/lib/metrics'
import { href, readView } from '@/lib/nav'
import { monthlyRunRate } from '@/lib/pnl'
import { loadSettings, type SettingsRun } from '@/lib/settings-load'
import { filing, settingsVerdict, txnState, whenText } from '@/lib/settings-view'

/** The vFulfill import reads every order and shipment; give its action room (seconds). */
export const maxDuration = 60

export default function Page({ searchParams }: PageProps<'/settings'>) {
  return (
    <Suspense fallback={<Skeleton />}>
      <Settings searchParams={searchParams} />
    </Suspense>
  )
}

/** A figure that only helps (the cash total, the expected credit): the page stands without it. */
async function extra<T>(what: string, run: () => Promise<T>): Promise<T | null> {
  try {
    return await run()
  } catch (e) {
    console.error(`settings ${what}: ${e instanceof Error ? e.message : String(e)}`)
    return null
  }
}

/** "today, 1:29 am", or a time per file when they were imported on different days. */
function importedAt(runs: { shipments: SettingsRun | null; transactions: SettingsRun | null }, today: string): string {
  const { shipments: s, transactions: t } = runs
  if (!s && !t) return 'Never imported'
  const on = (r: SettingsRun | null) => (r ? whenText(r.finishedAt, today) : 'never')
  const sameDay = s && t && istNow(new Date(s.finishedAt)).today === istNow(new Date(t.finishedAt)).today
  const at = sameDay ? `Last imported ${on(s.finishedAt > t.finishedAt ? s : t)}` : `Shipments ${on(s)}. Transactions ${on(t)}.`
  // The top bar's age counts complete imports only, so an incomplete one must say so here or the two disagree.
  return s?.ok === false || t?.ok === false ? `${at.replace(/\.$/, '')}. Some rows were skipped.` : at
}

async function Settings({ searchParams }: { searchParams: PageProps<'/settings'>['searchParams'] }) {
  await connection() // rendered per request: it reads the session and the clock
  const params = await searchParams
  // The session is checked before any read starts; then everything is read together.
  await requireUser()
  const real = process.env.DATA_SOURCE === 'supabase'
  const now = istNow(new Date()).today
  const [d, { s, error }, cash, gst] = await Promise.all([
    getChrome(),
    real
      ? loadSettings().then((s) => ({ s, error: null }), (e) => {
        console.error(`settings: ${e instanceof Error ? e.message : String(e)}`)
        return { s: null, error: 'Settings could not be loaded. Try again; if it keeps failing, check the server log.' }
      })
      : { s: null, error: null },
    real ? extra('cash', async () => createMetrics(await getData()).cash()) : null,
    real ? extra('gst', () => cachedGst(now)) : null,
  ])
  const view = readView(params, d.stores)
  const today = istNow(d.now).today
  const frame = 'mx-auto max-w-page px-4 sm:px-9 pb-24 pt-8 text-[0.9375rem] leading-normal sm:pt-12'

  if (!s) {
    return (
      <>
        <TopBar view={view} d={d} />
        <main className={frame}>
          <h1 className="text-[1.625rem] font-bold leading-tight tracking-[-0.03em] sm:text-[2rem]">Settings</h1>
          <p className="mt-2.5 text-ink-2">{error ?? 'Settings edits real data only: set DATA_SOURCE=supabase.'}</p>
          <Foot products={href('/products', view)} />
        </main>
      </>
    )
  }

  const f = filing(s.gst.seeds, today)
  const vf = vfState(d.sync, (id) => d.stores.find((x) => x.id === id)?.name ?? id, VF_STALE_DAYS)
  const verdict = settingsVerdict({ gst: f, bankOn: s.bank[0]?.enteredOn ?? null, vf, txn: txnState(s.vfRuns.transactions, today, VF_STALE_DAYS), today })
  const capital = capitalSummary(s.capital, today)

  return (
    <>
      <TopBar view={view} d={d} />
      <main className={frame}>
        <h1 className="text-balance text-[1.625rem] font-bold leading-tight tracking-[-0.03em] sm:text-[2rem]"><span className="sr-only">Settings: </span>{verdict.title}</h1>
        <p className="mt-2.5 max-w-[62ch] text-ink-2">{verdict.sub}</p>
        <SettingsList
          today={today} due={verdict.due} bank={s.bank} filing={f} seeds={s.gst.seeds} entries={s.gst.entries}
          cashRest={cash ? Math.round((cash.total - (cash.bank?.amount ?? 0)) * 100) : null}
          expectedPaise={f.through === null ? null : gst?.months.find((m) => m.month === f.todo?.month)?.closing ?? null}
          vf={{ text: importedAt(s.vfRuns, today), skipped: [s.vfRuns.shipments?.ok === false && 'shipment', s.vfRuns.transactions?.ok === false && 'transaction'].filter((x) => x !== false) }}
          costs={s.fixedCosts} runRate={monthlyRunRate(s.fixedCosts, today) ?? 0}
          capital={s.capital} loans={capital.loans} owed={capital.loanTotalDue} stores={d.stores.map((x) => ({ id: x.id, name: x.name }))}
        />
        <Foot products={href('/products', view)} />
      </main>
    </>
  )
}

function Foot({ products }: { products: string }) {
  const link = 'inline-flex min-h-11 items-center underline decoration-line-strong transition-colors hover:text-ink hover:decoration-lime'
  return (
    <div className="mt-12 flex flex-wrap gap-x-6 text-sm text-ink-2">
      <Link href={products} className={link}>Product costs are on Products</Link>
      <form action="/auth/signout" method="post"><button type="submit" className={link}>Sign out</button></form>
    </div>
  )
}
