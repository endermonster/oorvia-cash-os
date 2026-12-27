'use client'

import { useState } from 'react'
import { inr, type TrendPoint } from '@/lib/metrics'

const VIEWS = [['profit', 'Profit'], ['revenue', 'Revenue'], ['spend', 'Ads'], ['orders', 'Orders']] as const
type View = (typeof VIEWS)[number][0]
export type TrendColumn = Omit<TrendPoint, 'key'>

/** Days as they are up to about six weeks, then weeks, then calendar months: never more columns than can be read. */
export function trendColumns(points: TrendPoint[]): TrendColumn[] {
  if (points.length <= 45) return points
  const months = points.length > 120
  const groups = new Map<string, TrendPoint[]>()
  points.forEach((p, i) => {
    // Weeks count back from the last day, so the newest column is always a full one.
    const k = months ? p.key.slice(0, 7) : String(Math.floor((points.length - 1 - i) / 7))
    groups.set(k, [...(groups.get(k) ?? []), p])
  })
  return [...groups].map(([k, g]) => {
    const sum = (f: View) => g.reduce((s, p) => s + p[f], 0)
    const label = months ? new Date(`${k}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'short', year: '2-digit', timeZone: 'UTC' }) : g.length === 1 ? g[0].label : `${g[0].label} – ${g.at(-1)!.label}`
    return { label, profit: sum('profit'), revenue: sum('revenue'), spend: sum('spend'), orders: sum('orders') }
  })
}

/** One measure at a time, as columns. Point, tap or use the arrow keys to read a column; otherwise it shows the total. */
/** `totals`: the page's own figures, so the total here is always the headline's, even when Meta's hours lag its day. */
export function TrendChart({ points, totals }: { points: TrendPoint[]; totals: Record<View, number> }) {
  const [view, setView] = useState<View>('profit')
  const [picked, setPicked] = useState<number | null>(null)
  const cols = trendColumns(points)
  const values = cols.map((c) => c[view])
  const hi = Math.max(0, ...values), lo = Math.min(0, ...values)
  const span = hi - lo || 1
  const zero = (hi / span) * 100
  const text = (n: number) => (view === 'orders' ? n.toLocaleString('en-IN') : `${view === 'profit' && Math.round(n) > 0 ? '+' : ''}${inr(n)}`)
  const total = totals[view]
  // Meta's hourly split can trail its daily figure (Today): say so when the columns miss a real part of the spend.
  const lagging = (view === 'profit' || view === 'spend') && totals.spend - points.reduce((s, p) => s + p.spend, 0) > 0.05 * totals.spend
  const on = picked !== null && picked < cols.length ? picked : null
  const shown = on === null ? total : values[on]
  const colour = (v: number) => (view === 'profit' ? (v < 0 ? 'bg-bad' : 'bg-lime') : view === 'revenue' ? 'bg-lime' : 'bg-ink-2')
  const pick = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    setPicked(Math.max(0, Math.min(cols.length - 1, Math.floor(((e.clientX - r.left) / r.width) * cols.length))))
  }
  const ends = [...new Set([0, Math.floor((cols.length - 1) / 2), cols.length - 1])]

  return (
    <section aria-label="Trend" className="glass rise flex min-w-0 flex-col p-2 [--delay:120ms]">
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-2 px-2 sm:px-3">
        <div role="group" aria-label="Measure" className="glass-pill flex p-[3px] max-sm:w-full">
          {VIEWS.map(([id, label]) => (
            <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)}
              className={`h-9 rounded-[0.6rem] px-3 text-sm max-sm:flex-1 sm:h-8 ${view === id ? 'glass-pill-on font-semibold text-ink' : 'text-ink-2 hover:text-ink'}`}>{label}</button>
          ))}
        </div>
        <p aria-live="polite" className="flex items-baseline gap-2 whitespace-nowrap tabular-nums">
          <span className="text-xs text-ink-3">{on === null ? (lagging ? <span className="text-warn">Hours still syncing</span> : 'Total') : cols[on].label}</span>
          <span className={`text-lg font-semibold ${view === 'profit' ? (Math.round(shown) < 0 ? 'text-bad' : Math.round(shown) > 0 ? 'text-good' : 'text-ink-2') : 'text-ink'}`}>{text(shown)}</span>
        </p>
      </div>
      <div role="slider" tabIndex={0} aria-label={VIEWS.find(([id]) => id === view)![1]} aria-valuemin={0} aria-valuemax={Math.max(0, cols.length - 1)} aria-valuenow={on ?? cols.length - 1}
        aria-valuetext={cols.length === 0 ? 'No data' : `${cols[on ?? cols.length - 1].label}: ${text(values[on ?? cols.length - 1])}`}
        onPointerMove={pick} onPointerDown={pick} onPointerLeave={(e) => { if (e.pointerType === 'mouse') setPicked(null) }}
        onKeyDown={(e) => {
          const step = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0
          if (e.key === 'Escape') setPicked(null)
          if (!step) return
          e.preventDefault()
          setPicked(Math.max(0, Math.min(cols.length - 1, (on ?? cols.length - (step < 0 ? 0 : 1)) + step)))
        }}
        className="relative mx-2 mt-3 flex h-44 touch-pan-y sm:mx-3 sm:h-auto sm:min-h-52 sm:flex-1">
        <span aria-hidden className="absolute inset-x-0 h-px bg-line-strong" style={{ top: `${zero}%` }} />
        {cols.map((c, i) => {
          const v = values[i], h = (Math.abs(v) / span) * 100
          return (
            <span key={c.label + i} aria-hidden className="relative min-w-0 flex-1">
              <span className={`absolute inset-x-[12%] mx-auto max-w-14 rounded-[3px] transition-opacity ${colour(v)} ${on !== null && on !== i ? 'opacity-35' : ''}`}
                style={{ top: `${v >= 0 ? zero - h : zero}%`, height: `${h}%`, minHeight: v === 0 ? 0 : 2 }} />
            </span>
          )
        })}
      </div>
      <div aria-hidden className="mx-2 flex justify-between px-1 pb-1 pt-2 text-xs text-ink-4 sm:mx-3">{ends.map((i) => <span key={i}>{cols[i]?.label}</span>)}</div>
    </section>
  )
}
