'use client'
// The task card beside every hub and dashboard, with a minimize (Kyle 2026-12-14: "i need to be able to minimise the
// task bar ... goes into the admin panel towards the left and then pops back out when i need it - need as much space as
// possible for the rankings"). Minimized, it takes no room: a small Tasks tab sits against the admin panel on the left
// and brings it back. The choice is remembered on this computer, for every hub. The panel stays loaded while hidden.
import { useEffect, useState } from 'react'

const KEY = 'mw-admin-tasks-min'

export function TaskCard({ children }: { children: React.ReactNode }) {
  const [min, setMin] = useState(false)
  useEffect(() => { try { setMin(localStorage.getItem(KEY) === '1') } catch { /* no storage */ } }, [])
  const set = (v: boolean) => { setMin(v); try { localStorage.setItem(KEY, v ? '1' : '0') } catch { /* no storage */ } }
  return (
    <>
      {min && (
        <button onClick={() => set(false)} title="Show the task list" aria-label="Show the task list"
          className="fixed left-14 top-1/2 z-30 -translate-y-1/2 rounded-r-md border border-l-0 border-slate-300 bg-slate-900 px-0.5 py-3 text-[10px] font-semibold tracking-wide text-white shadow hover:bg-slate-700"
          style={{ writingMode: 'vertical-rl' }}>Tasks ▸</button>
      )}
      <div hidden={min} className="w-72 shrink-0 bg-white rounded-xl border border-slate-200 shadow-sm flex-col overflow-hidden" style={{ minHeight: 400, display: min ? 'none' : 'flex' }}>
        <button onClick={() => set(true)} title="Minimize the task list" className="flex shrink-0 items-center justify-end gap-1 border-b border-slate-100 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-900">◂ Minimize</button>
        {children}
      </div>
    </>
  )
}
