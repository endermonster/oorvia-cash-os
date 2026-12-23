import { describe, expect, it } from 'vitest'
import { families, originalSku, suggestSku, versionLabel } from './products'

const p = (storeId: 'kaiven' | 'oorvia', sku: string) => ({ product: { storeId, sku } })

describe('A/B families', () => {
  const skus = new Set(['KV-DHS', 'KV-DHS-B', 'KV-DHS-T2', 'OV-YUBI-BLK', 'OV-YUBI', 'X-B'])
  it('an A/B copy belongs to its original; a colour variant or an orphan suffix does not', () => {
    expect(originalSku('KV-DHS-B', skus)).toBe('KV-DHS')
    expect(originalSku('KV-DHS-T2', skus)).toBe('KV-DHS')
    expect(originalSku('OV-YUBI-BLK', skus)).toBe('OV-YUBI-BLK')
    expect(originalSku('X-B', skus)).toBe('X-B')
    expect([versionLabel('KV-DHS', 'KV-DHS'), versionLabel('KV-DHS-T2', 'KV-DHS')]).toEqual(['A', 'T2'])
  })
  it('groups within one store only, original first', () => {
    const items = [p('kaiven', 'KV-DHS-B'), p('oorvia', 'KV-DHS'), p('kaiven', 'KV-DHS')]
    expect(families(items, items.map((i) => i.product)).map((f) => [f.key, f.versions.map((v) => v.product.sku)])).toEqual([
      ['kaiven:KV-DHS', ['KV-DHS', 'KV-DHS-B']], ['oorvia:KV-DHS', ['KV-DHS']],
    ])
  })
})

it('suggestSku takes the longest whole SKU in the campaign name, in its own store', () => {
  const products = [p('kaiven', 'KV-DHS'), p('kaiven', 'KV-DHS-B'), p('oorvia', 'YB31')].map((x) => x.product)
  const s = (name: string) => suggestSku({ storeId: 'kaiven', name }, products)
  expect(s('KV-DHS CBO SELLING 17th Dec')).toBe('KV-DHS')
  expect(s('KV-DHS_BCT_17TH_NOV')).toBe('KV-DHS')
  expect(s('kv-dhs-b test')).toBe('KV-DHS-B')
  expect(s('YB31 scale')).toBeNull()
})
