'use client'

import { ChevronRight, FileText, HandCoins, Landmark, ReceiptIndianRupee, Repeat, Truck } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  addCapital, addFixedCost, addGstEntry, deleteBank, deleteCapital, deleteFixedCost, deleteGstCredit, deleteGstEntry, endFixedCost, saveGstCredit, saveRepaid, undoMove, type Undo,
} from '@/app/settings/actions'
import type { CapitalRow, Loan } from '@/lib/capital'
import type { GstEntry, GstSeed } from '@/lib/gst'
import type { SettingsFixedCost } from '@/lib/settings-load'
import { agoText, dayText, money, monthText, whole, type Filing, type RegularId } from '@/lib/settings-view'
import { BankEditor, type BankEntry, CostsEditor, GstEditor, LoansEditor, OtherGstEditor, VfEditor } from './SettingsEditors'
import { Done, plainBtn, primaryBtn, type Action, type Saved } from './SettingsFields'

export type SettingsData = {
  today: string
  /** What needs him, most urgent first. */
  due: RegularId[]
  /** Newest first; the first is the one that counts. */
  bank: BankEntry[]
  /** Total cash without the bank, paise. Null when it can't be read. */
  cashRest: number | null
  filing: Filing
  /** The credit the app expects after the next return. Null when it can't be worked out. */
  expectedPaise: number | null
  seeds: GstSeed[]
  entries: GstEntry[]
  /** When the files were last imported, in words, and which left rows out. */
  vf: { text: string; skipped: string[] }
  costs: SettingsFixedCost[]
  runRate: number
  capital: CapitalRow[]
  loans: Loan[]
  /** Interest included, as Money shows it. */
  owed: number
  stores: { id: string; name: string }[]
}

type RowId = RegularId | 'costs' | 'loans' | 'extra'
/** Links from other pages and old bookmarks land on these. */
const ANCHOR: Record<RowId, string> = { gst: 'gst-h', bank: 'bank-h', vf: 'vf-h', costs: 'fixed-h', loans: 'capital-h', extra: 'other-gst-h' }
const UNDO: Record<Undo['action'], Action> = { addCapital, addFixedCost, addGstEntry, deleteBank, deleteCapital, deleteFixedCost, deleteGstCredit, deleteGstEntry, endFixedCost, saveGstCredit, saveRepaid, undoMove }

export function SettingsList(d: SettingsData) {
  const [open, setOpen] = useState<RowId | null>(null)
  const [done, setDone] = useState<{ id: RowId; saved: Saved } | null>(null)
  const list = useRef<HTMLDivElement>(null)
  const back = useRef<RowId | null>(null)
  const jump = useRef(false)
  const { today, filing: f } = d

  // A link such as /settings#vf-h opens that row. Runs again when Next shows the kept page after a visit elsewhere.
  useEffect(() => {
    const go = () => {
      const id = (Object.keys(ANCHOR) as RowId[]).find((k) => `#${ANCHOR[k]}` === window.location.hash)
      if (!id) return
      jump.current = true
      setOpen(id)
    }
    const t = setTimeout(go)
    window.addEventListener('hashchange', go)
    return () => { clearTimeout(t); window.removeEventListener('hashchange', go) }
  }, [])
  // "Saved. Undo" belongs to this visit: Next keeps the page's state when you leave it.
  useLayoutEffect(() => () => setDone(null), [])
  useEffect(() => {
    // Scrolled to only once it is open: before that the page can be too short to bring it to the top.
    if (open !== null && jump.current) document.getElementById(ANCHOR[open])?.scrollIntoView({ block: 'start' })
    jump.current = false
    // The row's button left the page while its form was open; give it the focus back.
    if (open !== null || back.current === null) return
    list.current?.querySelector<HTMLElement>(`[data-open="${back.current}"]`)?.focus({ preventScroll: true })
    back.current = null
  }, [open])

  const show = (id: RowId) => { setDone(null); setOpen(open === id ? null : id) }
  const close = (id: RowId) => { back.current = id; setOpen((o) => (o === id ? null : o)) }
  /** The regular jobs close when saved; the lists stay open, since you may have more to change. */
  const saved = (id: RowId, stay = false) => (s: Saved) => { setDone({ id, saved: s }); if (!stay) close(id) }

  const b = d.bank[0]
  const t = f.todo
  const openLoans = d.loans.filter((l) => !l.settled)
  const partners = d.capital.filter((c) => c.kind === 'partner').reduce((s, c) => s + c.amountPaise - c.repaidPaise, 0)
  const num = (s: string, rest: string) => <><span className="font-semibold whitespace-nowrap text-ink">{s}</span> <span className="text-ink-3">{rest}</span></>
  const rows: { id: RowId; title: string; icon: React.ElementType; status: React.ReactNode; button?: string; editor: () => React.ReactNode }[] = [
    {
      id: 'gst', title: 'GST return', icon: ReceiptIndianRupee,
      status: t && f.through ? `${monthText(t.month, today)} ${t.late ? 'was due' : 'is due'} ${dayText(t.due, today).replace(' ', '\u00a0')}` : t ? 'Nothing marked filed yet' : `Filed through ${monthText(f.through!, today)}. ${money(d.seeds.find((s) => s.month === f.through)?.balancePaise ?? 0)} credit left.`,
      button: t ? (f.through ? `Mark ${monthText(t.month, today)} filed` : 'Mark a month filed') : 'Change',
      editor: () => <GstEditor filing={f} expectedPaise={d.expectedPaise} seeds={d.seeds} today={today} onSaved={saved('gst')} onCancel={() => close('gst')} />,
    },
    {
      id: 'bank', title: 'Bank balance', icon: Landmark, status: b ? num(money(b.amountPaise), `entered ${b.enteredOn > today ? dayText(b.enteredOn, today) : agoText(b.enteredOn, today)}`) : 'Not entered yet', button: 'Update',
      editor: () => <BankEditor recent={d.bank} cashRest={d.cashRest} today={today} onSaved={saved('bank')} onCancel={() => close('bank')} />,
    },
    {
      id: 'vf', title: 'vFulfill files', icon: Truck, status: d.vf.text, button: 'Import',
      editor: () => <VfEditor skipped={d.vf.skipped} onSaved={saved('vf')} onCancel={() => close('vf')} />,
    },
    {
      id: 'costs', title: 'Fixed costs', icon: Repeat, status: d.costs.length ? num(whole(d.runRate), 'a month, before GST') : 'Nothing added',
      editor: () => <CostsEditor costs={d.costs} runRate={d.runRate} stores={d.stores} today={today} onSaved={saved('costs', true)} />,
    },
    {
      id: 'loans', title: 'Loans & capital', icon: HandCoins,
      status: d.owed > 0 ? num(whole(d.owed), openLoans.length === 1 ? `owed to ${openLoans[0].name}` : `owed on ${openLoans.length} loans`) : partners > 0 ? num(whole(partners), 'put in by partners') : d.capital.length ? 'Nothing owed' : 'Nothing added',
      editor: () => <LoansEditor rows={d.capital} loans={d.loans} today={today} onSaved={saved('loans', true)} />,
    },
    {
      id: 'extra', title: 'Other GST', icon: FileText, status: d.entries.length ? `${d.entries.length} added` : 'Nothing added',
      editor: () => <OtherGstEditor entries={d.entries} today={today} onSaved={saved('extra', true)} />,
    },
  ]

  const grid = 'grid w-full items-center gap-x-4 py-3 min-h-18 grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[1.25rem_9.5rem_minmax(0,1fr)_auto]'
  const row = (r: (typeof rows)[number]) => {
    const on = open === r.id, Icon = r.icon, late = d.due.includes(r.id as RegularId)
    const inside = (
      <>
        <Icon aria-hidden strokeWidth={1.75} className="size-4.5 text-ink-3 max-sm:hidden" />
        <span className="font-semibold max-sm:col-start-1">{r.title}</span>
        <span className={`min-w-0 max-sm:col-start-1 ${late ? 'text-ink' : r.button ? 'text-ink-2' : ''}`}>{r.status}</span>
      </>
    )
    const end = 'max-sm:col-start-2 max-sm:row-span-2 max-sm:row-start-1'
    return (
      <li key={r.id} id={ANCHOR[r.id]} className="scroll-mt-4 border-t border-line last:border-b">
        {r.button ? (
          <div className={grid}>
            {inside}
            {/* Lime for the most urgent job only, and never beside a form's own lime button. */}
            {on ? <span className={end} /> : <button type="button" data-open={r.id} aria-expanded={false} onClick={() => show(r.id)} className={`${d.due[0] === r.id && open === null ? primaryBtn : plainBtn} ${end}`}>{r.button}</button>}
          </div>
        ) : (
          <button type="button" data-open={r.id} aria-expanded={on} onClick={() => show(r.id)} className={`group/row text-left ${grid}`}>
            {inside}
            <ChevronRight aria-hidden className={`size-4.5 text-ink-3 transition-transform group-hover/row:text-lime group-aria-expanded/row:rotate-90 ${end}`} />
          </button>
        )}
        {done?.id === r.id ? <Done key={done.saved.message} saved={done.saved} undo={(u) => UNDO[u.action]} onUndone={(s) => setDone({ id: r.id, saved: s })} /> : null}
        {on ? <div className="settings-in pb-8 pt-1 sm:pl-9">{r.editor()}</div> : null}
      </li>
    )
  }

  return (
    <div ref={list} className="xl:grid xl:grid-cols-2 xl:items-start xl:gap-x-16" onKeyDown={(e) => {
      // Escape closes the open row, but not from inside a date field, where it closes the calendar.
      if (e.key === 'Escape' && open && !(e.target instanceof HTMLInputElement && /date|month/.test(e.target.type))) close(open)
    }}>
      <section aria-labelledby="keep-h" className="mt-10 sm:mt-12"><h2 id="keep-h" className="pb-3 text-base font-semibold">You keep these current</h2><ul>{rows.slice(0, 3).map(row)}</ul></section>
      <section aria-labelledby="once-h" className="mt-10 sm:mt-12"><h2 id="once-h" className="pb-3 text-base font-semibold">Set once, rarely change</h2><ul>{rows.slice(3).map(row)}</ul></section>
    </div>
  )
}
