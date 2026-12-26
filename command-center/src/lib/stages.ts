/**
 * What a product's stage does to its orders in the Home and Products estimates (decided 2026-12-24). An order is judged
 * by the stage its product was in on the day it was placed. Money is untouched: it reads real vFulfill charges.
 */
import type { OrderPayment, Product, ProductStage } from './types'

/** Before the first stock lands: an order here ships only if someone in India has the product. */
const BEFORE_STOCK: ProductStage[] = ['research', 'building', 'testing', 'passed']
export const beforeStock = (stage: ProductStage) => BEFORE_STOCK.includes(stage)

export type Standing = 'ships' | 'test' | 'no-stock'

/** Going live for the first time needs the day its orders start shipping, unless one is set or an Indian supplier ships already. */
export const needsShipDate = (p: { stage: ProductStage; shipsFrom: string | null; indianSupplier: boolean }, to: ProductStage) =>
  to === 'live' && beforeStock(p.stage) && p.shipsFrom === null && !p.indianSupplier

/** The day it entered today's stage. Null when that is where the record starts: the real day is not known. */
export function stageSince(history: Product['history'] = []): string | null {
  const last = history.at(-1)
  const before = history.findLastIndex((c) => c.stage !== last?.stage)
  return before === -1 ? null : history[before + 1].from
}

/** Names the orders an if-shipped figure adds back: tests, COD cancelled for want of stock, or both. */
export function unshipped(stats: { testOrders: number; noStockOrders: number }[]): string {
  const tests = stats.some((s) => s.testOrders > 0), noStock = stats.some((s) => s.noStockOrders > 0)
  return tests && noStock ? 'test and out-of-stock orders' : noStock ? 'out-of-stock orders' : 'test orders'
}

type Staged = Pick<Product, 'stage' | 'liveSince' | 'indianSupplier' | 'history'>

/** The stage and supplier on a day. Before the record starts, its first entry; with no record, today's. */
function stageOn(p: Staged, date: string) {
  const h = p.history ?? []
  return h.findLast((c) => c.from <= date) ?? h[0] ?? { stage: p.stage, indianSupplier: p.indianSupplier ?? false }
}

/**
 * - Out of stock: prepaid ships late and counts as normal; COD is cancelled (an unknown payment is taken as COD).
 * - An Indian supplier ships every other order, a test's included.
 * - Otherwise orders placed before the ships-from date are tests, and with no date, any placed before stock landed.
 */
export function standing(p: Staged, date: string, payment: OrderPayment): Standing {
  const { stage, indianSupplier } = stageOn(p, date)
  if (stage === 'out_of_stock') return payment === 'prepaid' ? 'ships' : 'no-stock'
  if (indianSupplier) return 'ships'
  return (p.liveSince ? date < p.liveSince : beforeStock(stage)) ? 'test' : 'ships'
}
