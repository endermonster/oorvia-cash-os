/**
 * What /settings says: which of the three regular jobs is due, and the words for it. Pure, and free of the browser's
 * own date formats, so the server and the browser print the same text.
 */
import { addDays, istNow } from './dates'
import { dueDates } from './gst'
import { addMonths } from './pnl'
import type { SettingsFixedCost, SettingsRun } from './settings-load'
import type { VfSummary } from './vfulfill/import'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sept', 'Oct', 'Nov', 'Dec']
const at = (iso: string) => Number(iso.slice(5, 7)) - 1

/** "24 Dec", with the year when it isn't today's. */
export const dayText = (iso: string, today: string) => `${Number(iso.slice(8, 10))} ${SHORT[at(iso)]}${iso.slice(0, 4) === today.slice(0, 4) ? '' : ` ${iso.slice(0, 4)}`}`
/** "20 December". */
export const dayLong = (iso: string) => `${Number(iso.slice(8, 10))} ${MONTHS[at(iso)]}`
/** "November", with the year when it isn't today's. */
export const monthText = (ym: string, today: string) => `${MONTHS[at(ym)]}${ym.slice(0, 4) === today.slice(0, 4) ? '' : ` ${ym.slice(0, 4)}`}`
export const daysAgo = (iso: string, today: string) => Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${iso}T00:00:00Z`)) / 86_400_000)
export const agoText = (iso: string, today: string) => (iso === today ? 'today' : iso === addDays(today, -1) ? 'yesterday' : dayText(iso, today))

/** ₹ with paise only when there are any. */
export function money(paise: number): string {
  const digits = paise % 100 === 0 ? 0 : 2
  return `${paise < 0 ? '−' : ''}₹${(Math.abs(paise) / 100).toLocaleString('en-IN', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`
}
/** ₹ rounded to the rupee. */
export const whole = (paise: number) => money(Math.round(paise / 100) * 100)

/** "today, 1:29 am" for a moment in time, in India. */
export function whenText(iso: string, today: string): string {
  const t = istNow(new Date(iso))
  return `${agoText(t.today, today)}, ${t.hour % 12 || 12}:${String(t.minute).padStart(2, '0')} ${t.hour < 12 ? 'am' : 'pm'}`
}

export type Filing = {
  /** Latest month marked filed; null when none is. */
  through: string | null
  /** The month to file next, once it is over. `late`: its due date has passed. */
  todo: { month: string; due: string; late: boolean } | null
  /** The month in progress and when its return falls due. */
  next: { month: string; due: string }
}
/** Returns are filed in order, so the one to mark is always the month after the latest marked. */
export function filing(seeds: { month: string }[], today: string): Filing {
  const current = today.slice(0, 7)
  const through = seeds.map((s) => s.month).filter((m) => m < current).sort().at(-1) ?? null
  const month = through ? addMonths(through, 1) : addMonths(current, -1)
  const due = dueDates(month).gstr3bDue
  return { through, todo: month < current ? { month, due, late: due < today } : null, next: { month: current, due: dueDates(current).gstr3bDue } }
}

/** A bank balance older than this is called out. */
export const BANK_STALE_DAYS = 7

/**
 * The vFulfill transactions file, which feeds the wallet. `phrase` as in vfState. Skipped rows alone don't make it stale:
 * a normal export lists payments vFulfill is still processing, and importing it again would skip them again.
 */
export function txnState(run: SettingsRun | null, today: string, staleAfter: number): { stale: boolean; phrase: string } {
  if (!run) return { stale: true, phrase: 'has never been imported' }
  const age = daysAgo(istNow(new Date(run.finishedAt)).today, today)
  if (!run.saved) return { stale: true, phrase: 'didn’t import last time' }
  return { stale: age > staleAfter, phrase: `was last imported ${age === 0 ? 'today' : `${age} ${age === 1 ? 'day' : 'days'} ago`}` }
}

export type RegularId = 'gst' | 'bank' | 'vf'
/** Which of the three regular jobs needs him, most urgent first. A GST return not due yet comes last. */
export function settingsDue({ gst, bankOn, vf, txn, today }: { gst: Filing; bankOn: string | null; vf: { stale: boolean }; txn: { stale: boolean }; today: string }): RegularId[] {
  const t = gst.todo
  const urgent = t !== null && (t.late || gst.through === null)
  const jobs: [RegularId, boolean][] = [
    ['gst', urgent], ['vf', vf.stale || txn.stale], ['bank', bankOn === null || daysAgo(bankOn, today) > BANK_STALE_DAYS], ['gst', t !== null && !urgent],
  ]
  return jobs.filter(([, on]) => on).map(([id]) => id)
}

/** Running now (as the monthly run rate counts them), starting later, and over (ended, or a one-time cost already billed). */
export function groupCosts(costs: SettingsFixedCost[], today: string) {
  const later = costs.filter((c) => c.startDate > today).sort((a, b) => a.startDate.localeCompare(b.startDate))
  const now = costs.filter((c) => c.startDate <= today && c.frequency !== 'one-time' && (c.endDate === null || c.endDate >= today))
    .sort((a, b) => b.amountPaise / (b.frequency === 'quarterly' ? 3 : 1) - a.amountPaise / (a.frequency === 'quarterly' ? 3 : 1))
  return { now, later, old: costs.filter((c) => !later.includes(c) && !now.includes(c)) }
}

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** What a check found, a line per file. */
export function checkedLines(s: VfSummary): string[] {
  const out: string[] = []
  if (s.shipments) {
    const parts = [s.shipments.new && `${s.shipments.new} new`, s.shipments.changed && `${s.shipments.changed} with a new status`].filter(Boolean)
    out.push(`Shipments: ${parts.join(', ') || 'nothing new'}`)
  }
  if (s.transactions) {
    const parts = [s.transactions.new && `${s.transactions.new} new`, s.transactions.changed && `${s.transactions.changed} changed`].filter(Boolean)
    out.push(`Transactions: ${parts.join(', ') || 'nothing new'}`)
  }
  return out
}

/** The sentence an import ends on. */
export function importedText(s: VfSummary): string {
  const parts = [
    s.shipments && count(s.shipments.new, 'new shipment'),
    s.shipments && s.shipments.changed > 0 && count(s.shipments.changed, 'new status', 'new statuses'),
    s.transactions && count(s.transactions.new, 'new transaction'),
  ].filter((p): p is string => typeof p === 'string')
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0]
  return `Imported ${list}.${s.transactions ? ` The vFulfill wallet is ${money(s.transactions.walletPaise)}.` : ''}`
}
