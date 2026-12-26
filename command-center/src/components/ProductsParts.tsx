import { AlertTriangle, ChevronRight, Package } from 'lucide-react'
import Image from 'next/image'
import { assignCampaign, deleteCogs, saveCogs, saveStage } from '@/app/settings/actions'
import { breaksEven } from '@/lib/calculator'
import { fmtX, inr, MIN_SAMPLE, pct, type OrderSplit, type ProductStats } from '@/lib/metrics'
import Link from 'next/link'
import { versionLabel, type Family } from '@/lib/products'
import { FIRST_COST_FROM, STAGE_LABEL, STAGES } from '@/lib/settings'
import { beforeStock, unshipped } from '@/lib/stages'
import type { SettingsProduct } from '@/lib/settings-load'
import type { Listing } from '@/lib/shopify/catalog'
import type { Campaign, Product } from '@/lib/types'
import { Signed, tone } from './bits'
import { CallChip, codShareLabel } from './Home'
import { SettingsForm } from './SettingsForm'

/** One product with everything its card shows. `setup` null: the form data could not be read. */
export type ProductItem = ProductStats & { listing: Listing | null; setup: SettingsProduct | null; unitsPerDay: number; /** Its store's Meta has never synced: no ad data, not no ads. */ metaOff: boolean }

const field = 'glass-pill h-9 border border-line-strong px-2.5 text-sm text-ink focus:outline-2 focus:outline-sodium sm:h-10 sm:px-3'
const input = `${field} w-full`
const label = 'flex min-w-0 flex-col gap-1 text-xs text-ink-3 sm:text-[0.8125rem]'
const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const rupees = (paise: number) => (paise / 100).toFixed(2).replace(/\.00$/, '')
const adPerOrder = (s: ProductStats) => (s.orders > 0 ? s.spend / s.orders : 0)
const perOrder = (s: ProductStats) => (s.orders > 0 ? s.contributionIfShipped / s.orders : 0)
const money = (n: number) => `${n > 0 ? '+' : ''}${inr(n)}`
const kept = (n: number) => `${inr(Math.abs(n))} ${n < 0 ? 'lost' : 'kept'} per order`

const PARTS = [['notDelivered', 'Not delivered', '#33383e', 'Lost'], ['gst', 'GST', '#4d545c', 'GST'], ['goods', 'Product', '#6b737c', 'Product'], ['fees', 'Shipping, fees, returns', '#929aa3', 'Fees']] as const

export function SplitKey() {
  const items = [...PARTS.map(([, t, c, short]) => [t, c, short]), ['Left for ads', 'var(--color-lime)', 'For ads'], ['Ad cost', 'var(--color-ink)', 'Ad cost'], ['Over', 'var(--color-bad)', 'Over']]
  return (
    <ul aria-label="Bar key" className="flex flex-wrap gap-x-2.5 gap-y-0.5 text-[0.625rem] text-ink-3 sm:gap-x-4 sm:text-xs">
      {items.map(([t, c, short]) => <li key={t} className="flex items-center gap-1 sm:gap-1.5"><span aria-hidden className="size-1.5 rounded-[2px] sm:size-2" style={{ background: c }} /><span className="sm:hidden">{short}</span><span className="hidden sm:inline">{t}</span></li>)}
    </ul>
  )
}

/** The widest bar on the page, ₹: every product's bar is drawn to this one scale, so they compare. */
export const splitScale = (all: ProductStats[]) => Math.max(1, ...all.flatMap((s) => (s.split ? [s.split.order, s.split.order - s.split.left + adPerOrder(s)] : [])))

function SplitBar({ s, split, scale, waiting }: { s: ProductStats; split: OrderSplit; scale: number; waiting: boolean }) {
  const ad = adPerOrder(s)
  const w = (n: number) => `${(Math.max(0, n) / scale) * 100}%`
  const before = split.order - Math.max(0, split.left)
  const net = split.left - ad
  const cell = 'h-full shrink-0 border-r-2 border-raised'
  return (
    <div className="mt-2.5 sm:mt-3">
      <p className="flex flex-wrap justify-between gap-x-3 text-xs leading-snug text-ink-3 sm:text-sm">
        <span>{split.left > 0 ? <><b className="font-semibold text-good">{inr(split.left)}</b> left for ads of {inr(split.order)}</> : <b className="font-semibold text-bad">Nothing left for ads of {inr(split.order)}</b>}{s.spend > 0 && <>, ads cost <b className="font-semibold text-ink">{inr(ad)}</b></>}</span>
        {s.spend > 0 && !waiting && <span className={`font-semibold ${net < 0 ? 'text-bad' : 'text-good'}`}>{kept(net)}{s.testOrders + s.noStockOrders > 0 ? ', if shipped' : ''}</span>}
      </p>
      <div aria-hidden className="mt-1.5 flex h-2 sm:h-3">
        {PARTS.map(([k, , c]) => <span key={k} className={cell} style={{ width: w(split[k]), background: c }} />)}
        <span className={`${cell} bg-lime`} style={{ width: w(split.left) }} />
      </div>
      {s.spend > 0 && (
        <div aria-hidden className="mt-0.5 flex h-1 sm:h-1.5">
          <span className="shrink-0" style={{ width: w(before) }} />
          <span className="h-full shrink-0 bg-ink" style={{ width: w(Math.min(ad, Math.max(0, split.left))) }} />
          <span className="h-full shrink-0 bg-bad" style={{ width: w(ad - Math.max(0, split.left)) }} />
        </div>
      )}
    </div>
  )
}

export function Photo({ url, name, className }: { url: string | null | undefined; name: string; className: string }) {
  if (!url) return <span className={`hatch flex shrink-0 items-center justify-center text-ink-4 ${className}`}><Package className="size-4" aria-hidden /></span>
  // Shopify's CDN resizes by `width`, so Vercel has nothing to optimise.
  return <Image unoptimized src={`${url}${url.includes('?') ? '&' : '?'}width=240`} alt={name} width={240} height={240} className={`shrink-0 bg-raised-2 object-cover ${className}`} />
}

function Fig({ k, v, sub, cls = 'text-ink', subCls = 'text-ink-3' }: { k: string; v: React.ReactNode; sub?: React.ReactNode; cls?: string; subCls?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[0.6875rem] leading-tight text-ink-3 sm:text-xs">{k}</dt>
      <dd className={`whitespace-nowrap text-[0.9375rem] font-semibold leading-snug tracking-[-0.01em] sm:text-lg ${cls}`}>{v}</dd>
      {sub && <dd className={`text-[0.6875rem] leading-tight sm:text-xs ${subCls}`}>{sub}</dd>}
    </div>
  )
}

/** Stock on Shopify against this week's pace. Shopify's count is whatever was typed there, so it is named as the source. */
export function stockText(stock: number | null | undefined, unitsPerDay: number): { v: string; sub: string; low: boolean } {
  if (stock === null || stock === undefined) return { v: '–', sub: 'not tracked', low: false }
  if (stock <= 0) return { v: 'None', sub: stock < 0 ? `${-stock} units owed` : 'on Shopify', low: unitsPerDay > 0 || stock < 0 }
  if (unitsPerDay <= 0) return { v: String(stock), sub: 'on Shopify', low: false }
  const days = Math.floor(stock / unitsPerDay)
  return { v: String(stock), sub: days > 60 ? 'on Shopify' : `${days} ${days === 1 ? 'day' : 'days'} left`, low: days <= 7 }
}

const StageText = ({ p }: { p: Product }) => (
  <><span className={`font-semibold ${p.stage === 'live' ? 'text-good' : beforeStock(p.stage) ? 'text-warn' : 'text-ink-2'}`}>{STAGE_LABEL[p.stage]}</span>{p.indianSupplier ? ', Indian supplier' : p.liveSince ? `, ships from ${day(p.liveSince)}` : beforeStock(p.stage) ? ', no ship date' : ''}</>
)

/** The call, or what it is waiting for: with some of the store's ads in no product, any advice here could be wrong. */
const Call = ({ s, waiting }: { s: ProductItem; waiting: boolean }) => (s.roas !== null && (waiting || s.ordersMissingCogs > 0)
  ? <span className="inline-flex h-6 shrink-0 items-center whitespace-nowrap rounded-md bg-warn/10 px-2 text-xs font-semibold text-warn ring-1 ring-warn/40 sm:h-8 sm:rounded-lg sm:px-3 sm:text-sm">{waiting ? 'Assign ads first' : 'Add cost'}</span>
  : <CallChip s={s} off={s.metaOff} compact />)

function Version({ s, badge, scale, today, waiting }: { s: ProductItem; badge: string | null; scale: number; today: string; waiting: boolean }) {
  const p = s.product
  const stock = stockText(s.listing?.stock, s.unitsPerDay)
  const e = s.economics
  // Uncoloured while waiting: more ad spend is coming, so neither is good or bad yet.
  const zone = waiting ? 'text-ink-2' : s.zone === 'below' || (e && !breaksEven(e)) ? 'text-bad' : s.zone === 'profit' ? 'text-good' : 'text-ink'
  return (
    <div className={badge ? 'min-w-0 rounded-[0.625rem] border border-line-strong p-2.5 sm:p-4' : 'min-w-0'}>
      {badge && (
        <div className="mb-2 flex items-center gap-2 sm:mb-3 sm:gap-3">
          <span className="flex h-6 min-w-6 items-center justify-center rounded-md bg-raised-2 px-1.5 text-xs font-bold text-ink sm:h-7 sm:min-w-7 sm:text-sm">{badge}</span>
          <p className="min-w-0 flex-1 text-xs leading-tight text-ink-3 sm:text-sm"><span className="font-semibold text-ink">{p.sku}</span><br /><StageText p={p} /></p>
          <Call s={s} waiting={waiting} />
        </div>
      )}
      <dl className={`grid grid-cols-3 gap-x-2 gap-y-2 sm:gap-x-4 sm:gap-y-3 ${badge ? '' : 'lg:grid-cols-6'}`}>
        <Fig k="ROAS" v={s.roas === null ? '–' : fmtX(s.roas)} cls={s.roas === null ? 'text-ink-3' : zone} sub={e === null ? 'needs a cost' : breaksEven(e) ? `needs ${fmtX(e.breakevenRoas)}` : 'never breaks even'} subCls={e === null ? 'text-warn' : undefined} />
        <Fig k="Orders" v={s.orders} sub={codShareLabel(s)} />
        <Fig k="Profit (est.)" v={waiting ? money(s.contribution) : <>{s.contribution > 0 && '+'}<Signed value={s.contribution} /></>} cls={waiting ? 'text-ink-2' : tone(s.contribution)} sub={waiting && s.testOrders + s.noStockOrders === 0 ? 'some ads missing' : s.testOrders + s.noStockOrders > 0 ? `${inr(s.contributionIfShipped)} if shipped` : 'after ads'} />
        <Fig k="Ad spend" v={inr(s.spend)} sub="Meta" />
        <Fig k="Stock" v={stock.v} cls={stock.low ? 'text-warn' : 'text-ink'} sub={stock.sub} subCls={stock.low ? 'text-warn' : undefined} />
        <Fig k="Unit cost" v={p.cogs === null ? 'Add it' : inr(p.cogs)} cls={p.cogs === null ? 'text-warn' : 'text-ink'} sub="ex-GST" />
      </dl>
      {s.split && p.cogs !== null && s.ordersMissingCogs === 0 && <SplitBar s={s} split={s.split} scale={scale} waiting={waiting} />}
      {s.orders === 0 && s.spend > 0 && <p className="mt-2 text-xs text-bad sm:text-sm">{inr(s.spend)} spent, no orders</p>}
      <Editor s={s} today={today} />
    </div>
  )
}

/** Cost, stage and ships-from date, edited where they matter. */
function Editor({ s, today }: { s: ProductItem; today: string }) {
  const { setup, product: p } = s
  if (!setup) return null
  return (
    <details className="group mt-1 sm:mt-2">
      <summary aria-label={`Edit ${p.sku}`} className="flex min-h-8 w-fit cursor-pointer list-none items-center gap-1.5 text-xs font-medium text-ink-2 hover:text-ink sm:text-sm [&::-webkit-details-marker]:hidden">
        <ChevronRight className="size-3.5 transition-transform group-open:rotate-90" aria-hidden />Edit cost and stage
      </summary>
      <Forms s={s} setup={setup} today={today} />
    </details>
  )
}

function Forms({ s: { product: p }, setup, today }: { s: ProductItem; setup: SettingsProduct; today: string }) {
  const ids = <><input type="hidden" name="store" value={p.storeId} /><input type="hidden" name="sku" value={p.sku} /></>
  const future = setup.costs.filter((c) => c.effectiveFrom > today)
  return (
    <div className="pb-1">
      <div className="grid gap-4 border-t border-line-strong pt-3 lg:grid-cols-2">
        <SettingsForm action={saveCogs} submit="Save cost" className="space-y-2.5">
          {ids}
          <div className="grid grid-cols-2 gap-2">
            <label className={label}>Cost per unit (₹, ex-GST)<input name="cogs" required inputMode="decimal" defaultValue={p.cogs === null ? '' : rupees(p.cogs * 100)} className={input} /></label>
            <label className={label}>From<input name="from" type="date" required defaultValue={setup.costs.length > 0 ? today : FIRST_COST_FROM} className={input} /></label>
          </div>
        </SettingsForm>
        <SettingsForm action={saveStage} submit="Save stage" tone="quiet" className="space-y-2.5">
          {ids}
          <div className="grid grid-cols-2 gap-2">
            <label className={label}>Stage<select name="stage" defaultValue={setup.stage} className={`${input} [&_option]:bg-raised`}>{STAGES.map((st) => <option key={st} value={st}>{STAGE_LABEL[st]}</option>)}</select></label>
            <label className={label}>Ships from<input name="ships" type="date" defaultValue={setup.shipsFrom ?? ''} className={input} /></label>
          </div>
          <label className="flex min-h-9 w-fit cursor-pointer items-center gap-2 text-xs text-ink-2"><input name="india" type="checkbox" defaultChecked={setup.indianSupplier} className="size-4 accent-lime" />Indian supplier: test orders ship</label>
        </SettingsForm>
      </div>
      <p className="mt-2.5 text-xs leading-snug text-ink-3">Without an Indian supplier, orders before “Ships from” are tests and earn ₹0. While out of stock, COD orders count as cancelled and prepaid as normal. A stage counts from the day you save it, a new cost from its date on. Change it in Shopify too, or the next sync puts Shopify’s back.{future.length > 0 && ` Already set: ${future.map((c) => `₹${rupees(c.cogsPaise)} from ${day(c.effectiveFrom)}`).join(', ')}.`}</p>
      {setup.costs.length > 0 && (
        <details className="mt-1">
          <summary className="min-h-9 cursor-pointer py-2 text-xs text-ink-3 hover:text-ink">Cost history ({setup.costs.length})</summary>
          <ul className="space-y-1.5">
            {[...setup.costs].reverse().map((c) => (
              <li key={c.effectiveFrom} className="flex flex-wrap items-center gap-3 text-xs">
                <span className="w-24 text-ink-2">{day(c.effectiveFrom)} {c.effectiveFrom.slice(0, 4)}</span><span className="w-16 text-right tabular-nums">₹{rupees(c.cogsPaise)}</span>
                <SettingsForm action={deleteCogs} submit="Remove" tone="danger">{ids}<input type="hidden" name="from" value={c.effectiveFrom} /></SettingsForm>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}

/** List or Board: two ways to see the same products. */
export function LayoutSwitch({ board, list, boardHref }: { board: boolean; list: string; boardHref: string }) {
  const item = (label: string, to: string, on: boolean) => (
    <Link href={to} scroll={false} aria-current={on ? 'true' : undefined} className={`flex h-9 items-center rounded-[0.6rem] px-3.5 text-sm max-sm:h-10 ${on ? 'glass-pill-on font-semibold text-ink' : 'text-ink-2 hover:text-ink'}`}>{label}</Link>
  )
  return <div role="group" aria-label="Layout" className="glass-pill flex w-fit shrink-0 p-0.5">{item('List', list, !board)}{item('Board', boardHref, board)}</div>
}

/** A board card's figures for the period: nothing when nothing sold, no profit while something it needs is missing. */
export function CardFigures({ s, waiting }: { s: ProductItem; waiting: boolean }) {
  const costMissing = s.product.cogs === null || s.ordersMissingCogs > 0
  const idle = s.product.stage === 'failed' && s.orders === 0 && s.spend === 0
  return (
    <>
      {(s.orders > 0 || s.spend > 0) && (
        <p className="text-ink-2">{s.orders} {s.orders === 1 ? 'order' : 'orders'}{!waiting && !costMissing && !s.metaOff && <> · <span className={`font-semibold ${tone(s.contribution)}`}>{s.contribution > 0 && '+'}<Signed value={s.contribution} /></span></>}</p>
      )}
      {!waiting && !costMissing && !s.metaOff && s.testOrders + s.noStockOrders > 0 && <p>{money(s.contributionIfShipped)} if shipped</p>}
      {idle ? null : costMissing ? <p className="text-warn">No cost</p> : waiting && s.spend > 0 ? <p className="text-warn">Assign ads first</p> : s.metaOff && s.orders > 0 ? <p className="text-warn">No ad data</p> : null}
    </>
  )
}

/** Which A/B version does better per order, and whether there are enough orders to say so. Null with nothing to compare. */
export function abVerdict(f: Family<ProductStats>): string | null {
  if (f.versions.length < 2) return null
  const name = (s: ProductStats) => versionLabel(s.product.sku, f.original)
  if (f.versions.some((s) => s.ordersMissingCogs > 0)) return 'Some orders have a line with no cost, so the versions can’t be compared fairly.'
  const ran = f.versions.filter((s) => s.orders > 0 && s.spend > 0).sort((a, b) => perOrder(b) - perOrder(a))
  if (ran.length < 2) return 'Only one version has both ads and orders, so there is nothing to compare yet.'
  const thin = ran.filter((s) => s.orders < MIN_SAMPLE)
  const lead = `${name(ran[0])} is ahead: ${kept(perOrder(ran[0]))}, against ${ran.slice(1).map((s) => `${kept(perOrder(s)).replace(' per order', '')} on ${name(s)}`).join(' and ')}.`
  return thin.length === 0 ? lead : `${lead} Too early to call: ${thin.map((s) => `${name(s)} has ${s.orders} ${s.orders === 1 ? 'order' : 'orders'}`).join(', ')}.`
}

/** `waiting`: a real share of this store's ad spend is tied to no product yet. */
export function FamilyCard({ f, scale, storeName, today, waiting = false }: { f: Family<ProductItem>; scale: number; storeName: string; today: string; waiting?: boolean }) {
  const [first] = f.versions
  const ab = f.versions.length > 1
  const sum = (k: 'orders' | 'spend' | 'contribution') => f.versions.reduce((t, s) => t + s[k], 0)
  const total = sum('contribution')
  return (
    <article className="glass-row p-2.5 sm:p-4">
      <div className="flex items-start gap-2.5 sm:gap-4">
        <Photo url={first.listing?.image} name={first.product.name} className="size-11 rounded-lg sm:size-20 sm:rounded-xl" />
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold leading-tight tracking-[-0.01em] sm:text-lg">{first.product.name}</h3>
          <p className="mt-0.5 text-xs leading-tight text-ink-3 sm:text-sm">{ab ? `${storeName} · ${f.versions.length} versions` : `${first.product.sku} · ${storeName}`} · {inr(first.product.price)}</p>
          {ab
            ? <p className="mt-0.5 text-xs leading-tight text-ink-2 sm:text-sm">{sum('orders')} orders · {inr(sum('spend'))} ads{!waiting && <> · <span className={`font-semibold ${tone(total)}`}>{total > 0 && '+'}<Signed value={total} /></span></>}</p>
            : <p className="mt-0.5 text-xs leading-tight text-ink-3 sm:text-sm"><StageText p={first.product} /></p>}
        </div>
        {!ab && <Call s={first} waiting={waiting} />}
      </div>
      {ab && <p className="mt-2 max-w-[80ch] text-xs leading-snug text-ink-2 sm:mt-3 sm:text-sm">{waiting ? `Some of ${storeName}’s ads belong to no product yet, so the versions can’t be compared fairly.` : abVerdict(f)}</p>}
      <div className={`mt-2.5 sm:mt-4 ${ab ? 'grid gap-2 sm:gap-3 lg:grid-cols-2' : ''}`}>
        {f.versions.map((s) => <Version key={s.product.sku} s={s} badge={ab ? versionLabel(s.product.sku, f.original) : null} scale={scale} today={today} waiting={waiting} />)}
      </div>
    </article>
  )
}

/** Ad spend in no product: the campaign's ads lead to no product page, so it is tied to one here by hand. */
export function Unmatched({ campaigns, products, storeName }: { campaigns: (Campaign & { spend: number; suggested: string | null })[]; products: Product[]; storeName: (id: string) => string }) {
  if (campaigns.length === 0) return null
  return (
    <section aria-label="Ad spend with no product" className="glass space-y-3 p-3 sm:px-5 sm:py-4">
      {campaigns.map((c) => (
        <div key={c.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2.5">
          <div className="flex min-w-0 flex-1 basis-72 gap-2.5">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden />
            <p className="min-w-0 text-xs leading-snug text-ink-3 sm:text-sm"><b className="font-semibold text-ink">{inr(c.spend)} of {storeName(c.storeId)}’s ads belong to no product.</b> “{c.name}” leads to no product page, so it is left out below. Which product is it for?</p>
          </div>
          <SettingsForm action={assignCampaign} submit="Assign" className="flex items-center gap-2 max-sm:pl-[1.625rem]">
            <input type="hidden" name="campaign" value={c.id} />
            <select name="sku" aria-label={`Product for ${c.name}`} defaultValue={c.suggested ?? ''} required className={`${field} w-32 [&_option]:bg-raised sm:w-40`}>
              <option value="" disabled>Choose</option>
              {products.filter((p) => p.storeId === c.storeId).map((p) => <option key={p.sku} value={p.sku}>{p.sku}</option>)}
            </select>
          </SettingsForm>
        </div>
      ))}
    </section>
  )
}

/** Products with no orders and no ads in the period, judged on the last 365 days. Each opens to its forms. */
export function QuietList({ items, storeName, today }: { items: ProductItem[]; storeName: (id: string) => string; today: string }) {
  const row = (s: ProductItem) => {
    const n = s.closed.delivered + s.closed.rto
    const line = (
        <>
          <Photo url={s.listing?.image} name={s.product.name} className="size-8 rounded-md sm:size-10 sm:rounded-lg" />
          <div className="min-w-0">
            <p className="truncate text-[0.8125rem] font-medium leading-tight sm:text-[0.9375rem]">{s.product.name}</p>
            <p className="truncate text-[0.6875rem] leading-tight text-ink-3 sm:text-xs">{s.product.sku} · {storeName(s.product.storeId)} · {STAGE_LABEL[s.product.stage]}{s.product.cogs === null && <span className="text-warn"> · no cost</span>}<span className="sm:hidden">{s.orders > 0 && ` · ${s.orders} orders`}</span></p>
          </div>
          <p className="hidden text-right text-sm text-ink-2 sm:block">{s.orders} orders</p>
          <p className="hidden text-right text-sm text-ink-2 sm:block">{n > 0 ? `${pct(s.closed.delivered / n)} del.` : '–'}</p>
          <p className="hidden text-right text-sm text-ink-2 sm:block">{s.roas === null || s.orders === 0 ? '–' : fmtX(s.roas)}</p>
          <p className={`text-right text-[0.8125rem] font-semibold tabular-nums sm:text-[0.9375rem] ${tone(s.contribution)}`}>{s.orders === 0 && s.spend === 0 ? <span className="text-ink-3">–</span> : <>{s.contribution > 0 && '+'}<Signed value={s.contribution} /></>}</p>
        </>
    )
    const cols = 'grid min-h-11 grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-x-2.5 py-1 sm:grid-cols-[auto_minmax(0,1fr)_7rem_6rem_5rem_7rem_auto] sm:gap-x-4 sm:py-2'
    return (
      <li key={`${s.product.storeId}:${s.product.sku}`} className="border-t border-line px-1 first:border-t-0 sm:px-2">
        {s.setup ? (
          <details className="group">
            <summary className={`${cols} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>{line}<ChevronRight className="size-3.5 text-ink-3 transition-transform group-open:rotate-90" aria-label="Edit cost and stage" /></summary>
            <Forms s={s} setup={s.setup} today={today} />
          </details>
        ) : <div className={cols}>{line}</div>}
      </li>
    )
  }
  const shown = items.slice(0, 6), more = items.slice(6)
  return (
    <>
      <ul>{shown.map(row)}</ul>
      {more.length > 0 && (
        <details className="border-t border-line">
          <summary className="flex min-h-10 cursor-pointer items-center px-1 text-xs font-medium text-ink-2 hover:text-ink sm:px-2 sm:text-sm">Show {more.length} more</summary>
          <ul>{more.map(row)}</ul>
        </details>
      )}
    </>
  )
}

const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine']
const word = (n: number) => WORDS[n] ?? String(n)

/**
 * The page's one sentence: how many products with ads pay for them, versions of one product counted together. Test
 * orders are judged as if they shipped, and it says so; a missing cost withholds the verdict, as it only flatters profit.
 */
export function productsVerdict(fams: Family<ProductStats>[], metaMissing = false, uncosted: string[] = []): string {
  const withAds = fams.filter((f) => f.versions.some((s) => s.spend > 0))
  if (withAds.some((f) => f.versions.some((s) => s.ordersMissingCogs > 0))) return `${uncosted.length > 0 ? `No cost for ${uncosted.join(', ')}` : 'Some orders have no product cost'}: add it before you judge these.`
  const line = countLine(withAds, metaMissing)
  const versions = withAds.flatMap((f) => f.versions)
  if (!versions.some((s) => s.testOrders + s.noStockOrders > 0)) return line
  const which = unshipped(versions)
  return `${line} ${which === 'test orders' ? 'Tests' : which.charAt(0).toUpperCase() + which.slice(1)} count as if they shipped.`
}

function countLine(withAds: Family<ProductStats>[], metaMissing: boolean): string {
  const judged = withAds.map((f) => f.versions.reduce((t, s) => t + s.contributionIfShipped, 0) >= 0)
  const n = judged.length, ok = judged.filter(Boolean).length
  if (n === 0) return metaMissing ? 'No ad data: Meta is not connected for some stores.' : 'No product had ads in this period.'
  if (n === 1) return ok ? 'The one product with ads is paying for them.' : 'The one product with ads isn’t paying for them yet.'
  if (ok === n) return `All ${word(n).toLowerCase()} products with ads are paying for them.`
  if (ok === 0) return `None of the ${word(n).toLowerCase()} products with ads is paying for them yet.`
  return `${word(ok)} of ${word(n).toLowerCase()} products ${ok === 1 ? 'is paying for its' : 'are paying for their'} ads.`
}
