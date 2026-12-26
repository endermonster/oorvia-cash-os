'use server'

/**
 * Every write /settings makes. NOT PUBLIC: proxy.ts gates the page, and each action checks the session itself
 * too (a Server Action is a POST endpoint anyone can call), so a matcher change cannot open them.
 */
import { refresh, updateTag } from 'next/cache'
import { DATA_TAG } from '@/lib/cached'
import { allowedUser } from '@/lib/auth/server'
import { istNow } from '@/lib/dates'
import { selectAll } from '@/lib/paged'
import {
  parseBank, parseCapital, parseCogs, parseEnd, parseFixedCost, parseGstCredit, parseGstEntry, parseMove, parsePayment, parseRepaid, parseStage, parseUnmove, rupeesToPaise,
  type CapitalInput, type FixedCostInput, type GstCreditInput, type GstEntryInput, type MoveInput, type Parsed,
  STAGE_LABEL,
} from '@/lib/settings'
import { dayText, importedText, money, monthText } from '@/lib/settings-view'
import { supabase } from '@/lib/supabase'
import type { ProductStage } from '@/lib/types'
import { importVfulfill, type VfSummary } from '@/lib/vfulfill/import'

/**
 * How to take a save back: another action here, with its form fields. So an Undo goes through the same session check
 * and the same input checks as anything typed. `was`: the value the save left behind. If it has changed since (another
 * tab), the Undo is refused, so it never wipes out something newer.
 */
export type Undo = {
  action: 'deleteBank' | 'saveGstCredit' | 'deleteGstCredit' | 'addFixedCost' | 'deleteFixedCost' | 'endFixedCost' | 'addGstEntry' | 'deleteGstEntry' | 'addCapital' | 'deleteCapital' | 'saveRepaid' | 'undoMove'
  fields: Record<string, string>
}
/** `lines`, `reported`, `summary`: what a vFulfill check or import found. */
export type ActionState = { ok: boolean; message: string; undo?: Undo; lines?: string[]; reported?: string[]; summary?: VfSummary } | null

const UNAUTHORIZED: ActionState = { ok: false, message: 'Not signed in. Reload the page and sign in again.' }
/** Per file. The whole request is capped at 4.5 MB (Vercel, and next.config.ts); the form checks the total first. */
const MAX_FILE_BYTES = 4 * 1024 * 1024

async function products() {
  const rows = await selectAll<{ store_id: string; sku: string; stage: ProductStage; live_since: string | null; indian_supplier: boolean }>(() => supabase().from('cc_products').select('store_id, sku, stage, live_since, indian_supplier').order('store_id').order('sku'))
  return rows.map((r) => ({ storeId: r.store_id, sku: r.sku, stage: r.stage, shipsFrom: r.live_since, indianSupplier: r.indian_supplier }))
}
async function storeIds() {
  return (await selectAll<{ id: string }>(() => supabase().from('cc_stores').select('id').order('id'))).map((r) => r.id)
}

/** Shared tail: a failed parse is shown as is; a database error is logged in full and shown short. `row`: what `run` selected. */
async function write<T, R>(what: string, parsed: Parsed<T>, run: (v: T) => PromiseLike<{ data: unknown; error: { message: string } | null }>, done: (v: T, row: R | null) => string | { message: string; undo?: Undo; ok?: false }): Promise<ActionState> {
  if (!parsed.ok) return { ok: false, message: parsed.error }
  const { data, error } = await run(parsed.value)
  if (error) {
    console.error(`settings ${what}: ${error.message}`)
    return { ok: false, message: `Could not save the ${what}. Nothing changed; check the server log.` }
  }
  updateTag(DATA_TAG) // the dashboard's cached reads: the next page shows this write
  refresh()
  const d = done(parsed.value, data as R | null)
  return { ok: true, ...(typeof d === 'string' ? { message: d } : d) }
}

const rs = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

/** Paise as they would be typed, for an Undo's fields. */
const typed = (paise: number | string) => (Number(paise) / 100).toFixed(2)
const todayIst = () => istNow(new Date()).today
const GONE = 'It was already removed.'
const CHANGED = { ok: false as const, message: 'This was changed since, so it was left alone.' }
/** An Undo's `was`; null on an ordinary save. */
const wasOf = (f: FormData) => { const v = f.get('was'); return typeof v === 'string' && v !== '' ? v : null }
/** An Undo's `wasNote`: the note beside that value. Null and blank are the same thing. */
const wasNote = (f: FormData) => String(f.get('wasNote') ?? '') || null
const idOf = (f: FormData): Parsed<number> => {
  const id = Number(f.get('id'))
  return Number.isSafeInteger(id) && id > 0 ? { ok: true, value: id } : { ok: false, error: 'Unknown entry' }
}

export async function saveBank(_: ActionState, f: FormData): Promise<ActionState> {
  if (!(await allowedUser())) return UNAUTHORIZED
  return write('bank balance', parseBank(f, todayIst()),
    (v) => supabase().from('cc_bank_balances').insert(v).select('id').single(),
    (v, row: { id: number } | null) => ({ message: `Saved ${money(v.amount_paise)} for ${dayText(v.entered_on, todayIst())}.`, undo: row === null ? undefined : { action: 'deleteBank', fields: { id: String(row.id) } } }))
}

export async function deleteBank(_: ActionState, f: FormData): Promise<ActionState> {
  if (!(await allowedUser())) return UNAUTHORIZED
  return write('bank balance', idOf(f), (v) => supabase().from('cc_bank_balances').delete().eq('id', v), () => 'Balance removed.')
}

/** A new cost from a date; an entry on the same date is replaced (that is how a wrong one is corrected). */
export async function saveCogs(_: ActionState, f: FormData): Promise<ActionState> {
  if (!(await allowedUser())) return UNAUTHORIZED
  return write('cost', parseCogs(f, await products()),
    (v) => supabase().from('cc_cogs_history').upsert(v, { onConflict: 'store_id,sku,effective_from' }),
    (v) => `${v.sku}: ${rs(v.cogs_paise)} ex-GST from ${v.effective_from} saved.`)
}

/** Removes one cost entry entered on the wrong date. The product keeps its other entries. */
export async function deleteCogs(_: ActionState, f: FormData): Promise<ActionState> {
  if (!(await allowedUser())) return UNAUTHORIZED
  const parsed = parseCogs({ get: (k) => (k === 'cogs' ? '0' : f.get(k)) }, await products())
  return write('cost entry', parsed,
    (v) => supabase().from('cc_cogs_history').delete().eq('store_id', v.store_id).eq('sku', v.sku).eq('effective_from', v.effective_from),
    (v) => `${v.sku}: the entry from ${v.effective_from} is removed.`)
}

/** Ties a campaign whose ads lead to no product page to a product. A later Meta sync that finds a real link replaces it. */
export async function assignCampaign(_: ActionState, f: FormData): Promise<ActionState> {
  if (!(await allowedUser())) return UNAUTHORIZED
  const id = String(f.get('campaign') ?? ''), sku = String(f.get('sku') ?? '')
  const { data: c, error } = await supabase().from('cc_campaigns').select('store_id, name, landing_handle').eq('campaign_id', id).maybeSingle()
  if (error || !c) return { ok: false, message: error ? 'Could not read the campaign. Nothing changed.' : 'Unknown campaign' }
  const { data: p, error: e2 } = await supabase().from('cc_products').select('handle').eq('store_id', c.store_id).eq('sku', sku).maybeSingle()
  if (e2 || !p) return { ok: false, message: e2 ? 'Could not read the product. Nothing changed.' : 'Unknown product' }
  // The page may be old: a sync or another tab can have matched it since. Never overwrite a real match.
  const taken = { ok: false, message: `${c.name} has been matched to a product since this page loaded. Reload to see it.` }
  if (c.landing_handle !== null) {
    const { data: now, error: e3 } = await supabase().from('cc_products').select('sku').eq('store_id', c.store_id).eq('handle', c.landing_handle).limit(1)
    if (e3) return { ok: false, message: 'Could not read the products. Nothing changed.' }
    if (now.length > 0) return taken
  }
  const update = supabase().from('cc_campaigns').update({ landing_handle: p.handle }).eq('campaign_id', id)
  const { data: done, error: e4 } = await (c.landing_handle === null ? update.is('landing_handle', null) : update.eq('landing_handle', c.landing_handle)).select('campaign_id')
  if (e4) {
    console.error(`settings campaign: ${e4.message}`)
    return { ok: false, message: 'Could not save the campaign. Nothing changed; check the server log.' }
  }
  if (done.length === 0) return taken
  updateTag(DATA_TAG)
  refresh()
  return { ok: true, message: `${c.name} now counts under ${sku}.` }
}

export async function saveStage(_: ActionState, f: FormData): Promise<ActionState> {
  if (!(await allowedUser())) return UNAUTHORIZED
  return write('stage', parseStage(f, await products(), istNow(new Date()).today),
    // A database trigger records the change and its day in cc_product_stages.
    (v) => supabase().from('cc_products').update({ stage: v.stage, live_since: v.live_since, indian_supplier: v.indian_supplier }).eq('store_id', v.store_id).eq('sku', v.sku),
    (v) => `${v.sku} saved: ${STAGE_LABEL[v.stage]}${v.indian_supplier ? ', Indian supplier' : v.live_since ? `; orders placed before ${v.live_since} count as tests` : ''}.`)
}

/** Only while the product is still as the page (or the move being undone) had it: nothing saved since is overwritten. */
function setStage(v: MoveInput) {
  const q = supabase().from('cc_products').update({ stage: v.stage, live_since: v.live_since }).eq('store_id', v.store_id).eq('sku', v.sku).eq('stage', v.was).eq('indian_supplier', v.india)
  return (v.wasShips === null ? q.is('live_since', null) : q.eq('live_since', v.wasShips)).select('sku').maybeSingle()
}

/** A card moved on the Products board. The trigger records the day, as for saveStage. */
export async function moveStage(_: ActionState, f: FormData): Promise<ActionState> {
  if (!(await allowedUser())) return UNAUTHORIZED
  return write('stage', parseMove(f, await products(), todayIst()), setStage,
    (v, row) => (row === null ? CHANGED : {
      message: `${v.sku} moved to ${STAGE_LABEL[v.stage]}${v.live_since !== v.wasShips ? `; orders before ${dayText(v.live_since!, todayIst())} count as tests` : ''}.`,
      undo: { action: 'undoMove', fields: { store: v.store_id, sku: v.sku, stage: v.was, ships: v.wasShips ?? '', was: v.stage, wasShips: v.live_since ?? '', india: v.india ? 'on' : '' } },
    }))
}

export async function undoMove(_: ActionState, f: FormData): Promise<ActionState> {
  if (!(await allowedUser())) return UNAUTHORIZED
  return write('stage', parseUnmove(f), setStage, (v, row) => (row === null ? CHANGED : `${v.sku} is back in ${STAGE_LABEL[v.stage]}.`))
}

export async function addFixedCost(_: ActionState, f: FormData): Promise<ActionState> {
  if (!(await allowedUser())) return UNAUTHORIZED
  const parsed = parseFixedCost(f, await storeIds())
  if (parsed.ok) {
    // (store, name, start date) is unique: say so plainly rather than show the constraint error.
    let q = supabase().from('cc_fixed_costs').select('id').eq('name', parsed.value.name).eq('start_date', parsed.value.start_date)
    q = parsed.value.store_id === null ? q.is('store_id', null) : q.eq('store_id', parsed.value.store_id)
    const { data } = await q.limit(1)
    if (data && data.length > 0) return { ok: false, message: `“${parsed.value.name}” already starts on ${parsed.value.start_date}. Give it another name or date.` }
  }
  return write('fixed cost', parsed,
    (v) => supabase().from('cc_fixed_costs').insert(v).select('id').single(),
    (v, row: { id: number } | null) => ({ message: `${v.name} added.`, undo: row === null ? undefined : { action: 'deleteFixedCost', fields: { id: String(row.id), was: v.end_date ?? 'open' } } }))
}

/** Stops a monthly or quarterly cost after a date (its last billing day). History before it stays. */
export async function endFixedCost(_: ActionState, f: FormData): Promise<ActionState> {
  if (!(await allowedUser())) return UNAUTHORIZED
  const parsed = parseEnd(f)
  let was: { name: string; end_date: string | null } | null = null
  if (parsed.ok) {
    const { data } = await supabase().from('cc_fixed_costs').select('name, start_date, end_date, frequency').eq('id', parsed.value.id).maybeSingle()
    if (!data) return { ok: false, message: 'That cost no longer exists. Reload the page.' }
    if (data.frequency === 'one-time') return { ok: false, message: 'A one-time cost has no end date.' }
    if (parsed.value.end_date !== null && parsed.value.end_date < data.start_date) return { ok: false, message: `That is before its first bill, ${dayText(data.start_date, todayIst())}.` }
    was = { name: data.name, end_date: data.end_date }
  }
  return write('end date', parsed,
    (v) => {
      const q = supabase().from('cc_fixed_costs').update({ end_date: v.end_date }).eq('id', v.id), was = wasOf(f)
      return (was === null ? q : was === 'open' ? q.is('end_date', null) : q.eq('end_date', was)).select('id').maybeSingle()
    },
    (v, row: { id: number } | null) => (row === null ? CHANGED : {
      message: v.end_date === null ? `${was!.name} runs on.` : `${was!.name} ${v.end_date < todayIst() ? 'stopped' : 'stops'} after ${v.end_date === todayIst() ? 'today' : dayText(v.end_date, todayIst())}. Earlier months keep it.`,
      undo: { action: 'endFixedCost', fields: { id: String(v.id), was: v.end_date ?? 'open', ...(was!.end_date === null ? { open: 'on' } : { end: was!.end_date }) } },
    }))
}

/** For a cost entered by mistake. A cost that really stopped should be ended instead, so past months keep it. */
export async function deleteFixedCost(_: ActionState, f: FormData): Promise<ActionState> {
  if (!(await allowedUser())) return UNAUTHORIZED
  return write('fixed cost', idOf(f),
    (v) => {
      // Undo of an added cost: only while its last day is the one it was added with.
      const q = supabase().from('cc_fixed_costs').delete().eq('id', v), was = wasOf(f)
      return (was === null ? q : was === 'open' ? q.is('end_date', null) : q.eq('end_date', was)).select('store_id, name, amount_paise, frequency, start_date, end_date, gst_inclusive, rcm, note').maybeSingle()
    },
    (_v, c: FixedCostInput | null) => (!c ? (wasOf(f) === null ? GONE : CHANGED) : {
      message: `${c.name} deleted.`,
      undo: {
        action: 'addFixedCost', fields: {
          store: c.store_id ?? '', name: c.name, amount: typed(c.amount_paise), frequency: c.frequency, start: c.start_date, end: c.end_date ?? '', note: c.note ?? '',
          ...(c.gst_inclusive ? { gst: 'on' } : {}), ...(c.rcm ? { rcm: 'on' } : {}),
        },
      },
    }))
}

/** For a purchase or sale outside what the dashboard reads itself (vFulfill, Meta, fees, fixed costs). */
export async function addGstEntry(_: ActionState, f: FormData): Promise<ActionState> {
  if (!(await allowedUser())) return UNAUTHORIZED
  return write('GST entry', parseGstEntry(f),
    (v) => supabase().from('cc_gst_entries').insert(v).select('id').single(),
    (v, row: { id: number } | null) => ({ message: `${v.source}: ${money(v.gst_paise)} GST added to ${monthText(v.month.slice(0, 7), todayIst())}’s return.`, undo: row === null ? undefined : { action: 'deleteGstEntry', fields: { id: String(row.id) } } }))
}

export async function deleteGstEntry(_: ActionState, f: FormData): Promise<ActionState> {
  if (!(await allowedUser())) return UNAUTHORIZED
  return write('GST entry', idOf(f),
    (v) => supabase().from('cc_gst_entries').delete().eq('id', v).select('month, kind, source, description, taxable_paise, rate, note').maybeSingle(),
    (_v, e: GstEntryInput | null) => (!e ? GONE : {
      message: `${e.source} deleted.`,
      undo: { action: 'addGstEntry', fields: { month: e.month.slice(0, 7), kind: e.kind, source: e.source, description: e.description ?? '', taxable: typed(e.taxable_paise), rate: String(Number(e.rate)), note: e.note ?? '' } },
    }))
}

/** The portal's Electronic Credit Ledger total after filing a month. A second entry for the month replaces the first. */
export async function saveGstCredit(_: ActionState, f: FormData): Promise<ActionState> {
  if (!(await allowedUser())) return UNAUTHORIZED
  const parsed = parseGstCredit(f, todayIst().slice(0, 7))
  let was: Pick<GstCreditInput, 'balance_paise' | 'note'> | null = null
  if (parsed.ok) {
    const { data, error } = await supabase().from('cc_gst_credit').select('balance_paise, note').eq('month', parsed.value.month).maybeSingle()
    if (error) return { ok: false, message: 'Could not read the credit balances. Nothing changed.' }
    was = data
  }
  return write('credit balance', parsed,
    (v) => {
      const t = supabase().from('cc_gst_credit'), left = wasOf(f)
      if (left === null) return t.upsert(v, { onConflict: 'month' }).select('month').single()
      // Undo of a removal: only while the month is still empty. Undo of a save: only over the balance and note it left.
      if (left === 'none') return t.upsert(v, { onConflict: 'month', ignoreDuplicates: true }).select('month').maybeSingle()
      const q = t.update(v).eq('month', v.month).eq('balance_paise', rupeesToPaise(left) ?? -1), note = wasNote(f)
      return (note === null ? q.is('note', null) : q.eq('note', note)).select('month').maybeSingle()
    },
    (v, row: { month: string } | null) => {
      if (row === null) return CHANGED
      const month = v.month.slice(0, 7)
      const left = { month, was: typed(v.balance_paise), wasNote: v.note ?? '' }
      const undo: Undo = was ? { action: 'saveGstCredit', fields: { ...left, balance: typed(was.balance_paise), note: was.note ?? '' } } : { action: 'deleteGstCredit', fields: left }
      return { message: `${monthText(month, todayIst())} is marked filed, with ${money(v.balance_paise)} credit left.`, undo }
    })
}

export async function deleteGstCredit(_: ActionState, f: FormData): Promise<ActionState> {
  if (!(await allowedUser())) return UNAUTHORIZED
  const month = String(f.get('month') ?? '')
  const parsed: Parsed<string> = /^\d{4}-\d{2}$/.test(month) ? { ok: true, value: `${month}-01` } : { ok: false, error: 'Unknown month' }
  return write('credit balance', parsed,
    (v) => {
      const all = supabase().from('cc_gst_credit').delete().eq('month', v), was = wasOf(f), note = wasNote(f)
      if (was === null) return all.select('balance_paise, note').maybeSingle()
      const q = all.eq('balance_paise', rupeesToPaise(was) ?? -1)
      return (note === null ? q.is('note', null) : q.eq('note', note)).select('balance_paise, note').maybeSingle()
    },
    (_v, g: Pick<GstCreditInput, 'balance_paise' | 'note'> | null) => (!g ? (wasOf(f) === null ? GONE : CHANGED) : { message: `${monthText(month, todayIst())} is no longer marked filed.`, undo: { action: 'saveGstCredit', fields: { month, balance: typed(g.balance_paise), note: g.note ?? '', was: 'none' } } }))
}

export async function addCapital(_: ActionState, f: FormData): Promise<ActionState> {
  if (!(await allowedUser())) return UNAUTHORIZED
  return write('entry', parseCapital(f),
    (v) => supabase().from('cc_capital').insert(v).select('id').single(),
    (v, row: { id: number } | null) => ({ message: `${v.name}: ${money(v.amount_paise)} ${v.kind === 'loan' ? 'loan' : 'put in'} added.`, undo: row === null ? undefined : { action: 'deleteCapital', fields: { id: String(row.id), was: typed(v.repaid_paise) } } }))
}

/** Adds one repayment (or money returned to a partner) to the total repaid so far. */
export async function addRepayment(_: ActionState, f: FormData): Promise<ActionState> {
  if (!(await allowedUser())) return UNAUTHORIZED
  const parsed = parsePayment(f)
  if (!parsed.ok) return { ok: false, message: parsed.error }
  const { data: c, error } = await supabase().from('cc_capital').select('name, amount_paise, repaid_paise').eq('id', parsed.value.id).maybeSingle()
  if (error) return { ok: false, message: 'Could not read the entry. Nothing changed.' }
  if (!c) return { ok: false, message: 'That entry no longer exists. Reload the page.' }
  const amount = Number(c.amount_paise), before = Number(c.repaid_paise), after = before + parsed.value.paid_paise
  if (after > amount) return { ok: false, message: `That is more than the ${money(amount - before)} left to repay.` }
  // Only on top of the total just read: a payment saved in another tab meanwhile is never overwritten.
  const { data: done, error: e2 } = await supabase().from('cc_capital').update({ repaid_paise: after }).eq('id', parsed.value.id).eq('repaid_paise', before).select('id')
  if (e2) {
    console.error(`settings repayment: ${e2.message}`)
    return { ok: false, message: 'Could not save the repayment. Nothing changed; check the server log.' }
  }
  if (done.length === 0) return { ok: false, message: 'This entry changed since the page loaded. Reload and try again.' }
  updateTag(DATA_TAG)
  refresh()
  return {
    ok: true, message: after === amount ? `Saved. ${c.name} is repaid in full.` : `Saved. ${money(after)} of ${money(amount)} repaid to ${c.name}.`,
    undo: { action: 'saveRepaid', fields: { id: String(parsed.value.id), repaid: typed(before), was: typed(after) } },
  }
}

/** Sets the total repaid so far: a correction, or an Undo. `was`: the total it replaces, which must still be the stored one. */
export async function saveRepaid(_: ActionState, f: FormData): Promise<ActionState> {
  if (!(await allowedUser())) return UNAUTHORIZED
  const parsed = parseRepaid(f)
  let before = 0
  if (parsed.ok) {
    const { data } = await supabase().from('cc_capital').select('amount_paise, repaid_paise').eq('id', parsed.value.id).maybeSingle()
    if (!data) return { ok: false, message: 'That entry no longer exists. Reload the page.' }
    if (parsed.value.repaid_paise > Number(data.amount_paise)) return { ok: false, message: `Repaid is more than the ${money(Number(data.amount_paise))} received.` }
    before = wasOf(f) === null ? Number(data.repaid_paise) : rupeesToPaise(wasOf(f)) ?? -1
  }
  return write('repaid amount', parsed,
    (v) => supabase().from('cc_capital').update({ repaid_paise: v.repaid_paise }).eq('id', v.id).eq('repaid_paise', before).select('id').maybeSingle(),
    (v, row: { id: number } | null) => (row === null ? CHANGED : {
      message: `Total repaid is now ${money(v.repaid_paise)}.`,
      undo: { action: 'saveRepaid', fields: { id: String(v.id), repaid: typed(before), was: typed(v.repaid_paise) } },
    }))
}

export async function deleteCapital(_: ActionState, f: FormData): Promise<ActionState> {
  if (!(await allowedUser())) return UNAUTHORIZED
  return write('entry', idOf(f),
    (v) => {
      // Undo of an added entry: only while nothing has been repaid on it since.
      const q = supabase().from('cc_capital').delete().eq('id', v), was = wasOf(f)
      return (was === null ? q : q.eq('repaid_paise', rupeesToPaise(was) ?? -1)).select('kind, name, amount_paise, received_on, interest_rate, due_on, repaid_paise, note').maybeSingle()
    },
    (_v, c: CapitalInput | null) => (!c ? (wasOf(f) === null ? GONE : CHANGED) : {
      message: `${c.name} deleted.`,
      undo: {
        action: 'addCapital', fields: {
          kind: c.kind, name: c.name, amount: typed(c.amount_paise), received: c.received_on, rate: c.interest_rate === null ? '' : String(+(Number(c.interest_rate) * 100).toFixed(2)),
          due: c.due_on ?? '', repaid: typed(c.repaid_paise), note: c.note ?? '',
        },
      },
    }))
}

/** Either export or both. With `check` on it reads and reports, and writes nothing. */
export async function importVf(_: ActionState, f: FormData): Promise<ActionState> {
  if (!(await allowedUser())) return UNAUTHORIZED
  const file = (k: string) => {
    const v = f.get(k)
    return v instanceof File && v.size > 0 ? v : null
  }
  const ship = file('shipments'), txn = file('transactions')
  if (!ship && !txn) return { ok: false, message: 'Choose a shipments export, a transactions export, or both.' }
  for (const x of [ship, txn]) {
    if (x && x.size > MAX_FILE_BYTES) return { ok: false, message: `${x.name} is over 4 MB. Export a shorter date range from vFulfill (re-importing overlapping rows is safe).` }
    if (x && !/\.csv$/i.test(x.name)) return { ok: false, message: `${x.name} is not a .csv file.` }
  }
  const dryRun = f.get('check') === 'on'
  try {
    const { lines, reported, summary } = await importVfulfill(supabase(), {
      shipments: ship ? await ship.text() : undefined,
      transactions: txn ? await txn.text() : undefined,
    }, dryRun)
    if (!dryRun) {
      updateTag(DATA_TAG)
      refresh()
    }
    return {
      ok: true, message: dryRun ? 'Checked. Nothing is saved yet.' : importedText(summary),
      lines: lines.map((l) => l.trim()).filter(Boolean), reported, summary,
    }
  } catch (e) {
    if (!dryRun) updateTag(DATA_TAG) // rows written before the failure stay
    console.error(`settings vFulfill import: ${e instanceof Error ? e.message : String(e)}`)
    const why = e instanceof Error ? e.message : 'unknown error'
    return { ok: false, message: dryRun ? `The check stopped: ${why}. Nothing was saved.` : `The import stopped: ${why}. Rows already saved stay; importing the same files again is safe.` }
  }
}
