import { Suspense } from 'react'
import { rateSourceNote } from '@/components/bits'
import { ProductsBoard, type BoardCard } from '@/components/ProductsBoard'
import { CardFigures, FamilyCard, LayoutSwitch, Photo, QuietList, splitScale, Unmatched, type ProductItem } from '@/components/ProductsParts'
import { Skeleton } from '@/components/Skeleton'
import { Heading, Info } from '@/components/Tile'
import { pageFrame, TopBar } from '@/components/TopBar'
import { getData } from '@/lib/data'
import { createMetrics, historyDaysFor } from '@/lib/metrics'
import { href, readView } from '@/lib/nav'
import { families, suggestSku } from '@/lib/products'
import type { SettingsProduct } from '@/lib/settings-load'
import type { Listing } from '@/lib/shopify/catalog'
import { stageSince } from '@/lib/stages'

export default function Page({ searchParams }: PageProps<'/products'>) {
  return (
    <Suspense fallback={<Skeleton />}>
      <Products searchParams={searchParams} />
    </Suspense>
  )
}

/** Photos, stock and the forms' data. Extras: the page still stands without any one of them. */
async function loadExtras(storeIds: string[], weekStart: string): Promise<{ listings: Record<string, Record<string, Listing>>; setup: SettingsProduct[]; units: Record<string, number> }> {
  const [{ shopifyListings }, { loadProducts, loadUnitsSince }] = await Promise.all([import('@/lib/shopify/catalog'), import('@/lib/settings-load')])
  const or = <T,>(what: string, p: Promise<T>, fallback: T) => p.catch((e): T => { console.error(`products ${what}: ${e instanceof Error ? e.message : String(e)}`); return fallback })
  const [setup, units, ...lists] = await Promise.all([or('setup', loadProducts(), []), or('units', loadUnitsSince(`${weekStart}T00:00:00+05:30`), {}), ...storeIds.map((id) => or(`listings ${id}`, shopifyListings(id), {}))])
  return { setup, units, listings: Object.fromEntries(storeIds.map((id, i) => [id, lists[i]])) }
}

async function Products({ searchParams }: { searchParams: PageProps<'/products'>['searchParams'] }) {
  // getData checks the session before anything is read; the extras are only read after it.
  const [params, d] = await Promise.all([searchParams, getData(historyDaysFor('365d'))])
  const base = readView(params, d.stores), board = params.view === 'board'
  const onBoard = { ...base, keep: { path: '/products', params: { view: 'board' } } }
  // Switching store or period keeps the board.
  const view = board ? onBoard : base
  const m = createMetrics(d)
  const period = m.resolvePeriod(view.period), week = m.resolvePeriod('7d'), year = m.resolvePeriod('365d')
  const ids = view.store === 'all' ? d.stores.map((s) => s.id) : [view.store]
  const { listings, setup, units } = d.source === 'supabase' ? await loadExtras(ids, week.from) : { listings: {}, setup: [], units: {} }
  const storeName = (id: string) => d.stores.find((s) => s.id === id)?.name ?? id

  const products = d.products.filter((p) => ids.includes(p.storeId))
  const item = (p: (typeof products)[number], over = period): ProductItem => ({
    ...m.productStats(p, over),
    listing: (listings as Record<string, Record<string, Listing>>)[p.storeId]?.[p.handle] ?? null,
    setup: setup.find((x) => x.storeId === p.storeId && x.sku === p.sku) ?? null,
    unitsPerDay: ((units as Record<string, number>)[`${p.storeId}:${p.sku}`] ?? 0) / 7,
    metaOff: m.metaNotConnected(p.storeId),
  })
  const ran = (f: { versions: ProductItem[] }) => f.versions.some((s) => s.orders > 0 || s.spend > 0)
  const spendOf = (f: { versions: ProductItem[] }) => f.versions.reduce((t, s) => t + s.spend, 0)
  const all = families(products.map((p) => item(p)), products)
  const active = all.filter(ran).sort((a, b) => spendOf(b) - spendOf(a))
  const quiet = all.filter((f) => !ran(f)).flatMap((f) => f.versions.map((s) => item(s.product, year))).sort((a, b) => b.orders - a.orders || b.spend - a.spend)
  const scale = splitScale(active.flatMap((f) => f.versions))
  const unmatched = m.unmatchedCampaigns(ids, period).map((c) => ({ ...c, suggested: suggestSku(c, products) }))
  // A stray few rupees change no call; a real share of a store's spend does.
  const waiting = new Set(ids.filter((id) => {
    const s = m.storeStats(id, period)
    return s.unmappedSpend > 0.05 * s.spend
  }))
  const cards: BoardCard[] = !board ? [] : [...active.flatMap((f) => f.versions), ...quiet.map((s) => item(s.product))].map((s) => ({
    key: `${s.product.storeId}:${s.product.sku}`, storeId: s.product.storeId, sku: s.product.sku, name: s.product.name, storeName: storeName(s.product.storeId),
    stage: s.product.stage, shipsFrom: s.product.liveSince || null, indianSupplier: s.product.indianSupplier ?? false, since: stageSince(s.product.history),
    photo: <Photo url={s.listing?.image} name="" className="size-9 rounded-md" />, figures: <CardFigures s={s} waiting={waiting.has(s.product.storeId)} />,
  }))
  const rates = rateSourceNote(m.rateSources(ids, period))

  return (
    <>
      <TopBar tab="products" view={view} d={d} />
      <main className={`${pageFrame} space-y-2 pb-6 pt-2 sm:space-y-3 sm:pt-3`}>
        <h1 className="sr-only">Products, {period.range}</h1>
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-1 px-1 text-sm text-ink-3">{period.range}{rates && <Info name="Where profit comes from">{rates}. Profit is before fixed costs.</Info>}</div>
          <LayoutSwitch board={board} list={href('/products', base)} boardHref={href('/products', onBoard)} />
        </div>
        <Unmatched campaigns={unmatched} products={products} storeName={storeName} />
        {board && (
          <section aria-label="Products by stage" className="glass p-2 sm:p-3"><ProductsBoard cards={cards} today={d.today} canMove={d.source === 'supabase'} /></section>
        )}
        {!board && <section aria-labelledby="sell-h" className="glass p-2 sm:p-3">
          <Heading id="sell-h">Selling</Heading>
          {active.length === 0
            ? <p className="px-1 pb-2 text-sm text-ink-3 sm:px-2">Nothing sold</p>
            : <div className="space-y-2 sm:space-y-2.5">{active.map((f) => <FamilyCard key={f.key} f={f} scale={scale} storeName={storeName(f.storeId)} today={d.today} waiting={waiting.has(f.storeId)} />)}</div>}
        </section>}
        {!board && quiet.length > 0 && (
          <section aria-labelledby="quiet-h" className="glass p-2 sm:p-3">
            <Heading id="quiet-h" end={<span className="text-xs text-ink-3">Last 365 days</span>}>Not selling</Heading>
            <QuietList items={quiet} storeName={storeName} today={d.today} />
          </section>
        )}
      </main>
    </>
  )
}
