import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { createMetrics } from '@/lib/metrics'
import { MOCK } from '@/lib/mock'
import { CashCard } from './CashCard'

const live = { ...MOCK.cash!, bank: null, settlements: null, vfulfillWallet: 190545.17, vfulfillAsOf: '2026-11-19', codDue: 0, codDueOrders: 0 }

describe('CashCard', () => {
  const card = (cash: typeof live | typeof MOCK.cash) => renderToStaticMarkup(<CashCard c={createMetrics({ ...MOCK, cash }).cash()} />).replace(/<!-- -->/g, '')

  it('with only vFulfill wired: says what is missing, never shows ₹0 for a part not connected', () => {
    const html = card(live)
    expect(html).toContain('₹1,90,545')
    expect(html).toContain('Without bank and gateway settlements')
    expect(html).toContain('Not entered')
    expect(html).toContain('Not read')
    expect(html).toContain('19 Nov')
    expect(html).not.toContain('days of ads')
  })

  it('with everything in: the days of ads it covers', () => {
    const html = card({ ...live, bank: { amount: 58050, enteredAt: '2026-11-18' }, settlements: [], codDue: 2798, codDueOrders: 2 })
    expect(html).toContain('entered 18 Nov')
    expect(html).toMatch(/\d+ days of ads/)
    expect(html).toContain('2 delivered orders not paid out yet')
  })

  it('gateway settlements are called an estimate, with the orders behind them', () => {
    const html = card({ ...live, settlements: [
      { gateway: 'PayU', storeId: 'kaiven' as const, amount: 1463.62, orders: 1 },
      { gateway: 'Razorpay', storeId: 'selnova' as const, amount: 1500, orders: 3 },
    ] })
    expect(html).toContain('an estimate from 4 prepaid orders')
    expect(html).toContain('₹2,964')
    expect(html).toContain('Without bank')
  })

  it('one store: only its own COD due and settlements', () => {
    const html = renderToStaticMarkup(<CashCard c={createMetrics(MOCK).cash()} store={{ id: 'kaiven', name: 'Kaiven' }} />).replace(/<!-- -->/g, '')
    expect(html).toContain('Cash coming in')
    expect(html).toContain('₹26,360') // 10,400 COD + 9,840 + 6,120 settlements
    expect(html).toContain('7 delivered orders not paid out yet')
    expect(html).toContain('Bank and wallet serve every store')
    expect(html).not.toContain('days of ads')
    expect(html).not.toContain('>Bank<')
  })

  it('no source at all', () => {
    expect(renderToStaticMarkup(<CashCard c={null} />)).toContain('Nothing entered yet')
  })
})
