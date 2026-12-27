import { AlertTriangle, ChevronRight } from 'lucide-react'
import Link from 'next/link'
import { breaksEven } from '@/lib/calculator'
import { istNow } from '@/lib/dates'
import { fmtX, inr, pct, type Metrics, type Period, type StoreStats } from '@/lib/metrics'
import { href, type ViewState } from '@/lib/nav'
import type { StoreId } from '@/lib/types'
import { rateSourceNote, Signed, tone } from './bits'
import { DeliveryTable } from './DeliveryTable'
import { LiveMap } from './LiveMap'
import { MoneyFlow } from './MoneyFlow'
import { Change, Heading, Info, Tile } from './Tile'
import { pageFrame } from './TopBar'
import { TrendChart } from './TrendChart'

const share = (v: number | null) => (v === null ? '—' : `${v < 0 ? '−' : ''}${pct(Math.abs(v))}`)
const signed = (n: number) => <>{Math.round(n) > 0 ? '+' : ''}<Signed value={n} /></>

/** Every store together, or one (`view.store`): the same page, so nothing has to be learned twice. */
export function HomeView({ view, period, m, now, mock }: { view: ViewState; period: Period; m: Metrics; now: Date; mock: boolean }) {
  const one = view.store === 'all' ? null : view.store
  const ids: StoreId[] = one ? [one] : m.stores.map((s) => s.id)
  const pf = m.portfolio(period, ids)
  const { now: e, prev, byStore } = m.pnlEstimate(period, ids)
  const { total } = pf
  const own = one ? pf.stores[0] : null
  const today = istNow(now).today
  // The 60 newest orders hold every period ending today with up to 60; a past range is read by the map itself.
  const orders = m.recentOrders(ids, 60).filter((o) => { const d = istNow(new Date(o.placedAt)).today; return d >= period.from && d <= period.to })
  const breakeven = own ? own.economics : total.breakeven
  const zone = own ? own.zone : total.zone
  // Today is compared by the hour, which only holds for spend, and all that rests on it, once yesterday's hours add up to its day.
  const spendKnown = period.id !== 'today' || m.yesterdayHoursComplete(ids)
  const leftOut = own ? [] : total.breakeven?.leftOut ?? []

  // Orders arrive live, spend only when Meta syncs: a period ending today misses the ads since then.
  const metaAge = period.to === today ? Math.max(0, ...ids.map((id) => m.sync().metaMinutesAgoByStore[id] ?? 0)) : 0
  return (
    <main className={`${pageFrame} space-y-2 pb-6 pt-2 sm:space-y-3 sm:pt-3`}>
      <h1 className="sr-only">{own ? own.store.name : 'All VXP'}, {period.range}</h1>
      <Alerts m={m} period={period} ids={ids} stores={pf.stores} view={view} />

      <section aria-label="Key numbers" className="glass rise grid grid-cols-2 gap-2 p-2 sm:gap-2.5 sm:p-2.5 lg:grid-cols-[minmax(17rem,1.35fr)_repeat(3,minmax(0,1fr))]">
        <div className={`col-span-2 flex flex-col justify-center rounded-xl border px-4 py-4 sm:px-5 lg:col-span-1 lg:row-span-2 ${e.net < 0 ? 'border-bad/35 bg-bad/10' : e.net > 0 ? 'border-lime/35 bg-lime/10' : 'border-line-strong bg-raised'}`}>
          <div className="flex items-center gap-1 text-sm font-medium text-ink-2">{own ? 'Profit before fixed costs' : 'Net profit'}<Info name="How this is worked out"><Estimate m={m} ids={ids} period={period} stores={pf.stores} /></Info></div>
          <p className={`mt-1 whitespace-nowrap text-[clamp(2.75rem,12vw,3.5rem)] font-semibold leading-none tracking-[-0.045em] tabular-nums lg:text-[clamp(2.75rem,3.9vw,4rem)] ${tone(Math.round(e.net))}`}>{signed(e.net)}</p>
          {/* Nothing sold and nothing spent before: no comparison, rather than one with ₹0. */}
          {spendKnown && (prev.revenue > 0 || prev.ads > 0) && <p className="mt-3 text-sm text-ink-3"><span className="font-medium tabular-nums text-ink-2">{Math.round(prev.net) > 0 ? '+' : ''}{inr(prev.net)}</span> {period.prevLabel}</p>}
        </div>
        <Tile label="Revenue" value={inr(e.revenue)} sub={<Change now={e.revenue} prev={prev.revenue} />} title={`Shopify, incl. GST, vs ${period.prevLabel}`} />
        <Tile label="Ad spend" value={inr(e.ads)} sub={<span className="flex flex-wrap items-center gap-x-2"><Change now={e.ads} prev={spendKnown ? total.prevSpend : 0} neutral />{metaAge >= 120 && <span className="text-warn">{Math.floor(metaAge / 60)} h old</span>}</span>} title={`Meta, vs ${period.prevLabel}`} />
        <Tile label="ROAS" value={total.roas === null ? '—' : fmtX(total.roas)} cls={zone === 'below' ? 'text-bad' : zone === 'profit' ? 'text-good' : 'text-ink'}
          sub={breakeven && <>{breaksEven(breakeven) ? `Breakeven ${fmtX(breakeven.breakevenRoas)}` : 'No breakeven'}{leftOut.length > 0 && <span className="text-warn"> without {leftOut.join(', ')}</span>}</>} title="Revenue ÷ ad spend" />
        <Tile label="Net margin" value={share(e.netMargin)} cls={tone(e.netMargin ?? 0)} sub={!spendKnown || prev.netMargin === null ? null : `was ${share(prev.netMargin)}`} title="Net profit ÷ net sales (delivered, without GST)" />
        <Tile label="Gross margin" value={share(e.grossMargin)} sub={prev.grossMargin === null ? null : `was ${share(prev.grossMargin)}`} title="What is left of net sales after product cost" />
        <Tile label="Expenses" value={inr(e.expenses)} sub={<Change now={e.expenses} prev={spendKnown ? prev.expenses : 0} neutral />} title="Product, shipping, fees, ads and fixed costs, without GST" />
      </section>

      <div className="grid gap-2 sm:gap-3 lg:grid-cols-2">
        <MoneyFlow e={e} byStore={one ? undefined : byStore} />
        <TrendChart key={`${view.store}|${period.from}|${period.to}`} points={m.trend(ids, period)} totals={{ profit: e.net, revenue: e.revenue, spend: e.ads, orders: total.orders }} />
      </div>

      {!one && <Stores m={m} stores={pf.stores} fixed={e.fixed} view={view} />}
      <Strip m={m} ids={ids} period={period} view={view} total={total} />
      {one && <DeliveryTable rows={m.deliveryTable(one)} />}

      <LiveMap key={`${view.store}:${period.from}:${period.to}`} initial={orders} stores={m.stores.map((s) => ({ id: s.id, name: s.name }))} only={one} serverNow={now.toISOString()} mock={mock} view={view}
        period={{ from: period.from, to: period.to, endsToday: period.to === today }} />
    </main>
  )
}

/** What the profit rests on, for whoever asks. */
function Estimate({ m, ids, period, stores }: { m: Metrics; ids: StoreId[]; period: Period; stores: StoreStats[] }) {
  const rates = rateSourceNote(m.rateSources(ids, period))
  const list = (n: (s: StoreStats) => number) => stores.filter((s) => n(s) > 0).map((s) => `${s.store.name} ${n(s)}`).join(', ')
  const tests = list((s) => s.testOrders), noStock = list((s) => s.noStockOrders)
  return (
    <ul className="space-y-2">
      <li>An estimate: orders still on the way count at the usual delivery rate. Money shows delivered orders only.</li>
      {rates && <li>{rates}</li>}
      {tests && <li>Test orders, earning ₹0: {tests}</li>}
      {noStock && <li>COD out of stock, earning ₹0: {noStock}</li>}
    </ul>
  )
}

/** Only what is broken: ads Meta stopped, ad funds running out, and gaps that make the profit wrong. One line each. */
function Alerts({ m, period, ids, stores, view }: { m: Metrics; period: Period; ids: StoreId[]; stores: StoreStats[]; view: ViewState }) {
  const products = href('/products', view)
  const items = [
    ...m.alerts(period, ids).map((a) => ({ id: a.id, text: a.title, title: a.detail, to: href('/ads', { ...view, store: a.storeId ?? 'all' }) })),
    ...stores.filter((s) => s.ordersMissingCogs > 0).map((s) => ({ id: `${s.store.id}-cost`, text: `No cost: ${s.missingCostSkus.join(', ') || s.store.name}`, title: `${s.ordersMissingCogs} orders without a product cost, so profit reads too high`, to: products })),
    ...stores.filter((s) => s.unmappedSpend > 0.05 * s.spend).map((s) => ({ id: `${s.store.id}-unmapped`, text: `${s.store.name}: ${inr(s.unmappedSpend)} ads with no product`, title: 'Pick the product on Products', to: products })),
  ]
  if (items.length === 0) return null
  return (
    <ul aria-label="Alerts" className="flex flex-wrap gap-2">
      {items.map((a) => (
        <li key={a.id} className="max-w-full"><Link href={a.to} title={a.title} className="flex min-h-10 items-center gap-2 rounded-xl border border-warn/30 bg-warn/10 px-3 text-sm font-medium text-warn hover:border-warn/60">
          <AlertTriangle className="size-4 shrink-0" aria-hidden /><span className="min-w-0 truncate">{a.text}</span><ChevronRight className="size-3.5 shrink-0" aria-hidden />
        </Link></li>
      ))}
    </ul>
  )
}

const ROW = 'grid grid-cols-3 items-baseline gap-x-3 gap-y-1.5 px-3 md:grid-cols-[minmax(7rem,1.4fr)_repeat(5,minmax(0,1fr))_1rem] md:gap-x-4 md:px-4'
const NUM = 'text-right tabular-nums max-md:text-left'

/** Store by store, best first. A row opens that store's own page. */
function Stores({ m, stores, fixed, view }: { m: Metrics; stores: StoreStats[]; fixed: number; view: ViewState }) {
  const cell = (label: string, value: React.ReactNode, cls = '') => (
    <span role="cell" className={`${NUM} min-w-0 ${cls}`}><span className="block text-xs text-ink-3 md:hidden">{label}</span><span className="text-[0.9375rem] font-medium md:text-base">{value}</span></span>
  )
  return (
    <section aria-labelledby="stores-h" className="glass p-2">
      <Heading id="stores-h">Stores</Heading>
      <div role="table" aria-labelledby="stores-h">
        <div role="row" className={`${ROW} hidden pb-2 text-xs text-ink-3 md:grid`}>
          {['Store', 'Profit', 'Revenue', 'Ad spend', 'ROAS', 'Orders'].map((h, i) => <span key={h} role="columnheader" className={i ? NUM : ''}>{h}</span>)}
        </div>
        <div role="rowgroup" className="space-y-1.5">
          {stores.map((s) => {
            // Cancelled orders still cost their fees: a store with only those shows its loss.
            const quiet = s.orders === 0 && s.spend === 0 && Math.round(s.contribution) === 0
            return (
              <Link role="row" key={s.store.id} href={href('/', { ...view, store: s.store.id })} className={`glass-row ${ROW} py-3 ${quiet ? 'text-ink-3' : ''}`}>
                <span role="rowheader" className="col-span-2 text-lg font-semibold tracking-[-0.015em] md:col-span-1">{s.store.name}</span>
                <span role="cell" className={`text-right text-lg font-semibold tabular-nums ${quiet ? '' : tone(Math.round(s.contribution))}`}><span className="sr-only">Profit </span>{quiet ? '—' : signed(s.contribution)}</span>
                {cell('Revenue', quiet ? '—' : inr(s.revenue))}
                {cell('Ad spend', quiet ? '—' : inr(s.spend))}
                {cell('ROAS', s.roas === null ? (m.metaNotConnected(s.store.id) ? 'No data' : '—') : <span title={s.economics && breaksEven(s.economics) ? `Breakeven ${fmtX(s.economics.breakevenRoas)}` : undefined}>{fmtX(s.roas)}</span>, zoneTone(s))}
                {cell('Orders', quiet ? '—' : s.orders, 'max-md:hidden')}
                <ChevronRight className="hidden size-4 self-center text-ink-4 md:block" aria-hidden />
              </Link>
            )
          })}
        </div>
        {fixed > 0 && (
          <div role="row" className={`${ROW} py-3 text-sm text-ink-3`}>
            <span role="rowheader" className="col-span-2 md:col-span-1">Fixed costs</span><span role="cell" className="text-right tabular-nums">{inr(-fixed)}</span>
          </div>
        )}
      </div>
    </section>
  )
}

/** ROAS coloured by where it sits: red under breakeven, lime past target. */
export const zoneTone = (s: Pick<StoreStats, 'zone'> & { economics: StoreStats['economics'] | object | null }) => (s.zone === 'below' ? 'text-bad' : s.zone === 'profit' ? 'text-good' : '')

/** Orders, delivery and cash: the second look. */
function Strip({ m, ids, period, view, total }: { m: Metrics; ids: StoreId[]; period: Period; view: ViewState; total: { orders: number; revenue: number; spend: number; codOrders: number; unknownPayOrders: number; prevOrders: number } }) {
  const closed = m.resolvedCounts(ids, period)
  const cash = view.store === 'all' ? m.cash() : null
  const gst = view.store === 'all' ? m.gst() : null
  const known = total.orders - total.unknownPayOrders
  const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' })
  const ordersHref = href('/orders', view), money = href('/money', view)
  return (
    <section aria-label="Orders and cash" className={`glass grid grid-cols-2 gap-2 p-2 sm:grid-cols-4 sm:gap-2.5 sm:p-2.5 ${cash || gst ? 'xl:grid-cols-8' : 'xl:grid-cols-6'}`}>
      <Tile label="Orders" value={total.orders.toLocaleString('en-IN')} sub={<Change now={total.orders} prev={total.prevOrders} />} href={ordersHref} />
      <Tile label="Avg order" value={total.orders > 0 ? inr(total.revenue / total.orders) : '—'} />
      <Tile label="CPA" value={total.orders > 0 && total.spend > 0 ? inr(total.spend / total.orders) : '—'} title="Ad spend ÷ every order" />
      <Tile label="COD" value={known > 0 ? pct(total.codOrders / known) : '—'} sub={known > 0 ? `${total.codOrders} of ${known}` : null} />
      <Tile label="Delivered" value={closed.rate === null ? '—' : pct(closed.rate)} sub={closed.rate === null ? null : `${closed.delivered} of ${closed.delivered + closed.rto}`} title="Of the shipments that closed in this period" />
      <Tile label="Returned" value={closed.rto} title="RTO, closed in this period" />
      {cash && <Tile label="Cash" value={inr(cash.total)} sub={cash.missing.length > 0 ? `without ${cash.missing.join(', ')}` : cash.coversDays === null ? null : `${Math.floor(cash.coversDays)} days of ads`} href={money} />}
      {gst && <Tile label="GST" value={inr(gst.owed)} sub={`${gst.partial ? 'so far · ' : ''}due ${day(gst.dueDate)}`} href={money} />}
    </section>
  )
}

export function codShareLabel({ orders, codOrders, unknownPayOrders }: Pick<StoreStats, 'orders' | 'codOrders' | 'unknownPayOrders'>): string | undefined {
  const knownOrders = orders - unknownPayOrders
  return knownOrders > 0 ? `${pct(codOrders / knownOrders)} COD` : undefined
}
