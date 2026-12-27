import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ calls: [] as string[], productRuns: 0 }))
const invalidate = vi.fn()
// The dashboard cache exists only inside Next.
vi.mock('@/lib/cached', () => ({ invalidateData: () => invalidate() }))
vi.mock('@/lib/shopify/sync', () => ({ syncAllProducts: async () => { h.productRuns++; return [] } }))
vi.mock('@/lib/meta/sync', () => ({
  syncMeta: async (store: string) => {
    h.calls.push(store)
    return { ok: true, skipped: [], accounts: [] }
  },
}))

const { GET } = await import('./route')
const call = (auth?: string) =>
  GET(new Request('https://x.test/api/cron/meta', auth === undefined ? {} : { headers: { authorization: auth } }))

beforeEach(() => { h.calls = []; h.productRuns = 0; vi.stubEnv('CRON_SECRET', 's3cret-value'); vi.stubEnv('META_CRON_SECRET', 'm-secret'); vi.stubEnv('FUNDS_CRON_SECRET', 'f-secret') })
afterEach(() => { vi.unstubAllEnvs() })

describe('GET /api/cron/meta', () => {
  it.each([['the Supabase schedule', 'Bearer m-secret'], ['the daily Vercel cron', 'Bearer s3cret-value']])('syncs every store for %s', async (_, auth) => {
    const res = await call(auth)
    expect(res.status).toBe(200)
    expect(h.productRuns).toBe(1)
    expect(h.calls).toEqual(['kaiven', 'oorvia', 'selnova'])
  })

  it.each([['META_CRON_SECRET', 'Bearer s3cret-value'], ['CRON_SECRET', 'Bearer m-secret']])('still lets the other caller in with %s unset, and nobody through the gap', async (unset, auth) => {
    vi.stubEnv(unset, '')
    expect((await call('Bearer ')).status).toBe(401)
    expect(h.calls).toEqual([])
    expect((await call(auth)).status).toBe(200)
  })

  it('refuses no header, a wrong secret, or the secret without "Bearer", and calls Meta for no store', async () => {
    for (const auth of [undefined, 'Bearer wrong', 's3cret-value', 'Bearer s3cret-valueX', 'bearer s3cret-value', 'm-secret', 'Bearer m-secretX', 'Bearer f-secret']) {
      expect((await call(auth)).status).toBe(401)
    }
    expect(h.calls).toEqual([])
  })

  it('fails closed when both secrets are unset or empty', async () => {
    vi.stubEnv('CRON_SECRET', '')
    vi.stubEnv('META_CRON_SECRET', '')
    expect((await call('Bearer ')).status).toBe(401)
    expect((await call('Bearer undefined')).status).toBe(401)
    expect(h.calls).toEqual([])
  })
})
