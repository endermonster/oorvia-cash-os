import { describe, expect, it, vi } from 'vitest'
import { computeGst, type GstEntry } from './gst'
import { loadGst } from './gst-load'
import { loadHomeExtras, mapGstPosition } from './home-load'

vi.mock('server-only', () => ({}))
vi.mock('./gst-load', () => ({ loadGst: vi.fn() }))
// The cache itself runs only inside Next: here the wrappers call the mocked loaders straight through.
vi.mock('./cached', async () => {
  const g = await import('./gst-load')
  return { cachedGst: (today: string) => g.loadGst(today) }
})

const today = '2026-11-22'
const month = '2026-11'
const rcm = (id: number, month: string, gstPaise: number): GstEntry => ({
  id, month, gstPaise, kind: 'rcm', source: 'shopify', description: null, taxablePaise: 0, rate: 0.18, note: null,
})
const gst = computeGst({
  orders: [], txns: [], spend: [], fixed: [], seeds: [], stores: [],
  entries: [rcm(1, '2026-10', 30_529), rcm(2, month, 9_086)], asOf: today, fromMonth: '2026-10',
})
const nextGst = { month: '2026-10', cash: 305.29, dueDate: '2026-11-20', partial: false }

describe('mapGstPosition', () => {
  it('uses the first month’s cash in rupees and its GSTR-3B due date', () => {
    expect(mapGstPosition(gst)).toEqual(nextGst)
    expect(mapGstPosition({ ...gst, months: gst.months.slice(1) })).toEqual({ month, cash: 90.86, dueDate: '2026-12-20', partial: true })
  })

  it('returns null when there are no months', () => {
    expect(mapGstPosition({ seed: null, months: [] })).toBeNull()
  })
})

describe('loadHomeExtras', () => {
  it('returns GST, or null and a log line when it fails', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      vi.mocked(loadGst).mockResolvedValueOnce(gst)
      expect(await loadHomeExtras(today)).toEqual({ gst: nextGst })
      vi.mocked(loadGst).mockRejectedValueOnce(new Error('GST unavailable'))
      expect(await loadHomeExtras(today)).toEqual({ gst: null })
      expect(log).toHaveBeenCalledWith('home gst: GST unavailable')
    } finally {
      log.mockRestore()
    }
  })
})
