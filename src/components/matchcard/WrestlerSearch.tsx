'use client'
// Type-to-find wrestler picker for admin scoring (Kyle 2026-12-08: "instead of a drop down for names, let me start typing
// the name to find it quicker"). Shows the current pick; click or tab in and type any part of a first or last name
// (every word typed must match). ↑/↓ move, Enter picks, Esc closes. With nothing typed the whole list shows, so it
// still works like the old dropdown. `extras` (open weight / forfeit / not listed) always show at the bottom.
import { useEffect, useMemo, useRef, useState } from 'react'

export type SearchOpt = { value: string; label: string; hint?: string }

export function WrestlerSearch({ current, options, extras = [], onPick, onOpen, disabled, align = 'left' }: {
  current: string                 // what the box shows when closed (the picked name, "Open", "— pick —")
  options: SearchOpt[]
  extras?: SearchOpt[]
  onPick: (value: string) => void
  onOpen?: () => void             // first focus (load the list)
  disabled?: boolean
  align?: 'left' | 'right'
}) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [hi, setHi] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)

  const hits = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean)
    const m = words.length ? options.filter(o => words.every(w => o.label.toLowerCase().includes(w))) : options
    return [...m, ...extras]
  }, [q, options, extras])
  useEffect(() => { setHi(0) }, [q])
  useEffect(() => {
    if (!open) return
    const h = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) { setOpen(false); setQ('') } }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [open])

  const pick = (v: string) => { setOpen(false); setQ(''); input.current?.blur(); onPick(v) }
  return (
    <div ref={box} className="relative w-full" onClick={e => e.stopPropagation()}>
      <input ref={input} disabled={disabled} value={open ? q : current} placeholder={open ? current : undefined}
        onFocus={() => { setOpen(true); setQ(''); onOpen?.() }}
        onChange={e => { setQ(e.target.value); setOpen(true) }}
        onKeyDown={e => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setHi(h => Math.min(h + 1, hits.length - 1)) }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setHi(h => Math.max(h - 1, 0)) }
          else if (e.key === 'Enter') { e.preventDefault(); if (hits[hi]) pick(hits[hi].value) }
          else if (e.key === 'Escape') { setOpen(false); setQ(''); input.current?.blur() }
        }}
        className="w-full border border-slate-300 bg-white px-1 py-0.5 text-[11px] text-slate-800 outline-none focus:border-blue-500 disabled:bg-slate-50 disabled:text-slate-500" />
      {open && (
        <div className={`absolute top-full z-30 mt-0.5 max-h-64 w-64 max-w-[80vw] overflow-y-auto border border-slate-300 bg-white text-[11px] shadow-lg ${align === 'right' ? 'right-0' : 'left-0'}`}>
          {!hits.length && <p className="px-2 py-1 text-slate-400">{options.length ? 'No match' : 'Loading…'}</p>}
          {hits.map((o, i) => (
            <button key={o.value} type="button" onMouseDown={e => e.preventDefault()} onClick={() => pick(o.value)} onMouseEnter={() => setHi(i)}
              className={`flex w-full items-center justify-between gap-2 px-2 py-1 text-left ${i === hi ? 'bg-blue-50' : ''} ${extras.includes(o) ? 'border-t border-slate-100 text-slate-500' : 'text-slate-800'}`}>
              <span className="truncate">{o.label}</span>{o.hint && <span className="shrink-0 text-slate-400">{o.hint}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
