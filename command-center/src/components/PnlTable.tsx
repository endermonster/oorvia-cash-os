import { AlertTriangle, ChevronRight } from 'lucide-react'
import { inr, pct } from '@/lib/metrics'
import type { PnlLine, PnlResult } from '@/lib/pnl'
import { Heading, Info } from './Tile'

const monthLabel = (m: string) =>
  new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'short', year: 'numeric', timeZone: 'UTC' })
const rs = (paise: number) => inr(paise / 100)
const breakdown = (rec: Record<string, number>) =>
  Object.entries(rec).filter(([, v]) => v !== 0).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).map(([k, v]) => `${k}: ${rs(v)}`).join('\n')

type Row = { label: string; value: (l: PnlLine) => number; title?: (l: PnlLine) => string; strong?: boolean; signed?: boolean; margin?: boolean }

const gross = (l: PnlLine) => l.revenueNet - l.cogs
const ROWS: Row[] = [
  { label: 'Net sales', value: (l) => l.revenueNet, title: (l) => `${l.orders.delivered} delivered · ${rs(l.revenueGross)} incl. GST` },
  { label: 'Product cost', value: (l) => -l.cogs, title: (l) => (l.cogsMissing ? `${l.cogsMissing} delivered orders with no cost on record` : '') },
  { label: 'Gross profit', value: gross, strong: true, margin: true },
  { label: 'vFulfill', value: (l) => -l.vfFees, title: (l) => breakdown(l.vfByHead) },
  { label: 'Checkout', value: (l) => -l.checkoutFees, title: () => '2% of every order' },
  { label: 'Gateways', value: (l) => -l.gatewayFees, title: () => 'Prepaid orders' },
  { label: 'Ads', value: (l) => -l.adSpend },
  { label: 'Fixed costs', value: (l) => -l.fixedCosts },
  { label: 'Net profit', value: (l) => l.netProfit, strong: true, signed: true, margin: true },
]
/** Share of net sales, for the two profit lines. Nothing without sales, or when a loss is many times the sales. */
const margin = (r: Row, l: PnlLine) => {
  const m = l.revenueNet > 0 ? r.value(l) / l.revenueNet : null
  return !r.margin || m === null || Math.abs(m) >= 10 ? null : `${m < 0 ? '−' : ''}${pct(Math.abs(m))}`
}

const tone = (v: number, signed: boolean) => (signed ? (v < 0 ? 'text-bad' : v > 0 ? 'text-good' : 'text-ink-2') : v === 0 ? 'text-ink-2' : 'text-ink')
const show = (v: number, signed: boolean) => (v === 0 ? '—' : `${signed && v > 0 ? '+' : ''}${rs(v)}`)

/**
 * Monthly P&L from real data: one column per month, newest first. `store` null shows the VXP total, which also
 * carries the costs no store does (vFulfill storage and subscription, shared fixed costs). Wide panel: a table.
 * Narrow panel: one row per month that opens to its lines, so it never overflows a phone.
 */
export function PnlTable({ pnl, store, currentMonth }: { pnl: PnlResult; store: string | null; currentMonth: string }) {
  const months = [...pnl.months].reverse()
  const line = (m: (typeof months)[number]) => (store ? m.stores[store] : m.vxp)
  const shareRow = months.some((m) => line(m).ownerShare !== null)
  const share = (m: (typeof months)[number]) => line(m).ownerShare ?? 0
  const shared = months[0] && !store ? breakdown({ ...months[0].shared.vfByHead, ...months[0].shared.fixed }) : ''
  const quiet = (m: (typeof months)[number]) => ROWS.every((r) => r.value(line(m)) === 0)
  const card = (m: (typeof months)[number], i: number) => {
    const l = line(m)
    return (
      <details key={m.month} open={i === 0} className="glass-row group px-3">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
          <span className="flex items-center gap-1 font-medium">{monthLabel(m.month)}{m.month === currentMonth && <span className="text-xs font-normal text-ink-3">so far</span>}<ChevronRight className="size-3.5 text-ink-4 transition-transform group-open:rotate-90" aria-hidden /></span>
          <span className={`text-lg font-semibold tabular-nums ${tone(l.netProfit, true)}`}>{show(l.netProfit, true)}</span>
        </summary>
        <dl className="divide-y divide-line border-t border-line pb-1 text-sm tabular-nums">
          {ROWS.map((r) => (
            <div key={r.label} className={`flex min-h-9 items-center justify-between gap-4 ${r.strong ? 'font-semibold' : ''}`}>
              <dt className={r.strong ? '' : 'text-ink-2'}>{r.label}{margin(r, l) && <span className="ml-2 text-xs font-normal text-ink-3">{margin(r, l)}</span>}</dt>
              <dd className={tone(r.value(l), !!r.signed)}>{show(r.value(l), !!r.signed)}</dd>
            </div>
          ))}
          {shareRow && <div className="flex min-h-9 items-center justify-between gap-4"><dt className="text-ink-2">Per partner</dt><dd className={tone(share(m), true)}>{show(share(m), true)}</dd></div>}
        </dl>
      </details>
    )
  }
  return (
    <section aria-labelledby="pnl-h" className="glass rise p-2">
      <Heading id="pnl-h"><span className="flex items-center gap-1">Profit &amp; loss<Info name="How this is counted">
        <ul className="space-y-2">
          <li>Real charges, without GST. An order counts once delivered, in the month it was delivered.</li>
          <li>Returned and cancelled orders earn ₹0, but their fees count.</li>
          <li>{store ? 'Costs shared by all stores are only in All VXP.' : <>Includes shared costs.{shared && <span className="mt-1 block whitespace-pre-line text-ink-3">{shared}</span>}</>}</li>
        </ul>
      </Info></span></Heading>
      <div className="@container mt-1">
        <div className="hidden overflow-x-auto px-3 @min-[50rem]:block">
          <table className="w-full text-left tabular-nums">
            <thead>
              <tr className="border-b border-line">
                <th scope="col" className="label py-2 pr-4 font-normal"><span className="sr-only">Line</span></th>
                {months.map((m) => (
                  <th key={m.month} scope="col" className="label py-2 pl-4 text-right font-normal whitespace-nowrap">
                    {monthLabel(m.month)}{m.month === currentMonth && <span className="block text-xs text-ink-3">so far</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ROWS.map((r) => (
                <tr key={r.label} className={`border-b border-line ${r.strong ? 'bg-raised/60' : ''}`}>
                  <th scope="row" className={`py-2.5 pr-4 whitespace-nowrap ${r.strong ? 'font-semibold' : 'font-normal text-ink-2'}`}>{r.label}</th>
                  {months.map((m) => {
                    const l = line(m)
                    const v = r.value(l)
                    return (
                      <td key={m.month} title={r.title?.(l) || undefined} className={`py-2.5 pl-4 text-right whitespace-nowrap ${r.strong ? 'font-semibold' : ''} ${tone(v, !!r.signed)}`}>
                        {show(v, !!r.signed)}{margin(r, l) && <span className="block text-xs font-normal text-ink-3">{margin(r, l)}</span>}
                      </td>
                    )
                  })}
                </tr>
              ))}
              {shareRow ? (
                <tr>
                  <th scope="row" className="py-2.5 pr-4 font-normal text-ink-2">Per partner</th>
                  {months.map((m) => (
                    <td key={m.month} className={`py-2.5 pl-4 text-right whitespace-nowrap ${tone(share(m), true)}`}>{show(share(m), true)}</td>
                  ))}
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
        <div className="space-y-1.5 @min-[50rem]:hidden">
          {months.filter((m) => !quiet(m)).map(card)}
        </div>
      </div>
      {pnl.warnings.length > 0 && (
        <details className="px-3 pt-2 text-sm text-warn">
          <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden"><AlertTriangle className="size-4" aria-hidden />{pnl.warnings.length} {pnl.warnings.length === 1 ? 'thing' : 'things'} to check</summary>
          <ul className="list-disc space-y-1 pb-2 pl-6 text-ink-2">{pnl.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
        </details>
      )}
    </section>
  )
}
