'use client'

import { Check, ChevronRight } from 'lucide-react'
import { startTransition, useId, useRef, useState, useTransition } from 'react'
import type { ActionState, Undo } from '@/app/settings/actions'
import { rupeesToPaise } from '@/lib/settings'

/** The pieces every form on /settings is made of. */

export type Action = (state: ActionState, f: FormData) => Promise<ActionState>
export type Saved = { message: string; undo?: Undo }
export type Values = { get(k: string): string | null }

const box = 'w-full min-h-11 rounded-[0.6875rem] border border-line-strong bg-[#0c0d0f] text-ink transition-colors hover:border-[#3a3f45] aria-invalid:border-bad'
const button = 'inline-flex min-h-11 items-center justify-center gap-2 whitespace-nowrap rounded-[0.6875rem] border px-4.5 text-sm font-semibold transition-colors active:scale-[0.98] disabled:cursor-default disabled:opacity-60'
export const primaryBtn = `${button} border-lime bg-lime text-on-lime hover:bg-[#c6f75c]`
export const plainBtn = `${button} border-line-strong hover:border-[#3a3f45] hover:bg-raised`
export const textBtn = 'min-h-11 px-1 text-sm text-ink-2 underline decoration-line-strong underline-offset-[3px] transition-colors hover:text-ink hover:decoration-lime disabled:opacity-60'

/** Runs an action, holds its pending state and its error. A lost connection says so instead of failing in silence. */
export function useAction() {
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const run = (action: Action, data: FormData, onOk: (r: NonNullable<ActionState>) => void) => {
    setError(null)
    start(async () => {
      const r = await action(null, data).catch((): ActionState => ({ ok: false, message: 'No answer from the server. Reload to see if it saved, then try again.' }))
      startTransition(() => {
        if (r?.ok) onOk(r)
        else setError(r?.message ?? 'Something went wrong. Reload and try again.')
      })
    })
  }
  return { pending, error, setError, run }
}

/** One button that saves at once: stop, delete. It can be undone, so it doesn't ask first. */
export function ActionButton({ action, fields, onSaved, className = textBtn, children }: { action: Action; fields: Record<string, string>; onSaved: (s: Saved) => void; className?: string; children: React.ReactNode }) {
  const { pending, error, run } = useAction()
  return (
    <>
      <button type="button" disabled={pending} className={className} onClick={() => run(action, toForm(fields), onSaved)}>{pending ? 'Saving…' : children}</button>
      {error ? <span role="alert" className="text-sm text-bad">{error}</span> : null}
    </>
  )
}

export function toForm(fields: Record<string, string>): FormData {
  const f = new FormData()
  for (const [k, v] of Object.entries(fields)) f.set(k, v)
  return f
}

/** Typed so far but not finished: "58050." or a lone minus. */
const unfinished = (t: string) => /^\s*[₹\s]*-?\s*$|^[^.]*\.\s*$/.test(t)

/**
 * A form that answers while you type. `money`: the names of its rupee fields, checked on every keystroke. `check`: the
 * server's own parser, run before sending, so both sides say the same thing. `read`: how the input was understood.
 */
export function EditForm({ action, submit, initial = {}, money = [], allowNegative = false, prepare = (v) => v, check, read, message, onSaved, onCancel, children }: {
  action: Action; submit: string; initial?: Record<string, string>; money?: string[]; allowNegative?: boolean
  /** Turns what the form holds into what the action takes. */
  prepare?: (v: Record<string, string>) => Record<string, string>
  check: (v: Values) => { ok: true } | { ok: false; error: string }
  read: (v: Record<string, string>) => string
  /** Says the result better than the server can (it knows the total cash). */
  message?: (v: Record<string, string>) => string
  onSaved: (s: Saved) => void; onCancel: () => void
  children: (v: Record<string, string>, readLine: React.ReactNode, bad: string | null) => React.ReactNode
}) {
  const [values, setValues] = useState(initial)
  const [bad, setBad] = useState<string | null>(null)
  const { pending, error, setError, run } = useAction()
  const form = useRef<HTMLFormElement>(null)
  const current = () => Object.fromEntries([...new FormData(form.current!)].map(([k, v]) => [k, String(v)]))
  const wrong = (v: Record<string, string>) => money.find((k) => v[k]?.trim() && rupeesToPaise(v[k], { allowNegative }) === null)
  const fault = error ?? (bad ? 'Numbers only, like 58050 or 58,050.75.' : null)

  return (
    <form
      ref={form} noValidate
      onChange={() => {
        const v = current(), w = wrong(v)
        setValues(v)
        setError(null)
        setBad(w && !unfinished(v[w]) ? w : null)
      }}
      onSubmit={(e) => {
        e.preventDefault()
        if (pending) return
        const v = current(), out = prepare(v), w = wrong(v)
        const parsed = check({ get: (k) => out[k] ?? null })
        if (w || !parsed.ok) {
          setBad(w ?? null)
          if (!w && !parsed.ok) setError(parsed.error)
          const inputs = [...form.current!.querySelectorAll<HTMLInputElement>('input[data-need]')]
          ;(inputs.find((i) => i.name === w) ?? inputs.find((i) => !i.value.trim()))?.focus()
          return
        }
        run(action, toForm(out), (r) => onSaved({ message: message?.(v) ?? r.message, undo: r.undo }))
      }}
    >
      {children(values, <p role={fault ? 'alert' : undefined} className={`mt-2 min-h-5 text-sm ${fault ? 'text-bad' : 'text-ink-2'}`}>{fault ?? read(values)}</p>, bad)}
      <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2">
        <button type="submit" disabled={pending} className={`${primaryBtn} max-sm:grow`}>{pending ? 'Saving…' : submit}</button>
        {pending ? null : <button type="button" className={textBtn} onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  )
}

export function Field({ label, need = false, className = '', ...input }: { label: string; need?: boolean } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className={`block min-w-0 ${className}`}>
      <span className="mb-1.5 block font-medium">{label}</span>
      <input autoComplete="off" data-need={need ? '' : undefined} className={`${box} px-3.5`} {...input} />
    </label>
  )
}

/** A rupee field: ₹, commas and spaces are all fine. `big`: the form's one question. */
export function Money({ label, name, bad, big = false, className = '', ...input }: { label: string; name: string; bad: string | null; big?: boolean } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className={`block min-w-0 ${className}`}>
      <span className="mb-1.5 block font-medium">{label}</span>
      <span className={`relative flex items-center ${big ? 'max-w-72 text-2xl font-semibold tracking-[-0.02em]' : ''}`}>
        <span aria-hidden className="pointer-events-none absolute left-3.5 text-ink-3">₹</span>
        <input name={name} inputMode="decimal" autoComplete="off" data-need="" aria-invalid={bad === name || undefined} className={`${box} pr-3.5 ${big ? 'min-h-14 pl-9' : 'pl-7.5'}`} {...input} />
      </span>
    </label>
  )
}

/** One choice of a few, all visible. The first is the default. */
export function Choice({ label, name, options, stacked = false }: { label: string; name: string; options: [value: string, text: string][]; stacked?: boolean }) {
  const id = useId()
  return (
    <div role="radiogroup" aria-labelledby={id}>
      <p id={id} className="mb-1.5 font-medium">{label}</p>
      <div className={`flex flex-wrap gap-2 ${stacked ? 'flex-col' : ''}`}>
        {options.map(([value, text], i) => (
          <label key={value} className="relative cursor-pointer">
            <input type="radio" name={name} value={value} defaultChecked={i === 0} className="peer absolute inset-0 size-full cursor-pointer opacity-0" />
            <span className="flex min-h-11 items-center rounded-[0.6875rem] border border-line-strong px-3.5 text-sm font-medium text-ink-2 transition-colors peer-checked:border-ink-3 peer-checked:bg-raised-2 peer-checked:text-ink peer-hover:border-[#3a3f45] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-lime">{text}</span>
          </label>
        ))}
      </div>
    </div>
  )
}

/** The rare fields and help, one tap away. */
export function More({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <details className="group/more mt-4">
      <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-sm text-ink-2 hover:text-ink [&::-webkit-details-marker]:hidden">
        <ChevronRight aria-hidden className="size-4 shrink-0 text-ink-3 transition-transform group-open/more:rotate-90" />{label}
      </summary>
      <div className="pt-2">{children}</div>
    </details>
  )
}

/** What just happened, and the way back. */
export function Done({ saved, onUndone, undo }: { saved: Saved; undo: (u: Undo) => Action; onUndone: (s: Saved) => void }) {
  const { pending, error, run } = useAction()
  const u = saved.undo
  return (
    <div role="status" className="flex flex-wrap items-center gap-x-3 pb-3 text-sm text-ink-2 sm:pl-9">
      <Check aria-hidden className="size-4 shrink-0 text-good" />
      <span className="min-w-0 max-sm:flex-1">{error ? <span className="text-bad">{error}</span> : saved.message}</span>
      {u ? <button type="button" disabled={pending} className={textBtn} onClick={() => run(undo(u), toForm(u.fields), () => onUndone({ message: 'Undone.' }))}>{pending ? 'Undoing…' : 'Undo'}</button> : null}
    </div>
  )
}
