import { AlertTriangle, ChevronRight, Clock } from 'lucide-react'
import type { capitalSummary } from '@/lib/capital'
import type { Forecast } from '@/lib/forecast'
import type { GstMonth, GstResult } from '@/lib/gst'
import { inr } from '@/lib/metrics'
import type { VfState } from './bits'
import { MoneyCard } from './CashCard'
import { ForecastChart } from './ForecastChart'
import { Info } from './Tile'

/** To the paisa: the portal asks for exact figures. */
const exact = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const rs = (paise: number) => inr(paise / 100)
const day = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const monthName = (ym: string) => new Date(`${ym}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' })
export const shortMonth = (ym: string) => new Date(`${ym}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'short', year: '2-digit', timeZone: 'UTC' })
const daysFrom = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000)

const HERO = 'text-[2.25rem] font-semibold leading-tight tracking-[-0.035em] tabular-nums'

/** A return's due date: plain when far off, amber within 3 days, red when late. The state is always in words. */
function Due({ gstr, on, today }: { gstr: '1' | '3B'; on: string; today: string }) {
  const left = daysFrom(today, on)
  const state = left < 0 ? ` · ${-left} ${-left === 1 ? 'day' : 'days'} late` : left === 0 ? ' · today' : left <= 3 ? ` · in ${left} ${left === 1 ? 'day' : 'days'}` : ''
  const tone = left < 0 ? 'bg-bad/12 text-bad ring-bad/45' : left <= 3 ? 'bg-warn/10 text-warn ring-warn/40' : 'text-ink-2 ring-line-strong'
  const Icon = left < 0 ? AlertTriangle : left <= 3 ? Clock : null
  return (
    <span className={`inline-flex h-[26px] items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-xs font-semibold ring-1 ${tone}`}>
      {Icon ? <Icon className="size-3.5 shrink-0" aria-hidden /> : null}
      <span><span className="@max-sm:hidden">GSTR-</span>{gstr} · {day(on)}{state}</span>
    </span>
  )
}

function MonthRows({ m }: { m: GstMonth }) {
  const itc = ([
    ['vFulfill', m.itc.vfulfill], ['Meta ads', m.itc.meta], ['Checkout', m.itc.checkout], ['Gateways', m.itc.gateway], ['RCM', m.itc.rcm], ['Entered by hand', m.itc.manual],
  ] as [string, number][]).filter(([, v]) => v !== 0)
  const out = ([['IGST', m.output.igst], ['CGST', m.output.cgst], ['SGST', m.output.sgst], ['Entered by hand', m.output.manual]] as [string, number][]).filter(([, v]) => v !== 0)
  const rows: { label: string; value: string; parts?: [string, number][] }[] = [
    { label: 'Output tax', value: exact(m.output.total), parts: out },
    { label: 'Input credit', value: exact(m.itc.total), parts: itc },
    { label: 'Credit before', value: exact(m.opening) },
    { label: 'Credit after', value: exact(m.closing) },
    { label: 'RCM, in cash', value: exact(m.rcm) },
    ...(m.payable > 0 ? [{ label: 'Tax, in cash', value: exact(m.payable) }] : []),
  ]
  return (
    <dl className="divide-y divide-line border-t border-line text-sm">
      {rows.map((r) => (
        <div key={r.label} className="py-2">
          <div className="flex justify-between gap-4"><dt className="text-ink-2">{r.label}</dt><dd className="font-medium tabular-nums">{r.value}</dd></div>
          {r.parts && r.parts.length > 0 && <dd className="mt-1 space-y-0.5 pl-3 text-xs text-ink-3">{r.parts.map(([k, v]) => <span key={k} className="flex justify-between gap-4"><span>{k}</span><span className="tabular-nums">{exact(v)}</span></span>)}</dd>}
        </div>
      ))}
    </dl>
  )
}

/**
 * GST for the one GSTIN: every month not filed yet (after the latest credit balance entered on Settings) and the
 * month in progress, each opening to how it is worked out. Same figures whichever store is picked: GST is never split.
 */
export function GstCard({ g, today, vf }: { g: GstResult | null; today: string; vf: VfState }) {
  if (!g) return <MoneyCard id="gst-h" title="GST" figure="—" sub="Could not be read" />
  const next = g.months[0]
  const info = (
    <ul className="space-y-2">
      <li>An estimate for all stores: one GSTIN. The GSTR-2B decides the credit.</li>
      <li>{g.seed ? `Filed through ${monthName(g.seed.month)}, ${exact(g.seed.balancePaise)} credit left.` : 'No credit balance entered on Settings: it starts at ₹0.'}</li>
      {vf.stale && <li>vFulfill data {vf.phrase}: later deliveries are missing.</li>}
    </ul>
  )
  return (
    <MoneyCard id="gst-h" title="GST" figure={next ? rs(next.cash) : '—'} sub={next ? `${monthName(next.month).split(' ')[0]}${next.partial ? ' so far' : ''}` : null} info={info}>
      <div className="mx-3 mb-2">
        {g.months.map((m) => (
          <details key={m.month} className="group border-t border-line">
            <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center justify-between gap-2 py-1.5 text-sm [&::-webkit-details-marker]:hidden">
              <span className="flex items-center gap-1 font-medium">{shortMonth(m.month)}<ChevronRight className="size-3.5 text-ink-4 transition-transform group-open:rotate-90" aria-hidden /></span>
              <span className="flex flex-wrap items-center gap-1.5"><Due gstr="1" on={m.gstr1Due} today={today} /><Due gstr="3B" on={m.gstr3bDue} today={today} /></span>
            </summary>
            <MonthRows m={m} />
          </details>
        ))}
      </div>
    </MoneyCard>
  )
}

type Capital = ReturnType<typeof capitalSummary>

/** What VXP owes: loans with interest and due dates, then the partners' capital. */
export function CapitalCard({ c }: { c: Capital | null }) {
  if (!c) return null
  const row = 'flex min-h-11 items-center justify-between gap-4 py-1.5'
  return (
    <MoneyCard id="capital-h" title="Loans" figure={rs(c.loanTotalDue)} sub={c.loans.length === 0 && c.partners.length === 0 ? 'Nothing entered' : null}>
      <ul className="mx-3 mb-2 divide-y divide-line border-t border-line text-sm">
        {c.loans.map((l) => (
          <li key={l.id} className={row} title={`${rs(l.amountPaise)} on ${day(l.receivedOn)}${l.repaidPaise ? `, ${rs(l.repaidPaise)} repaid` : ''}${l.interestRate ? `, ${+(l.interestRate * 100).toFixed(2)}% a year, ${rs(l.interest)} interest` : ''}`}>
            <span className="min-w-0"><span className="block truncate text-ink-2">{l.name}</span>
              {l.settled ? <span className="block text-xs text-good">Repaid</span>
                : l.daysOverdue !== null ? <span className="block text-xs text-bad">{l.daysOverdue} days overdue</span>
                  : l.dueOn ? <span className="block text-xs text-ink-3">Due {day(l.dueOn)}</span> : null}
            </span>
            <span className="font-medium tabular-nums">{rs(l.totalDue)}</span>
          </li>
        ))}
        {c.partners.map((p) => (
          <li key={p.name} className={row} title={p.repaid ? `${rs(p.repaid)} returned` : undefined}>
            <span className="min-w-0"><span className="block truncate text-ink-2">{p.name}</span><span className="block text-xs text-ink-3">Partner capital</span></span>
            <span className="font-medium tabular-nums">{rs(p.outstanding)}</span>
          </li>
        ))}
      </ul>
    </MoneyCard>
  )
}

const signed = (paise: number) => `${paise < 0 ? '−' : paise > 0 ? '+' : ''}${inr(Math.abs(paise) / 100)}`

/**
 * Running total of net profit from Day 1 (opening result + every P&L month), and what it takes to clear a loss.
 * Follows the store switch, like the P&L table above it.
 */
export function ForecastCard({ f, scope }: { f: Forecast | null; scope: string }) {
  if (!f) return null
  const tone = (p: number) => (p < 0 ? 'text-bad' : p > 0 ? 'text-good' : 'text-ink')
  const pace = f.average === null ? null : (
    <p className="text-sm text-ink-3"><span className={`font-semibold tabular-nums ${tone(f.average)}`}>{signed(f.average)}</span> a month{f.breakEven && <>, clear by {monthName(f.breakEven)}</>}</p>
  )
  return (
    <section id="forecast" aria-labelledby="forecast-h" className="glass rise @container scroll-mt-16 p-5">
      <h2 id="forecast-h" className="flex items-center gap-1 text-sm font-medium text-ink-2">Total since day 1 · {scope}
        <Info name="About this total">Every month of the P&amp;L added up{f.opening.periodEnd && <>, starting from {signed(f.opening.netPaise)} on {day(f.opening.periodEnd)}</>}. The monthly pace is the average of {f.finishedMonths} finished {f.finishedMonths === 1 ? 'month' : 'months'}.</Info></h2>
      <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1"><p className={`${HERO} ${tone(f.cumulative)}`}>{signed(f.cumulative)}</p>{pace}</div>
      <ForecastChart forecast={f} />
      <details className="group mt-4">
        <summary className="flex min-h-9 cursor-pointer list-none items-center gap-2 text-sm font-semibold text-ink-2 hover:text-ink [&::-webkit-details-marker]:hidden">
          <span aria-hidden className="flex size-4 shrink-0 items-center justify-center"><ChevronRight className="size-4 transition-transform group-open:[transform:rotate(90deg)]" /></span>
          Month by month
        </summary>
        <table className="mt-2 w-full text-left text-sm tabular-nums">
          <thead>
            <tr className="border-b border-line">
              <th scope="col" className="label py-2 font-normal">Month</th>
              <th scope="col" className="label py-2 text-right font-normal">Net profit</th>
              <th scope="col" className="label py-2 text-right font-normal"><span className="hidden @md:inline">Running total</span><span className="@md:hidden">Total</span></th>
            </tr>
          </thead>
          <tbody>
            {f.opening.periodEnd ? (
              <tr className="border-b border-line">
                <th scope="row" className="py-2 font-normal text-ink-2">Up to {day(f.opening.periodEnd)}</th>
                <td className={`py-2 text-right ${tone(f.opening.netPaise)}`}>{signed(f.opening.netPaise)}</td>
                <td className={`py-2 text-right font-semibold ${tone(f.opening.netPaise)}`}>{signed(f.opening.netPaise)}</td>
              </tr>
            ) : null}
            {f.rows.map((r) => (
              <tr key={r.month} className="border-b border-line last:border-0">
                <th scope="row" className="py-2 font-normal text-ink-2"><span className="hidden @md:inline">{monthName(r.month)}{r.partial ? ' (so far)' : ''}</span><span className="@md:hidden">{shortMonth(r.month)}{r.partial ? ' · so far' : ''}</span></th>
                <td className={`py-2 text-right ${tone(r.net)}`}>{signed(r.net)}</td>
                <td className={`py-2 text-right font-semibold ${tone(r.cumulative)}`}>{signed(r.cumulative)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  )
}
