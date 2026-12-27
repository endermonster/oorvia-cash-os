import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { campaignStats, dailyAds, storeAds, type AdsCampaign, type CampaignStats } from '@/lib/ads'
import { fromCpa } from '@/lib/calculator'
import { AdsTiles, CampaignsTable, DailyTable, StoreAdsTable } from './AdsParts'

const BE = fromCpa(1499, 400) // breakeven 3.75×, target 5.52×
const camps: AdsCampaign[] = [
  { id: 'A', storeId: 'kaiven', adAccountId: '1874064503928537', name: 'KV-DHS_BCT', status: 'ACTIVE', sku: 'KV-DHS' },
  { id: 'B', storeId: 'kaiven', adAccountId: null, name: 'Old handle', status: 'PAUSED', sku: null },
]
const days = [
  { date: '2026-11-20', campaignId: 'A', spendPaise: 40_000, impressions: 1000, clicks: 25, purchases: 1 },
  { date: '2026-11-21', campaignId: 'B', spendPaise: 10_000, impressions: 500, clicks: 5, purchases: 0 },
]
const orders = [
  { storeId: 'kaiven' as const, date: '2026-11-20', campaignId: 'A', totalPaise: 149_900 },
  { storeId: 'kaiven' as const, date: '2026-11-21', campaignId: null, totalPaise: 149_900 },
]
const name = () => 'Kaiven'
const campaignRows = campaignStats(camps, days, orders, () => BE)
const [store] = storeAds(['kaiven'], camps, days, orders, () => BE)

const campaignMarkup = (rows: CampaignStats[]) => renderToStaticMarkup(
  <CampaignsTable rows={rows} sort="spend" sortHref={(k) => `/ads?sort=${k}`} storeName={name} showStore={false} />,
)

describe('Ads parts', () => {
  it('campaign table: ROAS over its breakeven, the Ads Manager link, and what a figure is missing', () => {
    const html = campaignMarkup(campaignRows)
    expect(html).toContain('Breakeven 3.75×')
    expect(html).toContain('selected_campaign_ids=A')
    expect(html).toContain('No product') // campaign B's URL matches none
    expect(html).toContain('aria-sort="descending"')
    expect(html).toMatch(/<a\b(?=[^>]*aria-current="true")(?=[^>]*href="\/ads\?sort=spend")[^>]*>Spend<\/a>/)
    expect(campaignMarkup([{ ...campaignRows[0], be: null, zone: null }])).toContain('No cost')
  })

  it.each([['below', 'text-bad'], ['profit', 'text-good']] as const)('colours a ROAS %s breakeven or target', (zone, cls) => {
    expect(campaignMarkup([{ ...campaignRows[0], zone }])).toMatch(new RegExp(`font-semibold ${cls}">[\\d.]+×`))
  })

  it('gives numbers, never advice', () => {
    const html = campaignMarkup(campaignRows) + renderToStaticMarkup(<StoreAdsTable rows={[store]} storeName={name} />)
    expect(html).not.toMatch(/Cut or fix|Scale|Hold|Too early/)
  })

  it('tiles: every order counts, the tracked ones named, against the breakeven', () => {
    const html = renderToStaticMarkup(<AdsTiles t={store} be={BE} how="how" />).replace(/<!-- -->/g, '')
    expect(html).toContain('1 tracked')
    expect(html).toContain('Breakeven 3.75×')
    expect(html).toContain('Breakeven ₹400')
  })

  it('daily table lists each day, newest first, folded away', () => {
    const html = renderToStaticMarkup(<DailyTable rows={dailyAds('2026-11-20', '2026-11-21', days, orders)} />)
    expect(html).toMatch(/^<details(?![^>]*open)/)
    expect(html.indexOf('21 Nov')).toBeLessThan(html.indexOf('20 Nov'))
  })
})
