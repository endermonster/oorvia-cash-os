import 'server-only'
import { cacheLife } from 'next/cache'
import { gql } from './client'

/** What only Shopify knows about a listing, by handle. `stock` null: Shopify does not track it. */
export type Listing = { image: string | null; stock: number | null }

type Page = {
  products: {
    nodes: { handle: string; totalInventory: number; tracksInventory: boolean; featuredMedia: { preview: { image: { url: string } | null } | null } | null }[]
    pageInfo: { hasNextPage: boolean; endCursor: string | null }
  }
}
const QUERY = `
query ($after: String) {
  products(first: 100, after: $after) {
    nodes { handle totalInventory tracksInventory featuredMedia { preview { image { url } } } }
    pageInfo { hasNextPage endCursor }
  }
}`

/** A store's photos and stock, read live and kept for 5 minutes. Throws when Shopify does: a failure is not cached. */
export async function shopifyListings(storeId: string): Promise<Record<string, Listing>> {
  'use cache: remote'
  cacheLife({ stale: 60, revalidate: 300, expire: 900 })
  const out: Record<string, Listing> = {}
  const deadlineAt = Date.now() + 8000
  for (let after: string | null = null; ;) {
    const { products }: Page = await gql<Page>(storeId, QUERY, { after }, { deadlineAt })
    for (const p of products.nodes) out[p.handle] = { image: p.featuredMedia?.preview?.image?.url ?? null, stock: p.tracksInventory ? p.totalInventory : null }
    if (!products.pageInfo.hasNextPage) return out
    after = products.pageInfo.endCursor
  }
}
