import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { computePnl } from '@/lib/pnl'
import { PnlTable } from './PnlTable'

const pnl = computePnl({
  stores: [{ id: 'oorvia', gatewayPct: 0.02, ownerShare: 0.5 }],
  orders: [{
    storeId: 'oorvia', orderName: '#OV1', orderDate: '2026-10-10', payment: 'cod', gateways: [], totalPaise: 118_000,
    cancelled: false, shipStatus: 'delivered', closedOn: '2026-10-14', cogsPaise: 30_000, cogsKnown: true,
  }],
  txns: [{ storeId: null, orderName: null, txnDate: '2026-11-02', head: 'Storage Charges', nature: 'debit', taxablePaise: 2_000, totalPaise: 2_360 }],
  spend: [], fixed: [], fromMonth: '2026-10', toMonth: '2026-11',
})

describe('PnlTable', () => {
  it('newest month first, marked to date, with net profit and the 50% share', () => {
    const html = renderToStaticMarkup(<PnlTable pnl={pnl} store={null} currentMonth="2026-11" />)
    expect(html.indexOf('Nov 2026')).toBeLessThan(html.indexOf('Oct 2026'))
    expect(html).toContain('so far')
    expect(html).toContain('₹1,000') // Oct revenue ex-GST
    expect(html).toContain('₹676') // Oct net: 1,000 − 300 − 23.60 checkout
    expect(html).toContain('₹338') // its 50%
    expect(html).toContain('Storage Charges: ₹20') // Nov shared cost note
  })

  it('gross and net profit carry their share of net sales', () => {
    const html = renderToStaticMarkup(<PnlTable pnl={pnl} store={null} currentMonth="2026-11" />)
    expect(html).toContain('>70%<') // 1,000 − 300 product
    expect(html).toContain('>68%<') // 676 net
  })

  it('a store view says shared costs are left out, and shows warnings', () => {
    const html = renderToStaticMarkup(<PnlTable pnl={{ ...pnl, warnings: ['3 orders counted delivered'] }} store="oorvia" currentMonth="2026-11" />)
    expect(html).toContain('only in All VXP')
    expect(html).not.toContain('Storage Charges')
    expect(html).toContain('3 orders counted delivered')
  })

  describe('the "Per partner" sign', () => {
    const withShare = (v: number) => ({ ...pnl, months: pnl.months.map((m) => ({ ...m, vxp: { ...m.vxp, ownerShare: v } })) })
    /** The wide table's share cells: the row labelled "Per partner". */
    const cells = (v: number) => {
      const html = renderToStaticMarkup(<PnlTable pnl={withShare(v)} store={null} currentMonth="2026-11" />)
      const row = html.slice(html.indexOf('Per partner'), html.indexOf('</tr>', html.indexOf('Per partner')))
      return [...row.matchAll(/<td class="([^"]*)">([^<]*)<\/td>/g)].map((x) => ({ cls: x[1], text: x[2] }))
    }

    it('a gain has + and text-good', () => {
      const c = cells(33_800)
      expect(c.length).toBeGreaterThan(0)
      for (const x of c) { expect(x.text).toBe('+₹338'); expect(x.cls).toContain('text-good') }
    })

    it('a loss has a minus and text-bad', () => {
      const c = cells(-33_800)
      expect(c.length).toBeGreaterThan(0)
      for (const x of c) { expect(x.text).toBe('−₹338'); expect(x.cls).toContain('text-bad') }
    })

    it('zero is neutral: no sign, no green or red', () => {
      const c = cells(0)
      expect(c.length).toBeGreaterThan(0)
      for (const x of c) { expect(x.text).not.toMatch(/[+−]/); expect(x.cls).toContain('text-ink-2'); expect(x.cls).not.toMatch(/text-(good|bad)/) }
    })
  })
})
