import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { addDays } from '@/lib/dates'
import { createMetrics, inr } from '@/lib/metrics'
import { MOCK } from '@/lib/mock'
import type { ViewState } from '@/lib/nav'
import { codShareLabel, HomeView } from './Home'
import { TopBar } from './TopBar'
import { TrendChart, trendColumns } from './TrendChart'

// The store and period switches navigate with the app router, which is not mounted in a static render.
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {} }) }))

describe('TopBar', () => {
  const view: ViewState = {
    store: 'oorvia',
    period: 'today',
    keep: { path: '/orders', params: { month: '2026-11' } },
  }

  it('marks Settings current and keeps data freshness without a tab', () => {
    const html = renderToStaticMarkup(<TopBar view={view} d={MOCK} />)
    expect(html).toMatch(/<a\b[^>]*aria-current="page"[^>]*href="\/settings\?store=oorvia&amp;period=today"/)
    expect(html.match(/aria-current="page"/g)).toHaveLength(2) // the desktop tabs and the phone's
    expect(html).not.toMatch(/aria-label="(?:Store|Period)"/)
    for (const source of ['Shopify', 'Meta', 'vFulfill']) expect(html).toContain(`>${source}</span>`)
  })

  it('keeps Orders filters on same-tab links when a tab is selected', () => {
    const html = renderToStaticMarkup(<TopBar tab="orders" view={view} d={MOCK} />)
    expect(html).toMatch(/<a\b[^>]*aria-current="page"[^>]*href="\/orders\?store=oorvia&amp;period=today&amp;month=2026-11"/)
    expect(html).toContain('href="/orders?period=today&amp;month=2026-11"')
    expect(html).not.toContain('href="/orders?store=oorvia&amp;month=2026-11"')
    expect(html).toContain('href="/money?store=oorvia&amp;period=today"')
    expect(html).toContain('href="/settings?store=oorvia&amp;period=today"')
    expect(html.match(/aria-current="page"/g)).toHaveLength(2)
  })

  it.each(['home', 'ads', 'orders', 'money'] as const)('shows the period rail only where it filters %s', (tab) => {
    const html = renderToStaticMarkup(<TopBar tab={tab} view={view} d={MOCK} />)
    expect(html).toContain('aria-label="Store"')
    expect(html.includes('aria-label="Period"')).toBe(tab === 'home' || tab === 'ads')
  })
})

describe('Home', () => {
  const m = createMetrics(MOCK)
  const page = (store: ViewState['store'], over: Partial<typeof m> = {}) => {
    const v: ViewState = { store, period: '7d' }
    return renderToStaticMarkup(<HomeView view={v} period={m.resolvePeriod('7d')} m={{ ...m, ...over }} now={MOCK.now} mock />).replace(/<!-- -->/g, '')
  }

  it('leads with net profit, then revenue, ad spend, ROAS, both margins and expenses', () => {
    const html = page('all')
    const at = ['Net profit', 'Revenue', 'Ad spend', 'ROAS', 'Net margin', 'Gross margin', 'Expenses', 'Where the money goes', 'Stores'].map((t) => html.indexOf(`>${t}<`))
    expect(at.every((i) => i > -1)).toBe(true)
    expect([...at].sort((a, b) => a - b)).toEqual(at)
  })

  it('ends the breakdown on the net profit it leads with', () => {
    const net = inr(m.portfolio(m.resolvePeriod('7d')).total.net)
    expect(page('all').split(net).length - 1).toBeGreaterThanOrEqual(2)
  })

  it('gives numbers, never advice', () => {
    expect(page('all')).not.toMatch(/Cut or fix|Scale|Hold|paying for|Verdict|Needs your call/)
  })

  it('puts no block inside a paragraph: the browser would split it and hydration would fail', () => {
    for (const html of [page('all'), page('kaiven')]) {
      for (const [, inside] of html.matchAll(/<p[ >]([\s\S]*?)<\/p>/g)) expect(inside).not.toMatch(/<(div|ul|dl|p|section)[ >]/)
    }
  })

  it('one store is the same page, without the store list, cash or fixed costs', () => {
    const html = page('kaiven')
    expect(html).toContain('Profit before fixed costs')
    expect(html).toContain('Where the money goes')
    for (const t of ['Stores', 'Cash', 'GST due', 'Fixed costs']) expect(html).not.toContain(`>${t}<`)
  })

  it('compares today with yesterday only when yesterday’s hourly spend is whole', () => {
    const today = (whole: boolean) => renderToStaticMarkup(<HomeView view={{ store: 'all', period: 'today' }} period={m.resolvePeriod('today')} m={{ ...m, yesterdayHoursComplete: () => whole }} now={MOCK.now} mock />)
    const tile = (html: string, label: string) => html.slice(html.indexOf(`>${label}<`)).slice(0, 700)
    expect(today(true)).toContain(m.resolvePeriod('today').prevLabel + '</p>')
    expect(tile(today(true), 'Net margin')).toContain('was ')
    expect(today(false)).not.toContain(m.resolvePeriod('today').prevLabel + '</p>')
    expect(tile(today(false), 'Net margin').split('Gross margin')[0]).not.toContain('was ')
  })

  it('names a store its breakeven leaves out', () => {
    const portfolio: typeof m.portfolio = (...a) => { const p = m.portfolio(...a); return { ...p, total: { ...p.total, breakeven: p.total.breakeven && { ...p.total.breakeven, leftOut: ['Selnova'] } } } }
    expect(page('all', { portfolio })).toContain('without Selnova')
    expect(page('all')).not.toContain('without Selnova')
  })

  it('shows the loss of a store with only cancelled orders, and a dash for one with nothing', () => {
    const only = (contribution: number): typeof m.portfolio => (...a) => { const p = m.portfolio(...a); return { ...p, stores: p.stores.map((s, i) => (i === 0 ? { ...s, orders: 0, spend: 0, revenue: 0, roas: null, contribution } : s)) } }
    expect(page('all', { portfolio: only(-4321) })).toContain('4,321')
    expect(page('all', { portfolio: only(0) })).toMatch(/Profit <\/span>—/)
  })

  it('says a GST figure for a running month can still change', () => {
    expect(page('all')).toContain('so far · due 20 Dec')
    expect(page('all', { gst: () => ({ ...m.gst()!, partial: false }) })).not.toContain('so far · due')
  })

  it('names a cost gap that would flatter the profit', () => {
    const portfolio: typeof m.portfolio = (...a) => { const p = m.portfolio(...a); return { ...p, stores: p.stores.map((s, i) => (i === 0 ? { ...s, ordersMissingCogs: 2, missingCostSkus: ['OV-A'] } : s)) } }
    expect(page('all', { portfolio })).toContain('No cost: OV-A')
    expect(page('all')).not.toContain('No cost:')
  })
})

describe('trendColumns', () => {
  const pts = (n: number) => Array.from({ length: n }, (_, i) => ({ key: addDays('2026-01-01', i), label: `d${i}`, profit: 1, revenue: 2, spend: 3, orders: 1 }))
  it.each([[30, 30], [90, 13], [365, 12]])('%i days are %i columns that keep the total', (n, cols) => {
    const c = trendColumns(pts(n))
    expect(c).toHaveLength(cols)
    expect(c.reduce((s, x) => s + x.profit, 0)).toBe(n)
  })
})

it('the chart total is the headline, and says when Meta’s hours trail its day', () => {
  const pts = [{ key: '9', label: '9 am', profit: 100, revenue: 900, spend: 300, orders: 1 }]
  const html = (spend: number) => renderToStaticMarkup(<TrendChart points={pts} totals={{ profit: 88, revenue: 900, spend, orders: 1 }} />)
  expect(html(300)).toContain('+₹88')
  expect(html(300)).not.toContain('still syncing')
  expect(html(500)).toContain('Hours still syncing')
})

describe('Home COD share', () => {
  it('excludes unknown payments from the denominator', () => {
    expect(codShareLabel({ orders: 100, codOrders: 10, unknownPayOrders: 80 })).toBe('50% COD')
  })

  it('omits the share when no payment is known', () => {
    expect(codShareLabel({ orders: 80, codOrders: 0, unknownPayOrders: 80 })).toBeUndefined()
    expect(codShareLabel({ orders: 0, codOrders: 0, unknownPayOrders: 0 })).toBeUndefined()
  })

  it('shows zero when all known payments are prepaid', () => {
    expect(codShareLabel({ orders: 10, codOrders: 0, unknownPayOrders: 0 })).toBe('0% COD')
  })
})
