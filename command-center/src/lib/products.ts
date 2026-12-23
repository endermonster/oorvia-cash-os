/** Grouping and matching for the Products page. Pure. */
import type { Campaign, Product, StoreId } from './types'

/** An A/B copy carries its original's SKU plus one letter or a test number: KV-DHS-B, KV-DHS-T2 (SKU-CONVENTION.md). */
const COPY = /^(.+)-([A-Z]|T\d+)$/

/** The SKU this one is a version of: itself, unless it is an A/B copy of a product the same store has. */
export function originalSku(sku: string, storeSkus: ReadonlySet<string>): string {
  const m = COPY.exec(sku)
  return m && storeSkus.has(m[1]) ? m[1] : sku
}

/** "A" for the original, then the copy's own suffix: "B", "T2". */
export const versionLabel = (sku: string, original: string) => (sku === original ? 'A' : sku.slice(original.length + 1))

export type Family<T> = { key: string; storeId: StoreId; original: string; versions: T[] }

/** Products grouped with their A/B copies, the original first; families keep the order their first member came in. */
export function families<T extends { product: Pick<Product, 'storeId' | 'sku'> }>(items: T[], all: Pick<Product, 'storeId' | 'sku'>[]): Family<T>[] {
  const skus = new Map<StoreId, Set<string>>()
  for (const p of all) skus.set(p.storeId, (skus.get(p.storeId) ?? new Set()).add(p.sku))
  const out = new Map<string, Family<T>>()
  for (const item of items) {
    const { storeId, sku } = item.product
    const original = originalSku(sku, skus.get(storeId) ?? new Set())
    const key = `${storeId}:${original}`
    const f = out.get(key) ?? { key, storeId, original, versions: [] }
    f.versions.push(item)
    out.set(key, f)
  }
  for (const f of out.values()) f.versions.sort((a, b) => Number(b.product.sku === f.original) - Number(a.product.sku === f.original) || a.product.sku.localeCompare(b.product.sku))
  return [...out.values()]
}

/** The product a campaign's name points at: the longest SKU of its store found in it. Only ever a suggestion. */
export function suggestSku(campaign: Pick<Campaign, 'storeId' | 'name'>, products: Pick<Product, 'storeId' | 'sku'>[]): string | null {
  const words = ` ${campaign.name.toUpperCase().replace(/[^A-Z0-9-]+/g, ' ')} `
  return products.filter((p) => p.storeId === campaign.storeId && words.includes(` ${p.sku.toUpperCase()} `)).sort((a, b) => b.sku.length - a.sku.length)[0]?.sku ?? null
}
