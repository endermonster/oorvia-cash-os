import { bearerMatches } from '@/lib/auth/bearer'
import { invalidateData } from '@/lib/cached'
import { syncAllStores } from '@/lib/meta/run'

/** The platform kills the function at this many seconds. */
export const maxDuration = 60

/**
 * The Meta sync, every 2 hours from Supabase pg_cron + pg_net (`Authorization: Bearer $META_CRON_SECRET`), and once a
 * day from Vercel Cron (vercel.json, `Bearer $CRON_SECRET`) as a backup should the Supabase job stop.
 * Exempt from the login gate (MACHINE_PATHS in src/lib/auth/gate.ts), so this check is its only lock. It fails
 * closed: an unset secret matches nothing.
 */
export async function GET(request: Request) {
  const auth = request.headers.get('authorization')
  if (!bearerMatches(auth, process.env.META_CRON_SECRET) && !bearerMatches(auth, process.env.CRON_SECRET)) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }
  try {
    return await syncAllStores()
  } finally {
    invalidateData() // also after a partial failure: the stores that did sync have new numbers
  }
}
