import type { Metrics } from '@/lib/metrics'
import { inr } from '@/lib/metrics'
import { storeCash } from '@/lib/store-cash'
import type { StoreId } from '@/lib/types'
import type { VfState } from './bits'
import { Info } from './Tile'

type Cash = NonNullable<ReturnType<Metrics['cash']>>
type Row = { label: string; value: React.ReactNode }

const day = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' })

/** Money's cards: a name, one figure, what it is made of, and how it is worked out behind the icon. */
export function MoneyCard({ id, title, figure, sub, info, children }: { id: string; title: string; figure: React.ReactNode; sub?: React.ReactNode; info?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="glass rise flex min-w-0 flex-col p-2 @container">
      <div className="px-3 pb-2 pt-2">
        <h2 id={id} className="flex items-center gap-1 text-sm font-medium text-ink-2">{title}{info && <Info name={`About ${title}`}>{info}</Info>}</h2>
        <p className="mt-1 whitespace-nowrap text-[2rem] font-semibold leading-tight tracking-[-0.035em] tabular-nums">{figure}</p>
        {sub && <p className="mt-0.5 text-sm text-ink-3">{sub}</p>}
      </div>
      {children}
    </section>
  )
}

/** Plain lines: what it is, and how much. */
export function Lines({ rows }: { rows: Row[] }) {
  return (
    <dl className="mx-3 mb-2 divide-y divide-line border-t border-line text-sm">
      {rows.map((r) => (
        <div key={r.label} className="flex min-h-10 items-center justify-between gap-4 py-1.5">
          <dt className="text-ink-2">{r.label}</dt>
          <dd className="whitespace-nowrap text-right font-medium tabular-nums">{r.value}</dd>
        </div>
      ))}
    </dl>
  )
}

/**
 * Cash and each part of it. A part not connected yet says so instead of counting as ₹0. With `store`, only that store's
 * own money: its COD due and settlements. Bank and the vFulfill wallet serve every store, so they stay in All VXP.
 */
export function CashCard({ c, store, vf }: { c: Cash | null; store?: { id: StoreId; name: string }; vf?: VfState }) {
  if (!c) return <MoneyCard id="cash-h" title="Cash" figure="—" sub="Nothing entered yet" />
  const own = store ? storeCash(c, store.id) : null
  const { codDue, codDueOrders, settlements, settlementsTotal } = own ?? c
  const pending = settlements?.reduce((n, x) => n + x.orders, 0) ?? 0
  const missing = own ? (settlements ? [] : ['gateway settlements']) : c.missing
  const rows: Row[] = [
    ...(own ? [] : [
      { label: 'Bank', value: c.bank ? inr(c.bank.amount) : <span className="text-warn">Not entered</span> },
      { label: 'vFulfill wallet', value: inr(c.vfulfillWallet) },
    ]),
    { label: 'COD due', value: inr(codDue) },
    { label: 'Gateways', value: settlements ? inr(settlementsTotal) : <span className="text-warn">Not read</span> },
  ]
  const info = (
    <ul className="space-y-2">
      {!own && c.bank && <li>Bank: entered {day(c.bank.enteredAt)}.</li>}
      {!own && c.vfulfillAsOf && <li>Wallet: as of {day(c.vfulfillAsOf)}.</li>}
      <li>COD due: {codDueOrders} delivered {codDueOrders === 1 ? 'order' : 'orders'} not paid out yet{vf?.stale && `. The vFulfill data ${vf.phrase}`}.</li>
      {settlements && <li>Gateways: an estimate from {pending} prepaid {pending === 1 ? 'order' : 'orders'}, after fees.</li>}
      {own && <li>Bank and wallet serve every store, so they are in All VXP.</li>}
    </ul>
  )
  const sub = missing.length > 0 ? `Without ${missing.join(' and ')}` : !own && c.coversDays !== null ? `${Math.floor(c.coversDays)} days of ads` : null
  return <MoneyCard id="cash-h" title={own ? 'Cash coming in' : 'Cash'} figure={inr(own ? own.total : c.total)} sub={sub} info={info}><Lines rows={rows} /></MoneyCard>
}
