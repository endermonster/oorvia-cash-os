'use client'

import { ChevronRight } from 'lucide-react'
import { startTransition, useOptimistic, useState, useTransition, type ReactNode } from 'react'
import { moveStage, undoMove, type ActionState } from '@/app/settings/actions'
import { STAGE_LABEL, STAGES } from '@/lib/settings'
import { beforeStock, needsShipDate } from '@/lib/stages'
import type { ProductStage } from '@/lib/types'
import { toForm } from './SettingsFields'

/** One product on the board. `photo` and `figures` are drawn on the server. */
export type BoardCard = {
  key: string; storeId: string; sku: string; name: string; storeName: string
  stage: ProductStage; shipsFrom: string | null; indianSupplier: boolean
  /** The day it entered this stage; null when not known. */
  since: string | null
  photo: ReactNode; figures: ReactNode
}

/** A column shows this many cards before "Show more". */
const SHOWN = 4
const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const LOST: ActionState = { ok: false, message: 'No answer from the server. Reload to see if it saved, then try again.' }

/** Cards by stage, newest arrival first; the rest keep the order they came in. Exported for its test. */
export function columns(cards: BoardCard[], moved: Record<string, ProductStage>): Record<ProductStage, BoardCard[]> {
  const out = Object.fromEntries(STAGES.map((s) => [s, [] as BoardCard[]])) as Record<ProductStage, BoardCard[]>
  const arrived = (c: BoardCard) => (moved[c.key] !== undefined && moved[c.key] !== c.stage ? '9999' : c.since ?? '')
  for (const c of [...cards].sort((a, b) => arrived(b).localeCompare(arrived(a)))) out[moved[c.key] ?? c.stage].push(c)
  return out
}

/**
 * The products by stage. A card moves by dragging, or by its Move menu: touch screens can't drag, and it works from the
 * keyboard. It moves at once and goes back if the save fails. `canMove` false: sample data, which must never be saved.
 */
export function ProductsBoard({ cards, today, canMove }: { cards: BoardCard[]; today: string; canMove: boolean }) {
  const [moved, setMoved] = useOptimistic<Record<string, ProductStage>, { key: string; to: ProductStage }>({}, (s, m) => ({ ...s, [m.key]: m.to }))
  const [pending, start] = useTransition()
  const [dragging, setDragging] = useState<string | null>(null)
  const [over, setOver] = useState<ProductStage | null>(null)
  const [asking, setAsking] = useState<BoardCard | null>(null)
  const [result, setResult] = useState<ActionState>(null)
  const cols = columns(cards, moved)

  function run(key: string, to: ProductStage, save: () => Promise<ActionState>) {
    setAsking(null)
    setResult(null)
    start(async () => {
      setMoved({ key, to })
      const r = await save().catch(() => LOST)
      startTransition(() => setResult(r))
    })
  }
  function move(c: BoardCard, to: ProductStage, ships = '') {
    if (!canMove || pending || c.stage === to) return
    if (needsShipDate(c, to) && ships === '') { setResult(null); setAsking(c); return }
    run(c.key, to, () => moveStage(null, toForm({ store: c.storeId, sku: c.sku, stage: to, was: c.stage, ships })))
  }

  const card = (c: BoardCard, stage: ProductStage) => (
    <li key={c.key} draggable={canMove && !pending}
      onDragStart={(e) => { e.dataTransfer.setData('text/plain', c.key); e.dataTransfer.effectAllowed = 'move'; setDragging(c.key) }}
      onDragEnd={() => { setDragging(null); setOver(null) }}
      className={`glass-row p-2.5 ${canMove ? 'lg:cursor-grab' : ''} ${dragging === c.key ? 'opacity-40' : ''}`}>
      <div className="flex items-start gap-2.5">
        {c.photo}
        <div className="min-w-0 flex-1">
          <h4 className="line-clamp-2 text-[0.8125rem] font-semibold leading-tight">{c.name}</h4>
          <p className="mt-0.5 break-words text-xs leading-tight text-ink-3">{c.sku} · {c.storeName}</p>
        </div>
      </div>
      <div className="mt-2 text-xs leading-snug text-ink-3">
        {c.figures}
        {c.indianSupplier ? <p>Indian supplier</p> : c.shipsFrom && c.shipsFrom > today && (stage === 'live' || beforeStock(stage)) ? <p>Ships from {day(c.shipsFrom)}</p> : null}
        {stage === c.stage && c.since && <p>Here since {day(c.since)}</p>}
      </div>
      {canMove && (
        <details className="group mt-1">
          <summary aria-label={`Move ${c.sku}`} className="flex min-h-9 w-fit cursor-pointer list-none items-center gap-1 pr-3 text-xs font-medium text-ink-2 hover:text-ink [&::-webkit-details-marker]:hidden">
            <ChevronRight className="size-3.5 transition-transform group-open:rotate-90" aria-hidden />Move
          </summary>
          <ul className="space-y-1">
            {STAGES.filter((s) => s !== stage).map((s) => (
              <li key={s}>
                <button type="button" disabled={pending} className="glass-pill min-h-9 w-full px-2.5 text-left text-xs text-ink-2 hover:text-ink disabled:opacity-50 max-lg:min-h-11"
                  onClick={(e) => { e.currentTarget.closest('details')!.open = false; move(c, s) }}>{STAGE_LABEL[s]}</button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </li>
  )

  return (
    <>
      <div className="grid snap-x auto-cols-[16rem] grid-flow-col gap-2 overflow-x-auto pb-1 lg:auto-cols-[minmax(11.5rem,1fr)]">
        {STAGES.map((s) => {
          const list = cols[s], shown = list.length > SHOWN + 1 ? list.slice(0, SHOWN) : list, more = list.slice(shown.length)
          return (
            // On a phone nothing can be dropped in, so an empty stage would only be in the way.
            <section key={s} aria-label={`${STAGE_LABEL[s]}, ${list.length}`} className={`flex min-w-0 snap-start flex-col rounded-xl p-1.5 ring-inset ${list.length === 0 ? 'max-lg:hidden' : ''} ${over === s ? 'bg-raised ring-2 ring-lime' : 'ring-1 ring-line'}`}
              onDragOver={(e) => { if (dragging) { e.preventDefault(); if (over !== s) setOver(s) } }}
              onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null) }}
              onDrop={(e) => {
                e.preventDefault()
                const c = cards.find((x) => x.key === dragging)
                setDragging(null); setOver(null)
                if (c) move(c, s)
              }}>
              <h3 className="flex items-baseline justify-between gap-2 px-1.5 pb-2 pt-1 text-xs font-semibold text-ink-2"><span>{STAGE_LABEL[s]}</span><span className="tabular-nums text-ink-3">{list.length}</span></h3>
              {list.length === 0 ? <p className="hatch flex min-h-20 items-center justify-center rounded-lg text-xs text-ink-3">None</p> : (
                <>
                  <ul className="space-y-1.5">{shown.map((c) => card(c, s))}</ul>
                  {more.length > 0 && (
                    <details>
                      <summary className="flex min-h-10 cursor-pointer items-center px-1.5 text-xs font-medium text-ink-2 hover:text-ink">Show {more.length} more</summary>
                      <ul className="space-y-1.5">{more.map((c) => card(c, s))}</ul>
                    </details>
                  )}
                </>
              )}
            </section>
          )
        })}
      </div>
      <div role="status" className={asking || result || pending ? 'glass-row sticky bottom-3 z-10 mt-2 border-line-strong px-3 py-2 text-sm' : ''}>
        {asking ? (
          <form className="flex flex-wrap items-center gap-x-3 gap-y-2" onSubmit={(e) => { e.preventDefault(); move(asking, 'live', String(new FormData(e.currentTarget).get('ships') ?? '')) }}>
            <label className="flex flex-wrap items-center gap-x-3 gap-y-1 text-ink-2">
              <span>Which day do orders for <b className="font-semibold text-ink">{asking.sku}</b> start shipping? Earlier ones stay tests.</span>
              <input key={asking.key} autoFocus name="ships" type="date" required defaultValue={today} className="glass-pill h-10 border-line-strong px-3 text-ink" />
            </label>
            <button type="submit" className="h-10 rounded-xl bg-lime px-4 font-semibold text-on-lime">Move to Live</button>
            <button type="button" onClick={() => setAsking(null)} className="h-10 px-1 text-ink-2 hover:text-ink">Cancel</button>
          </form>
        ) : pending ? <p className="flex min-h-10 items-center text-ink-3">Saving…</p> : result ? (
          <p className="flex min-h-10 flex-wrap items-center gap-x-4">
            <span className={result.ok ? 'text-ink-2' : 'text-bad'}>{result.message}</span>
            {result.undo && (
              <button type="button" className="min-h-10 px-1 text-ink-2 underline hover:text-ink" onClick={() => {
                const f = result.undo!.fields
                run(`${f.store}:${f.sku}`, f.stage as ProductStage, () => undoMove(null, toForm(f)))
              }}>Undo</button>
            )}
          </p>
        ) : null}
      </div>
    </>
  )
}
