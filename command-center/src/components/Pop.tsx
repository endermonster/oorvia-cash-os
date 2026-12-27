'use client'

import { useId, useRef, type ReactNode } from 'react'

/**
 * A button that opens a small panel: the detail behind a figure, shown only when asked for. The panel sits in the
 * browser's top layer (nothing clips it), closes on a tap outside or Esc, and stays inside the window.
 */
export function Pop({ button, name, className = '', width = 288, children }: { button: ReactNode; name: string; className?: string; width?: number; children: ReactNode }) {
  const id = useId()
  const btn = useRef<HTMLButtonElement>(null)
  const pop = useRef<HTMLDivElement>(null)

  function place() {
    const b = btn.current?.getBoundingClientRect(), p = pop.current
    if (!b || !p) return
    const w = Math.min(width, window.innerWidth - 24)
    p.style.width = `${w}px`
    p.style.left = `${Math.max(12, Math.min(b.left, window.innerWidth - w - 12))}px`
    const up = window.innerHeight - b.bottom < 200 && b.top > window.innerHeight - b.bottom
    p.style.top = up ? 'auto' : `${b.bottom + 8}px`
    p.style.bottom = up ? `${window.innerHeight - b.top + 8}px` : 'auto'
    p.style.maxHeight = `${(up ? b.top : window.innerHeight - b.bottom) - 20}px`
  }

  return (
    <>
      <button ref={btn} type="button" popoverTarget={id} onClick={place} aria-label={name} title={name} className={className}>{button}</button>
      <div ref={pop} id={id} popover="auto" role="dialog" aria-label={name}
        className="fixed inset-auto m-0 overflow-y-auto rounded-xl border border-line-strong bg-raised-2 p-4 text-left text-sm font-normal tracking-normal text-ink-2 shadow-[0_24px_50px_-20px_rgb(0_0_0/0.75)]">
        {children}
      </div>
    </>
  )
}
