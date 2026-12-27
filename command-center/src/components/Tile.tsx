import { Info as InfoIcon } from 'lucide-react'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { Delta } from './bits'
import { Pop } from './Pop'

/** Every page's figure: a label, a number, and at most one small thing under it. Anything longer goes in an Info. */
export function Tile({ label, value, sub, cls = 'text-ink', href, title, info }: {
  label: string; value: ReactNode; sub?: ReactNode; cls?: string; href?: string; title?: string; info?: ReactNode
}) {
  const body = (
    <>
      {/* A div: the info panel is a block, and a browser closes a <p> at one. */}
      <div className="flex items-center gap-1 text-[0.8125rem] leading-5 text-ink-3">{label}{info && <Info name={`About ${label}`}>{info}</Info>}</div>
      <p className={`mt-1 whitespace-nowrap text-[1.375rem] font-semibold leading-tight tracking-[-0.025em] tabular-nums sm:text-[1.625rem] ${cls}`}>{value}</p>
      {sub && <p className="mt-0.5 min-h-5 truncate text-xs leading-5 text-ink-3">{sub}</p>}
    </>
  )
  const box = 'glass-row block min-w-0 px-3.5 py-3 sm:px-4'
  return href ? <Link href={href} title={title} className={box}>{body}</Link> : <div title={title} className={box}>{body}</div>
}

/** How a figure is worked out, behind one small icon. */
export function Info({ name, children }: { name: string; children: ReactNode }) {
  return (
    <Pop name={name} className="-my-2 inline-flex size-8 shrink-0 items-center justify-center rounded-full text-ink-4 hover:text-ink"
      button={<InfoIcon className="size-3.5" aria-hidden />}>{children}</Pop>
  )
}

/** The change against the period before, or nothing when there is nothing to compare. */
export function Change({ now, prev, goodWhenUp = true, neutral = false }: { now: number; prev: number; goodWhenUp?: boolean; neutral?: boolean }) {
  return prev > 0 ? <span className="[&>span]:text-xs"><Delta now={now} prev={prev} goodWhenUp={goodWhenUp} neutral={neutral} /></span> : null
}

/** A section's heading, one size on every page. */
export function Heading({ id, children, end }: { id?: string; children: ReactNode; end?: ReactNode }) {
  return (
    <div className="flex min-h-9 items-center justify-between gap-3 px-2 sm:px-3">
      <h2 id={id} className="text-base font-semibold tracking-[-0.015em]">{children}</h2>
      {end}
    </div>
  )
}

/** Detail that stays shut until asked for. */
export function Fold({ title, count, children }: { title: string; count?: ReactNode; children: ReactNode }) {
  return (
    <details className="glass group/fold p-2">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-2 sm:px-3 [&::-webkit-details-marker]:hidden">
        <h2 className="text-base font-semibold tracking-[-0.015em]">{title}{count !== undefined && <span className="ml-2 font-normal text-ink-3">{count}</span>}</h2>
        <span aria-hidden className="text-lg leading-none text-ink-3 transition-transform group-open/fold:rotate-45">+</span>
      </summary>
      <div className="pt-1">{children}</div>
    </details>
  )
}
