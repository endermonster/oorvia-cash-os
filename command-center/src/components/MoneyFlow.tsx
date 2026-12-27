import { ChevronRight } from 'lucide-react'
import { inr, pct, type PnlEstimate } from '@/lib/metrics'
import { Heading } from './Tile'

type Part = { label: string; value: number }
type Row = { label: string; value: number; kind: 'in' | 'out' | 'sum' | 'net'; /** Of net sales; null above that line. */ share: number | null; from: number; to: number; parts: Part[] }

/** The P&L as steps: each cost starts where the one before it ended, so the eye follows revenue down to the profit. */
export function flowRows(e: PnlEstimate, byStore: { store: { name: string }; pnl: PnlEstimate }[] = []): Row[] {
  const of = (v: number) => (e.netSales >= 1 ? v / e.netSales : null)
  const split = (k: 'goods' | 'fees' | 'ads' | 'gst' | 'revenue'): Part[] => {
    const parts = byStore.map((s) => ({ label: s.store.name, value: s.pnl[k] })).filter((p) => Math.round(p.value) !== 0)
    return parts.length > 1 ? parts : []
  }
  const returns = [{ label: 'Expected returns', value: e.notDelivered - e.unshipped }, { label: 'Test or out of stock', value: e.unshipped }]
  let run = e.revenue
  const out = (label: string, value: number, parts: Part[], share: number | null): Row => {
    const row: Row = { label, value, kind: 'out', share, from: run - value, to: run, parts }
    run -= value
    return row
  }
  const rows: Row[] = [{ label: 'Revenue', value: e.revenue, kind: 'in', share: null, from: 0, to: e.revenue, parts: split('revenue') }]
  rows.push(out('Not delivered', e.notDelivered, e.unshipped >= 1 ? returns.filter((p) => p.value >= 1) : [], null))
  rows.push(out('GST', e.gst, split('gst'), null))
  rows.push({ label: 'Net sales', value: e.netSales, kind: 'sum', share: of(e.netSales), from: 0, to: e.netSales, parts: [] })
  rows.push(out('Product cost', e.goods, split('goods'), of(e.goods)))
  rows.push({ label: 'Gross profit', value: e.grossProfit, kind: 'sum', share: e.grossMargin, from: 0, to: e.grossProfit, parts: [] })
  rows.push(out('Shipping & fees', e.fees, split('fees'), of(e.fees)))
  rows.push(out('Ads', e.ads, split('ads'), of(e.ads)))
  if (e.fixed > 0) rows.push(out('Fixed costs', e.fixed, [], of(e.fixed)))
  rows.push({ label: 'Net profit', value: e.net, kind: 'net', share: e.netMargin, from: 0, to: e.net, parts: [] })
  return rows
}

const GRID = 'grid grid-cols-[minmax(0,1fr)_auto_2.75rem] items-center gap-x-3 sm:grid-cols-[8.5rem_minmax(0,1fr)_6rem_3rem]'

/** Where the money goes: the period's P&L, top to bottom, with the biggest cost in red. Lines with more behind them open. */
export function MoneyFlow({ e, byStore }: { e: PnlEstimate; byStore?: { store: { name: string }; pnl: PnlEstimate }[] }) {
  const rows = flowRows(e, byStore)
  const lo = Math.min(0, ...rows.map((r) => Math.min(r.from, r.to))), hi = Math.max(1, ...rows.map((r) => Math.max(r.from, r.to)))
  const at = (v: number) => ((v - lo) / (hi - lo)) * 100
  const worst = Math.max(...rows.filter((r) => r.kind === 'out').map((r) => r.value))
  const bar = (r: Row) => (r.kind === 'net' ? (r.value < 0 ? 'bg-bad' : 'bg-lime') : r.kind === 'out' ? (r.value === worst && worst > 0 ? 'bg-bad' : 'bg-ink-4/70') : 'bg-ink')
  const amount = (r: Row) => (Math.round(r.value) === 0 ? '₹0' : r.kind === 'out' ? inr(-r.value) : r.kind === 'net' && r.value > 0 ? `+${inr(r.value)}` : inr(r.value))

  return (
    <section aria-labelledby="flow-h" className="glass rise p-2 [--delay:60ms]">
      <Heading id="flow-h">Where the money goes</Heading>
      <ul className="px-2 pb-1 sm:px-3">
        {rows.map((r) => {
          const strong = r.kind !== 'out'
          const [a, b] = [Math.min(r.from, r.to), Math.max(r.from, r.to)]
          const line = (
            <span className={`${GRID} min-h-10 py-1.5`}>
              <span className={`flex items-center gap-1 text-sm ${strong ? 'font-semibold text-ink' : 'text-ink-2'}`}>{r.label}{r.parts.length > 0 && <ChevronRight className="size-3.5 text-ink-4 transition-transform group-open:rotate-90" aria-hidden />}</span>
              <span aria-hidden className="relative h-2 max-sm:col-span-3 max-sm:row-start-2 max-sm:mt-1.5 max-sm:h-1.5">
                {lo < 0 && <span className="absolute -inset-y-1 w-px bg-line-strong" style={{ left: `${at(0)}%` }} />}
                <span className={`absolute inset-y-0 min-w-0.5 rounded-[2px] ${bar(r)}`} style={{ left: `${at(a)}%`, width: `${at(b) - at(a)}%` }} />
              </span>
              <span className={`text-right tabular-nums ${r.kind === 'net' ? `text-lg font-bold ${r.value < 0 ? 'text-bad' : r.value > 0 ? 'text-good' : 'text-ink-2'}` : strong ? 'font-semibold' : 'text-ink-2'}`}>{amount(r)}</span>
              <span className="text-right text-xs tabular-nums text-ink-3">{r.share === null ? '' : `${r.share < 0 ? '−' : ''}${pct(Math.abs(r.share))}`}</span>
            </span>
          )
          return (
            <li key={r.label} className={r.kind === 'sum' || r.kind === 'net' ? 'border-t border-line-strong' : ''}>
              {r.parts.length === 0 ? line : (
                <details className="group">
                  <summary className="cursor-pointer list-none rounded-md hover:bg-raised [&::-webkit-details-marker]:hidden">{line}</summary>
                  <dl className="mb-2 space-y-1 border-l border-line-strong pl-3 text-[0.8125rem] text-ink-3">
                    {r.parts.map((p) => <div key={p.label} className="flex justify-between gap-3 pr-[3.5rem] sm:pr-[3.75rem]"><dt>{p.label}</dt><dd className="tabular-nums">{inr(r.kind === 'out' ? -p.value : p.value)}</dd></div>)}
                  </dl>
                </details>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
