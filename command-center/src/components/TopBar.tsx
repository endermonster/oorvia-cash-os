import Link from 'next/link'
import { AlertTriangle, House, IndianRupee, Megaphone, Package, RefreshCw, Settings, Tag } from 'lucide-react'
import { MetaMark, ShopifyMark, VFulfillMark } from './BrandMarks'
import type { Chrome } from '@/lib/data'
import { addDays, istNow } from '@/lib/dates'
import { clampCustom, CUSTOM_MAX_DAYS, HOME_PERIODS, PERIODS } from '@/lib/metrics'
import { href, TABS, type Tab, type ViewState } from '@/lib/nav'
import { vfState } from './bits'
import { viewKey } from '@/lib/view-key'
import { Pop } from './Pop'
import { ViewSwitches } from './ViewSwitches'
import { SyncButton } from './SyncButton'

const ICON = { home: House, products: Tag, ads: Megaphone, orders: Package, money: IndianRupee } as const
const seg = 'rounded-[0.6rem] px-2.5 py-[5px] text-sm font-medium whitespace-nowrap transition-colors'
/* The phone's tab bar covers the foot of the page: every page ends above it. */
export const pageFrame = 'mx-auto max-w-page px-3 max-sm:pb-24! sm:px-4'

/** vFulfill data older than this is called out, not just dated. */
export const VF_STALE_DAYS = 2

export function TopBar({ tab, view, d }: { tab?: Tab; view: ViewState; d: Chrome }) {
  const tabPath = TABS.find((t) => t.id === tab)?.path
  const s = d.sync
  const unconnected = s.metaNotConnected.map((id) => d.stores.find((x) => x.id === id)?.name ?? id)
  const stores = [{ id: 'all' as const, name: 'All VXP' }, ...d.stores.map((x) => ({ id: x.id, name: x.name }))]
  // Home adds the long ranges and a custom one; Ads keeps the four its own reads are built for.
  const periodList = tab === 'home' ? HOME_PERIODS : PERIODS
  const today = istNow(d.now).today
  const custom = tab === 'home' && view.period === 'custom' ? clampCustom(today, view.from, view.to) : null

  const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`
  const mins = (n: number) => (n < 60 ? `${n} min ago` : n < 1440 ? `${Math.floor(n / 60)} h ago` : `${days(Math.floor(n / 1440))} ago`)
  const shopify = s.shopifyMinutesAgo === null ? 'never synced' : s.shopifyMinutesAgo <= 15 ? 'live' : mins(s.shopifyMinutesAgo)
  const meta = s.metaMinutesAgo === null ? (unconnected.length ? 'not connected' : 'never synced') : mins(s.metaMinutesAgo)
  const vfs = vfState(s, (id) => d.stores.find((x) => x.id === id)?.name ?? id, VF_STALE_DAYS)

  const links = [...TABS.map((t) => ({ ...t, Icon: ICON[t.id], on: t.id === tab, href: href(t.path, view) })),
    { id: 'settings', label: 'Settings', Icon: Settings, on: tab === undefined, href: href('/settings', view) }]
  const sources: { name: string; age: string; warn: boolean; Mark: typeof ShopifyMark }[] = [
    { name: 'Shopify', age: shopify, warn: false, Mark: ShopifyMark },
    { name: 'Meta', age: unconnected.length ? `${meta} · not connected: ${unconnected.join(', ')}` : meta, warn: unconnected.length > 0, Mark: MetaMark },
    { name: 'vFulfill', age: vfs.short, warn: vfs.stale, Mark: VFulfillMark },
  ]
  const old = sources.find((x) => x.warn)

  return (
    <>
      <header className="sticky top-0 z-30 bg-ground max-sm:border-b max-sm:border-line sm:static">
        <div className="mx-auto flex max-w-page items-center gap-1.5 px-3 py-2 sm:flex-wrap sm:gap-x-3 sm:px-4 sm:pt-3">
          <Link href={href('/', view)} className="mr-0.5 shrink-0 text-[1.5rem] font-extrabold leading-none tracking-[-0.03em] sm:mr-2 sm:text-[1.65rem]">VXP</Link>

          <nav aria-label="Sections" className="glass-pill hidden items-center gap-0.5 p-[3px] sm:flex">
            {links.map(({ id, label, Icon, on, href: to }) => (
              <Link key={id} href={to} aria-current={on ? 'page' : undefined} title={label}
                className={`${seg} flex shrink-0 items-center gap-2 ${on ? 'pill-lime font-semibold' : 'text-ink-2 hover:text-ink'}`}>
                <Icon className="size-4" aria-hidden /><span className={id === 'settings' ? 'sr-only' : 'max-[1340px]:sr-only'}>{label}</span>
              </Link>
            ))}
          </nav>

          {tabPath && <ViewSwitches store={view.store} period={view.period}
            hrefs={Object.fromEntries(stores.flatMap((st) => [
              ...periodList.map((p) => [viewKey({ store: st.id, period: p.id }), href(tabPath, { ...view, store: st.id, period: p.id })]),
              // A store switch while a custom range shows keeps the range.
              ...(custom ? [[viewKey({ store: st.id, period: 'custom' }), href(tabPath, { ...view, store: st.id })]] : []),
            ]))}
            stores={{ label: 'Store', items: stores.map((st) => ({ id: st.id, label: st.name })), itemClass: `${seg} flex items-center` }}
            periods={tab === 'home' || tab === 'ads' || tab === 'products' ? { label: 'Period', items: periodList.map((p) => ({ id: p.id, label: p.label })), itemClass: `${seg} flex items-center` } : null}
            custom={tab === 'home' ? { range: custom, min: addDays(today, -(CUSTOM_MAX_DAYS - 1)), max: today } : undefined} />}

          <div className="ml-auto flex shrink-0 items-center gap-2">
            {d.source === 'mock' && (
              <span className="rounded-md px-2 py-0.5 text-[11px] font-semibold text-warn ring-1 ring-warn/40"
                title={`Fake numbers, frozen at ${d.now.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}`}>
                Mock<span className="max-sm:sr-only"> data</span>
              </span>
            )}
            {/* One control for data freshness: quiet when all is current, amber and named when a source is behind. */}
            <Pop name={old ? `Data sources: ${old.name} ${old.age}` : 'Data sources'} width={272}
              className={`glass-pill flex h-10 items-center gap-2 px-3 text-sm font-medium max-sm:w-10 max-sm:justify-center max-sm:px-0 sm:h-9 ${old ? 'text-warn' : 'text-ink-2 hover:text-ink'}`}
              button={old
                ? <><AlertTriangle className="size-4" aria-hidden /><span className="whitespace-nowrap max-[1700px]:sr-only">{old.name} {old.age.split(' · ')[0]}</span></>
                : <RefreshCw className="size-4" aria-hidden />}>
              <ul className="space-y-2.5">
                {sources.map(({ name, age, warn, Mark }) => (
                  <li key={name} className="flex items-center gap-2.5"><Mark className="size-4 shrink-0" /><span className="font-medium text-ink">{name}</span><span className={`ml-auto text-right ${warn ? 'text-warn' : age === 'live' ? 'text-good' : ''}`}>{age}</span></li>
                ))}
              </ul>
              {d.source === 'supabase' && <div className="mt-4 flex flex-col gap-2"><SyncButton /></div>}
              {vfs.stale && <Link href={`${href('/settings', view)}#vf-h`} className="mt-2 flex h-10 items-center justify-center rounded-lg text-sm font-medium text-ink-2 hover:text-ink">Import vFulfill files</Link>}
            </Pop>
          </div>
        </div>
      </header>

      {/* Phones: the tabs sit under the thumb, named, always in reach. */}
      <nav aria-label="Tabs" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-6 border-t border-line bg-panel pb-[env(safe-area-inset-bottom)] sm:hidden">
        {links.map(({ id, label, Icon, on, href: to }) => (
          <Link key={id} href={to} aria-current={on ? 'page' : undefined} className={`flex h-15 flex-col items-center justify-center gap-1 text-[0.6875rem] font-medium ${on ? 'text-lime' : 'text-ink-3'}`}>
            <Icon className="size-5" aria-hidden />{label}
          </Link>
        ))}
      </nav>
    </>
  )
}
