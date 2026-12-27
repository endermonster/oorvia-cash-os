import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/app/settings/actions', () => ({ assignCampaign: async () => null, deleteCogs: async () => null, moveStage: async () => null, undoMove: async () => null, saveCogs: async () => null, saveStage: async () => null }))
import { createMetrics, type ProductStats } from '@/lib/metrics'
import { MOCK } from '@/lib/mock'
import { families } from '@/lib/products'
import { stageSince } from '@/lib/stages'
import { columns, ProductsBoard, type BoardCard } from './ProductsBoard'
import { CardFigures, FamilyCard, splitScale, stockText, type ProductItem } from './ProductsParts'

const m = createMetrics(MOCK)
const week = m.resolvePeriod('7d')
const base = m.productStats(MOCK.products.find((x) => x.sku === 'KV-DHS')!, week)
const copy = (over: Partial<ProductStats>, sku = 'KV-DHS-B'): ProductStats => ({ ...base, ...over, product: { ...base.product, sku } })

describe('productStats', () => {
  it('adds up to the store, with no spend outside a product', () => {
    for (const store of MOCK.stores) {
      const s = m.storeStats(store.id, week)
      const ps = MOCK.products.filter((x) => x.storeId === store.id).map((x) => m.productStats(x, week))
      expect(ps.reduce((t, x) => t + x.orders, 0)).toBe(s.orders)
      expect(ps.reduce((t, x) => t + x.contribution, 0)).toBeCloseTo(s.contribution + s.unmappedSpend, 4)
    }
  })
  it('splits an average order into parts that add up, with what is left matching the estimate', () => {
    const x = base.split!
    expect(x.notDelivered + x.gst + x.goods + x.fees + x.left).toBeCloseTo(x.order, 6)
    expect(x.order).toBeCloseTo(base.revenue / base.orders, 6)
    expect(x.left * base.orders - base.spend).toBeCloseTo(base.contributionIfShipped, 4)
  })
})

it('an order with no payment type, for a product with none known, splits under the same worse case as its profit', () => {
  const row = { date: week.to, storeId: 'kaiven' as const, sku: 'KV-DHS', payment: 'unknown' as const, orders: 2, units: 2, revenue: 3000, cogs: 600, slabs500: 2, slabsKg: 2 }
  const at = (payment: 'unknown' | 'cod' | 'prepaid') => createMetrics({ ...MOCK, orders: [{ ...row, payment }] }).productStats(base.product, week)
  const worse = at('cod').contributionIfShipped <= at('prepaid').contributionIfShipped ? at('cod') : at('prepaid')
  expect(at('unknown').split).toEqual(worse.split)
})

describe('board', () => {
  const c = (sku: string, over: Partial<BoardCard> = {}): BoardCard => ({ key: `kaiven:${sku}`, storeId: 'kaiven', sku, name: sku, storeName: 'Kaiven', stage: 'failed', shipsFrom: null, indianSupplier: false, since: null, photo: null, figures: null, ...over })
  it('puts the newest arrival first, and a card being moved at the top of its new column', () => {
    const cards = [c('A'), c('B', { since: '2026-12-26' }), c('C', { stage: 'testing' })]
    expect(columns(cards, {}).failed.map((x) => x.sku)).toEqual(['B', 'A'])
    expect(columns(cards, { 'kaiven:C': 'failed' }).failed.map((x) => x.sku)).toEqual(['C', 'B', 'A'])
  })
  it('folds a long column and offers no move on sample data', () => {
    const cards = ['A', 'B', 'C', 'D', 'E', 'F'].map((s) => c(s))
    expect(renderToStaticMarkup(<ProductsBoard cards={cards} today="2026-12-27" canMove />)).toContain('Show 2 more')
    expect(renderToStaticMarkup(<ProductsBoard cards={cards} today="2026-12-27" canMove={false} />)).not.toMatch(/Move|draggable="true"/)
  })
  it('a card gives both profits when orders did not ship, and none without ad data', () => {
    const html = (over: Partial<ProductItem>) => renderToStaticMarkup(<CardFigures waiting={false} s={{ ...copy({ orders: 5, spend: 100, contribution: -100, contributionIfShipped: 500 }), listing: null, setup: null, unitsPerDay: 0, metaOff: false, ...over }} />)
    expect(html({ testOrders: 5 })).toMatch(/100.*\+₹500 if shipped/)
    expect(html({})).not.toContain('if shipped')
    expect(html({ metaOff: true })).toContain('No ad data')
    expect(html({ metaOff: true, testOrders: 5 })).not.toContain('₹')
  })
  it('stageSince: the day it entered the stage, not a later supplier change, and null when unknown', () => {
    const h = (from: string, stage: 'testing' | 'live', indianSupplier = false) => ({ from, stage, indianSupplier })
    expect(stageSince([h('2026-01-01', 'testing'), h('2026-12-20', 'live'), h('2026-12-25', 'live', true)])).toBe('2026-12-20')
    expect(stageSince([h('2026-01-01', 'testing'), h('2026-12-25', 'testing', true)])).toBeNull()
    expect(stageSince([])).toBeNull()
  })
})

it('stockText reads pace, owed units and untracked stock', () => {
  expect(stockText(23, 62 / 7)).toEqual({ v: '23', sub: '2 days left', low: true })
  expect(stockText(-23, 1)).toEqual({ v: 'None', sub: '23 units owed', low: true })
  expect(stockText(100, 0)).toEqual({ v: '100', sub: 'on Shopify', low: false })
  expect(stockText(null, 3).v).toBe('–')
})

it('one card holds both versions, each with its own form', () => {
  const item = (s: ProductStats): ProductItem => ({ ...s, listing: null, unitsPerDay: 1, metaOff: false, setup: { storeId: 'kaiven', sku: s.product.sku, name: s.product.name, pricePaise: 149900, stage: 'live', shipsFrom: '2026-12-15', indianSupplier: false, costs: [] } })
  const items = [item(copy({}, 'KV-DHS')), item(copy({}))]
  const f = families(items, items.map((s) => s.product))[0]
  const html = renderToStaticMarkup(<FamilyCard f={f} scale={splitScale(items)} storeName="Kaiven" today={MOCK.today} />)
  expect(html.match(/<article/g)).toHaveLength(1)
  expect(html).toContain('2 versions')
  expect(html).toContain('name="sku" value="KV-DHS-B"')
  expect(html).toContain('value="2026-01-01"') // a first cost starts before any order
  const held = renderToStaticMarkup(<FamilyCard f={f} scale={splitScale(items)} storeName="Kaiven" today={MOCK.today} waiting />)
  expect(held.match(/>Assign ads</g)).toHaveLength(2) // both versions say their figures miss some ads
  expect(html + held).not.toMatch(/Scale<|Hold<|Cut or fix<|is ahead/)
})
