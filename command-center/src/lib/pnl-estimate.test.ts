import { describe, expect, it } from 'vitest'
import { createMetrics, type PeriodId } from './metrics'
import { MOCK } from './mock'

const m = createMetrics(MOCK)
/** The same data with one store's product still a test, as Selnova was in Dec 2026: its orders earn nothing. */
const test = createMetrics({ ...MOCK, products: MOCK.products.map((p) => (p.storeId === 'selnova' ? { ...p, stage: 'testing' as const, liveSince: '', indianSupplier: false, history: [] } : p)) })
const PERIODS: PeriodId[] = ['today', '7d', '30d', 'month']

describe('pnlEstimate', () => {
  it.each(PERIODS)('%s: the lines add up to the profit Home and the Stores table use, tests included', (id) => {
    for (const x of [m, test]) {
      const p = x.resolvePeriod(id)
      const pf = x.portfolio(p)
      const { now, prev, byStore } = x.pnlEstimate(p)
      expect(now.net).toBeCloseTo(pf.total.net, 4)
      expect(prev.net).toBeCloseTo(pf.total.prevNet, 4)
      expect(now.revenue).toBeCloseTo(pf.total.revenue, 4)
      expect(now.revenue - now.notDelivered - now.gst - now.goods - now.fees - now.ads - now.fixed).toBeCloseTo(now.net, 4)
      expect(now.grossProfit - (now.expenses - now.goods)).toBeCloseTo(now.net, 4)
      for (const { store, pnl } of byStore) expect(pnl.net).toBeCloseTo(pf.stores.find((s) => s.store.id === store.id)!.contribution, 4)
      expect(byStore.reduce((t, s) => t + s.pnl.net, 0) - now.fixed).toBeCloseTo(now.net, 4)
    }
  })

  it('test orders are revenue that never arrives, and pay no GST or product cost', () => {
    const p = test.resolvePeriod('7d')
    const s = test.pnlEstimate(p, ['selnova']).now
    expect(s.unshipped).toBeCloseTo(s.revenue, 4)
    expect([s.netSales, s.gst, s.goods]).toEqual([0, 0, 0])
    expect([s.grossMargin, s.netMargin]).toEqual([null, null])
  })

  it('margins are shares of net sales; one store carries no fixed costs', () => {
    const p = m.resolvePeriod('30d')
    const { now } = m.pnlEstimate(p)
    expect(now.netMargin).toBeCloseTo(now.net / now.netSales, 8)
    expect(now.grossMargin).toBeCloseTo((now.netSales - now.goods) / now.netSales, 8)
    expect(m.pnlEstimate(p, ['kaiven']).now.fixed).toBe(0)
  })
})

describe('trend', () => {
  it.each(PERIODS)('%s: the columns add up to the net profit, revenue and orders', (id) => {
    const p = m.resolvePeriod(id)
    const { now } = m.pnlEstimate(p)
    const t = m.trend(m.stores.map((s) => s.id), p)
    const sum = (k: 'profit' | 'revenue' | 'orders') => t.reduce((s, x) => s + x[k], 0)
    expect(sum('profit')).toBeCloseTo(now.net, 2)
    expect(sum('revenue')).toBeCloseTo(now.revenue, 2)
    expect(sum('orders')).toBe(m.portfolio(p).total.orders)
  })
})
