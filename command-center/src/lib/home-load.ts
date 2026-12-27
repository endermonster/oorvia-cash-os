import 'server-only'
import type { GstResult } from './gst'
import { cachedGst } from './cached'
import type { GstPosition } from './types'

export function mapGstPosition(gst: GstResult): GstPosition | null {
  const next = gst.months[0]
  return next ? { month: next.month, cash: next.cash / 100, dueDate: next.gstr3bDue, partial: next.partial } : null
}

async function attempt<T>(what: string, run: () => Promise<T>): Promise<T | null> {
  try {
    return await run()
  } catch (e) {
    console.error(`home ${what}: ${e instanceof Error ? e.message : String(e)}`)
    return null
  }
}

export async function loadHomeExtras(today: string): Promise<{ gst: GstPosition | null }> {
  return { gst: await attempt('gst', async () => mapGstPosition(await cachedGst(today))) }
}
