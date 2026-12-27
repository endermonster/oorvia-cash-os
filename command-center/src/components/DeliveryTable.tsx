import { pct, type Closed, type DeliveryRow } from '@/lib/metrics'
import { Fold } from './Tile'

const WINDOWS = [['7d', '7 days'], ['30d', '30 days'], ['lifetime', 'All time']] as const
const rateOf = (c: Closed) => { const n = c.delivered + c.rto; return n === 0 ? null : c.delivered / n }

/** Delivered ÷ closed shipments per product, with the count beside each rate, so a rate from a handful reads as such. */
export function DeliveryTable({ rows }: { rows: DeliveryRow[] }) {
  if (rows.length === 0) return null
  const grid = 'grid grid-cols-3 gap-x-3 gap-y-1 px-3 py-2.5 sm:grid-cols-[minmax(8rem,1.4fr)_repeat(3,minmax(5rem,1fr))] sm:px-4'
  return (
    <Fold title="Delivery rate">
      <div role="table" aria-label="Delivery rate">
        <div role="row" className={`${grid} text-xs text-ink-3`}>
          <span role="columnheader" className="max-sm:sr-only">Product</span>
          {WINDOWS.map(([w, label]) => <span key={w} role="columnheader" className="sm:text-right">{label}</span>)}
        </div>
        <div className="space-y-1.5">
          {rows.map((r) => (
            <div key={r.sku ?? 'all'} role="row" className={`glass-row ${grid}`}>
              <span role="rowheader" className="font-medium max-sm:col-span-3">{r.name}</span>
              {WINDOWS.map(([w]) => <span key={w} role="cell" className="min-w-0 tabular-nums sm:text-right"><DeliveryCell c={r.cells[w]} /></span>)}
            </div>
          ))}
        </div>
      </div>
    </Fold>
  )
}

function DeliveryCell({ c }: { c: DeliveryRow['cells']['lifetime'] }) {
  const all = rateOf(c.all)
  if (all === null) return <span className="text-ink-3">—</span>
  const part = (label: string, x: Closed) => { const v = rateOf(x); return `${label} ${v === null ? '—' : pct(v)}` }
  return (
    <span title={`${part('COD', c.cod)}, ${part('Prepaid', c.prepaid)}`}>
      <span className="block font-semibold">{pct(all)}</span>
      <span className="block text-xs text-ink-3">{c.all.delivered} of {c.all.delivered + c.all.rto}</span>
    </span>
  )
}
