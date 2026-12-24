'use client'

import { Check, ChevronRight, CircleAlert, LoaderCircle, Plus } from 'lucide-react'
import { useState } from 'react'
import {
  addCapital, addFixedCost, addGstEntry, addRepayment, deleteCapital, deleteFixedCost, deleteGstCredit, deleteGstEntry, endFixedCost, importVf, saveBank,
  saveGstCredit, saveRepaid, type ActionState,
} from '@/app/settings/actions'
import type { CapitalRow, Loan } from '@/lib/capital'
import type { GstEntry, GstSeed } from '@/lib/gst'
import { parseBank, parseCapital, parseEnd, parseFixedCost, parseGstCredit, parseGstEntry, parsePayment, parseRepaid, rupeesToPaise } from '@/lib/settings'
import type { SettingsFixedCost } from '@/lib/settings-load'
import { agoText, checkedLines, dayLong, dayText, groupCosts, money, monthText, whole, type Filing } from '@/lib/settings-view'
import { vfFileKind } from '@/lib/vfulfill/detect'
import { ActionButton, Choice, EditForm, Field, Money, More, plainBtn, primaryBtn, textBtn, useAction, type Saved } from './SettingsFields'

type Common = { today: string; onSaved: (s: Saved) => void; onCancel: () => void }
const two = 'mt-5 grid gap-x-3 gap-y-5 sm:grid-cols-2'
const hint = 'text-sm leading-relaxed text-ink-2'

/* Bank balance */

export type BankEntry = { amountPaise: number; enteredOn: string; note: string | null }

export function BankEditor({ recent, cashRest, today, onSaved, onCancel }: Common & { recent: BankEntry[]; cashRest: number | null }) {
  const last = recent[0]
  // Only the newest date counts, so an older balance leaves total cash alone.
  const total = (v: Record<string, string>) => {
    const p = rupeesToPaise(v.amount, { allowNegative: true })
    return p === null || cashRest === null || (last && v.date < last.enteredOn) ? null : whole(p + cashRest)
  }
  return (
    <>
      <EditForm action={saveBank} submit="Save balance" money={['amount']} allowNegative initial={{ date: today }} check={(v) => parseBank(v, today)}
        read={(v) => {
          const p = rupeesToPaise(v.amount, { allowNegative: true }), t = total(v)
          if (p !== null) return `Reads as ${money(p)}.${t ? ` Total cash becomes ${t}.` : ''}`
          return last ? `Last entry: ${money(last.amountPaise)}, ${agoText(last.enteredOn, today)}.` : 'One account for every store.'
        }}
        message={(v) => { const t = total(v); return t ? `Saved. Total cash is now ${t}.` : `Saved for ${dayText(v.date, today)}.` }}
        onSaved={onSaved} onCancel={onCancel}>
        {(_, read, bad) => (
          <>
            <Money big autoFocus name="amount" label="How much is in the account now?" bad={bad} />
            {read}
            <More label="Not today’s balance, or add a note">
              <div className="grid gap-x-3 gap-y-5 sm:grid-cols-2">
                <Field label="Balance on" name="date" type="date" defaultValue={today} max={today} />
                <Field label="Note" name="note" maxLength={200} />
              </div>
            </More>
          </>
        )}
      </EditForm>
      {last ? (
        <More label={recent.length === 1 ? 'Last balance' : `Last ${recent.length} balances`}>
          <ul>{recent.map((b, i) => <li key={i} className="border-t border-line py-2">{dayText(b.enteredOn, today)}: <span className="font-semibold">{money(b.amountPaise)}</span>{b.note ? <span className="block text-sm wrap-break-word text-ink-3">{b.note}</span> : null}</li>)}</ul>
        </More>
      ) : null}
    </>
  )
}

/* GST return */

export function GstEditor({ filing, expectedPaise, seeds, today, onSaved, onCancel }: Common & { filing: Filing; expectedPaise: number | null; seeds: GstSeed[] }) {
  /** A filed month being corrected. */
  const [fixing, setFixing] = useState<GstSeed | null>(null)
  const t = filing.todo
  const heads = (bad: string | null) => (
    <div className="grid grid-cols-3 gap-3">
      <Money autoFocus name="igst" label="IGST" placeholder="0" bad={bad} />
      <Money name="cgst" label="CGST" placeholder="0" bad={bad} />
      <Money name="sgst" label="SGST" placeholder="0" bad={bad} />
    </div>
  )
  const sum = (v: Record<string, string>) => {
    const p = [v.igst, v.cgst, v.sgst].map((x) => rupeesToPaise(x)).filter((x) => x !== null)
    return p.length ? p.reduce((a, b) => a + b, 0) : null
  }
  const check = (v: Parameters<typeof parseGstCredit>[0]) => parseGstCredit(v, today.slice(0, 7))
  if (fixing) {
    const name = monthText(fixing.month, today)
    return (
      <EditForm key={fixing.month} action={saveGstCredit} submit={`Correct ${name}`} money={['igst', 'cgst', 'sgst']} check={check}
        read={(v) => { const p = sum(v); return p === null ? `Now ${money(fixing.balancePaise)}.` : `Total ${money(p)}, instead of ${money(fixing.balancePaise)}.` }}
        onSaved={onSaved} onCancel={() => setFixing(null)}>
        {(_, read, bad) => (
          <>
            <p className={`${hint} mb-5`}>Enter the credit that was left after filing {name}.</p>
            <input type="hidden" name="month" value={fixing.month} />
            {heads(bad)}
            {read}
            <More label="Change the note"><Field label="Note" name="note" maxLength={200} defaultValue={fixing.note ?? ''} /></More>
          </>
        )}
      </EditForm>
    )
  }
  const past = (
    <ul>
      {seeds.map((s, i) => (
        <li key={s.month} className="flex flex-wrap items-baseline justify-between gap-x-4 border-t border-line py-2">
          <span className="min-w-0 max-w-[60ch]">{monthText(s.month, today)}: <span className="font-semibold">{money(s.balancePaise)}</span> credit left{s.note ? <span className="block text-sm text-ink-3">{s.note}</span> : null}</span>
          <span className="flex flex-wrap items-center gap-x-4">
            <button type="button" className={textBtn} onClick={() => setFixing(s)}>Correct it</button>
            {/* Newest only: returns are marked in order, so an older month taken out could not be marked again. */}
            {i === 0 ? <ActionButton action={deleteGstCredit} fields={{ month: s.month }} onSaved={onSaved}>Not filed? Remove it</ActionButton> : null}
          </span>
        </li>
      ))}
    </ul>
  )
  if (!t) {
    return (
      <>
        <p className={`${hint} mb-4`}>Next is {monthText(filing.next.month, today)}’s GSTR-3B, due {dayLong(filing.next.due)}.</p>
        {past}
        <button type="button" autoFocus className={`${textBtn} mt-2`} onClick={onCancel}>Close</button>
      </>
    )
  }
  const month = monthText(t.month, today)
  const expects = expectedPaise === null ? '' : ` The app expects about ${money(expectedPaise)}.`
  return (
    <>
      <EditForm action={saveGstCredit} submit={`Mark ${filing.through ? month : 'it'} filed`} money={['igst', 'cgst', 'sgst']} check={check}
        read={(v) => {
          const p = sum(v)
          return p === null ? `The app adds these up.${expects}` : `Total ${money(p)}.${expects}`
        }}
        onSaved={onSaved} onCancel={onCancel}>
        {(_, read, bad) => (
          <>
            <p className={`${hint} mb-5`}>{filing.through ? `Filed ${month}’s GSTR-3B? Copy` : 'Copy'} the credit left from the GST portal: Services, Ledgers, Electronic Credit Ledger.</p>
            {filing.through ? <input type="hidden" name="month" value={t.month} /> : <Field className="mb-5 max-w-60" label="Last month you filed" name="month" type="month" defaultValue={t.month} max={t.month} />}
            {heads(bad)}
            {read}
            <More label="Add a note"><Field label="Note" name="note" maxLength={200} /></More>
          </>
        )}
      </EditForm>
      {seeds.length > 0 ? <More label={`Months already filed (${seeds.length})`}>{past}</More> : null}
    </>
  )
}

/* vFulfill files */

/** Bigger than this in total and Vercel refuses the request before the action runs, so stop it here. */
const MAX_TOTAL_BYTES = 4.4 * 1024 * 1024
type Files = { shipments?: File; transactions?: File }
const both = (f: Files) => (f.shipments && f.transactions ? 'both files' : f.shipments ? 'the shipments file' : 'the transactions file')

/** Works out which file is which. A sentence when it can't use them. */
async function sortFiles(list: File[]): Promise<Files | string> {
  const out: Files = {}
  for (const f of list) {
    if (/\.xlsx?$/i.test(f.name)) return `${f.name} is an Excel file. Export it from vFulfill as CSV.`
    const kind = vfFileKind(await f.slice(0, 64 * 1024).text())
    if (!kind) return `${f.name} isn’t a vFulfill shipments or transactions export.`
    if (out[kind]) return `Both files are ${kind} exports. Pick one of them.`
    out[kind] = f
  }
  const total = list.reduce((s, f) => s + f.size, 0)
  if (total > MAX_TOTAL_BYTES) return `The files add up to ${(total / 1024 / 1024).toFixed(1)} MB and the limit is 4.4 MB. Import them one at a time, or export fewer days.`
  return out
}

export function VfEditor({ skipped, onSaved, onCancel }: Pick<Common, 'onSaved' | 'onCancel'> & { skipped: string[] }) {
  const [files, setFiles] = useState<Files | null>(null)
  const [checked, setChecked] = useState<NonNullable<ActionState> | null>(null)
  const [refused, setRefused] = useState<string | null>(null)
  const [over, setOver] = useState(false)
  const { pending, error, setError, run } = useAction()

  const form = (f: Files, dry: boolean) => {
    const data = new FormData()
    if (f.shipments) data.set('shipments', f.shipments)
    if (f.transactions) data.set('transactions', f.transactions)
    if (dry) data.set('check', 'on')
    return data
  }
  const again = () => { setFiles(null); setChecked(null); setRefused(null); setError(null) }
  const take = async (list: File[]) => {
    if (list.length === 0) return
    again()
    const f = await sortFiles(list).catch(() => 'The files could not be read. Choose them again.')
    if (typeof f === 'string') return setRefused(f)
    setFiles(f)
    run(importVf, form(f, true), setChecked)
  }

  const fault = refused ?? error
  if (files && pending) {
    const row = 'flex items-start gap-3 py-2'
    return (
      <ul role="status">
        {files.shipments ? <li className={row}><Check aria-hidden className="mt-0.5 size-4.5 shrink-0 text-good" />Shipments file recognised</li> : null}
        {files.transactions ? <li className={row}><Check aria-hidden className="mt-0.5 size-4.5 shrink-0 text-good" />Transactions file recognised</li> : null}
        <li className={row}><LoaderCircle aria-hidden className="mt-0.5 size-4.5 shrink-0 animate-spin motion-reduce:animate-none" /><span>{checked ? `Importing ${both(files)}` : `Checking against your orders`}. This can take up to a minute.</span></li>
      </ul>
    )
  }
  if (files && checked) {
    const flags = checked.reported ?? []
    return (
      <div role="status">
        <p className="font-semibold">{flags.length ? `Ready to import. Look at ${flags.length === 1 ? 'this' : `these ${flags.length}`} first.` : 'All good. Nothing is saved yet.'}</p>
        <ul className="mt-2">{checkedLines(checked.summary ?? {}).map((l) => <li key={l} className="flex items-start gap-3 py-1.5"><Check aria-hidden className="mt-0.5 size-4.5 shrink-0 text-good" />{l}</li>)}</ul>
        <Flags items={flags} />
        {error ? <p role="alert" className="mt-3 text-sm text-bad">{error}</p> : null}
        <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2">
          <button type="button" autoFocus className={`${primaryBtn} max-sm:grow`} onClick={() => run(importVf, form(files, false), (r) => onSaved({ message: r.message }))}>Import {both(files)}</button>
          <button type="button" className={textBtn} onClick={again}>Choose other files</button>
        </div>
        {checked.lines?.length ? <More label="Full report"><pre className="overflow-x-auto whitespace-pre-wrap font-mono text-xs text-ink-2">{checked.lines.join('\n')}</pre></More> : null}
      </div>
    )
  }
  return (
    <>
      <div
        onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); void take([...e.dataTransfer.files]) }}
        className={`flex flex-wrap items-center justify-between gap-4 rounded-xl border-[1.5px] border-dashed p-5 transition-colors ${over ? 'border-lime bg-raised' : 'border-[#3a3f45]'}`}
      >
        <div className="min-w-0"><p className="font-semibold"><span className="max-sm:hidden">Drop your vFulfill files here</span><span className="sm:hidden">Your vFulfill files</span></p><p className="text-sm text-ink-3">Both together or just one. The app works out which is which.</p></div>
        <label className="relative max-sm:w-full">
          <input type="file" multiple autoFocus accept=".csv,text/csv" className="peer absolute inset-0 size-full cursor-pointer opacity-0" aria-label="Choose vFulfill files"
            onChange={(e) => { const list = [...(e.target.files ?? [])]; e.target.value = ''; void take(list) }} />
          <span className={`${primaryBtn} w-full peer-hover:bg-[#c6f75c] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-lime`}>Choose files</span>
        </label>
      </div>
      {fault ? <p role="alert" className="mt-3 text-sm text-bad">{fault}</p> : null}
      {skipped.length ? <p className="mt-4 text-sm text-ink-2">Last time some {skipped.join(' and ')} rows were skipped. The check lists any problem before anything is saved.</p> : null}
      <More label="Where do I download them?">
        <ul className="space-y-2 text-ink-2">
          <li><b className="font-semibold text-ink">Shipments:</b> in vFulfill, open Orders, then Shipments. Tick every store.</li>
          <li><b className="font-semibold text-ink">Transactions:</b> open Wallet, then Transaction Report.</li>
          <li>Rows you already imported are safe to import again.</li>
        </ul>
      </More>
      <button type="button" className={`${textBtn} mt-1`} onClick={onCancel}>Cancel</button>
    </>
  )
}

/** What a check found that needs a look, in the importer's own words. */
function Flags({ items }: { items: string[] }) {
  if (items.length === 0) return null
  return <ul className="mt-2 space-y-2 text-sm">{items.map((t) => <li key={t} className="flex items-start gap-3"><CircleAlert aria-hidden className="mt-0.5 size-4.5 shrink-0 text-warn" /><span className="min-w-0 wrap-break-word">{t.replace(/^./, (c) => c.toUpperCase())}</span></li>)}</ul>
}

/* Fixed costs */

const EVERY = { monthly: 'a month', quarterly: 'every 3 months', 'one-time': 'once' } as const

export function CostsEditor({ costs, runRate, stores, today, onSaved }: Omit<Common, 'onCancel'> & { costs: SettingsFixedCost[]; /** Paise a month, before GST. */ runRate: number; stores: { id: string; name: string }[] }) {
  const [adding, setAdding] = useState(false)
  const [open, setOpen] = useState<number | null>(null)
  if (adding) {
    // A foreign bill has no GST in it, so the three answers cover both of the database's flags.
    const prepare = ({ bill, ...v }: Record<string, string>) => ({ ...v, ...(bill === 'inc' ? { gst: 'on' } : bill === 'rcm' ? { rcm: 'on' } : {}) })
    return (
      <EditForm action={addFixedCost} submit="Add cost" money={['amount']} initial={{ frequency: 'monthly', bill: 'ex', start: today }} prepare={prepare} check={(v) => parseFixedCost(v, stores.map((s) => s.id))}
        read={(v) => {
          const p = rupeesToPaise(v.amount)
          if (!p) return ''
          if (v.frequency === 'one-time') return `${money(p)}, once.`
          if (v.end && v.end < today) return 'Already ended, so today’s monthly total stays the same.'
          const each = (v.bill === 'inc' ? p / 1.18 : p) / (v.frequency === 'quarterly' ? 3 : 1)
          return v.start > today ? `Adds ${whole(each)} a month before GST, from ${dayText(v.start, today)}.` : `Fixed costs become ${whole(runRate + each)} a month before GST.`
        }}
        onSaved={(s) => { setAdding(false); onSaved(s) }} onCancel={() => setAdding(false)}>
        {(v, read, bad) => (
          <>
            <Field autoFocus need label="What is it?" name="name" maxLength={80} />
            <div className={two}>
              <Money name="amount" label="How much?" bad={bad} />
              <Choice label="How often?" name="frequency" options={[['monthly', 'Monthly'], ['quarterly', 'Quarterly'], ['one-time', 'Once']]} />
            </div>
            {read}
            <div className="mt-4 space-y-5">
              <Choice label="Which store pays?" name="store" options={[['', 'All stores'], ...stores.map((s): [string, string] => [s.id, s.name])]} />
              <Choice label="GST on the bill" name="bill" options={[['ex', 'Amount is before GST'], ['inc', 'Amount includes GST'], ['rcm', 'Foreign company, no GST on it']]} />
            </div>
            <More label="Starts another day, has an end date, or needs a note">
              <div className="grid gap-x-3 gap-y-5 sm:grid-cols-2">
                <Field label={v.frequency === 'one-time' ? 'Billed on' : 'First bill'} name="start" type="date" defaultValue={today} />
                {v.frequency === 'one-time' ? null : <Field label="Last bill" name="end" type="date" />}
                <Field label="Note" name="note" maxLength={200} />
              </div>
            </More>
          </>
        )}
      </EditForm>
    )
  }
  const g = groupCosts(costs, today)
  const list = (rows: SettingsFixedCost[]) => (
    <ul>
      {rows.map((c) => {
        const on = open === c.id
        return (
          <li key={c.id} className="border-t border-line">
            <button type="button" aria-expanded={on} onClick={() => setOpen(on ? null : c.id)} className="group/cost flex min-h-13 w-full items-center gap-3 py-2 text-left">
              <span className="min-w-0 flex-1">{c.name}{c.storeId ? <span className="text-ink-3"> {stores.find((s) => s.id === c.storeId)?.name ?? c.storeId}</span> : null}{c.endDate === today ? <span className="text-ink-3"> stops after today</span> : null}</span>
              <span className="text-right font-semibold">{money(c.amountPaise)} <span className="font-normal whitespace-nowrap text-ink-3">{EVERY[c.frequency]}</span></span>
              <ChevronRight aria-hidden className="size-4.5 shrink-0 text-ink-3 transition-transform group-hover/cost:text-lime group-aria-expanded/cost:rotate-90" />
            </button>
            {on ? <CostDetail c={c} today={today} onClose={() => setOpen(null)} onSaved={(s) => { setOpen(null); onSaved(s) }} /> : null}
          </li>
        )
      })}
    </ul>
  )
  const starts = new Set(g.later.map((c) => c.startDate))
  const h = 'mt-7 pb-1.5 text-sm font-semibold text-ink-2'
  return (
    <>
      <button type="button" className={plainBtn} onClick={() => setAdding(true)}><Plus aria-hidden className="size-4.5" />Add a cost</button>
      {g.now.length ? <><h3 className={h}>Running now</h3>{list(g.now)}</> : null}
      {g.later.length ? <><h3 className={h}>{starts.size === 1 ? `Starting ${dayLong(g.later[0].startDate)}` : 'Starting later'}</h3>{list(g.later)}</> : null}
      {g.old.length ? <More label={`Ended and one-time (${g.old.length})`}>{list(g.old)}</More> : null}
    </>
  )
}

function CostDetail({ c, today, onClose, onSaved }: { c: SettingsFixedCost; today: string; onClose: () => void; onSaved: (s: Saved) => void }) {
  const once = c.frequency === 'one-time'
  const span = once ? `Billed ${dayText(c.startDate, today)}` : c.startDate > today ? `Starts ${dayText(c.startDate, today)}${c.endDate ? `, last bill by ${dayText(c.endDate, today)}` : ''}`
    : c.endDate === null ? `Since ${dayText(c.startDate, today)}` : `${dayText(c.startDate, today)} to ${dayText(c.endDate, today)}`
  const id = { id: String(c.id) }
  const running = !once && c.startDate <= today && (c.endDate === null || c.endDate > today)
  return (
    <div className="pb-5 pt-1">
      <p className="max-w-[65ch] text-sm leading-relaxed text-ink-2">{span}. {c.rcm ? 'Billed from abroad, so you pay the GST on it yourself.' : c.gstInclusive ? 'Amount includes GST.' : 'Amount is before GST.'}{c.note ? ` ${c.note}` : ''}</p>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
        {running ? <ActionButton action={endFixedCost} fields={{ ...id, end: today }} className={plainBtn} onSaved={onSaved}>Stop after today</ActionButton> : null}
        <ActionButton action={deleteFixedCost} fields={id} onSaved={onSaved}>Added by mistake? Delete it</ActionButton>
      </div>
      {once ? null : (
        <More label={running && c.endDate === null ? 'Stop on another day' : 'Change the last day'}>
          <EditForm action={endFixedCost} submit="Save last day" initial={{ end: c.endDate ?? today }} check={parseEnd} read={(v) => (v.end ? `Bills up to ${dayText(v.end, today)} still count.` : '')} onSaved={onSaved} onCancel={onClose}>
            {(_, read) => <><input type="hidden" name="id" value={c.id} /><Field className="max-w-60" need label="Last day" name="end" type="date" defaultValue={c.endDate ?? today} min={c.startDate} />{read}</>}
          </EditForm>
        </More>
      )}
    </div>
  )
}

/* Loans & capital */

export function LoansEditor({ rows, loans, today, onSaved }: Omit<Common, 'onCancel'> & { rows: CapitalRow[]; loans: Loan[] }) {
  /** Adding an entry, or on one of them (its id): recording a repayment, or correcting the total repaid. */
  const [mode, setMode] = useState<'add' | { id: number; fix: boolean } | null>(null)
  const saved = (s: Saved) => { setMode(null); onSaved(s) }
  if (mode === 'add') {
    return (
      <EditForm action={addCapital} submit="Add it" money={['amount']} initial={{ kind: 'loan', received: today }} check={parseCapital}
        read={(v) => { const p = rupeesToPaise(v.amount); return p ? `Reads as ${money(p)}.` : '' }} onSaved={saved} onCancel={() => setMode(null)}>
        {(v, read, bad) => (
          <>
            <Choice label="What came in?" name="kind" options={[['loan', 'A loan'], ['partner', 'Partner’s own money']]} />
            <div className={two}>
              <Field need label="From whom?" name="name" maxLength={80} />
              <Money name="amount" label="How much?" bad={bad} />
            </div>
            {read}
            <More label={v.kind === 'loan' ? 'Interest, due date, or another day' : 'Another day, or add a note'}>
              <div className="grid gap-x-3 gap-y-5 sm:grid-cols-2">
                {v.kind === 'loan' ? <><Field label="Interest, % a year" name="rate" inputMode="decimal" placeholder="0" /><Field label="Due" name="due" type="date" /></> : null}
                <Field label="Received" name="received" type="date" defaultValue={today} max={today} />
                <Field label="Note" name="note" maxLength={200} />
              </div>
            </More>
          </>
        )}
      </EditForm>
    )
  }
  const paying = mode === null ? undefined : rows.find((r) => r.id === mode.id)
  if (paying && mode?.fix) {
    return (
      <EditForm action={saveRepaid} submit="Correct the total" money={['repaid']}
        check={(v) => {
          const p = parseRepaid(v)
          return p.ok && p.value.repaid_paise > paying.amountPaise ? { ok: false, error: `That is more than the ${money(paying.amountPaise)} received.` } : p
        }}
        read={(v) => {
          const p = rupeesToPaise(v.repaid)
          return p === null || p > paying.amountPaise ? `Now ${money(paying.repaidPaise)} of ${money(paying.amountPaise)}.` : `Leaves ${money(paying.amountPaise - p)} to repay.`
        }}
        onSaved={saved} onCancel={() => setMode(null)}>
        {(_, read, bad) => (
          <>
            <input type="hidden" name="id" value={paying.id} /><input type="hidden" name="was" value={(paying.repaidPaise / 100).toFixed(2)} />
            <Money big autoFocus name="repaid" label={`How much has ${paying.name} been repaid in total?`} bad={bad} />{read}
          </>
        )}
      </EditForm>
    )
  }
  if (paying) {
    const left = paying.amountPaise - paying.repaidPaise
    return (
      <EditForm action={addRepayment} submit="Save repayment" money={['paid']}
        check={(v) => {
          const p = parsePayment(v)
          return p.ok && p.value.paid_paise > left ? { ok: false, error: `That is more than the ${money(left)} left to repay.` } : p
        }}
        read={(v) => {
          const p = rupeesToPaise(v.paid)
          return p === null ? `${money(left)} left to repay.` : p > left ? `More than the ${money(left)} left to repay.` : `Leaves ${money(left - p)} to repay.`
        }}
        onSaved={saved} onCancel={() => setMode(null)}>
        {(_, read, bad) => <><input type="hidden" name="id" value={paying.id} /><Money big autoFocus name="paid" label={`How much did you just pay ${paying.name}?`} bad={bad} />{read}</>}
      </EditForm>
    )
  }
  return (
    <>
      {rows.map((c, i) => {
        const loan = loans.find((l) => l.id === c.id)
        const settled = c.repaidPaise >= c.amountPaise
        return (
          <div key={c.id} className={i > 0 ? 'mt-5 border-t border-line pt-5' : ''}>
            <p><b className="font-semibold">{c.name}</b> {c.kind === 'loan' ? 'lent' : 'put in'} {money(c.amountPaise)} on {dayText(c.receivedOn, today)}.</p>
            <p className="max-w-[65ch] text-ink-2">
              {settled ? 'Repaid in full.' : c.repaidPaise > 0 ? `${money(c.repaidPaise)} repaid.` : c.kind === 'loan' ? 'Nothing repaid yet.' : 'None of it returned.'}
              {loan && !settled ? ` ${c.interestRate ? `${+(c.interestRate * 100).toFixed(2)}% interest a year, ${whole(loan.interest)} so far.` : 'No interest.'}` : ''}
              {c.dueOn && !settled ? ` ${c.dueOn < today ? 'Was due' : 'Due'} ${dayText(c.dueOn, today)}.` : ''}
              {c.note ? ` ${c.note}` : ''}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
              {settled ? null : <button type="button" className={plainBtn} onClick={() => setMode({ id: c.id, fix: false })}>Record a repayment</button>}
              {c.repaidPaise > 0 ? <button type="button" className={textBtn} onClick={() => setMode({ id: c.id, fix: true })}>Correct the total repaid</button> : null}
              <ActionButton action={deleteCapital} fields={{ id: String(c.id) }} onSaved={onSaved}>Added by mistake? Delete it</ActionButton>
            </div>
          </div>
        )
      })}
      <button type="button" className={rows.length ? `${textBtn} mt-3` : plainBtn} onClick={() => setMode('add')}>Add a loan or partner’s money</button>
    </>
  )
}

/* Other GST */

export function OtherGstEditor({ entries, today, onSaved }: Omit<Common, 'onCancel'> & { entries: GstEntry[] }) {
  const [adding, setAdding] = useState(false)
  if (adding) {
    return (
      <EditForm action={addGstEntry} submit="Add it" money={['taxable']} initial={{ kind: 'itc', rate: '18', month: today.slice(0, 7) }} check={parseGstEntry}
        read={(v) => { const p = rupeesToPaise(v.taxable), r = Number(v.rate); return p && r >= 0 ? `GST at ${r}% is ${money(Math.round((p * r) / 100))}. It goes in ${monthText(v.month || today, today)}’s return.` : '' }}
        onSaved={(s) => { setAdding(false); onSaved(s) }} onCancel={() => setAdding(false)}>
        {(v, read, bad) => (
          <>
            <Choice stacked label="What happened?" name="kind" options={[['itc', 'Bought something with GST on it'], ['otc', 'Sold something outside Shopify'], ['rcm', 'A foreign company billed me once']]} />
            <div className={two}>
              <Field need label={v.kind === 'otc' ? 'Who bought it?' : 'Who billed it?'} name="source" maxLength={80} />
              <Money name="taxable" label="Amount before GST" bad={bad} />
            </div>
            {read}
            <More label="GST isn’t 18%, another month, or add details">
              <div className="grid gap-x-3 gap-y-5 sm:grid-cols-2">
                <Field label="GST rate, %" name="rate" inputMode="decimal" defaultValue="18" />
                <Field label="Return month" name="month" type="month" defaultValue={today.slice(0, 7)} />
                <Field label="What was it?" name="description" maxLength={200} />
                <Field label="Note" name="note" maxLength={200} />
              </div>
            </More>
          </>
        )}
      </EditForm>
    )
  }
  const KIND = { itc: 'Bought', otc: 'Sold', rcm: 'Billed from abroad' } as const
  return (
    <>
      <p className={`${hint} max-w-[65ch]`}>For GST the app can’t see by itself, such as packaging or equipment you bought. vFulfill, Meta, gateway fees and fixed costs already count.</p>
      {entries.length ? (
        <ul className="mt-4">
          {entries.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center justify-between gap-x-4 border-t border-line py-2">
              <span className="min-w-0"><b className="font-semibold">{e.source}</b>: {money(e.gstPaise)} GST<span className="block text-sm text-ink-3">{[KIND[e.kind], monthText(e.month, today), `${e.rate}% of ${money(e.taxablePaise)}`, e.description, e.note].filter(Boolean).join(' · ')}</span></span>
              <ActionButton action={deleteGstEntry} fields={{ id: String(e.id) }} onSaved={onSaved}>Delete</ActionButton>
            </li>
          ))}
        </ul>
      ) : null}
      <button type="button" className={`${plainBtn} mt-5`} onClick={() => setAdding(true)}><Plus aria-hidden className="size-4.5" />Add an entry</button>
    </>
  )
}
