import Link from 'next/link'
import { ArrowUpRight, ChevronRight } from 'lucide-react'
import { SORTS, type AdsDay, type CampaignStats, type SortKey, type StoreAds } from '@/lib/ads'
import { breaksEven, noBreakevenText, roasZone, type Breakeven } from '@/lib/calculator'
import { fmtX, inr, pct } from '@/lib/metrics'
import { Fold, Heading, Tile } from './Tile'

const rs = (paise: number) => inr(paise / 100)
const n = (x: number) => x.toLocaleString('en-IN')
const dayLabel = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' })
type Totals = Omit<StoreAds, 'storeId' | 'be' | 'zone'>
type Zone = CampaignStats['zone']

const TONE: Record<NonNullable<Zone>, string> = { below: 'text-bad', covering: '', profit: 'text-good', early: '' }
const zoneTone = (z: Zone) => (z === null ? '' : TONE[z])

/** ROAS with the breakeven it has to beat under it; the colour says which side it is on. */
function Roas({ roas, be, zone, unmatched = false }: { roas: number | null; be: Breakeven | null; zone: Zone; unmatched?: boolean }) {
  const under = unmatched ? <span className="text-warn">No product</span> : be === null ? <span className="text-warn">No cost</span>
    : breaksEven(be) ? `Breakeven ${fmtX(be.breakevenRoas)}` : <span title={noBreakevenText(be)}>No breakeven</span>
  return <><span className={`font-semibold ${zoneTone(zone)}`}>{roas === null ? '—' : fmtX(roas)}</span>{roas !== null && <span className="block whitespace-nowrap text-xs font-normal tracking-tight text-ink-3">{under}</span>}</>
}

export function AdsTiles({ t, be, how }: { t: Totals; be: Breakeven | null; how: React.ReactNode }) {
  const zone = be && t.roas !== null ? roasZone(t.roas, be) : null
  return (
    <section aria-label="Ads" className="glass rise grid grid-cols-2 gap-2 p-2 sm:grid-cols-3 sm:gap-2.5 sm:p-2.5 xl:grid-cols-6">
      <Tile label="Spend" value={rs(t.spendPaise)} title="Meta" />
      <Tile label="ROAS" value={t.roas === null ? '—' : fmtX(t.roas)} cls={zoneTone(zone) || 'text-ink'} sub={be && breaksEven(be) ? `Breakeven ${fmtX(be.breakevenRoas)}` : null} info={how} />
      <Tile label="CPA" value={t.cpa === null ? '—' : inr(t.cpa)} sub={be && breaksEven(be) ? `Breakeven ${inr(be.breakevenCpa)}` : null} />
      <Tile label="Orders" value={n(t.orders)} sub={t.orders > 0 ? `${t.trackedOrders} tracked` : null} title="Tracked orders carry a campaign ID" />
      <Tile label="CPM" value={t.impressions > 0 ? inr((t.spendPaise / 100 / t.impressions) * 1000) : '—'} title={`${n(t.impressions)} impressions`} />
      <Tile label="CTR" value={t.impressions > 0 ? pct(t.clicks / t.impressions, 2) : '—'} title={`${n(t.clicks)} link clicks`} />
    </section>
  )
}

const sortLabels: Record<SortKey, string> = { spend: 'Spend', orders: 'Orders', cpa: 'CPA', roas: 'ROAS' }
const CAMP = 'grid grid-cols-3 items-baseline gap-x-3 gap-y-1.5 px-3 md:grid-cols-[minmax(12rem,2.6fr)_repeat(6,minmax(0,1fr))_1rem] md:gap-x-4 md:px-4'
const NUM = 'min-w-0 tabular-nums md:text-right'

function Cell({ label, children, cls = '' }: { label: string; children: React.ReactNode; cls?: string }) {
  return <div role="cell" className={`${NUM} ${cls}`}><span className="block text-xs text-ink-3 md:hidden">{label}</span>{children}</div>
}

export function CampaignsTable({ rows, sort, sortHref, storeName, showStore }: {
  rows: CampaignStats[]; sort: SortKey; sortHref: (k: SortKey) => string; storeName: (id: string) => string; showStore: boolean
}) {
  const dir = (k: SortKey) => (sort === k ? (k === 'cpa' ? 'ascending' : 'descending') : undefined)
  return (
    <section aria-labelledby="ads-campaigns" className="glass p-2">
      <Heading id="ads-campaigns" end={(
        <nav aria-label="Sort campaigns" className="glass-pill flex p-[3px] text-sm">
          {SORTS.map((k) => <Link key={k} href={sortHref(k)} scroll={false} aria-current={sort === k ? 'true' : undefined} className={`flex h-8 items-center rounded-[0.6rem] px-2 sm:px-3 ${sort === k ? 'glass-pill-on font-semibold text-ink' : 'text-ink-2 hover:text-ink'}`}>{sortLabels[k]}</Link>)}
        </nav>
      )}>Campaigns</Heading>
      {rows.length === 0 ? <p className="px-3 py-2 text-sm text-ink-3">No campaigns ran</p> : (
        <div role="table" aria-labelledby="ads-campaigns" className="mt-2">
          <div role="row" className={`${CAMP} hidden pb-2 text-xs text-ink-3 md:grid`}>
            <span role="columnheader">Campaign</span>
            {([['Spend', 'spend'], ['ROAS', 'roas'], ['Orders', 'orders'], ['CPA', 'cpa'], ['CPM'], ['CTR']] as [string, SortKey?][]).map(([h, k]) => (
              <span key={h} role="columnheader" aria-sort={k && dir(k)} className={NUM}>{h}{k && sort === k ? (k === 'cpa' ? ' ↑' : ' ↓') : ''}</span>
            ))}
          </div>
          <div role="rowgroup" className="space-y-1.5">
            {rows.map((c) => (
              <div role="row" key={c.id} className={`glass-row ${CAMP} py-3`}>
                <div role="rowheader" className="col-span-3 flex min-w-0 items-start justify-between gap-2 md:col-span-1">
                  <div className="min-w-0">
                    <p className="truncate font-medium" title={c.name}>{c.name}</p>
                    <p className="truncate text-xs text-ink-3">{[showStore && storeName(c.storeId), c.sku, c.status && c.status !== 'ACTIVE' && c.status.toLowerCase().replaceAll('_', ' ')].filter(Boolean).join(' · ')}</p>
                  </div>
                  {c.url && <a href={c.url} target="_blank" rel="noreferrer" aria-label={`${c.name} in Ads Manager`} className="-my-1.5 -mr-2 flex size-9 shrink-0 items-center justify-center text-ink-3 hover:text-ink md:hidden"><ArrowUpRight className="size-4" aria-hidden /></a>}
                </div>
                <Cell label="Spend"><span className="font-semibold">{rs(c.spendPaise)}</span></Cell>
                <Cell label="ROAS"><Roas roas={c.roas} be={c.be} zone={c.zone} unmatched={c.sku === null} /></Cell>
                <Cell label="Orders">{c.orders}</Cell>
                <Cell label="CPA" cls="max-md:hidden">{c.cpa === null ? '—' : inr(c.cpa)}{c.be && breaksEven(c.be) && <span className="block text-xs text-ink-3" title="Breakeven cost per one-unit order">of {inr(c.be.breakevenCpa)}</span>}</Cell>
                <Cell label="CPM" cls="max-md:hidden">{c.cpm === null ? '—' : inr(c.cpm)}</Cell>
                <Cell label="CTR" cls="max-md:hidden">{c.ctr === null ? '—' : pct(c.ctr, 2)}</Cell>
                {c.url && <a href={c.url} target="_blank" rel="noreferrer" aria-label={`${c.name} in Ads Manager`} title="Open in Ads Manager" className="hidden self-center text-ink-3 hover:text-ink md:block"><ArrowUpRight className="size-4" aria-hidden /></a>}
                <details className="group col-span-3 -mb-2 md:hidden">
                  <summary className="flex min-h-9 w-fit cursor-pointer list-none items-center gap-1 text-xs text-ink-3 [&::-webkit-details-marker]:hidden">More<ChevronRight className="size-3.5 transition-transform group-open:rotate-90" aria-hidden /></summary>
                  <div className="grid grid-cols-3 gap-x-3 text-sm"><Cell label="CPA">{c.cpa === null ? '—' : inr(c.cpa)}</Cell><Cell label="CPM">{c.cpm === null ? '—' : inr(c.cpm)}</Cell><Cell label="CTR">{c.ctr === null ? '—' : pct(c.ctr, 2)}</Cell></div>
                </details>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}

const STORE = 'grid grid-cols-3 items-baseline gap-x-3 gap-y-1.5 px-3 md:grid-cols-[minmax(7rem,1.4fr)_repeat(5,minmax(0,1fr))] md:gap-x-4 md:px-4'

export function StoreAdsTable({ rows, storeName }: { rows: StoreAds[]; storeName: (id: string) => string }) {
  return (
    <section aria-labelledby="ads-stores" className="glass p-2">
      <Heading id="ads-stores">Stores</Heading>
      <div role="table" aria-labelledby="ads-stores">
        <div role="row" className={`${STORE} hidden pb-2 text-xs text-ink-3 md:grid`}>
          {['Store', 'Spend', 'ROAS', 'Orders', 'Revenue', 'CPA'].map((h, i) => <span key={h} role="columnheader" className={i ? NUM : ''}>{h}</span>)}
        </div>
        <div role="rowgroup" className="space-y-1.5">
          {rows.map((s) => {
            const idle = s.spendPaise === 0 && s.orders === 0
            return (
              <div role="row" key={s.storeId} className={`glass-row ${STORE} py-3 ${idle ? 'text-ink-3' : ''}`}>
                <div role="rowheader" className="col-span-3 text-lg font-semibold tracking-[-0.015em] md:col-span-1">{storeName(s.storeId)}</div>
                <Cell label="Spend"><span className="font-semibold">{idle ? '—' : rs(s.spendPaise)}</span></Cell>
                <Cell label="ROAS"><Roas roas={s.roas} be={s.be} zone={s.zone} /></Cell>
                <Cell label="Orders">{idle ? '—' : s.orders}</Cell>
                <Cell label="Revenue" cls="max-md:hidden">{idle ? '—' : rs(s.revenuePaise)}</Cell>
                <Cell label="CPA" cls="max-md:hidden">{s.cpa === null ? '—' : inr(s.cpa)}</Cell>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}

const DAY = 'grid grid-cols-[4rem_repeat(3,minmax(0,1fr))] gap-x-3 px-3 py-2.5 text-sm tabular-nums md:grid-cols-[6rem_repeat(6,minmax(0,1fr))] md:px-4'

export function DailyTable({ rows }: { rows: AdsDay[] }) {
  return (
    <Fold title="Day by day">
      <div role="table" aria-label="Day by day">
        <div role="row" className={`${DAY} text-xs text-ink-3`}>
          {['Day', 'Spend', 'ROAS', 'Orders', 'Revenue', 'Impressions', 'Clicks'].map((h, i) => <span key={h} role="columnheader" className={`${i ? 'text-right' : ''} ${i > 3 ? 'max-md:hidden' : ''}`}>{h}</span>)}
        </div>
        <div role="rowgroup" className="divide-y divide-line">
          {rows.map((r) => (
            <div role="row" key={r.date} className={`${DAY} ${r.spendPaise === 0 ? 'text-ink-3' : ''}`}>
              <span role="rowheader" className="whitespace-nowrap text-ink-2">{dayLabel(r.date)}</span>
              {[rs(r.spendPaise), r.roas === null ? '—' : fmtX(r.roas), n(r.orders), rs(r.revenuePaise), n(r.impressions), n(r.clicks)].map((v, i) => (
                <span key={i} role="cell" className={`text-right ${i === 0 ? 'font-semibold' : ''} ${i > 2 ? 'max-md:hidden' : ''}`}>{v}</span>
              ))}
            </div>
          ))}
        </div>
      </div>
    </Fold>
  )
}

