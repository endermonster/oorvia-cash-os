'use client'

import { startTransition, useActionState, useEffect, useRef } from 'react'
import type { ActionState } from '@/app/settings/actions'

type Action = (state: ActionState, f: FormData) => Promise<ActionState>

/** A form posting to a Server Action, with the result shown beside its button. Works before hydration too (the browser queues the submit). */
export function SettingsForm({ action, submit, className = '', tone = 'primary', children }: {
  action: Action; submit: string; className?: string; tone?: 'primary' | 'quiet' | 'danger'; children?: React.ReactNode
}) {
  const [state, formAction, pending] = useActionState(action, null)
  const form = useRef<HTMLFormElement>(null)
  // Primary is a solid surface: .glass-pill is unlayered, so its see-through background would beat bg-ink and hide the text.
  const btn = tone === 'primary' ? 'rounded-xl bg-ink text-ground font-semibold'
    : tone === 'danger' ? 'glass-pill text-bad ring-1 ring-bad/50 hover:bg-bad/10' : 'glass-pill text-ink-2 ring-1 ring-line hover:text-ink'

  // React would clear the form after every action. Clear it only after a save, so a failed one keeps what was typed.
  useEffect(() => {
    if (state?.ok) form.current?.reset()
  }, [state])

  return (
    <form
      ref={form}
      action={formAction}
      onSubmit={(e) => {
        // Once hydrated, submit by hand: a form `action` makes React reset the inputs whatever the result.
        e.preventDefault()
        const data = new FormData(e.currentTarget)
        startTransition(() => formAction(data))
      }}
      className={className}
    >
      {children}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={`h-10 px-4 text-sm focus-visible:outline-2 focus-visible:outline-sodium disabled:opacity-50 ${btn}`}>{pending ? 'Saving…' : submit}</button>
        {state && !pending ? <p role="status" className={`text-sm ${state.ok ? 'text-good' : 'text-bad'}`}>{state.message}</p> : null}
      </div>
    </form>
  )
}
