'use client'

import Link from 'next/link'
import { ChevronDown } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { startTransition, useOptimistic, type ReactNode } from 'react'
import { viewKey } from '@/lib/view-key'
import { CustomRange } from './CustomRange'

export type SwitchItem = { id: string; label: string }
/** `from`/`to`: a custom range just applied and still loading (Home's switch only). */
type View = { store: string; period: string; from?: string; to?: string }

/** Home with a custom range, written as lib/nav's href writes it (that module stays out of the client bundle). */
function customHref(store: string, from: string, to: string) {
  const q = new URLSearchParams()
  if (store !== 'all') q.set('store', store)
  q.set('period', 'custom'); q.set('from', from); q.set('to', to)
  return `/?${q}`
}
type Group = { label: string; items: SwitchItem[]; itemClass: string }

/** From the first switch on, panels show new figures at once instead of rising in (globals.css). */
function markNavigated() {
  document.documentElement.dataset.navigated = ''
}

/**
 * The store and period switches, which move to the clicked choice at once instead of when the new page arrives.
 * One optimistic view for both, so a second click before the first lands keeps the first (Oorvia, then Today, shows
 * Oorvia today). It holds only while the navigation runs; then the URL-backed view shows again (also after Back, or
 * a navigation that fails). While pending, `data-pending` dims the page content (globals.css). `hrefs` holds every
 * store with every period (keyed by viewKey), built on the server with lib/nav's href.
 */
export function ViewSwitches({ store, period, hrefs, stores, periods, custom }: {
  store: string; period: string; hrefs: Record<string, string>; stores: Group; periods: Group | null
  /** Home's Custom range, last in the period switch. It submits the store showing, so a store switch still loading is kept. */
  custom?: { range: { from: string; to: string } | null; min: string; max: string }
}) {
  const router = useRouter()
  const [shown, setShown] = useOptimistic<View>({ store, period })
  const [pending, setPending] = useOptimistic(false)

  // A custom range still loading has no server-built links yet: a store switch then keeps its dates.
  const urlOf = (v: View) => (v.period === 'custom' && v.from && v.to ? customHref(v.store, v.from, v.to) : hrefs[viewKey(v)])
  function go(next: View) {
    markNavigated()
    startTransition(() => {
      setShown(next)
      setPending(true)
      router.push(urlOf(next))
    })
  }

  const group = (g: Group, dim: 'store' | 'period', end?: ReactNode) => (
    <div role="group" aria-label={g.label} data-pending={pending ? '' : undefined} className="glass-pill hidden items-center gap-0.5 p-[3px] sm:flex">
      {g.items.map((it) => {
        // A period pick drops any pending custom dates; a store pick keeps them.
        const next: View = dim === 'period' ? { store: shown.store, period: it.id } : { ...shown, store: it.id }
        const on = shown[dim] === it.id
        return (
          <Link key={it.id} href={urlOf(next)} aria-current={on ? 'true' : undefined}
            onClick={(e) => {
              // A new tab or window: the browser handles it. The choice already showing: nothing to load.
              if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
              e.preventDefault()
              if (on) return
              go(next)
            }}
            className={`${g.itemClass} ${on ? 'glass-pill-on font-semibold text-ink' : 'text-ink-2 hover:text-ink'}`}>
            {it.label}
          </Link>
        )
      })}
      {end}
    </div>
  )

  /** Phones: the system's own picker, one tap for every choice. */
  const select = (g: Group, dim: 'store' | 'period') => (
    <span className="relative min-w-0 sm:hidden">
      <select aria-label={g.label} value={shown[dim]} onChange={(e) => go(dim === 'period' ? { store: shown.store, period: e.target.value } : { ...shown, store: e.target.value })}
        className="glass-pill h-10 w-full appearance-none truncate pl-3 pr-6 text-base font-medium text-ink [&_option]:bg-raised">
        {g.items.map((it) => <option key={it.id} value={it.id}>{it.label}</option>)}
        {dim === 'period' && shown.period === 'custom' && <option value="custom" disabled>Custom</option>}
      </select>
      <ChevronDown className="pointer-events-none absolute right-1.5 top-3 size-4 text-ink-3" aria-hidden />
    </span>
  )
  const range = (compact: boolean) => custom && periods && (
    <CustomRange store={shown.store} range={custom.range} min={custom.min} max={custom.max} itemClass={periods.itemClass} compact={compact}
      onApply={(from, to) => go({ store: shown.store, period: 'custom', from, to })} />
  )

  return (
    <>
      {select(stores, 'store')}
      {periods && select(periods, 'period')}
      <span className="shrink-0 sm:hidden">{range(true)}</span>
      {group(stores, 'store')}
      {periods && group(periods, 'period', range(false))}
    </>
  )
}
